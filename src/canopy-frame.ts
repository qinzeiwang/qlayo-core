import {BufferGeometry,Float32BufferAttribute,Matrix4,Quaternion,ShapeUtils,Vector2,Vector3} from 'three';
import {canopyBeamInset,canopyFrameSpec,type CanopyLane,type CanopyPlan} from './canopy-plan';
import {defaultModule,geometry,PITCHED_PANEL_OFFSET,type Point,type PVArray} from './domain';
import {clipConvexHalfPlane,clipLineToPolygon} from './gable-geometry';
import {cross,insidePolygon,polygonContains,polygonsOverlap,signedArea} from './polygon';
import {convexHull,insideConvex} from './shadow-zones';
import {CANOPY_GROUND} from './solar-canopy';

const up=new Vector3(0,1,0),lengthAxis=new Vector3(0,0,1);
const level=new Quaternion();
const EPS=1e-7;
const deckThickness=.025;
const deckOffset=.025;
type FrameProfile=Omit<CanopyPlan,'boundary'>;

function stations(min:number,max:number,inset:number,bay:number){
 const span=Math.max(0,max-min-2*inset);
 if(span<=.65)return [(min+max)/2];
 const bays=Math.ceil(span/bay);
 return Array.from({length:bays+1},(_,i)=>min+inset+span*i/bays);
}
const extent=(ring:Point[],axis:'x'|'z')=>[Math.min(...ring.map(p=>p[axis])),Math.max(...ring.map(p=>p[axis]))] as const;
const groundAt=(plan:FrameProfile)=>plan.baseHeight??CANOPY_GROUND;
const heightAt=(plan:FrameProfile,z:number)=>{
 const dz=z-plan.highZ;
 const drop=plan.double&&dz<0?-dz*plan.slope:dz*(plan.southSlope??plan.slope);
 return groundAt(plan)+plan.high-drop;
};
const postTop=(plan:FrameProfile,z:number,spec:ReturnType<typeof canopyFrameSpec>)=>heightAt(plan,z)-canopyBeamInset(spec)-spec.beamDepth;
const toFrame=(a:PVArray,yaw:number,p:Point)=>{
 const x=p.x-a.x,z=p.z-a.z,c=Math.cos(yaw),s=Math.sin(yaw);
 return {x:x*c-z*s,z:x*s+z*c};
};

function panelField(array:PVArray,anchor:PVArray,yaw:number){
 const g=geometry(array),surface=array.surface!,center=toFrame(anchor,yaw,array);
 const c=Math.cos(g.yaw-yaw),s=Math.sin(g.yaw-yaw);
 const at=(x:number,z:number)=>({x:center.x+x*c+z*s,z:center.z-x*s+z*c});
 const y=(x:number,z:number)=>surface.height+PITCHED_PANEL_OFFSET+surface.sx*x+surface.sz*z;
 const corners=[-1,1].flatMap(i=>[-1,1].map(j=>{
  const x=i*g.width/2,z=j*g.depth/2;
  return {...at(x,z),height:y(x,z)-CANOPY_GROUND};
 }));
 return {array,g,at,y,corners};
}

function inferOldPlan(arrays:PVArray[],anchor:PVArray,yaw:number,panels:(Point&{height:number})[]):FrameProfile{
 const [north]=extent(panels,'z');
 const slope=Math.abs(anchor.surface!.sz);
 const northWing=arrays.find(a=>a.surface!.sz>EPS),southWing=arrays.find(a=>a.surface!.sz<-EPS);
 const double=!!(northWing&&southWing);
 const intercept=(a:PVArray)=>a.surface!.height-a.surface!.sz*toFrame(anchor,yaw,a).z+PITCHED_PANEL_OFFSET-CANOPY_GROUND;
 const highZ=double?(intercept(southWing!)-intercept(northWing!))/(northWing!.surface!.sz-southWing!.surface!.sz):north;
 const high=double?intercept(northWing!)+northWing!.surface!.sz*highZ:Math.max(...panels.map(p=>p.height));
 return {high,highZ,slope,double,lanes:[]};
}

function canopies(arrays:PVArray[]){
 const groups=new Map<string,PVArray[]>();
 for(const a of arrays){
  if(a.mounting!=='canopy'||!a.surface)continue;
  const separator=a.id.lastIndexOf('/');
  const key=`${separator<0?'':a.id.slice(0,separator)}/${a.canopyZoneId??''}`;
  const group=groups.get(key);
  if(group)group.push(a);else groups.set(key,[a]);
 }
 return [...groups.values()].map(group=>{
  const anchor=group.find(a=>a.canopyPlan)??group[0],yaw=(180-anchor.azimuth)*Math.PI/180;
  const fields=group.map(array=>panelField(array,anchor,yaw));
  const panels=fields.flatMap(field=>field.corners);
  // Span internal walkway gaps with one frame, bounded by the outermost installed modules.
  const footprint=convexHull(panels);
  const plan=anchor.canopyPlan??inferOldPlan(group,anchor,yaw,panels);
  return {anchor,yaw,plan,footprint,fields,coverage:installedCoverage(fields,plan)};
 });
}

type Axis=CanopyLane['axis'];
type Range=[number,number];
type Coverage={x:Range;z:Range};
const otherAxis=(axis:Axis)=>axis==='x'?'z':'x';
function mergeRanges(ranges:Range[]){
 const merged:Range[]=[];
 for(const [start,end] of ranges.sort((a,b)=>a[0]-b[0])){
  const last=merged.at(-1);
  if(last&&start<=last[1]+EPS)last[1]=Math.max(last[1],end);
  else merged.push([start,end]);
 }
 return merged;
}
function intersectRanges(a:Range[],b:Range[]){
 const result:Range[]=[];
 let i=0,j=0;
 while(i<a.length&&j<b.length){
  const start=Math.max(a[i][0],b[j][0]),end=Math.min(a[i][1],b[j][1]);
  if(end-start>EPS)result.push([start,end]);
  if(a[i][1]<b[j][1])i++;else j++;
 }
 return result;
}
function section(coverage:Coverage[],axis:Axis,at:number){
 return mergeRanges(coverage.filter(rect=>at>=rect[axis][0]-EPS&&at<=rect[axis][1]+EPS).map(rect=>rect[otherAxis(axis)]));
}
function sectionCuts(coverage:Coverage[],axis:Axis,low:number,high:number){
 return [...new Set([low,high,...coverage.flatMap(rect=>rect[axis]).filter(end=>end>low+EPS&&end<high-EPS)])].sort((a,b)=>a-b);
}
function coveredRanges(coverage:Coverage[],axis:Axis,low:number,high:number){
 if(high-low<=EPS)return section(coverage,axis,(low+high)/2);
 const cuts=sectionCuts(coverage,axis,low,high);
 let ranges=section(coverage,axis,(cuts[0]+cuts[1])/2);
 for(let i=2;i<cuts.length&&ranges.length;i++){
  ranges=intersectRanges(ranges,section(coverage,axis,(cuts[i-1]+cuts[i])/2));
 }
 return ranges;
}
const coversBox=(coverage:Coverage[],x:number,z:number,halfX:number,halfZ:number)=>
 coveredRanges(coverage,'x',x-halfX,x+halfX).some(([low,high])=>low<=z-halfZ+EPS&&high>=z+halfZ-EPS);

function installedCoverage(fields:ReturnType<typeof panelField>[],plan:FrameProfile){
 const coverage=fields.map(({corners})=>({x:[...extent(corners,'x')],z:[...extent(corners,'z')]} as Coverage));
 const lanes=[...plan.lanes];
 if(plan.double&&!lanes.some(lane=>lane.axis==='z'&&lane.start<plan.highZ&&lane.end>plan.highZ)){
  const before=coverage.filter(rect=>rect.z[1]<=plan.highZ+EPS).map(rect=>rect.z[1]);
  const after=coverage.filter(rect=>rect.z[0]>=plan.highZ-EPS).map(rect=>rect.z[0]);
  const start=Math.max(...before),end=Math.min(...after);
  const gap=(fields[0].array.module??defaultModule).gap;
  if(end-start>EPS&&end-start<=gap+EPS)lanes.push({axis:'z',start,end});
 }
 // Join across a planned passage only where installed modules reach both edges.
 // Process the crossways first so the ridge passage also spans their intersections.
 for(const {axis,start,end} of lanes.sort((a,b)=>a.axis.localeCompare(b.axis))){
  const spans=intersectRanges(section(coverage,axis,start),section(coverage,axis,end));
  for(const span of spans)coverage.push(axis==='x'?{x:[start,end],z:span}:{x:span,z:[start,end]});
 }
 return coverage;
}

function coverageTiles(coverage:Coverage[],lane:CanopyLane){
 const {axis,start,end}=lane;
 const cuts=sectionCuts(coverage,axis,start,end);
 return cuts.slice(1).flatMap((high,i)=>{
  const low=cuts[i];
  return section(coverage,axis,(low+high)/2).map(([a,b])=>axis==='x'
   ?[{x:low,z:a},{x:high,z:a},{x:high,z:b},{x:low,z:b}]
   :[{x:a,z:low},{x:b,z:low},{x:b,z:high},{x:a,z:high}]);
 });
}

/** Keep the whole projected member inside the hull, including its section at oblique edges. */
function insetFootprint(footprint:Point[],halfX:number,halfZ:number){
 let inset=footprint;
 for(let i=0;i<footprint.length;i++){
  const a=footprint[i],b=footprint[(i+1)%footprint.length];
  const margin=Math.abs(b.z-a.z)*halfX+Math.abs(b.x-a.x)*halfZ;
  inset=clipConvexHalfPlane(inset,p=>cross(a,b,p)-margin);
 }
 return inset;
}

export type Bearing={outline:Point[];height:(p:Point)=>number;blocked?:boolean};
export function resolveCanopyFeet(arrays:PVArray[],bearings:Bearing[]){
 for(const {anchor,points} of structures(arrays,bearings)){
  if(anchor.canopyPlan)anchor.canopyPlan.footings=points;
 }
}

function structures(arrays:PVArray[],bearings?:Bearing[]){
 return canopies(arrays).map(canopy=>{
  const {plan,footprint,coverage}=canopy;
  const spec=canopyFrameSpec(plan.high);
  const xs=stations(...extent(footprint,'x'),spec.pad/2+.06,spec.bay);
  const zs=stations(...extent(footprint,'z'),spec.pad/2+.06,spec.bay);
  const padCenters=insetFootprint(footprint,spec.pad/2,spec.pad/2);
  const {anchor,yaw}=canopy;
  const faces=bearings?.map(b=>({...b,outline:b.outline.map(p=>toFrame(anchor,yaw,p))}));
  const half=spec.pad/2;
  const levelAt=(x:number,z:number)=>{
   if(!insideConvex({x,z},padCenters)||!coversBox(coverage,x,z,half,half))return;
   const pad=[{x:x-half,z:z-half},{x:x+half,z:z-half},{x:x+half,z:z+half},{x:x-half,z:z+half}];
   if(plan.supportOutline&&!polygonContains(plan.supportOutline,pad))return;
   if(!faces){
    if(plan.bearingOutline&&!polygonContains(plan.bearingOutline,pad)||plan.supportExclusions?.some(o=>polygonsOverlap(o,pad)))return;
    return 0;
   }
   const p={x:anchor.x+x*Math.cos(yaw)+z*Math.sin(yaw),z:anchor.z-x*Math.sin(yaw)+z*Math.cos(yaw)};
   let level=-Infinity,blocked=-Infinity;
   for(const face of faces){
    if(!face.blocked&&polygonContains(face.outline,pad))level=Math.max(level,face.height(p));
    else if(polygonsOverlap(face.outline,pad))blocked=Math.max(blocked,face.height(p));
   }
   if(level>=blocked&&Number.isFinite(level)&&level+(spec.type==='rack'?0:spec.padHeight)<postTop(plan,z,spec))return level;
  };
  // A narrow adjacent roof can lie entirely between two grid lines. Add a beam station there.
  if(faces)for(const face of faces){
   if(face.blocked)continue;
   const candidates=(axis:'x'|'z',grid:number[])=>{
    const [a,b]=extent(face.outline,axis),[lo,hi]=extent(footprint,axis);
    const min=Math.max(lo,a)+half,max=Math.min(hi,b)-half;
    if(max<min)return [];
    return [...grid.filter(v=>v>=min&&v<=max),(min+max)/2];
   };
   const cx=candidates('x',xs),cz=candidates('z',zs);
   cx.some(x=>cz.some(z=>{
    if(!insidePolygon({x,z},face.outline)||levelAt(x,z)===undefined)return false;
    if(!xs.includes(x))xs.push(x);
    if(!zs.includes(z))zs.push(z);
    return true;
   }));
  }
  const points=plan.footings??xs.flatMap(x=>zs.flatMap(z=>{
   const level=levelAt(x,z);
   return level===undefined?[]:[{x,z,level}];
  }));
  for(const p of points){
   if(!xs.includes(p.x))xs.push(p.x);
   if(!zs.includes(p.z))zs.push(p.z);
  }
  return {...canopy,spec,xs,zs,points};
 });
}

export function canopyPostAnchors(arrays:PVArray[]){
 return structures(arrays).flatMap(({anchor,yaw,plan,spec,points})=>points.map(({x,z})=>({
  x:anchor.x+x*Math.cos(yaw)+z*Math.sin(yaw),z:anchor.z-x*Math.sin(yaw)+z*Math.cos(yaw),
  top:postTop(plan,z,spec)-CANOPY_GROUND,
 })));
}

function clipBand(ring:Point[],axis:CanopyLane['axis'],start:number,end:number){
 return clipConvexHalfPlane(clipConvexHalfPlane(ring,p=>p[axis]-start),p=>end-p[axis]);
}

function deckStrips(plan:FrameProfile,footprint:Point[]){
 const across=plan.lanes.filter(lane=>lane.axis==='z').sort((a,b)=>a.start-b.start);
 const [north,south]=extent(footprint,'z');
 const available:[number,number][]=[];
 let cursor=north;
 for(const lane of across){
  if(cursor+EPS<lane.start)available.push([cursor,lane.start]);
  cursor=Math.max(cursor,lane.end);
 }
 if(cursor+EPS<south)available.push([cursor,south]);
 const strips=across.map(lane=>({
  ring:clipBand(footprint,'z',lane.start,lane.end),
  flat:plan.double&&lane.start<plan.highZ&&lane.end>plan.highZ?Math.min(heightAt(plan,lane.start),heightAt(plan,lane.end)):undefined,
  lane,
 }));
 for(const lane of plan.lanes.filter(lane=>lane.axis==='x')){
  const strip=clipBand(footprint,'x',lane.start,lane.end);
  for(const [start,end] of available){
   const cuts=plan.double&&start+EPS<plan.highZ&&plan.highZ<end-EPS?[start,plan.highZ,end]:[start,end];
   for(let i=1;i<cuts.length;i++)strips.push({ring:clipBand(strip,'z',cuts[i-1],cuts[i]),flat:undefined,lane});
  }
 }
 return strips;
}

function deckPieces(outline:Point[]|undefined){
 if(!outline)return undefined;
 return ShapeUtils.triangulateShape(outline.map(p=>new Vector2(p.x,p.z)),[]).map(t=>{
  const ring=t.map(i=>outline[i]);
  return signedArea(ring)>0?ring:ring.reverse();
 });
}

function clippedDeck(ring:Point[],pieces:Point[][]|undefined){
 if(ring.length<3||Math.abs(signedArea(ring))<EPS)return [];
 if(!pieces)return [ring];
 return pieces.map(piece=>piece.reduce((result,a,i)=>clipConvexHalfPlane(result,p=>cross(a,piece[(i+1)%piece.length],p)),ring))
  .filter(tile=>tile.length>=3&&Math.abs(signedArea(tile))>=EPS);
}
function deckSurfaces(strip:ReturnType<typeof deckStrips>[number],coverage:Coverage[],outline:Point[][]|undefined){
 return clippedDeck(strip.ring,coverageTiles(coverage,strip.lane)).flatMap(tile=>clippedDeck(tile,outline));
}

function beamSegments(ring:Point[],outline:Point[]|undefined,axis:Axis,line:number,side:number,end:number,coverage:Coverage[]){
 const span=otherAxis(axis);
 const allowed=coveredRanges(coverage,axis,line-side,line+side).map(([a,b]):Range=>[a+end,b-end]).filter(([a,b])=>b-a>EPS);
 let ranges=intersectRanges(mergeRanges(clipLineToPolygon(ring,axis,line).map(([a,b]):Range=>[a[span],b[span]])),allowed);
 if(outline){
  // Polygon cross-sections are linear between successive vertex coordinates.
  // Test both ends of each such interval so a notch between the beam's edges
  // cannot pass through the member merely because the centreline is clear.
  const low=line-side,high=line+side;
  const levels=[low,...outline.map(p=>p[axis]).filter(v=>v>low&&v<high),high].sort((a,b)=>a-b);
  for(const [i,a] of levels.slice(0,-1).entries()){
   const b=levels[i+1];
   if(b-a<EPS)continue;
   const inset=Math.min((b-a)/4,EPS/10);
   for(const coord of [a+inset,b-inset]){
    const cuts=clipLineToPolygon(outline,axis,coord);
    ranges=intersectRanges(ranges,cuts.map(([a,b]):Range=>[a[span]+end,b[span]-end]).filter(([a,b])=>b-a>EPS));
    if(!ranges.length)return [];
   }
  }
 }
 return ranges.map(([a,b]):[Point,Point]=>axis==='x'?[{x:line,z:a},{x:line,z:b}]:[{x:a,z:line},{x:b,z:line}]);
}

export function canopyWalkwayPlanGeometry(arrays:PVArray[]){
 if(!arrays.some(a=>a.canopyPlan?.lanes.length))return;
 const positions:number[]=[];
 for(const {anchor,yaw,plan,footprint,coverage} of canopies(arrays)){
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const put=(p:Point)=>positions.push(anchor.x+p.x*c+p.z*s,.07,anchor.z-p.x*s+p.z*c);
  const pieces=deckPieces(plan.supportOutline);
  for(const strip of deckStrips(plan,footprint))for(const ring of deckSurfaces(strip,coverage,pieces)){
   const top=signedArea(ring)>0?[...ring].reverse():ring;
   for(let i=1;i+1<top.length;i++){put(top[0]);put(top[i]);put(top[i+1]);}
  }
 }
 if(!positions.length)return;
 return new BufferGeometry().setAttribute('position',new Float32BufferAttribute(positions,3));
}

/** Rebuild a single continuous frame from the current installed canopy arrays. */
export function canopyFrame(arrays:PVArray[]){
 const posts:Matrix4[]=[],beams:Matrix4[]=[],rackPosts:Matrix4[]=[],rackBeams:Matrix4[]=[],braces:Matrix4[]=[],pads:Matrix4[]=[];
 const modulePurlins:Matrix4[]=[],walkwayRails:Matrix4[]=[];
 const pos:number[]=[],uv:number[]=[];
 for(const {anchor,yaw,plan,footprint,fields,coverage,spec,xs,zs,points} of structures(arrays)){
  const root=new Matrix4().compose(new Vector3(anchor.x,0,anchor.z),new Quaternion().setFromAxisAngle(up,yaw),new Vector3(1,1,1));
  const place=(x:number,y:number,z:number,w:number,h:number,l:number,rotation=level)=>
   root.clone().multiply(new Matrix4().compose(new Vector3(x,y,z),rotation,new Vector3(w,h,l)));
  const beamHeight=(z:number)=>heightAt(plan,z)-canopyBeamInset(spec)-spec.beamDepth/2;
  const putBeam=(a:Point,b:Point,matrices:Matrix4[],width:number,depth:number,ay=beamHeight(a.z),by=beamHeight(b.z))=>{
   const length=new Vector3(b.x-a.x,by-ay,b.z-a.z);
   if(length.lengthSq()<EPS)return;
   const rotation=new Quaternion().setFromUnitVectors(lengthAxis,length.clone().normalize());
   matrices.push(place((a.x+b.x)/2,(ay+by)/2,(a.z+b.z)/2,width,depth,length.length(),rotation));
  };
  const postsOut=spec.type==='rack'?rackPosts:posts,beamsOut=spec.type==='rack'?rackBeams:beams;
  const slopeEnd=spec.beamDepth/2*Math.sin(Math.atan(Math.max(plan.slope,plan.southSlope??0)));
  const slopeFootprint=insetFootprint(footprint,spec.beamWidth/2,slopeEnd);
  const levelFootprint=insetFootprint(footprint,0,spec.beamWidth/2);
  const braceFootprint=spec.type==='raised'?insetFootprint(footprint,.035,.035):[];
  for(const x of xs)for(const segment of beamSegments(slopeFootprint,plan.supportOutline,'x',x,spec.beamWidth/2,slopeEnd,coverage)){
   const [a,b]=segment;
   if(plan.double&&Math.min(a.z,b.z)<plan.highZ&&Math.max(a.z,b.z)>plan.highZ){
    const ridge={x,z:plan.highZ};
    putBeam(a,ridge,beamsOut,spec.beamWidth,spec.beamDepth);
    putBeam(ridge,b,beamsOut,spec.beamWidth,spec.beamDepth);
   }else putBeam(a,b,beamsOut,spec.beamWidth,spec.beamDepth);
  }
  for(const z of zs)for(const [a,b] of beamSegments(levelFootprint,plan.supportOutline,'z',z,spec.beamWidth/2,0,coverage)){
   const y=beamHeight(z)+(spec.type==='rack'?.02:.05);
   putBeam(a,b,beamsOut,spec.beamWidth,spec.beamDepth,y,y);
  }
  for(const p of points){
   const top=postTop(plan,p.z,spec);
   const ground=groundAt(plan)+p.level;
   const padHeight=spec.type==='rack'?Math.min(spec.padHeight,(top-ground)/2):spec.padHeight;
   const base=ground+padHeight;
   if(top<=base)continue;
   postsOut.push(place(p.x,(base+top)/2,p.z,spec.post,top-base,spec.post));
   pads.push(place(p.x,ground+padHeight/2,p.z,spec.pad,padHeight,spec.pad));
   if(spec.type==='raised'&&top-ground>2.65){
    const bx=p.x+(p.x<0?.75:-.75),b={x:bx,z:p.z};
    const braceFits=!plan.supportOutline||polygonContains(plan.supportOutline,[{x:Math.min(p.x,bx)-.035,z:p.z-.035},{x:Math.max(p.x,bx)+.035,z:p.z-.035},{x:Math.max(p.x,bx)+.035,z:p.z+.035},{x:Math.min(p.x,bx)-.035,z:p.z+.035}]);
    if(braceFits&&insideConvex(b,braceFootprint)&&coversBox(coverage,(p.x+bx)/2,p.z,.375+.035,.035))putBeam(p,b,braces,.07,.07,top-.50,top+.08);
   }
  }
  // Rails are tied to actual panel rows, including gaps caused by walkways or obstacles.
  for(const {array,g,at,y} of fields){
   const railOffset=g.l*Math.cos(g.tilt)*.30;
   for(let row=0;row<array.rows;row++)for(const offset of [-railOffset,railOffset]){
    const z=g.panels[row*array.columns].z+offset,half=g.width/2;
    putBeam(at(-half,z),at(half,z),modulePurlins,.041,.06,y(-half,z)-.07,y(half,z)-.07);
   }
  }
  const pieces=deckPieces(plan.supportOutline);
  for(const strip of deckStrips(plan,footprint)){
   const {flat,lane,ring}=strip;
   if(ring.length<3||Math.abs(signedArea(ring))<EPS)continue;
   const deckTop=(z:number)=>(flat??heightAt(plan,z))-deckOffset;
   const railDepth=.06,railOffset=deckThickness+railDepth/2;
   const railFootprint=insetFootprint(ring,.03,.03);
   for(const coord of [lane.start+.045,lane.end-.045])for(const [a,b] of beamSegments(railFootprint,plan.supportOutline,lane.axis,coord,.03,.03,coverage)){
    putBeam(a,b,walkwayRails,.04,railDepth,deckTop(a.z)-railOffset,deckTop(b.z)-railOffset);
   }
   const push=(p:Point,down=0)=>{
    const y=deckTop(p.z)-down;
    const v=new Vector3(p.x,y,p.z).applyMatrix4(root);
    pos.push(v.x,v.y,v.z);uv.push(p.x*3,p.z*3);
   };
   for(const ring of deckSurfaces(strip,coverage,pieces)){
    const top=signedArea(ring)>0?[...ring].reverse():ring;
    for(let i=1;i+1<top.length;i++){
     push(top[0]);push(top[i]);push(top[i+1]);
     push(top[0],deckThickness);push(top[i+1],deckThickness);push(top[i],deckThickness);
    }
    for(let i=0;i<top.length;i++){
     const a=top[i],b=top[(i+1)%top.length];
     push(a);push(a,deckThickness);push(b);
     push(b);push(a,deckThickness);push(b,deckThickness);
    }
   }
  }
 }
 const deck=pos.length?new BufferGeometry():undefined;
 if(deck){
  deck.setAttribute('position',new Float32BufferAttribute(pos,3));
  deck.setAttribute('uv',new Float32BufferAttribute(uv,2));
  deck.computeVertexNormals();
 }
 return {posts,beams,rackPosts,rackBeams,braces,pads,modulePurlins,walkwayRails,deck};
}
