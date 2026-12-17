'use strict';
// Original piano score. One unit is a sixteenth note. Capital C = C4, c = C5.
// A dot before a note is staccato, > means accent. + joins pitches vertically.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const scales={Dm:'Bb',F:'Bb',Bb:'Bb Eb',D:'F# C#',Gm:'Bb Eb',A:'F# C# G#'};
const white={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const val={pp:.363,p:.461,mp:.533,mf:.622,f:.718,ff:.811};
const ms=t=>Math.round(t*1000)/1000, clamp=(a,b,c)=>Math.max(b,Math.min(a,c));
function parsePitch(p) {
 const [,x,q,marks]=p.match(/^([a-gA-G])([#b]?)([,']*)$/)||[];
 if(!x)throw Error('bad pitch '+p);
 const name=x.toUpperCase(),oct=(x===name?4:5)+[...marks].reduce((a,b)=>a+(b==="'"?1:-1),0);
 return {name,oct,q,n:12*(oct+1)+white[name]+(q==='#'?1:q==='b'?-1:0)};
}
function respell(n,key) {
 const names=(key==='D'||key==='A'?'C C# D D# E F F# G G# A Bb B':'C C# D Eb E F F# G G# A Bb B').split(' ');
 const oct=Math.floor(n/12)-1,name=names[n%12];
 return (oct>=5?name.toLowerCase():name)+(oct>5?"'".repeat(oct-5):','.repeat(Math.max(0,4-oct)));
}
function cells(str) {
 return str.trim().split(/\s+/).map(s=>{
   const [ch,d]=s.split(':'),style=/^[.>~]/.test(ch)?ch[0]:'';
   const names=ch.slice(style.length);
   return {p:names==='-'?[]:names.split('+').map(parsePitch),d:+(d||2),style};
 });
}
function shift(str,n,key='D'){
 return cells(str).map(c=>c.style+(c.p.length?c.p.map(p=>respell(p.n+n,key)).join('+'):'-')+':'+c.d).join(' ');
}
function spell(list,key,group) {
 const sig=Object.fromEntries(scales[key].split(' ').map(q=>[q[0],q.slice(1)])),acc={};
 let offset=0;
 function symbol({name,oct,q}){
   const id=name+oct, current=acc[id]??sig[name]??'';
   acc[id]=q;
   return (current===q?'':q==='#'?'^':q==='b'?'_':'=')+(oct>=5?name.toLowerCase():name)+(oct>5?"'".repeat(oct-5):','.repeat(Math.max(0,4-oct)));
 }
 return list.map(({d,p,style})=>{
    const pitch=p.map(symbol).join('');
    const result=(offset%group===0?' ':'')+({'.':'.','>':'!accent!','~':'!tenuto!'}[style]||'')+(p.length>1?'['+pitch+']':pitch||'z')+(d===1?'':d);
    offset+=d;
    return result;
 }).join('').trim();
}
const chords={
 d:'D,, A,, D, F, A,',df:'F,, A,, D, F, A,',da:'A,, D, F, A, D',
 a:'A,, E, A, C# E',a7:'A,, E, G, C# E',al:'A,, E, G, A, C#',ac:'C#, E, G, A, E',
 am:'A,, E, A, C E',bb:'Bb,, F, Bb, D F',bd:'D,, Bb,, D, F, Bb,',bf:'F,, Bb,, D, F, Bb,',
 g:'G,, D, G, Bb, D',gb:'Bb,, D, G, Bb, D',gd:'D,, G,, D, G, Bb,',
 c:'C,, G,, C, E, G,',c7:'C,, G,, Bb,, E, G,',ce:'E,, G,, C, E, Bb,',cg:'G,, C, E, G, C',
 f:'F,, C, F, A, C',fa:'A,, C, F, A, C',fc:'C,, A,, C, F, A,',f7:'F,, C, Eb, A, C',
 eb:'Eb,, Bb,, Eb, G, Bb,',ebg:'G,, Bb,, Eb, G, Bb,',ebd:'D,, Bb,, Eb, G, Bb,',
 em:'E,, B,, E, G, B,',e7:'E,, B,, D, G#, B,',ed:'E,, Bb,, D, G, Bb,',edg:'G,, Bb,, E, G, Bb,',
 d7:'D,, A,, C, F#, A,',dg:'F#,, A,, C, D, A,',dM:'D,, A,, D, F#, A,',dF:'F#,, A,, D, F#, A,',dA:'A,, D, F#, A, D',
 G:'G,, D, G, B, D',GB:'B,, D, G, B, D',g7:'G,, D, F, B, D',b:'B,, F#, B, D F#',b7:'B,, F#, A, D# F#',
 fs:'F#,, C#, F#, A, C#',fs7:'F#,, C#, E, A#, C#',cs:'C#, E, G, Bb, E',bb7:'Bb,, F, Ab, D F',
 cm:'C,, G,, C, Eb, G,',ab:'Ab,, Eb, Ab, C Eb',ab7:'Ab,, Eb, Gb, C Eb',fm:'F,, C, F, Ab, C',
 ds:'D,, A,, C#, F, A,',gs:'G#,, D, F, B, D',aa:'A,, E, A, D E',dim:'C#,, G,, Bb,, E, G,'
};
const patterns={
 // The bass and upper line often move in contrary directions.
 sea:'0 1 2 3 4 3 2 1', oar:'0:4 2+3 1 0:4 2+3:4', pulse:'0:4 .2+3 - 1:4 .2+3 -',
 arc:'0 1 2 4 3 4 2 1', hush:'0:8 2+3:8', rest:'-:16',
 swell:'0 1 2 3 4:4 3 2', echo:'0:4 1:3 2:1 3:4 2 1',
 surge:'0:1 1:1 2:1 3:1 4:1 3:1 2:1 1:1 0:1 1:1 2:1 3:1 4:1 3:1 2:1 1:1',
 swell6:'0 1 3 4 3 2',rock6:'0 1 2 3 2 1',hymn6:'0:4 1 2+3:4 1',long6:'0:6 2+3:6',
 fast:'0 .2+3 1 .2+3',fly:'0 1 2 3',off:'0:3 .2+3:1 1 .2+3',
 sing:'0:4 2+3:4',step:'0 1 3 2',ring:'0:4 .2+3 -',race:'0:1 1:1 2:1 3:1 4:1 3:1 2:1 1:1'
};
function bass(h,pat){
 if(h.startsWith('='))return h.slice(1);
 const parts=h.split('/');
 const out=parts.map((name,i)=>{
   if(!chords[name])throw Error('Chord '+name);
   const a=chords[name].split(' '),temp=pat.split('/')[i]||pat.split('/')[0];
   if(!patterns[temp])throw Error('Pattern '+temp);
   return patterns[temp].replace(/(?<!:)\b[0-4]\b/g,v=>a[v]);
 });
 return out.join(' ');
}
function movement(opts){
 let current={key:opts.key,bpm:opts.bpm,dyn:'mp',ped:1,shade:0},mark={},bars=[],sections=[];
 const {meter,units,beat}=opts;
 function section(label,params={}){sections.push({bar:bars.length+1,label});mark={label};change(params)}
 function change(params){Object.assign(current,params);if(params.dyn)mark.dyn=params.dyn;if(params.text)mark.text=params.text}
 function bar(h,r,pattern,mod={}){
   const c={...current,...mod},l=bass(h,pattern);
   const hands=[cells(r),cells(l)];
   for(const hand of hands){
      const total=hand.reduce((s,x)=>s+x.d,0);
      assert(total===units,opts.title+' m.'+(bars.length+1)+' '+total+'/'+units+' '+r+' | '+l);
      for(const {p} of hand)if(p.length)assert(Math.max(...p.map(x=>x.n))-Math.min(...p.map(x=>x.n))<=13,'span m.'+(bars.length+1)+' '+r+' | '+l);
   }
   bars.push({hands,c,mark:{...mark,...(mod.dyn?{dyn:mod.dyn}:{}),...(mod.text?{text:mod.text}:{})}});
   mark={};
 }
 function group(pat,lines,opts={}){
  const rows=lines.trim().split(/\s*;\s*/).filter(Boolean);
  rows.forEach((row,i)=>{
    const [h,r,p]=row.split('|').map(x=>x.trim());
    bar(h,r,p||pat,typeof opts==='function'?opts(i,rows.length):opts);
  });
 }
 function finish(){
  const notes=[],pedals=[],out=[],start=.16;
  let t=start,seed=76501;
  function jitter(){seed=seed*16807%2147483647;return seed/2147483647-.5}
  for(const [i,b] of bars.entries()){
    const {hands,c,mark}=b;
    const map=[t];
    for(let k=0;k<units;k++){
       const phrase=(i+(k+.5)/units)%4/4;
       const flow=1+.017*Math.sin(phrase*2*Math.PI)+.006*Math.sin((k+.5)*Math.PI*2/units);
       const bpm=(c.bpm+(c.to===undefined?0:(c.to-c.bpm)*(k+.5)/units))*flow;
       t+=60/bpm/beat;map.push(t);
    }
    const entry={start:ms(map[0]),end:ms(t),key:c.key,...mark};
    if(process.env.PIANO_CHECK){
      let rows=hands.map(hand=>hand.flatMap(c=>Array(c.d).fill(c.p.map(p=>p.n))));
      const gap=Math.min(...rows[0].map((v,k)=>Math.min(...v)-Math.max(...rows[1][k])));
      if(gap<=0)console.warn('Cross',i+1,gap,spell(hands[0],c.key,4),' / ',spell(hands[1],c.key,4));
    }
    for(let side=0;side<=1;side++){
       const list=hands[side],a=side?'l':'r',times=entry[a+'t']=[];
       entry[a]=spell(list,c.key,beat===6?6:4);
       let k=0;
       for(const {d,p,style} of list){
         const delay=(side?-.003:.004)+jitter()*.008;
         const attack=map[k]+delay;
         times.push(ms(attack));
         p.forEach(({n},j)=>{
           const accent=style==='>'?.094:style==='.'?.017:0;
           const topline=!side&&j===p.length-1;
           const weight=side?(c.solo?.017:k===0?-.089:-.146):topline?0:-.094;
           const intensity=val[c.dyn]+c.shade+weight+accent+(k===0?.027:k%beat===0?.012:0)+
             .016*Math.sin(2*Math.PI*(i+k/units)/4)+.019*Math.sin(Math.PI*k/units)+.028*jitter()+(c.cresc||0)*k/units;
           const gate=style==='.'?.46:style==='~'?1.025:style==='>'?.88:side?(c.solo?.986:.86):d<=1?.888:.981;
           const s=attack+j*(p.length>=3?.006:.004),length=(map[k+d]-map[k])*gate;
           notes.push([ms(s),n,ms(length),ms(clamp(intensity,.22,.914)),i,side]);
         });
         k+=d;
       }
    }
    const chunks=c.ped;
    if(chunks){
       for(let j=0;j<chunks;j++){
         const s=map[Math.round(units*j/chunks)]+.025;
         const e=map[Math.round(units*(j+1)/chunks)]-(c.dry?.141:.037);
         if(e>s)pedals.push([ms(s),ms(e)]);
       }
    }
    out.push(entry);
  }
  notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const last=new Map(),clean=[];
  for(const note of notes){
     const [s,n,d,v,i,hand]=note,prev=last.get(n);
     assert(Number.isFinite(s)&&n>=21&&n<=108);
     if(prev&&s-prev[0]<.025){console.warn('unison',opts.title,i+1,n);prev[2]=Math.max(prev[2],d);prev[3]=Math.max(prev[3],v);continue}
     if(prev)prev[2]=ms(Math.min(prev[2],s-prev[0]-.021));
     const copy=note.slice(0,4);clean.push(copy);last.set(n,copy);
  }
  assert(clean.every(n=>n[2]>.025&&n[3]>0));
  const duration=ms(t+2.44);
  console.log(opts.title,out.length,'bars',clean.length,'attacks',duration,'seconds',sections.map(s=>s.bar+':'+s.label).join(' '));
  return {title:opts.title,composer:'Cadenza',cycle:'潮汐之间',work:opts.tempo,notes:clean,pedals,duration,score:{...opts,bars:out,sections}};
 }
 return {section,change,bar,group,finish,bars};
}
module.exports={movement,shift,bass,parsePitch};
if(require.main===module){
 const pieces=['first','second','finale'].map(id=>require('./'+id+'.cjs'));
 fs.writeFileSync(path.resolve(__dirname,'../../src/sonata.js'),'// Cadenza • Between Tides | original piano sonata in D minor\nwindow.PIANO_SONATA = '+JSON.stringify(pieces)+';\n');
 console.log('Total',pieces.reduce((v,p)=>v+p.duration,0));
}
