import {resolveCanopyFeet} from './canopy-frame';
import {canopyBearings} from './canopy-bearing';
import {canopyBeamInset,canopyFrameSpec} from './canopy-plan';
import {autoLayout,type LayoutOptions} from './auto-layout';
import {createPanelOcclusion,type ShadowCaster} from './panel-occlusion';
import {geographicYaw,toLocal,toWorld,type RoofDesign} from './roof-project';
import {crossedRoofs,roofCanopyModule,roofCanopyName,roofCanopyProblem,roofCanopyRect,roofCanopyShadows} from './roof-canopy';
import {MAX_PROJECT_PANELS} from './project-limits';
import {annexParapets,parapets} from './shadow-zones';
import {layoutShadowRays} from './shadow-check';
import {solarCanopyLayout,solarCanopyProfile} from './solar-canopy';
import {corners,footprint,overlaps,type Obstacle,type PVArray} from './domain';
import {polygonContains} from './polygon';

export function prepareCanopies(roof:RoofDesign,options:LayoutOptions,neighbors:readonly ShadowCaster[],sites:readonly RoofDesign[]){
 const zones=roof.canopyZones;
 if(!zones?.length)return {raised:[] as PVArray[],reserved:[] as Obstacle[],count:0,capped:false};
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
  const walls=[...hostParapets,...roof.obstacles.flatMap(annexParapets)].map(inCanopyCoordinates);
  const spec=canopyFrameSpec(solarCanopyProfile(outline,zone.settings,roofYaw+rect.yaw).high);
  const drop=canopyBeamInset(spec)+spec.beamDepth;
  const crossed=crossedRoofs(roof,zone,sites);
  const run=(remaining:number,other:readonly ShadowCaster[]=[])=>{
   const casters=[...neighbors,...other].map(caster=>({...caster,vertices:caster.vertices.map(p=>({...p,...toLocal(p,rect)}))}));
   const occlusion=createPanelOcclusion(outline,[...objects,...walls],0,roofYaw+rect.yaw,rays,casters);
   const collision=createPanelOcclusion(outline,[],0,0,[{x:0,y:1,z:0}],casters.filter(c=>!c.canopyZoneId));
   try{
    const result=solarCanopyLayout(outline,objects,{carport:zone.settings,module:roofCanopyModule(roof,zone),edge:zone.edge,
     roofYaw:roofYaw+rect.yaw,baseHeight:0,bearingOutline,parapetWalls:walls,limit:remaining,neighborBlocked:a=>occlusion.blocked(a)||
      collision.blocked({...a,surface:{...a.surface!,height:a.surface!.height-drop}})});
    const arrays=result.arrays.map(a=>({...a,...toWorld(a,rect),id:`zone-${zone.id}-${a.id}`,canopyZoneId:zone.id,
     azimuth:a.azimuth-rect.yaw*180/Math.PI,name:`${name} · ${a.name}`}));
    resolveCanopyFeet(arrays,canopyBearings(roof,[roof,...crossed]));
    return {...result,arrays};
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
 return {raised,reserved:fields.map(f=>f.reserved),count:limit-remaining,capped:canopies.some(result=>result.capped)};
}

export function layoutRoof(roof:RoofDesign,options:LayoutOptions,neighbors:readonly ShadowCaster[],sites:readonly RoofDesign[]=[],
 prepared=prepareCanopies(roof,options,neighbors,sites)){
 const {raised,reserved,count,capped}=prepared;
 const host={...roof.roof,x:0,z:0,yaw:0};
 const adjacent=sites.flatMap(source=>source.id===roof.id?[]:source.arrays.flatMap(a=>{
  if(!a.canopyZoneId)return [];
  const field=footprint(a);
  const rect={...field,...toLocal(toWorld(a,source),roof),yaw:field.yaw+source.yaw-roof.yaw};
  return overlaps(rect,host)?[{...rect,id:source.id+'/'+a.id,name:a.name,height:0,kind:'keepout' as const}]:[];
 }));
 const remaining=(options.limit??MAX_PROJECT_PANELS)-count;
 const objects=[...roof.obstacles,...reserved,...adjacent];
 const rules={...options,roofYaw:roof.canopyZones?.length?geographicYaw(roof):options.roofYaw,limit:remaining};
 const sources=[...neighbors,...roofCanopyShadows(raised)];
 const trace={shadow:false,isolated:false};
 const standard=autoLayout(roof.roof,objects,rules,sources,trace);
 const result={...standard,arrays:[...raised,...standard.arrays],count:count+standard.count,capped:standard.capped||capped};
 // Only diagnose a failed search. Relaxed probes never become installed panels.
 const reason=():import('./empty-layout').EmptyReason=>{
  if(result.capped||!remaining)return 'limit';
  if(trace.isolated)return 'isolated';
  if(trace.shadow)return 'shadow';
  if((rules.edge||rules.ridgeEdge)&&autoLayout(roof.roof,objects,{...rules,edge:0,ridgeEdge:0},sources).count)return 'edge';
  if(rules.layoutAreaEnabled)return 'area';
  if(objects.length)return 'obstacle';
  return 'size';
 };
 return {...result,emptyReason:result.count?undefined:reason()};
}
