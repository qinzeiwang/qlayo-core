import {expect,it} from 'vitest';
import {newRoof,worldArray,toWorld} from './roof-project';
import {newRoofCanopy,crossedRoofs} from './roof-canopy';
import {planLayout} from './layout-job';
import {canopyFrame} from './canopy-frame';
import {createRoofOcclusion} from './array-shadows';
import {roofPlacementIssues,planShadeZones,winterCheckLines} from './roof-shadows';
import {footprint,overlaps,type Obstacle} from './domain';
import {layoutSignatureFor} from './layout-state';

const zone=newRoofCanopy('a',[{x:-7,z:-6},{x:17,z:-6},{x:17,z:6},{x:-7,z:6}],0);
zone.settings.canopy.angle=0;
const host={...newRoof(),roof:{width:20,depth:16},wallHeight:.4,flatHeight:6,canopyZones:[zone]};
const next={...newRoof('邻屋'),roof:{width:15,depth:16},x:19,wallHeight:.4,flatHeight:4};
const object={id:'o',name:'附属',width:6,depth:7,x:-2,z:0,yaw:0,height:1};
const run=(obstacles:Obstacle[])=>planLayout({roofs:[{...host,obstacles}],edges:.5}).get(host.id)!.arrays.filter(a=>a.canopyZoneId);
const count=(a:ReturnType<typeof run>)=>a.reduce((n,f)=>n+f.rows*f.columns,0);

it('covers low objects, bears on annex decks and avoids physical interference',()=>{
 const clear=count(run([]));
 for(const o of [{...object,kind:'keepout' as const},{...object,kind:'obstacle' as const},
  {...object,topLayout:{enabled:true,tilt:10,edge:.3}}]){
  const arrays=run([o]);
  expect(count(arrays)).toBe(clear);
  expect(roofPlacementIssues({...host,obstacles:[o],arrays})).toEqual([]);
  if('topLayout' in o)expect(arrays[0].canopyPlan!.footings!.some(p=>p.level===1)).toBe(true);
 }
 expect(count(run([{...object,height:2.9}]))).toBeLessThan(clear);
});

it('lands on both decks without posts in the gap and works in either project order',()=>{
 const receive=planLayout({roofs:[next,host],edges:.5});
 const reverse=planLayout({roofs:[host,next],edges:.5});
 expect(receive.get(next.id)).toEqual(reverse.get(next.id));
 const arrays=receive.get(host.id)!.arrays;
 const {pads}=canopyFrame(arrays.map(a=>worldArray(a,host)));
 const bases=pads.map(m=>[m.elements[12],m.elements[13]-m.elements[5]/2]);
 expect(bases.some(([x,h])=>x>11.5&&Math.abs(h-.5)<1e-5)).toBe(true);
 expect(bases.some(([x,h])=>x<10&&Math.abs(h-2.5)<1e-5)).toBe(true);
 expect(bases.some(([x])=>x>=10&&x<=11.5)).toBe(false);
 const installed={...host,arrays};
 const regular=receive.get(next.id)!.arrays;
 const shade=createRoofOcclusion(next,undefined,[installed]);
 expect(regular.some(shade.blocked)).toBe(false);
 expect(regular.every(a=>!arrays.filter(v=>v.canopyZoneId).some(v=>overlaps(footprint(worldArray(a,next)),footprint(v))))).toBe(true);
 expect(crossedRoofs(host,zone,[host,next])).toEqual([next]);
 expect(layoutSignatureFor(host,.5,[next])).not.toBe(layoutSignatureFor(host,.5,[{...next,flatHeight:3}]));
});

it('projects a low host’s elevated canopy beyond its footprint, including the check outline',()=>{
 const arrays=run([]);
 const receiver={...next,flatHeight:7,wallHeight:0};
 const roofs=[{...host,arrays},receiver],rays=[{x:-1,y:1,z:0}];
 expect(planShadeZones(roofs,rays,receiver.id).some(z=>z.points.some(p=>p.x>17))).toBe(true);
 expect(winterCheckLines(roofs,rays).length).toBeGreaterThan(0);
 const rotated={...host,yaw:1.15,x:18,z:25};
 const other={...next,...toWorld(next,rotated),yaw:rotated.yaw};
 const result=planLayout({roofs:[rotated,other],edges:.5}).get(host.id)!;
 expect(result.arrays.some(a=>a.canopyPlan?.footings?.some(p=>p.level===-2))).toBe(true);
});

it('checks shadow on the adjacent annex and the lower canopy even when the host roof is lower',()=>{
 const high={...host,flatHeight:4,canopyZones:[{...zone,settings:{...zone.settings,clearance:7}}]};
 const annex={...object,x:1,width:10,depth:10,topLayout:{enabled:true,tilt:10,edge:.2}};
 const receiver={...next,flatHeight:5,obstacles:[annex]};
 const results=planLayout({roofs:[receiver,high],edges:.5});
 const installed={...high,arrays:results.get(high.id)!.arrays};
 const check=createRoofOcclusion(receiver,undefined,[installed]);
 const before=planLayout({roofs:[receiver],edges:.5}).get(receiver.id)!.arrays;
 expect(before.some(a=>a.hostObstacleId&&check.blocked(a))).toBe(true);
 expect(results.get(next.id)!.arrays.some(check.blocked)).toBe(false);
 const low={...next,flatHeight:5,canopyZones:[newRoofCanopy('a',[{x:-1,z:-7},{x:7,z:-7},{x:7,z:7},{x:-1,z:7}],0)]};
 const alone=planLayout({roofs:[low],edges:.5}).get(low.id)!.arrays.filter(a=>a.canopyZoneId);
 const both=planLayout({roofs:[low,high],edges:.5}).get(low.id)!.arrays.filter(a=>a.canopyZoneId);
 expect(count(both)).toBeLessThan(count(alone));
 expect(both.some(createRoofOcclusion(low,undefined,[installed]).blocked)).toBe(false);
});
