import type {ComponentPropsWithRef,KeyboardEvent} from 'react';
import './segmented-control.css';

type GroupProps=Omit<ComponentPropsWithRef<'div'>,'role'|'aria-label'> & {
 label:string;
 size:'inline'|'short'|'regular'|'wide'|'fill'|'tool';
};
type OptionProps=Omit<ComponentPropsWithRef<'button'>,'type'|'aria-pressed'> & {selected:boolean};

// Arrow keys navigate without committing costly changes (e.g. reloading a language).
// Native buttons retain Tab, Enter and Space. Ignore nested forms such as custom row count.
function navigate(event:KeyboardEvent<HTMLDivElement>){
 if(event.defaultPrevented||event.ctrlKey||event.altKey||event.metaKey)return;
 const group=event.currentTarget;
 const items=Array.from(group.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled):not([hidden])'));
 const index=items.indexOf(event.target as HTMLButtonElement);
 if(index<0)return;
 let next:number;
 switch(event.key){
  case 'ArrowRight':next=(index+1)%items.length;break;
  case 'ArrowLeft':next=(index+items.length-1)%items.length;break;
  case 'Home':next=0;break;
  case 'End':next=items.length-1;break;
  default:return;
 }
 event.preventDefault();event.stopPropagation();items[next].focus();
}

export function SegmentedControl({label,size,className='',onKeyDown,...props}:GroupProps){
 return <div {...props} role="group" aria-label={label} data-size={size}
  className={('pv-segments '+className).trim()} onKeyDown={e=>{onKeyDown?.(e);navigate(e);}}/>;
}

export function Segment({selected,className='',...props}:OptionProps){
 return <button {...props} type="button" className={('pv-segment '+className).trim()} aria-pressed={selected}/>;
}

/** The two values are ordered left to right, independently of their boolean meaning. */
export function BinaryChoice({label,labels,first,onChange,disabled,size='short'}:{
 label:string;labels:readonly [string,string];size?:'inline'|'short'|'regular'|'wide';first:boolean;onChange:(first:boolean)=>void;disabled?:boolean;
}){
 return <SegmentedControl label={label} size={size}>
  {labels.map((text,i)=><Segment key={i} selected={first===(i===0)} disabled={disabled}
   onClick={()=>{if(first!==(i===0))onChange(i===0);}}>{text}</Segment>)}
 </SegmentedControl>;
}
