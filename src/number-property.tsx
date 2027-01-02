import {useId,useRef,useState} from 'react';
import {tx} from './i18n';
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
 feedback?:boolean;
 placeholder?:string;
 onClear?:()=>void;
 /** Preview editors keep invalid drafts visible and disable confirmation until corrected. */
 onDraftInvalid?:(invalid:boolean)=>void;
};

/** Unified single-column inspector numeric row: icon | spacer | right-aligned number | unit. */
export function NumberProperty({label,textLabel,icon,unit='m',value,onChange,step='0.1',min=0,max,disabled=false,hint,commitOnBlur=false,feedback=false,placeholder,onClear,onDraftInvalid}:Props){
 const original=useRef(value);
 const [invalid,setInvalid]=useState(false);
 const errorId=useId();
 const integer=Number(step)===1;
 const validValue=(n:number)=>Number.isFinite(n)&&n>=min&&(max===undefined||n<=max)&&(!(feedback||onDraftInvalid)||!integer||Number.isInteger(n));
 const restore=()=>{
  if(!Object.is(value,original.current)){if(onClear&&!Number.isFinite(original.current))onClear();else onChange(original.current);}
  setInvalid(false);
 };
 const row=<div className="property-row" title={hint||label}>
  <Icon name={icon}/>
  <span className="property-spacer">{textLabel}</span>
  {commitOnBlur?<DecimalInput label={label} min={min} max={max} live={false} disabled={disabled} value={value} onCommit={onChange}/>:<NumericInput
   aria-label={label}
   placeholder={placeholder} allowEmpty={feedback||!!onClear}
   keepDraftOnBlur={!!onDraftInvalid&&invalid}
   onInput={onDraftInvalid?e=>{
    const bad=!validValue(e.currentTarget.valueAsNumber);
    setInvalid(bad);onDraftInvalid(bad);
   }:undefined}
   aria-invalid={invalid||undefined}
   aria-describedby={invalid&&feedback?errorId:undefined}
   onFocus={()=>{original.current=value;}}
   onBlur={()=>{if(!onDraftInvalid)setInvalid(false);}}
   min={min}
   max={max}
   step={step}
   disabled={disabled}
   value={Number.isFinite(value)?value:''}
   onChange={e=>{
    if(onClear&&e.currentTarget.value===''){onClear();setInvalid(false);return;}
    const n=e.currentTarget.valueAsNumber;
    const valid=validValue(n);
    if(valid)onChange(n);
    // Discard intermediate values (e.g. 1 and 10 while typing 101) on overflow.
    else if(feedback)restore();
    if(feedback)setInvalid(!valid&&e.currentTarget.value!=='');
   }}
   onKeyDown={event=>{
    if(feedback&&event.key==='Escape')restore();
    if(event.key==='ArrowUp'||event.key==='ArrowDown')event.preventDefault();
   }}
  />}
  <small>{unit}</small>
 </div>;
 if(!feedback)return row;
 return <div className="parameter-field">
  {row}
  {invalid&&<div className="parameter-hint" id={errorId} role="alert">
   <span>{max===undefined?tx('最小值为 {0}',min):integer?tx('请输入 {0}–{1} 的整数',min,max):tx('请输入 {0}–{1} 之间的数值',min,max)}</span>
   <button type="button" onMouseDown={e=>e.preventDefault()} onClick={e=>{
    e.currentTarget.closest('.parameter-field')?.querySelector('input')?.blur();
    restore();
   }}>{Number.isFinite(original.current)?tx('恢复 {0}',original.current):tx('重置')}</button>
  </div>}
 </div>;
}
