import {Icon} from './workbench-ui';
import {NumericInput} from './numeric-input';
import {DecimalInput} from './angle-input';

type Props={
 label:string;
 textLabel?:string;
 icon:string;
 unit?:string;
 value:number;
 onChange:(value:number)=>void;
 step?:number|string;
 min?:number;
 max?:number;
 disabled?:boolean;
 hint?:string;
 commitOnBlur?:boolean;
};

/** Unified 34px single-column inspector numeric row: icon | spacer | right-aligned number | unit. */
export function NumberProperty({label,textLabel,icon,unit='m',value,onChange,step='0.1',min=0,max,disabled=false,hint,commitOnBlur=false}:Props){
 return <div className="property-row" title={hint||label}>
  <Icon name={icon}/>
  <span className="property-spacer">{textLabel}</span>
  {commitOnBlur?<DecimalInput label={label} min={min} max={max} live={false} disabled={disabled} value={value} onCommit={onChange}/>:<NumericInput
   aria-label={label}
   min={min}
   max={max}
   step={step}
   disabled={disabled}
   value={Number.isFinite(value)?value:''}
   onChange={e=>{
    const n=e.currentTarget.valueAsNumber;
    if(Number.isFinite(n)&&n>=min&&(max===undefined||n<=max))onChange(n);
   }}
   onKeyDown={event=>{if(event.key==='ArrowUp'||event.key==='ArrowDown')event.preventDefault();}}
  />}
  <small>{unit}</small>
 </div>;
}
