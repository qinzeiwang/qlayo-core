import {DEFAULT_WORKBENCH_ALIGNMENT} from './auto-layout';
import {roofLayoutEdges,type Edges} from './layout-state';
import {layoutShadowSources,neighborShadowCasters} from './neighbor-shadows';
import {MAX_PROJECT_PANELS} from './project-limits';
import {layoutRoof,prepareCanopies} from './roof-canopy-layout';
import {geographicYaw,totals,type RoofDesign} from './roof-project';

export type LayoutJob={roofs:RoofDesign[];edges:Edges;activeId?:string};
export type LayoutResult=ReturnType<typeof layoutRoof>;
export type LayoutReply={results:Map<string,LayoutResult>}|{error:string};

// Use one immutable snapshot and a shared panel budget, including for multi-roof layouts.
export function planLayout({roofs,edges,activeId}:LayoutJob){
 // Reserve the new canopy arrays before placing ordinary panels on any roof.
 const selected=(r:RoofDesign)=>!r.shadingOnly&&(activeId===undefined||r.id===activeId);
 const hasCanopy=(r:RoofDesign)=>!!(r.canopyZones?.length||r.carport?.canopy);
 const snapshot=layoutShadowSources(roofs,true).map(r=>selected(r)&&hasCanopy(r)?{...r,arrays:[]}:r);
 const options=(r:RoofDesign,limit:number)=>({...r.layoutOptions,removeIsolated:true,
  alignment:r.layoutOptions.alignment??DEFAULT_WORKBENCH_ALIGNMENT,...roofLayoutEdges(r,edges),
  carport:r.carport,pitch:r.pitch,module:r.moduleSpec,wallHeight:r.wallHeight,roofYaw:geographicYaw(r),limit});
 const budget=MAX_PROJECT_PANELS-(activeId===undefined?0:totals(roofs.filter(r=>r.id!==activeId)).count);
 function stage(sites:RoofDesign[]){
  let remaining=budget;
  const prepared=new Map<string,ReturnType<typeof prepareCanopies>>();
  const standalone=new Map<string,LayoutResult>();
  const sources=snapshot.map(r=>{
   if(!selected(r)||!hasCanopy(r))return r;
   const neighbors=neighborShadowCasters(r,sites);
   if(r.carport?.canopy){
    const result=layoutRoof(r,options(r,remaining),neighbors);
    remaining-=result.count;
    standalone.set(r.id,result);
    return {...r,arrays:result.arrays};
   }
   const plan=prepareCanopies(r,options(r,remaining),neighbors,sites);
   remaining-=plan.count;
   prepared.set(r.id,plan);
   return {...r,arrays:plan.raised};
  });
  return {remaining,prepared,standalone,sources};
 }
 // Screen each canopy against the same candidate set, independent of roof order.
 const candidates=stage(snapshot);
 const final=snapshot.filter(r=>selected(r)&&hasCanopy(r)).length>1?stage(candidates.sources):candidates;
 const {sources,prepared,standalone}=final;
 let remaining=final.remaining;
 const results=new Map<string,LayoutResult>();
 for(const r of roofs){
  if(!selected(r))continue;
  const complete=standalone.get(r.id);
  if(complete){results.set(r.id,complete);continue;}
  remaining+=prepared.get(r.id)?.count??0;
  const result=layoutRoof(r,options(r,remaining),neighborShadowCasters(r,sources),sources,prepared.get(r.id));
  remaining-=result.count;
  results.set(r.id,result);
 }
 return results;
}
