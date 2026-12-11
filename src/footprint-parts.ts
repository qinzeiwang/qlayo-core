import {ShapeUtils,Vector2} from 'three';
import {corners,type Point,type Rect} from './domain';

export function triangulateLoop(loop:Point[],holes:Point[][]=[]){
 const vectors=(points:Point[])=>points.map(p=>new Vector2(p.x,p.z));
 const vertices=[...loop,...holes.flat()];
 return ShapeUtils.triangulateShape(vectors(loop),holes.map(vectors)).map(face=>face.map(i=>vertices[i]));
}

/** A concave footprint is a collection of convex prisms for clipping and shadows. */
export function footprintParts(rect:Rect){
 const loop=corners(rect);
 return rect.outline?triangulateLoop(loop):[loop];
}
