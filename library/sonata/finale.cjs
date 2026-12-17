'use strict';
const {movement,shift}=require('./write.cjs');
const {section,change,bar,group,finish}=movement({title:'III. 破晓',tempo:'Vivace, con brio',key:'Dm',meter:'2/4',bpm:132,beat:4,units:8});
const refrain=[
 ['d','>D A:1 Bb:1 F E'],['d','.D .A, D:1 E:1 F:1 G:1'],['al','A:3 G:1 E C#'],['d','D:4 - A,'],
 ['bd','D:1 F:1 A:1 Bb:1 d:2 .A'],['g','G:1 Bb:1 d:1 e:1 f:2 .d'],['al','e:1 d:1 c#:1 Bb:1 A G'],['d','F:2 E:2 .D -'],
 ['d','>D+d A:1 Bb:1 F E'],['df','D:1 E:1 F:1 G:1 A d'],['g','Bb:1 A:1 G:1 F:1 E F'],['al','>G+A:2 .E .C# .E'],
 ['bb','F+Bb:3 c:1 d f'],['g','d:1 e:1 f:1 g:1 f d'],['al','A:1 Bb:1 A:1 G:1 E C#'],['d','~D+F+A:4 .D -']
];
function head(id) {
 const major=id===3;
 const pat=['fast','off','step','fast','ring','fast','off','sing','fast','step','ring','off','fast','ring','step','sing'];
 for(let i=0;i<16;i++){
   let [h,r]=refrain[i],p=pat[i];
   if(id===1&&i<8){
      p=['step','fly','step','step','fly','fast','step','sing'][i];
      if(i!==3)r=shift(r,12,'Dm');
   }
   if(id===2&&i<8){
      if(i===0)r='D+F A:1 Bb:1 D+F E';
      if(i===2)r='>A:2 .G .E .C#';
      if(i===4)r='D+F:2 .A .Bb .d';
      if(i===7)r='F+d:4 ~D:4';
      p=['race','fast','race','off','race','step','off','sing'][i];
   }
   if(major){
      h=({d:'dM',bd:'dM',df:'dF',g:'G',bb:'G'})[h]||h;
      r=r.replace(/Bb/g,'B').replace(/F/g,'F#').replace(/f/g,'f#');
      if(i===12)r='G+B:3 c#:1 d g';
      if(i===15)r='>D+F#+A+d:4 .D+d -';
   }
   bar(h,r,p,{bpm:131+id*1.5+Math.sin(i*.79)*3,shade:.035*Math.sin(i*.4)+i*.003,...(i===15?{to:122}:{})});
 }
}
section('回旋主题',{dyn:'mf',ped:0,text:'leggiero'});head(0);
section('第一插部 · 风帆',{dyn:'mp',ped:1,bpm:129,text:'cantabile'});
const boat=[
 ['f','A:4 c:3 d:1'],['ce','e:2 c G E'],['d','F:3 A:1 d:4'],['fa','c:6 A'],
 ['bb','d:3 e:1 f d'],['g','Bb:3 A:1 G Bb'],['c7','G+c:4 E+Bb:4'],['f','F+A:6 -'],
 ['d','A:4 d:3 e:1'],['am','c:2 A E A'],['bb','D:3 F:1 Bb:4'],['fa','A:4 c:4'],
 ['g','Bb:1 c:1 d:1 e:1 f d'],['fa','c:1 d:1 c:1 Bb:1 A F'],['c7','G:3 F:1 E C'],['f','~C+F+A:6 -']
];
function second(major){
 const keys=['dM','ac','b','dF','G','em','al','dM','b','fs','G','dF','em','dF','al','dM'];
 const pats=['fly','step','fly','step','fly','fly','sing','step','fly','fast','fly','step','fast','off','step','sing'];
 boat.forEach(([h,r],i)=>{
   if(major){
     r=shift(r,-3);
     if(i===9)r='A:2 F# C# F#';
     if(i===14)r='E:3 D:1 C# A,';
     if(i===15)r='~D+F#+A:6 -';
   }
   bar(major?keys[i]:h,r,pats[i],{bpm:127+2*Math.sin(i*1.7),shade:i*.008,...(i===15?{to:111}:{})});
 });
}
second(false);
change({dyn:'mf',ped:0,bpm:132,text:'stringendo'});
group('fast',`
  eb|G:1 Bb:1 eb:1 f:1 g:2 .eb;
  gb|d:1 c:1 Bb:1 A:1 G:2 .D;
  ed|G:1 Bb:1 d:1 e:1 f:2 .d;
  al|c#:1 Bb:1 A:1 G:1 E:2 .C#;
  bd|>D+F:2 .A .Bb .A|race;
  ed|>E+G:2 .Bb .d .Bb|step;
  al|C#:1 E:1 G:1 A:1 c#:1 e:1 g:1 e:1|sing;
  =A,,+A,:4 -:4|A+c#+e+a:4 - A,`,i=>({bpm:130+i,shade:i*.013}));
section('回旋主题 · 高音变奏',{dyn:'p',ped:0,text:'leggierissimo'});head(1);
section('第二插部 · 深流',{key:'Gm',dyn:'mp',ped:1,bpm:117,text:'meno mosso'});
group('step',`
  =G,, D,:1 Eb,:1 Bb,, A,,|D+G+Bb:4 -:4;
  =G,, D, G,:4|D:1 G:1 A:1 Bb:1 d:4;
  =F#,, D,:1 Eb,:1 A,, G,,|D+F#+A:4 -:4;
  =F#,, D, A, D,|D:1 F#:1 G:1 A:1 c:4;
  =F,, C,:1 D,:1 Bb,, A,,|D+F+Bb:4 - F;
  =Eb,, Bb,, Eb,:4|G:2 Bb eb d;
  =D,, A,, D, C,|A:3 G:1 F# A;
  =G,, D, G,:4|~G+Bb:6 -;
  eb|G:4 Bb eb;
  bb|f:3 d:1 Bb F;
  cm|G:4 c eb;
  g|d:3 Bb:1 G D;
  eb|G:1 A:1 Bb:1 c:1 d eb;
  cm|g:3 f:1 eb c;
  dg|A:3 Bb:1 c A;
  g|D+G+Bb:6 -`,i=>({solo:i<8,shade:.034*Math.sin(i*.83),bpm:116+2*Math.sin(i*1.43)}));
change({dyn:'mf',bpm:124,ped:1,text:'agitato'});
group('fast',`
 cm|c:1 d:1 eb:1 d:1 c G;
 f7|A:1 Bb:1 c:1 Bb:1 A F;
 bb|d:1 eb:1 f:1 eb:1 d Bb;
 eb|G:1 A:1 Bb:1 c:1 d eb;
 ed|G:1 A:1 Bb:1 A:1 G E;
 al|C#:1 D:1 E:1 G:1 A Bb;
 da|d:1 e:1 f:1 e:1 d A;
 d7|F#:1 G:1 A:1 c:1 d f#`,i=>({bpm:123+i,shade:.015*i}));
change({key:'Dm',dyn:'f',ped:1});
group('race',`
  g|>G+d:4 .d .d;
  df|>F+d:4 .d .d;
  ed|>E+Bb:4 .Bb .Bb;
  al|>C#+A:4 .A .A;
  da|F:1 A:1 d:1 e:1 f:1 e:1 d:1 A:1|fast;
  al|E:1 G:1 c#:1 d:1 e:1 d:1 c#:1 A:1|fast;
  =A,, E, G, A,|>C#+E+A:2 .C#+E+A .C#+E+A .C#+E+A;
  =A,,+A,:2 -:6|>A+c#+e:2 -:2 -:4`,i=>({bpm:132+i,shade:i*.008,...(i===7?{to:82}:{})}));
section('回旋主题 · 追逐',{dyn:'mf',ped:0,text:'Tempo I'});head(2);
section('第一插部再现',{key:'D',dyn:'mp',ped:1,text:'luminoso'});second(true);
change({bpm:119,dyn:'p',text:'come un ricordo'});
group('step',`
  G|B:3 c#:1 d B;
  dF|A:4 F# E;
  em|G:3 A:1 B G;
  al|E:6 -;
  dM|D:4 A:3 B:1;
  dF|F#:4 E D;
  al|E:3 F#:1 G A;
  =A,,+E,:4 -:4|C#+E:4 -:4`,i=>({bpm:116-i*.94,...(i===7?{to:67,text:'rit.'}:{})}));
section('回旋主题 · 破晓',{dyn:'f',ped:0,text:'brillante'});head(3);
section('尾声 · 晨钟',{dyn:'mf',bpm:138,ped:1,text:'più vivo'});
group('race',`
  dM|D+A:2 .d .f# .d;
  G|G+B:2 .d .g .d;
  b|F#+B:2 .d .f# .d;
  fs|F#+A:2 .c# .f# .c#;
  G|G:1 B:1 d:1 e:1 g:2 .d|fast;
  dF|F#:1 A:1 d:1 e:1 f#:2 .d|fast;
  em|E:1 G:1 B:1 c#:1 e:2 .B|fast;
  =A,, E, A,, E,|A:1 G:1 E:1 C#:1 A,:2 .C#`,i=>({bpm:138+i,shade:i*.013}));
change({dyn:'ff',ped:1,bpm:140,text:'largamente'});
group('fly',`
 dM|>D+d:4 >A+a:3 B+b:1;
 dF|F#+f#:4 E+e D+d;
 G|G+B+d:2 d:1 e:1 g:2 d;
 al|c#:1 d:1 e:1 f#:1 e c#;
 dM|D:1 F#:1 A:1 d:1 f#:1 a:1 d':1 a:1|sing;
 al|g:1 e:1 c#:1 A:1 G:1 E:1 C#:1 A,:1|ring;
 =D,,+D,:2 - A,,+A, -|>D+F#+A:2 - >F#+A+d:2 -;
 =D,,+A,,+D,:8|>D+F#+A+d:8`,i=>({bpm:[131,126,132,135,141,137,121,82][i],...(i===6?{to:80,ped:2}:{})}));
module.exports=finish();
