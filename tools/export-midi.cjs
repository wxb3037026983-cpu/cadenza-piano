'use strict';
// Build and decode the piano performance independently. No third-party code.
// node tools/export-midi.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
global.window={};
require('../src/sonata.js');
const works=window.PIANO_SONATA;
const destination=path.resolve(__dirname,'../dist/Between-Tides-Performance-v1.1.mid');
fs.mkdirSync(path.dirname(destination),{recursive:true});
const ppq=9600;
const output=[[],[]],tempi=[],expected=[],metaChecks=[];
const micros=t=>Math.round(t*1e6);
function writeInt(value,size) { const data=Buffer.alloc(size);data.writeUIntBE(value,0,size);return data; }
function vlq(n) {
  assert(Number.isInteger(n)&&n>=0&&n<=0x0fffffff);
  const bytes=[n&127]; while((n>>>=7))bytes.unshift(128|(n&127));return Buffer.from(bytes);
}
function chunk(name,bytes){return Buffer.concat([Buffer.from(name,'ascii'),writeInt(bytes.length,4),bytes]);}
function add(track,tick,priority,bytes){output[track].push({tick,priority,bytes});}
function meta(track,tick,type,value,priority=0){
  const payload=Buffer.from(value);
  add(track,tick,priority,Buffer.concat([Buffer.from([255,type]),vlq(payload.length),payload]));
}
function mark(tick,type,label){meta(0,tick,type,label,2);metaChecks.push({tick,type,label});}
function key(tick,id){
  const values={Dm:[-1,1],D:[2,0],Bb:[-2,0],Gm:[-2,1]}[id];
  assert(values,id);meta(0,tick,89,values);
}
function meter(tick,text){
  const [n,d]=text.split('/').map(Number);
  meta(0,tick,88,[n,Math.log2(d),text==='6/8'?36:24,8]);return n*4/d;
}
let grid=0,clock=0;
// One tempo event per notated bar keeps the sequencer's grid musical. The
// microtiming inside each bar is embedded in the individual event ticks.
function span(quarters,finish){
  const period=Math.round((finish-clock)/quarters);
  assert(period>=1&&period<=0xffffff);
  tempi.push({tick:grid,period,clock});
  meta(0,grid,81,writeInt(period,3),1);
  grid+=quarters*ppq; clock+=period*quarters;
}
function toTick(time){
  let i=tempi.length-1;
  while(i>0&&tempi[i].clock>time)i--;
  const p=tempi[i];return p.tick+Math.round((time-p.clock)*ppq/p.period);
}
function midi(time,priority,status,key,value){
  const tick=toTick(time);
  add(1,tick,priority,Buffer.from([status,key,value]));
  expected.push({time,status,key,value,priority});
}
meta(0,0,3,'Between Tides / 潮汐之间 · Cadenza');
meta(1,0,3,'Grand Piano');
meta(1,0,4,'Acoustic Grand Piano');
add(1,0,-1,Buffer.from([0xc0,0]));
const movements=[];
let offset=0;
for(const [i,p] of works.entries()){
   const {notes,score,pedals,duration}=p;
   const last=i===works.length-1;
   const head=180000; // MP3 mastering lead-in, in microseconds
   const start=offset+head;
   const end=Math.max(...notes.map(([s,n,d])=>micros(s+d)),...pedals.map(x=>micros(x[1])));
   const next=start+Math.max(micros(duration)+(last?350000:1750000),end+(last?3300000:4100000));
   const first=start+micros(score.bars[0].start)-12000;
   if(!i)span(meter(0,'1/4'),first); // single short upbeat before the opening attack
   const chapterTick=toTick(offset);
   const chapter=p.title+' / '+p.work;
   mark(chapterTick,6,chapter);
   movements.push({chapter,tick:chapterTick,time:offset});
   const quarters=meter(grid,score.meter);
   let previousKey=null;
   for(const [idx,bar] of score.bars.entries()){
      if(previousKey!==bar.key)key(grid,bar.key);
      previousKey=bar.key;
      if(bar.label)mark(grid,7,'m.'+(idx+1)+' '+bar.label);
      // Begin each bar 12ms before its theoretical downbeat so the left hand's
      // lightly anticipated attacks stay in the correct measure in the editor.
      span(quarters,start+micros(bar.end)-12000);
   }
   // The pause and final resonance occupy a blank measure.
   span(quarters,last?next:next+head+micros(works[i+1].score.bars[0].start)-12000);
   for(const [s,n,d,v] of notes){
      midi(start+micros(s),3,0x90,n,Math.max(1,Math.round(v*127)));
      midi(start+micros(s+d),1,0x80,n,0);
   }
   for(const [s,e] of pedals){
      midi(start+micros(s),2,0xb0,64,127);
      midi(start+micros(e),2,0xb0,64,0);
   }
   offset=next;
}
const byTime=(a,b)=>a.tick-b.tick||a.priority-b.priority;
const tracks=output.map((ev,i)=>{
   meta(i,grid,47,[],9);
   let prev=0;const bytes=[];
   for(const e of ev.sort(byTime)){bytes.push(vlq(e.tick-prev),e.bytes);prev=e.tick;}
   return chunk('MTrk',Buffer.concat(bytes));
});
const header=chunk('MThd',Buffer.concat([1,tracks.length,ppq].map(n=>writeInt(n,2))));
fs.writeFileSync(destination,Buffer.concat([header,...tracks]));
// Re-open the on-disk SMF. Derive absolute time from decoded tempo events alone.
const bytes=fs.readFileSync(destination);
let ptr=0;
function number(len){const v=bytes.readUIntBE(ptr,len);ptr+=len;return v;}
function readVlq(){let n=0,b;do{b=number(1);n=128*n+(b&127);}while(b&128);return n;}
function headerSize(id){assert.equal(bytes.toString('ascii',ptr,ptr+4),id);ptr+=4;return number(4);}
assert.equal(headerSize('MThd'),6);assert.equal(number(2),1);assert.equal(number(2),2);
const division=number(2),decodeMap=[],actual=[],markers=[];
let endTick,programCount=0,meterCount=0,keyCount=0;
for(let track=0;track<2;track++){
  const len=headerSize('MTrk'),limit=ptr+len;
  let tick=0,done=false,lastTempoTick=0,us=0,tempo=500000;
  while(ptr<limit){
    assert(!done);tick+=readVlq();const status=number(1);
    if(status===255){
      const type=number(1),size=readVlq(),value=bytes.subarray(ptr,ptr+size);ptr+=size;
      if(type===81){
        us+=(tick-lastTempoTick)*tempo/division;
        tempo=value.readUIntBE(0,3);lastTempoTick=tick;
        decodeMap.push({tick,tempo,us});
      }else if(type===6||type===7)markers.push({tick,type,label:value.toString('utf8')});
      else if(type===88)meterCount++;
      else if(type===89)keyCount++;
      else if(type===47){assert.equal(size,0);done=true;endTick??=tick;assert.equal(tick,endTick);}
    }else if(status===0xc0){assert.equal(number(1),0);programCount++;}
    else {
      assert([0x80,0x90,0xb0].includes(status));
      actual.push({tick,status,key:number(1),value:number(1)});
    }
  }
  assert(done&&ptr===limit);
}
assert.equal(ptr,bytes.length);assert.equal(division,ppq);assert.equal(programCount,1);
assert.equal(meterCount,4);assert.equal(keyCount,works.reduce((n,p)=>n+p.score.bars.filter((b,i,a)=>!i||b.key!==a[i-1].key).length,0));
assert.deepEqual(markers,metaChecks.sort((a,b)=>a.tick-b.tick));
function at(tick){
   const seg=decodeMap.findLast(p=>p.tick<=tick);
   return seg.us+(tick-seg.tick)*seg.tempo/division;
}
expected.sort((a,b)=>a.time-b.time||a.priority-b.priority);
assert.equal(actual.length,expected.length);
let peak=0,strikes=0,pedalPairs=0,pedal=false;
const down=new Set();
for(const [idx,e] of actual.entries()){
   const source=expected[idx];
   assert.equal(e.status,source.status);assert.equal(e.key,source.key);assert.equal(e.value,source.value);
   peak=Math.max(peak,Math.abs(at(e.tick)-source.time));
   if(e.status===0x90){assert(!down.has(e.key));down.add(e.key);strikes++;}
   if(e.status===0x80)assert(down.delete(e.key));
   if(e.status===0xb0){assert.equal(e.key,64);assert.notEqual(pedal,e.value>0);pedal=e.value>0;if(!pedal)pedalPairs++;}
}
assert(!pedal&&!down.size);assert(peak<100);assert(Math.abs(at(endTick)-offset)<10);
for(const m of movements){assert(Math.abs(at(m.tick)-m.time)<100);console.log(m.chapter,at(m.tick)/1e6);}
console.log({strikes,pedalPairs,tempoEvents:decodeMap.length,seconds:at(endTick)/1e6,peakErrorMs:peak/1000,bytes:bytes.length});
console.log('Verified:',destination);
