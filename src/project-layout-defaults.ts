import {registerProjectExtension} from './project-extras';
import {MAX_FLAT_TABLE_ROWS} from './project-limits';
import type {RoofDesign} from './roof-project';
import {DEFAULT_ANNEX_FRONT_HEIGHT,DEFAULT_ANNEX_PARAPET_HEIGHT,type AnnexTop} from './domain';

export const initialLayoutDefaults={tableRows:1,maxColumns:16,tilt:20,gap:1};
export type ProjectLayoutDefaults=typeof initialLayoutDefaults & {
 annexTop?:AnnexTop;
 alignEnds?:boolean;
 excludeDetachedSingles?:boolean;
};
export function newAnnexTop(defaults?:ProjectLayoutDefaults):Required<AnnexTop>{
 const top=defaults?.annexTop;
 const value=(n:unknown,max:number,fallback:number,min=0)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max?n:fallback;
 return {enabled:top?.enabled===true,tilt:value(top?.tilt,60,10),edge:value(top?.edge,20,.5),
  frontHeight:value(top?.frontHeight,10,DEFAULT_ANNEX_FRONT_HEIGHT,.2),
  parapetHeight:value(top?.parapetHeight,5,DEFAULT_ANNEX_PARAPET_HEIGHT)};
}
declare module './project-extras' {interface ProjectExtras {layoutDefaults?:ProjectLayoutDefaults}}
export function applyGlobalLayoutSwitches(r:RoofDesign,defaults?:ProjectLayoutDefaults):RoofDesign{
 if(!defaults||r.carport||r.shadingOnly)return r;
 const {alignEnds,excludeDetachedSingles}=defaults;
 const options=r.layoutOptions;
 const canAlign=!r.pitch&&r.moduleSpec.kind!=='lightweight';
 const nextAlign=alignEnds!==undefined?(canAlign&&alignEnds?true:undefined):!canAlign&&options.alignEnds?undefined:options.alignEnds;
 const nextSingles=excludeDetachedSingles!==undefined?(excludeDetachedSingles?true:undefined):options.excludeDetachedSingles;
 if(options.alignEnds===nextAlign&&options.excludeDetachedSingles===nextSingles)return r;
 return {...r,layoutOptions:{...options,alignEnds:nextAlign,excludeDetachedSingles:nextSingles}};
}
export function legacyGlobalSwitches(roofs:readonly RoofDesign[]){
 const singleEligible=roofs.filter(r=>!r.carport&&!r.shadingOnly);
 const alignEligible=singleEligible.filter(r=>!r.pitch&&r.moduleSpec.kind!=='lightweight');
 return {
  alignEnds:alignEligible.length>0&&alignEligible.every(r=>!!r.layoutOptions.alignEnds),
  excludeDetachedSingles:singleEligible.length>0&&singleEligible.every(r=>!!r.layoutOptions.excludeDetachedSingles),
 };
}
function readDefaults(raw:unknown){
 const result:ProjectLayoutDefaults={...initialLayoutDefaults};
 if(raw&&typeof raw==='object'){
  if('annexTop' in raw)result.annexTop=newAnnexTop(raw as ProjectLayoutDefaults);
  for(const key of ['alignEnds','excludeDetachedSingles'] as const){
   const flag=(raw as ProjectLayoutDefaults)[key];
   if(typeof flag==='boolean')result[key]=flag;
  }
  for(const [key,min,max,integer] of [['tableRows',1,MAX_FLAT_TABLE_ROWS,true],['maxColumns',1,100,true],['tilt',0,60,false],['gap',0,20,false]] as const){
   const n=(raw as Partial<ProjectLayoutDefaults>)[key];
   if(typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max&&(!integer||Number.isInteger(n)))result[key]=n;
  }
 }
 return result;
}
registerProjectExtension({key:'layoutDefaults',blank:()=>({...initialLayoutDefaults}),read:readDefaults,open:readDefaults});
