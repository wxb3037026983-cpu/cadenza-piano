'use strict';
// Performance reference tracks for pieces that predate the original engraved score.
// The public-domain / CC0 files transcribed here are credited in ../../SCORES.md.
// Projected notes use printed quarters for spacing, and their exact recorded
// performance onsets for highlighting. These are not critical editions.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const midi = require('../classical/midi.cjs');
const read = name=>fs.readFileSync(path.resolve(__dirname,name),'utf8');
const rounded=x=>Math.round(x*1e6)/1e6;
const sec=x=>Math.round(x*1e4)/1e4;
const range=(a,b,s)=>Array.from({length:1+Math.floor((b-a)/s)},(_,i)=>a+i*s);
const source={window:{}};
for(const file of ['classics','pieces'])vm.runInNewContext(read('../../src/'+file+'.js'),source);
const catalog=[...source.window.PIANO_CLASSICS,...source.window.PIANO_ORIGINALS];
assert.equal(catalog.length,12);
const output=[];

// Each source event is [quarter, pitch, notation length in quarters, _, staff].
// Ordinal matching by pitch retains chord spreads, grace notes and local rubato.
// All notes must match the rendered take one to one, without pitch guessing.
function compile(index,meter,key,bpm,cuts,notes){
  const piece=catalog[index], title=piece.title;
  assert.equal(notes.length,piece.notes.length,title);
  const available=Array.from({length:109},()=>[]);
  for(const [time,pitch] of piece.notes)available[pitch].push(time);
  notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const bars=cuts.slice(1).map((to,i)=>({start:0,end:0,beats:rounded(to-cuts[i]),upper:[],lower:[]}));
  let ix=0;
  for(const [on,pitch,length,,staff] of notes){
    const time=available[pitch].shift();
    assert(Number.isFinite(time),title+' unknown pitch '+pitch+' @'+on);
    assert(staff===1||staff===2,title+' unknown staff '+staff);
    while(on>=cuts[ix+1]-1e-6)ix++;
    const bar=bars[ix];
    assert(bar,title+' note outside bars '+on);
    const position=rounded((on-cuts[ix])/bar.beats);
    const span=rounded(Math.min(1-position,length/bar.beats));
    assert(position>=0 && position<1 && span>0 && span<=1,title+' bad coordinate '+on);
    const voice=staff===1?bar.upper:bar.lower, last=voice.at(-1);
    if(last && last[0]===position){
      last[1]=Math.max(last[1],span);
      last[2].push(pitch);
      last[3]=Math.min(last[3],time);
    }else voice.push([position,span,[pitch],time]);
  }
  assert(available.every(arr=>arr.length===0),title);
  const count=bars.reduce((n,b)=>n+b.upper.concat(b.lower).reduce((v,e)=>v+e[2].length,0),0);
  assert.equal(count,piece.notes.length);
  const first=bars.map(b=>b.upper.concat(b.lower).sort((a,b)=>a[0]-b[0]||a[3]-b[3])[0]);
  for(let i=0;i<bars.length;i++){
    const start=first[i];
    assert(start,title+' empty measure '+i);
    if(!i)continue;
    let t=start[3];
    if(start[0]>0){
      // A bar can start with rests on both staves. Infer the intervening
      // downbeat from the closest played notes on its two sides.
      const prev=bars[i-1], last=prev.upper.concat(prev.lower).sort((a,b)=>b[0]-a[0]||b[3]-a[3])[0];
      const before=(1-last[0])*prev.beats, after=start[0]*bars[i].beats;
      t=last[3]+(t-last[3])*before/(before+after);
    }
    bars[i].start=bars[i-1].end=sec(t);
  }
  bars.at(-1).end=piece.duration;
  for(const [i,b] of bars.entries()){
    assert(b.start<b.end && (i===0||b.start===bars[i-1].end),title+' timing '+i);
    for(const voice of [b.upper,b.lower]){
      let prev=-1;
      for(const [p,d,chord,t] of voice){
        assert(t>=b.start && t<b.end && t>prev,title+' bar '+(i+1)+' onset '+t+' start '+b.start+' end '+b.end+' prev '+prev);
        assert(chord.length===new Set(chord).size && chord.every(n=>n>=21&&n<=108),title);
        prev=t;
      }
    }
  }
  output[index]={meter,key,bpm,bars};
  console.log(index,title,bars.length,'measures',count,'pitches',bars.reduce((m,b)=>Math.max(m,b.lower.length,b.upper.length),0),'max attacks/staff/bar');
}

// Written pickups, short cadential measures and repeats are retained. The
// original 46/8 cadenza is divided into readable units for narrow screens.
compile(0,'3/8','Am',70,[0,...range(.5,11,1.5),...range(12,156,1.5),156.5],midi(931).notes);
const nocturne=midi('../reference/nocturne').notes.filter(n=>n[2]>0).map(([q,n,d,v,tr])=>[q,n,d+1/480,v,tr+1]);
compile(1,'12/8','Eb',60,[0,...range(.5,186.5,6),192.5,196.5,200.5,204.5,209.5,215.5,221.5],nocturne);
compile(2,'2/4','Am',111,[0,...range(1,191,2),...range(192,254,2),255],midi(108).notes);
compile(3,'9/8','Db',64,range(0,324,4.5),midi('../twilight/clair').notes);

const bach=catalog[4].notes.map(([,p],j)=>{
  if(j>=544)return [136,p,4,0,j<546?2:1];
  const slot=j%16, left=slot<2 || j<512 && slot>=8 && slot<10;
  return [j/4,p,left?(j<512?8-(slot%8):16-slot)/4:.25,0,left?2:1];
});
compile(4,'4/4','C',63,range(0,140,4),bach);

// Denote every performed turn / trill and sequential grace in B.150.
// This reader is intentionally limited to the bundled two-staff edition.
function waltzScore(){
  const z=fs.readFileSync(path.join(__dirname,'waltz.mxl'));
  let p=0,xml;
  while(p+30<z.length && z.readUInt32LE(p)===0x04034b50){
    const count=z.readUInt32LE(p+18), len=z.readUInt16LE(p+26), extra=z.readUInt16LE(p+28);
    const first=p+30+len+extra;
    if(z.toString('utf8',p+30,p+30+len)==='score.musicxml'){
      xml=zlib.inflateRawSync(z.subarray(first,first+count)).toString('utf8');
      break;
    }
    p=first+count;
  }
  assert(xml);
  const result=[];
  for(const [,num,measure] of xml.matchAll(/<measure number="(\d+)"[^>]*>([\s\S]*?)<\/measure>/g)){
    const from=Math.max(0,3*Number(num)-2);
    for(const staff of [1,2]){
      let q=from,on=from;
      const grace=[];
      for(const [,note] of measure.matchAll(/<note>([\s\S]*?)<\/note>/g)){
        const field=tag=>note.split('<'+tag+'>')[1]?.split('</'+tag+'>')[0];
        if(+field('staff')!==staff)continue;
        const length=(+field('duration')||0)/120;
        if(!note.includes('<chord')){on=q;q+=length}
        if(!note.includes('<pitch>'))continue;
        const key=12*(+field('octave')+1)+'C D EF G A B'.indexOf(field('step'))+(+field('alter')||0);
        if(note.includes('<grace')){grace.push(key);continue}
        grace.forEach((g,j)=>result.push([on-(grace.length-j)/8,g,1/8,0,staff]));
        grace.length=0;
        const turns=note.includes('<inverted-mordent')?2:note.includes('<trill-mark')?6:0;
        const step=Math.min(1/8,length/(turns+1));
        for(let j=0;j<turns;j++)result.push([on+j*step,key+j%2,step,0,staff]);
        result.push([on+turns*step,key,length-turns*step,0,staff]);
      }
      assert(Math.abs(q-from-(+num===0?1:3))<1e-6 && !grace.length);
    }
  }
  return result;
}
compile(5,'3/4','Am',118,[0,...range(1,241,3)],waltzScore());
const dream=midi('traumerei').notes;
compile(6,'4/4','F',50,[0,...range(1,129,4)],[
  ...dream.filter(n=>n[0]<33), ...dream.filter(n=>n[0]>=1).map(([q,...r])=>[q+32,...r])
]);
function minuetScore(){
  const bars=JSON.parse(read('../baroque/minuet.cjs').match(/const bars=(\[[\s\S]+?\]);/)[1]);
  const result=[];
  for(let j=0;j<64;j++){
    const bar=j%16+(j>=32?16:0);
    for(const [u,n,d,hand] of bars[bar]){
      const q=3*j+u/384;
      const turn=hand===1&&([2,10,29].includes(bar)&&u===384||[4,12].includes(bar)&&u===0);
      if(turn){
        result.push([q,n,.125,0,hand],[q+.125,n+(bar===29?1:-1),.125,0,hand],[q+.25,n,d/384-.25,0,hand]);
      }else result.push([q,n,d/384,0,hand]);
    }
  }
  return result;
}
compile(7,'3/4','G',118,range(0,192,3),minuetScore());
const gym=midi('../twilight/gymnopedie').notes;
compile(8,'3/4','D',73,range(0,234,3),[
 ...gym.filter(n=>n[0]<117),
 ...gym.filter(n=>n[0]<93).map(([q,...r])=>[q+117,...r]),
 ...gym.filter(n=>n[0]>=117).map(([q,...r])=>[q+93,...r])
]);
compile(9,'2/4','C',90,[...range(0,302,2),303.5],midi(263).notes);

// Ask the two local v1.0 score factories for the written subdivisions,
// before the original swing, hand delays and chord spreads are applied.
function originals(){
  const sheet=read('../../src/pieces.js');
  const a=sheet.indexOf('function score('), b=sheet.indexOf('function lake()');
  assert(a>=0 && b>a);
  const notation=function score(){
    const cuts=[0],notes=[];
    let origin=0,count=0;
    function bar(seconds,n,write){
      origin=cuts.at(-1);count=n;write();cuts.push(origin+n/2);
    }
    function play(t,names,length,v,delay,spread){
      const final=count===9||count===11;
      const right=final?(count===9?t===4.3||delay===.072:t===3&&names==='A5'||delay>0)
        :count===6?spread===.021:spread===.009;
      for(const name of names.split('+')){
        notes.push([origin+t/2,pitch(name),Math.min(count-t,Math.max(.5,Math.round(length*2)/2))/2,0,right?1:2]);
      }
    }
    return {bar,play,pedal(){},finish(){return {cuts,notes}}};
  };
  const local={window:{}};
  vm.runInNewContext(sheet.slice(0,a)+notation.toString()+'\n'+sheet.slice(b),local);
  return local.window.PIANO_ORIGINALS;
}
const [lake,alley]=originals();
compile(10,'6/8','D',84,lake.cuts,lake.notes);
compile(11,'4/4','F',118,alley.cuts,alley.notes);
assert.equal(output.length,catalog.length);
fs.writeFileSync(path.join(__dirname,'../../src/reference.js'),
 '// Generated by library/reference/compile.cjs. See SCORES.md for sources.\nwindow.PIANO_REFERENCE = '+JSON.stringify(output)+';\n');

