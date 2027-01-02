import type {Point} from './domain';
import type {Footprint} from './polygon';
import type {RoofPitch} from './pitched-roof';

// Fractions measured from the negative local edges survive resizing and rotation.
export type HipRidge={start:number;end:number;cross:number;rise:number};
export const defaultHip:HipRidge={start:.25,end:.75,cross:.5,rise:2};
export function validHip(p:RoofPitch,roof?:Footprint){
 const h=p.ridge;
 return !!h&&!p.spans&&!roof?.outline&&[h.start,h.end,h.cross,h.rise].every(Number.isFinite)
  &&h.start>0&&h.end<1&&h.end>h.start&&h.cross>0&&h.cross<1&&h.rise>0&&p.eave+h.rise<=200;
}
export function drawRidge(r:Footprint,a:Point,b:Point,rise:number){
 const axis=Math.abs(a.x-b.x)>=Math.abs(a.z-b.z)?'z':'x';
 const length=axis==='z'?r.width:r.depth,span=axis==='z'?r.depth:r.width;
 const along=axis==='z'?'x':'z';
 const start=Math.min(a[along],b[along]),end=Math.max(a[along],b[along]);
 if(end-start<.1||start<=-length/2||end>=length/2||Math.max(Math.abs(a[axis]),Math.abs(b[axis]))>=span/2)return;
 return {axis,ridge:{start:start/length+.5,end:end/length+.5,cross:a[axis]/span+.5,rise}} as const;
}
export function hipFaces(roof:Footprint,p:RoofPitch){
 const h=p.ridge!,w=roof.width/2,d=roof.depth/2;
 const at=(t:number)=>p.axis==='z'?{x:(t-.5)*roof.width,z:(h.cross-.5)*roof.depth}
  :{x:(h.cross-.5)*roof.width,z:(t-.5)*roof.depth};
 const a=at(h.start),b=at(h.end);
 const corners=[{x:-w,z:-d},{x:w,z:-d},{x:w,z:d},{x:-w,z:d}];
 const peaks=p.axis==='z'?[a,b,b,a]:[a,a,b,b];
 return corners.map((left,i)=>{
  const j=(i+1)%4,right=corners[j],lo=peaks[i],hi=peaks[j];
  const width=i%2?roof.depth:roof.width;
  const ux=(right.x-left.x)/width,uz=(right.z-left.z)/width;
  const run=(lo.z-left.z)*ux-(lo.x-left.x)*uz,slope=h.rise/run;
  const distance=(v:Point)=>(v.z-left.z)*ux-(v.x-left.x)*uz;
  const along=(v:Point)=>(v.x-left.x)*ux+(v.z-left.z)*uz;
  const position=(u:number,v:number)=>({x:left.x+u*ux-v*uz,z:left.z+u*uz+v*ux});
  return {i,left,right,lo,hi,width,run,slope,position,distance,along,azimuth:i*90,
   sx:-uz*slope,sz:ux*slope,points:lo===hi?[left,right,lo]:[left,right,hi,lo]};
 });
}
export function hipFace(roof:Footprint,p:RoofPitch,q:Point){
 return hipFaces(roof,p).reduce((a,b)=>a.distance(q)*a.slope<=b.distance(q)*b.slope?a:b);
}
export function hipLines(roof:Footprint,p:RoofPitch):[Point,Point][]{
 const faces=hipFaces(roof,p),long=faces.find(f=>f.lo!==f.hi)!;
 return [[long.lo,long.hi],...faces.map(f=>[f.left,f.lo] as [Point,Point])];
}
export function hipIntersection(a:Point,b:Point,c:Point,d:Point){
 const x=b.x-a.x,z=b.z-a.z,dx=d.x-c.x,dz=d.z-c.z;
 const det=x*dz-z*dx;
 if(Math.abs(det)<1e-10)return;
 const t=((c.x-a.x)*dz-(c.z-a.z)*dx)/det,u=((c.x-a.x)*z-(c.z-a.z)*x)/det;
 if(t>0&&t<1&&u>=0&&u<=1)return t;
}
