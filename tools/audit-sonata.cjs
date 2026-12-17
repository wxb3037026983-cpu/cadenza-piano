'use strict';
// Read the same ABC strings shown in the music desk, independently from the
// composer. Run "node tools/audit-sonata.cjs" from the source directory.
const assert = require('node:assert/strict');
const abcjs = require('abcjs');
global.window = {};
require('../src/sonata.js');
const movements = window.PIANO_SONATA;
const ms = sec => Math.round(1000 * sec);
const alterations = { natural: 0, flat: -1, sharp: 1, dblflat: -2, dblsharp: 2 };
const steps = [0, 2, 4, 5, 7, 9, 11];
function pitchesFor(staff) {
  const key = Object.fromEntries((staff.key.accidentals || []).map(({note,acc}) =>
    ['CDEFGAB'.indexOf(note.toUpperCase()), alterations[acc]]));
  const local = new Map();
  return ({pitch, accidental}) => {
    const octave = Math.floor(pitch / 7), diatonic = pitch - octave * 7;
    if (accidental) {
      assert(Object.hasOwn(alterations, accidental), accidental);
      local.set(pitch, alterations[accidental]);
    }
    return 60 + 12 * octave + steps[diatonic] + (local.get(pitch) ?? key[diatonic] ?? 0);
  };
}
function parseMeasure(bar, meter, where) {
  const text = ['X:1','M:'+meter,'L:1/16','%%score {1 | 2}','V:1 clef=treble','V:2 clef=bass','K:'+bar.key,
    '[V:1] '+(bar.dyn ? '!'+bar.dyn+'!' : '')+bar.r+' |','[V:2] '+bar.l+' |'].join('\n');
  const tune = abcjs.parseOnly(text)[0];
  assert(!tune.warnings?.length, where + ' ' + tune.warnings);
  assert.equal(tune.lines.length, 1, where);
  assert.equal(tune.lines[0].staff.length, 2, where);
  return tune.lines[0].staff;
}
function audit({title,notes,pedals,duration,score}) {
  const {bars, meter, sections} = score;
  const [num, den] = meter.split('/').map(Number);
  const units = 16 * num / den;
  const expected = [];
  let rests=0, chords=0, maxReach=0, maxSync=0, minSeparation=Infinity;
  for (let j=0; j<bars.length; ++j) {
    const b=bars[j], name=title+' m.'+(j+1);
    assert(b.end>b.start && b.start>=0 && b.end<=duration, name+' clock');
    if (j) assert.equal(b.start, bars[j-1].end, name+' discontinuity');
    const staves = parseMeasure(b,meter,name);
    const hands = [];
    const timesByBeat = new Map([[0, b.start],[units, b.end]]);
    for(const [side, staff] of staves.entries()){
      const times = side ? b.lt : b.rt;
      const pitches = pitchesFor(staff);
      const items = staff.voices[0].filter(e=>e.el_type==='note');
      const timeline = [];
      let beat = 0;
      assert.equal(items.length, times.length, name+' event count');
      for (let i=0; i<items.length; ++i) {
        const item=items[i], start=times[i], tick=item.duration*16;
        assert(start>=b.start-.009 && start<b.end && (!i || start>times[i-1]), name+' time '+start);
        assert(Number.isInteger(tick)&&tick>0, name+' length');
        if(timesByBeat.has(beat)) {
          const diff=Math.abs(ms(start)-ms(timesByBeat.get(beat)));
          maxSync=Math.max(maxSync,diff);
          assert(diff<=16, name+' unaligned hands');
        } else timesByBeat.set(beat,start);
        const midi=(item.pitches||[]).map(pitches);
        if (item.rest) ++rests;
        else assert(midi.length>0,name+' no pitch');
        if (midi.length>1) {
          ++chords;
          maxReach=Math.max(maxReach,Math.max(...midi)-Math.min(...midi));
          assert(new Set(midi).size===midi.length, name+' duplicate pitch in chord');
        }
        for (let k=0;k<midi.length;k++) {
          expected.push({n:midi[k],t:ms(start)+(midi.length>=3?6:4)*k, bar:j+1, side});
        }
        for(let u=0;u<tick;u++) timeline.push(midi);
        beat += tick;
      }
      assert.equal(beat,units,name+' meter '+side);
      hands.push(timeline);
    }
    for (let i=0;i<units;i++) {
      const gap=Math.min(...hands[0][i])-Math.max(...hands[1][i]);
      minSeparation=Math.min(gap,minSeparation);
      assert(gap>0,name+' hand crossing at unit '+i);
    }
    const grid=[...timesByBeat].sort((a,b)=>a[0]-b[0]);
    for (let i=1; i<grid.length;i++) {
      const ratio=(grid[i][1]-grid[i-1][1])/(grid[i][0]-grid[i-1][0])*units/(b.end-b.start);
      assert(ratio>.55 && ratio<1.6, name+' inconsistent beat map '+ratio);
    }
  }
  assert(maxReach<=13,title+' chord span');
  assert.equal(expected.length,notes.length,title+' attack count');
  expected.sort((a,b)=>a.t-b.t||a.n-b.n);
  const ends = new Map();
  let maxDelta=0;
  for (const [i,[t,n,d,v]] of notes.entries()) {
    const e=expected[i], label=title+' m.'+e.bar+' attack '+(i+1);
    assert([t,n,d,v].every(Number.isFinite)&&Number.isInteger(n)&&n>=21&&n<=108,label+' MIDI');
    assert(t>=0&&d>0&&t+d<=duration&&v>0&&v<=1,label+' invalid note');
    assert(t>=(ends.get(n)||0)-1e-6,label+' overlap');
    ends.set(n,t+d);
    if (i) assert(t>=notes[i-1][0],label+' order');
    assert.equal(n,e.n,label+' pitch');
    const delta=Math.abs(ms(t)-e.t);
    maxDelta=Math.max(delta,maxDelta);
    assert(delta<=1,label+' onset delta '+delta+'ms');
  }
  for(const [i,[from,to]] of pedals.entries()) {
    assert(from>=0&&to>from&&to<=duration&&(!i||from>=pedals[i-1][1]),title+' pedal '+i);
  }
  for (const {bar,label} of sections) assert.equal(bars[bar-1].label,label,title+' cue '+bar);
  console.log(title,JSON.stringify({meter,bars:bars.length,notes:notes.length,rests,chords,maxReach,minSeparation,
    pedals:pedals.length,maxHandDeltaMs:maxSync,maxOnsetDeltaMs:maxDelta,duration}));
}
assert.equal(movements.length,3);
for (const piece of movements) audit(piece);
const total=f=>movements.reduce((s,x)=>s+f(x),0);
console.log('PASS',total(x=>x.score.bars.length),'measures,',total(x=>x.notes.length),'pitches,',total(x=>x.duration).toFixed(3),'seconds');
