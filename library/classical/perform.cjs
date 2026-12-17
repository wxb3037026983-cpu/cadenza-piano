'use strict';
// Public-domain score data, with deterministic phrasing and articulation for Cadenza.
const parse=require('./midi.cjs');
const ms=x=>Math.round(x*1000)/1000;
const clip=(x,l,h)=>Math.max(l,Math.min(h,x));
const near=(x,y)=>Math.abs(x-y)<.0001;
const wave=(beat,period)=>Math.sin(2*Math.PI*beat/period);
function curve(points,x){
 let i=1;
 while(i<points.length&&points[i][0]<x)i++;
 if(i===points.length)return points.at(-1)[1];
 let [a,v]=points[i-1],[b,w]=points[i];
 return v+(w-v)*clip((x-a)/(b-a),0,1);
}
const plans={
  '931': {
   bpm:[[0,67],[2,70],[8,73],[10,71],[11,62],[13,71],[18,74],[20,66],[24,70],[32,71],[33,63],[35,74],[41,69],[46,74],[52,77],[55,68],[60,72],[68,65],[71,74],[76,67],[81,71],[88,72],[90,62],[92,73],[102,75],[109,73],[116,62],[117,71],[121.5,77],[124,65],[128,70],[135,69],[139,74],[145,67],[151,71],[154,66],[156,48],[157,47]],
   gain:[[0,.565],[2,.60],[7,.545],[11,.50],[13,.61],[17,.59],[20,.54],[25,.61],[33,.57],[35,.63],[40,.68],[46,.58],[49,.65],[53,.63],[56,.50],[63,.58],[69,.54],[72,.61],[87,.56],[90,.55],[94,.68],[100,.60],[106,.675],[110,.69],[114,.55],[117,.62],[122,.68],[124,.515],[139,.60],[151,.51],[156,.48]],
   head:.5,bar:1.5,tail:1.85
  },
  '108':{
   bpm:[[0,106],[5,111],[13.5,110],[15,97],[16,107],[28,112],[32,108],[44,111],[47,102],[48,111],[62,109],[64,113],[84,118],[107,115],[111,104],[112,112],[127,105],[129,110],[141,109],[143,99],[144,110],[168,113],[175,104],[176,111],[190,108],[192,113],[207,113],[217,116],[223,107],[224,116],[241,115],[249,111],[253,100],[255,88]],
   gain:[[0,.61],[6,.68],[9,.62],[16,.60],[23,.66],[33,.575],[46,.66],[48,.708],[63,.68],[64,.58],[75,.64],[88,.62],[108,.66],[112,.71],[126,.66],[129,.60],[142,.65],[152,.64],[161,.60],[175,.68],[176,.72],[191,.704],[193,.60],[208,.64],[219,.71],[222,.61],[228,.69],[245,.71],[254,.75]],
   head:1,bar:2,tail:1.5
  },
  '263':{
   bpm:[[0,86],[4,90],[7,83],[8,89],[38,92],[40,89],[63,92],[71,85],[72,91],[103,93],[127,91],[134,85],[136,89],[165,92],[168,85],[170,88],[193,90],[199,86],[217,89],[230,85],[231,81],[238,88],[240,91],[270,93],[275,90],[297,94],[302,90],[304,77]],
   gain:[[0,.634],[7,.53],[8,.634],[18,.62],[24,.645],[35,.66],[40,.585],[54,.65],[69,.68],[72,.592],[96,.664],[106,.60],[126,.655],[131,.68],[137,.624],[161,.65],[168,.59],[178,.64],[198,.66],[202,.58],[218,.64],[226,.68],[231,.575],[240,.629],[267,.695],[273,.623],[294,.68],[302,.71]],
   head:0,bar:2,tail:1.45
  },
  'traumerei':{
   bpm:[[0,48],[1,51],[5,52],[6,47],[8,51],[14,53],[16,46],[19,52],[22,46],[26,55],[28,51],[31,43],[32,39],[33,48],[39,54],[44,50],[49,53],[53,51],[56,46],[59,53],[63,49],[64,37],[65,47],[69,51],[75,54],[80,46],[84,52],[87,34],[88,51],[92,44],[94.7,37],[97,31]],
   gain:[[0,.475],[2,.51],[6,.585],[10,.55],[15,.48],[20,.56],[22,.643],[25,.564],[30,.58],[32,.467],[36,.52],[41,.593],[47,.49],[52,.604],[55,.65],[60,.58],[64,.505],[66,.505],[70,.57],[75,.52],[80,.46],[85,.567],[87,.637],[90,.544],[92,.48],[95,.475],[97,.385]],
   head:1,bar:4,tail:2.1
  }
};
function perform(id){
 id=String(id);
 const plan=plans[id],dream=id==='traumerei',rag=id==='263',turk=id==='108',elise=id==='931';
 let {notes:input}=parse(id);
 // Play the written repeat in the first section of Träumerei.
 if(dream)input=[...input.filter(x=>x[0]<33),...input.filter(x=>x[0]>=1).map(([t,...r])=>[t+32,...r])];
 const mus=b=>dream&&b>=33?b-32:b;
 const last=Math.max(...input.map(n=>n[0]+n[2]));
 const tempo=[.067],resolution=96;
 for(let i=1;i<=Math.ceil((last+4)*resolution);i++){
   const x=(i-.5)/resolution,b=mus(x);
   const breathe=(dream?.035:elise?.028:.009)*wave(b-plan.head,plan.bar*4)+.007*wave(x+.6,plan.bar);
   tempo.push(tempo.at(-1)+60/(curve(plan.bpm,b)*(1+breathe)*resolution));
 }
 function time(beat){
   const p=clip(beat*resolution,0,tempo.length-2),a=Math.floor(p);
   return tempo[a]+(tempo[a+1]-tempo[a])*(p-a);
 }
 const high=new Map(),low=new Map();
 for(const [b,n,d,v,tr] of input){
   const key=b+':'+tr;
   high.set(key,Math.max(high.get(key)||0,n));
   low.set(key,Math.min(low.get(key)||128,n));
 }
 let notes=[],pedals=[];
 for(const [beat,n,d,v,tr] of input){
   const b=mus(beat), phase=(b+plan.bar-plan.head)%plan.bar;
   const key=beat+':'+tr, top=n===high.get(key),bottom=n===low.get(key);
   const right=tr===1, bass=!right&&bottom&&n<57, ornament=d<.082, onbeat=near(phase,0);
   const singing=right&&top;
   let delay=right?(dream?.018:rag?.009:.006):0;
   let dyn=curve(plan.gain,b)+wave(beat-plan.head,plan.bar*4)*.028+wave(beat*.73+n*.9,3.34)*.014;
   let gate;
   if(dream){
     gate=singing?1.011:.964; delay+=(n-low.get(key))*.0019;
     dyn+=singing?.022:bass?-.12:-.149;
     if(beat>=33&&beat<65)dyn-=.022;
     if(n>=76&&singing)dyn+=.023;
   }else if(elise){
     const storm=b>=91.5&&b<117;
     gate=right?(d<.2?.861:.984):(storm?.624:.886);
     if(ornament)gate=1.22;
     dyn+=right?(top?.009:-.075):bass?-.11:-.17;
     if(storm&&!right)dyn-=.052;
     if(right&&n===75&&d===.25)dyn-=.058;
     if(right&&b<1.5&&n===76)dyn+=.034;
     if(b>=156)gate=1.66;
   }else if(turk){
     const highOct=(b>=48&&b<64)||(b>=112&&b<128)||(b>=176&&b<192);
     gate=right?(highOct?.72:d<=.25?.885:.733):(bass?.65:.477);
     dyn+=singing?0:right?-.113:bass?-.131:-.191;
     if(highOct&&onbeat)dyn+=.021;
     if(b>=254)gate=.988;
   }else{
     gate=right?(d>.3?.778:.842):bass?.645:.491;
     dyn+=singing?.015:right?-.085:bass?-.077:-.148;
     if(!near(b,Math.round(b)))dyn+=right?.019:-.014;
     if(b<6)dyn+=right?.026:.04;
     if(b>=303)gate=1.385;
   }
   if(onbeat)dyn+=right?.022:.018;
   if(!singing&&right&&high.get(key)-n>12)dyn-=.032;
   if(ornament)dyn-=.077;
   let s=time(beat)+delay+.003*wave(beat*.67+n,7.31);
   let length=(time(beat+d)-time(beat))*gate;
   if(ornament&&(turk||elise)){
     const dest=Math.ceil((beat-.001)*2)/2;
     if(dest-beat<.145){s=time(dest)-(dest-beat)*1.46;length=.039}
   }
   notes.push([s,n,Math.max(.035,length),clip(dyn,.224,.804)]);
 }
 const pedal=(lo,hi)=>{if(hi>lo)pedals.push([ms(time(lo)+.019),ms(time(hi))])};
 if(elise){
   for(let b of [2,3.5,5,8,9.5,11,14,15.5,17,18.5,24,25.5,27,30,31.5,33,60,61.5,63,66,67.5,69,70.5,72,73.5,75,81,82.5,84,87,88.5,90,126,127.5,129,132,133.5,135,136.5,138,139.5,141,147,148.5,150,153,154.5,156]){
      pedal(b,b+(b===156?1.21:b===5||b===27||b===63||b===84||b===129||b===150?.942:1.395))
   }
   for(let b=34.5;b<52.5;b+=1.5)pedal(b,b+.695);
   for(let b=91.5;b<117;b+=1.5)pedal(b,b+.52);
   pedal(117,121.22);
 }else if(turk){
   for(let b of [7,9,13,15,47,63,111,135,137,141,143,175,191,218,221,230,246,250,252])pedal(b,b+.399);
   pedal(254,255.29);
 }else if(dream){
   for(let b=1;b<127;b+=2){let x=mus(b);if([5,13,21,29,31,39,41,45,53,55,59,61,63,69,77,85,89,91,93].includes(x)){
      pedal(b,b+.916);pedal(b+1,b+1.93);
   }else pedal(b,b+1.93)}
   pedal(127,129.12);
 }else{
   for(let b of [6,38,70,102,134,166,198,230,238,270])pedal(b,b+.389);
   pedal(303,303.89);
 }
 notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const unique=[],prev=new Map();
 for(let [s,n,d,v] of notes){
    const pre=prev.get(n);
    if(pre&&s-pre[0]<.026){pre[2]=Math.max(pre[2],d+s-pre[0]);pre[3]=Math.max(pre[3],v);continue}
    if(pre)pre[2]=Math.min(pre[2],s-pre[0]-.009);
    const item=[s,n,d,v];unique.push(item);prev.set(n,item);
 }
 const end=Math.max(...unique.map(x=>x[0]+x[2]),...pedals.map(p=>p[1]));
 return {notes:unique.map(x=>x.map(ms)),pedals:pedals.sort((a,b)=>a[0]-b[0]),duration:ms(end+plan.tail)};
}
module.exports=perform;
if(require.main===module)for(const id of Object.keys(plans)){
 const r=perform(id);
 console.log(id,r.duration,r.notes.length,Math.min(...r.notes.map(n=>n[2])),r.pedals.length,r.notes.slice(0,3),r.pedals.filter((a,i)=>i&&r.pedals[i-1][1]>a[0]));
}
