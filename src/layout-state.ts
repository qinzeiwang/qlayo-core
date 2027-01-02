import {crossedRoofs} from './roof-canopy';
import type {RoofDesign} from './roof-project';
import {carportSpan} from './carport';
import {adjacentObstacleCasters} from './neighbor-shadows';
import {maxRoofHeight} from './pitched-roof';
import {layoutShadowRays} from './shadow-check';
/** Project setbacks: the roof edge, and the ridge (or high side) of pitched roofs. A plain number means both. */
export type Edges=number|{edge:number;ridge:number};
export const edgeOf=(e:Edges)=>typeof e==='number'?e:e.edge;
export const ridgeOf=(e:Edges)=>typeof e==='number'?e:e.ridge;
export const projectEdges=(p:{globalEdge?:number;globalRidgeEdge?:number}):Edges=>({edge:p.globalEdge??.5,ridge:p.globalRidgeEdge??p.globalEdge??.5});
export function roofLayoutEdges(r:RoofDesign,defaults:Edges){
 const edge=r.carport&&!r.carport.canopy?edgeOf(defaults):r.edgeOverride??edgeOf(defaults);
 const ridgeEdge=r.pitch?r.ridgeEdgeOverride??ridgeOf(defaults):edge;
 return {edge,ridgeEdge};
}
const round4=(v:number)=>Math.round(v*1e4)/1e4;
function neighborSignature(r:RoofDesign,roofs?:readonly RoofDesign[]){
 if(!roofs?.length||r.shadingOnly||r.layoutOptions.shadowIgnored)return;
 const rays=layoutShadowRays(r.layoutOptions);
 if(!rays.length)return;
 const maximumReach=Math.max(...rays.map(ray=>Math.hypot(ray.x,ray.z)/ray.y));
 const ground=-3.5;
 const datum=r.pitch||r.carport?0:(r.flatHeight??3.5)-3.5;
 const minY=r.carport?ground:r.pitch?r.pitch.eave-3.5:datum;
 const canopy=r.carport&&!r.carport.canopy?carportSpan(r.carport,r.moduleSpec).totalWidth:0;
 const radius=Math.hypot(Math.max(r.roof.width,canopy),Math.max(r.roof.depth,canopy))/2;
 const obstacleShadows=roofs.filter(source=>source.id!==r.id&&!source.carport).flatMap(source=>
  adjacentObstacleCasters(source,r,minY,maximumReach,radius).map(caster=>caster.vertices.map(p=>[round4(p.x),round4(p.y),round4(p.z)])));
 const list=roofs.flatMap(source=>{
  if(source.id===r.id||source.carport)return [];
  const pitch=source.pitch;
  const top=pitch?maxRoofHeight(source.roof,pitch)+.025+(pitch.kind==='gable'?source.wallHeight:0):((source.flatHeight??3.5)-3.5)+source.wallHeight;
  if(top<=minY||Math.hypot(source.x-r.x,source.z-r.z)>radius+Math.hypot(source.roof.width,source.roof.depth)/2+.2+(top-minY)*maximumReach)return [];
  return [{
   x:round4(source.x-r.x),z:round4(source.z-r.z),yaw:round4(source.yaw),
   w:round4(source.roof.width),d:round4(source.roof.depth),
   ...(source.roof.outline?{o:source.roof.outline.map(p=>[round4(p.x),round4(p.z)])}:{}),
   ...(pitch?{p:pitch}:{fh:round4(source.flatHeight??3.5)}),
   wh:round4(source.wallHeight),
  }];
 });
 if(!list.length&&!obstacleShadows.length)return;
 list.sort((a,b)=>a.x-b.x||a.z-b.z||a.w-b.w||a.d-b.d);
 return obstacleShadows.length?{buildings:list,obstacles:obstacleShadows}:list;
}
// A ridge setback equal to the edge keeps the old signature, so existing layouts stay current.
export function layoutSignatureFor(r:RoofDesign,edges:Edges,roofs?:readonly RoofDesign[]){
 const {edge,ridgeEdge}=roofLayoutEdges(r,edges);
 const neighbors=neighborSignature(r,roofs);
 const supports=r.canopyZones?.flatMap(zone=>crossedRoofs(r,zone,roofs??[]).map(s=>
  [s.x-r.x,s.z-r.z,s.yaw,s.roof,s.flatHeight,s.pitch,s.wallHeight,s.obstacles]));
 const canopies=roofs?.flatMap(s=>s.id===r.id||!s.canopyZones?.length&&!s.carport?.canopy?[]:
  [[s.x-r.x,s.z-r.z,s.yaw,s.flatHeight,s.canopyZones,s.carport?.canopy,s.moduleSpec,s.obstacles,s.wallHeight,
    s.arrays.filter(a=>a.mounting==="canopy").map(a=>[a.x,a.z,a.azimuth,a.rows,a.columns,a.surface])]]);
 return JSON.stringify({
  roof:r.roof,obstacles:r.obstacles,wallHeight:r.wallHeight,layoutOptions:r.layoutOptions,moduleSpec:r.moduleSpec,yaw:r.yaw,
  ...(r.obstacles.some(o=>o.topLayout)?{annexParapetRevision:1}:{}),
  ...(r.northAngle?{northAngle:r.northAngle}:{}),
  ...(r.pitch?.kind==='gable'&&r.layoutOptions.raisedGable?{raisedSpacingRevision:2}:{}),
  ...(r.pitch?{pitchedShadowRevision:r.pitch.kind==='gable'?5:4}:!r.carport?{flatShadowRevision:3}:{}),
  ...(r.carport&&(neighbors||r.layoutOptions.shadowWindow)?{carportShadowRevision:1}:{}),
  ...(r.carport?.canopy?{canopyPlanRevision:2}:{}),
  ...(r.carport?.double&&!r.carport.canopy?{carportGutterRevision:1}:{}),
  ...(r.carport&&!r.carport.canopy?{carportFootprintRevision:2}:{}),
  ...(canopies?.length?{canopies}:{}),
  ...(r.canopyZones?.length?{canopyRevision:2,supports,hostHeight:r.flatHeight,canopyZones:r.canopyZones,...(r.wallHeight>0?{roofCanopyParapetRevision:1}:{})}:{}),
  ...(r.pitch?.kind==='gable'&&r.obstacles.some(o=>o.kind==='keepout')?{gableAlignmentRevision:2}:{}),
  pitch:r.pitch,carport:r.carport&&{...r.carport,frame:undefined},globalEdge:edge,
  ...(r.pitch&&ridgeEdge!==edge?{ridgeEdge}:{}),
  ...(!r.pitch&&r.moduleSpec.kind==='lightweight'?{flatLightweightSetbackRevision:1}:{}),
  ...(neighbors?{neighbors}:{}),
 });
}
export const needsLayoutUpdate=(r:RoofDesign,edge:Edges,roofs?:readonly RoofDesign[])=>r.layoutSignature!==layoutSignatureFor(r,edge,roofs);
