import {corners,footprint,type Point,type PVArray,type Issue} from './domain';
import {polygonContains,validOutline,type Footprint} from './polygon';
export const MAX_LAYOUT_AREA_VERTICES=64;
export type LayoutAreaOptions={layoutArea?:Point[];layoutAreas?:Point[][];layoutAreaEnabled?:boolean};
export const definedLayoutAreas=(o:LayoutAreaOptions)=>o.layoutAreas??(o.layoutArea===undefined?[]:[o.layoutArea]);
export const activeLayoutAreas=(o:LayoutAreaOptions)=>o.layoutAreaEnabled===false?[]:definedLayoutAreas(o);
export const inLayoutAreas=(areas:Point[][],points:Point[])=>!areas.length||areas.some(area=>polygonContains(area,points));
export function rescaleLayoutArea<T extends LayoutAreaOptions>(options:T,ratio:number):T{
 const scale=(area:Point[])=>area.map(p=>({x:p.x*ratio,z:p.z*ratio}));
 return {...options,layoutArea:options.layoutArea&&scale(options.layoutArea),layoutAreas:options.layoutAreas?.map(scale)};
}
export function layoutAreaProblem(o:LayoutAreaOptions,roof?:Footprint):string{
 if(o.layoutAreaEnabled!==undefined&&typeof o.layoutAreaEnabled!=='boolean')return '限定布置区域开关无效';
 if(o.layoutAreas!==undefined&&(!Array.isArray(o.layoutAreas)||o.layoutAreas.length>50))return '限定布置区域数量无效';
 const areas=definedLayoutAreas(o);
 if(!areas.length)return o.layoutAreaEnabled?'请先圈定允许布置区域':'';
 for(const area of areas){
 if(!Array.isArray(area)||area.length<3||area.length>MAX_LAYOUT_AREA_VERTICES||area.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.z)||Math.abs(p.x)>100000||Math.abs(p.z)>100000))return '限定布置区域坐标无效';
 const width=Math.max(2,...area.map(p=>Math.abs(p.x)*2)),depth=Math.max(2,...area.map(p=>Math.abs(p.z)*2));
 if(!validOutline({width,depth,outline:area}))return '限定布置区域需至少 1 ㎡，边长不少于 0.05 m，且不能交叉或重叠';
 if(roof&&o.layoutAreaEnabled!==false){const outline=roof.outline??corners({x:0,z:0,yaw:0,...roof});if(!polygonContains(outline,area))return '限定布置区域必须位于真实屋面内';}
 }
 return '';
}
export function layoutAreaIssues(arrays:PVArray[],o:LayoutAreaOptions):Issue[]{
 const areas=activeLayoutAreas(o);if(!areas.length)return [];
 return arrays.filter(a=>!a.canopyZoneId&&!inLayoutAreas(areas,corners(footprint(a)))).map(a=>({kind:'boundary',ids:[a.id],text:`${a.name} 超出限定布置区域`}));
}
