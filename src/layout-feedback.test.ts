import {expect,it} from 'vitest';
import {newRoof,reportedRoof,totals,type RoofDesign} from './roof-project';
import {planLayout} from './layout-job';
import {defaultModuleCatalog} from './module-library';
import {blankDocument,documentFromWorkspace,workspaceFromDocument} from './project-document';
import {parseWorkspace} from './workspace-file';

const run=(r:RoofDesign,edges=.5)=>planLayout({roofs:[r],edges}).get(r.id)!;
it('keeps pending statistics through save and reload without restoring physical arrays',()=>{
 const items=defaultModuleCatalog(),doc=blankDocument({items,defaultId:items[0].id});
 const r=doc.roofs[0],prior=run(r);
 expect(prior.count).toBeGreaterThan(0);
 const saved=workspaceFromDocument({...doc,hasRegions:true,roofs:[{...r,previous:prior.arrays}]});
 const [pending]=documentFromWorkspace(parseWorkspace(JSON.stringify(saved))).roofs;
 expect(totals([pending]).count).toBe(0);
 expect(totals([reportedRoof(pending)]).count).toBe(prior.count);
 expect(reportedRoof({...pending,layoutSignature:'completed'}).arrays).toHaveLength(0);
 expect(reportedRoof({...pending,manualLayout:true}).arrays).toHaveLength(0);
});
it('distinguishes insufficient space, setbacks and parapet shade',()=>{
 const r={...newRoof(),wallHeight:0,roof:{width:8,depth:8}};
 expect(run(r,4).emptyReason).toBe('edge');
 expect(run({...r,roof:{width:.5,depth:.5}},0).emptyReason).toBe('size');
 expect(run({...r,wallHeight:15}).emptyReason).toBe('shadow');
 expect(run(r).emptyReason).toBeUndefined();
});
