import {NameProperty} from './name-property';
import {SegmentedControl,Segment} from './segmented-control';
import {NumericInput} from './numeric-input';
import type {RoofDesign} from './roof-project';
import {equalGableSpans} from './pitched-roof';
import {turnPitch,flipCarportSlope,longRidgeAxis} from './roof-direction';
import {Icon} from './workbench-ui';
import {NumberProperty} from './number-property';
import {ElementList,type ElementArraySpec,type ElementArrayPreview,type ElementPatch,type ElementCreation,type ElementEditRequest} from './element-list';
import {tx} from './i18n';

function RidgeHeight({pitch,onChange,disabled}:{pitch:NonNullable<RoofDesign['pitch']>;onChange:(patch:Partial<RoofDesign>)=>void;disabled?:boolean}){
 const ridge=pitch.ridge!;
 return <NumberProperty label={tx('屋脊高度 m')} textLabel={tx('屋脊高度')} icon="layout-ridge" min={pitch.eave+.01} max={200} step={.1} disabled={disabled}
  value={+(pitch.eave+ridge.rise).toFixed(3)} onChange={height=>onChange({pitch:{...pitch,ridge:{...ridge,rise:height-pitch.eave}}})}/>;
}

type Props={
 geometryOnly?:boolean;
 creatingRegion?:boolean;
 creatingObject?:ElementCreation;
 editRequest?:ElementEditRequest;onEditRequestHandled?:()=>void;
 region:RoofDesign;
 objectSelection:string[];
 disabled:boolean;
 onChange:(patch:Partial<RoofDesign>)=>void;
 onCutSpans?:()=>void;
 highlightedSpan?:number|null;
 onHighlightSpan?:(index:number|null)=>void;
 onObjectSelectionChange:(ids:string[])=>void;
 onAdd:(kind:'building'|'obstacle'|'keepout')=>void;
 onDeleteObjects:(ids:string[])=>void;
 onApplyObjectEdit:(ids:string[],patch:ElementPatch)=>void;
 onApplyObjectArray:(targetId:string,spec:ElementArraySpec)=>boolean;
 onPreviewObjectArray:(preview:ElementArrayPreview|null)=>void;
 onUngroupArray:(groupId:string)=>void;
};

function SingleSlopeDirection({onRotate,disabled=false}:{onRotate:()=>void;disabled?:boolean}){
 return <div className="region-direction-row">
  <button type="button" className="subtle-action-row" disabled={disabled} onClick={onRotate}>
   <Icon name="slope-direction"/>
   <span>{tx('旋转坡向')}</span>
  </button>
 </div>;
}

/** Show the geometry fields for the roof being drawn. */
function DrawingRegionProperties({creatingRegion,region:r,onChange}:{creatingRegion:boolean;region:RoofDesign;onChange:(patch:Partial<RoofDesign>)=>void}){
 const height=r.carport?.clearance??r.pitch?.eave??r.flatHeight??3.5;
 const pitch=r.pitch;
 const single=pitch?.kind==='single';
 const shadingBuilding=!!r.shadingOnly&&!pitch&&!r.carport;
 const title=pitch?.kind==='hip'?tx('四面坡屋面'):r.carport?.canopy?tx('光伏棚轮廓'):r.carport?tx('车棚参数'):shadingBuilding?tx('障碍建筑参数'):single?tx('单坡屋面'):tx('屋面参数');
 return <section className="region-panel drawing-properties" aria-label={title}>
  <div className="element-heading" data-drawing-anchor="roof"><h2>{title}</h2></div>
  {creatingRegion&&<NameProperty label={tx('区域名称')} value={r.name} onChange={name=>onChange({name})}/>}
  {creatingRegion&&!r.carport&&!r.shadingOnly&&<div id="roof-dimension-fields"/>}
  {!r.carport?.canopy&&<>
  <NumberProperty textLabel={pitch?.kind==='hip'?tx('檐口高度'):single?tx('低侧高度'):tx('高度')} label={r.carport?tx('最低净高 m'):r.pitch?tx('低檐高 m'):shadingBuilding?tx('建筑高度 m'):tx('屋面高度 m')} icon="height" unit="m" min={r.carport?2:1} max={r.carport?10:pitch?.kind==='hip'?Math.min(100,200-pitch.ridge!.rise):100} step={0.1} value={height} onChange={value=>onChange(r.carport?{carport:{...r.carport,clearance:value}}:r.pitch?{pitch:{...r.pitch,eave:value}}:{flatHeight:value})}/>
  {pitch?.kind==='hip'&&<RidgeHeight pitch={pitch} onChange={onChange}/>}
  {pitch&&pitch.kind!=='hip'&&!pitch.spans&&<NumberProperty textLabel={tx('坡度')} label={tx('坡度 %')} icon="slope" unit="%" min={0} max={100} step={0.5} value={pitch.percent} onChange={percent=>onChange({pitch:{...pitch,percent}})}/>}
  {single&&<SingleSlopeDirection onRotate={()=>onChange({pitch:turnPitch(pitch)})}/>}
  {r.carport?<NumberProperty textLabel={tx('倾角')} label={tx('倾角 °')} icon="slope" unit="°" min={0} max={16.6} step={.5} value={Number((Math.atan(r.carport.percent/100)*180/Math.PI).toFixed(2))} onChange={value=>onChange({carport:{...r.carport!,percent:Math.tan(value*Math.PI/180)*100}})}/>
   :!shadingBuilding&&!single&&pitch?.kind!=='hip'&&<NumberProperty textLabel={tx('女儿墙高度')} label={tx('女儿墙高度 m')} hint={r.pitch?.kind==='gable'?tx('相对屋脊的高度，0 表示无女儿墙'):tx('0 表示无女儿墙')} icon="wall" unit="m" min={0} max={5} step={.05} value={r.wallHeight} onChange={wallHeight=>onChange({wallHeight})}/>}
  </>}
 </section>;
}

/** Step ① 建模 Inspector: keeps the working roof fixed at the top, followed by its elements list and sub-editor. */
export function RegionPanel({editRequest,onEditRequestHandled,creatingObject,creatingRegion=false,geometryOnly=false,region:r,objectSelection,disabled,onChange,onCutSpans,highlightedSpan,onHighlightSpan,onObjectSelectionChange,onAdd,onDeleteObjects,onApplyObjectEdit,onApplyObjectArray,onPreviewObjectArray,onUngroupArray}:Props){
 const carport=!!r.carport,canopy=!!r.carport?.canopy,pitch=r.pitch,shading=!!r.shadingOnly;
 if(geometryOnly)return <DrawingRegionProperties creatingRegion={creatingRegion} region={r} onChange={onChange}/>;
 return <section className="region-panel">
  {!canopy&&<section className="model-geometry fixed-properties" aria-label={tx('屋面参数')}>
   <div className="element-heading" data-drawing-anchor="roof"><h2>{carport?tx('车棚参数'):shading&&!pitch?tx('障碍建筑参数'):pitch?.kind==='hip'?tx('四面坡屋面'):tx('屋面参数')}</h2>{shading&&<span className="shading-badge">{tx('仅遮挡')}</span>}</div>
   <div className="property-grid">
    {r.pitch?(
     <>
      <NumberProperty textLabel={pitch?.kind==='hip'?tx('檐口高度'):tx('高度')} label={tx('低檐高 m')} icon="height" unit="m" min={1} max={pitch?.kind==='hip'?Math.min(100,200-pitch.ridge!.rise):100} step={0.1} disabled={disabled} value={r.pitch.eave} onChange={eave=>onChange({pitch:{...r.pitch!,eave}})}/>
      {r.pitch.kind==='hip'&&<RidgeHeight pitch={r.pitch} disabled={disabled} onChange={onChange}/>}
      {r.pitch.kind!=='hip'&&!r.pitch.spans&&<NumberProperty textLabel={tx('坡度')} label={tx('坡度 %')} icon="slope" unit="%" min={0} max={100} step={0.5} disabled={disabled} value={r.pitch.percent} onChange={percent=>onChange({pitch:{...r.pitch!,percent}})}/>}
      {pitch?.kind==='gable'&&<>
       <NumberProperty textLabel={tx('女儿墙高度')} label={tx('女儿墙高度 m')} hint={tx('相对屋脊的高度，0 表示无女儿墙')} icon="wall" unit="m" min={0} max={5} step={0.05} disabled={disabled} value={r.wallHeight} onChange={wallHeight=>onChange({wallHeight})}/>
       <div className="property-row">
        <Icon name="ridge-direction"/><span className="property-spacer">{tx('屋脊方向')}</span>
        <SegmentedControl size="regular" className="edge-options" label={tx('屋脊方向')}>
         {[tx('方向 1'),tx('方向 2')].map((label,index)=>{
          const selected=(pitch.axis===longRidgeAxis(r.roof))===(index===0);
          return <Segment key={label} disabled={disabled} selected={selected} onClick={()=>{if(!selected)onChange({pitch:turnPitch(pitch,r.roof)});}}>{label}</Segment>;
         })}
        </SegmentedControl>
       </div>
      </>}
     </>
    ):r.carport?(
     <>
      <NumberProperty textLabel={tx('高度')} label={tx('最低净高 m')} icon="height" unit="m" min={2} max={10} step={0.1} disabled={disabled} value={r.carport.clearance} onChange={clearance=>onChange({carport:{...r.carport!,clearance}})}/>
      <NumberProperty textLabel={tx('倾角')} label={tx('倾角 °')} icon="slope" unit="°" min={0} max={16.6} step={0.5} disabled={disabled} value={Number((Math.atan(r.carport.percent/100)*180/Math.PI).toFixed(2))} onChange={n=>onChange({carport:{...r.carport!,percent:Math.tan(n*Math.PI/180)*100}})}/>
     </>
    ):(
     <>
      <NumberProperty textLabel={tx('高度')} label={shading?tx('建筑高度 m'):tx('屋面高度 m')} icon="height" unit="m" min={1} max={100} step={0.1} disabled={disabled} value={r.flatHeight??3.5} onChange={flatHeight=>onChange({flatHeight})}/>
      {!shading&&<NumberProperty textLabel={tx('女儿墙高度')} label={tx('女儿墙高度 m')} hint={tx('0 表示无女儿墙')} icon="wall" unit="m" min={0} max={5} step={0.05} disabled={disabled} value={r.wallHeight} onChange={wallHeight=>onChange({wallHeight})}/>}
     </>
    )}
   </div>

   {pitch?.kind==='gable'&&pitch.spans&&(
    <div className="multi-gable-controls" onMouseLeave={()=>onHighlightSpan?.(null)}>
     <div className="multi-gable-header">
      <span className="multi-gable-title">{tx('连坡分跨')} <small>{tx('{0} 跨',pitch.spans.length)}</small></span>
      {onCutSpans&&<button type="button" className="multi-gable-cut-btn" disabled={disabled} onClick={onCutSpans}><Icon name="cut-roof"/><span>{tx('图上切割')}</span></button>}
     </div>
     <div className="property-row">
      <Icon name="count"/><span className="property-spacer">{tx('快速等分')}</span>
      <SegmentedControl size="wide" className="edge-options" label={tx('快速等分跨数')}>
       {[2,3,4].map(n=>(
        <Segment key={n} disabled={disabled} selected={pitch.spans!.length===n}
         onClick={()=>onChange({pitch:{...pitch,spans:equalGableSpans(r.roof,pitch.axis,n,pitch.percent)}})}>{n}</Segment>
       ))}
      </SegmentedControl>
     </div>
     <div className="multi-gable-spans" role="list" aria-label={tx('各跨坡度')}>
      {pitch.spans.map((span,index)=>{
       const width=span.end-span.start;
       const ridgeH=pitch.eave+(width/2)*(span.percent/100);
       return <div key={index} role="listitem" className={`multi-gable-span-row${highlightedSpan===index?' is-highlighted':''}`}
        onMouseEnter={()=>onHighlightSpan?.(index)} onFocus={()=>onHighlightSpan?.(index)} onBlur={()=>onHighlightSpan?.(null)}>
        <div className="multi-gable-span-meta">
         <strong>{tx('跨 {0}',index+1)}</strong>
         <span>{tx('{0}m · 脊高 {1}m',width.toFixed(1),ridgeH.toFixed(1))}</span>
        </div>
        <label className="multi-gable-span-slope">
         <NumericInput min={0} max={100} step={0.5} disabled={disabled}
          aria-label={tx('跨 {0} 坡度 %',index+1)}
          value={span.percent}
          onChange={e=>{
           const val=Number(e.target.value);
           if(!Number.isFinite(val)||val<0||val>100)return;
           const nextSpans=pitch.spans!.map((s,i)=>i===index?{...s,percent:val}:s);
           onChange({pitch:{...pitch,percent:nextSpans[0]?.percent??pitch.percent,spans:nextSpans}});
          }}/>
         <span>%</span>
        </label>
       </div>;
      })}
     </div>
    </div>
   )}

   {pitch?.kind==='single'&&<SingleSlopeDirection disabled={disabled} onRotate={()=>onChange({pitch:turnPitch(pitch)})}/>}

   {r.carport&&!r.carport.canopy&&!r.carport.double&&(
    <div className="carport-extra-controls">
     <SegmentedControl size="tool" label={tx('立柱样式')}>
      {([undefined,'curved'] as const).map(frame=>(
       <Segment key={frame??'straight'} title={frame?tx('弯柱'):tx('直柱')} aria-label={frame?tx('弯柱'):tx('直柱')} selected={r.carport!.frame===frame} disabled={disabled}
        onClick={()=>{if(r.carport!.frame!==frame)onChange({carport:{...r.carport!,frame},arrays:r.arrays.map(({carportFrame:_,...a})=>a.mounting==='carport'&&frame?{...a,carportFrame:frame}:a)});}}>
        <Icon name={frame?'carport-curved':'carport-straight'}/>
        <span>{frame?tx('弯柱'):tx('直柱')}</span>
       </Segment>
      ))}
     </SegmentedControl>
     <div className="property-row">
      <Icon name="slope-direction"/>
      <span className="property-spacer">{tx('车棚立柱边')}</span>
      <SegmentedControl size="regular" className="edge-options" label={tx('车棚立柱边')}>
       {([1,-1] as const).map((sign,index)=>{
        const selected=(r.carport!.slopeSign??1)===sign;
        return <Segment key={sign} disabled={disabled} selected={selected}
         onClick={()=>{if(!selected)onChange(flipCarportSlope(r));}}>{index===0?tx('方向 1'):tx('方向 2')}</Segment>;
       })}
      </SegmentedControl>
     </div>
    </div>
   )}
  </section>}

  {(!carport||canopy)&&!shading&&<ElementList canopy={canopy} editRequest={editRequest} onEditRequestHandled={onEditRequestHandled} creation={creatingObject}
   roofId={r.id}
   items={r.obstacles}
   selection={objectSelection}
   disabled={disabled}
   onSelectionChange={onObjectSelectionChange}
   onAdd={onAdd}
   onDelete={onDeleteObjects}
   onApplyEdit={onApplyObjectEdit}
   onApplyArray={onApplyObjectArray}
   onPreviewArray={onPreviewObjectArray}
   onUngroup={onUngroupArray}
  />}
 </section>;
}
