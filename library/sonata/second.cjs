'use strict';
const {movement}=require('./write.cjs');
const {section,change,bar,group,finish}=movement({title:'II. 灯影',tempo:'Andante cantabile',key:'Bb',meter:'6/8',bpm:47,beat:6,units:12});
const breathe=(i,n)=>({ped:1,bpm:46+2.8*Math.sin(i*1.2),shade:.025*Math.sin(.81*i),...(i===n-1?{to:36}:{})});
section('夜歌',{dyn:'p',ped:1,text:'dolce, una corda'});
// The opening fifth is now inverted into a cradle between the two compound beats.
group('rock6',`
 bb|D:4 A Bb:4 F;
 bf|E:3 F:1 E D:6;
 eb|G:4 Bb eb:4 d;
 f7|c:3 Bb:1 A F:4 -|hymn6;
 g|D:4 A Bb:3 c:1 d;
 d|A:3 G:1 F E:4 F;
 eb|G+Bb:4 A G:3 F:1 Eb;
 f7|A:6 ~F:4 -|long6`,breathe);
change({dyn:'mp',bpm:48});
group('swell6',`
 bb|Bb+d:4 f g:4 d;
 fa|c:3 d:1 c A:6;
 g|Bb+d:3 e:1 f d:4 Bb;
 d|A:4 F E:3 F:1 A|rock6;
 eb|G+Bb:4 d c:3 Bb:1 G;
 bd|F+A:3 Bb:1 c d:4 F;
 =C, G, Bb, F,, C, A,|D+G:4 Bb A:3 G:1 F;
 =Bb,, F, D, Bb,,:6|D+F:6 Bb,+D:4 -`,breathe);
section('水下的钟声',{key:'Gm',dyn:'pp',bpm:50,ped:2,text:'poco più mosso'});
// A low-register answer. The upper voice leaves space after each long tone.
group('rock6',`
 =G,, D, G, Bb,:4 A,|G+d:6 -:4 D;
 =F#,, D, A, C:4 A,|F#+d:6 -:4 D;
 =F,, D, G, Bb,:4 G,|F+d:4 A G:4 F;
 =E,, C, G, Bb,:4 G,|E+c:6 -:4 E;
 eb|G:3 A:1 Bb eb:3 d:1 c;
 g|d:3 c:1 Bb A:4 G;
 dg|C+A:2 D+Bb:2 Eb+c:2 D+d:4 c;
 g|D+G+Bb:6 -:4 D|hymn6`,i=>({solo:i<4,bpm:48+i*.55,shade:i*.029}));
change({dyn:'mf',bpm:53,text:'espressivo'});
group('swell6',`
 cm|G:4 c eb:3 f:1 g;
 bb7|f:2 d:2 Bb:2 Ab:2 Bb:2 d:2;
 eb|G+eb:3 f:1 g bb:4 g;
 ab|c+f:2 eb:2 c:2 Ab:4 eb;
 cm|G+c:2 eb:1 f:1 g:2 c+eb:4 d;
 g|Bb+d:3 c:1 Bb F+A:4 G|rock6;
 =C, G, Bb, F,, C, Eb,|G:3 A:1 Bb c:3 Bb:1 A;
 =F,, C, A, C,:4 -|F:6 -:4 F`,i=>({bpm:[52,54,55,54,53,51,46,41][i],shade:[0,.028,.093,.038,-.034,-.061,-.12,-.162][i],...(i===7?{to:29,text:'rit.'}:{})}));
section('夜歌再现',{key:'Bb',dyn:'p',bpm:46,ped:1,text:'Tempo I, con pedale'});
group('rock6',`
 bb|D:4 A F+Bb:4 F;
 bf|E:3 F:1 E Bb,+D:6;
 eb|G:4 Bb G+eb:4 d;
 f7|A+c:3 Bb:1 A F:4 -|hymn6;
 g|D:4 A G+Bb:3 c:1 d;
 d|A:3 G:1 F C+E:4 F;
 =Eb,, Bb,, Eb, F,, C, A,|G+Bb:4 A G:3 F:1 A;
 =Bb,, F, D, Bb,,:6|F+Bb+d:6 D+F+Bb:4 -`,breathe);
section('余光',{dyn:'pp',bpm:43,text:'semplice'});
group('hymn6',`
 eb|G:4 Bb eb:4 d;
 bd|F:4 A d:4 c;
 cm|Eb:4 G c:3 Bb:1 G;
 =F,, C, A, F,:4 -|A:3 G:1 F C:4 -;
 bb|D:4 A Bb:4 F|rock6;
 =F,, C, F, A,:4 F,|E:4 F E:4 -;
 =Bb,, F, D A, F, D,|D:4 F Bb:4 d;
 =Bb,,+F,+Bb,:12|~F+Bb+d:12`,i=>({bpm:[44,46,43,40,42,39,37,32][i],...(i===5?{text:'perdendosi'}:{}),shade:-.01*i}));
module.exports=finish();
