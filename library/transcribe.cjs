'use strict';
// Performance reference editions. Translate key attacks to two readable notation
// voices and retain the separate real clock: the audio is never re-quantized.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const abc=require('abcjs');
const ms=t=>Math.round(t*10000)/10000;
const BASE=[0,2,4,5,7,9,11], NAMES='CDEFGAB';
const major='Cb Gb Db Ab Eb Bb F C G D A E B F# C#'.split(' ');
const minor='Abm Ebm Bbm Fm Cm Gm Dm Am Em Bm F#m C#m G#m D#m A#m'.split(' ');
const sign={'-1':'_',0:'=',1:'^'};
function signature(key) {
  const fifths=(key.endsWith('m')?minor:major).indexOf(key)-7;
  assert(fifths>=-7,'Unknown key '+key);
  const keyAlts=BASE.map(()=>0);
  for (const a of (fifths>0?'FCGDAEB':'BEADGCF').slice(0,Math.abs(fifths))) {
    keyAlts[NAMES.indexOf(a)]=Math.sign(fifths);
  }
  return {keyAlts,fifths,minor:key.endsWith('m')};
}
function candidates(n,tonality) {
  const {keyAlts,fifths,minor}=tonality, options=[];
  for(let letter=0;letter<7;letter++){
    const oct=Math.round((n-BASE[letter])/12)-5;
    const alter=n-60-12*oct-BASE[letter];
    if(Math.abs(alter)>1)continue;
    const raw=NAMES[letter], name=oct>0?raw.toLowerCase()+"'".repeat(oct-1):raw+','.repeat(-oct);
    let cost=alter===keyAlts[letter]?0:alter===0?1:2;
    if(cost===2){
      if(alter>0 && (fifths<0 || (!minor && fifths===0&&n%12===10)))cost+=1;
      if(alter<0 && (fifths>0 || (minor && fifths===0&&n%12!==10)))cost+=1;
      if([0,4,5,11].includes(n%12))cost+=2;
    }
    options.push({name,alter,cost,letter,height:oct*7+letter});
  }
  return options;
}
function spell(pitches,state,tonality) {
  // A chord's heads should not cover one another because of an enharmonic
  // spelling. Search the small set of possible names from bass to treble.
  let best=Infinity,answer=[];
  function choose(i,arr,total){
    if(total>=best)return;
    if(i===pitches.length){answer=arr;best=total;return}
    for(const item of candidates(pitches[i],tonality)){
      const clash=arr.length&&arr.at(-1).height>=item.height;
      choose(i+1,arr.concat(item),total+item.cost+(clash?16:0));
    }
  }
  choose(0,[],0);
  const letters=answer.map(({name,letter,alter,height})=>{
    const prior=state.get(height)??tonality.keyAlts[letter];
    state.set(height,alter);
    return (alter===prior?'':sign[alter])+name;
  });
  return letters.length>1?'['+letters.join('')+']':letters[0];
}
// One integer unit is a 64th note. ABC L:1/16.
const values=[96,64,56,48,32,28,24,16,14,12,8,7,6,4,3,2,1];
const legal=new Set(values);
const token=d=>d===4?'':d%4===0?String(d/4):d%2===0?(d===2?'/2':(d/2)+'/2'):(d===1?'/4':d+'/4');
const penalty=d=>legal.has(d)?0:.57;
const bias=t=>t%4===0?0:t%2===0?.2:.8;
function quantize(row,width){
  // Preserve every onset and the order of rapid ornaments. Prefer the nearest
  // metric subdivisions, with a small cost for a complex tied duration.
  const n=row.length;
  assert(n<=width,'Too many attacks '+n+' for '+width+' units');
  const cost=[0],prev=[];
  for(let i=0;i<n;i++){
    const pos=row[i][0]*width;
    const stage=[],from=[];
    for(let t=i;t<=width-n+i;t++){
      const local=(pos-t)**2 + bias(t) + (i===n-1?penalty(width-t):0);
      let value=Infinity,ix=-1;
      if(!i)value=local+(!t?0:penalty(t)+.18);
      else for(let u=i-1;u<t;u++){
        const e=local+cost[u]+penalty(t-u);
        if(e<value){value=e;ix=u}
      }
      stage[t]=value;from[t]=ix;
    }
    prev.push(from);
    cost.length=0;
    cost.push(...stage);
  }
  let k=n-1;
  for(let i=n;i<width;i++)if(cost[i]<cost[k])k=i;
  const out=[width];
  for(let i=n-1;i>=0;i--){out.unshift(k);k=prev[i][k]}
  return out;
}
function pieces(start,length,group){
  if(legal.has(length))return [length];
  let best=Infinity,cut;
  for(const d of values){
    if(d>=length)continue;
    const cost=penalty(length-d)*4+((start+d)%group===0?0:1)+bias(start+d);
    if(cost<best){best=cost;cut=d}
  }
  return [cut,...pieces(start+cut,length-cut,group)];
}
function sounding(span,nominal) {
  // Keep short gate times under a continuous texture as articulations, not a
  // dense row of short rests. Distinct gaps still receive measured rests.
  if(span<=4||nominal>span*.67)return span;
  const choices=values.filter(d=>d<span&&legal.has(span-d));
  if(!choices.length)return span;
  const err=d=>Math.abs(nominal-d)+bias(d);
  const best=choices.sort((a,b)=>err(a)-err(b))[0];
  return span-best>=4?best:span;
}
function voice(source,start,end,width,group,tonality){
  const row=source.filter(e=>e[2].length).map(([frac,dur,ns,when])=>
    [frac,dur,ns.slice().sort((a,b)=>a-b),when]).sort((a,b)=>a[0]-b[0]||a[3]-b[3]);
  const pos=quantize(row,width), chunks=[], times=[], state=new Map();
  const build=(x,t,when)=>{
    if(chunks.length&&t%group===0)chunks.push(' ');
    chunks.push(x);
    times.push(ms(when));
  };
  const attack=i=>row[i]?.[3]??end;
  const interpolate=(i,t)=>{
    const a=i<0?0:pos[i], prev=i<0?start:attack(i);
    return prev+(attack(i+1)-prev)*(t-a)/(pos[i+1]-a);
  };
  const rests=(i,t,d)=>{
    if(!d)return;
    for(const v of pieces(t,d,group)){
      build('z'+token(v),t,interpolate(i,t));
      t+=v;
    }
  };
  rests(-1,0,pos[0]);
  for(let i=0;i<row.length;i++){
    const t=pos[i],d=pos[i+1]-t;
    // Three even, unambiguous attacks grouped into one duple subdivision.
    const tripletSpan=pos[i+3]-t;
    if([8,16].includes(tripletSpan)&&t%tripletSpan===0&&
       [0,1,2].every(j=>Math.abs(row[i+j][0]*width-(t+j*tripletSpan/3))<.36)){
      for(let j=0;j<3;j++)build((j===0?'(3':'')+spell(row[i+j][2],state,tonality)+token(tripletSpan/2),t+j*tripletSpan/3,attack(i+j));
      i+=2;
      continue;
    }
    const played=sounding(d,row[i][1]*width);
    let at=t;
    for(const v of pieces(t,played,group)){
      build(spell(row[i][2],state,tonality)+token(v)+(at+v<t+played?'-':''),at,at===t?attack(i):interpolate(i,at));
      at+=v;
    }
    rests(i,at,d-played);
  }
  for(let i=0;i<times.length;i++)assert(Number.isFinite(times[i])&&(!i||times[i]>=times[i-1]),JSON.stringify({times,row}));
  return {line:chunks.join(''),times,row};
}
function verify(right,left,meta,width,tonality){
  const txt=['X:1','M:'+meta.meter,'L:1/16','%%score { (1) | (2) }','V:1 clef=treble','V:2 clef=bass','K:'+meta.key,
    '[V:1] '+right.line+' |','[V:2] '+left.line+' |'].join('\n');
  const tune=abc.parseOnly(txt)[0];
  assert(!tune.warnings,txt+'\n'+tune.warnings?.join('\n'));
  for(const [i,staff] of tune.lines[0].staff.entries()){
    const part=i===0?right:left,actual=[],state=new Map();
    let total=0,count=0,mult=1;
    for(const el of staff.voices[0]){
      if(el.el_type!=='note')continue;
      count++;
      if(el.startTriplet)mult=el.tripletMultiplier;
      total+=el.duration*mult*64;
      if(el.endTriplet)mult=1;
      for(const p of el.pitches||[]){
        const height=p.pitch,oct=Math.floor(height/7),letter=height-oct*7;
        if(p.accidental)state.set(height,{sharp:1,natural:0,flat:-1}[p.accidental]);
        const alter=state.get(height)??tonality.keyAlts[letter];
        if(!p.endTie)actual.push(60+oct*12+BASE[letter]+alter);
      }
    }
    assert.equal(count,part.times.length,txt);
    assert(Math.abs(total-width)<.001,txt+'\n'+total+' !== '+width);
    assert.deepEqual(actual,part.row.flatMap(e=>e[2]),txt);
  }
}
function transcribe(data){
  return data.map(({meter,key,bpm,bars},index)=>{
    const [num,den]=meter.split('/').map(Number), tonality=signature(key);
    const group=den===8?24:16;
    const out=bars.map(({start,end,beats,upper,lower},j)=>{
      try{
        const width=Math.round((beats??num*4/den)*16);
        assert(width>0);
        const right=voice(upper,start,end,width,group,tonality);
        const left=voice(lower,start,end,width,group,tonality);
        verify(right,left,{meter,key},width,tonality);
        return {start,end,beats:width/16,r:right.line,l:left.line,rt:right.times,lt:left.times};
      }catch(e){console.log('Piece',index+1,'bar',j+1); throw e}
    });
    console.log(index+1,meter,key,bars.length,'bars,',bars.reduce((n,b)=>n+[...b.upper,...b.lower].reduce((m,e)=>m+e[2].length,0),0),'pitches checked');
    return {meter,key,bpm,bars:out};
  });
}
if(require.main===module){
  global.window={};
  require('../src/reference.js');
  const editions=transcribe(window.PIANO_REFERENCE);
  assert.equal(editions.length,12);
  const output='// Performance reference, generated by library/transcribe.cjs.\nwindow.PIANO_EDITIONS='+JSON.stringify(editions)+';\n';
  fs.writeFileSync(path.join(__dirname,'../src/editions.js'),output);
  console.log('Saved editions.js',Buffer.byteLength(output),'bytes');
}
module.exports=transcribe;
