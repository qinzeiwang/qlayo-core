import {CoordinateFields,validCoordinates} from './coordinate-fields';
import {UnitInput} from './unit-input';
import {AnnexTopFields} from './annex-top-fields';
import {useState} from 'react';
import type {BaseImage} from './base-image';
import type {SunSettings} from './sun-position';
import {locationResolved} from './location-presets';
import {ModuleLibraryPanel} from './module-library-panel';
import type {ModuleCatalogItem} from './module-library';
import {NumberProperty} from './number-property';
import {newAnnexTop,type ProjectLayoutDefaults} from './project-layout-defaults';
import {MAX_FLAT_TABLE_ROWS} from './project-limits';
import {useDialog} from './use-dialog';
import {Icon,SettingSwitch} from './workbench-ui';
import {tx} from './i18n';
import {validShadowCheckRule,type ShadowCheckRule} from './shadow-check-rule';
import {validTimeZone} from './project-time';
import {desktopProjectFiles,type ProjectFileLocation} from './workspace-file';
import type {PlanFill} from './render-options';
import './system-settings.css';
import './workbench-preferences.css';

export type GlobalSettingsTab='library'|'params'|'project'|'advanced';
type Props={
 alignment?:{roof:string;value:'center'|'edge';change:(value:'center'|'edge')=>void};
 initialTab:GlobalSettingsTab;moduleItems:ModuleCatalogItem[];usedModuleIds:Set<string>;
 onModuleChange:(items:ModuleCatalogItem[])=>string|null;
 legacyAlign:boolean;legacySingles:boolean;
 defaults:ProjectLayoutDefaults;onDefaults:(next:ProjectLayoutDefaults)=>void;
 edge:number;ridge:number;onEdge:(n:number)=>void;onRidge:(n:number)=>void;
 name:string;address:string;file:ProjectFileLocation;onName:(v:string)=>void;onAddress:(v:string)=>void;
 sunSettings:SunSettings;onSunSettings:(v:SunSettings)=>void;
 planFill:PlanFill;onPlanFill:(value:PlanFill)=>void;
 roofDimensions:boolean;onRoofDimensions:(enabled:boolean)=>void;
 base?:BaseImage;busy:boolean;onScale:()=>void;onClose:()=>void;
};
function Coordinates({sunSettings:value,onSunSettings:onChange}:Pick<Props,'sunSettings'|'onSunSettings'>){
 const known=locationResolved(value);
 const [lon,setLon]=useState(known?String(value.longitude):'');
 const [lat,setLat]=useState(known?String(value.latitude):'');
 const valid=validCoordinates(lon,lat);
 function commit(){if(valid&&(!known||+lon!==value.longitude||+lat!==value.latitude))onChange({...value,longitude:+lon,latitude:+lat,locationMode:'manual',coordinateSource:'manual',locationName:undefined});}
 return <><CoordinateFields lon={lon} lat={lat} setLon={setLon} setLat={setLat} onAccept={commit}/>
 {!valid&&(lon||lat)&&<small role="status">{tx('请完整填写经纬度；经度须在 ±180°、纬度须在 ±90° 以内。')}</small>}</>;
}
function ProjectFileRows({file}:{file:ProjectFileLocation}){
 const desktop=desktopProjectFiles();
 const [copyStatus,setCopyStatus]=useState<'copied'|'failed'>();
 const path=file.path;
 const slash=path?Math.max(path.lastIndexOf('/'),path.lastIndexOf('\\')):-1;
 const folder=slash<0?undefined:path?.slice(0,slash===0||slash===2&&path[1]===':'?slash+1:slash);
 const copyPath=async()=>{
  if(!path||!desktop?.copyProjectPath)return;
  try{await desktop.copyProjectPath(path);setCopyStatus('copied');}
  catch{setCopyStatus('failed');}
 };
 return <dl className="preferences-project-file">
  <dt>{tx('文件名')}</dt><dd><span className={file.name?'file-value':'file-value is-placeholder'} title={file.name}>{file.name??tx('尚未保存为文件')}</span></dd>
  <dt>{tx('所在文件夹')}</dt><dd>
   <span className={folder?'file-value':'file-value is-placeholder'} title={folder}>{folder??(file.name?desktop?tx('路径未记录'):tx('网页端无法读取路径'):'—')}</span>
   {path&&desktop?.copyProjectPath&&<button type="button" className="project-copy-path" aria-label={tx('复制完整路径')}
    title={copyStatus==='copied'?tx('已复制路径'):tx('复制完整路径')} onClick={()=>void copyPath()}><Icon name={copyStatus==='copied'?'check':'copy'}/></button>}
  </dd>
  {copyStatus==='failed'&&<dd className="project-copy-status" role="status">{tx('无法复制项目路径')}</dd>}
 </dl>;
}
const projectTimeZones=['Asia/Shanghai','Asia/Bangkok','UTC',...Intl.supportedValuesOf('timeZone').filter(zone=>zone!=='Asia/Shanghai'&&zone!=='Asia/Bangkok')];

function ShadowCheckSettings({sunSettings:value,onSunSettings:onChange}:Pick<Props,'sunSettings'|'onSunSettings'>){
 const [custom,setCustom]=useState(!!value.shadowCheck);
 const [draft,setDraft]=useState<ShadowCheckRule>(value.shadowCheck??{days:'date',date:value.date,start:'08:00',end:'16:00'});
 const [year,setYear]=useState(draft.date.slice(0,4));
 const [zone,setZone]=useState(value.timeZone??'');
 const rule={...draft,date:draft.days==='year'?`${year}-01-01`:draft.date};
 const zoneValid=!zone||validTimeZone(zone);
 const valid=!custom||validShadowCheckRule(rule)&&zoneValid;
 const unchanged=custom===!!value.shadowCheck&&(!custom||(JSON.stringify(rule)===JSON.stringify(value.shadowCheck)&&zone===(value.timeZone??'')));
 return <section className="preferences-project shadow-check-settings" aria-label={tx('阴影校核')}>
  <h3>{tx('阴影校核')}</h3>
  <label>{tx('校核规则')}<select value={custom?'custom':'winter'} onChange={e=>setCustom(e.target.value==='custom')}>
   <option value="winter">{tx('冬至日（中国标准）')}</option><option value="custom">{tx('自定义')}</option>
  </select></label>
  {custom?<>
   <label>{tx('校核日期')}<select value={draft.days} onChange={e=>setDraft({...draft,days:e.target.value==='year'?'year':'date'})}>
    <option value="date">{tx('指定日期')}</option><option value="year">{tx('全年每天')}</option>
   </select></label>
   {draft.days==='year'?<label>{tx('年份')}<UnitInput label={tx('年份')} min={1900} max={2100} step={1} validate={Number.isInteger} value={year} onPreview={setYear} error={tx('请输入 {0}–{1} 的整数',1900,2100)}/></label>:
    <label>{tx('日期')}<input data-1p-ignore type="date" min="1900-01-01" max="2100-12-31" value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>}
   <label>{tx('开始时间')}<input data-1p-ignore className="shadow-check-time" maxLength={5} placeholder="HH:MM" value={draft.start} onChange={e=>setDraft({...draft,start:e.target.value})}/></label>
   <label>{tx('结束时间')}<input data-1p-ignore className="shadow-check-time" maxLength={5} placeholder="HH:MM" value={draft.end} onChange={e=>setDraft({...draft,end:e.target.value})}/></label>
   <label>{tx('项目时区')}<select value={zone} onChange={e=>setZone(e.target.value)}>
    <option value="">{tx('固定 UTC{0}',`${value.utcOffset>=0?'+':''}${value.utcOffset}`)}</option>
    {zone&&!projectTimeZones.includes(zone)&&<option value={zone}>{zone}</option>}
    {projectTimeZones.map(z=><option key={z} value={z}>{z==='Asia/Bangkok'?'Asia/Bangkok · UTC+7':z==='Asia/Shanghai'?'Asia/Shanghai · UTC+8':z}</option>)}
   </select></label>
   {!valid&&<small role="status">{tx('请检查日期、时区及起止时间，结束时间须晚于开始时间。')}</small>}
  </>:<p className="shadow-check-caption">{tx('冬至日 · 09:00–15:00 真太阳时')}</p>}
  <div className="shadow-check-actions"><button disabled={!valid||unchanged} type="button" onClick={()=>onChange({...value,timeZone:custom?zone||undefined:value.timeZone,shadowCheck:custom?rule:undefined})}>{tx('应用阴影规则')}</button></div>
 </section>;
}
export function GlobalSettingsDialog(p:Props){
 const [tab,setTab]=useState(p.initialTab);
 useDialog('.workbench-preferences',true,p.onClose);
 const align=p.defaults.alignEnds??p.legacyAlign;
 const singles=p.defaults.excludeDetachedSingles??p.legacySingles;
 const top=newAnnexTop(p.defaults);
 const updateTop=(patch:Partial<typeof top>)=>p.onDefaults({...p.defaults,annexTop:{...top,...patch}});
 const fields=[
  ['tableRows',tx('连排数量'),'layout-connected-rows',tx('排'),1,MAX_FLAT_TABLE_ROWS,1],
  ['maxColumns',tx('每排最多'),'layout-row-cap',tx('块'),1,100,1],
  ['tilt',tx('组件倾角'),'slope','°',0,60,.1],
  ['gap',tx('左右间距'),'gap-x','m',0,20,.1],
  ['edge',tx('屋面四周间距'),'layout-perimeter','m',0,20,.1],
  ['ridge',tx('屋脊间距'),'layout-ridge','m',0,20,.1],
 ] as const;
 return <div className="project-dialog-backdrop"><section className="workbench-preferences" role="dialog" aria-modal="true" aria-label={tx('全局设置')}>
 <header className="settings-heading"><h2>{tx('设置')}</h2><small className="settings-commit">{tab==='library'?tx('规格修改后需应用'):tab==='advanced'?tx('阴影规则需单独应用'):tx('修改即时生效')}</small><button aria-label={tx('关闭设置')} title={tx('关闭设置')} onClick={p.onClose}><Icon name="close"/></button></header>
 <nav className="preferences-tabs" role="tablist">{([['library',tx('组件库')],['params',tx('默认布置参数')],['project',tx('项目信息')],['advanced',tx('高级设置')]] as const).map(([id,label])=><button role="tab" key={id} aria-selected={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav>
 <div className="settings-body" key={tab} role="tabpanel">
 {tab==='library'&&<ModuleLibraryPanel items={p.moduleItems} usedIds={p.usedModuleIds} onChange={p.onModuleChange}/>}
 {tab==='advanced'&&<>
  {p.alignment&&<div className="preferences-project preferences-plan-fill">
   <label>{tx('布置对齐')} · {p.alignment.roof}
    <select aria-label={tx('布置对齐')} value={p.alignment.value} disabled={p.busy} onChange={e=>p.alignment?.change(e.target.value==='edge'?'edge':'center')}>
     <option value="center">{tx('居中')}</option><option value="edge">{tx('靠边')}</option>
    </select>
   </label>
  </div>}
  <div className="preferences-project preferences-plan-fill"><label>{tx('2D 填充')}<select aria-label={tx('2D 填充')} data-1p-ignore value={p.planFill} onChange={e=>p.onPlanFill(e.currentTarget.value==='opaque'?'opaque':'translucent')}>
   <option value="translucent">{tx('浅色半透明')}</option><option value="opaque">{tx('不透明')}</option>
  </select></label></div>
  <div className="preferences-project preferences-plan-fill">
   <SettingSwitch label={tx('新建屋面输入长宽')} checked={p.roofDimensions} onChange={p.onRoofDimensions}/>
  </div>
  <ShadowCheckSettings sunSettings={p.sunSettings} onSunSettings={p.onSunSettings}/>
 </>}
 {tab==='params'&&<div className="preferences-defaults">
  <h3>{tx('阵列参数')}</h3>
  <div className="preferences-values">{fields.map(([key,label,icon,unit,min,max,step])=><NumberProperty feedback key={key} label={label} textLabel={label} icon={icon} unit={unit} min={min} max={max} step={step}
 value={key==='edge'?p.edge:key==='ridge'?p.ridge:p.defaults[key]} onChange={v=>{if(step===1&&!Number.isInteger(v))return;if(key==='edge')p.onEdge(v);else if(key==='ridge')p.onRidge(v);else p.onDefaults({...p.defaults,[key]:v});}}/>)}
  </div>
  <section className="preferences-annex" aria-label={tx('附属建筑')}>
   <h3 title={tx('仅用于本项目新建的附属建筑')}>{tx('新建附属建筑')}</h3>
   <AnnexTopFields defaults top={top} onChange={updateTop}/>
  </section>
  <details className="preferences-rules">
   <summary>{tx('自动布置规则')}</summary>
   <SettingSwitch label={tx('多排两端对齐')} checked={align} onChange={alignEnds=>p.onDefaults({...p.defaults,alignEnds})}
    hint={tx('连排遇遮挡时整列退让，不保留突出单排。')}/>
   <SettingSwitch label={tx('排除孤立单块')} checked={singles} onChange={excludeDetachedSingles=>p.onDefaults({...p.defaults,excludeDetachedSingles})}
    hint={tx('仅保留与其他组件相邻的单块，按组件缝隙另加 5 mm 判断。')}/>
  </details>
 </div>}
 {tab==='project'&&<div className="preferences-project">
 <label>{tx('项目名称')}<input className="project-name" title={p.name} data-1p-ignore value={p.name} onChange={e=>p.onName(e.target.value)} onBlur={()=>p.onName(p.name.trim()||tx('未命名项目'))}/></label>
 <label>{tx('项目地址')}<input data-1p-ignore value={p.address} onChange={e=>p.onAddress(e.target.value)}/></label>
 <Coordinates key={[p.sunSettings.longitude,p.sunSettings.latitude,p.sunSettings.coordinateSource].join('/')} sunSettings={p.sunSettings} onSunSettings={p.onSunSettings}/>
 {p.base&&!p.base.blank&&<div className="preferences-calibrate"><span>{tx('图纸与方向')}</span><button disabled={p.busy} onClick={p.onScale}>{tx('重新标定')}</button></div>}
 <details className="preferences-rules project-file-details">
  <summary>{tx('文件信息')}</summary>
  <ProjectFileRows key={p.file.path??p.file.name} file={p.file}/>
 </details>
 </div>}</div></section></div>;
}
