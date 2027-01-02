import {raisedSides} from './raised-gable';
import {PITCHED_PANEL_OFFSET} from './domain';
import {MAX_PROJECT_PANELS} from './project-limits';
import {corners,initial,overlaps,validModule,defaultModule,type Obstacle,type Params,type PVArray} from './domain';
import {gableSpans,roofGradient,roofHeight,validPitch} from './pitched-roof';
import {polygonContains,type Footprint} from './polygon';
import type {LayoutOptions} from './auto-layout';
import {tx} from './i18n';

type Band={z:number;rows:number;depth:number;direction:1|-1};
type AxisSection={start:number;end:number};

/** Only a straight keep-out strip spanning the entire cross-roof dimension sets a new section. */
function axisSections(roof:Footprint,objects:Obstacle[],turned:boolean,axis:'x'|'z'):AxisSection[]{
 const halfAlong=(axis==='x'?(turned?roof.depth:roof.width):(turned?roof.width:roof.depth))/2;
 const halfCross=(axis==='x'?(turned?roof.width:roof.depth):(turned?roof.depth:roof.width))/2;
 const start=-halfAlong,end=halfAlong,tolerance=1e-6;
 const strips=objects.filter(o=>o.kind==='keepout').flatMap(object=>{
  const points=corners(object).map(p=>turned?{x:p.z,z:-p.x}:p);
  if(points.length!==4)return [];
  const alongValues=points.map(p=>p[axis]),crossValues=points.map(p=>p[axis==='x'?'z':'x']);
  const lo=Math.min(...alongValues),hi=Math.max(...alongValues);
  const cLo=Math.min(...crossValues),cHi=Math.max(...crossValues);
  if(cLo>-halfCross+tolerance||cHi<halfCross-tolerance)return [];
  if(!points.every(p=>(Math.abs(p[axis]-lo)<=tolerance||Math.abs(p[axis]-hi)<=tolerance)
   &&(Math.abs(p[axis==='x'?'z':'x']-cLo)<=tolerance||Math.abs(p[axis==='x'?'z':'x']-cHi)<=tolerance)))return [];
  return [{start:Math.max(start,lo),end:Math.min(end,hi)}];
 }).filter(strip=>strip.end-strip.start>tolerance).sort((a,b)=>a.start-b.start);
 const sections:AxisSection[]=[];
 let cursor=start;
 for(const strip of strips){
  if(strip.start>cursor+tolerance)sections.push({start:cursor,end:strip.start});
  cursor=Math.max(cursor,strip.end);
 }
 if(end>cursor+tolerance)sections.push({start:cursor,end});
 return sections;
}

export function standardPitchedLayout(roof:Footprint,objects:Obstacle[],o:LayoutOptions,neighborBlocked?:(array:Params)=>boolean){
 // ridge: setback at the ridge (gable) or the high side (single slope); o.edge: everywhere else (including interior gutters).
 const p=o.pitch!,ridge=o.ridgeEdge??o.edge,m=o.module??defaultModule,rows=o.tableRows??1,limit=o.limit??MAX_PROJECT_PANELS;
 if(!validPitch(p,roof)||!validModule(m)||![roof.width,roof.depth,o.edge,ridge,o.gap,o.rowGap??0].every(Number.isFinite)||roof.width<=0||roof.depth<=0||o.edge<0||ridge<0||o.gap<0||(o.rowGap??0)<0||!Number.isInteger(rows)||rows<1||rows>6||!Number.isInteger(o.maxColumns)||o.maxColumns<1||o.maxColumns>100||!Number.isInteger(limit)||limit<0||limit>MAX_PROJECT_PANELS)throw new Error(tx('标准组件坡面布置参数无效'));
 const raised=p.kind==='gable'&&!p.spans?.length&&o.raisedGable?raisedSides(o):undefined;
 const forward=raised&&o.raisedGable!.reverse?-1:1;
 const turned=raised?p.axis==='x':!o.portrait,local=(x:number,z:number)=>turned?{x:-z,z:x}:{x,z};
 const roofW=turned?roof.depth:roof.width,roofD=turned?roof.width:roof.depth;
 const arrays:PVArray[]=[];let count=0;
 const actual=raised?raised.facing.gap:o.rowGap??0;
 const recommended=raised?.facing.recommended??0;
 const result=(capped=false)=>({arrays,count,capped,rowGap:actual,actual,recommended,shortened:actual<recommended});
 const centered=p.kind==='gable'&&(o.alignment??'center')==='center';
 const slopeAcrossBands=(p.axis==='z')!==turned;
 const flipWork=turned&&p.axis==='x';
 const hasConstraints=!!roof.outline||objects.length>0||!!neighborBlocked;
 const spans=p.kind==='gable'?gableSpans(roof,p):[{start:-(p.axis==='x'?roof.width:roof.depth)/2,end:(p.axis==='x'?roof.width:roof.depth)/2,percent:p.percent}];

 for(let spanIndex=0;spanIndex<spans.length;spanIndex++){
  const sp=spans[spanIndex],mid=(sp.start+sp.end)/2,slope=sp.percent/100;
  for(const direction of (raised?[forward,-forward]:[0])){
  const sidePlan=raised&&(direction===forward?raised.facing:raised.back);
  const kx=slopeAcrossBands?1:1/Math.sqrt(1+slope*slope);
  const kz=sidePlan?.k??(slopeAcrossBands?1/Math.sqrt(1+slope*slope):1);
  const w=m.width*kx,rowPitch=(m.length+m.gap)*kz,colPitch=w+m.gap*kx;
  const workLo=flipWork?-sp.end:sp.start,workHi=flipWork?-sp.start:sp.end,workMid=flipWork?-mid:mid;

  const makeBands=(start:number,end:number,direction:1|-1):Band[]=>{
   const bands:Band[]=[];let cursor=start;
   while(direction>0?cursor<end-1e-7:cursor>end+1e-7){
    let bandRows=rows,depth=0;
    while(bandRows>0){
     depth=(bandRows*m.length+(bandRows-1)*m.gap)*kz;
     if(direction>0?cursor+depth<=end+1e-7:cursor-depth>=end-1e-7)break;
     bandRows--;
    }
    if(!bandRows)break;
    bands.push({z:cursor+direction*depth/2,rows:bandRows,depth,direction});
    cursor+=direction*(depth+(sidePlan?.gap??(o.rowGap??0)*kz));
   }
   return bands;
  };
  const makeColumns=(start:number,end:number,direction:1|-1)=>{
   const values:number[]=[];let boundary=start,column=0;
   while(true){
    const x=boundary+direction*w/2;
    if(direction>0?x+w/2>end+1e-7:x-w/2<end-1e-7)break;
    values.push(x);column++;
    boundary+=direction*(w+(column%o.maxColumns===0?o.gap:m.gap)*kx);
   }
   return values;
  };
  const arrayAt=(x:number,z:number,r:number,cols:number)=>{
   const c=local(x,z),grad=roofGradient(p,c.x,c.z);
   if(sidePlan){
    const deck=roofHeight(roof,p,c.x,c.z),half=(r*m.length+(r-1)*m.gap)*kz/2;
    const height=deck+o.raisedGable!.front+half*(sidePlan.tan-sidePlan.grade)-PITCHED_PANEL_OFFSET;
    return {...initial,...c,module:{...m},rows:r,columns:cols,connectedRows:true,portrait:true,
     azimuth:((turned?270:180)+(forward===1?0:180))%360,tilt:0,
     seamRack:{deck,grade:sidePlan.grade},surface:{sx:0,sz:-sidePlan.tan,height}};
   }
   return {...initial,...c,module:{...m},rows:r,columns:cols,connectedRows:true,portrait:true,azimuth:turned?270:180,tilt:0,surface:{sx:turned?grad.sz:grad.sx,sz:turned?-grad.sx:grad.sz,height:roofHeight(roof,p,c.x,c.z)}};
  };
  const cellValid=(x:number,chosenZ:number,chosen:number)=>{
   const chosenDepth=(chosen*m.length+(chosen-1)*m.gap)*kz;
   // Sliding can make a previously blocked grid cell usable. Check its
   // setback again before allowing it into the final layout.
   const freeCenter=slopeAcrossBands?x:chosenZ;
   const freeSize=slopeAcrossBands?w:chosenDepth;
   const halfExtent=(slopeAcrossBands?roofW:roofD)/2-o.edge;
   if(Math.abs(freeCenter)+freeSize/2>halfExtent+1e-7)return {ok:false,side:0};
   const c=local(x,chosenZ),rect={...c,width:w,depth:chosenDepth,yaw:turned?-Math.PI/2:0},v=corners(rect).map(t=>p.axis==='x'?t.x:t.z);
   const side=p.kind==='gable'?(spanIndex*2+(c[p.axis]<mid?0:1)):0;
   const insideOutline=!roof.outline||polygonContains(roof.outline,corners(rect),o.edge);
   const insideSpan=p.kind!=='gable'||(Math.min(...v)>=sp.start+o.edge-1e-7&&Math.max(...v)<=sp.end-o.edge+1e-7&&(Math.max(...v)<=mid-ridge+1e-7||Math.min(...v)>=mid+ridge-1e-7));
   if(insideOutline&&insideSpan&&!objects.some(t=>overlaps(rect,t))&&!neighborBlocked?.(arrayAt(x,chosenZ,chosen,1)))return {ok:true,side};
   return {ok:false,side};
  };
  const fitColumn=(x:number,{z,rows:bandRows,depth,direction}:Band)=>{
   const bandStart=z-direction*depth/2;
   for(let chosen=bandRows;chosen>0;chosen--){
    const chosenDepth=(chosen*m.length+(chosen-1)*m.gap)*kz;
    for(let offset=0;offset<=bandRows-chosen;offset++){
     const chosenZ=bandStart+direction*(offset*rowPitch+chosenDepth/2);
     const check=cellValid(x,chosenZ,chosen);
     if(check.ok)return {chosen,chosenZ,side:check.side};
    }
   }
   return {chosen:0,chosenZ:z,side:0};
  };

  // Helper: optimize columns for one section [section.start, section.end] along working x.
  const optimizeSectionColumns=(section:AxisSection,activeBands:Band[],centerSection:boolean):number[]=>{
   const start=Math.max(section.start,-roofW/2+o.edge),end=Math.min(section.end,roofW/2-o.edge);
   if(end-start<w-1e-7)return [];
   const fitted=makeColumns(start,end,1);
   if(!fitted.length)return [];
   const idealOffset=(end-fitted.at(-1)!-w/2)/2;
   if(!hasConstraints)return centerSection?fitted.map(x=>x+idealOffset):fitted;

   const candidates:number[][]=[];
   const seen=new Set<string>();
   const pushCandidate=(cols:number[])=>{
    const clipped=cols.filter(x=>x-w/2>=start-1e-7&&x+w/2<=end+1e-7);
    if(!clipped.length)return;
    const key=clipped.map(x=>x.toFixed(7)).join(',');
    if(!seen.has(key)){seen.add(key);candidates.push(clipped);}
   };
   pushCandidate(fitted);
   pushCandidate(fitted.map(x=>x+idealOffset));
   pushCandidate(makeColumns(end,start,-1).reverse());
   // Anchor alternatives to both section edges and inset edges for max capacity around shadows/obstacles.
   for(const direction of [1,-1] as const){
    for(let phase=0;phase<12;phase++){
     const offset=phase*colPitch/12;
     pushCandidate(direction===1?makeColumns(start+offset,end,1):makeColumns(end-offset,start,-1).reverse());
     if(Math.abs(start-section.start)>1e-6||Math.abs(end-section.end)>1e-6){
      pushCandidate(direction===1?makeColumns(section.start+offset,section.end,1):makeColumns(section.end-offset,section.start,-1).reverse());
     }
    }
   }

   let best:number[]=[],bestCount=-1,bestMetric=Infinity;
   for(const columns of candidates){
    let usable=0,first=Infinity,last=-Infinity;
    for(const x of columns){
     let colTotal=0;
     for(const band of activeBands)colTotal+=fitColumn(x,band).chosen;
     if(colTotal){usable+=colTotal;first=Math.min(first,x);last=Math.max(last,x);}
    }
    const metric=usable
     ?(centerSection?Math.abs((first-w/2-start)-(end-(last+w/2))):(first-w/2-start))
     :Infinity;
    if(usable>bestCount||(usable===bestCount&&metric<bestMetric-1e-7)){
     best=columns;bestCount=usable;bestMetric=metric;
    }
   }
   if(!centerSection||bestCount<=0)return best;

   // Rigidly slide the winning max-capacity block toward exact visual center without losing any panel.
   const placed:{x:number;chosenZ:number;chosen:number}[]=[];
   let first=Infinity,last=-Infinity;
   for(const x of best){
    for(const band of activeBands){
     const fit=fitColumn(x,band);
     if(fit.chosen){placed.push({x,chosenZ:fit.chosenZ,chosen:fit.chosen});first=Math.min(first,x);last=Math.max(last,x);}
    }
   }
   const targetDx=((start+end)-((first-w/2)+(last+w/2)))/2;
   if(Math.abs(targetDx)<=1e-6)return best;
   const canShift=(dx:number)=>{
    if(first-w/2+dx<start-1e-7||last+w/2+dx>end+1e-7)return false;
    return placed.every(cell=>cellValid(cell.x+dx,cell.chosenZ,cell.chosen).ok);
   };
   let shift=0;
   if(canShift(targetDx))shift=targetDx;
   else{
    let lo=0,hi=1;
    for(let iter=0;iter<18;iter++){
     const midT=(lo+hi)/2;
     if(canShift(targetDx*midT))lo=midT;else hi=midT;
    }
    shift=targetDx*lo;
   }
   return Math.abs(shift)>1e-7?best.map(x=>x+shift):best;
  };

  // Helper: optimize bands for one section along working z when !slopeAcrossBands (bands parallel to ridge).
  const optimizeSectionBands=(section:AxisSection,probeColumns:number[],centerSection:boolean):Band[]=>{
   const start=Math.max(section.start,-roofD/2+o.edge),end=Math.min(section.end,roofD/2-o.edge);
   const base=makeBands(start,end,1);
   if(!base.length)return [];
   const last=base.at(-1)!;
   const idealOffset=(end-last.z-last.depth/2)/2;
   if(!hasConstraints)return centerSection?base.map(b=>({...b,z:b.z+idealOffset})):base;

   const candidates:Band[][]=[base,base.map(b=>({...b,z:b.z+idealOffset})),makeBands(end,start,-1).reverse()];
   let best=base,bestCount=-1,bestMetric=Infinity;
   for(const candidate of candidates){
    let usable=0,firstLo=Infinity,lastHi=-Infinity;
    for(const band of candidate){
     let bandTotal=0;
     for(const x of probeColumns)bandTotal+=fitColumn(x,band).chosen;
     if(bandTotal){usable+=bandTotal;firstLo=Math.min(firstLo,band.z-band.depth/2);lastHi=Math.max(lastHi,band.z+band.depth/2);}
    }
    const metric=usable?(centerSection?Math.abs((firstLo-start)-(end-lastHi)):(firstLo-start)):Infinity;
    if(usable>bestCount||(usable===bestCount&&metric<bestMetric-1e-7)){
     best=candidate;bestCount=usable;bestMetric=metric;
    }
   }
   if(!centerSection||bestCount<=0)return best;

   const placed:{x:number;chosenZ:number;chosen:number}[]=[];
   let firstLo=Infinity,lastHi=-Infinity;
   for(const band of best){
    for(const x of probeColumns){
     const fit=fitColumn(x,band);
     if(fit.chosen){
      const d=(fit.chosen*m.length+(fit.chosen-1)*m.gap)*kz;
      placed.push({x,chosenZ:fit.chosenZ,chosen:fit.chosen});
      firstLo=Math.min(firstLo,fit.chosenZ-d/2);lastHi=Math.max(lastHi,fit.chosenZ+d/2);
     }
    }
   }
   const targetDz=((start+end)-(firstLo+lastHi))/2;
   if(Math.abs(targetDz)<=1e-6)return best;
   const canShift=(dz:number)=>{
    if(firstLo+dz<start-1e-7||lastHi+dz>end+1e-7)return false;
    return placed.every(cell=>cellValid(cell.x,cell.chosenZ+dz,cell.chosen).ok);
   };
   let shift=0;
   if(canShift(targetDz))shift=targetDz;
   else{
    let lo=0,hi=1;
    for(let iter=0;iter<18;iter++){
     const midT=(lo+hi)/2;
     if(canShift(targetDz*midT))lo=midT;else hi=midT;
    }
    shift=targetDz*lo;
   }
   return Math.abs(shift)>1e-7?best.map(b=>({...b,z:b.z+shift})):best;
  };

  let bands:Band[];
  const columnGroups:number[][]=[];
  if(slopeAcrossBands){
   if(p.kind==='gable'){
    if(raised){
     const inset=direction===forward?raised.facingSetback:raised.setback;
     bands=makeBands(workMid+direction*inset,direction===1?workHi-o.edge:workLo+o.edge,direction===1?1:-1);
    }else bands=[...makeBands(workMid-ridge,workLo+o.edge,-1),...makeBands(workMid+ridge,workHi-o.edge,1)];
   }else{
    const high=turned?-p.high:p.high;
    bands=high>0?makeBands(roofD/2-ridge,-roofD/2+o.edge,-1):makeBands(-roofD/2+ridge,roofD/2-o.edge,1);
   }
   const xSections=axisSections(roof,objects,turned,'x');
   for(const section of xSections){
    const cols=optimizeSectionColumns(section,bands,centered);
    if(cols.length)columnGroups.push(cols);
   }
  }else{
   if(p.kind==='gable'){
    columnGroups.push(makeColumns(workMid-ridge,workLo+o.edge,-1),makeColumns(workMid+ridge,workHi-o.edge,1));
   }else{
    columnGroups.push(p.high>0?makeColumns(roofW/2-ridge,-roofW/2+o.edge,-1):makeColumns(-roofW/2+ridge,roofW/2-o.edge,1));
   }
   const probeCols=columnGroups.flat();
   const zSections=axisSections(roof,objects,turned,'z');
   bands=zSections.flatMap(section=>optimizeSectionBands(section,probeCols,centered));
  }

  for(const band of bands)for(const columns of columnGroups){
   let run:number[]=[],runSide=0,runRows=band.rows,runZ=band.z,previousX:number|undefined;
   const flush=()=>{if(!run.length)return;arrays.push({...arrayAt((run[0]+run[run.length-1])/2,runZ,runRows,run.length),id:`standard-${arrays.length+1}`,name:tx('标准阵列 {0}',arrays.length+1)});run=[];previousX=undefined;};
   for(const x of columns){
    const {chosen,chosenZ,side}=fitColumn(x,band);
    const discontinuous=previousX!==undefined&&Math.abs(Math.abs(x-previousX)-colPitch)>1e-6;
    if(!chosen)flush();else{
     if(count+chosen>limit){flush();return result(true);}
     if(run.length&&(chosen!==runRows||Math.abs(chosenZ-runZ)>1e-6||(p.kind==='gable'&&side!==runSide)||discontinuous))flush();
     runRows=chosen;runZ=chosenZ;runSide=side;run.push(x);previousX=x;count+=chosen;
     if(run.length===o.maxColumns)flush();
    }
   }
   flush();
  }
 }
 }
 return result();
}
