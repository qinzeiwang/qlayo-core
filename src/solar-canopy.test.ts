import {expect,it} from 'vitest';
import {Vector3} from 'three';
import {autoLayout} from './auto-layout';
import {canopyFrame,canopyWalkwayPlanGeometry} from './canopy-frame';
import {canopyFrameSpec} from './canopy-plan';
import {carportBoundary,validCarport} from './carport';
import {corners,defaultModule,detect,footprint,geometry,rad} from './domain';
import {layoutSignatureFor,needsLayoutUpdate} from './layout-state';
import {createPanelOcclusion,type ShadowCaster} from './panel-occlusion';
import {insidePolygon} from './polygon';
import {projectStatistics} from './project-statistics';
import {initialRegionForm} from './region-form';
import {carportFromPrevious,geographicYaw,newRoof,worldArray} from './roof-project';
import {layoutShadowRays} from './shadow-check';
import {convexHull} from './shadow-zones';
import {CANOPY_GROUND,defaultSolarCanopy,solarCanopyLayout,solarCanopyProfile,type SolarCanopy} from './solar-canopy';
import {parseWorkspace} from './workspace-file';

const roof={width:36,depth:38};
const options={portrait:true,tilt:0,edge:.5,gap:0,maxColumns:100,module:defaultModule};
const canopy=(change:Partial<SolarCanopy['canopy']>={},double=false):SolarCanopy=>({
 ...defaultSolarCanopy,double,canopy:{...defaultSolarCanopy.canopy,...change},
});
const layout=(carport:SolarCanopy)=>autoLayout(roof,[],{...options,carport,removeIsolated:true});

it('lays out a continuous raised plane and supports its sloping panels on open ground frames',()=>{
 const carport=canopy({heightMode:'heights',highHeight:6});
 const {arrays,count}=layout(carport),profile=solarCanopyProfile(roof,carport);
 expect(profile.heightAt(profile.north)).toBeCloseTo(6);
 expect(profile.heightAt(profile.south)).toBeCloseTo(3);
 expect(profile.angle).toBeCloseTo(Math.atan(3/roof.depth)*180/Math.PI);
 expect(arrays).toHaveLength(1);
 expect(count).toBeGreaterThan(300);
 expect(arrays[0].mounting).toBe('canopy');
 const g=geometry(arrays[0]);
 for(const panel of g.panels)expect(panel.y-CANOPY_GROUND).toBeCloseTo(profile.heightAt(arrays[0].z+panel.z));
 const frame=canopyFrame(arrays);
 expect(frame.posts.length).toBeGreaterThan(10);
 expect(frame.beams.length).toBeGreaterThan(5);
 frame.posts.forEach(post=>{
  expect(post.elements[5]).toBeGreaterThan(0);
  expect(post.elements[13]-post.elements[5]/2).toBeCloseTo(CANOPY_GROUND+.16);
 });
 expect(detect(arrays,[],carportBoundary(roof,carport,true))).toEqual([]);
});

it('on a double slope reserves the first enabled lane exactly at the ridge and counts it once',()=>{
 const withoutLane=layout(canopy({},true)).arrays;
 const withOne=layout(canopy({walkways:1},true)).arrays;
 const withTwo=layout(canopy({walkways:2},true)).arrays;
 const withFour=layout(canopy({walkways:4},true)).arrays;
 const nearEnd=(a:typeof withOne[number])=>a.z-geometry(a).depth/2;
 const farEnd=(a:typeof withOne[number])=>a.z+geometry(a).depth/2;
 expect(withoutLane).toHaveLength(2);
 expect(nearEnd(withoutLane[1])-farEnd(withoutLane[0])).toBeCloseTo(defaultModule.gap*Math.cos(rad(8)));
 expect(withOne).toHaveLength(2);
 expect(farEnd(withOne[0])).toBeCloseTo(-.225);
 expect(nearEnd(withOne[1])).toBeCloseTo(.225);
 expect(withOne[0].surface!.sz).toBeGreaterThan(0);
 expect(withOne[1].surface!.sz).toBeLessThan(0);
 expect(withTwo).toHaveLength(3);
 expect(nearEnd(withTwo[2])-farEnd(withTwo[1])).toBeCloseTo(.45);
 expect(withFour).toHaveLength(5);
 withFour.slice(1).forEach((group,index)=>expect(nearEnd(group)-farEnd(withFour[index])).toBeCloseTo(.45));
});

it('reserves optionally several equally distributed clear lanes on the single plane',()=>{
 const custom=layout(canopy({walkways:3,walkwayWidth:.5}));
 expect(custom.arrays).toHaveLength(4);
 for(let i=1;i<custom.arrays.length;i++){
  const previous=footprint(custom.arrays[i-1]),current=footprint(custom.arrays[i]);
  expect(current.z-current.depth/2-previous.z-previous.depth/2).toBeCloseTo(.5);
 }
 expect(detect(custom.arrays,[],roof)).toEqual([]);
 expect(()=>autoLayout({width:15,depth:5},[],{...options,carport:canopy({walkways:4})})).toThrow('检修通道');
});

function expectFrameInsideArrays(arrays:ReturnType<typeof layout>['arrays'],frame=canopyFrame(arrays)){
 const hull=convexHull(arrays.flatMap(a=>corners(footprint(a))));
 const parts=[...frame.posts,...frame.rackPosts,...frame.beams,...frame.rackBeams,...frame.braces,...frame.pads];
 for(const matrix of parts)for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
  expect(insidePolygon(new Vector3(x,y,z).applyMatrix4(matrix),hull)).toBe(true);
 }
}

it('ends the ridge walk and supports at installed modules when one wing loses a corner',()=>{
 const site={width:32,depth:30};
 const {arrays}=solarCanopyLayout(site,[],{...options,carport:canopy({walkways:1,crossWalkways:1},true),
  neighborBlocked:a=>a.x<0&&a.z<0});
 expect(arrays.some(a=>a.x<0&&a.z>0)).toBe(true);
 expect(arrays.some(a=>a.x>0&&a.z<0)).toBe(true);
 const frame=canopyFrame(arrays),walk=canopyWalkwayPlanGeometry(arrays)!;
 expect(frame.pads.length).toBeGreaterThan(0);
 for(const part of [...frame.posts,...frame.pads,...frame.beams,...frame.braces,...frame.walkwayRails]){
  for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
   const point=new Vector3(x,y,z).applyMatrix4(part);
   expect(point.x<-.5&&point.z<-.5).toBe(false);
  }
 }
 for(const mesh of [frame.deck!,walk]){
  const coords=mesh.getAttribute('position');
  for(let i=0;i<coords.count;i++){
   expect(coords.getX(i)<-.5&&coords.getZ(i)<.23).toBe(false);
  }
  mesh.dispose();
 }
});

it('rebuilds the main frame and secondary rails within the array footprint after removing walkways',()=>{
 const site={width:36.55,depth:38};
 const clear=autoLayout(site,[],{...options,carport:canopy({},true)});
 const walked=autoLayout(site,[],{...options,carport:canopy({walkways:1,crossWalkways:2},true)});
 const clearFrame=canopyFrame(clear.arrays),walkedFrame=canopyFrame(walked.arrays);
 expect(clearFrame.deck).toBeUndefined();
 const plan=walked.arrays[0].canopyPlan!;
 expect(plan.lanes.filter(l=>l.axis==='z')).toHaveLength(1);
 expect(plan.lanes.filter(l=>l.axis==='x')).toHaveLength(2);
 for(const lane of plan.lanes)expect(lane.end-lane.start).toBeCloseTo(.45);
 const deck=walkedFrame.deck!.getAttribute('position');
 let area=0;
 for(let i=0;i<deck.count;i+=3){
  const ax=deck.getX(i),az=deck.getZ(i);
  const dx=deck.getX(i+1)-ax,dz=deck.getZ(i+1)-az;
  const ex=deck.getX(i+2)-ax,ez=deck.getZ(i+2)-az;
  area+=Math.max(0,(dz*ex-dx*ez)/2);
 }
 const hull=convexHull(walked.arrays.flatMap(a=>corners(footprint(a))));
 const span=(points:{x:number;z:number}[],axis:'x'|'z')=>Math.max(...points.map(p=>p[axis]))-Math.min(...points.map(p=>p[axis]));
 expect(area).toBeCloseTo(span(hull,'x')*.45+2*(span(hull,'z')-.45)*.45,3);
 const signature=(parts:typeof clearFrame.posts)=>parts.map(p=>p.elements.map(v=>v.toFixed(6)).join('/'));
 expect(clearFrame.posts.length).toBeGreaterThan(0);
 expect(clearFrame.beams.length).toBeGreaterThan(0);
 expect(signature(walkedFrame.posts)).not.toEqual(signature(clearFrame.posts));
 expect(signature(walkedFrame.beams)).not.toEqual(signature(clearFrame.beams));
 const beamEnds=(parts:typeof clearFrame.beams)=>parts.flatMap(m=>[-.5,.5].map(z=>new Vector3(0,0,z).applyMatrix4(m)));
 expect(span(beamEnds(clearFrame.beams),'x')).toBeLessThan(span(beamEnds(walkedFrame.beams),'x'));
 expect(span(beamEnds(clearFrame.beams),'z')).toBeLessThan(span(beamEnds(walkedFrame.beams),'z'));
 expectFrameInsideArrays(clear.arrays,clearFrame);
 expectFrameInsideArrays(walked.arrays,walkedFrame);
 expect(clearFrame.walkwayRails).toHaveLength(0);
 expect(walkedFrame.walkwayRails).toHaveLength(10);
 expect(clearFrame.modulePurlins).toHaveLength(2*clear.arrays.reduce((total,a)=>total+a.rows,0));
 expect(walkedFrame.modulePurlins).toHaveLength(2*walked.arrays.reduce((total,a)=>total+a.rows,0));
 expect(signature(walkedFrame.modulePurlins)).not.toEqual(signature(clearFrame.modulePurlins));
 expect(detect(walked.arrays,[],site)).toEqual([]);
 expect(walked.count).toBe(clear.count);
 walkedFrame.deck?.dispose();
 const longitudinalOnly=layout(canopy({crossWalkways:1},true)).arrays[0].canopyPlan!;
 expect(longitudinalOnly.lanes.filter(l=>l.axis==='z')).toHaveLength(1);
});

it('uses a compact rack at 2 metres and an open square-steel frame from 3 metres',()=>{
 expect(canopyFrameSpec(2).type).toBe('rack');
 expect(canopyFrameSpec(2.5).type).toBe('medium');
 expect(canopyFrameSpec(3).type).toBe('raised');
 const low=canopyFrame(layout({...canopy({angle:0}),clearance:1.8}).arrays);
 const high=canopyFrame(layout({...canopy({angle:0}),clearance:3.5}).arrays);
 expect(low.rackPosts.length).toBeGreaterThan(0);
 expect(low.posts).toHaveLength(0);
 expect(high.posts.length).toBeGreaterThan(0);
 expect(high.braces.length).toBeGreaterThan(0);
 expect(high.posts[0].elements[0]).toBeCloseTo(.18);
 expect(high.posts.length).toBeLessThan(low.rackPosts.length);
});

it('accepts a sub-metre canopy and retains positive posts at the minimum height',()=>{
 const shallow={...canopy({angle:0}),clearance:.2};
 expect(validCarport(shallow)).toBe(true);
 expect(validCarport({...shallow,clearance:.19})).toBe(false);
 const r={...newRoof('低架光伏棚'),roof,carport:shallow,arrays:layout(shallow).arrays};
 const frame=canopyFrame(r.arrays);
 expect(frame.rackPosts.length).toBeGreaterThan(0);
 expect(frame.pads).toHaveLength(frame.rackPosts.length);
 frame.rackPosts.forEach((post,i)=>{
  const pad=frame.pads[i];
  expect(post.elements[5]).toBeGreaterThan(0);
  expect(pad.elements[5]).toBeGreaterThan(0);
  expect(post.elements[13]-post.elements[5]/2).toBeCloseTo(CANOPY_GROUND+pad.elements[5]);
 });
 const file={version:3,name:'低架测试',globalEdge:.5,roofs:[r],activeId:r.id,solarHour:11,backgroundColor:'#ffffff',groundColor:'#dddddd'};
 expect(parseWorkspace(JSON.stringify(file)).roofs[0].arrays[0].canopyPlan?.high).toBeCloseTo(.2);
});

it('respects geographic north and south or the selected edge on a rotated region',()=>{
 const region={...newRoof(),roof,yaw:rad(18),northAngle:14};
 const yaw=geographicYaw(region);
 for(const direction of ['south','north','edge-b'] as const){
  const carport=canopy({direction,angle:11});
  const {arrays}=autoLayout(roof,[],{...options,carport,roofYaw:yaw});
  expect(arrays.length).toBeGreaterThan(0);
  const boundary=corners({x:0,z:0,yaw:0,...roof});
  for(const a of arrays){
   expect(detect([a],[],roof)).toEqual([]);
   for(const p of corners(footprint(a)))expect(Math.abs(p.x)).toBeLessThanOrEqual(boundary[1].x-.5+1e-7);
  }
  const expected=direction==='south'?180:direction==='north'?0:58;
  const stats=projectStatistics([{...region,carport,arrays}]);
  expect(stats.groups).toHaveLength(1);
  expect(stats.groups[0]).toMatchObject({azimuth:expected,tilt:11});
  expectFrameInsideArrays(arrays.map(a=>worldArray(a,region)));
 }
});

it('honors the project panel limit and screens a nearby caster against the elevated plane',()=>{
 const carport=canopy({angle:4}),rules={...options,carport,shadowLatitude:39.75};
 const ring=[{x:-7,z:16},{x:7,z:16},{x:7,z:21},{x:-7,z:21}];
 const cast:ShadowCaster={id:'building',name:'建筑',vertices:[...ring.map(p=>({...p,y:-3.5})),...ring.map(p=>({...p,y:12}))]};
 const unblocked=autoLayout(roof,[],rules);
 const blocked=autoLayout(roof,[],rules,[cast]);
 const check=createPanelOcclusion(roof,[],0,0,layoutShadowRays(rules),[cast]);
 expect(blocked.count).toBeLessThan(unblocked.count);
 expect(blocked.count).toBeGreaterThan(0);
 expect(blocked.arrays.some(check.blocked)).toBe(false);
 const bounded=autoLayout(roof,[],{...rules,limit:7});
 expect(bounded.capped).toBe(true);
 expect(bounded.arrays.reduce((sum,a)=>sum+a.columns*a.rows,0)).toBe(7);
});

it('saves and reopens both the canopy settings and the mounted array geometry',()=>{
 const carport=canopy({direction:'edge-a',walkways:2},true);
 const r={...initialRegionForm(newRoof('光伏棚 1'),'solar-canopy'),roof,carport,arrays:layout(carport).arrays};
 const workspace={version:3,name:'棚顶测试',globalEdge:.5,roofs:[r],activeId:r.id,solarHour:11,backgroundColor:'#ffffff',groundColor:'#dddddd'};
 const restored=parseWorkspace(JSON.stringify(workspace)).roofs[0];
 expect(restored.carport).toEqual(carport);
 expect(restored.arrays).toEqual(r.arrays);
 expect(carportFromPrevious(restored,'车棚 1').carport?.canopy).toBeUndefined();
 expect(worldArray(restored.arrays[0],{...restored,flatHeight:30}).surface).toEqual(r.arrays[0].surface);
 const current={...restored,layoutSignature:layoutSignatureFor(restored,.5)};
 expect(needsLayoutUpdate(current,.5)).toBe(false);
 expect(needsLayoutUpdate({...current,carport:canopy({walkways:0},true)},.5)).toBe(true);
 expect(validCarport(canopy({walkwayWidth:0}))).toBe(false);
});
