import {hipLines,hipIntersection} from './hip-roof';
import {insidePolygon} from './polygon';
import {corners,type Obstacle} from './domain';
import {gableSpans,roofHeight,type RoofPitch} from './pitched-roof';
import type {SunRay} from './solar';
import {annexParapets,shadowZones} from './shadow-zones';
export function buildingTop(roof:{width:number;depth:number},pitch:RoofPitch|undefined,o:Obstacle){
 if(!pitch)return o.height;
 const points=corners(o);
 if(pitch.kind==='hip'){
  const outline=points.slice();
  for(const [a,b] of hipLines(roof,pitch)){
   if(insidePolygon(a,outline))points.push(a);
   if(insidePolygon(b,outline))points.push(b);
   for(let i=0;i<outline.length;i++){
    const c=outline[i],d=outline[(i+1)%outline.length];
    const t=hipIntersection(a,b,c,d);
    if(t!==undefined)points.push({x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z)});
   }
  }
 }
 if(pitch.kind==='gable'){
  const ridges=gableSpans(roof,pitch).map(s=>(s.start+s.end)/2);
  const count=points.length;
  for(let i=0;i<count;i++){
   const a=points[i],b=points[(i+1)%count],va=pitch.axis==='x'?a.x:a.z,vb=pitch.axis==='x'?b.x:b.z;
   for(const mid of ridges){
    if((va-mid)*(vb-mid)<0){const t=(mid-va)/(vb-va);points.push({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});}
   }
  }
 }
 return Math.max(...points.map(p=>roofHeight(roof,pitch,p.x,p.z)))+o.height;
}
export function buildingContext(roof:{width:number;depth:number},pitch:RoofPitch|undefined,objects:Obstacle[],host:Obstacle){
 const height=buildingTop(roof,pitch,host),c=Math.cos(host.yaw),s=Math.sin(host.yaw);
 const localObjects=objects.filter(o=>o.id!==host.id).map(o=>{
  const dx=o.x-host.x,dz=o.z-host.z,top=o.kind==='keepout'?0:buildingTop(roof,pitch,o)-height;
  return {...o,x:dx*c-dz*s,z:dx*s+dz*c,yaw:o.yaw-host.yaw,height:Math.max(0,top),baseHeight:Math.min(0,top)};
 });
 const walls=annexParapets({...host,x:0,z:0,yaw:0,height:0,baseHeight:0});
 return {height,objects:[...localObjects,...walls]};
}
export function slopedObstacleHeights(roof:{width:number;depth:number},pitch:RoofPitch,o:Obstacle){
 const heights=corners(o).map(p=>roofHeight(roof,pitch,p.x,p.z));
 const baseHeight=Math.min(...heights);
 const top=o.topLayout?buildingTop(roof,pitch,o):Math.max(...heights)+o.height;
 return {baseHeight,height:top-baseHeight};
}
export function topShadowZones(roof:{width:number;depth:number},pitch:RoofPitch|undefined,objects:Obstacle[],host:Obstacle|undefined,yaw:number,rays?:readonly SunRay[]){
 if(!host)return [];
 const ctx=buildingContext(roof,pitch,objects,host),c=Math.cos(host.yaw),s=Math.sin(host.yaw);
 return shadowZones(host,ctx.objects,0,yaw+host.yaw,rays).map(zone=>({...zone,points:zone.points.map(p=>({x:host.x+p.x*c+p.z*s,z:host.z-p.x*s+p.z*c}))}));
}
