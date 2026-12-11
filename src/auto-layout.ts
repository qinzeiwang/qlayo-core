import {removeIsolatedPanels} from './isolated-panels';
import {tx} from './i18n';
import {createPanelOcclusion,type ShadowCaster} from './panel-occlusion';
import {activeLayoutAreas,inLayoutAreas,layoutAreaProblem,type LayoutAreaOptions} from './layout-area';
import {centerLayout} from './center-layout';
import {polygonContains,signedArea,type Footprint} from './polygon';
import {buildingContext} from './building-top';
import { MAX_FLAT_TABLE_ROWS, MAX_PROJECT_PANELS } from './project-limits';
import { carportLayout, type CarportOptions } from './carport';
import { CANOPY_GROUND } from './solar-canopy';
import { standardPitchedLayout } from './standard-pitched-layout';
import { pitchedLayout, type RoofPitch } from './pitched-roof';
import { gableSelfShadowCasters } from './gable-geometry';
import {recommendedGap} from './solar';
import {layoutShadowRays,type ShadowWindow} from './shadow-check';
import {slopedObstacleHeights} from './building-top';
import {pitchedParapetCasters} from './pitched-shadow-zones';
import { parapets } from './shadow-zones';
import { corners, geometry, initial, overlaps, defaultModule, DEFAULT_FRONT_HEIGHT, annexParapetHeight, annexParapetThickness, validModule, type ModuleSpec, type Obstacle, type PVArray } from './domain';

export type LayoutOptions = LayoutAreaOptions&{
  removeIsolated?:boolean;
  shadowLatitude?:number;
  shadowWindow?:ShadowWindow;
  shadowIgnored?:boolean;
  carport?:CarportOptions;
  pitch?: RoofPitch;
  direction?: number; roofEdge?: number; azimuth?: number; azimuthMode?: 'auto' | 'manual'; portrait: boolean; tilt: number; edge: number; ridgeEdge?: number; gap: number; maxColumns: number;
  roofYaw?: number; limit?: number; wallHeight?: number; module?: ModuleSpec; tableRows?: number;
  frontHeight?:number;
  alignment?: 'edge' | 'center';
  spacingMode?: 'solar' | 'manual'; rowGap?: number;
  // Legacy file fields, unused by the connected-table layout.
  maxRows?: number; arrayGapY?: number;
};
export const DEFAULT_WORKBENCH_ALIGNMENT='center';
export const layoutDirection=(o:Pick<LayoutOptions,'direction'|'portrait'>)=>o.direction??(o.portrait?0:1);
export const normalizeAzimuth=(degrees:number)=>((degrees%360)+360)%360;
/** Direction facing out from an actual roof edge, in roof-local degrees. */
export function roofEdgeAzimuth(roof:Footprint,index:number){
 const outline=roof.outline;
 if(!outline)return normalizeAzimuth(index*90);
 if(!Number.isInteger(index)||index<0||index>=outline.length)return 180;
 const a=outline[index],b=outline[(index+1)%outline.length];
 const bearing=Math.atan2(b.z-a.z,b.x-a.x)*180/Math.PI;
 return normalizeAzimuth(bearing+(signedArea(outline)<0?180:0));
}
/** Resolve the active roof edge index for edge-aligned layouts (explicit roofEdge or matching legacy direction). */
export function resolvedRoofEdge(o:LayoutOptions,roof:Footprint):number|undefined{
 if(o.azimuth!==undefined)return undefined;
 const edgeCount=roof.outline?.length??4;
 if(o.roofEdge!==undefined)return Number.isInteger(o.roofEdge)&&o.roofEdge>=0&&o.roofEdge<edgeCount?o.roofEdge:undefined;
 const target=normalizeAzimuth(180+90*layoutDirection(o));
 for(let index=0;index<edgeCount;index++){
  const delta=Math.abs(normalizeAzimuth(roofEdgeAzimuth(roof,index)-target+180)-180);
  if(delta<1e-6)return index;
 }
 return undefined;
}
export const localLayoutAzimuth=(o:LayoutOptions,roof?:Footprint)=>o.azimuth===undefined
 ? o.roofEdge!==undefined&&roof?roofEdgeAzimuth(roof,o.roofEdge):normalizeAzimuth(180+90*layoutDirection(o))
 : normalizeAzimuth(o.azimuth+(o.roofYaw??0)*180/Math.PI);
export const layoutAzimuth=(o:LayoutOptions,roof?:Footprint)=>o.azimuth===undefined
 ? normalizeAzimuth(localLayoutAzimuth(o,roof)-(o.roofYaw??0)*180/Math.PI)
 : normalizeAzimuth(o.azimuth);
export function tableSpacing(options: LayoutOptions,roof?:Footprint) {
  const module = options.module ?? defaultModule;
  const rows = options.tableRows ?? 1;
  const slopeLength = rows * module.length + (rows - 1) * module.gap;
  const recommended = recommendedGap(slopeLength, options.tilt, layoutAzimuth(options,roof),options.shadowLatitude,options.shadowWindow?layoutShadowRays(options):undefined);
  const requested = options.rowGap ?? 0;
  const actual = options.spacingMode === 'manual' ? requested : Math.max(requested, recommended);
  return { recommended, actual, shortened: actual < recommended };
}

// Scan connected table strips, shortening individual columns where clearance is limited.
function baseAutoLayout(roof: Footprint, obstacles: Obstacle[], options: LayoutOptions,neighbors:readonly ShadowCaster[]=[]) {
  const rays=layoutShadowRays(options),yaw=options.roofYaw??0;
  if(options.carport?.canopy){
    const groundObjects=obstacles.map(o=>({...o,baseHeight:CANOPY_GROUND}));
    const neighborBlocked=neighbors.length||obstacles.some(o=>o.kind!=='keepout')
      ?createPanelOcclusion(roof,groundObjects,0,yaw,rays,neighbors).blocked:undefined;
    return carportLayout(roof,obstacles,{...options,carport:options.carport,neighborBlocked});
  }
  const selfCasters=options.pitch?.kind==='gable'&&options.pitch.spans&&options.pitch.spans.length>1?gableSelfShadowCasters(roof,options.pitch,tx('相邻坡面')):[];
  const allNeighbors=selfCasters.length?[...neighbors,...selfCasters]:neighbors;
  const usePitchedOcclusion=!!options.pitch;
  const pitchedObjects=usePitchedOcclusion?[...obstacles.map(o=>({...o,...slopedObstacleHeights(roof,options.pitch!,o)})),...pitchedParapetCasters(roof,options.pitch!,options.wallHeight??0)]:[];
  const neighborBlocked=allNeighbors.length||pitchedObjects.length?createPanelOcclusion(roof,pitchedObjects,0,yaw,rays,allNeighbors).blocked:undefined;
  if(options.carport)return carportLayout(roof,obstacles,{...options,carport:options.carport,neighborBlocked});
  const lightweight=options.module?.kind==='lightweight'||(options.module?.kind===undefined&&!!options.pitch);
  if(lightweight)return pitchedLayout(roof,obstacles,{...options,
   neighborBlocked:!options.pitch?createPanelOcclusion(roof,obstacles,options.wallHeight??.32,yaw,rays,allNeighbors).blocked:neighborBlocked,
   forbidden:[],
   pitch:options.pitch??{kind:'single',axis:'z',high:-1,percent:0,eave:3.5}});
  if(options.pitch)return standardPitchedLayout(roof,obstacles,options,neighborBlocked);
  if (![roof.width, roof.depth, options.tilt, options.edge, options.gap, options.maxColumns].every(Number.isFinite) || roof.width <= 0 || roof.depth <= 0 || options.edge < 0 || options.gap < 0 || options.tilt < 0 || options.tilt > 60 || !Number.isInteger(options.maxColumns) || options.maxColumns < 1 || options.maxColumns > 100) throw new Error(tx('排布参数无效'));
  if(!Number.isFinite(options.roofYaw??0)||!Number.isInteger(options.limit??MAX_PROJECT_PANELS)||(options.limit??MAX_PROJECT_PANELS)<0||(options.limit??MAX_PROJECT_PANELS)>MAX_PROJECT_PANELS)throw new Error(tx('屋面角度或项目数量上限无效'));
  const module = options.module ?? defaultModule, rows = options.tableRows ?? 1;
  if (!validModule(module) || !Number.isInteger(rows) || rows < 1 || rows > MAX_FLAT_TABLE_ROWS || !Number.isFinite(options.rowGap ?? 0) || (options.rowGap ?? 0) < 0 || !['solar', 'manual'].includes(options.spacingMode ?? 'solar')) throw new Error(tx('组件或连排规则无效'));
  if(options.frontHeight!==undefined&&(!Number.isFinite(options.frontHeight)||options.frontHeight<.2||options.frontHeight>10))throw new Error(tx('组件前沿高度应为 0.2–10 m'));
  if(!['edge','center'].includes(options.alignment??'edge'))throw new Error(tx('布置对齐方式无效'));
  const q=layoutDirection(options);if(!Number.isInteger(q)||q<0||q>3)throw new Error(tx('组件朝向无效'));
  if(options.azimuth!==undefined&&(!Number.isFinite(options.azimuth)||options.azimuth<0||options.azimuth>=360))throw new Error(tx('组件朝向无效'));
  if(options.roofEdge!==undefined&&(!Number.isInteger(options.roofEdge)||options.roofEdge<0||options.roofEdge>=(roof.outline?.length??4)))throw new Error(tx('组件朝向无效'));
  const azimuth=localLayoutAzimuth(options,roof);
  const angle=(azimuth-180)*Math.PI/180;
  const rotated=Math.abs(Math.sin(2*angle))>1e-7;
  const turned=Math.abs(Math.cos(angle))<1e-7;
  const spacing = tableSpacing(options,roof), rowGap = spacing.actual;
  const occlusion=createPanelOcclusion(roof,obstacles,options.wallHeight??.32,yaw,rays,neighbors);
  const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
  const localRoof=rotated?{width:roof.width*c+roof.depth*s,depth:roof.width*s+roof.depth*c}:turned?{width:roof.depth,depth:roof.width}:roof;
  const boundary=roof.outline??(rotated?corners({x:0,z:0,yaw:0,...roof}):undefined);
  const areas=activeLayoutAreas(options);
  const scanArea=areas.length?areas.flat().map(p=>({x:p.x*Math.cos(angle)+p.z*Math.sin(angle),z:-p.x*Math.sin(angle)+p.z*Math.cos(angle)})):undefined;
  const local = (x: number, z: number) => ({x:x*Math.cos(angle)-z*Math.sin(angle),z:x*Math.sin(angle)+z*Math.cos(angle)});
  const template = { ...initial, frontHeight:options.frontHeight??DEFAULT_FRONT_HEIGHT, module, rows, connectedRows: true, columns: 1, portrait: true, tilt: options.tilt, azimuth, rowGap };
  const left=Math.max(-localRoof.width/2+options.edge,scanArea?Math.min(...scanArea.map(p=>p.x)):-Infinity);
  const start=Math.max(-localRoof.depth/2+options.edge,scanArea?Math.min(...scanArea.map(p=>p.z)):-Infinity);
  const right=Math.min(localRoof.width/2-options.edge,scanArea?Math.max(...scanArea.map(p=>p.x)):Infinity),bottom=Math.min(localRoof.depth/2-options.edge,scanArea?Math.max(...scanArea.map(p=>p.z)):Infinity);
  const limit=options.limit??MAX_PROJECT_PANELS;
  const bandGeometry=Array.from({length:rows},(_,i)=>geometry({...template,rows:i+1}));
  const scan=(step:1|-1,xOffset=0,fromBottom=false,keepOppositeEnd=false)=>{
    const arrays:PVArray[]=[];
    let count=0,leadingDistance=0,hasPartialColumns=false;
    const rowSpecs:{z:number;bandRows:number;g:typeof bandGeometry[number]}[]=[];
    if(!fromBottom){
      for(let top=start;top<bottom;){
        let bandRows=rows;
        while(bandRows>0&&top+bandGeometry[bandRows-1].depth>bottom+1e-7)bandRows--;
        if(!bandRows)break;
        const g=bandGeometry[bandRows-1];
        rowSpecs.push({z:top+g.depth/2,bandRows,g});
        top+=g.depth+rowGap;
      }
    }else{
      for(let bot=bottom;bot>start;){
        let bandRows=rows;
        while(bandRows>0&&bot-bandGeometry[bandRows-1].depth<start-1e-7)bandRows--;
        if(!bandRows)break;
        const g=bandGeometry[bandRows-1];
        rowSpecs.push({z:bot-g.depth/2,bandRows,g});
        bot-=g.depth+rowGap;
      }
      rowSpecs.reverse();
    }
    for(const {z,bandRows,g} of rowSpecs){
      const bandTemplate={...template,rows:bandRows};
      const tableHeightOffset=(chosen:number)=>(bandRows-chosen)*(g.l+module.gap)*Math.sin(g.tilt);
      let run:number[]=[],runRows=bandRows,runZ=z,runHeightOffset=0,firstFullDistance:number|undefined;
      const flush=()=>{
        if(!run.length)return;
        arrays.push({...bandTemplate,rows:runRows,...(runRows<bandRows?{tableHeightOffset:runHeightOffset}:{}),id:`auto-${arrays.length+1}`,name:tx('阵列 {0}',arrays.length+1),...local((run[0]+run[run.length-1])/2,runZ),columns:run.length});
        run=[];
      };
      const fits=(x:number,centerZ:number,chosenRows:number,heightOffset:number)=>{
        const position=local(x,centerZ);
        const candidate={...position,width:g.w,depth:bandGeometry[chosenRows-1].depth,yaw:g.yaw};
        const points=areas.length||boundary?corners(candidate):[];
        return inLayoutAreas(areas,points)
          &&(!boundary||polygonContains(boundary,points,options.edge))
          &&!obstacles.some(o=>overlaps(candidate,o))
          &&!occlusion.blocked({...bandTemplate,...position,rows:chosenRows,tableHeightOffset:heightOffset});
      };
      const begin=(step===1?left+g.w/2:right-g.w/2)+step*xOffset;
      const end=step===1?right-g.w/2:left+g.w/2;
      if(step*(end-begin)<-1e-7)break;
      for(let x=begin;step*(x-end)<=1e-7;){
        let chosen=bandRows,chosenZ=z,chosenHeightOffset=0;
        for(;chosen>0;chosen--){
          const halfDepth=bandGeometry[chosen-1].depth/2;
          chosenZ=keepOppositeEnd?z+g.depth/2-halfDepth:z-g.depth/2+halfDepth;
          chosenHeightOffset=keepOppositeEnd?0:tableHeightOffset(chosen);
          if(fits(x,chosenZ,chosen,chosenHeightOffset))break;
        }
        hasPartialColumns ||= bandRows>1&&chosen<bandRows;
        let full=false;
        if(!chosen)flush();
        else{
          if(chosen===bandRows)firstFullDistance??=Math.abs(x-(step===1?left+g.w/2:right-g.w/2));
          if(count+chosen>limit){flush();return {arrays,count,capped:true,hasPartialColumns,leadingDistance:leadingDistance+(firstFullDistance??Math.abs(end-begin))};}
          if(run.length&&(chosen!==runRows||chosenZ!==runZ))flush();
          runRows=chosen;runZ=chosenZ;runHeightOffset=chosenHeightOffset;run.push(x);count+=chosen;
          full=run.length===options.maxColumns;
          if(full)flush();
        }
        // Blocked columns never consume a slot. Only a full run inserts a table gap.
        x+=step*(g.w+(full?options.gap:module.gap));
      }
      flush();
      leadingDistance+=firstFullDistance??Math.abs(end-begin);
    }
    return {arrays,count,capped:false,hasPartialColumns,leadingDistance};
  };
  const score=(candidate:ReturnType<typeof scan>)=>{
   const arrays=options.removeIsolated?removeIsolatedPanels(candidate.arrays):candidate.arrays;
   const panels=(a:PVArray)=>a.rows*a.columns;
   return {
    packing:[
     arrays.reduce((total,a)=>total+panels(a),0),
     arrays.reduce((total,a)=>total+(a.columns===options.maxColumns?panels(a):0),0),
     arrays.reduce((total,a)=>total+(a.rows===rows?panels(a):0),0),
    ],
    distance:-Math.round(candidate.leadingDistance*1000),
    groups:-arrays.length,
   };
  };
  const better=(a:number[],b:number[])=>{
   const i=a.findIndex((value,index)=>value!==b[index]);
   return i>=0&&a[i]>b[i];
  };
  let best=scan(1),bestScore=score(best),hasPartialColumns=best.hasPartialColumns;
  const tryCandidate=(candidate:ReturnType<typeof scan>,oppositeEnd=false)=>{
   hasPartialColumns ||= candidate.hasPartialColumns;
   const s=score(candidate);
   const rank=(result:typeof s)=>oppositeEnd?[...result.packing,result.groups]:[...result.packing,result.distance,result.groups];
   if(better(rank(s),rank(bestScore))){best=candidate;bestScore=s;}
  };
  tryCandidate(scan(-1));
  if(!best.capped&&(boundary||areas.length||hasPartialColumns||(options.wallHeight??.32)>0)){
   tryCandidate(scan(1,0,true));
   tryCandidate(scan(-1,0,true));
  }
  const angledEdges=rotated||[...(roof.outline?[roof.outline]:[]),...areas].some(ring=>ring.some((a,i)=>{
   const b=ring[(i+1)%ring.length];return Math.abs(a.x-b.x)>1e-6&&Math.abs(a.z-b.z)>1e-6;
  }));
  // An isolated parapet can favour a half-column shift on an otherwise regular roof.
  const phases=angledEdges?[.25,.5,.75]:!obstacles.length&&!areas.length&&(options.wallHeight??.32)>0?[.5]:[];
  if(!best.capped&&phases.length){
   const pitch=bandGeometry[0].w+module.gap;
   for(const phase of phases){
    tryCandidate(scan(1,phase*pitch));
    tryCandidate(scan(-1,phase*pitch));
   }
  }
  if(hasPartialColumns&&!best.capped&&bestScore.packing[0]<limit){
   // A shortened run keeps the same end throughout any candidate.
   tryCandidate(scan(1,0,false,true),true);
   tryCandidate(scan(-1,0,false,true),true);
  }
  const arrays=options.alignment==='center'?centerLayout(best.arrays,roof,options.edge,obstacles,[],areas,occlusion.blocked):best.arrays;
  return {arrays,count:best.count,capped:best.capped,rowGap,...spacing};
}

// Child roof panels remain in the owning roof's array list so all reports count them once.
export function autoLayout(roof:Footprint,obstacles:Obstacle[],options:LayoutOptions,neighbors:readonly ShadowCaster[]=[]){
 const areaProblem=layoutAreaProblem(options,roof);if(areaProblem)throw new Error(areaProblem);
 if(activeLayoutAreas(options).length&&(options.pitch||options.carport||options.module?.kind==='lightweight'))throw new Error(tx('限定布置区域目前用于平屋面标准组件，请先关闭区域限制'));
 if(options.shadowIgnored)throw new Error(tx('必须填写项目地点或经纬度，阴影校核不能跳过'));
 for(const o of obstacles)if(o.topLayout&&(!Number.isFinite(o.topLayout.tilt)||o.topLayout.tilt<0||o.topLayout.tilt>60||!Number.isFinite(o.topLayout.edge)||o.topLayout.edge<0||o.topLayout.edge>20||!Number.isFinite(annexParapetHeight(o.topLayout))||annexParapetHeight(o.topLayout)<0||annexParapetHeight(o.topLayout)>5))throw new Error(tx("附属建筑顶部参数无效"));
 if(roof.outline&&(options.carport||(options.pitch&&options.pitch.kind!=='gable')))throw new Error(tx("多段线轮廓仅支持平屋面、双坡屋面、连坡屋面和障碍建筑"));
 if(options.shadowLatitude!==undefined&&(!Number.isFinite(options.shadowLatitude)||Math.abs(options.shadowLatitude)>90))throw new Error(tx('阴影校核纬度无效'));
 if(!layoutShadowRays(options).length)throw new Error(options.shadowWindow?tx('选定校核时段没有有效日照，请调整阴影校核设置'):tx('所在地冬至没有有效日照，需另定校核时段；当前自动校核不适用'));
 const result=baseAutoLayout(roof,obstacles,options,neighbors);if(options.carport)return result;
 const arrays=[...result.arrays];let count=result.count,capped=!!result.capped;const limit=options.limit??MAX_PROJECT_PANELS;
 for(const host of obstacles.filter(o=>o.kind!=='keepout'&&o.topLayout?.enabled)){
  const ctx=buildingContext(roof,options.pitch,options.pitch?obstacles:[...obstacles,...parapets(roof,options.wallHeight??.32)],host),top=host.topLayout!;
  if(count>=limit){capped=true;break;}
  const parentAreas=activeLayoutAreas(options),cHost=Math.cos(host.yaw),sHost=Math.sin(host.yaw);
  const hostAreas=parentAreas.map(area=>area.map(p=>{const x=p.x-host.x,z=p.z-host.z;return {x:x*cHost-z*sHost,z:x*sHost+z*cHost};}));
  const hostCasters=neighbors.map(caster=>({...caster,vertices:caster.vertices.map(v=>{
   const x=v.x-host.x,z=v.z-host.z;
   return {x:x*cHost-z*sHost,z:x*sHost+z*cHost,y:v.y-ctx.height};
  })}));
  const edgeDirection=options.roofEdge!==undefined?{roofEdge:undefined,azimuth:layoutAzimuth(options,roof)}:{};
  const edge=annexParapetHeight(top)>0?Math.max(top.edge,annexParapetThickness(host)):top.edge;
  const upper=baseAutoLayout(host,ctx.objects,{...options,...edgeDirection,layoutArea:undefined,layoutAreas:hostAreas,pitch:undefined,carport:undefined,wallHeight:0,tilt:top.tilt,edge,tableRows:Math.min(MAX_FLAT_TABLE_ROWS,options.tableRows??1),roofYaw:(options.roofYaw??0)+host.yaw,limit:limit-count},hostCasters);
  const c=Math.cos(host.yaw),s=Math.sin(host.yaw);
  for(const a of upper.arrays)arrays.push({...a,id:`top-${host.id}-${a.id}`,name:tx('{0} 顶部 {1}',host.name,a.name),hostObstacleId:host.id,x:host.x+a.x*c+a.z*s,z:host.z-a.x*s+a.z*c,azimuth:a.azimuth-host.yaw*180/Math.PI,elevation:ctx.height+(a.elevation??0),...(a.surface?{surface:{...a.surface,height:a.surface.height+ctx.height}}:{})});
  count+=upper.count;capped=capped||!!upper.capped;
 }
 if(!options.removeIsolated)return {...result,arrays,count,capped};
 const retained=removeIsolatedPanels(arrays);
 return {...result,arrays:retained,count:retained.reduce((sum,array)=>sum+array.rows*array.columns,0),capped};
}
