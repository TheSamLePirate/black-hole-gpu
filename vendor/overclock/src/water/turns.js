// How the bodies of water stand now against how they were described: for the
// shaders (flow-wgsl.js `Turns`) and for whoever asks on the page. What the
// numbers are comes out of plan.js `turns`; where they come from, shared.js.
import {uniformBlock,once} from './gpu-kit.js'
import {TURN_FIELDS,MAX_TURNS} from './flow-wgsl.js'

const NOTHING=[0,1,-1e9,0],AFTER=30
// plan: to know which body is a sea.
export function waterTurns(renderer,{plan=null}={}){
  const block=uniformBlock(renderer.backend.device,'Turns',TURN_FIELDS,'water turns'),now=new Float32Array(MAX_TURNS*4),was=new Float32Array(MAX_TURNS*4),mud=new Float32Array(MAX_TURNS)
  let any=false,moving=false,low=false,since=-Infinity
  for(let b=0;b<MAX_TURNS;b++){now.set(NOTHING,b*4);was.set(NOTHING,b*4)}
  for(const b of plan?.bodies??[])if(b.index&&b.type==='sea')now[b.index*4+3]=was[b.index*4+3]=1
  const send=()=>block.set({now,was,mud,any:any?1:0,moving:moving?1:0}).flush()
  send()
  return {buffer:block.buffer,
    // Whether anything stands otherwise than described; whether it moved
    // with the last `set`.
    get any(){return any},get moving(){return moving},
    // Whether some of it stands so low that ground lies dry which is its bottom.
    get low(){return low},
    // list: by index {rise, speed, back, mud}, or null: all as described. Once a
    // frame, before the windows. True when something moved. (What a flood
    // leaves behind runs off for a while after all is as before.)
    set(list,time=0){
      const before=moving,had=any
      if(list)since=time
      was.set(now);any=!!list||Math.abs(time-since)<AFTER;moving=low=false
      for(let b=1;b<MAX_TURNS;b++){
        const t=list?.[b],o=b*4,dirt=Math.fround(t?.mud??0)
        if(dirt!==mud[b]){mud[b]=dirt;moving=true}
        if(t&&(t.rise<-.05||t.speed<.8))low=true
        now[o]=t?t.rise:0;now[o+1]=t?t.speed:1;now[o+2]=t?Math.max(t.back,-1e9):-1e9
        if(now[o]!==was[o]||now[o+1]!==was[o+1]||now[o+2]!==was[o+2])moving=true
      }
      if(moving||before||any!==had)send()
      return moving
    },
    // Whatever moved has been taken in already.
    hold(){if(moving){was.set(now);moving=false;send()}},
    // Metres a body stands higher at a place where its level at rest is
    // `level`, and how many times as fast it runs.
    rise:(b,level)=>Math.max(now[b*4],now[b*4+2]-level),
    speed:b=>now[b*4+1],
    // How muddy it is; less than nothing: only where it runs (plan.js).
    mud:b=>mud[b],
    dispose(){block.destroy()}
  }
}
// For water that never changes.
export const noTurns=renderer=>once(renderer.backend.device,'water no turns',()=>waterTurns(renderer))
