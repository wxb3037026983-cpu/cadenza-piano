'use strict';
// Erik Satie, Gymnopédie nº 1. Dover Edition, typeset by Evin Robertson.
// Mutopia-2014/12/14-37 • Public Domain
// https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=37
const parse=require('../classical/midi.cjs');
const {conduct,interpolate}=require('./conductor.cjs');
const {notes}=parse('../twilight/gymnopedie');
// The LilyPond MIDI serialises both endings consecutively. The score has
// a 31-bar volta with two eight-bar endings. Play both full traversals.
const score=[
  ...notes.filter(n=>n[0]<117),
  ...notes.filter(n=>n[0]<93).map(([q,...r])=>[q+117,...r]),
  ...notes.filter(n=>n[0]>=117).map(([q,...r])=>[q+93,...r])
];
const pace=[
  [1,72],[2.5,75],[4.7,72],[6.5,77],[7.8,74],[8.8,68],[9.3,72],[11,74],
  [12.8,71],[14.6,77],[16,74],[17.5,72],[18.7,67],[20,73],[21.8,70],
  [23,77],[24.5,78],[25.3,74],[26.4,71],[27.8,78],[29.3,76],[30,72],
  [31.4,69],[32.3,74],[33.7,76],[35.4,78],[36.6,73],[37.9,67],[39,64],[40,61]
];
const dynamics=[
  [1,.47],[2,.45],[3,.48],[4.7,.43],[5.33,.49],[6.2,.535],[7.55,.59],
  [8,.54],[9,.45],[10.4,.48],[12.7,.44],[13.3,.50],[14.5,.55],[15.7,.615],
  [16,.57],[17,.54],[18,.51],[19,.46],[20.4,.49],[21.7,.445],
  [22,.49],[23,.56],[24.5,.615],[25,.58],[26.4,.46],[27,.525],[28,.635],
  [28.7,.61],[29,.58],[30,.49],[31.5,.47],[32,.525],[33,.609],[34,.56],
  [35.7,.59],[36,.56],[37,.49],[38,.43],[39,.415],[40,.395]
];
function speed(bar) {
  const b=bar>=(40)?bar-39:bar;
  // A little more movement through the second statement, subsiding into D minor.
  const repeat=bar<40?1:interpolate([[1,.975],[5,1],[14,1.015],[27,1.025],[33,.994],[37,.947],[40,.82]],b);
  return interpolate(pace,b)*repeat*(1-.013*Math.cos(2*Math.PI*(b-.10)));
}
function voice({bar,m,beat,pitch,length,staff,chord,top,rank,index}) {
  const b=bar>=40?bar-39:bar, section=Math.floor(b);
  const second=bar>=40, ending=section>=38;
  const sing=staff===1 && top && (beat===0||pitch>=69) && section!==37;
  const bass=staff===2 && beat===0;
  const phrase=interpolate(dynamics,b)*(second?
    interpolate([[1,.907],[5,.945],[8,.98],[13,1.01],[25,1.038],[33,1],[37,.916],[39,.855]],b):1);
  const rub=.009*Math.sin(7.67*m+3.1*beat)+.004*Math.sin(pitch*3.9);
  let gain,delay,gate;
  if(ending) {
    gain=phrase*(pitch===chord.at(-1)[1]?1: (index===0?.80:.65));
    delay=index*(second?.012:.008);
    gate=.935;
  } else if(sing || (section===37 && staff===1 && beat===0)) {
    gain=phrase*(beat===0?1.035:beat===2?.976:1);
    delay=.022+.013*Math.sin(2.18*b)+(beat===1?.015:0);
    gate=length>2?.975:.944;
  } else if(bass) {
    gain=phrase*(pitch<38?.665:.714);
    delay=.003*Math.sin(b*2.85);
    gate=.842;
  } else {
    // During the four-bar sustained F sharp the accompaniment re-strikes
    // that key. Keep these touches light so the long phrase stays audible.
    const held=section>=9 && section<=12 && pitch===66;
    gain=phrase*(held?.535:top?.676:.584);
    delay=.009+.006*rank+.007*Math.sin(2.3*m);
    gate=.833;
  }
  return {gain:gain+rub,delay,gate};
}
const changes=[];
for(let m=1;m<=78;m++){
  changes.push(m);
  if(m===37||m===76) changes.push(m+2/3);
}
module.exports=conduct(score,{bars:78,measure:3,speed,voice,changes,release:.41,tail:2.35});
