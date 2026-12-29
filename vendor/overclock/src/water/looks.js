// What kinds of water look like, from what is in them. Per metre, red green
// blue: how much light the water swallows and how much it scatters back.
// Pure water swallows red; what rots in a forest swallows blue and turns it
// to tea; ground stone and clay scatter. Nothing here is a paint colour: a
// hand's breadth of any of these is clear, and depth does the rest.
//
//   {type:'lake', at:[20,40], look:'forest'}      or your own numbers
//   {type:'river', ..., look:{of:'stream', absorption:[.4,.2,.9]}}
//
// A body without a look has that of the world (`look` of createWater), or one
// that is usual for what it is (bodyLooks). Where two meet they shade over
// into each other (look-maps.js).
//
// silt: what a fast shallow current or breaking waves stir up from the bed
// scatters back, where they stir up most. What it swallows follows from that:
// so much of it that one cannot see the bed any more has the bed's colour.
//
// mudAbsorption, mudScattering: what a flood adds, where it is brown
// (plan.js says when); of clay and loam unless a look says otherwise, some
// 200 grams to the cubic metre: one cannot see one's hand in it, and it stays
// brown when it is beaten full of air. (From above such rivers send back about
// .18 of the red, .12 of the green and .05 of the blue.) They and `ior` are
// the same for all water of a world: the mud is its soil.
//
// mud: how much of that is in it as a rule: 1 for a river in a proper flood,
// into which one sees a foot deep, 10 for a dam break, into which one sees an
// inch, 16 for a torrent of mud.
//
// grain: how fine its foam is, 0 as on a sea and each step half the size. Left
// out it follows from how deep the water is where it runs (plan.js).
//
// onward: how many times as much the water scatters as it sends back. From
// above it cannot be seen; from inside it is the haze that hides what is far
// away (below.js). Fine silt and clay send more of it back, so theirs is less.
export const WATER_LOOKS=Object.freeze({
  // A mountain stream: clear, green where it is deep.
  stream:{absorption:[.37,.138,.24],scattering:[.0088,.0108,.0088],onward:15,silt:[.74,.66,.52]},
  // A spring or a limestone pool: blue as far down as one can see.
  spring:{absorption:[.36,.066,.045],scattering:[.009,.016,.018],silt:[.9,.86,.76]},
  lake:{absorption:[.37,.105,.15],scattering:[.010,.015,.014],onward:13,silt:[.7,.64,.5]},
  sea:{absorption:[.38,.088,.098],scattering:[.014,.022,.023],onward:6,silt:[5,4.1,2.7]},
  // Far from any coast: next to nothing in it. Nearly black, and blue where light gets in.
  ocean:{absorption:[.34,.050,.025],scattering:[.0009,.0028,.0036],silt:[5,4.1,2.7]},
  lagoon:{absorption:[.36,.062,.034],scattering:[.010,.018,.022],onward:6,silt:[.96,.88,.7]},
  // Below a glacier: ground stone makes it milky and turquoise.
  glacial:{absorption:[.38,.088,.075],scattering:[.095,.135,.14],onward:5,silt:[.8,.84,.82]},
  // Out of a wood or a bog: tea.
  forest:{absorption:[.42,.46,1.35],scattering:[.0065,.006,.004],onward:20,silt:[.55,.42,.26]},
  // A river of the plains: brown all the year.
  muddy:{absorption:[.37,.138,.24],scattering:[.0088,.0108,.0088],onward:15,silt:[.62,.47,.3],mud:.5}
})
// How much of the light deep water full of a silt sends back, at its brightest: what coasts and
// river mouths come to where still more silt makes them no brighter, in red light: .1747 at
// 670 nm (Nechad et al. 2010, as given in table 2 of Biogeosciences 15, 4065, 2018).
const SILT_BRIGHT=.175
function siltTakes(silt){
  const most=Math.max(...silt,1e-6)
  // Inside, before the surface mirrors half of it back down; and what has to
  // be swallowed for each part scattered back to leave so much (surface.js).
  return silt.map(v=>{const out=SILT_BRIGHT*v/most,r=Math.max(out/(.5+.48*out),1e-3);return v*(1-r)**2/(2*r)/1.9})
}
export function waterLook(look){
  const given=typeof look==='string'?{of:look}:look??{},{of:name='stream',...own}=given,base=WATER_LOOKS[name]
  if(!base)throw RangeError(`No water look called ${name}: ${Object.keys(WATER_LOOKS).join(', ')}`)
  const all={onward:10,mud:0,mudAbsorption:[1.07,1.88,3.7],mudScattering:[3.1,2.8,2.35],...base,ior:1.333,...own}
  return {siltAbsorption:siltTakes(all.silt),...all}
}

// A look with its mud in it for good, for water that belongs to no body and so
// has nothing that says how muddy it is now.
export const muddyBy=({mud,...l})=>({...l,absorption:l.absorption.map((v,c)=>v+mud*l.mudAbsorption[c]),scattering:l.scattering.map((v,c)=>v+mud*l.mudScattering[c])})

// Which look each body of water has, given the bodies of a plan (plan.js) and
// the look of the world, if it has one. What runs out of a lake is the lake's
// water. Gives `list`, the different ones, by the index of a body `of`, which
// of them it has, and `mouths`: where rivers run into still water that has
// another look, for there one sees whose water it is as far as it runs on.
const USUAL={river:'stream',lake:'lake',sea:'sea'}
export const lookOf=(body,look=null)=>body.spec.look??(body.from?lookOf(body.from,look):look??USUAL[body.type])
export function bodyLooks(bodies,look=null){
  const list=[],keys=[],of=[],mouths=[]
  const number=(look,grain)=>{
    const {mud,...l}={grain,...waterLook(look)},key=JSON.stringify([l.absorption,l.scattering,l.onward,l.silt,l.siltAbsorption,l.stir,l.grain])
    let k=keys.indexOf(key)
    if(k<0){k=keys.length;keys.push(key);list.push(l)}
    return k
  }
  for(const b of bodies)if(b.index)of[b.index]=number(lookOf(b,look),b.grain)
  for(const r of bodies)if(r.type==='river'&&r.index&&r.into?.index&&r.into.type!=='river'&&of[r.into.index]!==of[r.index]){
    const c=r.course;mouths.push({river:r.index,into:r.into.index,at:[c.x[c.n-1],c.z[c.n-1]],size:Math.sqrt(c.flow)})
  }
  return {list,of,mouths}
}
