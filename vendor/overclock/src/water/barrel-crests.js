// How each crest of a sea goes from the open water to the beach: when it comes by at every
// site of a column, where it runs out and where another one begins. That is most of the
// work of the book of breakers (barrel-book.js), and no matter of what anybody asks, of
// how high the water stands or of what breaks. It hangs on the waves at the sites of one run
// (`run` in the book) and on how it blows, and on nothing else. So it can be done anywhere:
// on the page, or beside it (barrel-beside.js).
//
//   const rules = bookRules({state, winds})   what all books of such a sea are ruled by
//   const crests = crestsOf({rules, winds, measure})
//   crests.advance(run, from)            the next crest that comes into a run, with those that
//                                        begin before it: a list of the new ones
//   crests.advance(run, from, notes)     the same, and takes down what is done to the run
//   crests.replay(run, {known, notes})   the same as that, from the notes
//
// A run that was brought on by `replay` is the same to the last digit as one that was brought
// on by `advance`, and either can go on with it.
import {headOf,asDeep,crestBreaks,BREAKS_AT} from './sea.js'
import {BLOWS} from './sea-winds.js'
import {lap} from './noise.js'

const G=9.81,TURN=2*Math.PI

// Cosines from a table, for there are millions of them: `turns` whole turns, to a
// few parts in ten millions, the same on every machine that made the table alike.
export const FINE=8192,COS=Float64Array.from({length:FINE+2},(_,i)=>Math.cos(TURN*i/FINE)),SIN=Float64Array.from({length:FINE+2},(_,i)=>Math.sin(TURN*i/FINE))

// Stages: how long before it breaks something of it shows, and from when on what
// is broken stays as it is. A stage is sqrt(height / g).
export const YOUNGEST=-5.2,OLDEST=14
// The numbers of a crest at one of its sites, all of one site side by side: when it
// is there, seconds after its first moment; its height; how deep the water is, with what
// the waves raise it; how high against that it can be; its number; its clock, in stages;
// how high all waves together are, as they are summed up, if none ever broke; and how much
// they raise the water.
export const SITE=8,HEIGHT=1,DEPTH=2,NEED=3,NUMBER=4,CLOCK=5,SUM=6,RAISED=7

export function bookRules({state,winds=null}){
  const order=state.waves.map((_,q)=>q).sort((a,b)=>state.waves[a].k-state.waves[b].k),waves=order.map(q=>state.waves[q]),N=waves.length
  const tall=4*Math.sqrt(waves.reduce((s,w)=>s+w.amplitude**2/2,0)),slow=(state.period/TURN)**2,curl=state.curl??1
  // Where most of them go, and the one that crests are counted by.
  const {way,main}=headOf(waves),side=[-way[1],way[0]]
  const omega=Float64Array.from(waves,w=>w.omega),fast=omega.map(w=>w/TURN),omega0=omega[main]??1,PERIOD=TURN/omega0
  // Metres from site to site, and from column to column. (Where it blows now more and now less the
  // sites near the beach serve the waves of every day, and columns are half-way between
  // what those want and what a storm does.)
  const usual_=winds?tall*winds.rise(state.winds.usual):tall,strides=high=>Math.min(5,Math.max(1,2.2*high)),columns_=high=>high<1.6?4:high<3.2?6:8
  const STRIDE=Math.max(strides(usual_),strides(tall)/4),COLUMN=Math.round(Math.sqrt(columns_(usual_)*columns_(tall)))
  // As high as one of these waves may well be where it breaks.
  const most=1.8*tall
  // Seconds ahead of the clock that have to be known: a crest shows before it
  // breaks, and the water before it wants to know what comes.
  const LOOK=Math.max(-YOUNGEST*Math.sqrt(most/G)+.4,.6*PERIOD)
  const number=(w,h)=>w.k/Math.sqrt(Math.tanh(Math.max(w.k*h,1e-4))),pace=h=>omega0/number(waves[main],asDeep(Math.max(h,.05),tall))
  return {state,order,waves,N,tall,slow,curl,way,main,side,omega,fast,omega0,PERIOD,usual_,STRIDE,COLUMN,most,LOOK,number,pace}
}

// measure: what is to be worked out of each new one of them besides.
export function crestsOf({rules,winds=null,measure=null}){
  const {waves,N,tall,omega,fast,omega0,PERIOD,STRIDE,COLUMN,LOOK,pace}=rules
  // Where waves run through one another a crest can be missing at a place: over
  // so many sites it is taken to go on as it went.
  const LOST=Math.ceil(.2*PERIOD*pace(tall)/STRIDE)
  // ------------------------------------------------------------- a crest
  // All waves together at site k of a run at a time: the angle of what they
  // are, how high that is, and how fast it turns. (Each of them as high as the wind makes
  // it that blows there then. blow: null where that is as hard as ever, everywhere.)
  let angle=0,high=0,rate=omega0,blow=winds,notes=null
  // (Of the waves that were chosen for a storm most do not show in a breeze: for each step of
  // the winds those that do.)
  const grows=winds&&Float64Array.from({length:(BLOWS+1)*N},(_,i)=>waves[i%N].grown[i/N|0]),shows=winds&&Array.from({length:BLOWS},(_,j)=>{
    const high=waves.map((w,q)=>w.amplitude*Math.max(grows[j*N+q],grows[j*N+N+q])),least=.01*Math.sqrt(high.reduce((s,a)=>s+a*a,0))
    return Int32Array.from(waves.keys()).filter(q=>high[q]>least)
  })
  function look(r,k,T){
    const {re,im}=r
    let x=0,y=0,vx=0,vy=0
    if(blow){
      const u=Math.min(BLOWS,Math.max(0,blow.at(r.X[k],r.Z[k],T)/blow.most*BLOWS)),j=Math.min(BLOWS-1,Math.floor(u)),f=u-j,a0=j*N,list=shows[j]
      for(let l=0;l<list.length;l++){
        const q=list[l],o=k*N+q;let a=fast[q]*T;a=(a-Math.floor(a))*FINE
        const i=a|0,p=a-i,c=COS[i]+(COS[i+1]-COS[i])*p,n=SIN[i]+(SIN[i+1]-SIN[i])*p,up=grows[a0+q]+(grows[a0+N+q]-grows[a0+q])*f,e=(re[o]*c+im[o]*n)*up,g=(im[o]*c-re[o]*n)*up
        x+=e;y+=g;vx+=omega[q]*e;vy+=omega[q]*g
      }
    }else for(let q=0,o=k*N;q<N;q++,o++){
      let a=fast[q]*T;a=(a-Math.floor(a))*FINE
      const i=a|0,p=a-i,c=COS[i]+(COS[i+1]-COS[i])*p,n=SIN[i]+(SIN[i+1]-SIN[i])*p,e=re[o]*c+im[o]*n,g=im[o]*c-re[o]*n
      x+=e;y+=g;vx+=omega[q]*e;vy+=omega[q]*g
    }
    const all=x*x+y*y
    high=Math.sqrt(all);angle=Math.atan2(y,x);rate=Math.min(2*omega0,Math.max(.5*omega0,(x*vx+y*vy)/Math.max(all,1e-12)))
  }
  // The moment nearest to T at which a crest is there. (A look that was not far off tells
  // it already, to a hundredth of a second.)
  function solve(r,k,T,near=2e-3){
    for(let n=0;n<7;n++){look(r,k,T);T+=angle/rate;if(Math.abs(angle)<near)break}
    return T
  }
  // The first crest that is there between two moments, or never. (A crest is there when the
  // angle of all waves together goes through nothing.)
  function between(r,k,from,to){
    for(let T=from,was=-1;;T+=SCAN){
      const t=Math.min(T,to);look(r,k,t)
      const is=angle
      if(was>0&&is<=0&&was-is<3.6){const c=solve(r,k,t+(t-T+SCAN)*is/(was-is));if(c>from&&c<to)return c}
      if(!(t<to))return Infinity
      was=is
    }
  }
  const SCAN=.36*PERIOD,ROOM=.6*PERIOD,LOW=.3,REST=Math.ceil(.45*PERIOD*pace(tall)/STRIDE)
  // The crest that goes by site i of a run last, or last before another one. Each knows at
  // each of its sites which one that was; those that ended before they came so far do not count.
  function passed(r,i,than=null){
    let a=than?than.before?.[i-than.from]:r.passed[i]
    while(a&&i-a.from>=a.n)a=a.before?.[i-a.from]
    return a??null
  }
  // Puts one among those of its run.
  function put(r,o){
    notes?.push({from:o.from,n:o.n,T0:o.T0,long:o.long,v:o.v,born:o.born,lost:o.lost,joins:o.joins})
    o.before=new Array(o.n)
    for(let k=0,i=o.from;k<o.n;k++,i++){
      const T=when(o,k)
      let over=null,a=passed(r,i)
      while(a&&when(a,i-a.from)>T){over=a;a=passed(r,i,a)}
      o.before[k]=a
      if(!over)r.passed[i]=o;else if(over.before)over.before[i-over.from]=o
    }
    r.chains.push(o)
  }
  // Where waves run through one another a crest can run out, and what follows it from
  // there on is another that comes along behind it or before it. So where two of a run
  // stand in one place, or so near that nobody could tell them apart, one of them ends:
  // the one that had got lower on its way there, within half a period.
  const NEAR=.35*PERIOD
  function lowest(o,i){
    const {v}=o;let k=i-o.from,low=v[SITE*k+SUM]
    for(const T=v[SITE*k]-.5*PERIOD;--k>=0&&v[SITE*k]>T;)low=Math.min(low,v[SITE*k+SUM])
    return low
  }
  function ends(o,i){
    notes?.push({cut:o.T0,from:o.from,at:i})
    o.n=i-o.from;o.lost=o.joins=true
    if(o.n<3){o.n=0;o.long=-1;return}
    o.v=o.v.slice(0,SITE*o.n);o.long=o.v[SITE*(o.n-1)]
    while(o.starts.length&&o.starts.at(-1)>o.T0+o.long)o.starts.pop()
  }
  // One crest from site `from` of a run on, there at about T. Where waves run
  // through one another it can be missing for some sites: there it gets lower
  // and goes on as it went, and ends if it is not found again.
  const times=new Float64Array(8192),sums=new Float32Array(8192)
  function follow(r,from,T){
    const n=r.n-from
    let off=0,k=0,lost=0,joins=false
    // (True where it ends there, and not the other.)
    const less=(o,i)=>{let low=sums[k];for(let j=k-1;j>=0&&times[j]>times[k]-.5*PERIOD;j--)low=Math.min(low,sums[j]);if(low<=lowest(o,i))return true;ends(o,i);return false}
    for(;k<n;k++){
      // (Where waves run through one another it can seem to be in two places at once: it goes
      // no more than twice as fast as such a depth lets it.)
      const step=k?r.step[from+k-1]:0,guess=k?times[k-1]+step+.7*off:T,there=k?Math.max(solve(r,from+k,guess,.12),times[k-1]+.5*step):solve(r,from,T)
      if(k&&!(Math.abs(there-guess)<=.3*PERIOD)){
        lost+=r.goes[from+k-1]
        if(lost>LOST)break
        look(r,from+k,guess);times[k]=guess;sums[k]=Math.min(high,.6*sums[k-1]);off=0
      }else{
        off=k&&!lost?there-times[k-1]-step:0
        lost=0;times[k]=there;sums[k]=high
      }
      const i=from+k
      let over=null,a=passed(r,i),out=false
      while(a&&when(a,i-a.from)>times[k]){over=a;a=passed(r,i,a)}
      while(!out&&a&&times[k]-when(a,i-a.from)<NEAR)if(!(out=less(a,i)))a=passed(r,i,over)
      if(out||over&&when(over,i-over.from)-times[k]<NEAR&&less(over,i)){joins=true;break}
    }
    if(k<3)return null
    // (Where storms may come the runs begin very far out. As long as it is much too low there
    // to break, and nothing of it will show for some time, nobody asks for it.)
    let first=0
    if(winds&&!from){
      while(first<k-3&&2*sums[first]<.25*BREAKS_AT*r.h[first])first++
      for(const T=times[first]-LOOK-.5*PERIOD;first>0&&times[first]>T;)first--
      if(first){times.copyWithin(0,first,k);sums.copyWithin(0,first,k)}
    }
    return chain(r,from+first,k-first,from>0,joins)
  }
  const crestOf=(r,{from,n,T0,long,v,born,lost,joins})=>({run:r,c:r.c,from,n,T0,long,v,starts:[],near:0,born,lost,joins,told:[null,null],before:null,drawn:-Infinity,y:0,H:0,stage:0,strong:0,shown:0})
  // The first n sites of what `follow` found. born: whether it began there, joins: whether
  // it ended where it came into another.
  function chain(r,from,n,born,joins){
    const turned=i=>(omega0*times[i]-r.phase[from+i])/TURN-.0875,laps=lap(turned(0))
    const v=new Float32Array(n*SITE),o=crestOf(r,{from,n,T0:times[0],long:times[n-1]-times[0],v,born,lost:from+n<r.n,joins})
    // (How high it can be for the depth changes little while its number hardly does.)
    let at=NaN,breaks=0
    for(let i=0;i<n;i++){
      const whole=turned(i)-laps
      if(!(Math.abs(whole-at)<.02))breaks=crestBreaks(r.c*COLUMN,at=whole)
      v[SITE*i]=times[i]-o.T0;v[SITE*i+SUM]=sums[i];v[SITE*i+NUMBER]=whole;v[SITE*i+NEED]=r.steep[from+i]*breaks
    }
    return o
  }
  const when=(o,i)=>o.T0+o.v[SITE*i]
  // The next crest that comes into a run, and those that begin before it.
  // from: the first moment that counts, for a run without any. told: a list that takes
  // down all that is done to the run, for `replay`.
  function advance(r,from,told=null){
    const new_=[];notes=told
    let T
    if(!(r.known>-Infinity)){look(r,0,from);T=solve(r,0,from+(angle>0?angle:angle+TURN)/rate);if(T<from-.2*PERIOD)T=solve(r,0,T+PERIOD)}
    else{
      look(r,0,r.known);T=solve(r,0,r.known+TURN/rate);if(T<r.known+.3*PERIOD)T=solve(r,0,r.known+1.2*PERIOD)
      // (Where waves run through one another there may be none for a while.)
      if(!(T>r.known+.3*PERIOD&&T<r.known+3*PERIOD)){r.known+=.5*PERIOD;return new_}
    }
    r.known=T
    const goes=o=>{if(!(o?.n>2))return false;put(r,o);new_.push(o);return true},tall_=(o,i)=>o.v[SITE*(i-o.from)+SUM]
    goes(follow(r,0,T))
    // Where waves run through one another a crest runs out at one place, and at another one
    // begins. So all along the way of each that is new it is looked for whatever comes
    // between it and the one before it, and past its end up to when it would be there. (What
    // is low beside them nobody would see.)
    for(let l=0;l<new_.length;l++){
      const o=new_[l]
      let at=o.T0,rest=0
      for(let i=o.from+1;i<r.n;i++){
        const here=i-o.from<o.n,a=passed(r,i,here?o:null)
        at=here?when(o,i-o.from):at+r.step[i-1];rest-=r.goes[i-1]
        if(rest>0||!a)continue
        const from=when(a,i-a.from)+NEAR,to=at-NEAR,tops=here?Math.max(tall_(a,i),tall_(o,i)):tall_(a,i),least=LOW*tops
        // (Nor where all of them are far too low for the depth.)
        if(!(to-from>ROOM)||2*tops<.2*r.h[i])continue
        let T=between(r,i,from,to)
        while(T<to&&high<least)T=between(r,i,T+.25*PERIOD,to)
        // (There may be more than one. And else it is not looked for anew at each site.)
        if(T<to&&goes(follow(r,i,T)))i--;else rest=REST
      }
    }
    return stay(r,new_)
  }
  // Those that did not end at once.
  function stay(r,new_){
    if(measure)for(const o of new_)if(o.n>2)measure(o)
    if(r.chains.some(o=>o.n<3))r.chains=r.chains.filter(o=>o.n>2)
    return new_.filter(o=>o.n>2)
  }
  // What was done to a run elsewhere is done to this one, which stands where that one stood.
  function replay(r,{known,notes:list}){
    const new_=[];notes=null
    r.known=known
    for(const q of list){
      if(q.cut===undefined){const o=crestOf(r,q);put(r,o);new_.push(o);continue}
      // (One that nobody asks for any more may be gone here already.)
      const o=r.chains.findLast(o=>o.T0===q.cut&&o.from===q.from)
      if(o)ends(o,q.at)
    }
    return stay(r,new_)
  }
  return {
    advance,replay,when,
    // How it blows from now on: null where that is as hard as ever, everywhere.
    get blow(){return blow},set blow(w){blow=w},
    // As if nobody had followed its crests yet.
    afresh(r){r.chains=[];r.passed=new Array(r.n).fill(null);r.known=-Infinity;return r},
    // Nobody asks for what ended before this time any more.
    tidy(r,time){
      let k=0;while(k<r.chains.length-1&&r.chains[k].T0+r.chains[k].long<time)k++
      // (What goes is not held by those that came after it.)
      if(k)for(const o of r.chains.splice(0,k))o.before=null
    }
  }
}
