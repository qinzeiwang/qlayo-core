import { annexParapetHeight, annexParapetThickness, corners, type Obstacle, type Rect, type Point } from './domain';
import {winterRays,type SunRay} from './solar';
import {tx} from './i18n';
import {flatRoofFootprint} from './flat-roof-shell';
export type ShadowZone = { id: string; name: string; points: Point[]; elevation?:number; topOnly?:boolean };
export function parapets(roof: import("./polygon").Footprint, height: number, thickness=.2): Obstacle[] {
  if(height<=0)return [];
  if(roof.outline){const p=roof.outline,sign=Math.sign(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.z-b.x*a.z;},0));return p.map((a,i)=>{const b=p[(i+1)%p.length],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);return {id:`wall-${i}`,name:tx('女儿墙 {0}',i+1),x:(a.x+b.x)/2-sign*dz/len*.1,z:(a.z+b.z)/2+sign*dx/len*.1,width:len,depth:.2,yaw:-Math.atan2(dz,dx),height};});}
  return [
    [0, (thickness - roof.depth) / 2, roof.width, thickness],
    [0, (roof.depth - thickness) / 2, roof.width, thickness],
    [(thickness - roof.width) / 2, 0, thickness, roof.depth - 2 * thickness],
    [(roof.width - thickness) / 2, 0, thickness, roof.depth - 2 * thickness],
  ].map(([x, z, width, depth], i) => ({ id: `wall-${i}`, name: [tx('北女儿墙'),tx('南女儿墙'),tx('西女儿墙'),tx('东女儿墙')][i], x, z, width, depth, yaw: 0, height }));
}
export function annexParapets(o:Obstacle):Obstacle[] {
  const height=annexParapetHeight(o.topLayout);
  if(o.kind==='keepout'||height<=0)return [];
  if(o.outline){
   const {outer,inner}=flatRoofFootprint(o,height);
   return outer.map((a,i)=>{
    const j=(i+1)%outer.length;
    const outline=[a,outer[j],inner[j],inner[i]];
    return {id:o.id+'/parapet-'+i,name:tx('{0} 女儿墙',o.name),x:o.x,z:o.z,width:o.width,depth:o.depth,
     yaw:o.yaw,outline,height,baseHeight:(o.baseHeight??0)+o.height};
   });
  }
  const c=Math.cos(o.yaw),s=Math.sin(o.yaw);
  return parapets({width:o.width,depth:o.depth},height,annexParapetThickness(o)).map((wall,i)=>({
    ...wall,id:`${o.id}/parapet-${i}`,name:tx('{0} 女儿墙',o.name),
    x:o.x+wall.x*c+wall.z*s,z:o.z-wall.x*s+wall.z*c,yaw:o.yaw,baseHeight:(o.baseHeight??0)+o.height,
  }));
}
const EPS = 1e-8;
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
export function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z).filter((p, i, all) => !i || Math.abs(p.x - all[i - 1].x) > EPS || Math.abs(p.z - all[i - 1].z) > EPS);
  if (sorted.length < 3) return sorted;
  const half = (list: Point[]) => {
    const result: Point[] = [];
    for (const p of list) {
      while (result.length >= 2 && cross(result[result.length - 2], result[result.length - 1], p) <= EPS) result.pop();
      result.push(p);
    }
    return result.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}
export function insideConvex(p: Point, points: Point[]) {
  return points.length >= 3 && points.every((a, i) => cross(a, points[(i + 1) % points.length], p) >= -EPS);
}
// Sutherland-Hodgman clipping; clipping a convex hull retains convexity.
export function clipRoof(points: Point[], roof: import("./polygon").Footprint) {
  for (const [axis, sign, bound] of [['x', 1, roof.width / 2], ['x', -1, roof.width / 2], ['z', 1, roof.depth / 2], ['z', -1, roof.depth / 2]] as const) {
    const result: Point[] = [];
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length], da = bound - sign * a[axis], db = bound - sign * b[axis];
      if (da >= 0) result.push(a);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        result.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      }
    });
    points = result;
  }
  return convexHull(points);
}
export function hitsShadow(rect: Rect, zone: ShadowZone) {
  const a = corners(rect), b = zone.points;
  if (b.length < 3) return false;
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const length = Math.hypot(q.x - p.x, q.z - p.z);
    if (length < EPS) continue;
    const nx = -(q.z - p.z) / length, nz = (q.x - p.x) / length;
    const ap = a.map(v => v.x * nx + v.z * nz), bp = b.map(v => v.x * nx + v.z * nz);
    if (Math.min(Math.max(...ap), Math.max(...bp)) - Math.max(Math.min(...ap), Math.min(...bp)) <= EPS) return false;
  }
  return true;
}
export function shadowZones(roof: import("./polygon").Footprint, objects: Obstacle[], wallHeight: number, roofYaw = 0, rays:readonly SunRay[]=winterRays(), referenceHeight=0): ShadowZone[] {
  const daylight=rays.filter(s=>s.y>1e-6);if(!daylight.length)return [];
  return [...objects.filter(o=>o.kind!=="keepout"), ...parapets(roof, wallHeight)].flatMap(o => {
    const height=o.height-referenceHeight;
    if(referenceHeight>0&&height<=0)return [];
    const base = corners(o);
    const projected = daylight.flatMap(worldSun => {
      const c=Math.cos(roofYaw), s=Math.sin(roofYaw);
      const sun={x:worldSun.x*c-worldSun.z*s,y:worldSun.y,z:worldSun.x*s+worldSun.z*c};
      return base.map(p => ({ x: p.x - height * sun.x / sun.y, z: p.z - height * sun.z / sun.y }));
    });
    // Instantaneous shadow, or conservative hull of the sampled design interval.
    const points = clipRoof(convexHull([...base, ...projected]), roof);
    if (points.length < 3) return [];
    return [{ id: `shadow-${o.id}`, name: `${o.name}${rays.length===1?tx('当前时刻阴影'):tx('冬至时段阴影包络')}`, points }];
  });
}
