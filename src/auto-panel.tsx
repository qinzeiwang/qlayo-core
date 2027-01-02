import {defaultRaised,raisedSides} from './raised-gable';
import {SegmentedControl,Segment,BinaryChoice} from './segmented-control';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Icon} from './workbench-ui';
import {layoutAzimuth,normalizeAzimuth,resolvedRoofEdge,roofEdgeAzimuth,tableSpacing,type LayoutOptions} from './auto-layout';
import {NumberProperty} from './number-property';
import {AngleInput} from './angle-input';
import {tx} from './i18n';
import {DEFAULT_FRONT_HEIGHT} from './domain';
import {MAX_FLAT_TABLE_ROWS} from './project-limits';
import type {Footprint} from './polygon';

type Props={
 roofId?:string;
 options:LayoutOptions;
 roof:Footprint;
 onChange:(value:LayoutOptions)=>void;
 disabled:boolean;
 edge:number;
 ridgeEdge:number;
 onEdge:(value:number)=>void;
 onRidgeEdge:(value:number)=>void;
 limitSettings?:ReactNode;
 extraSettings?:ReactNode;
 revealExtra?:string;
 onManualLayout?:()=>void;
};

function TableRows({rows,pitched,onChange}:{rows:number;pitched:boolean;onChange:(n:number)=>void}){
 const [draft,setDraft]=useState<string>();
 const root=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const input=useRef<HTMLInputElement>(null);
 const open=draft!==undefined,custom=rows>4,max=pitched?6:MAX_FLAT_TABLE_ROWS;
 const valid=open&&/^\d+$/.test(draft)&&Number(draft)>=5&&Number(draft)<=max;
 const label=tx('自定义连排数量（5–{0}）',max);
 useEffect(()=>{
  if(!open)return;
  input.current?.select();
  const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setDraft(undefined);};
  document.addEventListener('pointerdown',outside,true);
  return ()=>document.removeEventListener('pointerdown',outside,true);
 },[open]);
 function close(){
  setDraft(undefined);
  trigger.current?.focus({preventScroll:true});
 }
 return <SegmentedControl size="wide" ref={root} className="layout-row-segments" label={tx('同一斜面连排数')}
  onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))setDraft(undefined);}}
  onKeyDown={e=>{if(open&&e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}}}>
  {[1,2,3,4].map(n=><Segment key={n} aria-label={tx('{0} 排',n)}
   selected={rows===n} onClick={()=>{setDraft(undefined);onChange(n);}}>{n}</Segment>)}
  <Segment ref={trigger} className="row-more" aria-expanded={open} selected={custom}
   aria-label={custom?tx('{0} 排',rows):tx('更多排数')} title={label}
   onClick={()=>setDraft(open?undefined:String(custom?rows:5))}>{custom?rows:tx('更多')}<Icon name="chevron"/></Segment>
  {open&&<form className="row-count-form" onSubmit={e=>{
   e.preventDefault();
   if(valid){onChange(Number(draft));close();}
  }}>
   <input data-1p-ignore="true" ref={input} type="number" min={5} max={max} step={1} inputMode="numeric" aria-label={label} title={label}
    placeholder={'5–'+max} aria-invalid={!valid} value={draft} onChange={e=>setDraft(e.currentTarget.value)}/>
   <button type="submit" disabled={!valid}>{tx('确认')}</button>
  </form>}
 </SegmentedControl>;
}

function LayoutMode({label,checked,onToggle}:{label:string;checked:boolean;onToggle:()=>void}){
 return <BinaryChoice size="inline" label={label} labels={[tx('自动'),tx('手动')]} first={!checked} onChange={onToggle}/>;
}

function Field({icon,label,mode,compact=false,children}:{icon:string;label:string;mode?:ReactNode;compact?:boolean;children:ReactNode}){
 return <div className={'layout-field'+(mode?' has-mode':'')+(compact?' has-compact-value':'')}>
  <span className="layout-field-label"><Icon name={icon}/><span>{label}</span></span>
  {mode}{mode?<div className="layout-mode-value">{children}</div>:children}
 </div>;
}

export function AutoPanel({roofId,options,roof,onChange,disabled,edge,ridgeEdge,onEdge,onRidgeEdge,limitSettings,extraSettings,revealExtra,onManualLayout}:Props){
 const more=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{if(revealExtra&&more.current)more.current.open=true;},[revealExtra]);
 if(options.carport)return null;
 const lightweight=options.module?.kind==='lightweight';
 const rows=options.tableRows??1;
 const azimuth=layoutAzimuth(options,roof);
 const manualAzimuth=options.azimuthMode==='manual';
 const eligible=options.pitch?.kind==='gable'&&!options.pitch.spans&&!lightweight;
 const raised=eligible?options.raisedGable:undefined;
 const pair=(label:string,icon:string,a:string,b:string,second:boolean,set:(v:boolean)=>void)=><Field icon={icon} label={label}>
  <BinaryChoice size="wide" label={label} labels={[a,b]} first={!second} onChange={first=>set(!first)}/>
 </Field>;
 let gaps:string[]=[],problem='',gapNote='';
 if(raised){
  try{
   const {facing,back}=raisedSides(options);
   gaps=[facing,back].map(s=>Number.isFinite(s.recommended)?s.recommended.toFixed(2):'—');
   if(!Number.isFinite(back.recommended))problem=tx('校核时段内背坡受屋脊遮挡，已跳过背坡');
   else if(!Number.isFinite(facing.recommended))problem=tx('校核时段内迎坡受屋脊遮挡，已跳过迎坡');
   else if(facing.daylight&&!facing.lit&&!back.lit)gapNote=tx('校核时段内两坡组件正面均无直射光，请核对朝向。');
   else if(facing.daylight&&(!facing.lit||!back.lit))gapNote=!facing.lit?tx('校核时段内迎坡组件正面无直射光，请核对朝向。'):tx('校核时段内背坡组件正面无直射光，请核对朝向。');
   else if(facing.daylight&&!facing.recommended&&!back.recommended)gapNote=tx('按当前朝向和校核时段，无需额外排间净距。');
  }catch(e){problem=(e as Error).message;}
 }
 const manualSpacing=options.spacingMode==='manual';
 const spacing=lightweight||options.pitch?undefined:tableSpacing(options,roof);
 const yaw=(options.roofYaw??0)*180/Math.PI;
 const directions=[['180',tx('南')],['90',tx('东')],['270',tx('西')],['0',tx('北')]] as const;
 const edges=Array.from({length:roof.outline?.length??4},(_,index)=>({
  index,value:`edge:${index}`,degrees:normalizeAzimuth(roofEdgeAzimuth(roof,index)-yaw),
  label:tx('边 {0}',index<26?String.fromCharCode(65+index):String(index+1)),
 }));
 const distance=(degrees:number)=>Math.abs(normalizeAzimuth(degrees-azimuth+180)-180);
 const activeEdge=resolvedRoofEdge(options,roof);
 const direction=options.azimuth===undefined
  ? activeEdge!==undefined?`edge:${activeEdge}`:'legacy'
  : directions.find(([value])=>distance(Number(value))<1e-6)?.[0]??'legacy';
 const setDirection=(value:string)=>{
  const edgeDirection=edges.find(edge=>edge.value===value);
  if(edgeDirection){
   onChange({...options,roofEdge:edgeDirection.index,azimuth:undefined,azimuthMode:undefined});
  }else if(directions.some(([cardinal])=>cardinal===value)){
   onChange({...options,roofEdge:undefined,azimuth:Number(value),azimuthMode:'auto'});
  }
 };
 const setAzimuthMode=()=>{
  if(manualAzimuth){
   const choices=[...directions.map(([value])=>({value,degrees:Number(value)})),...edges];
   setDirection(choices.reduce((a,b)=>distance(a.degrees)<=distance(b.degrees)?a:b).value);
  }else onChange({...options,roofEdge:undefined,azimuth,azimuthMode:'manual'});
 };
 const numeric=(key:'tilt'|'maxColumns'|'gap'|'rowGap'|'frontHeight',label:string,icon:string,unit:string,min:number,max:number,step:number,value:number)=>
  <NumberProperty feedback icon={icon} label={label} textLabel={label} unit={unit} min={min} max={max} step={step} value={value} onChange={n=>{if(step!==1||Number.isInteger(n))onChange({...options,[key]:n});}}/>;
 const orientation=<Field icon="panel-orientation" label={tx('组件朝向')}>
  <SegmentedControl size="wide" className="edge-options" label={tx('组件朝向')}><Segment selected={options.portrait} onClick={()=>{if(!options.portrait)onChange({...options,portrait:true});}}>{options.pitch?.kind==='hip'?tx('垂直檐口'):tx('垂直边 A')}</Segment><Segment selected={!options.portrait} onClick={()=>{if(options.portrait)onChange({...options,portrait:false});}}>{options.pitch?.kind==='hip'?tx('平行檐口'):tx('平行边 A')}</Segment></SegmentedControl>
 </Field>;

 return <section key={roofId} className="auto-settings"><fieldset disabled={disabled}>
  <section className="layout-parameter-section">
   <div className="element-heading"><h2>{tx('阵列参数')}</h2></div>
   {eligible&&pair(tx('安装方式'),'layout-alignment',tx('贴坡'),tx('架高'),!!raised,on=>onChange({...options,raisedGable:on?{...defaultRaised}:undefined,tableRows:on?1:rows,rowGap:0,spacingMode:'solar'}))}
   {raised&&<>
    {pair(tx('组件朝向'),'module-direction',tx('低檐 A'),tx('低檐 B'),raised.reverse,reverse=>onChange({...options,raisedGable:{...raised,reverse}}))}
    {pair(tx('倾角基准'),'slope',tx('水平面'),tx('屋面'),raised.basis==='roof',v=>onChange({...options,raisedGable:{...raised,basis:v?'roof':'horizontal'}}))}
    <NumberProperty feedback icon="slope" label={tx('组件倾角')} textLabel={tx('组件倾角')} unit="°" min={0} max={45} step={.1} value={raised.angle} onChange={angle=>onChange({...options,raisedGable:{...raised,angle}})}/>
    <NumberProperty feedback icon="front-height" label={tx('组件前沿高度')} textLabel={tx('组件前沿高度')} unit="m" min={.05} max={10} step={.01} value={raised.front} onChange={front=>onChange({...options,raisedGable:{...raised,front}})}/>
    {problem&&<p role="alert" className="settings-note">{problem}</p>}
   </>}
   {!lightweight&&<>
    <Field icon="layout-connected-rows" label={tx('连排数量')}>
     <TableRows rows={rows} pitched={!!options.pitch} onChange={tableRows=>onChange({...options,tableRows})}/>
    </Field>
    {!options.pitch&&numeric('tilt',tx('组件倾角'),'slope','°',0,60,.1,options.tilt)}
   </>}
   {raised?null:lightweight||options.pitch?orientation:<Field icon="module-direction" label={tx('组件朝向')} mode={<LayoutMode checked={manualAzimuth} label={tx('组件朝向手动模式')} onToggle={setAzimuthMode}/>}>
    {manualAzimuth?<div className="layout-inline-number"><div className="property-row"><AngleInput key={roofId} label={tx('方位角')} value={azimuth} onCommit={n=>onChange({...options,azimuth:normalizeAzimuth(n)})}/><small>°</small></div></div>
      :<select className="layout-direction-select" aria-label={tx('自动朝向')} value={direction} onChange={e=>setDirection(e.target.value)}>
        {direction==='legacy'&&<option value="legacy">{tx('原布置方向')}</option>}
        <optgroup label={tx('地理方向')}>{directions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</optgroup>
        <optgroup label={tx('沿屋面边')}>{edges.map(({value,label})=><option key={value} value={value}>{label}</option>)}</optgroup>
       </select>}
   </Field>}
   {spacing&&<Field icon="gap-y" label={tx('前后净距')} mode={<LayoutMode checked={manualSpacing} label={tx('前后净距手动模式')} onToggle={()=>onChange({...options,spacingMode:manualSpacing?'solar':'manual',rowGap:manualSpacing?0:Math.min(100,Number(spacing.actual.toFixed(2)))})}/>}>
    {manualSpacing?<div className="layout-inline-number">{numeric('rowGap',tx('手动净距'),'gap-y','m',0,100,.1,options.rowGap??0)}</div>
      :<output className="layout-unit-field">{spacing.actual.toFixed(2)}<small>m</small></output>}
   </Field>}
   {raised&&<Field icon="gap-y" label={manualSpacing?tx('前后净距'):tx('迎坡净距')} mode={<LayoutMode checked={manualSpacing} label={tx('前后净距手动模式')} onToggle={()=>onChange({...options,spacingMode:manualSpacing?'solar':'manual'})}/>}>
    {manualSpacing?<div className="layout-inline-number">{numeric('rowGap',tx('手动净距'),'gap-y','m',0,100,.1,options.rowGap??0)}</div>:<output className="layout-unit-field">{gaps[0]??'—'}<small>m</small></output>}
   </Field>}
   {raised&&!manualSpacing&&<Field icon="gap-y" label={tx('背坡净距')} mode={<span aria-hidden="true"/>}><output className="layout-unit-field">{gaps[1]??'—'}<small>m</small></output></Field>}
   {gapNote&&!manualSpacing&&<p className="settings-note">{gapNote}</p>}
   {options.pitch&&!lightweight&&!raised&&numeric('rowGap',tx('前后组距'),'gap-y','m',0,100,.1,options.rowGap??0)}
   {numeric('gap',lightweight?tx('检修通道'):tx('左右间距'),'gap-x','m',0,20,.1,options.gap)}
  </section>
  {onManualLayout&&<div className="manual-layout-entry">
   <button type="button" className="manual-layout-trigger" onClick={onManualLayout}><Icon name="edit"/>{tx('手动布置')}<Icon name="chevron-right"/></button>
  </div>}
  <details className="layout-more-settings" ref={more}>
   <summary>
    <span>{tx('更多布置设置')}</span>
    <Icon name="chevron"/>
   </summary>
   <div className="layout-more-body">
    {!lightweight&&numeric('maxColumns',tx('每排最多'), 'layout-row-cap',tx('块'),1,100,1,options.maxColumns)}
    <NumberProperty feedback icon="layout-perimeter" label={tx('屋面四周间距')} textLabel={tx('屋面四周间距')} min={0} max={20} value={edge} onChange={onEdge}/>
    {options.pitch&&<NumberProperty feedback icon="layout-ridge" label={options.pitch.kind!=='single'?tx('屋脊间距'):tx('高侧间距')} textLabel={options.pitch.kind!=='single'?tx('屋脊间距'):tx('高侧间距')} min={0} max={20} value={ridgeEdge} onChange={onRidgeEdge}/>}
    {!options.pitch&&!lightweight&&numeric('frontHeight',tx('组件前沿高度'),'front-height','m',.2,10,.05,options.frontHeight??DEFAULT_FRONT_HEIGHT)}
    {((!options.pitch&&!lightweight&&limitSettings)||extraSettings)&&<div className="layout-more-zones">
     {!options.pitch&&!lightweight&&limitSettings}
     {extraSettings}
    </div>}
   </div>
  </details>
 </fieldset></section>;
}
