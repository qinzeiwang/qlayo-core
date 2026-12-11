import {createRoofOcclusion} from './array-shadows';
import {layoutAreaIssues} from './layout-area';
import {carportBoundary,carportSpan,isSolarCanopy} from './carport';
import {annexParapetHeight,corners,detect,DEFAULT_FRONT_HEIGHT,PITCHED_PANEL_OFFSET,type Point} from './domain';
import {gableParapetPlan} from './gable-parapet';
import {gableOuterLoop} from './gable-geometry';
import {insetRoof} from './flat-roof-shell';
import {layoutShadowSources,neighborRoofShadowZones,neighborShadowCasters,roofOcclusionZones} from './neighbor-shadows';
import {cross,insidePolygon} from './polygon';
import {gableSpans,roofHeight} from './pitched-roof';
import {pitchedShadowZones} from './pitched-shadow-zones';
import {geographicYaw,toWorld,type RoofDesign} from './roof-project';
import {shadowZones,type ShadowZone} from './shadow-zones';
import type {ShadowRays,SunRay} from './solar';
import {tx} from './i18n';
import {CANOPY_GROUND,solarCanopyProfile} from './solar-canopy';
/** Shadow keep-out zones on one roof, in roof coordinates. Carports have none. */
export function roofShadowZones(r:RoofDesign,rays:readonly SunRay[],referenceHeight=0):ShadowZone[]{
 return r.carport?[]:r.pitch?pitchedShadowZones(r.roof,r.obstacles,r.pitch,geographicYaw(r),rays,referenceHeight,r.wallHeight):shadowZones(r.roof,r.obstacles,r.wallHeight,geographicYaw(r),rays,referenceHeight);
}
export function roofPlacementIssues(r:RoofDesign){
 const outlines=new Map(r.canopyZones?.map(z=>[z.id,{...r.roof,outline:z.outline}]));
 return detect(r.arrays,r.obstacles,carportBoundary(r.roof,r.carport,r.layoutOptions.portrait),a=>a.canopyZoneId?outlines.get(a.canopyZoneId):undefined);
}
/** Conflicts on the active roof, as listed in the panel status. */
export function activeRoofIssues(r:RoofDesign,rays:readonly SunRay[],overlapping:RoofDesign[],roofs:readonly RoofDesign[]=[]){
 const model=createRoofOcclusion(r,rays,roofs);
 const shadowIssues=r.arrays.flatMap(a=>model.regions(a).map(zone=>({kind:"shadow" as const,ids:[a.id,zone.id],text:tx('{0} 进入{1}',a.name,zone.name)})));
 return [...layoutAreaIssues(r.arrays,r.layoutOptions),...roofPlacementIssues(r),...shadowIssues,...overlapping.map(o=>({kind:"boundary" as const,ids:r.arrays.map(a=>a.id),text:tx('与 {0} 屋面重叠',o.name)}))];
}
/** Shadow zones of all roofs in world coordinates, for the canvas. */
export function worldShadowZones(roofs:RoofDesign[],rays:readonly SunRay[]){
 return roofs.flatMap(r=>roofShadowZones(r,rays).map(z=>({...z,id:`${r.id}/${z.id}`,topOnly:!!r.pitch,elevation:(r.flatHeight??3.5)-3.5,points:z.points.map(p=>toWorld(p,r))})));
}
/** Conflicts on all roofs for the canvas; ids are prefixed with the roof id. */
export function worldIssues(roofs:RoofDesign[],rays:readonly SunRay[],includeNeighbors=true){
 const sources=layoutShadowSources(roofs,includeNeighbors);
 return roofs.flatMap(r=>{
  const issues=[...layoutAreaIssues(r.arrays,r.layoutOptions),...roofPlacementIssues(r)];
  if(rays.length){
   const model=createRoofOcclusion(r,rays,sources);
   for(const array of r.arrays)for(const zone of model.regions(array)){
    issues.push({kind:'shadow',ids:[array.id],text:zone.name});
   }
  }
  return issues.map(i=>({...i,ids:i.ids.map(id=>`${r.id}/${id}`)}));
 });
}
/** Actual shaded module surfaces, rather than a shadow mask on the roof below. */
export function worldPanelShadowZones(roofs:RoofDesign[],rays:readonly SunRay[],includeNeighbors=true){
 const sources=layoutShadowSources(roofs,includeNeighbors);
 return roofs.flatMap(r=>{const model=createRoofOcclusion(r,rays,sources);return r.arrays.flatMap(a=>model.regions(a,true).map(z=>({...z,id:`${r.id}/${a.id}/${z.id}`,points:z.points.map(p=>toWorld(p,r))})));});
}

/** Portion of an edge covered by another counterclockwise convex shadow. */
function coveredInterval(a:Point,b:Point,polygon:Point[],preferOther:boolean){
 let start=0,end=1;
 for(let i=0;i<polygon.length;i++){
  const p=polygon[i],q=polygon[(i+1)%polygon.length];
  const from=cross(p,q,a),to=cross(p,q,b);
  if(Math.abs(from)<1e-8&&Math.abs(to)<1e-8){
   // Opposite directions share an interior seam. Identical directions keep one copy.
   if(!preferOther&&(q.x-p.x)*(b.x-a.x)+(q.z-p.z)*(b.z-a.z)>0)return;
   continue;
  }
  if(from<0&&to<0)return;
  if(from<0)start=Math.max(start,from/(from-to));
  else if(to<0)end=Math.min(end,from/(from-to));
  if(start>=end)return;
 }
 return {start,end};
}

function shadowBoundary(roof:RoofDesign,rays:ShadowRays,roofs:readonly RoofDesign[]){
 const samples=new Map<string,Point[][]>();
 const frontHeight=roof.pitch?PITCHED_PANEL_OFFSET:roof.layoutOptions.frontHeight??DEFAULT_FRONT_HEIGHT;
 const hasGableParapet=roof.pitch?.kind==='gable'&&roof.wallHeight>0;
 const useRoofOcclusion=!!rays.envelopes||roof.pitch?.kind==='gable'||!!roof.canopyZones?.length||roof.obstacles.some(o=>annexParapetHeight(o.topLayout)>0);
 const neighbors=useRoofOcclusion?[]:neighborShadowCasters(roof,roofs,rays);
 const zones=useRoofOcclusion?roofOcclusionZones(roof,createRoofOcclusion(roof,rays,roofs),frontHeight):rays.flatMap(ray=>[...roofShadowZones(roof,[ray],frontHeight),...neighborRoofShadowZones(roof,neighbors,[ray],frontHeight)]);
 for(const zone of zones){
   // Treat the four connected sides as one shadow when outlining the envelope.
   const id=hasGableParapet&&/^(?:shadow-)?wall-[0-3]$/.test(zone.id)?'gable-parapet':zone.id;
   const polygons=samples.get(id)??[];
   polygons.push(zone.points);
   samples.set(id,polygons);
 }
 const segments:[Point,Point][]=[];
 for(const polygons of samples.values()){
  polygons.forEach((polygon,index)=>polygon.forEach((a,i)=>{
   const b=polygon[(i+1)%polygon.length];
   const covered=polygons.flatMap((other,j)=>{
    const interval=j===index?undefined:coveredInterval(a,b,other,j<index);
    return interval?[interval]:[];
   }).sort((l,r)=>l.start-r.start);
   const at=(t:number)=>({x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z)});
   let cursor=0;
   for(const {start,end} of covered){
    if(start-cursor>1e-8)segments.push([at(cursor),at(start)]);
    cursor=Math.max(cursor,end);
   }
   if(1-cursor>1e-8)segments.push([at(cursor),b]);
  }));
 }
 return segments;
}

function carportShadowHeight(roof:RoofDesign,p:Point){
 const carport=roof.carport!;
 if(isSolarCanopy(carport)){
  const profile=solarCanopyProfile(roof.roof,carport,geographicYaw(roof));
  return CANOPY_GROUND+profile.heightAt(p.x*Math.sin(profile.yaw)+p.z*Math.cos(profile.yaw));
 }
 const {slope,wing,centerGap}=carportSpan(carport,roof.moduleSpec);
 const across=roof.layoutOptions.portrait?p.x:p.z;
 const offset=carport.double?Math.abs(across)-(wing+centerGap)/2:across*(carport.slopeSign??1);
 return -3.5+carport.clearance+.25+(wing/2+offset)*slope;
}

/** Roof-local check boundaries, clipped to the footprint and draped over the ridge. */
export function winterCheckLines(roofs:RoofDesign[],rays:ShadowRays,includeNeighbors=true){
 const positions:number[]=[];
 const sources=layoutShadowSources(roofs,includeNeighbors);
 for(const roof of roofs){
  if(roof.shadingOnly)continue;
  const pitch=roof.pitch;
  const footprint=pitch?.kind==='gable'&&roof.wallHeight>0
   ?(roof.roof.outline||pitch.spans?insetRoof(gableOuterLoop(roof.roof),.2).inner:gableParapetPlan(roof.roof,pitch,roof.wallHeight).deck)
   :roof.carport?[]:corners({...roof.roof,x:0,z:0,yaw:0});
  const breaks=pitch?.kind==='gable'?gableSpans(roof.roof,pitch).flatMap(s=>[s.start,(s.start+s.end)/2,s.end]):[];
  for(const [a,b] of shadowBoundary(roof,rays,sources)){
   const dx=b.x-a.x,dz=b.z-a.z;
   const cuts=[0,1];
   for(let j=0;j<footprint.length;j++){
    const c=footprint[j],d=footprint[(j+1)%footprint.length];
    const ex=d.x-c.x,ez=d.z-c.z,den=dx*ez-dz*ex;
    if(Math.abs(den)<1e-9)continue;
    const x=c.x-a.x,z=c.z-a.z,t=(x*ez-z*ex)/den,u=(x*dz-z*dx)/den;
    if(t>0&&t<1&&u>=0&&u<=1)cuts.push(t);
   }
   if(pitch?.kind==='gable'){
    const va=a[pitch.axis],vb=b[pitch.axis],dv=vb-va;
    if(Math.abs(dv)>1e-9)for(const br of breaks){const t=(br-va)/dv;if(t>0&&t<1)cuts.push(t);}
   }
   cuts.sort((a,b)=>a-b);
   const at=(t:number)=>({x:a.x+t*dx,z:a.z+t*dz});
   for(let j=1;j<cuts.length;j++){
    const start=cuts[j-1],end=cuts[j];
    if(end-start<1e-9||(footprint.length&&!insidePolygon(at((start+end)/2),footprint)))continue;
    for(const t of [start,end]){
     const local=at(t),world=toWorld(local,roof);
     const y=roof.carport?carportShadowHeight(roof,local):pitch?roofHeight(roof.roof,pitch,local.x,local.z):(roof.flatHeight??3.5)-3.5;
     positions.push(world.x,y+.035,world.z);
    }
   }
  }
 }
 return new Float32Array(positions);
}
