import {NumericInput} from './numeric-input';
import type {BaseImage} from './base-image';
import {newId} from './ids';
import {useEffect,useRef,useState} from 'react';
import {Icon} from './workbench-ui';
import {loadDrawing} from './drawing-import';
import {parseImageOverlays,type ImageOverlay} from './image-overlays';
import {tx} from './i18n';
import {AngleInput} from './angle-input';
type Props={mainBase?:BaseImage;onMainBaseChange:(patch:Pick<BaseImage,'opacity'|'visible'>)=>void;onCrop?:()=>void;onResetCrop?:()=>void;items:ImageOverlay[];selected:string|null;calibrate:(base:BaseImage)=>Promise<BaseImage|undefined>;attach:(base:BaseImage)=>void;onChange:(items:ImageOverlay[])=>void;onSelect:(id:string|null)=>void;onClose:()=>void};
export function ImageOverlayPanel({mainBase,onMainBaseChange,onCrop,onResetCrop,items,selected,calibrate,attach,onChange,onSelect,onClose}:Props){
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const input=useRef<HTMLInputElement>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 // The header eye shows or hides every picture at once; each row's eye does one.
 const shown=items.some(o=>o.visible),current=items.find(o=>o.id===selected),patch=(p:Partial<ImageOverlay>)=>onChange(items.map(o=>o.id===selected?{...o,...p}:o));
 const load=async(file?:File)=>{
  if(!file||busy)return;
  setBusy(true);setError('');
  try{
   if(!['image/png','image/jpeg','image/webp','application/pdf'].includes(file.type)&&!/[.]pdf$/i.test(file.name))throw new Error(tx('请选择 PNG、JPG、WebP 或单页 PDF'));
   if(file.size>8000000)throw new Error(tx('单张图片不超过 8 MB'));
   const image=await loadDrawing(file);
   if(!alive.current)return;
   const north=mainBase?.northAngle??0;
   const layer=await calibrate(mainBase?{...image,northAngle:north}:image);
   if(!alive.current||!layer?.metersPerPixel)return;
   if(!mainBase){attach(layer);onSelect(null);return;}
   const width=layer.width*layer.metersPerPixel,depth=layer.height*layer.metersPerPixel;
   const o:ImageOverlay={id:newId(),name:file.name,url:layer.url,x:0,z:0,yaw:((layer.northAngle??0)-north)*Math.PI/180,width,depth,originalWidth:width,opacity:.7,visible:true};
   onChange(parseImageOverlays([...items,o]));onSelect(o.id);
  }catch(e){if(alive.current)setError((e as Error).message);}
  finally{if(alive.current)setBusy(false);}
 };
 return <section className="image-overlay-panel underlay-adjustments" aria-label={tx('底图')} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy&&items.length<8)void load(e.dataTransfer.files[0]);}}><header><strong>{tx('底图')}</strong>{items.length>0&&<button className="icon-button" title={shown?tx('隐藏叠加图片'):tx('显示叠加图片')} aria-label={shown?tx('隐藏叠加图片'):tx('显示叠加图片')} aria-pressed={!shown} onClick={()=>onChange(items.map(o=>({...o,visible:!shown})))}><Icon name={shown?'eye':'eye-off'}/></button>}<button type="button" className="base-add" disabled={busy||items.length>=8} onClick={()=>input.current?.click()}><Icon name="plus"/>{busy?tx('正在导入…'):tx('添加')}</button></header><div className="underlay-body"><input ref={input} hidden type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.pdf" aria-label={tx('导入叠加图片')} onChange={e=>{void load(e.target.files?.[0]);e.target.value='';}}/> {mainBase&&<div className="main-base-actions">
  <header><h3>{tx('主底图')}</h3><button className="icon-button" title={tx('显示主底图')} aria-label={tx('显示主底图')} aria-pressed={mainBase.visible!==false} onClick={()=>onMainBaseChange({visible:mainBase.visible===false})}><Icon name={mainBase.visible===false?'eye-off':'eye'}/></button></header>
  <label className="overlay-opacity">{tx('主底图透明度')} <output>{Math.round((1-(mainBase.opacity??1))*100)}%</output>
   <input aria-label={tx('主底图透明度')} type="range" min="0" max="100" value={Math.round((1-(mainBase.opacity??1))*100)} onChange={e=>onMainBaseChange({opacity:1-Number(e.target.value)/100})}/>
  </label>
  <button onClick={onCrop}><Icon name="crop"/>{tx('修剪底图')}</button>
  {onResetCrop&&<button onClick={onResetCrop}><Icon name="reset"/>{tx('恢复完整底图')}</button>}
 </div>}
 {!mainBase&&!items.length&&<div className="base-empty">
  <p>{tx('可拖入单页 PDF 或图片')}</p>
  <button type="button" disabled={busy} onClick={onClose}>{tx('直接进入区域')}<Icon name="chevron-right"/></button>
 </div>}
 <div className="overlay-list">{items.map(o=><div key={o.id} className={o.id===selected?'selected':''}><button aria-label={tx('调整 ')+o.name} title={o.name} onClick={()=>onSelect(o.id)}>{o.name}</button><button className="icon-button" aria-label={(o.visible?tx('隐藏 '):tx('显示 '))+o.name} title={(o.visible?tx('隐藏 '):tx('显示 '))+o.name} onClick={()=>onChange(items.map(i=>i.id===o.id?{...i,visible:!i.visible}:i))}><Icon name={o.visible?'eye':'eye-off'}/></button></div>)}</div>
 {current&&<div className="overlay-fields"><label className="overlay-opacity">{tx('透明度')} <output>{Math.round((1-current.opacity)*100)}%</output><input aria-label={tx('图片透明度')} type="range" min="0" max="95" step="1" value={Math.round((1-current.opacity)*100)} onChange={e=>patch({opacity:1-Number(e.target.value)/100})}/></label>
 <label className="overlay-number-row"><span>{tx('比例 %')}</span><NumericInput key={current.id} aria-label={tx('图片比例')} min="1" max="10000" value={Number((current.width/current.originalWidth*100).toFixed(1))} onChange={e=>{const n=e.currentTarget.valueAsNumber,w=current.originalWidth*n/100,d=w*current.depth/current.width;if(Number.isFinite(n)&&n>0&&w>=.1&&d>=.1&&w<=10000&&d<=10000)patch({width:w,depth:d});}}/></label>
 <label className="overlay-number-row"><span>{tx('旋转 °')}</span><AngleInput key={current.id} label={tx('图片旋转角度')} value={-current.yaw*180/Math.PI} onCommit={n=>patch({yaw:-(n%360)*Math.PI/180})}/></label>
 <label className="overlay-number-row"><span>{tx('宽度 m')}</span><NumericInput key={current.id} aria-label={tx('叠加图片宽度')} step="0.1" value={Number(current.width.toFixed(2))} onChange={e=>{const w=e.currentTarget.valueAsNumber,d=w*current.depth/current.width;if(Number.isFinite(w)&&w>=.1&&w<=10000&&d>=.1&&d<=10000)patch({width:w,depth:d});}}/></label>
 <div className="overlay-number-row overlay-readonly-row"><span>{tx('长度 m')}</span><output aria-label={tx('叠加图片长度')}>{current.depth.toFixed(2)}</output></div>
 <small>{tx('拖动图片定位，拖动角点等比缩放')}</small><button className="overlay-delete" onClick={()=>{onChange(items.filter(o=>o.id!==selected));onSelect(null);}}>{tx('删除图片')}</button></div>}{error&&<p role="alert">{error}</p>}</div></section>;
}
