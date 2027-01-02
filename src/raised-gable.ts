import type {LayoutOptions} from './auto-layout';
import {defaultModule,rad} from './domain';
import {layoutShadowRays} from './shadow-check';
import {tx} from './i18n';

export type RaisedGable={basis:'horizontal'|'roof';reverse:boolean;angle:number;front:number};
export const defaultRaised:RaisedGable={basis:'horizontal',reverse:false,angle:10,front:.05};
export const validRaised=(v:RaisedGable)=>!!v&&['horizontal','roof'].includes(v.basis)&&typeof v.reverse==='boolean'
 &&Number.isFinite(v.angle)&&v.angle>=0&&v.angle<=45&&Number.isFinite(v.front)&&v.front>=.05&&v.front<=10;
export function raisedSides(o:LayoutOptions){
 const p=o.pitch!,v=o.raisedGable!;
 if(!validRaised(v))throw new Error(tx('架高参数无效'));
 const slope=p.percent/100,m=o.module??defaultModule,n=o.tableRows??1;
 const length=n*m.length+(n-1)*m.gap;
 const yaw=(o.roofYaw??0)+(p.axis==='x'?-Math.PI/2:0)+(v.reverse?Math.PI:0);
 const rays=layoutShadowRays(o);
 const sin=Math.sin(yaw),cos=Math.cos(yaw);
 const side=(sign:1|-1)=>{
  // Local +z points towards the selected eave. Grade is the roof rise towards the rear.
  const grade=sign*slope,angle=rad(v.angle)+(v.basis==='roof'?Math.atan(grade):0);
  if(angle<0)throw new Error(tx('背坡组件将反向，请增大相对屋面倾角'));
  if(angle>Math.PI/4+1e-9)throw new Error(tx('组件水平倾角超过 45°，请减小倾角'));
  const k=Math.cos(angle),tan=Math.tan(angle),rise=length*k*(tan-grade);
  if(v.front+rise<.05-1e-8)throw new Error(tx('后沿净空不足 5 cm，请增大前沿高度或倾角'));
  // Intersect the shadow from the high edge with the next front edge on a sloping deck.
  let ratio=0,reverseRatio=0,lit=0,daylight=0;
  for(const r of rays){
   if(r.y<=0)continue;
   daylight++;
   const q=(sin*r.x+cos*r.z)/r.y;
   // Ignore rays incident on the underside. With the sun behind, the front
   // edge can shade the next rear edge only if the deck is steeper than the module.
   if(1+tan*q<=1e-9)continue;
   lit++;
   ratio=Math.max(ratio,q);
   reverseRatio=Math.max(reverseRatio,-q);
  }
  const clearance=(h:number,q:number,g:number)=>1+g*q<=0?Infinity:Math.max(0,h)*q/(1+g*q);
  const distance=Math.max(clearance(rise,ratio,grade),clearance(-rise,reverseRatio,-grade));
  const recommended=Math.ceil(distance*100)/100;
  const gap=o.spacingMode==='manual'?o.rowGap??0:recommended;
  return {grade,k,tan,rise,recommended,gap,ratio,reverseRatio,lit,daylight};
 };
 const facing=side(1),back=side(-1);
 const ridge=o.ridgeEdge??o.edge;
 // Distance from the crest to the far-side front edge, accounting for both setbacks.
 const {ratio,reverseRatio}=facing;
 const setback=ratio*slope>=1?Infinity:Math.max(ridge,(facing.rise*ratio-ridge*(1+slope*ratio))/(1-slope*ratio));
 // Reverse incidence across the crest: the opposite front edge is the caster.
 const facingSetback=reverseRatio*slope>=1?Infinity:Math.max(ridge,
  (-facing.rise*reverseRatio-setback*(1+slope*reverseRatio))/(1-slope*reverseRatio));
 return {facing,back,setback,facingSetback};
}
