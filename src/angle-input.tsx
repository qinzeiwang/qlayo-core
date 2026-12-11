import {useEffect,useRef,useState} from 'react';

export function parseAngleDraft(raw:string):number|null{
 const text=raw.trim().replace(/[−–－]/g,'-').replace(/[,，．]/g,'.');
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text))return null;
 const degrees=Number(text);
 return Number.isFinite(degrees)?degrees:null;
}

type DecimalProps={
 label:string;value:number;onCommit:(value:number)=>void;onEnter?:()=>void;live?:boolean;
 min?:number;max?:number;disabled?:boolean;precision?:number;
};

/** Keep the text and caret intact while typing a decimal, including an empty field or decimal separator. */
export function DecimalInput({label,value,onCommit,onEnter,live=true,min=-Infinity,max=Infinity,disabled=false,precision}:DecimalProps){
 const [draft,setDraft]=useState<string>();
 const ownCommit=useRef(false);
 const startValue=useRef<number|undefined>(undefined);
 const cancelled=useRef(false);

 useEffect(()=>{
  if(ownCommit.current){ownCommit.current=false;return;}
  setDraft(undefined);
 },[value]);

 const commit=(degrees:number)=>{
  ownCommit.current=true;
  onCommit(degrees);
  queueMicrotask(()=>{ownCommit.current=false;});
 };
 const commitDraft=(raw:string)=>{
  const number=parseAngleDraft(raw);
  if(number!==null&&number>=min&&number<=max)commit(number);
 };

 return <input type="text" inputMode="decimal" data-1p-ignore="true" aria-label={label} disabled={disabled}
  value={draft??String(precision===undefined?value:Number(value.toFixed(precision)))}
  onFocus={()=>{
   cancelled.current=false;
   startValue.current=value;
  }}
  onChange={event=>{
   const raw=event.currentTarget.value;
   setDraft(raw);
   if(live)commitDraft(raw);
  }}
  onBlur={event=>{
   if(!cancelled.current&&draft!==undefined)commitDraft(event.currentTarget.value);
   cancelled.current=false;
   startValue.current=undefined;
   setDraft(undefined);
  }}
  onKeyDown={event=>{
   if(event.key==='Escape'){
    event.preventDefault();
    event.stopPropagation();
    cancelled.current=true;
    if(live&&startValue.current!==undefined&&Math.abs(startValue.current-value)>1e-9){
     commit(startValue.current);
    }
    setDraft(undefined);
    event.currentTarget.blur();
    return;
   }
   if(event.key==='Enter'){
    event.preventDefault();
    event.currentTarget.blur();
    onEnter?.();
   }
  }}/>;
}

export function AngleInput(props:DecimalProps){return <DecimalInput precision={2} {...props}/>;}
