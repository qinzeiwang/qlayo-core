import type {Point} from './domain';
import {cross,validOutline} from './polygon';
import {MAX_ROOF_SIDE} from './roof-limits';

export const MIN_CANOPY_HEIGHT=.2;
export type CanopyLane={axis:'x'|'z';start:number;end:number};
/** The frame and the walks follow the saved placement, in the first array's own coordinates. */
export type CanopyPlan={
 boundary:Point[];
 high:number;
 highZ:number;
 slope:number;
 southSlope?:number;
 double:boolean;
 lanes:CanopyLane[];
 baseHeight?:number;
 supportOutline?:Point[];
 /** Bearing polygon for pads and columns when the canopy overhangs. */
 bearingOutline?:Point[];
 supportExclusions?:Point[][];
 /** Pad centres in frame coordinates, elevations relative to the host roof. */
 footings?:(Point&{level:number})[];
};

export function canopyFrameSpec(high:number){
 if(high<=2)return {type:'rack',bay:2.2,post:.052,beamWidth:.041,beamDepth:.062,pad:.28,padHeight:.12} as const;
 if(high<3)return {type:'medium',bay:4,post:.12,beamWidth:.10,beamDepth:.14,pad:.36,padHeight:.14} as const;
 return {type:'raised',bay:6,post:.18,beamWidth:.14,beamDepth:.22,pad:.44,padHeight:.16} as const;
}

export const canopyBeamInset=(spec:ReturnType<typeof canopyFrameSpec>)=>spec.type==='rack'?.05:.10;

export function validCanopyPlan(value:CanopyPlan){
 const coordinate=(n:number)=>Number.isFinite(n)&&Math.abs(n)<=Math.SQRT2*MAX_ROOF_SIDE+1e-7;
 const ring=value?.boundary;
 const validRing=(points:Point[])=>Array.isArray(points)&&points.every(p=>p&&coordinate(p.x)&&coordinate(p.z))
  &&validOutline({width:2*Math.SQRT2*MAX_ROOF_SIDE,depth:2*Math.SQRT2*MAX_ROOF_SIDE,outline:points});
 const validBearingRing=(points:Point[])=>Array.isArray(points)&&validOutline({width:4*Math.SQRT2*MAX_ROOF_SIDE,depth:4*Math.SQRT2*MAX_ROOF_SIDE,outline:points});
 return !!value&&Array.isArray(value.boundary)&&value.boundary.length===4
  &&value.boundary.every(p=>p&&coordinate(p.x)&&coordinate(p.z))
  &&ring.every((a,i)=>{
   const b=ring[(i+1)%4],c=ring[(i+2)%4];
   return cross(a,b,c)>1e-7&&Math.hypot(b.x-a.x,b.z-a.z)<=MAX_ROOF_SIDE+1e-7;
  })
  &&coordinate(value.highZ)&&Number.isFinite(value.high)&&value.high>=MIN_CANOPY_HEIGHT-1e-7&&value.high<=500+1e-7
  &&Number.isFinite(value.slope)&&value.slope>=0&&value.slope<=1&&typeof value.double==='boolean'
  &&(value.southSlope===undefined||value.double&&Number.isFinite(value.southSlope)&&value.southSlope>=0&&value.southSlope<=1)
  &&(value.baseHeight===undefined||Number.isFinite(value.baseHeight)&&Math.abs(value.baseHeight)<=100)
  &&(value.supportOutline===undefined||validRing(value.supportOutline))
  &&(value.bearingOutline===undefined||validBearingRing(value.bearingOutline))
  &&(value.supportExclusions===undefined||Array.isArray(value.supportExclusions)&&value.supportExclusions.length<=100
   &&value.supportExclusions.every(points=>Array.isArray(points)&&points.length>=3&&points.length<=64&&points.every(p=>p&&coordinate(p.x)&&coordinate(p.z))))
  &&(value.footings===undefined||Array.isArray(value.footings)&&value.footings.every(p=>p&&coordinate(p.x)&&coordinate(p.z)&&Number.isFinite(p.level)&&Math.abs(p.level)<=500))
  &&Array.isArray(value.lanes)&&value.lanes.length<=21&&value.lanes.every(lane=>lane&&['x','z'].includes(lane.axis)
   &&coordinate(lane.start)&&coordinate(lane.end)&&lane.end-lane.start>=.3-1e-7&&lane.end-lane.start<=2+1e-7);
}
