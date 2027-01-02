import {useLayoutEffect,useRef,type ComponentPropsWithoutRef} from 'react';

type Props=Omit<ComponentPropsWithoutRef<'input'>,'type'|'value'|'defaultValue'>&{
 value:number|string;
 allowEmpty?:boolean;
 keepDraftOnBlur?:boolean;
 onRevert?:()=>void;
};

const formatNumeric=(value:number|string)=>value===''||value===null||value===undefined?'':String(value);

/** Keep the DOM text and caret intact while typing (including partial signs and decimals), and resync on blur or external value changes. */
export function NumericInput({value,allowEmpty=false,keepDraftOnBlur=false,onRevert,onChange,onBlur,onFocus,onKeyDown,onWheel,...props}:Props){
 const ref=useRef<HTMLInputElement>(null);
 const focused=useRef(false);
 const ownChange=useRef(false);
 const text=formatNumeric(value);

 useLayoutEffect(()=>{
  const input=ref.current;
  if(!input)return;
  if(ownChange.current){
   ownChange.current=false;
   if(focused.current)return;
  }
  if(input.value!==text||input.validity.badInput)input.value=text;
 },[text]);

 return <input {...props} ref={ref} data-1p-ignore="true" type="number" defaultValue={text}
  onFocus={event=>{
   focused.current=true;
   onFocus?.(event);
  }}
  onChange={event=>{
   const input=event.currentTarget;
   if(!input.validity.badInput&&(input.value!==''||allowEmpty)){
    ownChange.current=true;
    onChange?.(event);
    queueMicrotask(()=>{ownChange.current=false;});
   }
  }}
  onBlur={event=>{
   focused.current=false;
   ownChange.current=false;
   onBlur?.(event);
   const input=event.currentTarget;
   if(!keepDraftOnBlur&&(input.value!==text||input.validity.badInput))input.value=text;
  }}
  onWheel={event=>{
   if(event.currentTarget===document.activeElement)event.currentTarget.blur();
   onWheel?.(event);
  }}
  onKeyDown={event=>{
   if(event.key==='Escape'){
    event.preventDefault();
    event.stopPropagation();
    onRevert?.();
    event.currentTarget.value=text;
    event.currentTarget.blur();
    onKeyDown?.(event);
    return;
   }
   if(event.key==='Enter'&&!event.currentTarget.form){
    event.preventDefault();
    event.currentTarget.blur();
   }
   onKeyDown?.(event);
  }}/>;
}
