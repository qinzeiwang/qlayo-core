import {roofCanopyShadows} from './roof-canopy';
import {flatRoofFootprint} from './flat-roof-shell';
import {ShapeUtils,Vector2} from 'three';
import {corners,footprint,PITCHED_PANEL_OFFSET,type Point} from './domain';
import {carportLayout,carportSpan} from './carport';
import {gableParapetPlan,gableCopingHeight} from './gable-parapet';
import {gableSlopeTriangles} from './gable-geometry';
import {maxRoofHeight,roofHeight,roofGradient} from './pitched-roof';
import {createPanelOcclusion,type ShadowCaster} from './panel-occlusion';
import {geographicYaw,toLocal,toWorld,worldObstacle,type RoofDesign} from './roof-project';
import {annexParapets,parapets} from './shadow-zones';
import {footprintParts} from './footprint-parts';
import type {ShadowRays} from './solar';
import {layoutShadowRays} from './shadow-check';

const ground=-3.5;
export const roofShadowDatum=(r:RoofDesign)=>r.pitch||r.carport?0:(r.flatHeight??3.5)-3.5;
const rectangle=(left:number,top:number,right:number,bottom:number)=>[
 {x:left,z:top},{x:right,z:top},{x:right,z:bottom},{x:left,z:bottom},
];
function roofPlanes(r:RoofDesign,trimParapet=false){
 const {width,depth,outline}=r.roof,x=width/2,z=depth/2;
 if(r.pitch?.kind==='hip')return gableSlopeTriangles(r.roof,r.pitch).map(item=>item.triangle);
 if(r.pitch?.kind==='gable'){
  if(outline||r.pitch.spans){
   return gableSlopeTriangles(r.roof,r.pitch,trimParapet&&r.wallHeight>0).map(item=>item.triangle);
  }
  const a=x-(trimParapet&&r.wallHeight>0?.2:0),b=z-(trimParapet&&r.wallHeight>0?.2:0);
  return r.pitch.axis==='x'?[rectangle(-a,-b,0,b),rectangle(0,-b,a,b)]:[rectangle(-a,-b,a,0),rectangle(-a,0,a,b)];
 }
 return outline?ShapeUtils.triangulateShape(outline.map(p=>new Vector2(p.x,p.z)),[]).map(face=>face.map(i=>outline[i])):[rectangle(-x,-z,x,z)];
}

/** Above-roof structures can reach a neighbor even when the roof itself cannot. */
export function adjacentObstacleCasters(source:RoofDesign,receiver:RoofDesign,minimumY:number,reach:number,radius:number):ShadowCaster[]{
 const datum=roofShadowDatum(receiver);
 return source.obstacles.flatMap(obstacle=>{
  if(obstacle.kind==='keepout'||obstacle.height<=0)return [];
  const world=worldObstacle(obstacle,source);
  return [world,...annexParapets(world)].flatMap(solid=>{
   const bottom=solid.baseHeight??ground,top=bottom+solid.height;
   if(top<=minimumY||Math.hypot(solid.x-receiver.x,solid.z-receiver.z)>radius+Math.hypot(solid.width,solid.depth)/2+(top-minimumY)*reach)return [];
   return footprintParts(solid).map(part=>{
    const ring=part.map(p=>toLocal(p,receiver));
    return {id:solid.id,name:solid.name,vertices:[...ring.map(p=>({...p,y:bottom-datum})),...ring.map(p=>({...p,y:top-datum}))]};
   });
  });
 });
}

/** Adjacent building prisms, transformed to the receiver's panel coordinates. */
export const layoutShadowSources=(roofs:readonly RoofDesign[],includeAll:boolean)=>includeAll?roofs:roofs.filter(roof=>roof.shadingOnly);

export function neighborShadowCasters(receiver:RoofDesign,roofs:readonly RoofDesign[],rays:ShadowRays=layoutShadowRays(receiver.layoutOptions)):ShadowCaster[]{
 const daylight=rays.filter(ray=>ray.y>1e-6);
 if(!daylight.length)return [];
 const maximumReach=Math.max(...daylight.map(ray=>Math.hypot(ray.x,ray.z)/ray.y));
 const datum=roofShadowDatum(receiver);
 const minimumY=receiver.carport?ground:receiver.pitch?receiver.pitch.eave-3.5:datum;
 const canopy=receiver.carport&&!receiver.carport.canopy?carportSpan(receiver.carport,receiver.moduleSpec).totalWidth:0;
 const radius=Math.max(Math.hypot(Math.max(receiver.roof.width,canopy),Math.max(receiver.roof.depth,canopy))/2,
  ...receiver.canopyZones?.flatMap(zone=>zone.outline.map(p=>Math.hypot(p.x,p.z)))??[]);
 return roofs.flatMap(source=>{
  if(source.id===receiver.id||source.carport&&!source.carport.canopy)return [];
  const objects:ShadowCaster[]=source.carport?[]:adjacentObstacleCasters(source,receiver,minimumY,maximumReach,radius);
  // A low building can carry a tall projecting canopy. Test the panels before culling the building.
  const panels=source.carport?.canopy?source.arrays.map(a=>({...a,canopyZoneId:'standalone'})):source.arrays;
  for(const strip of roofCanopyShadows(panels)){
   const vertices=strip.vertices.map(p=>({...toLocal(toWorld(p,source),receiver),y:p.y+roofShadowDatum(source)-datum}));
   objects.push({...strip,id:source.id+'/'+strip.id,canopyZoneId:source.id+'/'+strip.canopyZoneId,vertices});
  }
  if(source.carport)return objects;
  const pitch=source.pitch;
  const top=pitch?maxRoofHeight(source.roof,pitch)+.025+(pitch.kind==='gable'?source.wallHeight:0):roofShadowDatum(source)+source.wallHeight;
  // A full-height shadow ray cannot reach a receiver outside this conservative bound.
  if(top<=minimumY||Math.hypot(source.x-receiver.x,source.z-receiver.z)>radius+Math.hypot(source.roof.width,source.roof.depth)/2+.2+(top-minimumY)*maximumReach)return objects;
  const solid=(ring:Point[],height:(p:Point)=>number):ShadowCaster=>{
   const plan=ring.map(p=>toLocal(toWorld(p,source),receiver));
   return {id:`neighbor-${source.id}`,name:source.name,vertices:[
    ...plan.map(p=>({...p,y:ground-datum})),...plan.map((p,i)=>({...p,y:height(ring[i])-datum})),
   ]};
  };
  if(pitch?.kind==='gable'&&source.wallHeight>0&&!source.roof.outline&&!pitch.spans){
   const {cells,surface,coping}=gableParapetPlan(source.roof,pitch,source.wallHeight);
   return [...objects,...cells.map(cell=>solid(cell.outline,cell.deck?surface:coping))];
  }
  const faces=roofPlanes(source,pitch?.kind==='gable'&&source.wallHeight>0).map(face=>solid(face,p=>pitch?roofHeight(source.roof,pitch,p.x,p.z):roofShadowDatum(source)));
  if(!pitch)for(const wall of parapets(source.roof,source.wallHeight)){
   faces.push(solid(corners(wall),()=>roofShadowDatum(source)+wall.height));
  }else if(pitch.kind==='gable'&&source.wallHeight>0){
   const coping=gableCopingHeight(source.roof,pitch,source.wallHeight);
   for(const wall of parapets(source.roof,source.wallHeight)){
    faces.push(solid(corners(wall),()=>coping));
   }
  }
  return [...objects,...faces];
 });
}

export function neighborRoofShadowZones(r:RoofDesign,casters:readonly ShadowCaster[],rays:ShadowRays,referenceHeight:number){
 if(!casters.length)return [];
 const model=createPanelOcclusion(r.roof,[],0,geographicYaw(r),rays,casters);
 return roofOcclusionZones(r,model,referenceHeight);
}

export function roofOcclusionZones(r:RoofDesign,model:ReturnType<typeof createPanelOcclusion>,referenceHeight:number,deckOnly=false){
 if(r.carport){
  // Use the canopy's complete candidate footprint, including panels excluded by
  // the check, so the user can see why an empty part of the canopy was omitted.
  const arrays=r.carport.canopy?r.arrays:carportLayout(r.roof,[],{...r.layoutOptions,carport:r.carport,module:r.moduleSpec}).arrays;
  return arrays.flatMap(array=>{
   const {sx,sz,height}=array.surface!;
   const angle=(180-array.azimuth)*Math.PI/180;
   const dx=sx*Math.cos(angle)+sz*Math.sin(angle),dz=-sx*Math.sin(angle)+sz*Math.cos(angle);
   return model.planeRegions({sx:dx,sz:dz,h:height+PITCHED_PANEL_OFFSET-dx*array.x-dz*array.z},corners(footprint(array)));
  });
 }
 // A reference hatch belongs on the usable surface, not on the wall footprint.
 const deck=deckOnly&&!r.pitch&&r.wallHeight>0?flatRoofFootprint(r.roof,r.wallHeight).inner:undefined;
 const faces=deck?ShapeUtils.triangulateShape(deck.map(p=>new Vector2(p.x,p.z)),[]).map(face=>face.map(i=>deck[i])):roofPlanes(r,true);
 return faces.flatMap(face=>{
  const origin=face[0],center=face.reduce((p,v)=>({x:p.x+v.x/face.length,z:p.z+v.z/face.length}),{x:0,z:0});
  const pitch=r.pitch;
  const {sx,sz}=pitch?roofGradient(pitch,center.x,center.z,r.roof):{sx:0,sz:0};
  const y=pitch?roofHeight(r.roof,pitch,origin.x,origin.z):0;
  return model.planeRegions({sx,sz,h:y-sx*origin.x-sz*origin.z+referenceHeight},face);
 });
}
