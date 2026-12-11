import {tx} from './i18n';
import {MIN_CANOPY_HEIGHT} from './canopy-plan';
import {NumberProperty} from './number-property';
import {geographicYaw,type RoofDesign} from './roof-project';
import {canopyDirections,MAX_CANOPY_ANGLE,MAX_CANOPY_HIGH_HEIGHT,MAX_CANOPY_LOW_HEIGHT,MAX_CANOPY_WALKWAYS,solarCanopyProfile,type CanopyDirection,type SolarCanopy,type SolarCanopyOptions} from './solar-canopy';
import {Icon} from './workbench-ui';

type Props={
 region:RoofDesign;
 carport:SolarCanopy;
 disabled?:boolean;
 onChange:(patch:Partial<RoofDesign>)=>void;
};

const directionLabels:Record<CanopyDirection,string>={
 south:'正南',north:'正北','edge-a':'沿边 A','edge-b':'沿边 B','edge-c':'沿边 C','edge-d':'沿边 D',
};
const displayValue=(value:number)=>Number(value.toFixed(2));

function CanopyProperties({region,carport,disabled=false,onChange}:Props){
 const c=carport.canopy;
 const profile=solarCanopyProfile(region.roof,carport,geographicYaw(region));
 const update=(patch:Partial<SolarCanopyOptions>)=>onChange({carport:{...carport,canopy:{...c,...patch}}});
 const byHeight=c.heightMode==='heights';
 const customRidge=carport.double&&c.ridgeFraction!==undefined;
 const rise=profile.high-profile.low;
 const maxLow=Math.min(MAX_CANOPY_LOW_HEIGHT,byHeight?MAX_CANOPY_HIGH_HEIGHT:MAX_CANOPY_HIGH_HEIGHT-rise);
 const maxHigh=byHeight?Math.min(MAX_CANOPY_HIGH_HEIGHT,profile.low+profile.run):maxLow+rise;
 const minHigh=byHeight?profile.low:MIN_CANOPY_HEIGHT+rise;
 return <>
  <div className="property-row">
   <Icon name="solar-canopy"/><span className="property-spacer">{tx('棚顶类型')}</span>
   <div className="seg-track edge-options" role="group" aria-label={tx('棚顶类型')}>
    {[false,true].map(double=><button type="button" key={String(double)} className="seg-btn" disabled={disabled}
     aria-pressed={carport.double===double} onClick={()=>onChange({carport:{...carport,double,canopy:double?c:{...c,ridgeFraction:undefined}}})}>{double?tx('双坡'):tx('单坡')}</button>)}
   </div>
  </div>
  {carport.double&&<div className="property-row">
   <Icon name="layout-ridge"/><span className="property-spacer">{tx('屋脊位置')}</span>
   <div className="seg-track edge-options" role="group" aria-label={tx('屋脊位置')}>
    <button type="button" className="seg-btn" disabled={disabled} aria-pressed={!customRidge} onClick={()=>update({ridgeFraction:undefined})}>{tx('居中')}</button>
    <button type="button" className="seg-btn" disabled={disabled} aria-pressed={customRidge}
     onClick={()=>{if(!customRidge)update({ridgeFraction:.5,heightMode:'heights',highHeight:Math.min(MAX_CANOPY_HIGH_HEIGHT,profile.high)});}}>{tx('自定义')}</button>
   </div>
  </div>}
  {customRidge&&<NumberProperty textLabel={tx('屋脊位置比例')} label={tx('屋脊位置比例 %')} icon="layout-ridge" unit="%" min={1} max={99} step={1}
   hint={tx('从坡向参考边起算，占棚面进深的比例')} disabled={disabled} commitOnBlur value={displayValue(c.ridgeFraction!*100)}
   onChange={value=>update({ridgeFraction:value/100})}/>}
  {!customRidge&&<div className="property-row">
   <Icon name="slope"/><span className="property-spacer">{tx('坡度控制')}</span>
   <div className="seg-track edge-options" role="group" aria-label={tx('坡度控制')}>
    <button type="button" className="seg-btn" disabled={disabled} aria-pressed={!byHeight}
     onClick={()=>update({heightMode:'angle',angle:Math.min(MAX_CANOPY_ANGLE,profile.angle)})}>{tx('倾角')}</button>
    <button type="button" className="seg-btn" disabled={disabled} aria-pressed={byHeight}
     onClick={()=>update({heightMode:'heights',highHeight:Math.min(MAX_CANOPY_HIGH_HEIGHT,profile.high)})}>{tx('高差')}</button>
   </div>
  </div>}
  <NumberProperty textLabel={tx('低侧高度')} label={tx('低侧高度 m')} icon="height" unit="m" min={MIN_CANOPY_HEIGHT}
   max={maxLow} hint={tx('最低 {0} m',MIN_CANOPY_HEIGHT)} disabled={disabled} commitOnBlur value={displayValue(profile.low)}
   onChange={clearance=>onChange({carport:{...carport,clearance,canopy:{...c,highHeight:Math.max(clearance,c.highHeight)}}})}/>
  <NumberProperty textLabel={carport.double?tx('屋脊高度'):tx('高侧高度')} label={carport.double?tx('屋脊高度 m'):tx('高侧高度 m')}
   icon="height" unit="m" min={Math.ceil((minHigh-1e-7)*100)/100} max={Math.floor((maxHigh+1e-7)*100)/100} disabled={disabled}
   hint={byHeight?undefined:tx('倾角固定，修改高度会整体升降')} commitOnBlur value={displayValue(profile.high)}
   onChange={highHeight=>{
    if(byHeight)update({highHeight});
    else onChange({carport:{...carport,clearance:Math.max(MIN_CANOPY_HEIGHT,Math.min(maxLow,highHeight-rise)),canopy:{...c,highHeight}}});
   }}/>
  {customRidge?<div className="property-row">
   <Icon name="slope"/><span className="property-spacer">{tx('两侧倾角')}</span>
   <span className="canopy-slope-pair">{displayValue(Math.atan(profile.northSlope)*180/Math.PI)}° / {displayValue(Math.atan(profile.southSlope)*180/Math.PI)}°</span>
  </div>:<NumberProperty textLabel={tx('倾角')} label={tx('倾角 °')} icon="slope" unit="°" min={0} max={MAX_CANOPY_ANGLE}
   disabled={disabled||byHeight} value={displayValue(profile.angle)} commitOnBlur onChange={angle=>update({angle})}/>}
 </>;
}

export function CanopyLayoutFields({region,carport,disabled=false,onChange,edge,onEdge}:Props&{
 edge:number;onEdge:(value:number)=>void;
}){
 const c=carport.canopy;
 const update=(patch:Partial<SolarCanopyOptions>)=>onChange({carport:{...carport,canopy:{...c,...patch}}});
 const orientationLabel=carport.double?tx('双坡朝向'):tx('低侧朝向');
 const routeFields=[
  {key:'walkways',label:tx('横向走道'),short:tx('横向数量'),icon:'gap-y',count:c.walkways,hint:tx('平行屋脊或檐口')},
  {key:'crossWalkways',label:tx('纵向走道'),short:tx('纵向数量'),icon:'gap-x',count:c.crossWalkways??0,hint:tx('沿坡面由低侧通往高侧')},
 ] as const;
 const active=c.walkways>0||(c.crossWalkways??0)>0;
 return <section className="canopy-layout-fields">
  <div className="element-heading"><h2>{tx('光伏棚参数')}</h2></div>
  <CanopyProperties region={region} carport={carport} disabled={disabled} onChange={onChange}/>
  <div className="layout-field">
   <span className="layout-field-label"><Icon name="slope-direction"/>{orientationLabel}</span>
   <select data-1p-ignore className="layout-direction-select" aria-label={orientationLabel} value={c.direction} disabled={disabled}
    onChange={e=>update({direction:e.currentTarget.value as CanopyDirection})}>
    {canopyDirections.map(direction=><option key={direction} value={direction}>{tx(directionLabels[direction])}</option>)}
   </select>
  </div>
  <NumberProperty textLabel={tx('四周间距')} label={tx('四周间距 m')} icon="layout-perimeter" unit="m"
   min={0} max={20} commitOnBlur disabled={disabled} value={edge} onChange={onEdge}/>
  <div className="element-heading"><h2>{tx('检修走道')}</h2></div>
  {routeFields.map(({key,label,short,icon,count,hint})=><div key={key}>
   <div className="layout-field" title={hint}>
    <span className="layout-field-label"><Icon name={icon}/>{label}</span>
    <div className="seg-track edge-options" role="group" aria-label={label}>
     <button type="button" className="seg-btn" disabled={disabled} aria-pressed={!count} onClick={()=>update({[key]:0})}>{tx('无')}</button>
     <button type="button" className="seg-btn" disabled={disabled} aria-pressed={!!count} onClick={()=>{if(!count)update({[key]:1});}}>{tx('有')}</button>
    </div>
   </div>
   {count>0&&<NumberProperty textLabel={short} label={short}
    hint={carport.double&&key==='walkways'?tx('横向数量包含屋脊走道'):undefined}
    icon="count" unit={tx('条')} min={1} max={MAX_CANOPY_WALKWAYS} step={1} disabled={disabled} value={count}
    onChange={n=>{if(Number.isInteger(n))update({[key]:n});}}/>}
  </div>)}
  {active&&<NumberProperty textLabel={tx('走道净宽')} label={tx('走道净宽 m')} icon="width-dim" unit="m" min={.3} max={2}
   step={.05} disabled={disabled} value={c.walkwayWidth} commitOnBlur onChange={walkwayWidth=>update({walkwayWidth})}/>}
  {active&&carport.double&&<p className="canopy-walkway-note">{c.walkways?tx('横向数量含屋脊走道'):tx('双坡自动在屋脊保留一条走道')}</p>}
 </section>;
}
