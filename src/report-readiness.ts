import {overlaps} from './domain';
import {layoutAreaIssues} from './layout-area';
import {geographicYaw,roofRect} from './roof-project';
import {layoutShadowSources,neighborShadowCasters} from './neighbor-shadows';
import {createPanelOcclusion} from './panel-occlusion';
import {layoutShadowRays} from './shadow-check';
import {createRoofOcclusion} from './array-shadows';
import {roofPlacementIssues} from './roof-shadows';
import {needsLayoutUpdate,type Edges} from './layout-state';
import type {RoofDesign} from './roof-project';
export function reportReadiness(roofs:RoofDesign[],edge:Edges,includeNeighborShadows=true){
 const sources=layoutShadowSources(roofs,includeNeighborShadows);
 return roofs.filter(r=>{
  if(r.shadingOnly)return false;
  if(!r.arrays.length||layoutAreaIssues(r.arrays,r.layoutOptions).length||needsLayoutUpdate(r,edge,sources)||roofPlacementIssues(r).length||roofs.some(other=>other.id!==r.id&&overlaps(roofRect(r),roofRect(other))))return true;
  if(r.layoutOptions.shadowIgnored)return false;
  const rays=layoutShadowRays(r.layoutOptions);
  if(r.layoutOptions.shadowWindow)return !rays.length||r.arrays.some(createRoofOcclusion(r,rays,sources).blocked);
  if(!sources.length)return false;
  const neighbors=neighborShadowCasters(r,sources);
  return neighbors.length>0&&r.arrays.some(createPanelOcclusion(r.roof,[],0,geographicYaw(r),rays,neighbors).blocked);
 }).map(r=>r.name);
}
