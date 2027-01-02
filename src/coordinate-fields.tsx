import {tx} from './i18n';
import {UnitInput} from './unit-input';

type Props={lon:string;lat:string;setLon:(v:string)=>void;setLat:(v:string)=>void;onAccept?:()=>void;autoFocus?:boolean};
export function validCoordinates(lon:string,lat:string){
 return !!lon.trim()&&!!lat.trim()&&Math.abs(Number(lon))<=180&&Math.abs(Number(lat))<=90;
}
export function CoordinateFields({lon,lat,setLon,setLat,onAccept,autoFocus}:Props){
 function field(longitude:boolean){
  const max=longitude?180:90;
  return <label className="coordinate-field">{longitude?tx('经度'):tx('纬度')}
   <UnitInput label={longitude?tx('经度 °'):tx('纬度 °')} unit="°" min={-max} max={max} optional
    autoFocus={longitude&&autoFocus} value={longitude?lon:lat} onPreview={longitude?setLon:setLat} onAccept={onAccept}
    error={tx('请输入 {0}–{1} 之间的数值',-max,max)}/>
  </label>;
 }
 return <>{field(true)}{field(false)}</>;
}
