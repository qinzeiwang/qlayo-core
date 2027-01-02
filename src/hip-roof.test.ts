import {describe,it,expect} from 'vitest';
import {autoLayout} from './auto-layout';
import {corners,footprint,geometry,overlaps} from './domain';
import {gablePlanLines,gableSlopeTriangles} from './gable-geometry';
import {drawRidge,hipFaces} from './hip-roof';
import {planLayout} from './layout-job';
import {photoRoofRay} from './photo-roof';
import {roofHeight,validPitch} from './pitched-roof';
import {insidePolygon} from './polygon';
import {initialRegionForm} from './region-form';
import {newRoof,toLocal} from './roof-project';
import {parseWorkspace} from './workspace-file';

const roof={width:32,depth:20};
function sample(axis:'x'|'z'){
 const r=initialRegionForm(newRoof(),'hip');
 return {...r,roof,yaw:.42,pitch:{...r.pitch!,axis,ridge:{start:.24,end:.72,cross:.4,rise:4}}};
}
describe('rectangular hip roof',()=>{
 it('snaps in local axes, orders endpoints and rejects eaves and degeneracy',()=>{
  const a={x:8,z:2};
  expect(drawRidge(roof,a,{x:-8,z:2.2},4)).toEqual({axis:'z',ridge:{start:.25,end:.75,cross:.6,rise:4}});
  expect(drawRidge(roof,a,{x:8.1,z:8},4)?.axis).toBe('x');
  for(const b of [a,{x:-16,z:2},{x:8,z:10}])expect(drawRidge(roof,a,b,4)).toBeUndefined();
  const p=sample('x').pitch;
  for(const change of [{cross:0},{end:1},{rise:0},{start:.8}])expect(validPitch({...p,ridge:{...p.ridge,...change}},roof)).toBe(false);
 });
 for(const axis of ['x','z'] as const)it('fits all panels to one plane and reopens '+axis,()=>{
  const r=sample(axis),p=r.pitch,faces=hipFaces(roof,p);
  expect(gableSlopeTriangles(roof,p)).toHaveLength(6);
  expect(gablePlanLines(roof,p).ridges).toHaveLength(5);
  for(const f of faces){
   const {x,z}=f.lo;
   expect(photoRoofRay([x,-z,30],[0,0,-1],32,20,p)?.[2]).toBeCloseTo(4);
   expect(roofHeight(roof,p,f.left.x,f.left.z)).toBeCloseTo(p.eave-3.5);
  }
  const {arrays}=planLayout({roofs:[r],edges:{edge:.4,ridge:.3}}).get(r.id)!;
  expect(new Set(arrays.map(a=>a.azimuth))).toEqual(new Set([0,90,180,270]));
  for(const a of arrays){
   const f=faces.find(f=>f.azimuth===a.azimuth)!;
   for(const v of corners(footprint(a))){
    expect(insidePolygon(v,f.points)).toBe(true);
    expect(f.distance(v)).toBeGreaterThanOrEqual(.4-1e-6);
    const t=toLocal(v,{...a,yaw:geometry(a).yaw});
    expect(a.surface!.height+a.surface!.sz*t.z).toBeCloseTo(roofHeight(roof,p,v.x,v.z),6);
   }
  }
  const file={version:3,name:'hip',activeId:r.id,roofs:[{...r,arrays}],solarHour:12,backgroundColor:'#ffffff',groundColor:'#aaaaaa'};
  const saved=parseWorkspace(JSON.stringify(file)).roofs[0];
  expect(saved.pitch).toEqual(p);
  expect(saved.arrays).toHaveLength(arrays.length);
 });
 it('avoids exclusions and honours the remaining panel budget',()=>{
  const r=sample('z'),o={...r.layoutOptions,pitch:r.pitch,module:r.moduleSpec,limit:7};
  const obj={id:'1',name:'box',x:0,z:-8,width:5,depth:3,height:1,yaw:0};
  const result=autoLayout(roof,[obj],o);
  expect(result.count).toBe(7);
  expect(result.capped).toBe(true);
  expect(result.arrays.every(a=>!overlaps(footprint(a),obj))).toBe(true);
 });
});
