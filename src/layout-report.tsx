import {createPortal} from 'react-dom';
import {Fragment,type ReactNode} from 'react';
import {footprintArea,signedArea} from './polygon';
import {panelOrientation,projectStatistics} from './project-statistics';
import {defaultModule,type PVArray} from './domain';
import {canopyAreaOnRoof,roofCanopyName} from './roof-canopy';
import {reportedRoof,type RoofDesign} from './roof-project';
import {Icon} from './workbench-ui';
import {useDialog} from './use-dialog';
import {tx} from './i18n';
import './layout-report.css';

type Metrics={count:number;capacity:number;area:number;moduleArea:number};
type RegionMetrics=Metrics&{extra:ReactNode};
type Row=RegionMetrics&{id:string;name:string;type:string;carport:boolean;canopy:boolean;details:{name:string;metrics:RegionMetrics}[]};
export type LayoutReportFormat={
 title:string;className:string;moduleAreaLabel:string;moduleAreaFactor:(a:PVArray)=>number;
 summaryColumn:{label:string;unit:string;value:(m:Metrics)=>string};
 detailColumn:{label:string;className:string;value:(roof:RoofDesign,arrays:PVArray[])=>ReactNode};
 note:string;
};

function summarize(rows:Row[]):Metrics{
 return rows.reduce((total,row)=>({
  count:total.count+row.count,capacity:total.capacity+row.capacity,
  area:total.area+row.area,moduleArea:total.moduleArea+row.moduleArea,
 }),{count:0,capacity:0,area:0,moduleArea:0});
}

export function LayoutReport({name,roofs,pending,onClose,reportFormat,nextStep,review}:{review?:{regions:Pick<RoofDesign,"id">[];open:(id:string)=>void};nextStep?:ReactNode;name:string;roofs:RoofDesign[];pending:string[];onClose:()=>void;reportFormat?:LayoutReportFormat}){
 useDialog('.layout-report-dialog',true,onClose);
 const activeRoofs=roofs.filter(r=>!r.shadingOnly).map(reportedRoof);
 const regionMetrics=(roof:RoofDesign,arrays:PVArray[],area:number):RegionMetrics=>{
  let count=0,capacity=0,moduleArea=0;
  for(const a of arrays){
   const module=a.module??defaultModule,quantity=a.rows*a.columns;
   count+=quantity;capacity+=quantity*module.power/1000;
   moduleArea+=quantity*module.width*module.length*(reportFormat?.moduleAreaFactor(a)??panelOrientation(a).projection);
  }
  return {count,capacity,area,moduleArea,extra:reportFormat?.detailColumn.value(roof,arrays)};
 };
 const rows=projectStatistics(activeRoofs).regions.map((r,i):Row=>{
  const roof=activeRoofs[i],area=footprintArea(roof.roof);
  const metrics=(id:string|undefined,area:number)=>regionMetrics(roof,roof.arrays.filter(a=>a.canopyZoneId===id),area);
  const zones=roof.canopyZones?.map((zone,i)=>({
   name:roofCanopyName(i),metrics:metrics(zone.id,Math.abs(signedArea(zone.outline))),
   areaOnRoof:canopyAreaOnRoof(zone,roof.roof),
  }))??[];
  const remaining=Math.max(0,area-zones.reduce((sum,z)=>sum+z.areaOnRoof,0));
  const regionArea=remaining+zones.reduce((sum,z)=>sum+z.metrics.area,0);
  return {id:r.id,name:r.name,type:r.type,carport:r.isCarport,canopy:r.isCanopy,
   ...regionMetrics(roof,roof.arrays,regionArea),details:zones.length?[{name:tx('常规布置'),metrics:metrics(undefined,remaining)},...zones]:[]};
 });
 const groups=[
  {label:tx('屋面小计'),rows:rows.filter(r=>!r.carport)},
  {label:tx('车棚小计'),rows:rows.filter(r=>r.carport&&!r.canopy)},
  {label:tx('光伏棚小计'),rows:rows.filter(r=>r.canopy)},
 ].filter(g=>g.rows.length);
 const total=summarize(rows);
 const columns=[
  {key:'count',label:tx('组件数量'),unit:tx('块')},
  {key:'capacity',label:tx('装机量'),unit:'kWp'},
  {key:'area',label:tx('区域面积'),unit:'m²'},
  {key:'moduleArea',label:reportFormat?.moduleAreaLabel??tx('组件投影面积'),unit:'m²'},
 ] as const;
 const summary=reportFormat?.summaryColumn, detail=reportFormat?.detailColumn;
 const format=(value:Metrics,key:keyof Metrics)=>key==='count'?String(value.count):value[key].toFixed(2);
 const cells=(value:Metrics,extra?:ReactNode)=><>
  {columns.map(c=><td key={c.key}>{format(value,c.key)}</td>)}
  {summary&&<td>{summary.value(value)}</td>}
  {detail&&<td className={detail.className}>{extra??'—'}</td>}
 </>;
 return createPortal(<div className="layout-report-backdrop" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section className={['layout-report-dialog',reportFormat?.className].filter(Boolean).join(' ')} role="dialog" aria-modal="true" aria-labelledby="layout-report-title">
   <div className="layout-report-actions">
    {rows.length>0&&<button type="button" className="icon-button" title={tx('打印或另存为 PDF')} aria-label={tx('打印或另存为 PDF')} onClick={()=>window.print()}><Icon name="printer"/><span>{tx('打印或另存为 PDF')}</span></button>}
    <button type="button" className="icon-button" aria-label={tx('关闭报告')} title={tx('关闭报告')} onClick={onClose}><Icon name="close"/></button>
   </div>
   <article className="layout-report-sheet">
    <h1 id="layout-report-title">{reportFormat?.title??tx('光伏布置报告')}</h1>
    {nextStep??(!rows.length&&<p>{tx('暂无区域')}</p>)}
    {rows.length>0&&<>
    <div className="layout-report-meta"><span>{name}</span>
     {total.count>0&&pending.length>0&&<span role="status" title={pending.join('、')}>{tx('{0} 个区域待更新 · 按上次布置统计',pending.length)}</span>}
    </div>
    <h2>{tx('项目总计')}</h2>
    <dl className="layout-report-totals">{columns.map(c=><div key={c.key}><dt>{c.label}</dt><dd>{format(total,c.key)} <small>{c.unit}</small></dd></div>)}{summary&&<div><dt>{summary.label}</dt><dd>{summary.value(total)} <small>{summary.unit}</small></dd></div>}</dl>
    <h2>{tx('区域明细')}</h2>
    <div className="layout-report-table"><table>
     <thead><tr><th scope="col">{tx('区域名称')}</th>{columns.map(c=><th scope="col" key={c.key}>{c.label}<small>{c.unit}</small></th>)}{summary&&<th scope="col">{summary.label}<small>{summary.unit}</small></th>}{detail&&<th scope="col">{detail.label}</th>}</tr></thead>
     {groups.map(group=><tbody key={group.label}>
      {groups.length>1&&<tr className="layout-report-subtotal"><th scope="row">{group.label}</th>{cells(summarize(group.rows))}</tr>}
      {group.rows.map(r=><Fragment key={r.id}><tr><th scope="row">{r.name}<small>{r.type}{!r.count?tx(' · 未布置'):pending.includes(r.name)?tx(' · 上次布置'):''}</small>{review?.regions.some(item=>item.id===r.id)&&<button type="button" className="report-review" onClick={()=>review.open(r.id)}>{tx('去布置')}</button>}</th>{cells(r,r.extra)}</tr>
       {r.details.map(item=><tr className="layout-report-detail" key={item.name}><th scope="row">{item.name}</th>{cells(item.metrics,item.metrics.extra)}</tr>)}
      </Fragment>)}
     </tbody>)}
    </table></div>
    {reportFormat&&<p className="layout-report-area-note">{reportFormat.note}</p>}
    </>}
   </article>
  </section>
 </div>,document.body);
}
