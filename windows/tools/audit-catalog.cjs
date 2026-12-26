'use strict';
// Default: local metadata only. Passing a directory of <catalog ID>.mid
// fixtures checks the original bytes, parser, and both staves of every measure.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const abc=require('abcjs');
const catalog=require('../catalog/scores.json');
global.window={};
require('../src/notate.js');
require('../src/import.js');
function suites(items){
  const all=new Map();
  for(const t of items)if(t.suite){
    if(!all.has(t.suite))all.set(t.suite,[]);
    all.get(t.suite).push(t);
  }
  for(const list of all.values())list.sort((a,b)=>a.movement-b.movement);
  return all;
}
function auditIndex(items){
  const ids=new Set(),paths=new Set(),hashes=new Set();
  assert(items.length>0);
  for(const t of items){
    const check=(value,name)=>assert(value,String(t.id)+' '+name);
    check(Number.isSafeInteger(t.id)&&t.id>0&&t.id<1e7,'id');
    check(!ids.has(t.id)&&!paths.has(t.path)&&!hashes.has(t.sha256),'duplicate');
    ids.add(t.id);paths.add(t.path);hashes.add(t.sha256);
    check(/^(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\/)+[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.mid$/.test(t.path)&&!/\s/.test(t.path),'MIDI path');
    check(/^[a-f0-9]{64}$/.test(t.sha256),'checksum');
    check(t.bytes>=22&&t.bytes<=262144,'bytes');
    for(const k of ['bytes','notes','duration','bars','bpm'])check(Number.isSafeInteger(t[k])&&t[k]>0,k);
    for(const k of ['title','composer','latin','original','category','edition'])check(typeof t[k]==='string'&&t[k].trim(),k);
    check(typeof t.aliases==='string'&&typeof t.opus==='string','search aliases');
    check(t.provider===undefined||t.provider==='cadenza','provider');
    check(!t.featured||t.featured===true,'featured');
    if(t.provider==='cadenza'){
      check(t.id>=100000&&t.path==='midi/'+t.id+'.mid','local resource');
      const url=new URL(t.source);
      check(url.protocol==='https:'&&['github.com','noctavepiano.com','www.mutopiaproject.org'].includes(url.host),'edition');
      const data=fs.readFileSync(path.resolve(__dirname,'../catalog',t.path));
      check(data.length===t.bytes&&data.subarray(0,4).toString()==='MThd'&&
         crypto.createHash('sha256').update(data).digest('hex')===t.sha256,'local backup');
    }else check(t.id<100000,'Mutopia id');
  }
  const groups=suites(items);
  for(const [key,parts] of groups){
    assert(parts[0].work&&parts.length>1&&parts.every((t,i)=>t.movement===i+1&&t.parts===parts.length&&
       t.work===parts[0].work&&t.composer===parts[0].composer),key+' incomplete or mixed');
  }
  for(let i=1;i<=32;i++)assert(groups.has('beeth-'+i),'Sonata '+i);
  assert.deepEqual(groups.get('beeth-14').map(t=>t.id),[100141,100142,100143]);
  assert.equal(items.filter(t=>t.suite?.startsWith('beeth-')).length,102);
  for(const t of items.filter(t=>!t.suite)){
    assert(!t.movement&&!t.parts,'orphan movement '+t.id);
  }
}
async function auditFiles(dir){
  const checked=new Set();
  for(const t of catalog){
    const bytes=fs.readFileSync(path.join(dir,t.id+'.mid'));
    assert.equal(bytes.length,t.bytes,t.path);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),t.sha256,t.path);
    const piece=await window.CadenzaFiles.parse([Uint8Array.from(bytes).buffer],t.title,'MIDI');
    assert.equal(piece.notes.length,t.notes,t.path);
    assert.equal(piece.score.bars.length,t.bars,t.path);
    assert.equal(Math.floor(piece.duration),t.duration,t.path);
    assert.equal(piece.bpm,t.bpm,t.path);
    assert.equal(piece.missed,0,t.path);
    assert(!piece.singleStaff,t.path);
    for(const [i,[s,n,d,v]]of piece.notes.entries()){
      assert(s>=0&&s+d<=piece.duration&&d>0&&v>0&&v<=1&&n>=21&&n<=108,t.path);
      if(i)assert(piece.notes[i-1][0]<=s,t.path);
    }
    for(const [j,b]of piece.score.bars.entries()){
      const label=t.path+' m.'+(j+1);
      const music=['X:1','M:'+b.meter,'L:1/16','%%score {1 | 2}','V:1 clef=treble','V:2 clef=bass','K:'+b.key,
       '[V:1] '+b.r+' |','[V:2] '+b.l+' |'].join('\n');
      assert(b.end>b.start,label);
      if(checked.has(music))continue;
      const tune=abc.parseOnly(music)[0];
      assert(!tune.warnings?.length,label+' '+tune.warnings);
      assert.equal(tune.lines[0].staff.length,2,label);
      checked.add(music);
    }
  }
  const groups=suites(catalog);
  for(const [key,parts] of groups){
    const buffers=parts.map(t=>Uint8Array.from(fs.readFileSync(path.join(dir,t.id+'.mid'))).buffer);
    const piece=await window.CadenzaFiles.parse(buffers,parts[0].work,'MIDI');
    const sum=what=>parts.reduce((s,t)=>s+t[what],0);
    assert.equal(piece.notes.length,sum('notes'),key);
    assert.equal(piece.score.bars.length,sum('bars'),key);
    assert.equal(piece.missed,0,key);
    assert.equal(piece.movements.length,parts.length,key);
    assert(parts.every(t=>t.totalDuration===Math.floor(piece.duration)),key);
    for(const [i,m] of piece.movements.entries()){
      assert.equal(m.bpm,parts[i].bpm,key);
      assert.equal(m.bar,parts.slice(0,i).reduce((s,t)=>s+t.bars,0),key);
      const next=piece.movements[i+1]?.start??piece.duration;
      assert.equal(Math.floor(next-m.start),parts[i].duration,key);
      assert.equal(piece.notes.filter(n=>n[0]>=m.start&&n[0]+n[2]<next).length,parts[i].notes,key);
      for(const b of piece.score.bars.slice(m.bar,m.bar+parts[i].bars)){
        assert(b.start>=m.start&&b.start<next,key);
        assert([...b.rt,...b.lt].every(t=>t>=m.start-1e-3&&t<=b.end+1e-3),key);
      }
    }
  }
  console.log('PASS',groups.size,'complete multi-movement works');
}
if(require.main===module)(async()=>{
  auditIndex(catalog);
  if(process.argv[2])await auditFiles(process.argv[2]);
  console.log('PASS',catalog.length,process.argv[2]?'files and scores':'metadata entries (offline)');
})().catch(err=>{console.error(err);process.exitCode=1});
module.exports={auditIndex};
