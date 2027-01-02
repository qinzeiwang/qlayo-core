import {BinaryChoice} from './segmented-control';
import type {AnnexTop} from './domain';
import {annexFrontHeight,annexParapetHeight} from './domain';
import {tx} from './i18n';
import {NumberProperty} from './number-property';


export function AnnexTopFields({top,onChange,defaults=false}:{top:AnnexTop;defaults?:boolean;onChange:(patch:Partial<AnnexTop>)=>void}){
 return <>
   <NumberProperty feedback={defaults} label={tx('女儿墙高度 m')} textLabel={tx('女儿墙高度')} icon="wall" min={0} max={5} step={.05} value={annexParapetHeight(top)} onChange={parapetHeight=>onChange({parapetHeight})}/>
   <div className="annex-top-switch">
    <span>{tx('顶部布置组件')}</span>
    <BinaryChoice label={tx('顶部布置组件')} labels={[tx('布置'),tx('留空')]} first={top.enabled} onChange={enabled=>onChange({enabled})}/>
   </div>
   {top.enabled&&<>
   <NumberProperty feedback={defaults} label={tx('顶部倾角 °')} textLabel={tx('组件倾角')} icon="slope" unit="°" min={0} max={60} step={1} value={top.tilt} onChange={tilt=>onChange({tilt})}/>
   <NumberProperty feedback={defaults} label={tx('组件前沿高度 m')} textLabel={tx('组件前沿高度')} icon="front-height" unit="m" min={.2} max={10} step={.05} value={annexFrontHeight(top)} onChange={frontHeight=>onChange({frontHeight})}/>
   <NumberProperty feedback={defaults} label={tx('顶部边距 m')} textLabel={tx('顶部边距')} icon="gap-x" min={0} max={20} step={.1} value={top.edge} onChange={edge=>onChange({edge})}/>
   </>}
 </>;
}
