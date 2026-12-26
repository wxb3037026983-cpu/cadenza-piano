'use strict';
// Default: local metadata only. Passing a directory of <Mutopia ID>.mid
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
}
if(require.main===module)(async()=>{
  auditIndex(catalog);
  if(process.argv[2])await auditFiles(process.argv[2]);
  console.log('PASS',catalog.length,process.argv[2]?'files and scores':'metadata entries (offline)');
})().catch(err=>{console.error(err);process.exitCode=1});
module.exports={auditIndex};
