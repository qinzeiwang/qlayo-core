import {hipFace} from './hip-roof';
import {layoutAzimuth,localLayoutAzimuth,tableSpacing} from './auto-layout';
import {buildingTop} from './building-top';
import {annexFrontHeight,corners,defaultModule,DEFAULT_FRONT_HEIGHT,footprint,geometry,overlaps,type ModuleSpec,type Point,type PVArray} from './domain';
import {tx} from './i18n';
import {newId} from './ids';
import {gableSpans,roofGradient,roofHeight,type RoofPitch} from './pitched-roof';
import {insidePolygon,polygonsOverlap} from './polygon';
import {MAX_ARRAY_PANELS,MAX_FLAT_TABLE_ROWS} from './project-limits';
import {toLocal,toWorld,type RoofDesign} from './roof-project';

// Automatic annex arrays stay locked. Manual additions on the same top remain editable.
export const manualRoofArray=(a:PVArray)=>!a.mounting&&(!a.hostObstacleId||!!a.manualGroupId);
const frame=(a:PVArray)=>({x:a.x,z:a.z,yaw:geometry(a).yaw});
const group=(a:PVArray)=>a.manualGroupId??a.id;
const epsilon=1e-7;
const mergeTol=1e-4;

function slopeFacet(roof:{width:number;depth:number},pitch:RoofPitch,p:Point){
 if(pitch.kind==='hip')return hipFace(roof,pitch,p).i;
 if(pitch.kind==='single')return 'single';
 const spans=gableSpans(roof,pitch),t=pitch.axis==='x'?p.x:p.z;
 let index=spans.length-1;
 for(let i=0;i<spans.length;i++)if(t<=spans[i].end+epsilon){index=i;break;}
 const sp=spans[index],mid=(sp.start+sp.end)/2;
 return `${index}:${t<mid?-1:1}`;
}

function sameModuleSpec(a:ModuleSpec,b:ModuleSpec){
 return (a.kind??'standard')===(b.kind??'standard')
  &&Math.abs(a.width-b.width)<1e-6&&Math.abs(a.length-b.length)<1e-6
  &&Math.abs(a.gap-b.gap)<1e-6&&Math.abs(a.power-b.power)<1e-6;
}

function sameAzimuth(a:number,b:number){
 const diff=Math.abs((((a-b)%360)+540)%360-180);
 return diff<1e-5;
}

function selectBlock(a:PVArray,g:ReturnType<typeof geometry>,row:number,col:number,rows:number,columns:number):PVArray{
 const first=g.panels[row*a.columns+col],last=g.panels[(row+rows-1)*a.columns+col+columns-1];
 const x=(first.x+last.x)/2,z=(first.z+last.z)/2;
 return {...a,...toWorld({x,z},{x:a.x,z:a.z,yaw:g.yaw}),id:newId(),manualGroupId:group(a),rows,columns,
  ...(a.surface?{surface:{...a.surface,height:a.surface.height+a.surface.sx*x+a.surface.sz*z}}
   :a.connectedRows?{tableHeightOffset:(a.tableHeightOffset??0)+(a.rows-row-rows)*(g.l+(a.module?.gap??defaultModule.gap))*Math.sin(g.tilt)}:{})};
}

export type ManualCell={id:string;row:number;col:number};

export function removeManualPanels(arrays:PVArray[],cells:ManualCell[]){
 const byArray=new Map<string,ManualCell[]>();
 for(const cell of cells){
  const selected=byArray.get(cell.id);
  if(selected)selected.push(cell);
  else byArray.set(cell.id,[cell]);
 }
 return arrays.flatMap(a=>{
  const selected=byArray.get(a.id);
  if(!selected||!manualRoofArray(a))return [a];
  const removed=new Set(selected.filter(({row,col})=>row>=0&&row<a.rows&&col>=0&&col<a.columns)
   .map(({row,col})=>row*a.columns+col));
  if(!removed.size)return [a];
  if(removed.size===a.rows*a.columns)return [];

  // Adjacent rows with the same surviving column run can reuse one rectangular table.
  const finished:{row:number;col:number;rows:number;columns:number}[]=[];
  const g=geometry(a);
  let open=new Map<string,typeof finished[number]>();
  for(let row=0;row<a.rows;row++){
   const next=new Map<string,typeof finished[number]>();
   for(let col=0;col<a.columns;){
    if(removed.has(row*a.columns+col)){col++;continue;}
    const start=col++;
    while(col<a.columns&&!removed.has(row*a.columns+col))col++;
    const columns=col-start,key=start+':'+columns;
    const block=open.get(key);
    if(block){block.rows++;next.set(key,block);open.delete(key);}
    else next.set(key,{row,col:start,rows:1,columns});
   }
   finished.push(...open.values());
   open=next;
  }
  finished.push(...open.values());
  return finished.map(b=>selectBlock(a,g,b.row,b.col,b.rows,b.columns));
 });
}

function tryMergePair(a:PVArray,b:PVArray):PVArray|undefined{
 if(a.hostObstacleId!==b.hostObstacleId||!manualRoofArray(a)||!manualRoofArray(b))return;
 const ma=a.module??defaultModule,mb=b.module??defaultModule;
 if(!sameModuleSpec(ma,mb)||a.portrait!==b.portrait||!!a.connectedRows!==!!b.connectedRows
  ||!sameAzimuth(a.azimuth,b.azimuth)||Math.abs(a.tilt-b.tilt)>1e-5
  ||Math.abs((a.frontHeight??.3)-(b.frontHeight??.3))>1e-5
  ||Math.abs((a.elevation??0)-(b.elevation??0))>1e-5)return;
 if(!!a.surface!==!!b.surface)return;
 if(a.surface&&b.surface&&(Math.abs(a.surface.sx-b.surface.sx)>1e-6||Math.abs(a.surface.sz-b.surface.sz)>1e-6))return;

 const ga=geometry(a),fa=frame(a),loc=toLocal(b,fa);
 const stepX=(ga.w+ma.gap)*(a.surface?1/Math.hypot(1,a.surface.sx):1);
 const surfaceMatches=()=>!a.surface||!b.surface
  ||Math.abs((a.surface.height+a.surface.sx*loc.x+a.surface.sz*loc.z)-b.surface.height)<mergeTol;
 const sharedGroup=group(a)===group(b)?group(a):a.manualGroupId??b.manualGroupId;

 // Horizontal merge: b immediately to the right of a.
 if(a.rows===b.rows&&a.columns+b.columns<=100&&a.rows*(a.columns+b.columns)<=MAX_ARRAY_PANELS){
  const expectedX=(a.columns+b.columns)/2*stepX;
  if(Math.abs(loc.x-expectedX)<mergeTol&&Math.abs(loc.z)<mergeTol&&surfaceMatches()
   &&(a.surface||Math.abs((a.tableHeightOffset??0)-(b.tableHeightOffset??0))<mergeTol)){
   const cx=b.columns/2*stepX;
   return {...a,...toWorld({x:cx,z:0},fa),columns:a.columns+b.columns,
    ...(sharedGroup?{manualGroupId:sharedGroup}:{}),
    ...(a.surface?{surface:{...a.surface,height:a.surface.height+a.surface.sx*cx}}:{})};
  }
 }

 // Vertical merge: b immediately in front of / below a on the same sloped or connected plane.
 if(a.columns===b.columns&&(a.surface||a.connectedRows)
  &&a.rows+b.rows<=MAX_FLAT_TABLE_ROWS&&(a.rows+b.rows)*a.columns<=MAX_ARRAY_PANELS){
  const stepZ=a.surface?(ga.l+ma.gap)/Math.hypot(1,a.surface.sz):(ga.l+ma.gap)*Math.cos(ga.tilt);
  const expectedZ=(a.rows+b.rows)/2*stepZ;
  if(Math.abs(loc.x)<mergeTol&&Math.abs(loc.z-expectedZ)<mergeTol&&surfaceMatches()){
   if(!a.surface){
    const expectedOffset=(b.tableHeightOffset??0)+b.rows*(ga.l+ma.gap)*Math.sin(ga.tilt);
    if(Math.abs((a.tableHeightOffset??0)-expectedOffset)>=mergeTol)return;
   }
   const cz=b.rows/2*stepZ;
   const offset=(b.tableHeightOffset??0)>epsilon?b.tableHeightOffset:undefined;
   return {...a,...toWorld({x:0,z:cz},fa),rows:a.rows+b.rows,
    ...(sharedGroup?{manualGroupId:sharedGroup}:{}),
    ...(a.surface?{surface:{...a.surface,height:a.surface.height+a.surface.sz*cz}}:{tableHeightOffset:offset})};
  }
 }
 return;
}

/** Merge compatible adjacent manual blocks without moving any panel's 3D position. */
export function mergeManualArrays(arrays:PVArray[]):PVArray[]{
 const list=[...arrays];
 let changed=true;
 while(changed){
  changed=false;
  outer:for(let i=0;i<list.length;i++){
   if(!manualRoofArray(list[i]))continue;
   for(let j=0;j<list.length;j++){
    if(i===j||!manualRoofArray(list[j]))continue;
    const merged=tryMergePair(list[i],list[j]);
    if(!merged)continue;
    const first=Math.min(i,j),second=Math.max(i,j);
    list[first]=merged;
    list.splice(second,1);
    changed=true;
    break outer;
   }
  }
 }
 return list;
}

export function addManualPanel(arrays:PVArray[],panel:PVArray):PVArray[]{
 const id=newId();
 const added={...panel,id};
 if(added.hostObstacleId)added.manualGroupId??=id;
 return mergeManualArrays([...arrays,added]);
}

export function manualCandidateBlocked(arrays:PVArray[],candidate:PVArray){
 const target=footprint(candidate);
 return arrays.some(a=>overlaps(footprint(a),target));
}

export function manualBox(a:Point,b:Point){
 return {x:Math.min(a.x,b.x),z:Math.min(a.z,b.z),width:Math.abs(a.x-b.x),depth:Math.abs(a.z-b.z)};
}

export function pointInManualBox(p:Point,box:ReturnType<typeof manualBox>){
 return p.x>=box.x&&p.x<=box.x+box.width&&p.z>=box.z&&p.z<=box.z+box.depth;
}

export function polygonHitsManualBox(points:Point[],box:ReturnType<typeof manualBox>){
 if(box.width<=epsilon&&box.depth<=epsilon)return false;
 if(points.some(p=>pointInManualBox(p,box)))return true;
 const rect:Point[]=[
  {x:box.x,z:box.z},{x:box.x+box.width,z:box.z},
  {x:box.x+box.width,z:box.z+box.depth},{x:box.x,z:box.z+box.depth},
 ];
 return polygonsOverlap(points,rect);
}

function shapeAt(r:RoofDesign,seed:PVArray,center:Point):PVArray{
 const a={...seed,...center,rows:1,columns:1,id:'manual-preview'};
 if(!r.pitch||a.hostObstacleId)return a;
 const {sx,sz}=roofGradient(r.pitch,center.x,center.z,r.roof);
 const {yaw}=geometry(a);
 return {...a,tilt:0,surface:{sx:sx*Math.cos(yaw)-sz*Math.sin(yaw),
  sz:sx*Math.sin(yaw)+sz*Math.cos(yaw),height:roofHeight(r.roof,r.pitch,center.x,center.z)}};
}

export function manualCandidate(r:RoofDesign,arrays:PVArray[],at:Point,roofYaw:number):PVArray{
 const tops=r.obstacles.filter(h=>h.kind!=='keepout'&&h.topLayout?.enabled).map(h=>({host:h,outline:corners(h)}));
 const hostAt=(p:Point)=>tops.find(t=>insidePolygon(p,t.outline))?.host;
 const host=hostAt(at);
 const pitch=host?undefined:r.pitch;
 const parent={...r.layoutOptions,roofYaw};
 // Match the flat local frame used by auto-layout for an annex on either roof type.
 const o=host?{...parent,frontHeight:annexFrontHeight(host.topLayout),tilt:host.topLayout!.tilt,roofYaw:roofYaw+host.yaw,
  ...(parent.roofEdge!==undefined?{roofEdge:undefined,azimuth:layoutAzimuth(parent,r.roof)}:{})}:parent;
 const defaultGap=pitch?undefined:tableSpacing({...o,module:r.moduleSpec},host??r.roof).actual;
 const base:PVArray={...at,id:'manual-preview',name:tx('手动阵列'),module:r.moduleSpec,rows:1,columns:1,
  portrait:pitch?.kind==='hip'?o.portrait:true,tilt:o.tilt,connectedRows:true,frontHeight:o.frontHeight??DEFAULT_FRONT_HEIGHT,
  ...(defaultGap!==undefined?{rowGap:defaultGap}:{}),
  ...(host?{hostObstacleId:host.id,elevation:buildingTop(r.roof,r.pitch,host)}:{}),
  azimuth:pitch?.kind==='hip'?hipFace(r.roof,pitch,at).azimuth:pitch?(o.portrait?180:270):localLayoutAzimuth(o,host??r.roof)-(host?.yaw??0)*180/Math.PI};
 const initial=shapeAt(r,base,at);
 let panel=initial,nearest=Infinity;
 const eligible=arrays.filter(a=>!a.mounting&&a.hostObstacleId===host?.id);
 const atFacet=pitch?slopeFacet(r.roof,pitch,at):undefined;
 const maxTableRows=Math.max(1,o.tableRows??1);
 for(const a of eligible){
  if(pitch&&slopeFacet(r.roof,pitch,a)!==atFacet)continue;
  const g=geometry(a),sample=g.panels[0],m=a.module??r.moduleSpec;
  const unit=shapeAt(r,a,a),size=geometry(unit),local=toLocal(at,frame(a));
  const stepX=(g.width+m.gap*(a.surface?1/Math.hypot(1,a.surface.sx):1))/a.columns;
  const multiRow=!pitch&&!!a.connectedRows&&(a.rows>1||(a.tableHeightOffset??0)>epsilon||maxTableRows>1);
  const flatRowGap=a.rowGap??tableSpacing({...o,module:m},host??r.roof).actual;
  const connectedStepZ=a.rows>1?g.panels[a.columns].z-sample.z
   :size.depth+(a.surface?m.gap/Math.hypot(1,a.surface.sz):m.gap*Math.cos(g.tilt));
  const stepZ=a.surface||multiRow?connectedStepZ:size.depth+flatRowGap;
  const edgeDist=Math.hypot(Math.max(0,Math.abs(local.x)-g.width/2),Math.max(0,Math.abs(local.z)-g.depth/2));
  const snapLimit=2.5*Math.max(stepX,stepZ);
  if(edgeDist>snapLimit)continue;

  const col=Math.round((local.x-sample.x)/stepX);
  let row=Math.round((local.z-sample.z)/stepZ);
  let x=sample.x+col*stepX,z=sample.z+row*stepZ;
  const rise=!pitch&&a.connectedRows?(g.l+m.gap)*Math.sin(g.tilt):0;
  let retainedHeight=multiRow?(a.tableHeightOffset??0)+(a.rows-1-row)*rise:0;
  const existingOffsetRows=rise>epsilon?Math.floor((a.tableHeightOffset??0)/rise+1e-6):0;
  const targetOffsetRows=existingOffsetRows+(a.rows-1-row);
  const bandCap=Math.max(a.rows+existingOffsetRows,maxTableRows);
  let inConnectedBand=multiRow&&retainedHeight>=-epsilon&&targetOffsetRows>=0&&targetOffsetRows<bandCap;

  // Outside a full flat table's connected rows, snap to the adjacent solar-spaced row at ground height.
  if(multiRow&&!inConnectedBand&&(row<0||row>=a.rows)){
   const gap=flatRowGap;
   if(row<0)z=-(g.depth+size.depth)/2-gap;
   else z=(g.depth+size.depth)/2+gap;
   retainedHeight=0;
   inConnectedBand=false;
   row=0;
  }

  const worldCenter=toWorld({x,z},frame(a));
  if(hostAt(worldCenter)!==host)continue;
  if(pitch&&slopeFacet(r.roof,pitch,worldCenter)!==atFacet)continue;

  const candidate=shapeAt(r,a,worldCenter);
  const distance=Math.hypot(x-local.x,z-local.z);
  // Nearer arrays win when their grids offer equally close cells.
  const rank=distance+edgeDist;
  if(rank>=nearest)continue;
  const joinsGroup=rank<=2*Math.max(stepX,stepZ)&&(a.surface?true:multiRow?inConnectedBand:row===0);
  panel={...candidate,...(host?{frontHeight:o.frontHeight}:{}),name:tx('手动阵列'),manualGroupId:joinsGroup?group(a):undefined,
   tableHeightOffset:inConnectedBand&&joinsGroup&&retainedHeight>epsilon?retainedHeight:undefined};
  nearest=rank;
 }

 return panel;
}
