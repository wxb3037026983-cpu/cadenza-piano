'use strict';
// Claude Debussy, Suite bergamasque L.75, III. Clair de lune.
// E. Fromont (1905), typeset by Keith OHara. Public Domain.
// Mutopia-2010/12/21-1778 • https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1778
const parse=require('../classical/midi.cjs');
const {conduct,interpolate}=require('./conductor.cjs');
const {notes:score}=parse('../twilight/clair');
// Dotted quarters per minute. The source MIDI strips the dynamic marks;
// restore a separate dynamic arc for each phrase and balance the voices.
const pace=[
  [1,39],[1.7,42],[2.3,45],[3.1,46],[3.9,43],[4.7,39],
  [5,43],[5.7,47],[6.7,44],[7.4,47],[8,45],[8.7,37],[9,39],
  [9.4,42],[10,45],[11.5,46],[12.7,42],[13.2,46],[13.8,41],[14.7,35],
  // Tempo rubato, then peu à peu, cresc. et animé.
  [15,37],[15.35,38],[15.9,46],[16.5,43],[16.9,35],[17.2,38],[17.8,48],
  [18.3,45],[18.9,38],[19.2,41],[19.7,46],[20.6,48],[20.9,45],
  [21.4,48],[22.4,51],[22.9,47],[23.5,52],[24.35,54],[24.9,44],
  [25,37],[25.5,40],[25.8,38],[26.45,36],[26.8,31],[27,45],
  // Un poco mosso. Give the rolling bass a steady pulse.
  [27.5,51],[28.6,54],[29.5,56],[30.7,50],[31,53],[32.5,56],[33.3,54],
  [34,51],[34.8,47],[35,52],[36.5,56],
  // En animant, then Calmato.
  [37,57],[37.8,63],[38.6,65],[39,61],[40.6,67],[41,62],[41.8,59],
  [42.4,57],[42.85,46],[43,49],[43.8,52],[44.9,50],[45.5,54],[46.9,51],
  [47.7,55],[48.65,56],[49.4,52],[50,49],[50.7,42],[51,39],
  // Reprise, then the final morendo.
  [51.6,42],[52.2,44],[53.5,46],[54.8,40],[55.5,46],[56.6,45],
  [57.4,47],[58.3,43],[58.8,36],[59.45,41],[60.3,45],[61.5,47],
  [62.7,41],[63.35,43],[64.4,41],[65.25,38],[65.85,32],
  [66,39],[67.2,44],[68.3,46],[69.45,43],[70.5,39],[71,35],[71.8,28],[72,29],[73,27]
];
const dynamics=[
  [1,.45],[1.3,.493],[1.9,.43],[2.2,.48],[3.6,.495],[4.8,.409],
  [5,.47],[5.5,.56],[6,.46],[6.8,.44],[7.45,.552],[8,.464],[8.8,.40],
  [9,.449],[9.35,.535],[10,.47],[11.3,.552],[12,.501],[12.85,.47],
  [13.3,.624],[13.8,.538],[14,.492],[14.89,.38],
  [15.18,.436],[15.68,.48],[16.2,.425],[16.5,.459],[16.9,.398],
  [17.2,.465],[17.5,.53],[18.26,.476],[18.89,.41],
  [19,.433],[19.5,.519],[20,.465],[20.6,.529],[20.84,.493],
  [21,.50],[21.55,.587],[22,.52],[22.6,.599],[23,.555],[23.55,.652],
  [24,.56],[24.5,.63],[24.9,.697],[25,.648],[25.66,.556],[26,.485],[26.7,.388],
  [27,.469],[27.8,.505],[28,.448],[29,.49],[29.5,.596],[30,.622],[30.9,.473],
  [31,.51],[31.8,.584],[32,.484],[32.84,.57],[33,.577],[33.8,.502],[34,.626],[34.9,.466],
  [35,.50],[35.6,.555],[36,.50],[36.9,.594],[37,.614],[37.7,.70],[38,.66],
  [39,.681],[39.85,.765],[40,.629],[40.85,.739],[41,.805],[41.8,.744],
  [42,.714],[42.7,.50],[43,.43],[43.6,.515],[44,.438],[44.7,.54],
  [45,.555],[45.5,.46],[46.1,.534],[46.8,.46],[47,.485],[47.8,.53],
  [48,.456],[48.9,.57],[49,.588],[49.77,.52],[50.3,.487],[50.9,.381],
  [51,.381],[51.35,.448],[52,.405],[53.4,.47],[54.8,.403],[55.42,.519],
  [56,.44],[57.42,.529],[58,.451],[58.8,.378],[59,.409],[59.35,.502],
  [60,.455],[61.34,.55],[62,.485],[63,.43],[63.35,.498],[64,.424],
  [64.35,.475],[65,.418],[65.42,.472],[65.92,.357],
  [66,.39],[67.5,.429],[68,.38],[69.35,.421],[70,.395],[70.7,.364],[71,.36],[71.9,.325],[72,.334]
];
function speed(bar) {
  // Linger on the first tenuto in each pair of bars.
  const m=Math.floor(bar), f=bar-m;
  const tenuto=(m===15||m===17) ? .102*Math.exp(-((f-.18)**2)/.009) : 0;
  const ripple=(m>=27&&m<51)?.009:.024;
  return interpolate(pace,bar)*(1-ripple*Math.cos(2*Math.PI*(f-.1))-tenuto);
}
function voice({bar,m,beat,pitch,length,staff,hand,chord,top,low,index,rank}){
  const strength=interpolate(dynamics,bar);
  const right=staff===1, bass=!right && low && pitch<=54;
  const spread=(m===25||m===26||m===72);
  const leftRoll=(m===55||m===57)&&beat===2&&!right;
  const fast=length<.30;
  const marked=m>=15 && m<25;
  const shimmer=.012*Math.sin(13.89*bar+pitch*.924)+.008*Math.sin(7.5*bar);
  let ratio,delay,gate;
  // On the return of the theme after the climax it is the inner part that
  // sings. The upper chord floats above that line and the pulsing bass.
  const inner=(m>=43&&m<=44&&right&&pitch<=61&&low) ||
              (m>=45&&m<=46&&right&&beat>=1&&low) ||
              (m>=47&&m<=48&&!right&&pitch<=61&&low);
  const cantabile=(right&&top&&!fast) || inner;
  if(fast) {
    const down=Math.abs(beat-Math.round(beat))<.001;
    ratio=down?.694:.571+.028*Math.sin(Math.PI*beat);
    if(m>=43&&m<47)ratio-=.085;
    if(m>=66)ratio+=.068;
    delay=.003*Math.sin(30*bar);
    gate=.91;
  } else if(cantabile){
    ratio=inner?1.046:1;
    if(m>=43&&m<=44&&!inner) ratio=.798;
    if(m>=47&&m<=48&&!inner) ratio=.881;
    if(marked) ratio*=.924;
    if(pitch>=90)ratio*=.942;
    delay=(marked?.012:.018)+.008*Math.sin(bar*5.38);
    gate=marked?.887:.968;
  } else {
    ratio=bass?.73:right?.722:.611;
    if(marked)ratio*=.91;
    if(beat===0 && length>=1.5 && !right) ratio+=.041;
    if(m===1)ratio=.79;
    delay=(right?.008:.002)+.0037*rank;
    gate=marked?.855:.897;
  }
  if(spread){
    // Two hands joined into a single low-to-high arpeggio.
    delay=index*(m===72?.038:.0235);
    ratio=(index===chord.length-1)?.974:(index===0?.80:.637);
    gate=.879;
  } else if(leftRoll){
    delay=(rank-hand.length+1)*.012;
  }
  if(m===71&&beat>=1){ratio=.819;delay=.003;}
  return {gain:strength*ratio+shimmer,delay,gate};
}
// Lift just before a harmonic change. Keep the pedal over broken chords,
// but clear the denser chromatic harmonies more frequently.
const changes=[];
for(let m=1;m<=72;m++){
  changes.push(m);
  if([5,6,7,8,15,16,17,18,20,22,24,25,26,27,28,35,36,43,44,47,48,55,56,57,58,67,69].includes(m)) changes.push(m+2/3);
  if([11,13,19,21,23,29,30,31,32,33,34,37,38,39,40,45,46,61,63,64,65,70].includes(m))
    changes.push(m+1/3,m+2/3);
}
module.exports=conduct(score,{bars:72,measure:4.5,speed,voice,changes,release:.18,tail:2.32});
