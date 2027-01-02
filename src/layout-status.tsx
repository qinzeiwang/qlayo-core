import {emptyLayoutHint} from './empty-layout';
import {useId,useState} from 'react';
import {defaultModule,type Issue,type Params} from './domain';
import {ignoresShadows,locationNote} from './location-presets';
import {geographicYaw,lastLayout,totals,type RoofDesign} from './roof-project';
import {recommendedGap} from './solar';
import {layoutShadowRays,shadowCheckLabel} from './shadow-check';
import type {SunSettings} from './sun-position';
import {Icon} from './workbench-ui';
import {tx} from './i18n';
type Props={
 active:RoofDesign;arrays:Params[];sunSettings:SunSettings;issues:Issue[];
 onLocate:(issue:Issue)=>void;disabled:boolean;busy:boolean;error?:string;
 needsOutline:boolean;layoutStale:boolean;count:number;capacity:number;
 /** Unfinished shadow check: shown in this line instead of a banner at the top. */
 shadow?:{title:string;text:string};
};
/** Connected rows packed closer than the configured check spacing. */
const shortSpacing=(a:Params,active:RoofDesign,latitude:number)=>{
 const module=a.module??defaultModule;
 const custom=active.layoutOptions.shadowWindow?layoutShadowRays(active.layoutOptions):undefined;
 return a.connectedRows&&(a.rowGap??0)<recommendedGap(a.rows*(a.portrait?module.length:module.width)+(a.rows-1)*module.gap,a.tilt,a.azimuth-geographicYaw(active)*180/Math.PI,latitude,custom);
};
export function LayoutStatus({active,arrays,sunSettings,issues,needsOutline,layoutStale,count,capacity,shadow,onLocate,disabled,busy,error}:Props){
 const noShadows=!!active.manualLayout||ignoresShadows(sunSettings);
 const [open,setOpen]=useState(false);
 const detailsId=useId();
 const prior=layoutStale&&lastLayout(active);
 if(prior)({count,capacity}=totals([{...active,arrays:prior}]));
 const stale=layoutStale&&count>0;
 const empty=!count&&!layoutStale&&!active.manualLayout&&emptyLayoutHint(active.emptyReason);
 const state=needsOutline?'outline':busy?'busy':error?'error':stale?'pending':issues.length?'blocked':
  active.manualLayout?'manual':empty||shadow?'warning':!count?'idle':'ok';
 const title={
  outline:tx('请先标定并圈屋面'),busy:tx('正在布置'),error:tx('排布失败'),pending:tx('待更新'),
  blocked:tx('{0} 项占地冲突',issues.length),idle:layoutStale?tx('待自动布置'):tx('未布置组件'),
  manual:tx('手动布置 · 未校核'),warning:empty?tx('未排入组件'):shadow?.title,ok:tx('已完成'),
 }[state];
 const locate=state==='blocked';
 const toggle=()=>setOpen(v=>!v);
 const action=locate?tx('定位冲突'):open?tx('收起'):state==='ok'?tx('无占地冲突'):state==='warning'?tx('查看原因'):tx('展开');
 const icon=state==='ok'?'check':state==='error'||locate?'close':state==='warning'||state==='manual'?'alert':
  state==='pending'||busy?'refresh':'info';
 return <div className="layout-feedback">
  <div className={'layout-signal is-'+state}>
   <button type="button" className="signal-title" onClick={toggle} aria-expanded={open} aria-controls={detailsId}>
    <Icon name={icon}/><strong aria-live="polite">{title}</strong>
   </button>
   <button type="button" className="signal-action" disabled={disabled&&locate}
    aria-expanded={locate?undefined:open} aria-controls={locate?undefined:detailsId}
    onClick={locate?()=>{setOpen(true);onLocate(issues[0]);}:toggle}>
    {action}<Icon name={locate?'next':'chevron'}/>
   </button>
  </div>
  <div className="layout-capacity"><span>{count>0&&(stale||error)?tx('上次布置'):tx('当前区域')}</span>
   <span className="layout-count">{count} {tx('块 ·')}</span> <strong>{capacity.toFixed(1)} kWp</strong>
  </div>
  {empty&&state==='warning'&&<p className="empty-layout-hint" role="status">{empty}</p>}
  {error&&!busy&&<p className="layout-message validation-error" role="alert">{error}</p>}
  <div id={detailsId} className="layout-checks" hidden={!open}>
   {open&&<>
    {shadow&&<p className="spacing-warning">{shadow.title}：{shadow.text}</p>}
    {issues.map((issue,index)=><button type="button" key={index} disabled={disabled}
     onClick={()=>onLocate(issue)}><Icon name="place-pin"/>{issue.text}</button>)}
    <p>{locationNote(sunSettings)}</p>
    {!noShadows&&<p>{shadowCheckLabel(sunSettings)}</p>}
    <p>{active.manualLayout?tx('手动布置不进行布置校核'):noShadows?tx('屋面边界、阵列、障碍物实体及禁布区校核；未校核阴影'):tx('屋面边界、阵列、障碍物及阴影禁布区校核')}</p>
    {!noShadows&&arrays.some(a=>shortSpacing(a,active,sunSettings.latitude)) && <p className="spacing-warning">{tx('部分阵列采用缩短间距，请在三维查看遮挡。')}</p>}
   </>}
  </div>
 </div>;
}
