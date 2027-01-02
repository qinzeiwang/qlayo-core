import {tx} from './i18n';
import {Icon} from './workbench-ui';

type Props={
 label:string;value:string;onChange:(name:string)=>void;
 placeholder?:string;maxLength?:number;
};

/** Names stay editable at full length even when the inspector clips their display. */
export function NameProperty({label,value,onChange,placeholder,maxLength}:Props){
 return <label className="property-row property-row-text">
  <Icon name="edit"/>
  <span className="property-spacer">{tx('名称')}</span>
  <input data-1p-ignore="true" aria-label={label} title={value||placeholder} placeholder={placeholder}
   maxLength={maxLength} value={value} onChange={e=>onChange(e.currentTarget.value)}/>
 </label>;
}
