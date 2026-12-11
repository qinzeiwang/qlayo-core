import type {Rect} from './domain';
import type {RoofDesign} from './roof-project';
import {carportPortrait} from './carport';
import {rescaleGableSpans} from './pitched-roof';
import {longRidgeAxis} from './roof-direction';

/** Resize about the first clicked corner, keeping the drawn direction and side. */
export function resizeDrawnRoof(rect:Rect,side:1|-1,length:number|undefined,width:number|undefined):Rect{
 const nextWidth=length??rect.width,nextDepth=width??rect.depth;
 const along=(nextWidth-rect.width)/2,across=side*(nextDepth-rect.depth)/2;
 const c=Math.cos(rect.yaw),s=Math.sin(rect.yaw);
 return {...rect,x:rect.x+along*c+across*s,z:rect.z-along*s+across*c,width:nextWidth,depth:nextDepth};
}

/** Update only a drawing draft; project arrays stay untouched until explicit confirmation. */
export function drawingRegionGeometry(region:RoofDesign,rect:Rect,carportAlongFirstEdge=false):RoofDesign{
 const roof={width:rect.width,depth:rect.depth,outline:rect.outline?.map(p=>({...p}))};
 let pitch=region.pitch;
 if(pitch?.kind==='gable'){
  const axis=longRidgeAxis(roof);
  const oldSpan=pitch.axis==='x'?region.roof.width:region.roof.depth;
  const newSpan=axis==='x'?roof.width:roof.depth;
  pitch=pitch.spans?{...pitch,axis,spans:rescaleGableSpans(pitch.spans,oldSpan,newSpan)}:{...pitch,axis};
 }
 return {...region,pitch,x:rect.x,z:rect.z,yaw:rect.yaw,roof,
  layoutOptions:region.carport&&!region.carport.canopy?{...region.layoutOptions,portrait:!carportAlongFirstEdge&&carportPortrait(roof)}:region.layoutOptions};
}
