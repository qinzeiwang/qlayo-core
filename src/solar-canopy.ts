import type {CarportOptions} from './carport';
import {corners,defaultModule,initial,overlaps,PITCHED_PANEL_OFFSET,rad,validModule,type ModuleSpec,type Obstacle,type Point,type PVArray} from './domain';
import {tx} from './i18n';
import {polygonContains,type Footprint} from './polygon';
import {MAX_PROJECT_PANELS} from './project-limits';
import {MIN_CANOPY_HEIGHT,canopyBeamInset,canopyFrameSpec,type CanopyLane} from './canopy-plan';
import {clipConvexHalfPlane} from './gable-geometry';

export type CanopyDirection='south'|'north'|'edge-a'|'edge-b'|'edge-c'|'edge-d';
export type SolarCanopyOptions={
 direction:CanopyDirection;
 heightMode:'angle'|'heights';
 highHeight:number;
 angle:number;
 ridgeFraction?:number;
 walkways:number;
 crossWalkways?:number;
 walkwayWidth:number;
};
export type SolarCanopy=CarportOptions&{canopy:SolarCanopyOptions};
export const canopyDirections:readonly CanopyDirection[]=['south','north','edge-a','edge-b','edge-c','edge-d'];
export const defaultSolarCanopy:SolarCanopy={
 double:false,clearance:3,percent:0,
 canopy:{direction:'south',heightMode:'angle',highHeight:5,angle:8,walkways:0,walkwayWidth:.45},
};
export const MAX_CANOPY_WALKWAYS=10;
export const MAX_CANOPY_ANGLE=45;
export const MAX_CANOPY_LOW_HEIGHT=50;
export const MAX_CANOPY_HIGH_HEIGHT=500;
export const CANOPY_GROUND=-3.5;

export function validSolarCanopy(carport:SolarCanopy){
 const c=carport.canopy;
 const within=(value:number,min:number,max:number)=>Number.isFinite(value)&&value>=min&&value<=max;
 return typeof carport.double==='boolean'&&within(carport.clearance,MIN_CANOPY_HEIGHT,MAX_CANOPY_LOW_HEIGHT)
  &&canopyDirections.includes(c.direction)&&['angle','heights'].includes(c.heightMode)
  &&within(c.angle,0,MAX_CANOPY_ANGLE)&&within(c.highHeight,MIN_CANOPY_HEIGHT,MAX_CANOPY_HIGH_HEIGHT)
  &&(c.heightMode==='angle'||c.highHeight>=carport.clearance)
  &&(c.ridgeFraction===undefined||carport.double&&c.heightMode==='heights'&&within(c.ridgeFraction,.01,.99))
  &&[c.walkways,c.crossWalkways??0].every(n=>Number.isInteger(n)&&within(n,0,MAX_CANOPY_WALKWAYS))
  &&within(c.walkwayWidth,.3,2);
}

export function solarCanopyProfile(roof:Footprint,shelter:SolarCanopy,roofYaw=0){
 const direction=shelter.canopy.direction;
 const compass=direction==='north'?0:180;
 const bearing=direction.startsWith('edge-')?canopyDirections.indexOf(direction)*90-180:compass+roofYaw*180/Math.PI;
 const azimuth=((bearing%360)+360)%360,yaw=rad(180-azimuth),c=Math.cos(yaw),s=Math.sin(yaw);
 const toAxes=(p:Point)=>({x:p.x*c-p.z*s,z:p.x*s+p.z*c});
 const toRoof=(x:number,z:number)=>({x:x*c+z*s,z:-x*s+z*c});
 const boundary=corners({x:0,z:0,yaw:0,...roof});
 const plan=boundary.map(toAxes);
 const left=Math.min(...plan.map(p=>p.x)),right=Math.max(...plan.map(p=>p.x));
 const north=Math.min(...plan.map(p=>p.z)),south=Math.max(...plan.map(p=>p.z));
 const span=south-north;
 const ridge=north+span*(shelter.double?shelter.canopy.ridgeFraction??.5:.5);
 const northRun=shelter.double?ridge-north:span,southRun=shelter.double?south-ridge:span;
 const run=Math.min(northRun,southRun);
 const low=shelter.clearance;
 const rise=shelter.canopy.heightMode==='heights'?shelter.canopy.highHeight-low:run*Math.tan(rad(shelter.canopy.angle));
 const northSlope=rise/northRun,southSlope=rise/southRun,slope=Math.max(northSlope,southSlope);
 const high=low+rise,angle=Math.atan(slope)*180/Math.PI;
 const heightAt=(z:number)=>shelter.double?high-(z<ridge?(ridge-z)*northSlope:(z-ridge)*southSlope):low+(south-z)*slope;
 return {azimuth,yaw,left,right,north,south,ridge,run,low,high,angle,slope,northSlope,southSlope,heightAt,toRoof,toAxes};
}

type CanopyInterval={start:number;end:number;walkways:number;align:'start'|'center'|'end'};
type CanopyBand=CanopyInterval&{slope:number};

/** Reserve the exact clear width between groups of full modules on one axis. */
function groupPanelCenters(interval:CanopyInterval,panelSize:number,gap:number,laneWidth:number){
 const available=interval.end-interval.start;
 const count=Math.floor((available-interval.walkways*(laneWidth-gap)+gap+1e-7)/(panelSize+gap));
 const groupCount=interval.walkways+1;
 if(count<groupCount)return [];
 const used=count*panelSize+(count-groupCount)*gap+interval.walkways*laneWidth;
 const remainder=Math.max(0,available-used);
 let start=interval.start+remainder*(interval.align==='end'?1:interval.align==='center'?.5:0);
 return Array.from({length:groupCount},(_,i)=>{
  const panels=Math.floor((i+1)*count/groupCount)-Math.floor(i*count/groupCount);
  const group=Array.from({length:panels},(_,r)=>start+panelSize/2+r*(panelSize+gap));
  start+=panels*panelSize+(panels-1)*gap+laneWidth;
  return group;
 });
}

function lanesBetween(groups:number[][],axis:CanopyLane['axis'],size:number):CanopyLane[]{
 return groups.slice(1).map((group,i)=>({axis,start:groups[i].at(-1)!+size/2,end:group[0]-size/2}));
}

export function solarCanopyLayout(roof:Footprint,obstacles:Obstacle[],options:{carport:SolarCanopy;module?:ModuleSpec;edge:number;limit?:number;roofYaw?:number;baseHeight?:number;bearingOutline?:Point[];parapetWalls?:Obstacle[];neighborBlocked?:(array:PVArray)=>boolean}){
 const {carport:shelter,edge,neighborBlocked,baseHeight=CANOPY_GROUND}=options;
 const module=options.module??defaultModule,limit=options.limit??MAX_PROJECT_PANELS;
 if(!validSolarCanopy(shelter)||!validModule(module)||module.kind==='lightweight'
  ||![roof.width,roof.depth,edge].every(Number.isFinite)||roof.width<=0||roof.depth<=0||edge<0
  ||!Number.isInteger(limit)||limit<0||limit>MAX_PROJECT_PANELS)throw Error(tx('光伏棚参数无效，请检查棚顶和组件规格'));
 const profile=solarCanopyProfile(roof,shelter,options.roofYaw);
 if(profile.slope>1+1e-7||profile.high>MAX_CANOPY_HIGH_HEIGHT+1e-7)throw Error(tx('高度差过大，光伏棚的最大倾角为 45°'));
 const walls=options.parapetWalls??[];
 const frame=canopyFrameSpec(profile.high),beamDrop=canopyBeamInset(frame)+frame.beamDepth;
 const solids=obstacles.filter(o=>o.kind!=='keepout').map(o=>({...o,baseHeight:o.baseHeight??baseHeight}));
 const wallFootprints=[...walls,...solids]
  .filter(wall=>(wall.baseHeight??0)+wall.height>=baseHeight+profile.low-beamDrop-1e-7)
  .map(wall=>({wall,top:(wall.baseHeight??0)+wall.height,outline:corners(wall).map(profile.toAxes)}));
 const northSlope=Math.min(profile.northSlope,1),southSlope=Math.min(profile.southSlope,1);
 const {walkways,crossWalkways=0,walkwayWidth}=shelter.canopy;
 const arrays:PVArray[]=[];
 let count=0,capped=false;
 const lanes:CanopyLane[]=[];
 const innerWidth=roof.width-2*edge,innerDepth=roof.depth-2*edge;
 const boundary=innerWidth>0&&innerDepth>0?corners({x:0,z:0,yaw:0,width:innerWidth,depth:innerDepth}).map(profile.toAxes):[];
 const result=()=>{
  const first=arrays[0];
  if(first){
   const anchor=profile.toAxes(first);
   const localOutline=(ring:Point[])=>ring.map(profile.toAxes).map(p=>({x:p.x-anchor.x,z:p.z-anchor.z}));
   first.canopyPlan={
    boundary:boundary.map(p=>({x:p.x-anchor.x,z:p.z-anchor.z})),
    high:profile.high,highZ:(shelter.double?profile.ridge:profile.north)-anchor.z,
    slope:northSlope,double:shelter.double,
    ...(northSlope!==southSlope?{southSlope}:{}),
    lanes:lanes.map(lane=>({...lane,start:lane.start-anchor[lane.axis],end:lane.end-anchor[lane.axis]})),
    ...(options.baseHeight===undefined?{}:{baseHeight}),
    ...(options.bearingOutline?{bearingOutline:localOutline(options.bearingOutline)}:{}),
    ...(roof.outline?{supportOutline:localOutline(roof.outline)}:{}),
    ...(options.baseHeight===undefined&&obstacles.length?{supportExclusions:obstacles
     .filter(o=>overlaps(o,{...roof,x:0,z:0,yaw:0})).map(o=>localOutline(corners(o)))}:{}),
   };
  }
  return {arrays,count,capped,rowGap:0,actual:0,recommended:0,shortened:false};
 };
 if(!boundary.length)return result();
 const ridgeLane=shelter.double&&(walkways>0||crossWalkways>0);
 const seam=ridgeLane?walkwayWidth:module.gap/Math.hypot(1,(northSlope+southSlope)/2);
 const extraLanes=Math.max(0,walkways-1);
 const north=Math.min(...boundary.map(p=>p.z)),south=Math.max(...boundary.map(p=>p.z));
 const left=Math.min(...boundary.map(p=>p.x)),right=Math.max(...boundary.map(p=>p.x));
 const bands:CanopyBand[]=shelter.double?[
  {start:north,end:profile.ridge-seam/2,walkways:Math.floor(extraLanes/2),slope:northSlope,align:'end'},
  {start:profile.ridge+seam/2,end:south,walkways:Math.ceil(extraLanes/2),slope:-southSlope,align:'start'},
 ]:[{start:north,end:south,walkways,slope:-northSlope,align:'center'}];
 const columnGroups=groupPanelCenters({start:left,end:right,walkways:crossWalkways,align:'center'},module.width,module.gap,walkwayWidth);
 const groups=bands.map(band=>{
  const k=1/Math.hypot(1,band.slope),panelDepth=module.length*k;
  return {band,panelDepth,rows:groupPanelCenters(band,panelDepth,module.gap*k,walkwayWidth)};
 });
 if(crossWalkways&&!columnGroups.length||(walkways||ridgeLane)&&groups.some(group=>!group.rows.length)){
  throw Error(tx('棚面尺寸不足以保留设定的检修通道，请减少通道数量或宽度'));
 }
 if(ridgeLane)lanes.push({axis:'z',start:profile.ridge-seam/2,end:profile.ridge+seam/2});
 lanes.push(...lanesBetween(columnGroups,'x',module.width));
 for(const {rows,panelDepth} of groups)lanes.push(...lanesBetween(rows,'z',panelDepth));
 const xLimit=roof.width/2-edge+1e-7,zLimit=roof.depth/2-edge+1e-7;
 const buildArray=(x:number,z:number,surfaceSlope:number,rows:number,cols:number):PVArray=>({
  ...initial,...profile.toRoof(x,z),id:`canopy-${arrays.length+1}`,name:tx('光伏棚阵列 {0}',arrays.length+1),
  rows,columns:cols,module,azimuth:profile.azimuth,portrait:true,tilt:0,connectedRows:true,mounting:'canopy',
  surface:{sx:0,sz:surfaceSlope,height:baseHeight+profile.heightAt(z)-PITCHED_PANEL_OFFSET},
 });
 type Run={x:number;columns:number;firstZ:number;lastZ:number;rows:number};
 for(const {band,rows:rowGroups,panelDepth} of groups)for(const group of rowGroups)for(const columns of columnGroups){
  let active=new Map<number,Run>();
  const addArray=(run:Run)=>arrays.push(buildArray(run.x,(run.firstZ+run.lastZ)/2,band.slope,run.rows,run.columns));
  for(const z of group){
   const current=new Map<number,Run>();
   let start=0,runColumns=0;
   const finishRun=()=>{
    if(!runColumns)return;
    const x=(columns[start]+columns[start+runColumns-1])/2,prev=active.get(start);
    if(prev?.columns===runColumns){
     current.set(start,{...prev,lastZ:z,rows:prev.rows+1});
     active.delete(start);
    }else current.set(start,{x,columns:runColumns,firstZ:z,lastZ:z,rows:1});
    runColumns=0;
   };
   for(let col=0;col<columns.length;col++){
    const x=columns[col];
    const candidate={...profile.toRoof(x,z),width:module.width,depth:panelDepth,yaw:profile.yaw};
    const panel=corners(candidate);
    const hitsParapet=wallFootprints.some(({wall,top,outline})=>{
     if(!overlaps(candidate,wall))return false;
     // Check the beam underside only where the module footprint crosses the wall.
     const crossing=[
      (p:Point)=>p.x-(x-module.width/2),(p:Point)=>x+module.width/2-p.x,
      (p:Point)=>p.z-(z-panelDepth/2),(p:Point)=>z+panelDepth/2-p.z,
     ].reduce(clipConvexHalfPlane,outline);
     return crossing.some(p=>baseHeight+profile.heightAt(p.z)-beamDrop<=top+1e-7);
    });
    if(!panel.every(p=>Math.abs(p.x)<=xLimit&&Math.abs(p.z)<=zLimit)||roof.outline&&!polygonContains(roof.outline,panel,edge)||hitsParapet
     ||neighborBlocked?.(buildArray(x,z,band.slope,1,1))){finishRun();continue;}
    if(count>=limit){capped=true;break;}
    if(!runColumns)start=col;
    runColumns++;count++;
   }
   finishRun();
   active.forEach(addArray);
   active=current;
   if(capped){active.forEach(addArray);return result();}
  }
  active.forEach(addArray);
 }
 return result();
}
