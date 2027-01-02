import type {LayoutOptions} from './auto-layout';
import {defaultModule,footprint,initial,overlaps,validModule,type Obstacle,type Params,type PVArray} from './domain';
import {validPitch} from './pitched-roof';
import {hipFaces} from './hip-roof';
import type {Footprint} from './polygon';
import {MAX_PROJECT_PANELS} from './project-limits';
import {tx} from './i18n';

export function hipLayout(roof:Footprint,objects:Obstacle[],o:LayoutOptions,blocked?:(a:Params)=>boolean){
 const p=o.pitch!,m=o.module??defaultModule,limit=o.limit??MAX_PROJECT_PANELS;
 const ridge=o.ridgeEdge??o.edge,rows=o.tableRows??1,rowGap=o.rowGap??0;
 if(!validPitch(p,roof)||![roof.width,roof.depth].every(n=>Number.isFinite(n)&&n>0)||!validModule(m)||![o.edge,ridge,rowGap,o.gap].every(n=>Number.isFinite(n)&&n>=0)
  ||!Number.isInteger(o.maxColumns)||o.maxColumns<1||o.maxColumns>100||!Number.isInteger(rows)||rows<1||rows>6
  ||!Number.isInteger(limit)||limit<0||limit>MAX_PROJECT_PANELS)throw Error(tx('标准组件坡面布置参数无效'));
 const w=o.portrait?m.width:m.length,l=o.portrait?m.length:m.width;
 const arrays:PVArray[]=[];
 let count=0;
 const result=(capped=false)=>({arrays,count,capped,rowGap,actual:rowGap,recommended:0,shortened:false});
 for(const f of hipFaces(roof,p)){
  const k=1/Math.hypot(1,f.slope),depth=l*k;
  const a=f.along(f.lo)/f.run,b=(f.width-f.along(f.hi))/f.run;
  // Inset the two diagonal hip lines by their perpendicular plan distance.
  const insetA=ridge*Math.hypot(1,a),insetB=ridge*Math.hypot(1,b);
  // Keep the same column grid and access aisles as rows taper towards the ridge.
  const left0=a*(o.edge+depth)+insetA,available=f.width-b*(o.edge+depth)-insetB-left0;
  if(available<w-1e-7)continue;
  const span=(n:number)=>n*w+(n-1)*m.gap+Math.floor((n-1)/o.maxColumns)*(o.gap-m.gap);
  let n=Math.floor((available+Math.min(m.gap,o.gap))/(w+Math.min(m.gap,o.gap))+1e-7);
  while(n&&span(n)>available+1e-7)n--;
  const start=left0+(o.alignment==='edge'?0:(available-span(n))/2);
  let v=o.edge;
  for(let row=0;v+depth<=f.run-ridge+1e-7;row++){
   const left=a*(v+depth)+insetA,right=f.width-b*(v+depth)-insetB;
   if(right-left<w-1e-7)break;
   const center=v+depth/2;
   const arrayAt=(u:number,columns:number)=>({...initial,...f.position(u,center),rows:1,columns,module:m,portrait:o.portrait,
    connectedRows:true,azimuth:f.azimuth,tilt:0,surface:{sx:0,sz:-f.slope,height:p.eave-3.5+center*f.slope}});
   let run=0,last=0;
   const flush=()=>{
    if(!run)return;
    arrays.push({...arrayAt(last-(run-1)*(w+m.gap)/2,run),id:'hip-'+(arrays.length+1),name:tx('阵列 {0}',arrays.length+1)});
    run=0;
   };
   for(let i=0;i<n;i++){
    const u=start+i*(w+m.gap)+Math.floor(i/o.maxColumns)*(o.gap-m.gap)+w/2;
    if(u-w/2<left-1e-7)continue;
    if(u+w/2>right+1e-7)break;
    const cell=arrayAt(u,1),rect=footprint(cell);
    if(i%o.maxColumns===0)flush();
    if(objects.some(obj=>overlaps(rect,obj))||blocked?.(cell)){flush();continue;}
    if(count===limit){flush();return result(true);}
    run++;count++;last=u;
   }
   flush();
   v+=depth+((row+1)%rows===0?rowGap:m.gap)*k;
  }
 }
 return result();
}
