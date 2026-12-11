import {autoLayout,type LayoutOptions} from './auto-layout';
import {createPanelOcclusion,type ShadowCaster} from './panel-occlusion';
import {geographicYaw,toLocal,toWorld,type RoofDesign} from './roof-project';
import {roofCanopyModule,roofCanopyName,roofCanopyProblem,roofCanopyRect,roofCanopyShadows} from './roof-canopy';
import {MAX_PROJECT_PANELS} from './project-limits';
import {parapets} from './shadow-zones';
import {layoutShadowRays} from './shadow-check';
import {solarCanopyLayout} from './solar-canopy';
import {corners,type Obstacle} from './domain';
import {polygonContains} from './polygon';
import {tx} from './i18n';

export function layoutRoof(roof:RoofDesign,options:LayoutOptions,neighbors:readonly ShadowCaster[]){
 const zones=roof.canopyZones;
 if(!zones?.length)return autoLayout(roof.roof,roof.obstacles,options,neighbors);
 const limit=options.limit??MAX_PROJECT_PANELS;
 const rays=layoutShadowRays(options),roofYaw=geographicYaw(roof);
 const hostOutline=corners({...roof.roof,x:0,z:0,yaw:0});
 const hostParapets=parapets(roof.roof,roof.wallHeight);
 const fields=zones.map((zone,index)=>{
  const problem=roofCanopyProblem(roof,zone);
  if(problem)throw new Error(`${roofCanopyName(index)} · ${problem}`);
  const name=roofCanopyName(index),rect=roofCanopyRect(zone);
  const outline={width:rect.width,depth:rect.depth,outline:rect.outline};
  const bearingOutline=polygonContains(hostOutline,zone.outline)?undefined:hostOutline.map(p=>toLocal(p,rect));
  const inCanopyCoordinates=(o:Obstacle)=>({...o,...toLocal(o,rect),yaw:o.yaw-rect.yaw});
  const objects=roof.obstacles.map(inCanopyCoordinates);
  const walls=hostParapets.map(inCanopyCoordinates);
  const run=(remaining:number,other:readonly ShadowCaster[]=[])=>{
   const casters=[...neighbors,...other].map(caster=>({...caster,vertices:caster.vertices.map(p=>({...p,...toLocal(p,rect)}))}));
   const occlusion=createPanelOcclusion(outline,[...objects,...walls],0,roofYaw+rect.yaw,rays,casters);
   try{
    const result=solarCanopyLayout(outline,objects,{carport:zone.settings,module:roofCanopyModule(roof,zone),edge:zone.edge,
     roofYaw:roofYaw+rect.yaw,baseHeight:0,bearingOutline,parapetWalls:walls,limit:remaining,neighborBlocked:occlusion.blocked});
    return {...result,arrays:result.arrays.map(a=>({...a,...toWorld(a,rect),id:`zone-${zone.id}-${a.id}`,canopyZoneId:zone.id,
     azimuth:a.azimuth-rect.yaw*180/Math.PI,name:`${name} · ${a.name}`}))};
   }catch(error){throw new Error(`${name} · ${(error as Error).message}`);}
  };
  const reserved:Obstacle={...rect,id:`zone-${zone.id}`,name,height:0,kind:'keepout'};
  return {zone,run,reserved};
 });
 const candidateShadows=fields.length>1?roofCanopyShadows(fields.flatMap(f=>f.run(limit).arrays)):[];
 let remaining=limit;
 const canopies=fields.map(f=>{
  const result=f.run(remaining,candidateShadows.filter(c=>c.canopyZoneId!==f.zone.id));
  remaining-=result.count;
  return result;
 });
 const raised=canopies.flatMap(result=>result.arrays);
 const standard=autoLayout(roof.roof,[...roof.obstacles,...fields.map(f=>f.reserved)],{...options,roofYaw,limit:remaining},[...neighbors,...roofCanopyShadows(raised)]);
 return {...standard,arrays:[...raised,...standard.arrays],count:limit-remaining+standard.count,
  capped:standard.capped||canopies.some(result=>result.capped)};
}
