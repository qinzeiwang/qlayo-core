import {expect,it} from 'vitest';
import {createRoofOcclusion} from './array-shadows';
import {autoLayout} from './auto-layout';
import {corners,defaultModule,initial} from './domain';
import {layoutSignatureFor} from './layout-state';
import {neighborShadowCasters} from './neighbor-shadows';
import {createPanelOcclusion} from './panel-occlusion';
import {insidePolygon} from './polygon';
import {newRoof} from './roof-project';
import {winterCheckLines} from './roof-shadows';
import {shadowNotice} from './shadow-notice';
import {winterRays,winterSun} from './solar';
import {sunPosition} from './sun-position';

const roof={width:12,depth:12};
const receiver={...newRoof(),id:'south',roof,flatHeight:5,wallHeight:0};
const north={...receiver,id:'north',z:-12.1};

it('shades from the annex parapet ring and keeps the recessed deck open',()=>{
 const annex={id:'annex',name:'附属建筑',x:0,z:0,yaw:.35,width:4,depth:4,height:2,topLayout:{enabled:true,tilt:10,edge:0}};
 const boundary=corners({...roof,x:0,z:0,yaw:0});
 const plane={sx:0,sz:0,h:2.1};
 const rays=[{x:0,y:1,z:0}];
 const regions=createPanelOcclusion(roof,[annex],0,0,rays).planeRegions(plane,boundary);
 expect(regions).toHaveLength(4);
 expect(regions.every(region=>!insidePolygon({x:0,z:0},region.points))).toBe(true);
 const noWall={...annex,topLayout:{...annex.topLayout,parapetHeight:0}};
 expect(createPanelOcclusion(roof,[noWall],0,0,rays).planeRegions(plane,boundary)).toEqual([]);
});
const room={id:'room',name:'机房',x:0,z:5,width:3,depth:2,height:12,yaw:0};
const sun={latitude:13.6861868107,longitude:100.2883835949,timeZone:'Asia/Bangkok',utcOffset:7,time:'12:20'};
const panel={...initial,x:0,z:-4.8,rows:1,columns:1,tilt:0,frontHeight:.3};

it('includes a neighboring rooftop room in southward shadows and invalidates the old layout',()=>{
 const summer=sunPosition({...sun,date:'2026-06-21'}),winter=sunPosition({...sun,date:'2026-12-21'});
 const source={...north,obstacles:[room]};
 const shadow=(ray:typeof summer)=>createPanelOcclusion(roof,[],0,0,[ray],neighborShadowCasters(receiver,[source],[ray]));
 expect(neighborShadowCasters(receiver,[north],[summer])).toHaveLength(0);
 expect(shadow(summer).blocked(panel)).toBe(true);
 expect(shadow(winter).blocked(panel)).toBe(false);
 expect(layoutSignatureFor(receiver,.5,[source])).not.toBe(layoutSignatureFor(receiver,.5,[north]));
});

it('shows the canopy check even when all candidate modules were excluded',()=>{
 const canopy={...receiver,roof:{width:22,depth:12},carport:{double:true,clearance:3,percent:5},arrays:[]};
 const building={...north,roof:canopy.roof,flatHeight:20,shadingOnly:true};
 const ray={x:0,y:1,z:-1};
 const rays=Object.assign([ray],{envelopes:[[ray]]});
 const opts={...canopy.layoutOptions,carport:canopy.carport,module:canopy.moduleSpec};
 const casters=neighborShadowCasters(canopy,[building],rays);
 const candidate=autoLayout(canopy.roof,[],opts);
 expect(candidate.count).toBeGreaterThan(0);
 const mask=createPanelOcclusion(canopy.roof,[],0,0,rays,casters);
 expect(candidate.arrays.every(mask.blocked)).toBe(true);
 const lines=winterCheckLines([canopy,building],rays);
 expect(lines.length).toBeGreaterThan(0);
 expect(Array.from(lines).filter((_,i)=>i%3===1).every(y=>y>-.3&&y<.15)).toBe(true);
});

it('keeps disjoint directional shadows separate on the same module',()=>{
 const rays=[{x:.2,y:1,z:-1},{x:-.2,y:1,z:-1}];
 const model=createPanelOcclusion(roof,[{...room,z:-2.2,width:.08,depth:.1,height:4}],0,0,Object.assign(rays,{envelopes:rays.map(ray=>[ray])}));
 const target={...panel,z:0};
 expect(model.blocked(target)).toBe(true);
 expect(model.regions(target)).toHaveLength(1);
 const fragments=model.regions(target,true);
 expect(fragments).toHaveLength(2);
 expect(fragments.some(fragment=>insidePolygon({x:0,z:0},fragment.points))).toBe(false);
});

it('catches transient 09:02–09:04 winter neighbor shadows with 1-minute sampling',()=>{
 const lat=39.9075;
 const gable={
  ...newRoof('双坡屋面'),
  x:51.616440422885404,z:-4.030630315665803,
  roof:{width:73.42465393599264,depth:33.11403653890852},
  pitch:{kind:'gable' as const,axis:'z' as const,high:-1 as const,percent:10,eave:8},
  wallHeight:0,
  moduleSpec:{...defaultModule,length:2.382,power:660},
  layoutOptions:{portrait:true,tableRows:1,maxColumns:100,tilt:20,gap:1,edge:.5,spacingMode:'solar' as const,rowGap:0,direction:0,shadowLatitude:lat,alignment:'center' as const},
 };
 const neighbor={
  ...newRoof('障碍建筑'),
  x:51.6164404228854,z:25.404424459384355,
  roof:{width:29.15067346977048,depth:8.662282535648728},
  flatHeight:15,wallHeight:0,shadingOnly:true,
 };
 const rays=winterRays(lat);
 expect(rays).toHaveLength(361);
 const casters=neighborShadowCasters(gable,[gable,neighbor],rays);
 const res=autoLayout(gable.roof,[],{...gable.layoutOptions,pitch:gable.pitch,module:gable.moduleSpec,wallHeight:0},casters);
 const minuteRays=Array.from({length:361},(_,i)=>winterSun(9+i/60,lat));
 const exactCheck=createRoofOcclusion(gable,minuteRays,[gable,neighbor]);
 expect(res.arrays.some(exactCheck.blocked)).toBe(false);
 // Previously leaked panel at x=-0.398, z=6.425 (blocked only around 09:02–09:04) is now caught.
 const ghost={...initial,x:-.398,z:6.425446467700485,rows:1,columns:1,tilt:0,azimuth:180,portrait:true,module:gable.moduleSpec,connectedRows:true,surface:{sx:0,sz:-.1,height:5.513157180175377}};
 expect(createRoofOcclusion(gable,rays,[gable,neighbor]).blocked(ghost)).toBe(true);
});

it('flags pitched roofs with parapets or neighboring buildings in shadowNotice',()=>{
 const site={latitude:34.7578,longitude:113.6486,date:'2026-12-01',time:'11:00',utcOffset:8,locationMode:'preset' as const};
 const pitched={
  ...newRoof('带女儿墙双坡'),
  pitch:{kind:'gable' as const,axis:'x' as const,high:-1 as const,percent:5,eave:4},
  wallHeight:1.6,
  arrays:[{...initial,id:'a1',name:'阵列 1'}],
  layoutSignature:'stale',
 };
 expect(shadowNotice(site,[pitched],.5,true)).toBeDefined();
});


it('invalidates a carport layout saved before the denser neighbor-shadow check',()=>{
 const canopy={...receiver,carport:{double:false,clearance:3,percent:5},wallHeight:0};
 const building={...north,flatHeight:20,shadingOnly:true};
 const current=JSON.parse(layoutSignatureFor(canopy,.5,[building]));
 expect(current.carportShadowRevision).toBe(1);
 const old={...current};
 delete old.carportShadowRevision;
 expect(JSON.stringify(old)).not.toBe(layoutSignatureFor(canopy,.5,[building]));
});

it('does not project a shadow if a caster only touches the receiving plane',()=>{
 const model=createPanelOcclusion(roof,[{...room,height:2}],0,0,[{x:0,y:1,z:-1}]);
 const boundary=[{x:-6,z:-6},{x:6,z:-6},{x:6,z:6},{x:-6,z:6}];
 expect(model.planeRegions({h:2,sx:0,sz:0},boundary)).toHaveLength(0);
 expect(model.planeRegions({h:1.99,sx:0,sz:0},boundary).length).toBeGreaterThan(0);
});
