'use strict';
// Johann Sebastian Bach, BWV 846, Prelude in C, WTC I. Complete 35 bars.
// Pitches checked against Mutopia-2011/09/12-5 (Tobias Erbsland, Public Domain).
// https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=5
// The first two notes of each figure are sustained by the left hand.
// Right-hand sixteenths overlap slightly, with the top voice projected.
const harmony = [
  [60,64,67,72,76], [60,62,69,74,77], [59,62,67,74,77], [60,64,67,72,76],
  [60,64,69,76,81], [60,62,66,69,74], [59,62,67,74,79], [59,60,64,67,72],
  [57,60,64,67,72], [50,57,62,66,72], [55,59,62,67,71], [55,58,64,67,73],
  [53,57,62,69,74], [53,56,62,65,71], [52,55,60,67,72], [52,53,57,60,65],
  [50,53,57,60,65], [43,50,55,59,65], [48,52,55,60,64], [48,55,58,60,64],
  [41,53,57,60,64], [42,48,57,60,63], [44,53,59,60,62], [43,53,55,59,62],
  [43,52,55,60,64], [43,50,55,60,65], [43,50,55,59,65], [43,51,57,60,66],
  [43,52,55,60,67], [43,50,55,60,65], [43,50,55,59,65], [36,48,55,58,64]
];
const coda = [
  [36,48,53,57,60,65,60,57,60,57,53,57,53,50,53,50],
  [36,47,67,71,74,77,74,71,74,71,67,71,62,65,64,62]
];
const pulse = [
  61,64,64,61,65,66,65,65,66,64,60,64,66,65,64,66,
  67,65,61,62,65,66,63,61,60,62,63,61,62,61,60,58,60,57
];
const tone = [
  .52,.54,.572,.504,.578,.551,.59,.537,.561,.592,.516,.57,.602,.574,.53,.552,
  .575,.599,.517,.548,.559,.589,.621,.607,.548,.569,.591,.655,.687,.633,.587,.572,
  .589,.645,.497
];
const noteWeights = [-.022,-.095,-.069,-.012,.046,-.081,-.029,.019];
const beatWeights = [1.044,1.01,.986,.988,1.022,.978,.971,1.001];
const notes=[],pedals=[];
const ms = n=>Math.round(n*1000)/1000;
let t=.045;
for (let i=0;i<34;i++){
  const pitches=i<32?[0,1,2,3,4,2,3,4,0,1,2,3,4,2,3,4].map(j=>harmony[i][j]):coda[i-32];
  const times=[t];
  for(let j=0;j<16;j++){
    const retreat=[3,10,18,23,27,31].includes(i) && j>=12 ? 1+.026*(j-11) : 1;
    const cadence=i===33&&j>=10 ? 1+.018*(j-9)**2 : 1;
    const dt=15/pulse[i]*beatWeights[j%8]*(1+.012*Math.cos(i*1.75+j*.69))*retreat*cadence;
    times.push(times[j]+dt);
  }
  for(let j=0;j<16;j++){
    const b=j%8, bass=j<2||(i<32&&j>=8&&j<10);
    const step=times[j+1]-times[j];
    const vel=i<32 ? noteWeights[b] : (bass?noteWeights[j]:.008*(pitches[j]-60)-.042);
    const v=tone[i]+vel+.009*Math.sin(j*1.44+i*2.6)
          + (j>=8 ? (tone[i+1]-tone[i])*.47-.016:0) - (i===33&&j>=12?.019*(j-11):0);
    const sustainTo=i<32&&j<8 ? times[8]:times[16];
    const release=bass ? sustainTo-.039
         : Math.min(sustainTo-.017,times[j]+step*(i>=32?1.045:1.126));
    notes.push([ms(times[j]),pitches[j],ms(release-times[j]),ms(v)]);
  }
  // Thin, regularly cleared catches reinforce finger legato without clouding the bass.
  if(i<32){
    for (const k of [0,8])pedals.push([ms(times[k+2]+.021),ms(times[k+8]-.076)]);
  } else {
    pedals.push([ms(times[2]+.019),ms(times[8]-.05)]);
    if(i===32)pedals.push([ms(times[8]+.026),ms(times[12]-.044)]);
    else pedals.push([ms(times[8]+.033),ms(times[11]-.025)]);
  }
  t=times[16];
}
// Arpeggiate the tonic upwards and let it resonate under the fermata.
[36,48,64,67,72].forEach((n,i)=>{
  const lag=[0,.043,.079,.111,.153][i];
  notes.push([ms(t+lag),n,ms(3.73-lag),[.494,.426,.459,.443,.534][i]]);
});
pedals.push([ms(t+.034),ms(t+4.22)]);
module.exports={notes,pedals,duration:ms(t+5.74)};
