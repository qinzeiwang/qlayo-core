import {corners,defaultModule,footprint,PITCHED_PANEL_OFFSET,validModule,type ModuleSpec,type Point,type PVArray} from './domain';
import {tx} from './i18n';
import {layoutAreaProblem} from './layout-area';
import {polygonContains,polygonRect,polygonsOverlap,signedArea} from './polygon';
import {clipConvexHalfPlane} from './gable-geometry';
import {footprintParts} from './footprint-parts';
import {cross,type Footprint} from './polygon';
import {roofRect,toWorld,type RoofDesign} from './roof-project';
import {defaultSolarCanopy,validSolarCanopy,type SolarCanopy} from './solar-canopy';

export type RoofCanopy={id:string;outline:Point[];yaw:number;settings:SolarCanopy;edge:number;module?:ModuleSpec};

export const canHostCanopies=(roof:RoofDesign)=>!roof.pitch&&!roof.carport&&!roof.shadingOnly;

export const roofCanopyName=(index:number)=>tx('光伏棚 {0}',index+1);

export const roofCanopyModule=(roof:RoofDesign,zone:RoofCanopy)=>zone.module??(roof.moduleSpec.kind==='lightweight'?defaultModule:roof.moduleSpec);

export const roofCanopyRect=(zone:RoofCanopy)=>polygonRect(zone.outline,zone.yaw);

export function newRoofCanopy(id:string,outline:Point[],yaw:number):RoofCanopy{
 return {id,outline,yaw,settings:structuredClone(defaultSolarCanopy),edge:.5};
}

export function crossedRoofs(host:RoofDesign,zone:RoofCanopy,roofs:readonly RoofDesign[]){
 const outline=zone.outline.map(p=>toWorld(p,host));
 return roofs.filter(r=>r.id!==host.id&&!r.carport&&polygonsOverlap(outline,corners(roofRect(r))));
}

export function roofCanopyProblem(roof:RoofDesign,zone:RoofCanopy):string{
 if(!canHostCanopies(roof))return tx('屋面光伏棚仅支持平屋面');
 if(!zone||typeof zone.id!=='string'||!zone.id||zone.id.includes('/')||!Number.isFinite(zone.yaw)
  ||!zone.settings?.canopy||!validSolarCanopy(zone.settings)||!Number.isFinite(zone.edge)||zone.edge<0||zone.edge>20
  ||zone.module!==undefined&&(!zone.module||!validModule(zone.module)||zone.module.kind==='lightweight'))return tx('光伏棚分区参数无效');
 // Overhang is allowed, but this canopy is still attached to a flat roof.
 const problem=layoutAreaProblem({layoutArea:zone.outline,layoutAreaEnabled:true});
 if(problem)return problem;
 const host=corners({...roof.roof,x:0,z:0,yaw:0});
 if(!polygonsOverlap(host,zone.outline))return tx('光伏棚至少有一部分须位于屋面内');
 if(roof.canopyZones?.some(other=>other?.id!==zone.id&&Array.isArray(other?.outline)&&other.outline.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z))&&polygonsOverlap(other.outline,zone.outline)))return tx('光伏棚与其他棚区重叠');
 return '';
}

// Projected area of the canopy that displaces the host roof's regular layout.
export function canopyAreaOnRoof(zone:RoofCanopy,roof:Footprint){
 const host={...roof,x:0,z:0,yaw:0};
 const area=Math.abs(signedArea(zone.outline));
 if(polygonContains(corners(host),zone.outline))return area;
 const parts=footprintParts(roofCanopyRect(zone)),roofParts=footprintParts(host);
 let intersection=0;
 for(const part of parts)for(const loop of roofParts){
  const sign=Math.sign(signedArea(loop));
  const clipped=loop.reduce((points,a,i)=>clipConvexHalfPlane(points,p=>sign*cross(a,loop[(i+1)%loop.length],p)),part);
  intersection+=Math.abs(signedArea(clipped));
 }
 return Math.min(area,intersection);
}

/** Thin opaque panel strips are enough to project the canopy onto the roof below. */
export function roofCanopyShadows(arrays:PVArray[]){
 return arrays.flatMap(array=>{
  if(!array.canopyZoneId||!array.surface)return [];
  const {sx,sz,height}=array.surface;
  const angle=(180-array.azimuth)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const top=corners(footprint(array)).map(p=>{
   const x=p.x-array.x,z=p.z-array.z;
   return {...p,y:height+PITCHED_PANEL_OFFSET+sx*(x*c-z*s)+sz*(x*s+z*c)};
  });
  return [{id:array.id,name:tx('光伏棚'),canopyZoneId:array.canopyZoneId,vertices:[...top.map(p=>({...p,y:p.y-.05})),...top]}];
 });
}
