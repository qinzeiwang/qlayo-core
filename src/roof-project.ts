import {newId} from './ids';
import {slopedObstacleHeights} from './building-top';
import { defaultCarport, type CarportOptions } from './carport';
import type {RoofPitch} from './pitched-roof';
import { useState, type SetStateAction } from 'react';
import { defaultModule, roof as defaultRoof, type ModuleSpec, type PVArray, type Obstacle, type Point, type Rect, corners } from './domain';
import type { LayoutOptions } from './auto-layout';
import type {RoofCanopy} from './roof-canopy';
import {standardModuleId} from './module-library';
import {tx} from './i18n';
export type RoofDesign = {
  northAngle?:number;
  shadingOnly?:boolean;
  edgeOverride?:number; ridgeEdgeOverride?:number;
  carport?:CarportOptions;
  canopyZones?:RoofCanopy[];
  pitch?:RoofPitch; flatHeight?:number;
  id:string; name:string; x:number; z:number; yaw:number;
  roof:import("./polygon").Footprint; moduleId?:string; useProjectDefaultModule?:boolean; moduleSpec:ModuleSpec; layoutOptions:LayoutOptions;
  wallHeight:number; obstacles:Obstacle[]; arrays:PVArray[];
  manualLayout?:boolean;
  emptyReason?:import('./empty-layout').EmptyReason;
  layoutSignature:string; layoutMessage:string; previous:PVArray[]|null;
};
export const newRoof = (name=tx('屋面 1')):RoofDesign => ({id:newId(),name,x:0,z:0,yaw:0,roof:{...defaultRoof},moduleId:standardModuleId,moduleSpec:{...defaultModule},layoutOptions:{portrait:true,tilt:20,edge:.5,gap:1,maxColumns:18,tableRows:1,spacingMode:'solar',rowGap:0},flatHeight:20,wallHeight:1.2,obstacles:[],arrays:[],layoutSignature:'',layoutMessage:'',previous:null});
// New geometry starts empty; only editable design preferences are inherited.
export function roofFromPrevious(previous:RoofDesign,name:string):RoofDesign {
 return {...newRoof(name),northAngle:previous.northAngle,moduleId:previous.moduleId,moduleSpec:{...previous.moduleSpec},layoutOptions:{...structuredClone(previous.layoutOptions),roofEdge:undefined,layoutArea:undefined,layoutAreas:undefined,layoutAreaEnabled:undefined},pitch:previous.pitch?{...previous.pitch,spans:undefined}:undefined,flatHeight:previous.flatHeight,wallHeight:previous.wallHeight};
}
export function carportFromPrevious(previous:RoofDesign,name:string):RoofDesign {
 return {...roofFromPrevious(previous,name),pitch:undefined,carport:{...(previous.carport&&!previous.carport.canopy?previous.carport:defaultCarport),referenceLength:undefined},wallHeight:0,moduleId:previous.moduleSpec.kind==='lightweight'?undefined:previous.moduleId,moduleSpec:{...(previous.moduleSpec.kind==='lightweight'?defaultModule:previous.moduleSpec),kind:'standard'}};
}
export const roofRect = (r:RoofDesign):Rect => ({x:r.x,z:r.z,yaw:r.yaw,...r.roof});
export function toWorld(p:Point,r:Pick<RoofDesign,'x'|'z'|'yaw'>):Point {const c=Math.cos(r.yaw),s=Math.sin(r.yaw);return {x:r.x+p.x*c+p.z*s,z:r.z-p.x*s+p.z*c};}
export function toLocal(p:Point,r:Pick<RoofDesign,'x'|'z'|'yaw'>):Point {const c=Math.cos(r.yaw),s=Math.sin(r.yaw),x=p.x-r.x,z=p.z-r.z;return {x:x*c-z*s,z:x*s+z*c};}
export function worldArray(a:PVArray,r:RoofDesign):PVArray {
 const roofHeight=(r.flatHeight??3.5)-3.5;
 const world={...a,...toWorld(a,r),id:`${r.id}/${a.id}`,hostObstacleId:a.hostObstacleId?`${r.id}/${a.hostObstacleId}`:undefined,azimuth:a.azimuth-r.yaw*180/Math.PI};
 if(a.canopyZoneId&&world.surface){
  world.surface={...world.surface,height:world.surface.height+roofHeight};
  if(world.canopyPlan)world.canopyPlan={...world.canopyPlan,baseHeight:(world.canopyPlan.baseHeight??0)+roofHeight};
 }else if(!r.pitch&&!r.carport)world.elevation=(a.elevation??0)+roofHeight;
 return world;
}
export function worldObstacle(o:Obstacle,r:RoofDesign):Obstacle {
 const vertical=r.pitch&&!r.carport?slopedObstacleHeights(r.roof,r.pitch,o):{baseHeight:r.carport?-3.5:(r.flatHeight??3.5)-3.5,height:o.height};
 return {...o,...vertical,...toWorld(o,r),id:`${r.id}/${o.id}`,yaw:o.yaw+r.yaw};
}
/** Panels, obstacles and roofs in world space for the render window's 3D scenes. Carports keep `carport`, so they are drawn as carports, not as buildings. */
export const sceneData=(roofs:RoofDesign[])=>({arrays:roofs.flatMap(r=>r.arrays.map(a=>worldArray(a,r))),obstacles:roofs.flatMap(r=>r.obstacles.map(o=>worldObstacle(o,r))),sites:roofs.map(r=>({...roofRect(r),id:r.id,name:r.name,wallHeight:r.wallHeight,pitch:r.pitch,carport:r.carport,flatHeight:r.flatHeight,shadingOnly:r.shadingOnly}))});
export function projectBounds(roofs:RoofDesign[]) {
 const points=roofs.flatMap(r=>[...corners(roofRect(r)),...r.canopyZones?.flatMap(zone=>zone.outline.map(p=>toWorld(p,r)))??[]]);
 if(!points.length)return {x:0,z:0,width:0,depth:0};
 const xs=points.map(p=>p.x),zs=points.map(p=>p.z),minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
 return {x:(minX+maxX)/2,z:(minZ+maxZ)/2,width:maxX-minX,depth:maxZ-minZ};
}
// An invalidated layout remains available for reporting only, never for rendering or shading.
export function lastLayout(r:RoofDesign){
 return !r.arrays.length&&!r.layoutSignature&&!r.manualLayout&&r.previous?.length?r.previous:null;
}
export function reportedRoof(r:RoofDesign):RoofDesign{
 const arrays=lastLayout(r);
 return arrays?{...r,arrays}:r;
}
export function totals(roofs:RoofDesign[]) {return roofs.reduce((s,r)=>{for(const a of r.arrays){s.count+=a.rows*a.columns;s.capacity+=a.rows*a.columns*(a.module??defaultModule).power/1000;}return s;},{count:0,capacity:0});}
export function useRoofProject(initialRoof:()=>RoofDesign=newRoof){
 const [roofs,setRoofs]=useState<RoofDesign[]>(()=>[initialRoof()]);
 const [activeId,setActiveId]=useState('');
 const active=roofs.find(r=>r.id===activeId)??roofs[0];
 function field<K extends keyof RoofDesign>(key:K):(value:SetStateAction<RoofDesign[K]>)=>void{return value=>setRoofs(prev=>prev.map(r=>r.id===active.id?{...r,[key]:typeof value==='function'?(value as (p:RoofDesign[K])=>RoofDesign[K])(r[key]):value}:r));}
 return {roofs,setRoofs,active,setActiveId,roof:active.roof,setRoof:field('roof'),moduleSpec:active.moduleSpec,setModuleSpec:field('moduleSpec'),layoutOptions:active.layoutOptions,setLayoutOptions:field('layoutOptions'),wallHeight:active.wallHeight,setWallHeight:field('wallHeight'),obstacles:active.obstacles,setObstacles:field('obstacles'),arrays:active.arrays,setArrays:field('arrays'),layoutSignature:active.layoutSignature,setLayoutSignature:field('layoutSignature'),layoutMessage:active.layoutMessage,setLayoutMessage:field('layoutMessage'),previous:active.previous,setPrevious:field('previous')};
}

export const geographicYaw=(r:RoofDesign)=>r.yaw+(r.northAngle??0)*Math.PI/180;
