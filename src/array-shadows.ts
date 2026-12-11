import {createPanelOcclusion} from './panel-occlusion';
import {gableSelfShadowCasters} from './gable-geometry';
import {pitchedParapetCasters} from './pitched-shadow-zones';
import {geographicYaw,worldObstacle,type RoofDesign} from './roof-project';
import type {ShadowRays} from './solar';
import {layoutShadowRays} from './shadow-check';
import {neighborShadowCasters,roofShadowDatum} from './neighbor-shadows';
import {tx} from './i18n';
import {roofCanopyShadows} from './roof-canopy';

export function createRoofOcclusion(r:RoofDesign,rays:ShadowRays=layoutShadowRays(r.layoutOptions),roofs:readonly RoofDesign[]=[]){
 const datum=roofShadowDatum(r);
 const objects=r.carport&&!r.carport.canopy?[]:r.obstacles.map(o=>{const actual=worldObstacle(o,r);return {...o,baseHeight:(actual.baseHeight??0)-datum,height:actual.height};});
 if(r.pitch&&!r.carport)objects.push(...pitchedParapetCasters(r.roof,r.pitch,r.wallHeight));
 const selfCasters=r.pitch?.kind==='gable'&&r.pitch.spans&&r.pitch.spans.length>1?gableSelfShadowCasters(r.roof,r.pitch,tx('相邻坡面')):[];
 return createPanelOcclusion(r.roof,objects,r.pitch||r.carport?0:r.wallHeight,geographicYaw(r),rays,[...neighborShadowCasters(r,roofs,rays),...selfCasters,...roofCanopyShadows(r.arrays)]);
}
