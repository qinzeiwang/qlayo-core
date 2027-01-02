import {overlaps} from './domain';
import {layoutAreaIssues} from './layout-area';
import {manualRoofArray} from './manual-layout';
import {geographicYaw,roofRect} from './roof-project';
import {layoutShadowSources,neighborShadowCasters} from './neighbor-shadows';
import {createPanelOcclusion} from './panel-occlusion';
import {layoutShadowRays} from './shadow-check';
import {createRoofOcclusion} from './array-shadows';
import {roofPlacementIssues} from './roof-shadows';
import {needsLayoutUpdate,type Edges} from './layout-state';
import type {RoofDesign} from './roof-project';
export function pendingRoofs(roofs:RoofDesign[],edge:Edges,includeNeighborShadows=true){
 const sources=layoutShadowSources(roofs,includeNeighborShadows);
 return roofs.filter(r=>{
  if(r.shadingOnly)return false;
  const checked=r.manualLayout?r.arrays.filter(a=>!manualRoofArray(a)):r.arrays;
  if(!r.arrays.length||layoutAreaIssues(checked,r.layoutOptions).length||needsLayoutUpdate(r,edge,sources)||roofPlacementIssues(r).length||roofs.some(other=>other.id!==r.id&&overlaps(roofRect(r),roofRect(other))))return true;
  if(r.layoutOptions.shadowIgnored||!checked.length)return false;
  const rays=layoutShadowRays(r.layoutOptions);
  if(r.layoutOptions.shadowWindow)return !rays.length||checked.some(createRoofOcclusion(r,rays,sources).blocked);
  if(!sources.length)return false;
  const neighbors=neighborShadowCasters(r,sources);
  return neighbors.length>0&&checked.some(createPanelOcclusion(r.roof,[],0,geographicYaw(r),rays,neighbors).blocked);
 });
}
export function reportReadiness(roofs:RoofDesign[],edge:Edges,includeNeighborShadows=true){
 return pendingRoofs(roofs,edge,includeNeighborShadows).map(r=>r.name);
}
