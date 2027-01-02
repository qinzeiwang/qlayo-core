import {SegmentedControl,Segment} from './segmented-control';
import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Icon} from './workbench-ui';
import {AlignMenuButton} from './canvas-selection';
import {UnitBox} from './unit-input';
import {AngleInput} from './angle-input';
import type {AlignEdge} from './area-tools';
import type {LayoutImageOptions,LayoutImageOrientation,LayoutImageScope,Mode} from './domain';
import type {MeasureTool} from './measure';
import './viewport-tools.css';
import {tx} from './i18n';
const isMac=typeof navigator!=='undefined'&&/Mac|iPhone|iPad|iPod/i.test(navigator.platform||navigator.userAgent);
type Props={
 drawing?:boolean;
 /** Phones: hide the tools that change the project (sun time and photo match). */
 viewOnly?:boolean;
 mode:Mode;navigationMode:'select'|'pan';running:boolean;
 /** 3D eye-level view (standing under the canopy). */
 eyeLevel:boolean;onToggleEyeLevel?:()=>void;
 displayOpen:boolean;sunOpen:boolean;
 showPlanShade:boolean;onTogglePlanShade:()=>void;
 /** Buttons of the loaded modules. */
 tools:ViewportTool[];
 onTop:()=>void;on3d:()=>void;onSelectMode:()=>void;onTogglePan:()=>void;onFit:()=>void;
 viewRotation?:number;horizonActive?:boolean;onViewRotation?:(deg:number)=>void;onToggleHorizon?:()=>void;onResetRotation?:()=>void;
 onDownload:(options:LayoutImageOptions)=>void;downloadDisabled:boolean;
 downloadSiteId?:string;downloadHasBase:boolean;downloadBaseVisible:boolean;downloadGridVisible:boolean;
 underlayHidden?:boolean;onToggleUnderlay?:()=>void;
 onToggleDisplay?:()=>void;onToggleSun:()=>void;
 /** 2D measuring: the tool in use, how many measurements are shown, and their buttons. */
 measureTool:MeasureTool|null;measureCount:number;onMeasure:(tool:MeasureTool)=>void;onClearMeasures:()=>void;
 /** 2D: line up the picked areas (grey until two or more are picked). */
 align?:{count:number;keyName:string;onAlign:(edge:AlignEdge)=>void};
};
export type ViewportTool={key:string;icon:string;label:string;tooltip:string;disabled:boolean;leading?:boolean;onClick:()=>void};
const toolButton=(t:ViewportTool)=><button key={t.key} className="icon-button" aria-label={t.label} data-tooltip={t.tooltip} disabled={t.disabled} onClick={t.onClick}><Icon name={t.icon}/></button>;
/** Centered floating tools for canvas viewing, measuring, and add-ons. */
export function ViewportTools(p:Props){
 const toolbar=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const element=toolbar.current,viewport=element?.closest<HTMLElement>('.viewport');
  if(!element||!viewport)return;
  const update=()=>viewport.style.setProperty('--canvas-toolbar-height',`${element.offsetHeight}px`);
  const observer=new ResizeObserver(update);
  observer.observe(element);
  update();
  return()=>{observer.disconnect();viewport.style.removeProperty('--canvas-toolbar-height');};
 },[]);
 return <div ref={toolbar} className="viewport-tools canvas-island" role="toolbar" aria-label={tx('画布工具')}>
  <SegmentedControl size="tool" className="island-seg" label={tx('视角')}>
   <Segment data-tooltip={tx('俯视布置')} aria-label={tx('俯视布置')} selected={p.mode === "top"} disabled={p.drawing} onClick={p.onTop}>2D</Segment>
   <Segment data-tooltip={tx('三维查看')} aria-label={tx('三维查看')} selected={p.mode === "3d"} disabled={p.drawing} onClick={p.on3d}>3D</Segment>
  </SegmentedControl>
  <div className="canvas-tool-group" role="group" aria-label={tx('画布导航')}>
   {p.mode==='3d'&&p.onToggleEyeLevel&&<button className={`icon-button ${p.eyeLevel?'active':''}`} data-tooltip={tx('人视角：站在地面看')} aria-label={tx('人视角')} aria-pressed={p.eyeLevel} disabled={p.running} onClick={p.onToggleEyeLevel}><Icon name="walk"/></button>}
   {p.mode==='top'&&<button className={`icon-button ${!p.drawing&&p.navigationMode==='select'&&!p.measureTool?'active':''}`} data-tooltip={tx('选择与移动')} aria-label={tx('选择与移动')} aria-pressed={!p.drawing&&p.navigationMode==='select'&&!p.measureTool} disabled={p.running||p.drawing} onClick={p.onSelectMode}><Icon name="pointer"/></button>}
   <button className={`icon-button ${p.navigationMode==='pan'?'active':''}`} data-tooltip={tx('平移画布')} aria-label={tx('平移画布')} aria-pressed={p.navigationMode==='pan'} disabled={p.running} onClick={p.onTogglePan}><Icon name="pan"/></button>
   <button className="icon-button" data-tooltip={tx('适应窗口')} aria-label={tx('适应窗口')} disabled={p.running} onClick={p.onFit}><Icon name="frame" /></button>
   {p.mode==='top'&&!p.viewOnly&&(p.onViewRotation||p.onToggleHorizon)&&<CanvasRotateMenu viewRotation={p.viewRotation??0} horizonActive={!!p.horizonActive} disabled={p.running||(!!p.drawing&&!p.horizonActive)} onViewRotation={p.onViewRotation} onToggleHorizon={p.onToggleHorizon} onResetRotation={p.onResetRotation}/>}
  </div>
  {p.mode==='top'&&<div className="canvas-tool-group" role="group" aria-label={tx('对齐与测量')}>
   {p.align&&<AlignMenuButton className="icon-button" count={p.align.count} keyName={p.align.keyName} disabled={p.running||p.drawing} onAlign={p.align.onAlign}/>}
   <button className={`icon-button ${p.measureTool==='distance'?'active':''}`} data-tooltip={tx('测距离')} aria-label={tx('测距离')} aria-pressed={p.measureTool==='distance'} disabled={p.running||p.drawing} onClick={()=>p.onMeasure('distance')}><Icon name="ruler"/></button>
   <button className={`icon-button ${p.measureTool==='area'?'active':''}`} data-tooltip={tx('测面积')} aria-label={tx('测面积')} aria-pressed={p.measureTool==='area'} disabled={p.running||p.drawing} onClick={()=>p.onMeasure('area')}><Icon name="measure-area"/></button>
   {p.measureCount>0&&<button className="icon-button" data-tooltip={tx('清除测量')} aria-label={tx('清除测量')} disabled={p.drawing} onClick={p.onClearMeasures}><Icon name="eraser"/></button>}
  </div>}
  {(p.onToggleDisplay||!p.viewOnly)&&<div className="canvas-tool-group" role="group" aria-label={tx('显示与阴影')}>
   {p.mode==='top'&&!p.viewOnly&&p.onToggleUnderlay&&<button type="button" className="icon-button"
    data-tooltip={p.underlayHidden?tx('显示全部底图'):tx('隐藏全部底图')} aria-label={p.underlayHidden?tx('显示全部底图'):tx('隐藏全部底图')}
    onClick={p.onToggleUnderlay}><Icon name={p.underlayHidden?'eye-off':'eye'}/></button>}
   {p.onToggleDisplay&&<button className={`icon-button ${p.displayOpen?'active':''}`} data-display-trigger data-tooltip={tx('显示设置')} aria-label={tx('显示设置')} aria-expanded={p.displayOpen} disabled={p.drawing} onClick={p.onToggleDisplay}><Icon name="layers"/></button>}
   {p.mode==='top'&&!p.viewOnly&&<button type="button" className={`icon-button ${p.showPlanShade?'active':''}`}
    aria-label={tx('阴影区域')} aria-pressed={p.showPlanShade} disabled={p.drawing}
    data-tooltip={p.showPlanShade?tx('隐藏阴影区域'):tx('显示阴影区域（校核时段参考投影）')} onClick={p.onTogglePlanShade}><Icon name="sun"/></button>}
   {!p.viewOnly&&p.mode==='3d'&&<button className={`icon-button ${p.sunOpen?'active':''}`} data-display-trigger data-tooltip={tx('日照与阴影')} aria-label={tx('日照与阴影')} aria-expanded={p.sunOpen} disabled={p.drawing} onClick={p.onToggleSun}><Icon name="sun"/></button>}
  </div>}
  <div className="canvas-tool-group" role="group" aria-label={tx('分析与输出')}>
   {!p.viewOnly&&[...p.tools].sort((a,b)=>Number(!!b.leading)-Number(!!a.leading)).map(t=>toolButton({...t,disabled:t.disabled||!!p.drawing}))}
   <LayoutImageMenu mode={p.mode} viewRotation={p.viewRotation??0} disabled={!!p.drawing||p.running||p.downloadDisabled} siteId={p.downloadSiteId} hasBase={p.downloadHasBase} baseVisible={p.downloadBaseVisible} gridVisible={p.downloadGridVisible} onDownload={p.onDownload}/>
  </div>
 </div>;
}

function normalizeAngle(deg:number){
 let v=((deg+180)%360+360)%360-180;
 if(Math.abs(v)<.05)v=0;
 return Number(v.toFixed(2));
}

function CanvasRotateMenu({viewRotation,horizonActive,disabled,onViewRotation,onToggleHorizon,onResetRotation}:{
 viewRotation:number;horizonActive:boolean;disabled:boolean;onViewRotation?:(deg:number)=>void;onToggleHorizon?:()=>void;onResetRotation?:()=>void;
}){
 const [open,setOpen]=useState(false);
 const anchor=useRef<HTMLDivElement>(null);
 const panel=useRef<HTMLElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const panelId=useId();
 useEffect(()=>{if(disabled||horizonActive)setOpen(false);},[disabled,horizonActive]);
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{
   if(event.target instanceof Node&&!anchor.current?.contains(event.target)&&!panel.current?.contains(event.target)){
    const focused=document.activeElement;
    if(focused instanceof HTMLElement&&panel.current?.contains(focused))focused.blur();
    setOpen(false);
   }
  };
  const escape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape')return;
   if(event.target instanceof HTMLInputElement&&panel.current?.contains(event.target))return;
   event.preventDefault();
   event.stopImmediatePropagation();
   setOpen(false);
   requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));
  };
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('keydown',escape,true);
  return()=>{
   document.removeEventListener('pointerdown',outside,true);
   document.removeEventListener('keydown',escape,true);
  };
 },[open]);
 const rotated=Math.abs(viewRotation)>.05;
 const viewport=open?anchor.current?.closest('.viewport'):null;
 function close(){
  setOpen(false);
  trigger.current?.focus({preventScroll:true});
 }
 return <div className="layout-image-anchor" ref={anchor}>
  <button ref={trigger} className={`icon-button${open||horizonActive||rotated?' active':''}`} type="button"
   aria-label={tx('旋转画布')} data-tooltip={horizonActive?tx('退出标定水平'):tx('旋转画布')}
   aria-haspopup="dialog" aria-controls={open?panelId:undefined} aria-expanded={open} disabled={disabled}
   onClick={()=>{
    if(horizonActive){onToggleHorizon?.();return;}
    setOpen(v=>!v);
   }}><Icon name="level-view"/></button>
  {viewport&&createPortal(<section ref={panel} className="image-overlay-panel canvas-rotate-menu" id={panelId} role="dialog" aria-label={tx('旋转画布')}>
   <header><strong>{tx('旋转画布')}</strong><button className="icon-button" type="button" aria-label={tx('关闭')} onClick={close}><Icon name="close"/></button></header>
   <label className="canvas-rotate-field">
    <span>{tx('旋转角度')}</span>
    <span className="canvas-rotate-input unit-field"><UnitBox unit="°">
     <AngleInput label={tx('画布旋转角度 °')} value={viewRotation} onCommit={n=>onViewRotation?.(normalizeAngle(n))} onEnter={close}/>
    </UnitBox></span>
   </label>
   <div className="canvas-rotate-actions">
    {onToggleHorizon&&<button type="button" className="canvas-rotate-action" onClick={()=>{setOpen(false);onToggleHorizon();}}><Icon name="horizon-pick"/><span>{tx('图上标定水平')}</span></button>}
    <button type="button" className="canvas-rotate-action" disabled={!rotated} onClick={()=>{if(onResetRotation)onResetRotation();else onViewRotation?.(0);close();}}><Icon name="reset"/><span>{tx('恢复正北')}</span></button>
   </div>
  </section>,viewport)}
 </div>;
}

function LayoutImageMenu({mode,viewRotation,disabled,siteId,hasBase,baseVisible,gridVisible,onDownload}:{
 mode:Mode;viewRotation:number;disabled:boolean;siteId?:string;hasBase:boolean;baseVisible:boolean;gridVisible:boolean;onDownload:(options:LayoutImageOptions)=>void;
}){
 const [open,setOpen]=useState(false);
 const [scope,setScope]=useState<LayoutImageScope>('fit');
 const [orientation,setOrientation]=useState<LayoutImageOrientation>('north');
 const [includeBase,setIncludeBase]=useState(false);
 const [includeLabels,setIncludeLabels]=useState(true);
 const [includeGrid,setIncludeGrid]=useState(true);
 const anchor=useRef<HTMLDivElement>(null);
 const panel=useRef<HTMLElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const panelId=useId();
 useEffect(()=>setOpen(false),[mode,disabled]);
 useEffect(()=>{
  if(!open)return;
  const outside=(event:PointerEvent)=>{
   if(event.target instanceof Node&&!anchor.current?.contains(event.target)&&!panel.current?.contains(event.target))setOpen(false);
  };
  const escape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape')return;
   event.preventDefault();
   event.stopImmediatePropagation();
   setOpen(false);
   trigger.current?.focus({preventScroll:true});
  };
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('keydown',escape,true);
  return()=>{
   document.removeEventListener('pointerdown',outside,true);
   document.removeEventListener('keydown',escape,true);
  };
 },[open]);
 const top=mode==='top';
 const selectedScope=scope==='site'&&(!top||!siteId)?'fit':scope;
 const viewport=open?anchor.current?.closest('.viewport'):null;
 function close(){
  setOpen(false);
  trigger.current?.focus({preventScroll:true});
 }
 function download(){
  close();
  onDownload({scope:selectedScope,siteId:selectedScope==='site'?siteId:undefined,includeBase:top&&hasBase&&includeBase,includeLabels:top&&includeLabels,includeGrid,orientation:top?orientation:'north'});
 }
 const rotated=Math.abs(viewRotation)>.05;
 return <div className="layout-image-anchor" ref={anchor}>
  <button ref={trigger} className={'icon-button'+(open?' active':'')} type="button" aria-label={tx('下载图片')} data-tooltip={tx('下载图片')} aria-haspopup="dialog" aria-controls={open?panelId:undefined} aria-expanded={open} disabled={disabled}
   onClick={()=>{if(!open){setScope('fit');setOrientation('north');setIncludeBase(baseVisible);setIncludeLabels(true);setIncludeGrid(gridVisible);}setOpen(v=>!v);}}><Icon name="capture-layout"/></button>
  {viewport&&createPortal(<section ref={panel} className="image-overlay-panel layout-image-menu" id={panelId} role="dialog" aria-label={tx('下载图片')}>
   <header><strong>{tx('下载图片')}</strong><button className="icon-button" type="button" aria-label={tx('关闭')} onClick={close}><Icon name="close"/></button></header>
   <SegmentedControl size="fill" className="layout-image-scope" label={tx('导出范围')}>
    <Segment selected={selectedScope==='fit'} onClick={()=>setScope('fit')}>{tx('适应窗口')}</Segment>
    <Segment selected={selectedScope==='screen'} onClick={()=>setScope('screen')}>{tx('当前屏幕')}</Segment>
    {top&&<Segment selected={selectedScope==='site'} disabled={!siteId} onClick={()=>setScope('site')}>{tx('当前屋面')}</Segment>}
   </SegmentedControl>
   {top&&<SegmentedControl size="wide" className="layout-image-scope" label={tx('导出方向')}>
    <Segment selected={orientation==='north'} onClick={()=>setOrientation('north')}>{tx('按正北方向')}</Segment>
    <Segment selected={orientation==='current'} disabled={!rotated} onClick={()=>setOrientation('current')}>{tx('按当前视角')}</Segment>
   </SegmentedControl>}
   <div className="layout-image-options">
    {top&&<>
    <label>{tx('包含底图')}<input type="checkbox" checked={includeBase&&hasBase} disabled={!hasBase} onChange={e=>setIncludeBase(e.target.checked)}/></label>
    <label>{tx('包含屋面标签')}<input type="checkbox" checked={includeLabels} onChange={e=>setIncludeLabels(e.target.checked)}/></label>
    </>}
    <label>{tx('包含网格')}<input type="checkbox" checked={includeGrid} onChange={e=>setIncludeGrid(e.target.checked)}/></label>
   </div>
   <button className="layout-image-submit" type="button" onClick={download}>{tx('下载 PNG')}</button>
  </section>,viewport)}
 </div>;
}

export function CanvasOverview({total,regionCount,pending}:{pending?:boolean;total:{count:number;capacity:number};regionCount:number}){
 return <div className="kpi-pill" title={(pending?tx('全项目 · 含待更新区域上次布置'):tx('总装机量'))+' · '+regionCount+' '+tx('个区域')}>
   <span className="kpi-scope">{pending?tx('待更新'):tx('全项目')}</span>
   <span className="kpi-item"><strong>{total.capacity.toFixed(1)}</strong><span>kWp</span></span>
   <span className="kpi-sep" aria-hidden="true"/>
   <span className="kpi-item"><strong>{total.count}</strong><span>{tx('块')}</span></span>
 </div>;
}

export function CanvasHistory({history,disabled}:{history:{undo:()=>void;redo:()=>void;canUndo:boolean;canRedo:boolean};disabled:boolean}){
 return <div className="history-pill history-actions">
   <button className="icon-button" data-tooltip={isMac?`${tx('撤销')} · ⌘Z`:tx('撤销 · Ctrl+Z')} aria-label={tx('撤销')} disabled={!history.canUndo||disabled} onClick={history.undo}><Icon name="reset"/></button>
   <button className="icon-button" data-tooltip={isMac?`${tx('重做')} · ⇧⌘Z`:tx('重做 · Ctrl+Shift+Z')} aria-label={tx('重做')} disabled={!history.canRedo||disabled} onClick={history.redo}><Icon name="redo"/></button>
 </div>;
}
