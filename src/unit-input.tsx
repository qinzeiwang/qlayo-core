import {type ReactNode,useId,useRef,useState} from 'react';
import {NumericInput} from './numeric-input';
import './unit-input.css';

export function UnitBox({unit,children}:{unit?:string;children:ReactNode}){
 return <span className="unit-box" data-unit={unit&&unit.length>2?'long':unit&&unit.length===2?'medium':undefined}>
  {children}
  {unit&&<small aria-hidden="true">{unit}</small>}
 </span>;
}

type Props={
 label:string;unit?:string;autoFocus?:boolean;onAccept?:()=>void;value:string;placeholder?:string;inputClassName?:string;
 min?:number;max?:number;step?:number|'any';optional?:boolean;
 error:string;validate?:(value:number)=>boolean;
 onPreview?:(text:string)=>void;onCommit?:(text:string)=>void;
};

/** Preview fields belong to their dialog. Deferred fields commit once, on blur or Enter. */
export function UnitInput({label,unit,autoFocus,onAccept,value,placeholder,inputClassName,min,max,step='any',optional,error,validate,onPreview,onCommit}:Props){
 const id=useId();
 const initial=useRef(value),cancelled=useRef(false);
 const [draft,setDraft]=useState<string|null>(null);
 const text=onPreview?value:draft??value;
 const [badInput,setBadInput]=useState(false);
 const n=Number(text);
 const invalid=badInput||(text===''?!optional:!Number.isFinite(n)||(min!==undefined&&n<min)||(max!==undefined&&n>max)||(validate&&!validate(n)));
 return <span className="unit-field">
  <UnitBox unit={unit}>
   <NumericInput autoFocus={autoFocus} className={inputClassName} value={text} aria-label={label} placeholder={placeholder} allowEmpty min={min} max={max} step={step}
    aria-invalid={invalid||undefined} aria-describedby={invalid?id:undefined}
    onFocus={e=>{initial.current=value;cancelled.current=false;e.currentTarget.select();}}
    onInput={e=>{
     const bad=e.currentTarget.validity.badInput;
     setBadInput(bad);
     if(bad)onPreview?.('');
    }}
    onChange={e=>{
     if(onPreview)onPreview(e.currentTarget.value);
     else setDraft(e.currentTarget.value);
    }}
    onRevert={()=>{cancelled.current=true;onPreview?.(initial.current);}}
    onKeyDownCapture={e=>{
     if(e.key==='Enter'&&invalid){e.preventDefault();e.stopPropagation();}
    }}
    onBlur={()=>{
     if(!cancelled.current&&!invalid)onAccept?.();
     if(!cancelled.current&&!invalid&&draft!==null&&text!==value)onCommit?.(text);
     setDraft(null);setBadInput(false);
    }}/>
  </UnitBox>
  {invalid&&<span id={id} role="alert" className="unit-error">{error}</span>}
 </span>;
}
