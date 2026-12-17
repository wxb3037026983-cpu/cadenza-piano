'use strict';
const {movement,shift,bass}=require('./write.cjs');
const {section,change,bar,group,finish}=movement({title:'I. 暗涌',tempo:'Allegro inquieto',key:'Dm',meter:'4/4',bpm:108,beat:4,units:16});
const wave='>D:4 A:3 Bb:1 F:4 E D';
const tide=(i,n)=>({shade:.024*Math.sin(i*1.49)-.017,bpm:108+2*Math.sin(i*1.6),...(i===n-1?{to:96}:{})});
section('呈示部 · 主部',{dyn:'mf',ped:2,text:'sotto voce'});
bar('=D,,+D,:4 -:4 A,, D, F, A,',wave);
group('sea',`
  dim|E:3 F:1 G A C#:4 A,:4|oar;
  d|D:4 A:3 Bb:1 d:4 c# d;
  g/al|Bb:3 A:1 G F E:4 -:2 A,|step/step;
  bd|D:4 A:3 Bb:1 F:3 G:1 A Bb;
  =G,, D, G, D, G,, D, G, Bb,|G:3 F:1 E D Bb,:4 D G|sea;
  da/a7|A:2 d:2 >e:2 f:2 e:3 d:1 c# B|fly/fly;
  d|~D+d:8 -:4 A, C#|pulse`,tide);
change({dyn:'f',text:'risoluto'});
group('arc',`
  d|>D+d:4 A:3 Bb:1 D+F:4 E D;
  dim|>C#+c#:4 G:3 A:1 C#+E:4 D C#;
  f|>C+c:4 F:3 A:1 c:2 A:2 f:4;
  g|d:3 c:1 Bb A G:3 F:1 E D;
  ed|G:1 F:1 E:1 D:1 E:1 G:1 Bb:1 d:1 e:4 D+Bb:4|pulse;
  da|F:1 E:1 D:1 C#:1 D:1 F:1 A:1 d:1 f:4 F+d:4|pulse;
  ed/a7|G+e:4 F+d:4 E+c#:3 d:1 c# A|fly/fly;
  d|F+d:8 ~D+F+A:4 -:4|oar`,(i)=>({bpm:109+i*.86,...(i===7?{to:93}:{})}));
section('连接部',{dyn:'mp',bpm:112,ped:2,text:'poco a poco cresc.'});
group('step/fly',`
  df/g|D:1 E:1 F:1 G:1 A:3 Bb:1 G:4 F E;
  gb/c7|E:1 F:1 G:1 A:1 Bb:3 c:1 A:4 G F;
  fa/bb|F:1 G:1 A:1 Bb:1 c:3 d:1 Bb:4 A G;
  g/c7|G:1 A:1 Bb:1 c:1 d:3 e:1 c:4 Bb A;
  d/g7|f:2 e:1 d:1 A:2 F:2 G:2 B:2 d:2 f:2;
  cg/c7|e:2 d:1 c:1 G:2 E:2 F:2 G:2 A:2 Bb:2;
  fc/c7|A+c:2 G+Bb:2 F+A:2 E+G:2 C+E:2 E+G:2 G+Bb:2 Bb+e:2;
  c7|>G+c+e:4 -:4 -:4 G A|pulse`,(i)=>({shade:i*.026,bpm:112+i*.63,...(i===7?{to:80,dyn:'p',shade:0,ped:1}:{})}));
const song=[
 ['f','c:6 A F:4 A c'],['ce','d:3 c:1 Bb A G:6 E'],['d','F:3 A:1 d:4 c:4 A F'],
 ['g/c7','G:4 D F E:4 - G','step/fly'],
 ['fa','A+c:6 d c:4 A G'],['bb','F+Bb:4 d:3 c:1 Bb:4 A G'],
 ['g/c7','D+G:3 A:1 Bb d G+c:4 Bb G','step/fly'],['f','F+A:8 C+F:4 -:4','oar']
];
section('呈示部 · 副部',{bpm:99,dyn:'p',ped:1,text:'dolce, cantabile'});
song.forEach(([h,r,p],i)=>bar(h,r,p||'sea',{bpm:99+3*Math.sin(i/2),ped:h.includes('/')?2:1,shade:i*.009,...(i===7?{to:86}:{})}));
change({dyn:'mp',bpm:103,ped:2});
group('arc',`
  bb|d:6 Bb F:4 Bb d|oar;
  f|c:4 f:3 e:1 d:4 c A;
  g|Bb:1 c:1 d:1 e:1 f:3 d:1 Bb:4 G Bb;
  am/d7|c:4 A G F#:4 d c|step/fly;
  g|Bb:4 G:3 A:1 Bb:1 A:1 G:1 F:1 E D;
  cg/c7|G:3 F:1 E D C:1 D:1 E:1 F:1 G A|step/fly;
  fc/c7|F+c:4 E+Bb:4 C+G:3 A:1 G E|step/fly;
  f|>C+F+A:8 F+c:4 -:4|oar`,(i)=>({shade:.018*i,...(i===7?{to:76,ped:1}:{})}));
section('展开部 · 回声',{dyn:'p',bpm:105,ped:1,text:'quasi da lontano'});
// The left hand takes the theme, answered by a fragment displaced by one beat.
group('pulse',`
 =D,:4 A,:3 Bb,:1 F,:4 E, D,|-:4 F+A:4 - A c d;
 =C#,:4 G,:3 A,:1 E,:4 D, C#,|E+A:4 - G A:4 -:4;
 =C,:4 G,:3 Ab,:1 Eb,:4 D, C,|G:2 c:2 eb:4 - G Ab eb;
 =B,,:4 F,:3 G,:1 D,:4 C, B,,|D+G:4 - F G:4 -:4;
 cm|C:4 G:3 Ab:1 eb:4 d c|sea;
 ab|Eb:4 Bb:3 c:1 Ab:3 G:1 F Eb|arc;
 fm|C:4 F:3 G:1 Ab:2 c:2 f:2 eb:2|sea;
 g7|>B+d:6 c G:4 -:4|oar`,i=>({solo:i<4,shade:i*.026,bpm:104+i*.78}));
change({dyn:'mf',ped:2,text:'agitato'});
group('pulse',`
  cm|c:1 G:1 Eb:1 G:1 c:1 d:1 eb:1 f:1 g:4 f eb;
  bb7|d:1 Bb:1 F:1 Bb:1 d:1 eb:1 f:1 g:1 ab:4 g f;
  eb|g:1 f:1 eb:1 d:1 eb:1 Bb:1 G:1 Bb:1 eb:4 d c;
  f7|A:1 C:1 F:1 A:1 c:1 d:1 eb:1 f:1 g:4 f eb;
  bb|d:1 Bb:1 F:1 Bb:1 d:1 e:1 f:1 g:1 f:4 e d;
  e7|B:1 G#:1 E:1 G#:1 B:1 c:1 d:1 e:1 f:4 e d;
  am|c:4 .E+A .E+A B:4 .E+G# .E+G#;
  d7|A:3 B:1 c d F#+A+c:4 -:4`,i=>({bpm:112+i*.9,shade:i*.015}));
section('展开部 · 逆流',{dyn:'f',ped:2,bpm:116,text:'con forza'});
group('sea',`
 g|>d:4 G:3 F#:1 Bb:4 c d;
 df|>A:4 D:3 C#:1 F:4 G A;
 ed|>Bb:4 E:3 D:1 G:3 A:1 Bb d;
 a7|>c#:4 E:3 D:1 G:4 A Bb;
 d|A:4 d:3 e:1 f:1 e:1 d:1 c#:1 d A;
 bb|Bb:4 d:3 e:1 f:1 e:1 d:1 c:1 d Bb;
 g|d:4 g:3 a:1 bb:1 a:1 g:1 f:1 e d;
 a7|A+c#+e:4 >A:4 >G:4 >E:4|oar`,i=>({bpm:114+i,shade:i*.012}));
change({dyn:'pp',ped:2,bpm:104,text:'trattenuto'});
group('sea',`
  =A,, E, A, E, A,, E, A, E,|D:4 A:3 Bb:1 -:8;
  =A,, E, G, E, A,, E, G, E,|C#:4 G:3 A:1 -:8;
  =A,, F, A, F, A,, F, A, F,|D:4 F:3 G:1 Bb:4 A G;
  =A,, E, G, E, A,, E, G, E,|E:4 A:4 c#:4 e:4;
  da|F+d:3 e:1 d A F+d:3 e:1 d A|surge;
  al|G+c#:3 d:1 c# A E+c#:3 d:1 c# A|surge;
  al|>E+A+c#:4 >G+Bb+e:4 >A+c#+g:4 >Bb+e+a:4|arc;
  =A,,+A,:4 -:12|>A+c#+e+a:4 -:4 -:4 A, C#`,i=>({bpm:104+i*2,shade:Math.min(i*.05,.23),...(i===4?{dyn:'mp',shade:0}:{}),...(i===6?{dyn:'ff',shade:0}:{}),...(i===7?{dyn:'p',to:58,shade:0}:{})}));
section('再现部 · 潮返',{dyn:'f',ped:2,bpm:110,text:'Tempo I'});
group('arc',`
 d|>D+d:4 A:3 Bb:1 D+F:4 E D;
 dim|E:3 F:1 G A C#+E:4 A,:4;
 d|D+F:4 A:3 Bb:1 F+d:4 c# d;
 g/al|Bb:3 A:1 G F E:4 - A,|step/step;
 bd|D:4 A:3 Bb:1 F:3 G:1 A Bb;
 =G,, D, G, D, G,, D, G, Bb,|G:3 F:1 E D Bb,:4 D G;
 da/a7|A:2 d:2 >e:2 f:2 e:3 d:1 c# B|step/fly;
 d|F+A+d:8 -:4 A, C#|oar`,tide);
change({dyn:'mf',bpm:111});
group('step/fly',`
 df/g|D:1 E:1 F:1 G:1 A:3 Bb:1 G:4 F E;
 gb/c7|E:1 F:1 G:1 A:1 Bb:3 c:1 A:4 G F;
 fa/bb|F:1 G:1 A:1 Bb:1 c:3 d:1 Bb:4 A G;
 ed/a7|G:1 A:1 Bb:1 c#:1 d:3 e:1 c#:4 Bb A;
 dM/G|A:2 d:2 f#:2 e:2 d:3 B:1 A G;
 em/a7|B:2 G:2 E:2 D:2 C#:3 E:1 G B;
 dA/a7|F#+A:2 E+G:2 D+F#:2 C#+E:2 A,+C#:2 C#+E:2 E+G:2 G+c#:2;
 a7|>E+A+c#:4 -:4 -:4 E F#|pulse`,i=>({bpm:110+i,shade:i*.013,...(i===7?{dyn:'p',shade:0,to:80}:{})}));
section('再现部 · 副部',{dyn:'p',key:'D',bpm:99,ped:1,text:'dolce'});
const recap=['dM','al','b','em/a7','dF','G','em/a7','dM'];
song.forEach(([h,r,p],i)=>bar(recap[i],shift(r,-3,'D'),p||'sea',{bpm:99+3*Math.sin(i/2),ped:h.includes('/')?2:1,shade:i*.011,...(i===7?{to:88}:{})}));
change({dyn:'mp',ped:2,bpm:105});
group('arc',`
 G|B:6 G D:4 G B|oar;
 dF|A:4 d:3 c#:1 B:4 A F#;
 em|G:1 A:1 B:1 c#:1 d:3 B:1 G:4 E G;
 fs/b7|A:4 F# E D#:4 B A|step/fly;
 em|G:4 E:3 F#:1 G:1 F#:1 E:1 D:1 C# B,;
 al/al|E:3 D:1 C# B, A,:1 B,:1 C#:1 D:1 E F#|step/step;
 dA/al|D+A:4 C#+G:4 A,+E:3 F#:1 E C#|step/step;
 dM|>A,+D+F#:8 D+A:4 -:4|oar`,i=>({bpm:105-i*.8,shade:.015*i,...(i===7?{to:72}:{})}));
section('尾声',{dyn:'pp',key:'Dm',bpm:94,ped:1,text:'morendo'});
bar('d',wave,'hush');
group('sea',`
  dim|E:3 F:1 G A C#:4 A,:4;
  bd|D:4 A:3 Bb:1 F:3 G:1 A Bb;
  g|d:4 G:3 A:1 Bb:3 A:1 G F;
  ed/al|G+Bb:4 F+A:4 E+G:4 C#+E:4|step/step;
  da|D:4 A:3 Bb:1 F:4 E D|swell;
  al|~C#+E+A:8 -:4 A:4|hush;
  =D,,+A,,+D,:16|~D+F+A+d:16`,i=>({bpm:[95,101,106,103,92,83,66][i],shade:[.013,.068,.125,.198,.1,.055,.005][i],...(i===5?{to:53,text:'rit.'}:{})}));
module.exports=finish();
