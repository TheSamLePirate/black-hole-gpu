// How the water lies around a wave that turns over, as plain numbers: for the table that
// leads the live water there (barrels.js), and for whoever asks how high the water stands
// where such a wave runs, on any machine (`liesBy`).
//
// Lengths are heights of the wave, stages those of barrel-shape.js.
import {BARREL} from './barrel-shape.js'
import {column,whiteToe,whiteFront,whiteBack} from './barrel-after.js'

const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),ss=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)},mix=(a,b,t)=>a+(b-a)*t
// Of its height above the level at rest (`barrel_UP` in barrels-wgsl.js).
const UP=.84

// The table as numbers: `at(row, point)` gives [x, y, water, thick, sky, deep]
// of a row and a point of it (whole numbers, both), `stageOf(row)` its stage.
export function barrelTable(){
  const bytes=Uint8Array.from(atob(BARREL.data),c=>c.charCodeAt(0)),data=new Int16Array(bytes.buffer),{points,scale,stages,late,later,first,step}=BARREL
  return {...BARREL,data,rows:stages+late,stageOf:k=>first+step*Math.min(k,stages-1)+later*Math.max(k-stages+1,0),at(k,p){
    const o=4*(k*points+p),q=data[o+3]&0xffff
    return [data[o]*scale,data[o+1]*scale,data[o+2]*scale,((q>>10)/63)**2*4,(q>>5&31)/31,(q&31)*.04]
  }}
}
// How much of what stands there is what it became when its lip came down.
const over=t=>ss(-.1,.5,t)
// For each place ahead of the crest four numbers, in heights: how high the water
// stands there; how high its lowest surface is, which under a lip is another;
// how high the live water is to stand, which can have but one level and no air
// in it; and how much of what is seen there is white water that stands up.
// `columns` from REACH behind to REACH ahead for each row.
export function barrelLines(table=barrelTable(),columns=128){
  const {rows,points,reach,lands}=table,out=new Float32Array(columns*rows*4)
  for(let k=0;k<rows;k++){
    const top=new Float64Array(columns).fill(-1e9),low=new Float64Array(columns).fill(1e9)
    let last=table.at(k,0)
    for(let p=1;p<points;p++){
      const next=table.at(k,p),a=(last[0]/reach+1)/2*columns-.5,b=(next[0]/reach+1)/2*columns-.5
      const from=Math.ceil(Math.min(a,b)-1e-9),to=Math.floor(Math.max(a,b)+1e-9)
      for(let c=Math.max(from,0);c<=Math.min(to,columns-1);c++){
        const t=Math.abs(b-a)<1e-9?0:(c-a)/(b-a),y=last[1]+(next[1]-last[1])*Math.min(1,Math.max(0,t))
        top[c]=Math.max(top[c],y);low[c]=Math.min(low[c],y)
      }
      last=next
    }
    // (The table ends within the first and the last column.)
    for(const row of [top,low])for(let c=0;c<columns;c++)if(Math.abs(row[c])>1e8){let d=1;while(Math.abs(row[Math.min(columns-1,c+d)])>1e8&&Math.abs(row[Math.max(0,c-d)])>1e8)d++;row[c]=Math.abs(row[Math.min(columns-1,c+d)])<1e8?row[Math.min(columns-1,c+d)]:row[Math.max(0,c-d)]}
    const t=table.stageOf(k)-lands,late=Math.max(t,0),down=over(t),toe=whiteToe(late),begin=toe-whiteFront(late)-whiteBack(late).reduce((a,b)=>a+b)
    for(let c=0;c<columns;c++){
      const x=((c+.5)/columns*2-1)*reach
      // (Under the lip there is air: half of it, or the water would be too much.)
      out.set([top[c],low[c],.5*(top[c]+low[c])*(1-down)+column(x,late)*down,t<=0?0:ss(0,.7,t)*ss(begin,begin+.8,x)*(1-ss(toe+.1,toe+.16,x))],4*(k*columns+c))
    }
  }
  return {columns,rows,data:out}
}

// How much of a wave goes by all this at such a stage, and so far ahead of its crest, and as
// what (barrels-wgsl.js says why; every name is the same there, `strongWgsl`, `linesWgsl`).
// part: how much of its height turns over (`sized` in barrel-book.js).
export const rollsWhen=stage=>ss(-2.7,-1,stage)
export const standsOut=(stage,strength,part)=>mix(ss(0,.1,strength)*ss(.45,.8,part),ss(.14,.42,strength),ss(1.3,2.5,stage))
export function shapeStage(stage,strength){
  const most=mix(mix(-2.4,-.6,ss(.04,.46,strength)),3,ss(.46,.96,strength)),t=clamp(.5+(most-stage)/.8)
  return mix(most,stage,t)-.4*t*(1-t)
}
const backOld=stage=>ss(2,3.5,stage)
export const ribbonBack=(x,stage)=>ss(-2.7,mix(-.3,-1.3,backOld(stage)),x)
export const ledBack=(x,stage)=>ss(mix(-1.2,-2.7,backOld(stage)),mix(-.3,-1.3,backOld(stage)),x)
export function rollsTo(x,stage){
  const {lands}=BARREL,come=ss(lands+.1,lands+1.2,stage),end=mix(1.75,whiteToe(Math.max(stage-lands,0))+.1,come)
  return 1-ss(end,end+mix(1.2,.25,come),x)
}
// (What is drawn there: the live water, led by the one, and over it the ribbon, by the other.)
export const rollsWhere=(x,stage)=>(1-(1-ribbonBack(x,stage))*(1-ledBack(x,stage)))*rollsTo(x,stage)
// Before its foot the water lies low, for it is drawn in.
export const liesLow=x=>ss(1.3,2,x)*(1-ss(3.6,4.9,x))

// How high something rides there that floats: on the face of the wave as long as its lip hangs
// over that, and later nearly on top of the white water, which bears it although a third of it
// is air.
let rides=null
function ridden(x,stage){
  if(!rides){
    const table=barrelTable(),{columns,rows,data}=barrelLines(table),out=new Float32Array(columns*rows)
    for(let k=0,o=0;k<rows;k++){const down=over(table.stageOf(k)-table.lands);for(let c=0;c<columns;c++,o++)out[o]=mix(data[4*o+1],.9*data[4*o],down)}
    rides={columns,out}
  }
  const {stages,late,later,first,step,reach}=BARREL,{columns,out}=rides,a=Math.max((stage-first)/step,0)
  const r=a<stages-1?a:stages-1+Math.min((a-stages+1)*step/later,late-.001),k=Math.floor(r),f=r-k
  const c=clamp((x/reach+1)*.5*columns-.5,0,columns-1.001),i=Math.floor(c),g=c-i,o=k*columns+i
  return mix(mix(out[o],out[o+1],g),mix(out[o+columns],out[o+columns+1],g),f)
}

// The level at a place near a wave that breaks, metres above that at rest. y: what the waves of
// the sea would have there if none broke (sea.js). x: heights of what turns over that the place
// lies ahead of the crest; stage, strength, high: of that wave there, size: how high what turns
// over is; raised: how much all of them hold the water up there; h: how deep it is at rest.
// Where a beach takes it: sunk, how much lower its top lies by now (`sinks` in barrel-book.js);
// whole: the strength it had. There x is counted in the height it had. (It is not given back to
// the waves of the sea there, which are whole again beside a break in deep water: it comes down to the
// water that it ran into, and what it held up runs on up the beach.) counts: less and less than 1 once
// it is gone.
// speed, way: of the wave. run, [x, z] metres a second, is changed along with it.
export function liesBy(y,{x,stage,strength,whole=strength,counts=1,high,size,sunk=0,raised,h,speed,way},run=null){
  const own=standsOut(stage,whole,(size+sunk)/high)*rollsWhen(stage)*counts,top=raised+UP*high-sunk
  const to=(level,much,runs=level)=>{
    if(!(much>0))return
    if(run)for(const k of [0,1])run[k]+=(way[k]*speed*(runs-raised)/Math.max(h+runs,.15)-run[k])*much
    y+=(level-y)*much
  }
  if(!(own>0))return y
  if(y>top-size)to(top-size,own*liesLow(x))
  const held=own*rollsWhere(x,stage)
  if(held>0){const white=ss(1.3,2.5,stage),rides=(1-white)*(white<1?ridden(x,shapeStage(stage,whole)):0)+white*(white>0?ridden(x,stage):0);to(top-size+size*rides,held,top-size+(size+sunk)*rides)}
  return y
}
