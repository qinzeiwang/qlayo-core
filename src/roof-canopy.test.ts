import {expect,it} from 'vitest';
import {Vector3} from 'three';
import {canopyFrame} from './canopy-frame';
import {corners,footprint,outsideRoof,type Point} from './domain';
import {layoutSignatureFor} from './layout-state';
import {insidePolygon,polygonContains,polygonsOverlap} from './polygon';
import {canopyAreaOnRoof,newRoofCanopy,roofCanopyProblem,roofCanopyShadows} from './roof-canopy';
import {layoutRoof} from './roof-canopy-layout';
import {newRoof,projectBounds,toLocal,toWorld,worldArray} from './roof-project';
import {createRoofOcclusion} from './array-shadows';
import {parseWorkspace} from './workspace-file';
import {solarCanopyLayout,solarCanopyProfile} from './solar-canopy';
import {convexHull} from './shadow-zones';
import {autoLayout} from './auto-layout';
import {layoutAreaProblem} from './layout-area';
import {roofPlacementIssues} from './roof-shadows';

const ring=(points:number[][])=>points.map(([x,z]):Point=>({x,z}));
const lShape=ring([[-13,-10],[1,-10],[1,-3],[-4,-3],[-4,8],[-13,8]]);
const roof={...newRoof('混合布置'),roof:{width:48,depth:36},flatHeight:12,wallHeight:0,x:10,z:6,yaw:.27};
const compartment={...newRoofCanopy('shelter-a',lShape,0),edge:.2};
const settings={...roof.layoutOptions,tilt:5,rowGap:.1,spacingMode:'manual' as const,shadowLatitude:39.9};

it('co-lays out an L-shaped elevated region and ordinary panels, with calibrated rooftop height and a clipped frame',()=>{
 const zone={...compartment,settings:{...compartment.settings,canopy:{...compartment.settings.canopy,walkways:1,crossWalkways:1}}};
 const r={...roof,canopyZones:[zone],layoutOptions:settings};
 const placed=layoutRoof(r,settings,[]);
 const zones=placed.arrays.filter(a=>a.canopyZoneId===zone.id),regular=placed.arrays.filter(a=>!a.canopyZoneId);
 expect(zones.length).toBeGreaterThan(0);
 expect(regular.length).toBeGreaterThan(0);
 expect(zones.every(a=>polygonContains(zone.outline,corners(footprint(a)),zone.edge))).toBe(true);
 expect(regular.every(a=>!polygonsOverlap(zone.outline,corners(footprint(a))))).toBe(true);
 const occlusion=createRoofOcclusion({...r,arrays:placed.arrays});
 expect(regular.some(occlusion.blocked)).toBe(false);
 expect(roofCanopyShadows(zones).length).toBe(zones.length);
 const frame=canopyFrame(zones.map(a=>worldArray(a,r)));
 expect(frame.posts.length).toBeGreaterThan(0);
 expect(frame.beams.length).toBeGreaterThan(0);
 expect(frame.deck).toBeDefined();
 for(const pad of frame.pads)expect(pad.elements[13]-pad.elements[5]/2).toBeCloseTo(8.5);
 for(const matrix of [...frame.posts,...frame.pads,...frame.beams,...frame.braces,...frame.walkwayRails])
  for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
   expect(insidePolygon(toLocal(new Vector3(x,y,z).applyMatrix4(matrix),r),zone.outline)).toBe(true);
  }
 frame.deck?.dispose();
 const file={version:3,name:'平屋面混合布置',globalEdge:.5,roofs:[{...r,arrays:placed.arrays}],activeId:r.id,solarHour:11,backgroundColor:'#ffffff',groundColor:'#eeeeee'};
 const restored=parseWorkspace(JSON.stringify(file)).roofs[0];
 expect(restored.canopyZones).toEqual([zone]);
 expect(restored.arrays).toEqual(placed.arrays);
 expect(layoutSignatureFor(r,.5)).not.toBe(layoutSignatureFor({...r,canopyZones:[]},.5));
});

it('reserves more than one zone and rejects intersecting zones and unsupported roofs',()=>{
 const other=newRoofCanopy('shelter-b',ring([[4,-9],[16,-9],[16,4],[4,4]]),0);
 const r={...roof,canopyZones:[compartment,other],layoutOptions:settings};
 const result=layoutRoof(r,settings,[]);
 expect(new Set(result.arrays.map(a=>a.canopyZoneId))).toEqual(new Set([compartment.id,other.id,undefined]));
 const moved={...other,outline:lShape.map(p=>toWorld(p,{x:1,z:0,yaw:0}))};
 expect(roofCanopyProblem(r,moved)).toContain('重叠');
 expect(roofCanopyProblem({...r,pitch:{kind:'single',axis:'z',high:1,percent:10,eave:12}},compartment)).toContain('平屋面');
});

it('clips the full beam section at a notch missed by the beam centreline',()=>{
 const outline=ring([[-10,-12],[.01,-12],[.01,-7],[.062,-7],[.062,-12],[10,-12],[10,12],[-10,12]]);
 const canopy={...compartment.settings,canopy:{...compartment.settings.canopy,angle:0}};
 const {arrays}=solarCanopyLayout({width:20,depth:24,outline},[],{carport:canopy,edge:.1,baseHeight:0});
 const {beams}=canopyFrame(arrays);
 expect(beams.length).toBeGreaterThan(5);
 for(const matrix of beams){
  const hull=convexHull([-.5,.5].flatMap(x=>[-.5,.5].flatMap(y=>[-.5,.5].map(z=>new Vector3(x,y,z).applyMatrix4(matrix)))));
  expect(polygonContains(outline,hull)).toBe(true);
 }
});

it('keeps both low eaves level when a double-slope canopy ridge moves off centre',()=>{
 const canopy={...compartment.settings,double:true,canopy:{...compartment.settings.canopy,heightMode:'heights' as const,highHeight:5,ridgeFraction:.3,walkways:1}};
 const size={width:30,depth:22},profile=solarCanopyProfile(size,canopy);
 const {arrays}=solarCanopyLayout(size,[],{carport:canopy,baseHeight:0,edge:.2});
 expect(profile.ridge).toBeCloseTo(-4.4);
 expect(profile.heightAt(-11)).toBeCloseTo(canopy.clearance);
 expect(profile.heightAt(11)).toBeCloseTo(canopy.clearance);
 expect(profile.heightAt(profile.ridge)).toBeCloseTo(5);
 expect(arrays[0].canopyPlan!.slope).toBeCloseTo(2/6.6);
 expect(arrays[0].canopyPlan!.southSlope).toBeCloseTo(2/15.4);
 expect(arrays.some(a=>a.surface!.sz>0)).toBe(true);
 expect(arrays.some(a=>a.surface!.sz<0)).toBe(true);
 const frame=canopyFrame(arrays);
 expect(frame.beams.length).toBeGreaterThan(0);
 expect(frame.deck).toBeDefined();
 frame.deck?.dispose();
});

it('fills separate allowed polygons without putting regular modules between them',()=>{
 const left=ring([[-22,-14],[-8,-14],[-8,14],[-22,14]]),right=ring([[4,-14],[22,-14],[22,14],[9,14],[9,4],[4,4]]);
 const options={...settings,layoutAreas:[left,right],layoutAreaEnabled:true,alignment:'center' as const};
 const {arrays}=autoLayout(roof.roof,[],options);
 expect(arrays.some(a=>a.x<-8)).toBe(true);
 expect(arrays.some(a=>a.x>4)).toBe(true);
 expect(arrays.every(a=>[left,right].some(area=>polygonContains(area,corners(footprint(a)))))).toBe(true);
});


it('lets only a rooftop canopy overhang, keeps its foundations on the roof, and saves it',()=>{
 const outline=ring([[12,-12],[31,-12],[31,9],[12,9]]);
 const zone={...newRoofCanopy('overhang',outline,0),edge:.2};
 const r={...roof,canopyZones:[zone],layoutOptions:settings};
 expect(roofCanopyProblem(r,zone)).toBe('');
 expect(roofCanopyProblem(r,{...zone,outline:outline.map(p=>({x:p.x+40,z:p.z}))})).not.toBe('');
 expect(layoutAreaProblem({layoutArea:outline,layoutAreaEnabled:true},r.roof)).not.toBe('');
 expect(canopyAreaOnRoof(zone,r.roof)).toBeCloseTo(12*21);
 const {arrays}=layoutRoof(r,settings,[]);
 const canopy=arrays.filter(a=>a.canopyZoneId===zone.id);
 const regular=arrays.filter(a=>!a.canopyZoneId);
 const outside=canopy.find(a=>outsideRoof(footprint(a),r.roof));
 expect(outside).toBeDefined();
 expect(regular.length).toBeGreaterThan(0);
 expect(regular.every(a=>!outsideRoof(footprint(a),r.roof))).toBe(true);
 expect(roofPlacementIssues({...r,arrays})).toEqual([]);
 expect(roofPlacementIssues({...r,arrays:[{...outside!,canopyZoneId:undefined}]})).toHaveLength(1);
 const frame=canopyFrame(canopy.map(a=>worldArray(a,r)));
 expect(frame.pads.length).toBeGreaterThan(0);
 for(const matrix of frame.pads)for(const x of [-.5,.5])for(const z of [-.5,.5]){
  const p=toLocal(new Vector3(x,0,z).applyMatrix4(matrix),r);
  expect(Math.abs(p.x)).toBeLessThanOrEqual(r.roof.width/2);
  expect(Math.abs(p.z)).toBeLessThanOrEqual(r.roof.depth/2);
 }
 expect(projectBounds([r]).width).toBeGreaterThan(projectBounds([roof]).width);
 const file={version:3,name:'Overhanging canopy',globalEdge:.5,roofs:[{...r,arrays}],activeId:r.id,solarHour:11,backgroundColor:'#ffffff',groundColor:'#eeeeee'};
 expect(parseWorkspace(JSON.stringify(file)).roofs[0].arrays).toEqual(arrays);
});


it('keeps a rooftop canopy continuous over a low parapet and leaves room for a tall one',()=>{
 const outline=ring([[-10,2],[10,2],[10,22],[-10,22]]);
 const draft=newRoofCanopy('over-wall',outline,0);
 const zone={...draft,edge:.2,settings:{...draft.settings,canopy:{...draft.settings.canopy,angle:0}}};
 const r={...roof,yaw:0,roof:{width:54,depth:28},canopyZones:[zone],layoutOptions:settings};
 const placed=(wallHeight:number)=>layoutRoof({...r,wallHeight},settings,[]).arrays.filter(a=>a.canopyZoneId===zone.id);
 const open=placed(0),low=placed(1.2),high=placed(2.8);
 expect(open).toHaveLength(1);
 expect(low.map(a=>[a.rows,a.columns])).toEqual(open.map(a=>[a.rows,a.columns]));
 expect(corners(footprint(low[0])).some(p=>p.z>14)).toBe(true);
 expect(high.length).toBeGreaterThan(low.length);
 expect(high.every(a=>Math.max(...corners(footprint(a)).map(p=>p.z))<=13.8||Math.min(...corners(footprint(a)).map(p=>p.z))>=14)).toBe(true);
 const frame=canopyFrame(low);
 for(const pad of frame.pads)for(const z of [-.5,.5]){
  expect(new Vector3(0,0,z).applyMatrix4(pad).z).toBeLessThanOrEqual(13.8);
 }
});
