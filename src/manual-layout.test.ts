import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {AutoPanel} from './auto-panel';
import {geometry,footprint,overlaps,type PVArray} from './domain';
import {invalidateRoofLayoutForElements} from './drawing-object';
import {layoutSignatureFor} from './layout-state';
import {LayoutStatus} from './layout-status';
import {addManualPanel,manualBox,manualCandidate,manualCandidateBlocked,pointInManualBox,polygonHitsManualBox,removeManualPanels} from './manual-layout';
import {defaultPitch,equalGableSpans} from './pitched-roof';
import {reportReadiness} from './report-readiness';
import {newRoof,toWorld} from './roof-project';
import {parseWorkspace} from './workspace-file';

const module={width:1,length:2,gap:.02,power:600};
const array:PVArray={id:'a',name:'A',x:0,z:0,azimuth:180,tilt:12,portrait:true,rows:3,columns:4,
 connectedRows:true,module,frontHeight:.4,tableHeightOffset:.2};

function centers(arrays:PVArray[]){
 return arrays.flatMap(a=>{
  const g=geometry(a);
  return g.panels.map(p=>{
   const world=toWorld(p,{x:a.x,z:a.z,yaw:g.yaw});
   return [world.x,world.z,p.y].map(v=>v.toFixed(6)).join(',');
  });
 });
}

it('removes an interior module without moving or lowering the remaining modules',()=>{
 for(const a of [array,{...array,azimuth:270,surface:{sx:.11,sz:.04,height:4.5}}]){
  const result=removeManualPanels([a],[{id:a.id,row:1,col:1}]);
  expect(centers(result).sort()).toEqual(centers([a]).filter((_,i)=>i!==5).sort());
  expect(result.every(b=>b.manualGroupId===a.id)).toBe(true);
 }
});

it('refills the grid, merges back into one table, and permits placement over obstacles and outside the roof',()=>{
 const roof={...newRoof(),roof:{width:30,depth:20},arrays:[array],moduleSpec:module};
 roof.layoutOptions={...roof.layoutOptions,tableRows:3,spacingMode:'manual'};
 const draft=removeManualPanels([array],[{id:array.id,row:1,col:1}]);
 const deleted=geometry(array).panels[5];
 const candidate=manualCandidate(roof,draft,deleted,0);
 expect(centers([candidate])).toEqual([centers([array])[5]]);
 expect(manualCandidateBlocked(draft,candidate)).toBe(false);
 expect(draft.some(a=>overlaps(footprint(a),footprint(candidate)))).toBe(false);
 const refilled=addManualPanel(draft,candidate);
 expect(refilled).toHaveLength(1);
 expect(refilled[0].rows).toBe(3);
 expect(refilled[0].columns).toBe(4);
 expect(centers(refilled).sort()).toEqual(centers([array]).sort());
 expect(manualCandidateBlocked(refilled,candidate)).toBe(true);
 expect(manualCandidate(roof,[],{x:17,z:0},0).x).toBe(17);
 roof.obstacles=[{id:'out',name:'Keepout',kind:'keepout',x:0,z:0,yaw:0,width:4,depth:4,height:0}];
 expect(manualCandidate(roof,[],{x:0,z:0},0).x).toBe(0);
});

it('keeps single-row flat arrays at ground height with rowGap instead of stacking into the sky',()=>{
 const roof={...newRoof(),roof:{width:30,depth:30},moduleSpec:module};
 roof.layoutOptions={...roof.layoutOptions,tableRows:1,tilt:20,spacingMode:'manual',rowGap:2.5,portrait:false};
 const single:PVArray={id:'s',name:'S',x:0,z:0,azimuth:180,tilt:20,portrait:true,rows:1,columns:2,
  connectedRows:true,module,frontHeight:.45,rowGap:2.5};
 // Flat standard initial candidate always uses portrait:true like auto-layout.
 expect(manualCandidate(roof,[],{x:0,z:0},0).portrait).toBe(true);
 // Clicking behind a 1-row flat array places a ground-level row separated by rowGap, never lifted.
 const behind=manualCandidate(roof,[single],{x:geometry(single).panels[0].x,z:-4.2},0);
 expect(behind.tableHeightOffset).toBeUndefined();
 const singleDepth=geometry({...single,columns:1}).depth;
 expect(Math.abs(behind.z)-singleDepth).toBeCloseTo(2.5,4);
 // Clicking far away beyond the snap radius falls back to free placement.
 const far=manualCandidate(roof,[single],{x:14.3,z:11.7},0);
 expect(far.x).toBeCloseTo(14.3,5);
 expect(far.z).toBeCloseTo(11.7,5);
});

it('does not cross ridges or multi-gable spans when snapping on pitched roofs',()=>{
 const roof={...newRoof(),roof:{width:30,depth:20},moduleSpec:module,
  pitch:{...defaultPitch,kind:'gable' as const,axis:'z' as const,spans:equalGableSpans({width:30,depth:20},'z',2,15)}};
 // Span 0 is [-10, 0] with ridge at -5; Span 1 is [0, 10] with ridge at +5.
 const southSpan0=manualCandidate(roof,[],{x:0,z:-2},0);
 // Cursor on north side of Span 0 ridge (-6.2) must not snap to southSpan0 (-2).
 const northSpan0=manualCandidate(roof,[southSpan0],{x:0.1,z:-6.2},0);
 expect(northSpan0.z).toBeCloseTo(-6.2,5);
 expect(northSpan0.surface?.sz).toBeGreaterThan(0);
 // Cursor on south side of Span 1 (+8) must not snap to southSpan0 (-2) even though gradients match.
 const southSpan1=manualCandidate(roof,[southSpan0],{x:0.1,z:8},0);
 expect(southSpan1.z).toBeCloseTo(8,5);
});

it('allows initial manual placement on a slope and retains the manual status on reload',()=>{
 const roof={...newRoof(),pitch:{...defaultPitch,kind:'gable' as const,axis:'z' as const},
  manualLayout:true,roof:{width:30,depth:20}};
 expect(manualCandidate(roof,[],{x:0,z:0},0).z).toBe(0);
 const result=manualCandidate(roof,[],{x:0,z:5},0);
 expect(result.surface?.sz).toBeLessThan(0);
 roof.arrays=[result];
 const project={version:3,name:'Test',roofs:[roof],activeId:roof.id,solarHour:9,backgroundColor:'#ffffff',groundColor:'#ffffff'};
 expect(parseWorkspace(JSON.stringify(project)).roofs[0].manualLayout).toBe(true);
});

it('removes a reverse-drag selection across arrays without moving surviving modules and detects box intersections',()=>{
 const a={...array},b={...array,id:'b',x:5};
 const arrays=[a,b],box=manualBox({x:6,z:1},{x:0,z:-1});
 const cells=arrays.flatMap(p=>{
  const g=geometry(p);
  return g.panels.flatMap((center,i)=>pointInManualBox(toWorld(center,{x:p.x,z:p.z,yaw:g.yaw}),box)
   ?[{id:p.id,row:Math.floor(i/p.columns),col:i%p.columns}]:[]);
 });
 expect(cells.map(c=>c.id)).toContain('a');
 expect(cells.map(c=>c.id)).toContain('b');
 expect(centers(removeManualPanels(arrays,cells)).sort()).toEqual(arrays.flatMap(p=>
  centers([p]).filter((_,i)=>!cells.some(c=>c.id===p.id&&c.row*p.columns+c.col===i))).sort());
 // Grazing edge of a polygon counts as hit for crossing-box deletion.
 expect(polygonHitsManualBox([{x:0,z:0},{x:2,z:0},{x:2,z:2},{x:0,z:2}],manualBox({x:1.8,z:0.5},{x:3,z:1.5}))).toBe(true);
 expect(polygonHitsManualBox([{x:0,z:0},{x:2,z:0},{x:2,z:2},{x:0,z:2}],manualBox({x:2.5,z:0.5},{x:4,z:1.5}))).toBe(false);
});

it('treats completed manual layouts as ready for reports and clears manualLayout when elements invalidate the roof',()=>{
 const roof={...newRoof('屋面 1'),roof:{width:30,depth:20},moduleSpec:module,manualLayout:true,
  obstacles:[{id:'obs',name:'障碍物',kind:'obstacle' as const,x:0,z:0,yaw:0,width:4,depth:4,height:4}]};
 roof.layoutOptions={...roof.layoutOptions,layoutAreaEnabled:true,layoutAreas:[[{x:5,z:5},{x:12,z:5},{x:12,z:8},{x:5,z:8}]]};
 roof.arrays=[manualCandidate(roof,[],{x:0,z:0},0)];
 roof.layoutSignature=layoutSignatureFor(roof,.5,[roof]);
 expect(reportReadiness([roof],.5,true)).toEqual([]);
 const cleared=invalidateRoofLayoutForElements(roof,[]);
 expect(cleared.arrays).toEqual([]);
 expect(cleared.manualLayout).toBeUndefined();
});

it('elevates the manual layout trigger outside more-settings and uses a distinct manual status style',()=>{
 const roof={...newRoof('屋面 1'),manualLayout:true};
 const panelHtml=renderToStaticMarkup(createElement(AutoPanel,{
  roofId:roof.id,options:roof.layoutOptions,roof:roof.roof,onChange:()=>{},disabled:false,
  edge:.5,ridgeEdge:.5,onEdge:()=>{},onRidgeEdge:()=>{},onManualLayout:()=>{},
 }));
 expect(panelHtml.indexOf('manual-layout-trigger')).toBeGreaterThan(-1);
 expect(panelHtml.indexOf('manual-layout-trigger')).toBeLessThan(panelHtml.indexOf('layout-more-settings'));
 expect(panelHtml).not.toContain('manual-active-badge');
 expect(panelHtml).not.toContain('layout-more-badge');

 const statusHtml=renderToStaticMarkup(createElement(LayoutStatus,{onLocate:()=>{},busy:false,disabled:false,
  active:roof,arrays:[array],sunSettings:{latitude:31.2,longitude:121.5,date:'2026-12-21',time:'12:00',utcOffset:8},
  issues:[],needsOutline:false,layoutStale:false,count:12,capacity:7.2,
 }));
 expect(statusHtml).toContain('class="layout-signal is-manual"');
 expect(statusHtml).toContain('手动布置 · 未校核');
 expect(statusHtml).toContain('data-icon="chevron"');
});
