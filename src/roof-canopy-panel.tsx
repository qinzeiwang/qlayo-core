import {CanopyLayoutFields} from './canopy-properties';
import {tx} from './i18n';
import {ModulePicker} from './module-library-panel';
import {sameModule,type ModuleCatalogItem} from './module-library';
import {crossedRoofs,roofCanopyModule,roofCanopyName,roofCanopyRect,type RoofCanopy} from './roof-canopy';
import type {RoofDesign} from './roof-project';
import {Icon} from './workbench-ui';

export function RoofCanopyPanel({roof,roofs,modules,selected,onSelect,onDraw,onChange,onDelete,disabled}:{
 roof:RoofDesign;roofs:RoofDesign[];modules:ModuleCatalogItem[];selected?:string;disabled:boolean;
 onSelect:(id?:string)=>void;onDraw:(id?:string)=>void;onChange:(id:string,patch:Partial<RoofCanopy>)=>void;onDelete:(id:string)=>void;
}){
 return <div className="roof-canopy-controls">
  <button type="button" className="layout-limit-action" data-drawing-anchor="roof-canopy" onClick={()=>onDraw()}>
   <Icon name="solar-canopy"/><span>{tx('布置光伏棚')}</span><Icon name="plus"/>
  </button>
  {(roof.canopyZones??[]).map((zone,index)=>{
   const open=zone.id===selected,name=roofCanopyName(index);
   const rect=open?roofCanopyRect(zone):undefined;
   const crossed=open?crossedRoofs(roof,zone,roofs):[];
   const module=open?roofCanopyModule(roof,zone):undefined;
   return <div className="roof-canopy-row" key={zone.id}>
    <div className="roof-canopy-row-heading" data-open={open}>
    <button type="button" className="layout-limit-action roof-canopy-select" aria-expanded={open} onClick={()=>onSelect(open?undefined:zone.id)}>
     <Icon name="solar-canopy"/><span>{name}</span><Icon name={open?'chevron':'chevron-right'}/>
    </button>
    {open&&<div className="roof-canopy-actions">
      <button type="button" className="icon-button" aria-label={tx('修改光伏棚轮廓')} data-tooltip={tx('修改光伏棚轮廓')} onClick={()=>onDraw(zone.id)}><Icon name="edit"/></button>
      <button type="button" className="icon-button" aria-label={tx('删除光伏棚')} data-tooltip={tx('删除光伏棚')} onClick={()=>onDelete(zone.id)}><Icon name="trash"/></button>
     </div>}
    </div>
    {rect&&module&&<div className="roof-canopy-properties">
     {crossed.length>0&&<small role="status">{tx('跨越 {0}，请复核柱脚落点及承载条件。',crossed.map(r=>r.name).join('、'))}</small>}
     <ModulePicker items={modules} value={modules.find(item=>sameModule(item.spec,module))?.id}
      inheritItem={modules.find(item=>sameModule(item.spec,roofCanopyModule(roof,{...zone,module:undefined})))} inherited={!zone.module} standardOnly disabled={disabled}
      onSelect={(item,inherit)=>onChange(zone.id,{module:inherit?undefined:{...item.spec}})} inheritLabel={tx('跟随屋面组件')}/>
     <CanopyLayoutFields region={{...roof,roof:rect,yaw:roof.yaw+rect.yaw}} carport={zone.settings} disabled={disabled} edge={zone.edge}
      onEdge={edge=>onChange(zone.id,{edge})} onChange={patch=>{if(patch.carport?.canopy)onChange(zone.id,{settings:{...patch.carport,canopy:patch.carport.canopy}});}}/>
    </div>}
   </div>;
  })}
 </div>;
}
