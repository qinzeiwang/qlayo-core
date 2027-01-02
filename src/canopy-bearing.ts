import type {Bearing} from './canopy-frame';
import {corners,type Point} from './domain';
import {roofHeight} from './pitched-roof';
import {roofRect,toLocal,toWorld,worldObstacle,type RoofDesign} from './roof-project';
import {annexParapets,parapets} from './shadow-zones';

// All levels and outlines are relative to the host deck, including the parts over a second building.
export function canopyBearings(host:RoofDesign,sites:RoofDesign[]):Bearing[]{
 const datum=(host.flatHeight??3.5)-3.5;
 return sites.flatMap(site=>{
  const local=(p:Point)=>toLocal(p,host);
  const height=(p:Point)=>{
   const q=toLocal(toWorld(p,host),site);
   return (site.pitch?roofHeight(site.roof,site.pitch,q.x,q.z):(site.flatHeight??3.5)-3.5)-datum;
  };
  const faces:Bearing[]=[{outline:corners(roofRect(site)).map(local),height}];
  for(const wall of parapets(site.roof,site.wallHeight)){
   faces.push({outline:corners(wall).map(p=>local(toWorld(p,site))),height:p=>height(p)+wall.height,blocked:true});
  }
  for(const obstacle of site.obstacles){
   if(obstacle.kind==='keepout'){
    faces.push({outline:corners(worldObstacle(obstacle,site)).map(local),height:p=>height(p)+.001,blocked:true});
    continue;
   }
   const o=worldObstacle(obstacle,site);
   for(const part of [o,...annexParapets(o)]){
    faces.push({outline:corners(part).map(local),height:()=>(part.baseHeight??0)+part.height-datum,blocked:!part.topLayout});
   }
  }
  return faces;
 });
}
