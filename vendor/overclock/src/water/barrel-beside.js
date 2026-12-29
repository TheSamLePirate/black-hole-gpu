// The crests of a sea followed beside the page. A coast where storms may come has some
// hundreds of columns with thousands of crests, and to follow them takes seconds
// (barrel-crests.js): when a scene opens, when the eye goes to another part of the
// coast, and each time that somebody turns the wind. No frame and no loading screen should
// wait for that. So workers do it, and send what they did to each run, step by step. The page
// does the same to its own (`replay`), which takes next to nothing. No run hangs on another one:
// where there is much to do several share it, a run for each in turn.
//
//   const beside = crestsBeside({state, winds}, () => new Worker(...), {many: 4})   on the page,
//   breakerBook({..., beside: beside.book()})                                       one for a sea
//   serveCrests(self)                                                               in each of them
//
// Nothing hangs on it but time. Both work out the same numbers from the same waves, so the book
// is the same to the last digit whoever followed a crest. What is needed now and has not come
// yet the page works out by itself, as it does all of it where no worker may start or where one
// fails; and what comes too late for that is let go.
//
// Messages to a worker, in lists: begin, blows (how it blows from now on), take (a run, or
// the waves of one that it has, to be followed from the beginning), follow (all runs of a book, up to a
// time), leave. It answers with {steps: [{run, before, known, notes}, ...]}, the last time with
// `done`: nothing is left to do.
import {bookRules,crestsOf} from './barrel-crests.js'
import {seaWinds} from './sea-winds.js'
import {valueAt} from './changes.js'

// ---------------------------------------------------------------- the page
// spawn: () => a Worker, or anything with postMessage and onmessage: asked for with the first run.
// winds: as the books have them (sea-winds.js), with `said`. many: how many of them share it.
// patience: milliseconds after which one that says nothing is not waited for any more, until it
// says something.
export function crestsBeside({state,winds=null},spawn,{patience=4000,many=1}={}){
  const runs=new Map(),hands=Array.from({length:Math.max(1,many)},()=>({port:null,out:[],asked:Infinity}))
  let last=0,turn=0,ended=false,failed=false
  const say=(h,m)=>{if(!failed&&!ended)h.out.push(m)},all=m=>{for(const h of hands)say(h,m)}
  function stop(){for(const h of hands){h.port?.terminate?.();h.port?.close?.();h.port=null;h.out=[]}runs.clear()}
  function fail(e){
    if(ended||failed)return
    failed=true;stop()
    console.warn('What breaks at a coast is worked out on the page: its worker does not go on. '+(typeof e==='string'?e:e?.message??'It did not load.'))
  }
  function hear(h,{error,steps=[],done=false}){
    if(error)return fail(error)
    h.asked=done?Infinity:performance.now()
    for(const s of steps)runs.get(s.run)?.come.push(s)
  }
  function send(){
    for(const h of hands){
      if(!h.out.length||failed||ended)continue
      if(!h.port){
        try{h.port=spawn()}catch(e){return fail(e)}
        h.port.onmessage=({data})=>hear(h,data)
        h.port.onerror=e=>fail(e)
        h.out.unshift({do:'begin',state,winds:winds?.said()??null})
      }
      const list=h.out;h.out=[]
      if(h.asked===Infinity)h.asked=performance.now()
      h.port.postMessage(list)
    }
  }
  return {
    // It blows otherwise from now on. (The first message says how anyway.)
    blows(){for(const h of hands)if(h.port)say(h,{do:'blows',winds:winds.said()})},
    dispose(){ended=true;stop()},
    // For one book, which calls `send` when it has said all that it has to say.
    book(){
      const id=++last,own=new Set();let told=NaN
      return {
        send,
        // A run that is to be followed from its beginning. of: what another one with the same
        // waves has as its `beside`.
        take(r,of=null){
          const run=++last,{c,n,X,Z,h,goes,re,im,phase,step,steep}=r,has=of&&runs.get(of.run)===of,hand=has?of.hand:hands[turn++%hands.length]
          say(hand,{do:'take',book:id,run,from:r.start,...(has?{of:of.run}:{waves:{c,n,X,Z,h,goes,re,im,phase,step,steep}})})
          r.beside={run,hand,come:[]};runs.set(run,r.beside);own.add(r.beside)
        },
        // How far all of them have to be known. What ended before `old` nobody asks for any more.
        follow(to,old){if(!(Math.abs(to-told)<.25)){told=to;all({do:'follow',book:id,to,old})}},
        // The next step of a run, if it is here.
        next(r){
          const come=r.beside?.come
          while(come?.length){const s=come.shift();if(s.before===r.known)return s}
          return null
        },
        // Whether the next one will come.
        follows:r=>!failed&&!ended&&own.has(r.beside)&&performance.now()-r.beside.hand.asked<patience,
        // All others may go.
        keep(some){
          const gone=new Map()
          for(const b of own)if(!some.has(b)){own.delete(b);runs.delete(b.run);gone.has(b.hand)?gone.get(b.hand).push(b.run):gone.set(b.hand,[b.run])}
          for(const [h,list] of gone)say(h,{do:'leave',book:id,runs:list})
          if(!own.size)told=NaN
        }
      }
    }
  }
}

// -------------------------------------------------------------- the worker
// port: what the messages come and go by: `self` in a worker. slice: milliseconds after which it
// sends what it has, and hears what has come in meanwhile.
export function serveCrests(port,slice=12){
  const books=new Map(),runs=new Map()
  let crests=null,winds=null,said=null,running=false
  const now=()=>performance.now()
  const blows=w=>{said=w;crests.blow=said?.even?null:winds}
  const on={
    begin({state,winds:w}){
      said=w
      winds=w&&seaWinds(state,{usual:time=>valueAt(said.usual.from,said.usual.changes,time),storms:()=>said.storms})
      crests=crestsOf({rules:bookRules({state,winds}),winds});blows(w)
    },
    blows({winds:w}){blows(w)},
    take({book,run,from,of,waves}){
      const r=crests.afresh({...(waves??runs.get(of)),run,from})
      runs.set(run,r)
      if(!books.has(book))books.set(book,{to:-Infinity,runs:new Set()})
      books.get(book).runs.add(r)
    },
    follow({book,to,old}){
      const b=books.get(book)
      if(!b)books.set(book,{to,runs:new Set()});else{b.to=to;for(const r of b.runs)crests.tidy(r,old)}
    },
    leave({book,runs:gone}){const b=books.get(book);for(const n of gone){b?.runs.delete(runs.get(n));runs.delete(n)}if(b&&!b.runs.size)books.delete(book)}
  }
  // The first that is behind: those that came first are what is looked at.
  function behind(){
    for(const b of books.values())for(const r of b.runs)if(!(r.known>=b.to))return r
    return null
  }
  async function go(){
    if(running)return
    running=true
    try{
      for(;;){
        const start=now(),steps=[];let r
        while((r=behind())&&now()-start<slice){
          const before=r.known,notes=[]
          crests.advance(r,r.from,notes);steps.push({run:r.run,before,known:r.known,notes})
        }
        port.postMessage({steps,done:!r})
        if(!r)break
        await breathe()
      }
    }catch(e){wrong(e)}finally{running=false}
  }
  const wrong=e=>port.postMessage({error:String(e?.stack??e)})
  port.onmessage=({data})=>{try{for(const m of data)on[m.do](m);go()}catch(e){wrong(e)}}
}
// Lets what has come in be heard.
const breathe=globalThis.setImmediate?()=>new Promise(go=>setImmediate(go)):
  ()=>new Promise(go=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();go()};c.port2.postMessage(0)})
