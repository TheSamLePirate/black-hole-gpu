// The book of breakers: which waves of a sea break where, when, how high and how
// strongly, worked out from the sea, the ground and the clock alone.
//
//   const book = breakerBook({state, maps})      as for seaAt (sea.js)
//   book.want({at: [x, z], reach, from, to})     what it has to know: works on
//                                it for some milliseconds, true when all is there
//   book.table(time, {at, reach})                for the graphics card, or
//   book.sheet()                                 the same, a bit in each frame
//   book.at(x, z, time)                          the breaker that a place is in, or null
//   book.near({at, reach}, time)                 all breakers around a place
//   book.covers({at, reach}, time)               whether it can tell either
//
// When a crest begins to break is no matter of the present moment. It comes over
// a ground that raises it, and at one place of its way it is too high for the
// water there. From then on it is a breaker, however high it is later, until it
// has run over deeper water for a while. And what breaks spreads along the crest.
// Whoever looks at the present alone has to guess all that anew in each frame,
// and guesses differently from one frame, one place and one player to the next.
// So each crest is followed here once, from the open sea to the beach, and what
// happens to it is written down. All who know the same sea, the same ground and
// the same clock have the same book: when they came, where they stand and how
// fast their machine is does not enter into it.
//
// The plane is ruled by the way that most waves go: columns side by side along
// the crests, and in each of them sites from the sea to the shore. Both lie on
// whole steps of the world. At a site all waves together are one that turns
// (`rolls` in sea-wgsl.js), and a crest is there when its angle is nothing: that
// is solved for the moment. A crest is a chain of those moments through the
// sites of a column, and beside it runs the same crest in the next column.
//
// It is as high as it would be if none ever broke, until that is more than the water
// under it carries: there it breaks. So the high ones of a set break far out, and the
// low ones close to the beach. What is broken loses height from site to site, as was
// measured on real beaches (`wear` in sea.js), until it is low for the depth; what it
// lost is lost for good, and it breaks again where it gets too shallow for the rest.
import {wander,SWELLS,freeHeight,raisedBy,crestBreaks,steeper,stands as standsAt,wear,BREAKS_AT,WORN,SHALLOWS} from './sea.js'
import {bookRules,crestsOf,FINE,COS,SIN,YOUNGEST,OLDEST,SITE,HEIGHT,DEPTH,NEED,NUMBER,CLOCK,SUM,RAISED} from './barrel-crests.js'
import {crestsBeside} from './barrel-beside.js'
import {gnoise,NUMBERS} from './noise.js'
import {BARREL} from './barrel-shape.js'
import {whiteToe,column as column_} from './barrel-after.js'
import {liesBy} from './barrel-lines.js'
export {YOUNGEST,OLDEST}

const LANDS=BARREL.lands
const G=9.81,TURN=2*Math.PI
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
const mix=(a,b,t)=>a+(b-a)*t

// How ready a crest is to break: nothing where it is as high as it can be there, and
// that much less the lower it is. most: how high it can be.
const ready=(high,most)=>2.2*(high/most-1)
// One that is lower than this against the depth gets whole again: some way lower than it gets
// by breaking (WORN). So it takes deeper water, behind a bar, or a lull among the waves. Over ground
// that only rises it runs on white to the beach.
const WHOLE=.42
// How high what turns over there is, of a wave so high (`sized` in barrels-wgsl.js):
// a weak one breaks at its top alone. From FULL on it is as high as the wave.
const FULL=.55
export function sized(high,stage,strength){
  return high*Math.max(Math.min(strength/FULL,1)*mix(mix(.35,1,ss(.8,7.5,stage)),1,ss(.5,.85,strength)),.03)
}
// How much lower the top of one lies that a beach has taken so much of its strength from: there
// it comes down to the water that it ran into (`front_sinks` in barrels-wgsl.js).
export const sinks=(high,stage,strength,taken)=>taken>0?sized(high,stage,Math.min(strength+taken,1))-sized(high,stage,strength):0

// Where it only just breaks, and towards the ends of what broke, it does so in patches,
// and between them the water is whole: how strongly at such a place of its crest
// (`ragged` in barrels-wgsl.js). s: metres along it, u: its number.
export function ragged(strength,s,u,stage,high){
  const late=ss(.9,2.4,stage)
  if(strength<=0||strength>=.6||late<=0)return strength
  const l=Math.log2(Math.min(16,Math.max(.25,high))),k=Math.floor(l),f=ss(.15,.85,l-k),x=s*2**-k/8,v=1.9*u+.35*stage
  const n=1.35*mix(gnoise(x+3*k,v),gnoise(.5*x+3*k+3,v),f)/Math.sqrt(f*f+(1-f)*(1-f))
  return strength*mix(1,ss(-1,1,n+mix(-.8,2,ss(0,.6,strength))),late)
}

// Ready by more than this it breaks.
const SURE=.04
// So many heights farther on over water that is deep enough it is whole again.
const CALM=8
// What has turned over takes along what stands beside it, so many stages later
// for each height of the wave (the length of the barrel that one can look into),
// and that goes on for so many stages.
export const PEEL=.34
const FOLLOWS=12
// The least height of a wave that turns over, metres.
export const LEAST=.14
// How many crests the table has room for, and columns.
export const ROWS=32,COLUMNS=256
// Numbers for each place: [0] metres along the way, [1] stage, [2] height (nothing:
// no crest there), [3] strength; [4..7] how much more those are than one step of
// time ago (`sheet`); [8] the crest's number; [9] how far behind it the next crest
// follows, and [10] how far ahead the one before it runs, metres; [11] how many
// seconds ago it came down there (less than nothing: it will), and [12] how many it
// was whole again (less than nothing: it is not yet), [13] and [14] the same of the
// other of the last two times that it broke, [15] and [16] how much foam each of them
// left (it gets less towards the ends of the stretch that broke); [17] how much higher
// than at rest the waves hold the water there, metres; [18] how much of its strength a
// beach has taken: it gets lower there, and is as white as it was; [19] nothing.
// Of a crest that has gone the foam is still there: as long as that matters it goes on
// in thought, with a strength of -1.
export const CELL=20
// Seconds from one table to the next, for who draws them (barrels.js).
export const STEP=.2
// How long the foam that a crest left is of interest after it has gone, seconds; and after
// it came into another one, whose foam lies in the same place.
const TRAIL=20,JOINED=3
// Came down: so many stages after it began.
const DOWN=1.9,NEVER=-1e3
// Over so many columns to each side the foam of a crest closes where it did not break.
const CLOSES=2
// Of two that stand beside each other neither is much younger: so many stages for each
// height of the wave, or they have nothing to do with one another.
const APART=2
// Where a breaker that comes to the beach ends: so deep, metres, the water is there at rest.
const TOE=.1
// So much can change in a second in what is drawn: how strongly a crest breaks, and metres that its line
// goes round a corner. (Where waves run through one another, what stands beside what changes at once.)
const TURNS=1.2,SWAYS=2
// Whoever asks for what breaks around a place that no eye is near to, on a server, gets
// a book for that stretch of the coast: squares of the world so wide, metres, in which
// one can ask as far around as MOST_AROUND, for up to so many seconds ago.
const AREA=256,PAST=3,BACK=12
export const MOST_AROUND=128
const BESIDE=[[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]

// The books of a sea, one for each chart of its ground (sea-ground.js).
//   charts: seaCharts(...); rising, tide: time => how high the waves go, 0..1, and
//   where the water stands, metres, as all players know it; version: () => another
//   number each time that either of them is said anew, for any time. winds: how hard it
//   blows where and when (sea-winds.js), or null, blown: the same as version for that.
//   beside: () => a worker that follows its crests (barrel-beside.js), as on a page.
export function seaBreakers({state,rising=()=>1,tide=()=>0,version=()=>0,winds=null,blown=()=>0,kept=4,beside=null,many=1}){
  // (Of a wind that is nothing but a function nobody else can be told.)
  const apart=beside&&(!winds||winds.said)?crestsBeside({state,winds},beside,{many}):null
  let heard=blown()
  const blows=()=>{const w=blown();if(w!==heard){heard=w;apart?.blows()}return w}
  const shelf=new Map(),areas=new Map(),fresh=chart=>({blown:blows(),version:version(),book:breakerBook({state,maps:chart.maps,rising,lift:time=>tide(time)-chart.level,winds,beside:apart?.book()??null})})
  const upToDate=b=>{
    const v=version(),w=blows()
    if(b.version!==v){b.version=v;b.book.changed()}
    if(b.blown!==w){b.blown=w;b.book.anew()}
    return b
  }
  // The book of the square of the world that a place lies in, with some more done
  // in it, for so many milliseconds.
  function area(chart,[x,z],time,budget){
    const [a,b]=[x,z].map(v=>Math.floor(v/AREA)),key=chart.key+','+a+','+b
    let o=areas.get(key)
    if(!o){o={...fresh(chart),at:[(a+.5)*AREA,(b+.5)*AREA],newest:time};areas.set(key,o)}
    upToDate(o);o.asked=performance.now()
    // (Now and then somebody asks for a moment ago. Another clock begins anew.)
    const other=Math.abs(time-o.newest)>20,{book}=o
    o.newest=other?time:Math.max(time,o.newest)
    // (All of it is there for the first time after a second or so. From then on it keeps
    // up: a new wave takes some milliseconds, now and then. When it blows otherwise all
    // that is done anew beside it.)
    if(other)o.whole=false
    if(book.want({at:o.at,reach:AREA*Math.SQRT1_2+MOST_AROUND+8*book.COLUMN,from:Math.max(o.newest-PAST,other?-Infinity:book.begun??-Infinity),to:o.newest},o.whole&&!book.follows?Infinity:budget,o.whole?Infinity:budget))o.whole=true
    // (Who asks what will break in ten seconds asks for this moment too.)
    book.tidy(o.newest-BACK)
    for(const [k,q] of areas)if(o.asked-q.asked>30e3){areas.delete(k);q.book.leave()}
    return book
  }
  // The book that is there already and knows a place: of its own square, or of one beside that,
  // for they all reach out so far.
  function there(chart,at,reach,time){
    const own=shelf.get(chart)
    if(own&&upToDate(own).book.covers({at,reach},time))return own.book
    const [a,b]=at.map(v=>Math.floor(v/AREA))
    for(const [i,j] of BESIDE){
      const o=areas.get(chart.key+','+(a+i)+','+(b+j))
      if(o&&upToDate(o).book.covers({at,reach},time))return o.book
    }
    return null
  }
  return {
    get bytes(){let n=0;for(const b of [...shelf.values(),...areas.values()])n+=b.book.bytes;return n},
    // For whoever asks about a place: the book that knows it, or null as long as none
    // does. It is worked on whenever somebody asks, for so many milliseconds.
    find(chart,{at,reach=0},time,budget=2){
      const own=shelf.get(chart)
      if(own&&upToDate(own).book.covers({at,reach},time))return own.book
      // (What whoever draws it is just at will be there in a moment: it is not done twice.)
      if(own?.book.comes({at,reach},time))return there(chart,at,reach,time)
      const book=area(chart,at,time,budget)
      return book.covers({at,reach},time)?book:there(chart,at,reach,time)
    },
    // The same as far as it is there already: nothing is worked out for it.
    known(chart,at,time){return there(chart,at,0,time)},
    // Until that is all there, and as it blows now. turn: gives way to other work.
    // (The book of a chart that somebody draws is worked on by him.)
    async ready(chart,places,time,turn){
      for(const at of places)for(;;){
        const book=this.find(chart,{at,reach:MOST_AROUND},time,8)
        if(book&&(book.fresh||book===shelf.get(chart)?.book))break
        await turn()
      }
    },
    // The book of a chart. The one that nobody asked for the longest time goes.
    of(chart){
      let b=shelf.get(chart)
      if(b)shelf.delete(chart)
      else b=fresh(chart)
      shelf.set(chart,b)
      for(const [c,q] of shelf){if(shelf.size<=kept)break;shelf.delete(c);q.book.leave()}
      return upToDate(b).book
    },
    dispose(){apart?.dispose()}
  }
}

// maps: finest first (sea-ground.js). rising: time => how high the waves go,
// 0..1. lift: time => how much higher the water stands than the maps have it, metres.
// winds: how hard it blows where and when (sea-winds.js), null: as hard as it ever does.
// beside: who follows its crests beside the page (barrel-beside.js `book`), null: nobody.
export function breakerBook({state,maps,rising=()=>1,lift=()=>0,winds=null,beside:aide=null}){
  const rules=bookRules({state,winds}),{order,waves,N,tall,slow,curl,way,main,side,omega0,PERIOD,usual_,STRIDE,COLUMN,most,LOOK,number,pace}=rules
  // How far around the eye a table with all its columns reaches, metres.
  const REACH=Math.min((COLUMNS/2-2)*COLUMN,768)
  // So far along the crest a break can come from, and so far a wave runs before it is as old
  // as it gets, or whole again.
  const ASIDE=Math.min(180,FOLLOWS*most/PEEL),BEHIND=(OLDEST*1.26+2)*most,LEAD=Math.ceil((6.5+CALM)*most/STRIDE),AFTER=Math.ceil((CALM+3)*most/STRIDE)
  // Each crest from the open sea to the beach (barrel-crests.js).
  const crests=crestsOf({rules,winds,measure}),{when}=crests
  // So many of those steps from one site to the next where it is so deep: what breaks there
  // is high, and needs no more. (Never more than a sixth of a wave.)
  function apart(h){
    const most=Math.min(2.2*Math.min(tall,.55*h),TURN/(6*number(waves[main],Math.max(h,.05))))*(1+1e-9)
    let m=1;while(m<4&&2*m*STRIDE<=most)m*=2
    return m
  }
  // How much of each wave runs with the others, by the root of the depth: a wave
  // that is short for it does not (`whole` in sea.js).
  const ROOTS=260,DEEP=6.5,fades=new Float32Array((ROOTS+2)*N)
  for(let q=0;q<N;q++)for(let i=0;i<ROOTS+2;i++){const m=number(waves[q],Math.max((i/ROOTS*DEEP)**2,SHALLOWS));fades[q*(ROOTS+2)+i]=Math.exp(-.72*m*m)}
  // Whether the highest waves can break there, where all of them together would be so
  // high; and the depth from which on they do not, whatever else.
  // (One wave in two hundred is higher than 1.6 of what is called their height.)
  const might_=(h,all)=>h>.05&&1.6*all>.8*BREAKS_AT*h,SAFE=4*1.6/(.8*BREAKS_AT)*tall
  const read=(m,t,o,i,j,p,q)=>{const a=o+j*m.width+i;return (t[a]*(1-p)+t[a+1]*p)*(1-q)+(t[a+m.width]*(1-p)+t[a+m.width+1]*p)*q}
  // Where a place lies in the maps, and how much each of them counts there.
  function spot(maps,x,z){
    const out=[];let left=1
    for(const m of maps){
      const e=Math.min(x-m.origin[0],z-m.origin[1],m.origin[0]+m.width*m.cell-x,m.origin[1]+m.height*m.cell-z)
      if(e<=0)continue
      const s=ss(0,1,e/(4*m.cell+16))*left,u=(x-m.origin[0])/m.cell-.5,v=(z-m.origin[1])/m.cell-.5
      const i=Math.min(m.width-2,Math.max(0,Math.floor(u))),j=Math.min(m.height-2,Math.max(0,Math.floor(v)))
      out.push({m,s,i,j,p:Math.min(1,Math.max(0,u-i)),q:Math.min(1,Math.max(0,v-j))});left-=s
      if(left<=1e-4){left=0;break}
    }
    return {out,left}
  }
  // How deep it is there: the finest of them says so.
  function ground(x,z){
    for(const m of maps){
      const u=(x-m.origin[0])/m.cell,v=(z-m.origin[1])/m.cell
      if(!m.depth||u<=0||v<=0||u>=m.width||v>=m.height)continue
      const i=Math.min(m.width-2,Math.max(0,Math.floor(u-.5))),j=Math.min(m.height-2,Math.max(0,Math.floor(v-.5)))
      return read(m,m.depth,0,i,j,Math.min(1,Math.max(0,u-.5-i)),Math.min(1,Math.max(0,v-.5-j)))
    }
    return 1e3
  }
  const talls=(x,z)=>{const {out,left}=spot(maps,x,z);return out.reduce((a,{m,s,i,j,p,q})=>a+s*read(m,m.tall,0,i,j,p,q),left*tall)}

  // ------------------------------------------------------------- a column
  // from, to: its sites. What the waves are there is worked out only where it is
  // shallow enough for them to break: in runs, each with so much water before it
  // that whatever comes in is whole, and so much behind that it is whole again.
  // was: the same column as it was known so far.
  // (Each begins where it begins, also when that is far before those sites: where one
  // broke and how high it is since then has to be the same for all. A shallow that goes on
  // and on is cut, every so many sites of the world.)
  const CUT=Math.round(1024/STRIDE)
  function column(c,from,to,was=null){
    const place=k=>{const y=k*STRIDE,s=c*COLUMN;return [way[0]*y+side[0]*s,way[1]*y+side[1]*s]},cut=(Math.floor(from/CUT)-1)*CUT
    let h=[],might=[],start=from
    const look=k=>{const [x,z]=place(k),d=ground(x,z);return [d,d<SAFE&&might_(d,talls(x,z))?1:0]}
    for(let k=from;k<=to;k++){const [d,m]=look(k);h.push(d);might.push(m)}
    // Out to where nothing breaks for so long that nothing reaches over it.
    const before=[],mights=[]
    for(let k=from-1,since=Math.max(0,might.indexOf(1));since<=LEAD+AFTER+1&&k>=cut&&might.includes(1);k--){const [d,m]=look(k);before.push(d);mights.push(m);start=k;since=m?0:since+1}
    h=Float32Array.from([...before.reverse(),...h]);might=[...mights.reverse(),...might]
    const n=h.length,runs=[]
    // How many steps of the way it is from the last site before the beach to where the water is no
    // more than TOE deep. A step can be five metres: a wave that ended at that site would be gone at
    // once, half a man high as it still is.
    const beyond=(k,d)=>{
      if(!(k<n-1&&h[k+1]<=.05&&d>TOE))return 0
      for(let i=1,was=d;i<=8;i++){const now=ground(...place(start+k+i/8));if(now<=TOE)return (i-1+(was-TOE)/(was-now))/8;was=now}
      return 0
    }
    for(let k=0;k<n;k++){
      if(!might[k])continue
      let a=k,b=k;while(b<n-1&&might[b+1])b++
      let first=a,last=b
      while(first>0&&a-first<LEAD&&h[first-1]>.05)first--
      while(last<n-1&&last-b<AFTER&&h[last+1]>.05)last++
      const before=runs.at(-1)
      if(before&&first<=before.last+1)before.last=last;else runs.push({first,last})
      k=b
    }
    return {c,from,to,runs:runs.filter(r=>r.last-r.first>2&&start+r.last>=from).map(r=>was?.runs.find(o=>o.first===start+r.first&&o.last===start+r.last)??run(c,start+r.first,h.subarray(r.first,r.last+1),place,beyond(r.last,h[r.last])))}
  }
  const tallness=new Float32Array(8192)
  // (How fast the ground rises there: over the last few heights of the waves, and what
  // breaks in shallow water is low.)
  const FEW=Math.ceil(16*tall/STRIDE),heights=h=>Math.max(usual_,Math.min(tall,.9*h))
  // first: its first step of the way, depths: at each step from there on. Its sites are some
  // of those: Y: where along the way each of them lies, goes: how many steps it is to the next.
  // toe: so many steps after the last of them lies one more, where the beach begins (0: there is none).
  function run(c,first,depths,place,toe=0){
    const all=depths.length,sites=[]
    for(let i=0;i<all;i++)if(!i||i===all-1||(first+i)%apart(depths[i])===0)sites.push(i)
    if(toe)sites.push(all-1+toe)
    const n=sites.length,h=Float32Array.from(sites,i=>depths[i]??TOE),Y=Float64Array.from(sites,i=>(first+i)*STRIDE),goes=Float32Array.from(sites,(i,k)=>k<n-1?sites[k+1]-i:1)
    const re=new Float32Array(n*N),im=new Float32Array(n*N),phase=new Float64Array(n),moods=new Float64Array(n*8),step=new Float32Array(n),X=new Float64Array(n),Z=new Float64Array(n),deep=new Float32Array(n)
    const steep=new Float32Array(n),low=Float64Array.from({length:FEW+all},(_,k)=>k<FEW?ground(...place(first+k-FEW)):depths[k-FEW])
    for(let k=0;k<n;k++){
      const i=Math.floor(sites[k]),d=Math.max(h[k],.02),over=heights(d),few=Math.ceil(16*over/STRIDE),less=Math.exp(-STRIDE/(4*over))
      let rises=0
      for(let j=FEW-few+1;j<FEW;j++)rises=rises*less+Math.max(0,low[i+j]-low[i+j+1])/STRIDE*(1-less)
      steep[k]=steeper(rises,d,slow)
    }
    for(let k=0;k<n;k++){
      const d=Math.max(h[k],.02);[X[k],Z[k]]=place(first+sites[k]);wander(X[k],Z[k],moods.subarray(k*8,k*8+8));deep[k]=Math.min(Math.sqrt(d)/DEEP,1)*ROOTS
      step[k]=goes[k]*STRIDE/pace(.5*(d+Math.max(h[Math.min(k+1,n-1)],.02)))
    }
    // (Wave by wave, for each has a map of its own.)
    const usual=1/Math.sqrt(1+SWELLS*SWELLS),turn=new Float64Array(n),big=new Float32Array(n)
    const spots=Array.from({length:n},(_,k)=>spot(maps,X[k],Z[k])),open=Float32Array.from(spots,o=>o.left),sill=Float32Array.from(open),worn=open.map(v=>.5*v),of=maps.map(m=>{
      const at=new Int32Array(n).fill(-1),w=new Float32Array(4*n),s=new Float32Array(n)
      spots.forEach(({out},k)=>{const o=out.find(o=>o.m===m);if(o){at[k]=o.j*m.width+o.i;s[k]=o.s;w.set([(1-o.p)*(1-o.q),o.p*(1-o.q),(1-o.p)*o.q,o.p*o.q],4*k);sill[k]+=o.s*read(m,m.sill,0,o.i,o.j,o.p,o.q);worn[k]+=o.s*read(m,m.worn,0,o.i,o.j,o.p,o.q)}})
      return {m,at,w,s,any:at.some(a=>a>=0)}
    }).filter(o=>o.any)
    for(let q=0;q<N;q++){
      const w=waves[q],[size,x1,x2,y1,y2]=w.wander,e=2*size,kx=w.k*w.x,kz=w.k*w.z,table=q*(ROOTS+2)
      for(let k=0;k<n;k++){
        const m=moods[k*8+e],o=moods[k*8+e+1],i=Math.min(Math.floor(deep[k]),ROOTS),p=deep[k]-i,t=k*N+q,own=w.amplitude*(y1*m+y2*o+usual)*(fades[table+i]*(1-p)+fades[table+i+1]*p)
        turn[k]=kx*X[k]+kz*Z[k]+w.phase+x1*m+x2*o;big[k]=open[k];tallness[k]=own
        if(q===main)phase[k]=turn[k]
        if(open[k]>0){re[t]=own*open[k]*Math.cos(turn[k]);im[t]=own*open[k]*Math.sin(turn[k])}
      }
      for(const {m,at,w:v,s} of of){
        const {width,gain,lag}=m,layer=order[q]*width*m.height
        for(let k=0;k<n;k++){
          if(at[k]<0)continue
          const a=layer+at[k],b=a+width,o=4*k,g=gain[a]*v[o]+gain[a+1]*v[o+1]+gain[b]*v[o+2]+gain[b+1]*v[o+3]
          if(!(g>0))continue
          const l=lag[a]*v[o]+lag[a+1]*v[o+1]+lag[b]*v[o+2]+lag[b+1]*v[o+3],t=k*N+q,c=tallness[k]*s[k]*g
          let u=(turn[k]+l)/TURN;u=(u-Math.floor(u))*FINE
          const i=u|0,p=u-i
          re[t]+=c*(COS[i]+(COS[i+1]-COS[i])*p);im[t]+=c*(SIN[i]+(SIN[i+1]-SIN[i])*p)
          if(q===main&&s[k]>=big[k]){big[k]=s[k];phase[k]=turn[k]+l}
        }
      }
    }
    const high=Float32Array.from({length:n},(_,k)=>{let s=0;for(let t=k*N;t<k*N+N;t++)s+=re[t]*re[t]+im[t]*im[t];return Math.max(Math.sqrt(s),1e-4)})
    return restart({c,first,last:first+all-1,n,X,Z,Y,goes,re,im,phase,step,h,steep,sill,worn,high,takes:step.reduce((a,b)=>a+b,0),bytes:re.byteLength*2+n*60,beside:null})
  }
  // Nobody has followed its crests yet, or not as they go now: from its first moment on that
  // counts. of: what it was, or another one with the same waves, for the worker (barrel-beside.js).
  function restart(r,of=r.beside){r.start=begun-KEEP-r.takes-PERIOD;crests.afresh(r);aide?.take(r,of);return r}

  // What follows from how a crest goes: how high it is at each site, and when it breaks. It rises as
  // the ground has it, until it is too high for the water; from there on it gets lower,
  // until it is whole again, with what is left of it. (Again when the waves go higher or
  // lower than it was thought. What stands beside it may take it along sooner, or where it
  // would not break at all: that has no say in this. Or how high it is here would hang on
  // what had happened far along the coast, and not all may know that.)
  // What has broken goes on as one thing. It rises as the ground raises all waves, but of how
  // they run through one another along its way it takes on only so much where it is shallow for
  // their length: there they do not come apart. So it is whole again only over deeper water, and
  // most of what breaks far out on a gentle beach is white all the way in, as on real ones.
  const takes=(d,k)=>mix(.3,1,ss(.7,1.3,k*d))
  function measure(o){
    const {run:r,n,v,T0}=o;o.starts.length=0
    let share=1,free_=0,H=0,was=0,broken=false,calm=0
    for(let i=0,a=0;i<n;i++,a+=SITE){
      const T=T0+v[a],up=Math.max(0,rising(T)),k=o.from+i,far=i?r.goes[k-1]*STRIDE:0,h=Math.max(r.h[k]+lift(T),.02),wide=number(waves[main],Math.max(h,SHALLOWS)),free=Math.max(freeHeight(v[a+SUM]*up,wide,h),1e-6)
      const deep=Math.max(r.sill[k]*h,.01),breaks=v[a+NEED]/r.steep[k],raised=raisedBy(free,deep,breaks),d=h+Math.max(raised,0),before=H
      v[a+DEPTH]=d;v[a+RAISED]=raised
      // (It may have broken before it came here.)
      const long=!i&&free>1.02*deep*breaks
      if(!i)share=Math.min(1,standsAt(free,Math.max(r.sill[k]*d,.01)*breaks,r.worn[k]*d)/free)
      const part_=takes(d,wide),lower=(far,part=1)=>{
        const up=i?(r.high[k]/r.high[k-1])**part:1,by=Math.min(1.3,Math.max(.7,free/free_/up))
        H=wear(Math.min(H*up*by**part_,1.2*d),d,far/(PERIOD*Math.sqrt(G*d)))
        calm=calmer(calm,H,d,far);if(calm>CALM*Math.max(H,.05)){broken=false;share=H/free}
      }
      // (Whole again it is as high as they make it there: not at once, where that is less.)
      if(broken)lower(far);else{if(share>1)share=1+(share-1)*Math.exp(-4*far/(PERIOD*Math.sqrt(G*d)));H=share*free}
      v[a+HEIGHT]=H
      const is=ready(H,v[a+NEED]*d)
      if(long){o.starts.push(T);broken=true}
      if(!broken&&is>SURE){
        const p=i&&was<=SURE?(SURE-was)/(is-was):1
        o.starts.push(p<1?T0+v[a-SITE]+(v[a]-v[a-SITE])*p:T)
        broken=true;calm=0
        if(p<1){H=mix(before,H,p);free_=mix(free_,free,p);lower((1-p)*far,1-p);v[a+HEIGHT]=H}
      }
      was=is;free_=free
      v[a+CLOCK]=i?v[a-SITE+CLOCK]+(v[a]-v[a-SITE])*Math.sqrt(G/Math.max(.5*(H+v[a-SITE+HEIGHT]),.03)):0
    }
    return o
  }
  // Over water that is deep for it it calms down: so many metres of that it has had, when it
  // is so high there and has come so far.
  const calmer=(calm,H,d,far)=>{const rest=4*(1-H/(WHOLE*d));return Math.max(calm+far*(ss(.08,.3,rest)-ss(0,.1,-rest)),0)}
  // How far one of such a height throws its lip that breaks at site i, between two of them.
  // Where the ground rises fast it goes over, on a gentle beach it crumbles from its top;
  // and one that got higher than others before it broke throws it farther.
  // (Against the ground some heights of the waves behind it, as they are in such a wind.)
  function throws(o,i,H){
    const {v,from,run:{X,Y,Z}}=o,{blow}=crests,k=Math.min(Math.ceil(i),o.n-1),k0=Math.min(Math.floor(i),o.n-2),y=Y[from+k0]+(Y[from+k0+1]-Y[from+k0])*(i-k0)
    const back=Math.max(Y[from],y-4.4*tall*(blow?blow.rise(blow.at(X[from+k],Z[from+k],when(o,k))):1))
    let b=k0;while(b>0&&Y[from+b]>back)b--
    const deep=v[SITE*b+DEPTH]+(v[SITE*(b+1)+DEPTH]-v[SITE*b+DEPTH])*(back-Y[from+b])/(Y[from+b+1]-Y[from+b])
    const drop=Math.max(deep-v[SITE*k+DEPTH],0)/Math.max(Y[from+k]-back,STRIDE),u=v[SITE*k+NUMBER],s=o.c*COLUMN
    return Math.min(1,Math.max(0,curl*(.72+.75*gnoise(s/33-7,.61*u)+1.2*(crestBreaks(s,u)/BREAKS_AT-1)+1.2*drop*Math.sqrt(61.6*slow/Math.max(H,.05)))))
  }
  // Where it is so many seconds after its first moment (no less than nothing, no
  // more than o.long): between site k_ of it and the next, so far on from there.
  let k_=0,p_=0,speed_=0
  function locate(o,on){
    const {v}=o,last=o.n-2
    let k=Math.min(o.near,last)
    while(k>0&&v[SITE*k]>on)k--
    while(k<last&&v[SITE*(k+1)]<=on)k++
    o.near=k;k_=k;p_=(on-v[SITE*k])/(v[SITE*(k+1)]-v[SITE*k])
  }
  // One of its numbers there.
  const there=(v,q)=>{const a=SITE*k_+q;return v[a]+(v[a+SITE]-v[a])*p_}
  // The place there, metres along the way, and how fast it goes.
  function along(o){
    const {v,run:{Y}}=o,p=p_,q=1-p,a=SITE*k_,b=o.from+k_,t0=v[a],t1=v[a+SITE],d=t1-t0,y=Y[b],far=Y[b+1]-y
    const m=k_>0?(Y[b+1]-Y[b-1])*d/(t1-v[a-SITE]):far,w=k_<o.n-2?(Y[b+2]-y)*d/(v[a+2*SITE]-t0):far
    speed_=(m*q*(1-3*p)+6*p*q*far+w*p*(3*p-2))/d
    return y+p*q*q*m+p*p*(3-2*p)*far-p*p*q*w
  }

  // ------------------------------------------------------ what happens to them
  // Each time that a crest begins to break in a column: from when, until it is
  // whole again; how it goes over; how long it has followed others by then.
  // Moments are taken one after the other, whoever they belong to: so it cannot
  // matter in which order the columns are asked. slot: where each crest keeps
  // what this says of it (`told`): there are two such stories at the most.
  const calms=new Float32Array(8192),readyNow=v=>ready(there(v,HEIGHT),there(v,NEED)*there(v,DEPTH))
  function story(columns,slot){
    const heap=[]
    const push=e=>{let i=heap.length;heap.push(e);while(i){const p=i-1>>1;if(heap[p].T<=e.T)break;heap[i]=heap[p];i=p}heap[i]=e}
    const pop=()=>{const top=heap[0],e=heap.pop();if(heap.length){let i=0;for(;;){let c=2*i+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1].T<heap[c].T)c++;if(heap[c].T>=e.T)break;heap[i]=heap[c];i=c}heap[i]=e}return top}
    const s={slot,done:-Infinity,
      add(o){if(o.told[slot])return;o.told[slot]=[];for(const T of o.starts)push({T,o,gone:0})},
      // Goes on until then. False when that took too long.
      run(until,stop){
        for(let n=0;heap.length&&heap[0].T<=until;n++){
          if((n&15)===15&&performance.now()>stop){s.done=heap[0].T-1e-6;return false}
          begin(pop())
        }
        s.done=Math.max(s.done,until);return true
      }
    }
    function begin({T,o,gone}){
      const list=o.told[slot],on=T-o.T0,{v}=o
      if(!list||!(on>=0&&on<=o.long))return
      const was=list.at(-1)
      if(was&&T<was.until)return
      locate(o,on)
      const y=along(o),k0=k_,i=k_+p_,H=there(v,HEIGHT),e={from:T,until:Infinity,down:T+DOWN*Math.sqrt(Math.max(H,.03)/G),gone,clock:there(v,CLOCK),calm:null,first:k0,kind:throws(o,i,H)}
      let calm=0,k=k0+1;calms[0]=0
      for(let at=i;k<o.n;k++){
        const a=SITE*k,H=v[a+HEIGHT],full=CALM*Math.max(H,.05)
        calm=calmer(calm,H,v[a+DEPTH],(k-at)*o.run.goes[o.from+k-1]*STRIDE);calms[k-k0]=calm/full
        if(calm>full){const w=calms[k-1-k0];e.until=Math.max(T+1e-3,o.T0+mix(v[SITE*(k-1)],v[a],Math.min(1,Math.max(0,(1-w)/Math.max(calm/full-w,1e-6)))));k++;break}
        at=k
      }
      e.calm=calms.slice(0,k-k0)
      list.push(e)
      for(const d of [-1,1]){
        const b=beside(columns,o,y,T,d)
        if(!b)continue
        locate(b.o,T-b.o.T0)
        const r=readyNow(b.o.v),tallness=Math.max(there(b.o.v,HEIGHT),.05),far=Math.sqrt(COLUMN*COLUMN+(b.y-y)**2)
        const later=PEEL/tallness*far*(1+1.3*ss(.1,.6,-r)+8*ss(.45,1,-r)),then=gone+later
        if(then<=FOLLOWS)push({T:T+later*Math.sqrt(tallness/G),o:b.o,gone:then})
      }
    }
    return s
  }
  // The same crest in the next column (d: to which side) at a time.
  function beside(columns,o,y,T,d){
    const next=columns.get(o.c+d)
    let best=null,by=1.5*COLUMN
    if(next)for(const r of next.runs)for(let k=r.chains.length-1;k>=0;k--){
      const b=r.chains[k],on=T-b.T0
      if(!(on>=0&&on<=b.long))continue
      locate(b,on)
      const at=along(b),off=Math.abs(at-y)
      if(off<by){by=off;best={o:b,y:at}}
    }
    return best
  }
  // How a crest stands at a time: its place and height, its stage and strength, how
  // many seconds ago it came down there and was whole again and how much foam it left
  // then, the same of the time that it broke before that, and how much of it holds by
  // itself: what begins or ends in
  // the middle of the water does not do so at once. (Once it has left its foam stays,
  // so it goes on in thought as it went.) list: what it was told.
  // It ends where the beach begins: from there on it runs up as thin water. beach_: how much of it
  // there still is. (Before a steep shore over its last fifth of a period.)
  let y_=0,H_=0,raised_=0,stage_=0,strong_=0,beach_=1,down_=0,over_=0,downed_=0,overed_=0,much_=0,muched_=0,firm_=0
  const leaves=e=>(1-ss(FOLLOWS-3,FOLLOWS,e.gone))*mix(.6,1,e.kind)*ss(LEAST,1.5*LEAST,H_)
  function stands(o,list,T){
    const {v}=o,on=T-o.T0,gone=on-o.long
    if(gone>0){k_=o.n-2;p_=1}else locate(o,Math.max(on,0))
    y_=along(o)+Math.max(gone,0)*speed_
    raised_=there(v,RAISED);H_=Math.max(there(v,HEIGHT),1e-3)
    firm_=Math.min(o.born?Math.max(0,on)/(.25*PERIOD):1,o.lost?Math.max(0,-gone)/(.25*PERIOD):1,1)
    beach_=o.lost?1:Math.min(ss(TOE,.3,there(v,DEPTH)-Math.max(raised_,0)),ss(0,.2*PERIOD,-gone))
    stage_=YOUNGEST;strong_=much_=muched_=0;down_=over_=downed_=overed_=NEVER
    // The break that it is in or comes to, and the last two of which there is
    // anything to see. (What comes later than that not everybody may know yet.)
    let e=null,last=null,was=null
    if(list)for(const x of list){if(x.from>T+LOOK)break;was=last;last=x;if(x.from>T){e??=x;break}if(T<x.until)e=x}
    if(was&&T-was.until<TRAIL){downed_=T-was.down;overed_=Math.max(T-was.until,gone);muched_=leaves(was)}
    if(last&&T-last.until<TRAIL){down_=T-last.down;over_=Math.max(T-last.until,gone,-30);much_=leaves(last)}
    // (Whatever came into another left its foam where that one leaves its own.)
    if(gone>0&&o.joins){const share=1-ss(0,JOINED,gone);much_*=share;muched_*=share}
    if(!e)return
    const stage=Math.min(OLDEST,Math.max(YOUNGEST,there(v,CLOCK)-e.clock))
    if(stage<=YOUNGEST)return
    stage_=stage
    if(gone>0)return
    const broken=ss(0,1.5,stage),i=k_-e.first,calm=stage>0&&i>=0?i+1<e.calm.length?mix(e.calm[i],e.calm[i+1],p_):1:0
    strong_=ss(LEAST,1.5*LEAST,H_)*(1-ss(.5,.9,-readyNow(v))*(1-broken))*(1-ss(.45,.95,calm)*broken)*(1-ss(FOLLOWS-3,FOLLOWS,e.gone))*mix(.5,1,e.kind)
  }

  // ------------------------------------------------------------- the table
  // Every crest at a time that breaks or will soon, or has left foam, as rows of a
  // table: one column of the sea after the other. It takes a while, so it can be
  // made a few columns at a time, for a moment that is still to come:
  //   const s = book.sheet()
  //   s.open(time, {at, reach, step})     at: the eye; reach: metres around it along
  //                                the crests and the way; step: seconds since the
  //                                table before it, nothing: there is none (first,
  //                                columns, y: which columns, and around where along
  //                                the way, instead of `at`)
  //   s.fill(columns)                     so many more of them: true when all are in it
  //   s.close(data)                       {data, first, columns, rows, base, time, step}
  // CELL numbers for each place, the place along the way less `base`. (Rows from
  // `rows` on are as they were.)
  function sheet(){
    const MOST=2*ROWS*COLUMNS,at_=new Int32Array(MOST),prev=new Int32Array(MOST),next_=new Int32Array(MOST),ends=new Int32Array(ROWS),line=new Int32Array(COLUMNS),room=new Float32Array(COLUMNS)
    const ys=new Float64Array(MOST),us=new Float32Array(MOST),stays=new Float32Array(MOST),raises=new Float32Array(MOST),behind=new Float32Array(MOST),before=new Float32Array(MOST),[stages,Hs,strongs,firms,dys,dstages,dHs,dstrongs,beaches,dbeaches]=Array.from({length:10},()=>new Float32Array(MOST)),breaks=Array.from({length:6},()=>new Float32Array(MOST))
    // (Of the last two times that it broke: down, over and how much, one after the other.)
    const [downs,overs,muches,downeds,overeds,mucheds]=breaks,wide=new Float32Array(COLUMNS),closed=[0,1,2].map(()=>new Float32Array(COLUMNS))
    let was=new Int32Array(MOST),is=new Int32Array(MOST),best=new Int32Array(MOST)
    let time=0,step=0,s0=0,y0=0,reach=0,first=0,columns=0,base=0,i=0,n=0,many=0,m_=0
    const losts=new Uint8Array(MOST),who=new Array(MOST).fill(null),showns=new Float32Array(MOST)
    // Which of the places of one column goes on as which of the next: the nearest to
    // it, for both of them, of those that are not taken. (In order of where they lie.
    // Crests that got lost on their way come last.)
    const one=new Int32Array(MOST),two=new Int32Array(MOST)
    function link(some){
      let a=0,b=0
      for(let j=0;j<many;j++)if(next_[was[j]]<0&&(some||!losts[was[j]]))one[a++]=was[j]
      for(let j=0;j<m_;j++)if(prev[is[j]]<0&&(some||!losts[is[j]]))two[b++]=is[j]
      if(!a||!b)return
      for(let q=0,j=0;q<b;q++){const y=ys[two[q]];while(j<a-1&&Math.abs(ys[one[j+1]]-y)<=Math.abs(ys[one[j]]-y))j++;best[two[q]]=one[j]}
      for(let q=0,j=0;q<a;q++){const y=ys[one[q]];while(j<b-1&&Math.abs(ys[two[j+1]]-y)<=Math.abs(ys[two[j]]-y))j++;const k=two[j];if(best[k]===one[q]&&Math.abs(ys[k]-y)<1.5*COLUMN){prev[k]=one[q];next_[one[q]]=k}}
    }
    return {
      open(when,{at,reach:far=REACH,step:since=0,first:from,columns:number,y}){
        if(at)[s0,y0]=frame(...at);else y0=y
        time=when;step=since;reach=far;first=from??Math.floor((s0-reach)/COLUMN);columns=Math.min(COLUMNS,number??Math.ceil((s0+reach)/COLUMN)+1-first);base=Math.round(y0);i=n=many=0
      },
      get left(){return columns-i},
      fill(more=Infinity){
        const slot=page?.tale?.slot??0
        for(;i<columns&&more>0;i++,more--){
          const c=page?.columns.get(first+i)
          let m=0
          if(c)for(const r of c.runs)for(let q=r.chains.length-1;q>=0&&n<MOST;q--){
            const o=r.chains[q],on=time-o.T0
            if(on<0)continue
            // (Whoever came before one that is long gone is so as well.)
            if(on>o.long+(o.joins?JOINED:TRAIL)){if(!o.born&&!o.lost)break;continue}
            const list=o.told[slot]
            let y=0,H=0,stage=0,strong=0,beach=1,shown=-1
            // (What it was one step ago the last table has said.)
            if(step>0&&Math.abs(o.drawn-time+step)<1e-6){y=o.y;H=o.H;stage=o.stage;strong=o.strong;beach=o.beach;shown=o.shown}
            else if(step>0){stands(o,list,time-step);y=y_;H=H_;stage=stage_;strong=strong_;beach=beach_}
            stands(o,list,time)
            if(Math.abs(y_-y0)>reach+40)continue
            if(!(step>0)){y=y_;H=H_;stage=stage_;strong=strong_;beach=beach_}
            else{o.drawn=time;o.y=y_;o.H=H_;o.stage=stage_;o.strong=strong_;o.beach=beach_;o.shown=0}
            who[n]=o;showns[n]=shown
            at_[n]=i;ys[n]=y_;Hs[n]=H_;stages[n]=stage_;strongs[n]=strong_;dys[n]=y_-y;dHs[n]=H_-H;dstages[n]=stage_-stage;dstrongs[n]=strong_-strong;beaches[n]=beach_;dbeaches[n]=beach_-beach
            downs[n]=down_;overs[n]=over_;muches[n]=much_;downeds[n]=downed_;overeds[n]=overed_;mucheds[n]=muched_;firms[n]=firm_;us[n]=o.v[NUMBER];raises[n]=raised_;prev[n]=next_[n]=-1
            if(on>o.long){strongs[n]=-1;dstrongs[n]=0;losts[n]=o.lost?1:0}else losts[n]=0
            stays[n]=on>o.long&&!o.lost&&!o.joins?1-ss(.1*PERIOD,.4*PERIOD,on-o.long):0
            // (They come nearly in the order in which they lie.)
            let j=m++;while(j>0&&ys[is[j-1]]>y_){is[j]=is[j-1];j--}is[j]=n++
          }
          for(let j=0,k=-1;j<m;j++){const a=is[j];behind[a]=before[a]=1e3;if(losts[a])continue;if(k>=0){behind[a]=ys[a]-ys[k];before[k]=behind[a]}k=a}
          m_=m
          if(m&&many){link(false);link(true)}
          const free=was;was=is;is=free;many=m
        }
        return i>=columns
      },
      close(out=null){
        const data=out??new Float32Array(ROWS*COLUMNS*CELL)
        let used=0,left=0
        // Each crest that anything happens to is a row, or a part of one, with a place
        // more at both of its ends where it has lain down.
        for(let e=0;e<n;e++){
          if(prev[e]>=0)continue
          let some=false,m=0;for(let k=e;k>=0;k=next_[k]){some||=downs[k]>NEVER||downeds[k]>NEVER;line[m++]=k}
          if(!some)continue
          const last=line[m-1]
          // Which of the two of one place is which of the next.
          const apart=(a,b)=>a===NEVER||b===NEVER?a===b?0:10:Math.min(Math.abs(a-b),10)
          for(let c=1;c<m;c++){
            const a=line[c-1],b=line[c]
            if(apart(downs[a],downs[b])+apart(downeds[a],downeds[b])>apart(downs[a],downeds[b])+apart(downeds[a],downs[b])+1e-3)
              for(let q=0;q<3;q++){const v=breaks[q][b];breaks[q][b]=breaks[q+3][b];breaks[q+3][b]=v}
          }
          // A few paces of it that did not break, between others that did, are lost in what those
          // leave: it spreads, and closes over them.
          for(let q=0;q<6;q+=3){
            const down=breaks[q],over=breaks[q+1],much=breaks[q+2]
            for(let c=0;c<m;c++){
              const k=line[c];let d=down[k],o=down[k]===NEVER?1e3:over[k],w=much[k],dl=NEVER,ol=1e3,wl=0,dr=NEVER,or=1e3,wr=0
              for(let n=1;n<=CLOSES;n++){
                const a=c-n>=0?line[c-n]:-1,b=c+n<m?line[c+n]:-1
                if(a>=0&&down[a]!==NEVER&&much[a]>.2){dl=Math.max(dl,down[a]);ol=Math.min(ol,over[a]);wl=Math.max(wl,much[a])}
                if(b>=0&&down[b]!==NEVER&&much[b]>.2){dr=Math.max(dr,down[b]);or=Math.min(or,over[b]);wr=Math.max(wr,much[b])}
              }
              if(dl!==NEVER&&dr!==NEVER){d=Math.max(d,Math.min(dl,dr));o=Math.min(o,Math.max(ol,or));w=Math.max(w,Math.min(wl,wr))}
              closed[0][c]=d;closed[1][c]=d===NEVER?over[k]:o;closed[2][c]=w
            }
            for(let c=0;c<m;c++){const k=line[c];down[k]=closed[0][c];over[k]=closed[1][c];much[k]=closed[2][c]}
          }
          // Towards the end of a stretch that broke there is less and less foam. Beside
          // it, where nothing broke, it is as long ago, and there is none.
          for(let q=0;q<6;q+=3){
            const [down,over,much]=[breaks[q],breaks[q+1],breaks[q+2]]
            let far=at_[e]>0?0:1e3
            for(let c=0;c<m;c++)wide[c]=far=down[line[c]]===NEVER?0:far+1
            far=at_[last]<columns-1?0:1e3
            for(let c=m-1;c>=0;c--){far=down[line[c]]===NEVER?0:far+1;wide[c]=Math.min(wide[c],far)}
            for(let c=0;c<m;c++)if(wide[c]>0)much[line[c]]*=ss(0,1.8,wide[c])
            for(let c=0;c<m;c++)if(!(wide[c]>0)){const k=line[c],b=c>0&&wide[c-1]>0?line[c-1]:c<m-1&&wide[c+1]>0?line[c+1]:-1;much[k]=0;down[k]=b<0?-2.5:down[b];over[k]=b<0?2.5:over[b]}
          }
          let row=0;while(row<used&&ends[row]>=at_[e]-2)row++
          if(row===ROWS){left++;continue}
          if(row===used){used++;for(let c=0;c<columns;c++)data[(row*COLUMNS+c)*CELL+2]=0}
          ends[row]=at_[last]+1
          // What stands beside something far older is taken to be nearly as old, and gives
          // nothing to it: so what is seen between them gets smaller, and not younger.
          const with_=(a,b)=>{
            if(!(strongs[a]>0)||strongs[b]<0)return
            const far=APART*COLUMN/Math.max(Hs[a],Hs[b],.2),least=stages[a]-far,gap=least-stages[b]
            if(gap>0){stages[b]=least;dstages[b]=dstages[a];strongs[b]*=1-ss(0,far,gap)}
          }
          for(let c=1;c<m;c++)with_(line[c-1],line[c])
          for(let c=m-2;c>=0;c--)with_(line[c+1],line[c])
          // How much room it has to get up from its ends, from where nothing breaks, and from
          // where one has only just begun or is about to get lost: columns to there. (t: of
          // that way in from its end. It rises to its height at once and as an arc, and only
          // then it breaks as strongly as it does.) What breaks over a few paces only does
          // not get so high at all: many: how many columns it has, against those. And one that breaks far
          // along gets up over a longer way, ten of its heights: beside a channel the shoulder of a wave
          // lies down slowly, and does not end like a pipe.
          const ends_=(s,t,many)=>(Math.min(s,FULL)*t*(2-t)+Math.max(s-FULL,0)*ss(.5,1,t)*ss(.6,1,many))*many,up=k=>Math.max(5*Hs[k]/COLUMN,2.5),slow_=(k,c)=>Math.max(up(k),Math.min(10*Hs[k]/COLUMN,.5*wide[c]))
          // (Where it ends because the shore begins beside it, it does not get lower towards that end. A
          // wave comes to most shores aslant, and lands there one column after the other: it would lie down
          // each time along all of its crest.)
          const has=k=>ss(YOUNGEST,YOUNGEST+2,stages[k])*Math.min(1,3*strongs[k])
          // (b: the one that has landed there. Its own shore may lie a little farther on.)
          const shore=(k,d,b)=>{
            const s=(first+at_[k]+d)*COLUMN,y=ys[k],on=b<0||strongs[b]>=0||losts[b]?1e3:y-who[b].run.Y[who[b].from+who[b].n-1]
            return Math.max(1-ss(0,1.5*COLUMN,on),1-ss(TOE,.4,ground(way[0]*y+side[0]*s,way[1]*y+side[1]*s)))
          }
          // What is beside place c of it on side d: so many columns more.
          const next=(c,d)=>{
            const k=line[c],b=c+d>=0&&c+d<m?line[c+d]:-1
            return b>=0&&strongs[b]>0?room[c+d]*has(b):at_[k]+d<0||at_[k]+d>=columns?1e3:12*shore(k,d,b)
          }
          for(let c=0;c<m;){
            let d=c,all=0;while(d<m&&strongs[line[d]]>0)all+=has(line[d++])
            if(d>c)all+=next(c,-1)+next(d-1,1)
            for(;c<d;c++)wide[c]=all
            c=d+1
          }
          for(let c=0;c<m;c++){const k=line[c];room[c]=strongs[k]>0?Math.min(firms[k]*slow_(k,c),1+next(c,-1)):0}
          for(let c=m-1;c>=0;c--)if(strongs[line[c]]>0)room[c]=Math.min(room[c],1+next(c,1))
          // Where waves run through one another its line has corners from one column to the next. What
          // tumbles down before it goes round them: so does the line.
          const bends=(v,c)=>c>0&&c<m-1?.25*(v[line[c-1]]-2*v[line[c]]+v[line[c+1]]):0
          for(let c=0;c<m;c++){
            // (Its number goes on along it, also where they are counted anew.)
            if(c&&Math.abs(us[line[c]]-us[line[c-1]])>NUMBERS/2)us[line[c]]+=NUMBERS*Math.sign(us[line[c-1]]-us[line[c]])
            const k=line[c],o=(row*COLUMNS+at_[k])*CELL,t=Math.min(1,room[c]/slow_(k,c)),much=Math.min(1,(wide[c]+.5)/(2*up(k)-.5))
            // (How far it has come is from where the last table had it, that nothing jumps.)
            const known=step>0&&Math.abs(who[k].at-time+step)<1e-6,to=(v,was,by)=>Math.min(was+by*step,Math.max(was-by*step,v))
            const bend=known?to(bends(ys,c),who[k].bend,SWAYS):bends(ys,c),y=ys[k]+bend,from=known?who[k].stood:y-dys[k]-bends(dys,c)
            if(step>0){who[k].at=time;who[k].stood=y;who[k].bend=bend}
            // (Beside one that is gone the crest lies down towards it, and is not cut off; and nobody is
            // gone at once who still was there.)
            const gone=strongs[k]<0,full=gone?0:ends_(strongs[k],t,much),own=full*beaches[k],drawn=known&&showns[k]>=0?to(own,showns[k],TURNS):own
            const still=gone&&(showns[k]>0||c>0&&strongs[line[c-1]]>0||c<m-1&&strongs[line[c+1]]>0)
            data[o]=y-base;data[o+1]=stages[k];data[o+2]=Hs[k];data[o+3]=gone&&!still?-1:drawn;data[o+4]=y-from;data[o+5]=dstages[k];data[o+6]=dHs[k]
            data[o+7]=gone&&!still?0:drawn-(showns[k]>=0?showns[k]:gone?0:ends_(Math.max(strongs[k]-dstrongs[k],0),t,much)*(beaches[k]-dbeaches[k]))
            if(step>0)who[k].shown=Math.max(data[o+3],0)
            data[o+8]=us[k];data[o+9]=behind[k];data[o+10]=before[k];data[o+11]=downs[k];data[o+12]=overs[k];data[o+13]=downeds[k];data[o+14]=overeds[k]
            data[o+15]=muches[k];data[o+16]=mucheds[k];data[o+17]=raises[k];data[o+18]=!gone?full*(1-beaches[k]):still&&!losts[k]?1:0;data[o+19]=stays[k]
          }
          for(const [k,d] of [[e,-1],[last,1]]){
            if(at_[k]+d<0||at_[k]+d>=columns)continue
            const a=(row*COLUMNS+at_[k])*CELL,b=a+d*CELL,n=m>1?a-d*CELL:a
            for(let q=0;q<CELL;q++)data[b+q]=data[a+q]
            data[b]+=data[a]-data[n];data[b+3]=data[b+7]=data[b+15]=data[b+16]=0
            data[b+18]=Math.max(data[a+18],shore(k,d,-1))
          }
        }
        return {data,first,columns,rows:used,left,base,time,step}
      }
    }
  }
  let own=null

  // ------------------------------------------------------------- for games
  // What breaks, as things with a place, for whatever has to know of it: the rules of
  // a game, sounds, who stands in its way. Read from a table of its own whose columns
  // lie on whole blocks of the world, with some more on both sides: so whoever asks
  // gets the same, wherever it stands.
  const looked=[],place=(s,y)=>[s*side[0]+y*way[0],s*side[1]+y*way[1]],MARGIN=8
  let looks=null
  function look_(time,first,columns,y,reach){
    let q=looked.find(q=>q.time===time&&q.first===first&&q.columns===columns&&q.y===y&&q.reach===reach&&q.tale===page.tale)
    if(!q){
      looks??=sheet();looks.open(time,{first,columns,y,reach});looks.fill()
      const {data,rows,base}=looks.close(looked.length>5?looked.pop().data:null)
      q={time,first,columns,y,reach,tale:page.tale,data,rows,base}
    }else looked.splice(looked.indexOf(q),1)
    looked.unshift(q);return q
  }
  // The crest in row r of it, so far along the crests of the sea: null where it does
  // not break. Between two columns it bends as the picture has it (`tell` and `line_in` in
  // barrels-wgsl.js): so whatever floats goes up with the wave that one sees. leans: how much
  // it runs across for each metre along, bends: how that changes, 1 / m.
  function row_(q,r,s){
    const v=q.data,c=s/COLUMN-q.first,near=Math.round(c),there=k=>{const a=(r*COLUMNS+k)*CELL;return v[a+2]>0&&(v[a+3]>=0||v[a+19]>0)}
    // (Right at a column whatever is on either side of it will do.)
    const i=Math.min(Math.max(Math.abs(c-near)<1e-6?there(near)&&there(near+1)?near:near-1:Math.floor(c),0),q.columns-2),t=Math.min(1,Math.max(0,c-i)),a=(r*COLUMNS+i)*CELL,b=a+CELL
    if(!(there(i)&&there(i+1))||Math.max(v[a+3],v[b+3],v[a+19],v[b+19])<=0)return null
    const m=k=>v[a+k]+(v[b+k]-v[a+k])*t,u=1-t,high=k=>k>=0&&k<q.columns&&v[(r*COLUMNS+k)*CELL+2]>0,sides=[high(i-1)?a-CELL:a,high(i+2)?b+CELL:b]
    // How something changes from column to column at either: from those on both sides of it.
    const from=k=>(v[b+k]-v[sides[0]+k])/(sides[0]===a?1:2),to=k=>(v[sides[1]+k]-v[a+k])/(sides[1]===b?1:2)
    const runs=k=>(1+2*t)*u*u*v[a+k]+t*u*u*from(k)+t*t*(3-2*t)*v[b+k]-t*t*u*to(k),stage=runs(1),height=runs(2)
    // (One that a beach took is weak and gone: what it held up lies low there for a while yet.)
    const of=f=>f(a)+(f(b)-f(a))*t,taken=of(o=>v[o+19]>0||v[o+3]<0?1:v[o+18]),counts=of(o=>v[o+19]>0||v[o+3]<0?v[o+19]:1)
    // (How strongly it breaks never goes beyond what either has.)
    const has=o=>Math.max(v[o+3],0),slow=(p,o,n)=>{const x=has(o)-has(p),y=has(n)-has(o);return x*y>0?Math.sign(x)*Math.min(.5*Math.abs(x+y),3*Math.min(Math.abs(x),Math.abs(y))):0}
    const strength=(1+2*t)*u*u*has(a)+t*u*u*slow(sides[0],a,b)+t*t*(3-2*t)*has(b)-t*t*u*slow(a,b,sides[1])
    return {y:q.base+runs(0),leans:(6*t*u*(v[b]-v[a])+u*(1-3*t)*from(0)+t*(3*t-2)*to(0))/COLUMN,bends:((12*t-6)*(v[a]-v[b])+(6*t-4)*from(0)+(6*t-2)*to(0))/COLUMN**2,
      stage,height,strength,number:m(8),raised:m(17),taken,counts,since:since_(v,t<.5?a:b,stage,height)}
  }
  // The crest that is nearest to a place, straight from it, of those that the place belongs to:
  // from behind it to the foot of its front, or with far as far as it draws on the water. null: none.
  function crest_(x,z,time,far){
    const [s,y]=frame(x,z)
    // (Most places are none where a wave could break.)
    if(![0,1].some(k=>page.columns.get(Math.floor(s/COLUMN)+k)?.runs.some(r=>y>r.first*STRIDE-8*tall&&y<(r.last+1)*STRIDE+8*tall)))return null
    const q=look_(time,Math.floor(s/COLUMN/16)*16-MARGIN,16+2*MARGIN+1,64*Math.round(y/64),64)
    let best=null,by=Infinity
    for(let r=0;r<q.rows;r++){
      let at=s,l=row_(q,r,s)
      if(!l||Math.abs(l.y-y)>8*l.height+4)continue
      // (Straight from the crest, wherever that is turned: `ahead_of` in barrels-wgsl.js. Before
      // the hollow of a bend several places of it face this one, so first which is near.)
      const off=Math.abs(y-l.y)
      if(Math.abs(l.leans)*off>.02*(1+l.leans**2)){
        let by=off*off
        for(const j of [-2,-1,1,2]){const to=s+.42*j*off,m=row_(q,r,to);if(!m)continue;const d=(s-to)**2+(y-m.y)**2;if(d<by){by=d;at=to;l=m}}
        for(let k=0;k<2;k++){
          const steep=1+l.leans**2,on=((s-at)+l.leans*(y-l.y))/Math.max(steep-l.bends*(y-l.y),.35*steep)
          if(Math.abs(on)<.02)break
          const to=at+Math.min(Math.max(on,-.4*off),.4*off),m=row_(q,r,to)
          if(!m)break
          at=to;l=m
        }
      }
      const strength=ragged(l.strength,at,l.number,l.stage,l.height)
      const long=Math.sqrt(1+l.leans**2),ahead=((y-l.y)-l.leans*(s-at))/long,size=sized(l.height,l.stage,strength),t=Math.max(l.stage-LANDS,0),toe=l.stage>LANDS?whiteToe(t):1.75
      // (One that is gone counts only for how the water lies, and where there is no other.)
      const near=Math.abs(ahead)+(l.strength>0?0:1e3)
      if(!far&&!(l.strength>0)||l.stage<-2.7||ahead>(far?5*l.height:toe*size)||ahead<(far?-3.2*l.height:-2.2*size)||near>=by)continue
      by=near;best={l,strength,ahead,size,sunk:sinks(l.height,l.stage,strength,l.taken),t,towards:[0,1].map(k=>(way[k]-l.leans*side[k])/long)}
    }
    return best
  }
  const depthAt=(x,z,time)=>Math.max(ground(x,z)+lift(time),.05),wave_=u=>(Math.round(u)%NUMBERS+NUMBERS)%NUMBERS
  // Seconds since it came down there; less than nothing: until it does. (o: of its place
  // in the table. Its stage tells it before that, but gets no higher than OLDEST.)
  function since_(v,o,stage,height){
    const one=Math.sqrt(Math.max(height,.03)/G),own=(stage-LANDS)*one
    if(own<=0)return own
    const down=[v[o+11],v[o+13]].map(d=>d+(DOWN-LANDS)*one).filter(d=>d>=0)
    return down.length?Math.min(...down):own
  }

  // ----------------------------------------------------------- what is wanted
  // Columns are made so many at a time, and so many sites; and what is over is
  // kept for as long as it can matter to what is beside it.
  const BLOCK=Math.max(8,Math.round(64/STRIDE)),WIDE=Math.max(8,Math.round(64/COLUMN)),KEEP=Math.max((OLDEST+FOLLOWS+1)*Math.sqrt(most/G),TRAIL+2,2.7*PERIOD)
  // A crest that begins in the middle of the water is found with the one that comes behind it.
  // So all have to be known for so many seconds more than what happens to them, or that would hang on
  // how far ahead somebody had looked, and no two have looked equally far.
  const NEXT=1.5*PERIOD
  // page: the stretch of the coast that is known, its columns and what happens
  // in them; next: the one that is made while the eye goes on. begun: the first
  // moment that can be asked for, upto: the last one that was. again: it blows otherwise
  // than was thought when `next` was begun.
  let page=null,next=null,begun=null,upto=null,tidied=-Infinity,again=false,asked=-Infinity
  const made_=new Map(),frame=(x,z)=>[x*side[0]+z*side[1],x*way[0]+z*way[1]]
  const runs=function*(columns){for(const c of columns.values())yield*c.runs}
  function stretch({at,reach}){
    const [s,y]=frame(...at),pad=reach+ASIDE
    return {a:Math.floor((s-pad)/COLUMN/WIDE)*WIDE,b:Math.ceil((s+pad)/COLUMN/WIDE)*WIDE,from:Math.floor((y-reach-BEHIND)/STRIDE/BLOCK)*BLOCK,to:Math.ceil((y+reach)/STRIDE/BLOCK)*BLOCK,columns:new Map(),known:-Infinity,tale:null}
  }
  const holds=(p,{at,reach})=>{if(!p)return false;const [s,y]=frame(...at),pad=reach+ASIDE;return p.a*COLUMN<=s-pad&&p.b*COLUMN>=s+pad&&p.from*STRIDE<=y-reach-BEHIND&&p.to*STRIDE>=y+reach}
  // The worker may forget all runs but those that are still in use.
  function heed(){
    if(!aide)return
    const here=new Set()
    for(const columns of [made_,page?.columns,next?.columns])if(columns)for(const r of runs(columns))here.add(r.beside)
    aide.keep(here)
  }
  // Brings the crests of a stretch up to a time, and what happens to them.
  // False when that took too long, or when some of it is still to come.
  // own: whether it does what a worker is at (it goes on with whatever has come of that).
  function bring(p,to,stop,own){
    if(p.tale&&p.tale.done>=to)return true
    if(!(p.known>=to)){
      let late=false
      for(const c of p.columns.values())for(const r of c.runs)while(!(r.known>=to+NEXT)){
        const step=aide?.next(r)
        if(!step&&!own&&aide?.follows(r)){late=true;break}
        for(const o of step?crests.replay(r,step):crests.advance(r,r.start))for(const q of [page,next])if(q?.tale&&q.columns.get(o.c)?.runs.includes(r))q.tale.add(o)
        if(performance.now()>stop)return false
      }
      if(late)return false
      p.known=to
    }
    if(!p.tale){
      const slot=page?.tale&&page!==p?1-page.tale.slot:0
      for(const r of runs(made_))for(const o of r.chains)o.told[slot]=null
      p.tale=story(p.columns,slot);for(const r of runs(p.columns))for(const o of r.chains)p.tale.add(o)
    }
    return p.tale.run(to,stop)
  }
  function want({at,reach=REACH,from,to=from,own=false},budget,keeps){
    let start=performance.now(),stop=start+budget
    const w={at,reach},until=to+LOOK
    crests.blow=winds?.even?null:winds
    if(begun!==null&&(from<begun||from>upto+20)){
      // A jump of the clock: other crests. (The places stay what they are.)
      begun=from
      for(const r of runs(made_))restart(r)
      if(page||next){next=next??page;next.tale=null;next.known=-Infinity}
      page=null;again=false;heed()
    }
    begun??=from;upto=Math.max(upto??to,to)
    if(from>=begun&&upto>to+20)upto=to
    aide?.follow(until+NEXT+1.2*PERIOD,begun-KEEP)
    if(page&&!bring(page,until,start+keeps,own||keeps===Infinity))return false
    if(keeps>budget){start=performance.now();stop=start+budget}
    if(!holds(next??page,w)&&!holds(page,w))next={...stretch(w),anew:!!next?.anew}
    if(next){
      for(let c=next.a;c<=next.b;c++)if(!next.columns.has(c)){
        let has=made_.get(c)
        if(!has||has.from>next.from||has.to<next.to)made_.set(c,has=column(c,next.from,next.to,has))
        next.columns.set(c,has)
        if(performance.now()>stop)return false
      }
      if(!bring(next,until,stop,own&&!page||budget===Infinity))return false
      page=next;next=null
      for(const [c,o] of made_)if(page.columns.get(c)!==o)made_.delete(c)
      heed()
      if(again){again=false;api.anew()}
    }
    // (With time left it works ahead, a little: a crest comes into all columns
    // at about the same time.)
    if(budget<Infinity||aide)bring(page,until+.7*PERIOD,Math.min(stop,start+.3),!aide)
    return holds(page,w)
  }
  const api={
    state,way,side,tall,COLUMN,STRIDE,LOOK,PERIOD,REACH,waves,main,frame,
    // at: [x, z], reach: metres around it, from, to: seconds. budget: how many
    // milliseconds this may take, keeps: the same for bringing what is there already up to
    // that time. True when all of that is known. Who has all the time that it takes does not
    // wait for a worker, and who says `own` does what is late by himself, in his time.
    want(what,budget=Infinity,keeps=budget){asked=performance.now();const all=want(what,budget,keeps);aide?.send();return all},
    // Nobody asks for what was before this time any more.
    tidy(time){
      if(begun===null||time<=begun)return
      begun=time
      if(Math.abs(time-tidied)<1)return
      tidied=time
      for(const r of runs(made_))crests.tidy(r,time-KEEP)
    },
    // The waves go higher or lower from now on than it was thought, or the water
    // does: what happens is worked out anew, beside what was thought so far.
    changed(){
      for(const r of runs(made_))for(const o of r.chains)measure(o)
      const p=next??page
      if(p)next={...p,columns:new Map(p.columns),tale:null}
    },
    // It blows otherwise from now on than it was thought, or will: every crest is followed
    // anew. That takes a while, and until it is done the book goes on with what it had.
    // (One after the other: who turns the wind a little every second would wait for ever.)
    anew(){
      if(next?.anew){again=true;return}
      const p=next??page
      if(!p)return
      if(!page){for(const r of runs(made_))restart(r);p.tale=null;p.known=-Infinity;heed();return}
      for(const [c,o] of made_)made_.set(c,{...o,runs:o.runs.map(r=>restart({...r}))})
      next={...p,columns:new Map([...p.columns.keys()].map(c=>[c,made_.get(c)])),known:-Infinity,tale:null,anew:true}
      heed()
    },
    // Nobody asks for this book any more, or not for long.
    leave(){aide?.keep(new Set());aide?.send()},
    // Whether it is at that, and whether all of it is as it was said last.
    get follows(){return !!next?.anew},get fresh(){return !next&&!again},
    get known(){return page?.tale?.done??-Infinity},
    get begun(){return begun},
    get page(){return page},
    // Whether `at` and `near` can tell of a place, as far around it, at a time.
    covers({at,reach=0},time){
      return begun!==null&&time>=begun-1e-6&&(page?.tale?.done??-Infinity)>=time+LOOK-1e-6&&holds(page,{at,reach:reach+MARGIN*COLUMN})
    },
    // Whether somebody is at it just now, who wants to know that as well.
    comes({at,reach=0},time){
      const w={at,reach:reach+MARGIN*COLUMN}
      return performance.now()-asked<500&&time>=begun-1e-6&&time<=upto+1e-6&&(holds(next,w)||holds(page,w))
    },
    // The breaker that a place is in, from behind its crest to the foot of its front:
    //   {wave      its number: the same along most of the crest
    //    height    metres from the trough before it to its top
    //    strength  how it breaks: from .5 on it throws its lip, at 1 far ahead; with less
    //              only its top breaks, and near its ends it has less and less
    //    since     seconds since it came down there; less than nothing: until it does
    //    ahead     metres that the place lies before the crest; less than nothing: behind
    //    white     metres of white water that stand there above the level before it
    //    speed, towards: [x, z]    of the crest, metres a second
    //    push: [x, z]              how fast the white water moves there, metres a second}
    // or null.
    at(x,z,time){
      const c=crest_(x,z,time,false)
      if(!c)return null
      const {l,strength,ahead,size,sunk,t,towards}=c,h=Math.max(depthAt(x,z,time)+l.raised,.05),speed=Math.sqrt(G*(h+.84*l.height))
      // (What the live water is led by, as deep as it stands over its level at rest.)
      const broken=ss(1.35,1.85,l.stage)*ss(0,.1,strength),white=broken*column_(ahead/size,t)*size,over=Math.max(.84*l.height-sunk-size+white,0)
      return {wave:wave_(l.number),height:l.height,strength,since:l.since,ahead,white,speed,towards,push:towards.map(v=>v*speed*(white>0?over/(h+over):0))}
    },
    // How high the water stands at a place, metres above its level at rest, of which y is what
    // the waves would do there if none broke: before one that breaks it lies low, and in it as
    // high as something rides there that floats. run: how fast it goes, changed along with that.
    lies(x,z,time,y,run=null){
      const c=crest_(x,z,time,true)
      if(!c)return y
      const {l,strength,ahead,size,sunk,towards}=c,h=depthAt(x,z,time)
      return liesBy(y,{x:ahead/(size+sunk),stage:l.stage,strength,whole:Math.min(strength+l.taken,1),counts:l.counts,high:l.height,size,sunk,raised:l.raised,h,speed:Math.sqrt(G*(h+Math.max(l.raised,0)+.84*l.height)),way:towards},run)
    },
    // All breakers around a place, the nearest first:
    //   {wave, height, strength, speed, towards   as above, where it is strongest
    //    since           seconds since it first came down; less than nothing: until then
    //    at              [x, z] of that place, line: [[x, z], ...] all along its crest
    //    from, to        the ends of that, length: metres between them
    //    lands           [[x, z], ...] where its lip comes down at this very moment
    //    ahead           metres that the place asked for lies before it}
    // reach: metres, no more than MOST_AROUND.
    near({at,reach=60},time){
      reach=Math.min(reach,MOST_AROUND)
      const [s0,y0]=frame(...at),first=Math.floor((s0-reach)/COLUMN/MARGIN)*MARGIN-MARGIN,q=look_(time,first,Math.ceil((s0+reach)/COLUMN/MARGIN)*MARGIN+MARGIN+1-first,64*Math.round(y0/64),reach+32),v=q.data,out=[]
      for(let r=0;r<q.rows;r++){
        let run=[]
        const end=()=>{
          // (Of a weak one there may be nothing to see for a while.)
          const top=run.length>1?run.reduce((a,b)=>b.shows*b.height>a.shows*a.height?b:a):null
          if(top?.shows>.02){
            const oldest=run.reduce((a,b)=>b.since>a.since?b:a),lands=[];let length=0
            for(let k=1;k<run.length;k++){
              const [a,b]=[run[k-1],run[k]];length+=Math.hypot(b.y-a.y,COLUMN)
              if(a.since*b.since<0){const t=a.since/(a.since-b.since);lands.push(place(a.s+(b.s-a.s)*t,a.y+(b.y-a.y)*t))}
            }
            let best=null,by=Infinity
            for(let k=1;k<run.length;k++){
              const [a,b]=[run[k-1],run[k]],w=[b.s-a.s,b.y-a.y],t=Math.min(1,Math.max(0,((s0-a.s)*w[0]+(y0-a.y)*w[1])/(w[0]**2+w[1]**2))),d=[s0-a.s-w[0]*t,y0-a.y-w[1]*t],far=Math.hypot(...d)
              if(far<by){by=far;best=far*Math.sign(d[1]||1)}
            }
            const where=place(top.s,top.y),leans=(run.at(-1).y-run[0].y)/(run.at(-1).s-run[0].s),long=Math.sqrt(1+leans**2)
            out.push({wave:top.wave,height:top.height,strength:top.shows,since:oldest.since,speed:Math.sqrt(G*(Math.max(depthAt(...where,time)+top.raised,.05)+.84*top.height)),towards:[0,1].map(k=>(way[k]-leans*side[k])/long),
              at:where,from:place(run[0].s,run[0].y),to:place(run.at(-1).s,run.at(-1).y),length,line:run.map(p=>place(p.s,p.y)),lands,ahead:best})
          }
          run=[]
        }
        for(let i=0;i<q.columns;i++){
          const o=(r*COLUMNS+i)*CELL,s=(q.first+i)*COLUMN,y=q.base+v[o]
          if(v[o+2]>0&&v[o+3]>.02&&v[o+1]>-2.7&&(s-s0)**2+(y-y0)**2<=reach*reach)run.push({s,y,height:v[o+2],shows:ragged(v[o+3],s,v[o+8],v[o+1],v[o+2]),raised:v[o+17],since:since_(v,o,v[o+1],v[o+2]),wave:wave_(v[o+8])})
          else end()
        }
        end()
      }
      return out.sort((a,b)=>Math.abs(a.ahead)-Math.abs(b.ahead))
    },
    // What a crest of it was told: [{from, until, down, gone, kind}, ...].
    told:o=>o.told[page?.tale?.slot??0]??[],
    // (A worker has the waves of each run once more.)
    get bytes(){let n=0;for(const c of made_.values())n+=c.runs.reduce((a,r)=>a+r.bytes*(aide?2:1)+r.chains.reduce((b,o)=>b+o.v.byteLength,0),0);return n},
    sheet,
    // The whole of a table at once.
    table(time,{at,reach=REACH,step=0},out=null){
      own??=sheet();own.open(time,{at,reach,step});own.fill();return own.close(out)
    }
  }
  return api
}
