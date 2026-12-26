/* Local score import. Every time is a quarter-note position until performance(). */
(()=>{'use strict';
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
function requireOK(test,message='乐谱数据不完整，请换一份可打开的文件。'){if(!test)throw Error(message)}
const finite=(v,def=0)=>Number.isFinite(+v)?+v:def;
const bytesText=bytes=>{
 let encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
 if(encoding==='utf-8')encoding=new TextDecoder().decode(bytes.slice(0,150)).match(/<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i)?.[1]||encoding;
 try{return new TextDecoder(encoding).decode(bytes)}catch{return new TextDecoder().decode(bytes)}
};
const parseXML=bytes=>{
 const txt=bytesText(bytes);
 requireOK(txt.length<32000000 && !/<!ENTITY/i.test(txt),'XML 文件过大或包含不支持的实体。');
 const doc=new DOMParser().parseFromString(txt,'application/xml');
 requireOK(!doc.getElementsByTagName('parsererror').length,'无法打开乐谱。请确认文件是 MusicXML 格式。');
 return doc.documentElement;
};
async function unzip(bytes){
 // Read only the declared root document. Nothing from the archive is written to disk.
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
 const short=i=>view.getUint16(i,true),long=i=>view.getUint32(i,true);
 let p=bytes.length-22;const low=Math.max(0,p-65535);
 while(p>=low&&long(p)!==0x06054b50)p--;
 requireOK(p>=low,'压缩乐谱已损坏。');
 const count=short(p+10),map=new Map();
 requireOK(count>0&&count<=4096);p=long(p+16);
 for(let index=0;index<count;index++){
    requireOK(long(p)===0x02014b50);
    const name=new TextDecoder().decode(bytes.slice(p+46,p+46+short(p+28)));
    map.set(name,{method:short(p+10),size:long(p+20),raw:long(p+24),offset:long(p+42)});
    p+=46+short(p+28)+short(p+30)+short(p+32);
 }
 async function read(name){
    const {method,size,raw,offset}=map.get(name);
    const max=32*1024*1024;
    requireOK(raw<=max&&long(offset)===0x04034b50,'解压后的乐谱过大或格式异常，请拆成较短的乐段。');
    const a=offset+30+short(offset+26)+short(offset+28);
    requireOK(a+size<=bytes.length);
    const data=bytes.subarray(a,a+size);
    if(method===0){requireOK(data.length===raw);return data}
    requireOK(method===8,'不支持这种压缩格式，请导出为未压缩的 MusicXML 文件。');
    const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const result=new Uint8Array(raw);let pos=0;
    while(true){
       const {value,done}=await reader.read();if(done)break;
       if(pos+value.length>raw){await reader.cancel();throw Error('压缩乐谱长度不一致。')}
       result.set(value,pos);pos+=value.length;
    }
    requireOK(pos===raw);return result;
 }
 const index='META-INF/container.xml';
 let root;
 if(map.has(index))root=parseXML(await read(index)).getElementsByTagNameNS('*','rootfile')[0]?.getAttribute('full-path');
 if(!map.has(root))root=[...map.keys()].find(s=>!s.startsWith('META-INF/')&&/\.(musicxml|xml)$/i.test(s));
 requireOK(root,'没有在 MXL 中找到乐谱。');
 return read(root);
}
const keys=['Cb','Gb','Db','Ab','Eb','Bb','F','C','G','D','A','E','B','F#','C#'];
const minors=['Abm','Ebm','Bbm','Fm','Cm','Gm','Dm','Am','Em','Bm','F#m','C#m','G#m','D#m','A#m'];
const keyName=(n,minor)=>(minor?minors:keys)[clamp(Math.round(n||0)+7,0,14)];
const all=(el,name)=>el?[...el.children].filter(n=>n.localName===name):[];
const first=(el,name)=>{if(el)for(const child of el.children)if(child.localName===name)return child};
const value=(el,name,def='')=>first(el,name)?.textContent?.trim()||def;
const num=(el,name,def=0)=>finite(value(el,name,def),def);
const lenFor=m=>{const [n,d]=m.split('/');return +n*4/d};
const sortQ=(a,b)=>a.q-b.q;
const newPiece=()=>({notes:[],tempos:[],pedal:[],bars:[],marks:[]});
const MAX_NOTES=120000,MAX_BARS=10000;
// Expressive words are preserved separately from the numerical performance map.
// Speeds for verbal indications are audition defaults, never claimed as printed metronome marks.
const italy={larghissimo:36,grave:44,largo:52,lento:56,larghetto:62,adagio:68,adagietto:74,andante:80,andantino:88,moderato:104,allegretto:116,allegro:136,vivace:156,vivacissimo:172,presto:184,prestissimo:208};
const verbalTempi={
 'very slowly':52,'very slow':52,'not too fast':94,'moderately fast':116,'moderately slow':76,'very fast':164,
 'slowly':66,'slow':66,'moderately':100,'briskly':124,'brightly':120,'lively':128,'quickly':138,'fast':140,
 'très lent':52,'tres lent':52,'pas trop vite':94,'pas vite':80,'assez vite':126,'très vite':164,
 'lentement':62,'modéré':100,'modérément':100,'gaiement':120,'vivement':140,'vite':138,
 'sehr langsam':52,'nicht zu schnell':100,'sehr schnell':164,'langsam':66,'mäßig':96,'mässig':96,
 'ruhig':76,'munter':116,'lebhaft':128,'schnell':138,'rasch':138
};
function readWords(line,credit=false){
 const text=line?.trim().replace(/\s+/g,' ').slice(0,80)||'';
 if(!text)return null;
 const route=/^d\.\s*c\./i.test(text)?'dc':/^fine\b/i.test(text)?'fine':null;
 const term=text.match(/^(?:tempo\s+(?:di\s+)?|molto\s+)?([a-z]+)\b/i)?.[1]?.toLowerCase();
 const phrase=text.toLowerCase().replace(/[.,;:!]+$/,'').trim();
 const lead=text.match(/^\s*([a-zÀ-ÿ]+)/i)?.[1]?.toLowerCase();
 const speed=Object.hasOwn(italy,term)?italy[term]:Object.hasOwn(verbalTempi,phrase)?verbalTempi[phrase]:Object.hasOwn(verbalTempi,lead)?verbalTempi[lead]:0;
 const number=text.match(/([♩♪𝅘𝅥𝅗𝅥𝅘𝅥𝅮]|\b[qh]|\bM\.?\s*M\.?|\bBPM)\s*([.·]?)\s*[=:]?\s*(\d{2,3})\b/iu);
 const named=text.match(/\b(\d{2,3})\s*bpm\b/i)||speed&&text.match(/(?:=|≈)\s*(\d{2,3})\b/);
 const bpm=number?+number[3]*(/[♪𝅘𝅥𝅮]/u.test(number[1]) ? .5:/[hH𝅗𝅥]/u.test(number[1])?2:1)*(number[2]?1.5:1):named?+named[1]:0;
 if(credit&&!speed&&!bpm&&!route)return null;
 if(!speed&&!bpm&&!route&&!/^(?:(?:poco|molto|più|sempre|meno)\s+)*(?:leggiere|leggiero|leggierissimo|legato|marcato|staccato|dolce|cantabile|espressivo|rit(?:ardando|enuto)?|rall(?:entando)?|accelerando|accel|dim(?:inuendo)?|decresc(?:endo)?|cresc(?:endo)?|perdendo|morendo|smorzando|allargando|a tempo|tempo (?:i|primo)|rubato|stringendo|agitato|sostenuto|pesante|con brio)\b/i.test(text))return null;
 return {text,rate:bpm||speed,guessed:!bpm&&!!speed,...route?{route}:{}};
}
function expression(music,root){
 const firstPage=all(root,'credit').filter(el=>Number(el.getAttribute('page')||1)===1);
 const credits=firstPage.flatMap(c=>all(c,'credit-words').map(x=>readWords(x.textContent,true))).filter(Boolean);
 const main=credits.find(x=>!x.guessed)||credits[0];
 const marks=music.marks;
 if(main&&music.bars.length&&!marks.some(x=>x.q<.001&&x.rate))marks.unshift({...main,q:0,bar:music.bars[0]});
 const precise=new Map(music.tempos),map=new Map(precise),seen=new Set(),swells=[];
 let prior=96,reference=96;
 const titles=new Map(),directions=[],dynamics=[],activeWedges=new Map();
 marks.sort(sortQ);
 for(const mark of marks){
   const {bar,q,text,rate}=mark;
   if(!bar)continue;
   const id=q+'-'+(text||mark.wedge||mark.dynamic)+'-'+(mark.staff||0);
   if(seen.has(id))continue;seen.add(id);
   if(mark.dynamic){if(!mark.staff||!bar.dyn)bar.dyn=mark.dynamic;dynamics.push(mark);continue}
   if(mark.wedge){
     const key=mark.staff||0;
     if(!activeWedges.has(key))activeWedges.set(key,[]);
     const stack=activeWedges.get(key);
     if(mark.wedge==='stop'){
       const opened=stack.pop();
       if(opened&&q>opened.q+.00001)swells.push([opened.q,q,opened.wedge==='crescendo'?1.24:.73,opened.staff||0]);
     }else stack.push(mark);
     continue;
   }
   if(!text)continue;
   directions.push(mark);
   if(!bar.text?.includes(text))bar.text=(bar.text?bar.text+' · ':'')+text;
   if(rate){
     if(!precise.has(q)&&(!map.has(q)||!mark.guessed))map.set(q,rate);
     if(!titles.has(q)||!mark.guessed)titles.set(q,mark);
   }
 }
 const initial=titles.get(0);
 if(initial){music.tempoName=initial.text;music.estimated=initial.guessed&&!precise.has(0)}
 for(const [q,m] of titles)m.bar.tempoName=m.text;
 const restore=/\b(a tempo|tempo (?:i|primo))\b/i;
 let nextRestore=Infinity;
 for(let j=directions.length-1;j>=0;j--){
    const m=directions[j];m.limit=nextRestore;
    if(restore.test(m.text))nextRestore=m.q;
 }
 const entries=[...map].sort((a,b)=>a[0]-b[0]);
 let ix=0;
 for(const {q,text,bar,limit} of directions){
   while(ix<entries.length&&entries[ix][0]<=q+.00001){const [at,b]=entries[ix++];prior=b;if(!at||titles.has(at))reference=b}
   if(restore.test(text)&&!precise.has(q)){map.set(q,reference);prior=reference}
   const fade=/perdendo|morendo|smorzando/i.test(text);
   const delta=/accel|stringendo/i.test(text)?1.12:/\brit|rall|allargando/i.test(text) ? .84 :fade ? .94 :0;
   const length=bar.len*2;
   if(delta&&!precise.has(q)){
     const stop=Math.min(limit,entries[ix]?.[0]??Infinity);
     let last=prior;
     for(let j=1;j<=8;j++){
       const at=q+j*length/8;
       if(at>=stop||map.has(at))break;
       last=prior*(1+(delta-1)*j/8);map.set(at,last);
     }
     prior=last;
   }
   if(fade||/\bcresc|\bdim|\bdecresc/i.test(text))swells.push([q,q+length,fade ? .72 :/\bcresc/i.test(text)?1.22:.76]);
 }
  music.tempos=[...map].sort((a,b)=>a[0]-b[0]);
  // Explicit MusicXML note dynamics and sound tempo directives take priority over heuristics.
  const ordered=music.notes.slice().sort(sortQ);let j=0,active=[];
  swells.sort((a,b)=>a[0]-b[0]);
  for(const n of ordered){
   while(j<swells.length&&swells[j][0]<=n.q)active.push(swells[j++]);
   active=active.filter(s=>s[1]>n.q);
   const usable=active.filter(s=>!s[3]||s[3]===n.staff);
   if(n.exact||!usable.length)continue;
   const [a,z,f]=usable[usable.length-1];
   // A printed dynamic overrides an earlier hairpin for its own staff.
   if(dynamics.some(d=>d.q>a+.00001&&d.q<=n.q&&(!d.staff||d.staff===n.staff)))continue;
   n.v=clamp(n.v*(1+(f-1)*Math.min(1,(n.q-a)/(z-a))),.08,1);
  }
}
function instructions(child,cursor,div,events){
  const q=Math.max(0,cursor+num(child,'offset')/div);
  const staff=child.localName==='direction'?Math.max(0,Math.round(num(child,'staff',0))):0;
  const where=staff?{staff}:{};
  const sound=child.localName==='sound'?child:first(child,'sound');
  const attr=key=>sound?.getAttribute(key);
  let bpm=Number(attr('tempo')),v=Number(attr('dynamics'))*.0078;
  const levels={pppp:.20,ppp:.26,pp:.34,p:.42,mp:.5,mf:.62,f:.73,ff:.84,fff:.95,ffff:1,sfz:.88,sf:.84,sffz:.94,rfz:.86,fp:.8,sfp:.83};
  function dynamic(sym){
    if(!Object.hasOwn(levels,sym))return;
    const hit=['sfz','sf','sffz','rfz','fp','sfp'].includes(sym);
    if(hit){events.push({q,dynamic:sym,hit:v||levels[sym],v:/p$/.test(sym)?levels.p:0,...where});v=0}
    else{if(!v)v=levels[sym];events.push({q,dynamic:sym,...where})}
  }
  for(const dt of all(child,'direction-type')){
    for(const word of all(dt,'words')){
       const raw=word.textContent.trim(),mark=readWords(raw);
       if(mark)events.push({...mark,q,...where});else dynamic(raw);
    }
    for(const w of all(dt,'wedge')){const wedge=w.getAttribute('type');if(['crescendo','diminuendo','stop'].includes(wedge))events.push({q,wedge,...where})}
    const sym=first(dt,'dynamics')?.firstElementChild?.localName;
    dynamic(sym);
    const met=first(dt,'metronome');
    if(!bpm&&met){
       const beat=({whole:4,half:2,quarter:1,eighth:.5,'16th':.25})[value(met,'beat-unit')]||1;
       bpm=Number.parseFloat(value(met,'per-minute'))*beat*(first(met,'beat-unit-dot')?1.5:1);
    }
    const pd=first(dt,'pedal')?.getAttribute('type');
    if(pd==='change'||pd==='stop'||pd==='discontinue')events.push({q,pedal:false});
    if(['change','start','continue','resume'].includes(pd))events.push({q,pedal:true});
  }
  if(bpm>0&&Number.isFinite(bpm))events.push({q,bpm});
  if(v>0)events.push({q,v:clamp(v,.12,1),...where});
  if(attr('damper-pedal'))events.push({q,pedal:attr('damper-pedal')==='yes'||+attr('damper-pedal')>=50});
}
const durations={breve:8,whole:4,half:2,quarter:1,eighth:.5,'16th':.25,'32nd':.125,'64th':.0625};
function scorePart(measures,part,info){
 let div=1,meter='4/4',key='C',transpose=0,staves=1,clef='',ending=null,nextStart=false;
 const rows=[];
 for(const [index,el] of measures.entries()){
    const row={events:[],notes:[],forward:nextStart,repeat:0,implicit:el.getAttribute('implicit')==='yes'||el.getAttribute('number')==='0',
      newSystem:all(el,'print').some(p=>p.getAttribute('new-system')==='yes'||p.getAttribute('new-page')==='yes')};
   nextStart=false;
   let q=0,top=0,last=0,grace=[];
   for(const c of el.children){
     const type=c.localName;
     if(type==='attributes'){
       div=clamp(num(c,'divisions',div),.001,1e8);
       staves=num(c,'staves',staves);
       if(first(c,'clef'))clef=value(first(c,'clef'),'sign');
       const trans=first(c,'transpose');
       if(trans)transpose=num(trans,'chromatic')+12*num(trans,'octave-change');
       const t=first(c,'time'),k=first(c,'key');
       if(t){
         const beats=value(t,'beats').split('+').reduce((s,w)=>s+Number(w),0),den=num(t,'beat-type');
         if(Number.isInteger(beats)&&beats>=1&&beats<=64&&[1,2,4,8,16,32,64].includes(den))meter=beats+'/'+den;
       }
       if(k)key=keyName(num(k,'fifths'),value(k,'mode')==='minor');
     }else if(type==='direction'||type==='sound'){
       instructions(c,q,div,row.events);
     }else if(type==='barline'){
       const repeat=first(c,'repeat'),end=first(c,'ending');
       const side=c.getAttribute('location');
       if(['light-heavy','light-light','heavy-heavy'].includes(value(c,'bar-style'))){
         const boundary=side==='left'?rows.at(-1):row;
         if(boundary)boundary.boundary=true;
       }
       if(repeat?.getAttribute('direction')==='forward'){
         if(side==='right')nextStart=true;else row.forward=true;
       }
       if(repeat?.getAttribute('direction')==='backward'){
         const target=side==='left'?rows.at(-1):row;
         if(target)target.repeat=clamp(parseInt(repeat.getAttribute('times'))||2,1,12);
       }
       if(end){
         const nums=(end.getAttribute('number')||'').match(/\d+/g)?.map(Number);
         if(end.getAttribute('type')==='start')ending=nums;
         else {row.ending=ending||nums;ending=null}
       }
     }else if(type==='backup'||type==='forward'){
       q=Math.max(0,q+(type==='backup'?-1:1)*num(c,'duration')/div);top=Math.max(top,q);
     }else if(type==='note'){
       const pitch=first(c,'pitch'),isGrace=!!first(c,'grace'),chord=!!first(c,'chord');
       let d=num(c,'duration')/div;
       if(!d)d=(durations[value(c,'type')]||1)*(first(c,'dot')?1.5:1);
       if(first(c,'rest')?.getAttribute('measure')==='yes'&&!first(c,'duration'))d=lenFor(meter);
       const at=chord?last:q;
       if(!chord&&!isGrace){last=q;q+=d}
       if(!isGrace)top=Math.max(top,q,at+d);
       if(!pitch||first(c,'cue')||c.getAttribute('play')==='no')continue;
       const n=Math.round(12*(num(pitch,'octave')+1)+'C D EF G A B'.indexOf(value(pitch,'step'))+num(pitch,'alter')+transpose);
       const staff=staves>1?num(c,'staff',1):info.parts>1?(part===0?1:2):clef==='F'?2:clef==='G'?1:n<60?2:1;
       const marks=first(c,'notations'),art=first(marks,'articulations');
       const ties=all(c,'tie').concat(all(marks,'tied')).map(n=>n.getAttribute('type'));
       const note={q:at,n,d,staff,tag:[part,num(c,'voice',1),n].join(':'),tieIn:ties.includes('stop')||ties.includes('continue'),tieOut:ties.includes('start')||ties.includes('continue'),
         gate:first(art,'staccatissimo') ? .28 : first(art,'staccato') ? .48 : first(art,'tenuto') ? 1 : .925,
         accent:first(art,'accent')||first(art,'strong-accent')?1.14:1,v:+c.getAttribute('dynamics')*.0078};
       if(isGrace){grace.push(note);continue}
       if(grace.length&&!chord){
          const lead=Math.min(.32,d*.33,grace.length*.105),unit=lead/grace.length;
          for(const [j,g] of grace.entries())row.notes.push({...g,q:at+j*unit,d:unit,gate:.78,accent:.8});
          note.q+=lead;note.d-=lead;grace=[];
       }
       row.notes.push(note);
     }
   }
    for(const e of row.events){if(e.route==='dc')row.dc=true;else if(e.route==='fine')row.fine=true}
    requireOK(top<2048,'这份谱的小节时值异常，请先检查源文件。');
   row.ending=row.ending||ending;row.key=key;row.meter=meter;row.length=top;
   if(row.repeat||row.boundary)ending=null;
   row.events.sort(sortQ);row.notes.sort(sortQ);rows.push(row);
 }
 return rows;
}

// Resolve barline pairs in printed order. A jump can only return to its own
// precomputed start, even if OMR lost a repeat sign earlier in the book.
function playbackOrder(parts,count){
 const marks=Array.from({length:count},(_,i)=>{
   const items=parts.map(p=>p[i]).filter(Boolean);
   return {forward:items.some(x=>x.forward),times:Math.max(...items.map(x=>x.repeat)),
     boundary:items.some(x=>x.boundary),ending:items.find(x=>x.ending)?.ending,
     dc:items.some(x=>x.dc),fine:items.some(x=>x.fine),
     size:items.reduce((n,x)=>n+x.notes.length,0)};
 });
 const starts=[],loops=[],messages=[];
 let implicit=0,inferred=0,orphan=0;
 for(let i=0;i<count;i++){
   const m=marks[i];
   if(m.forward)starts.push(i);
   if(m.times){
      const explicit=starts.length>0;
      const start=explicit?starts.pop():implicit;
      if(!explicit&&start>0)inferred++;
      const loop={start,end:i,times:m.times,pass:1};
      loops.push(loop);m.loop=loop;
      // Attach only contiguous volta brackets at the end of this repeat.
      // A stray bracket in a scan must never silence the remaining pages.
      for(let j=i;j>=start&&marks[j].ending&&!marks[j].owner;j--)marks[j].owner=loop;
      implicit=i+1;
      for(let j=i+1;j<count&&marks[j].ending&&!marks[j].ending.includes(1)&&!marks[j].forward;j++){
        marks[j].post=loop;implicit=j+1;
      }
   }else if(m.boundary)implicit=i+1;
 }
 if(inferred)messages.push(inferred+' 处反复缺起点，已从上一段结束后重弹。');
 if(starts.length)messages.push(starts.length+' 处起始反复没有对应终点，按原顺序继续。');
 for(const m of marks)if(m.ending&&!m.owner&&!m.post)orphan++;
 if(orphan)messages.push('有结尾标记未能配对，相关小节按原顺序保留。');
 const order=[],visits=new Uint8Array(count);
 let size=0;
 for(let i=0;i<count;){
    const m=marks[i],pass=m.owner?.pass??m.post?.times;
    if(pass===undefined||m.ending.includes(pass)){
       order.push(i);size+=m.size;
    }
    // Keep valid scans playable even when corrupt nested repeats multiply.
    if(++visits[i]>24||order.length>MAX_BARS||size>MAX_NOTES){
       return {order:marks.map((m,j)=>j),report:'反复展开超过安全范围，已按印刷顺序演奏全谱，每小节一次。'};
    }
    if(m.loop){
       if(m.loop.pass<m.loop.times){m.loop.pass++;i=m.loop.start;continue}
       m.loop.pass=1; // A legitimate outer repeat can start this passage anew.
    }
    i++;
 }
  const dcAt=marks.findIndex(m=>m.dc),fineAt=marks.findIndex(m=>m.fine);
  let returned=false;
  if(dcAt>=0&&fineAt>=0){
    if(order.includes(dcAt)){
      for(let j=0;j<=fineAt;j++){
        order.push(j);size+=marks[j].size;visits[j]++;
        if(visits[j]>24||order.length>MAX_BARS||size>MAX_NOTES)
          return {order:marks.map((m,j)=>j),report:'D.C. 返始展开超过安全范围，已按印刷顺序演奏全谱，每小节一次。'};
      }
      returned=true;
      messages.push('按 D.C. 返始，演至第 '+(fineAt+1)+' 小节 Fine 停止；返始段不再反复。');
    }else messages.push('D.C. 不在实际演奏路线中，未回跳。');
  }else if(dcAt>=0&&fineAt<0)messages.push('发现 D.C. 返始但没有可配对的 Fine，未回跳，按印刷顺序演奏。');
  const description=returned?'原谱 '+count+' 小节，反复与 D.C. 至 Fine 后共 '+order.length+' 小节。':loops.length?'原谱 '+count+' 小节，按 '+loops.length+' 处反复展开后 '+order.length+' 小节。':'';
  return {order,report:description+messages.join('')};
}

function musicXML(root){
 const music=newPiece();
 requireOK(['score-partwise','score-timewise'].includes(root.localName),'请导入 MusicXML 文件，普通 XML 文档无法演奏。');
 let groups=all(root,'part').map(p=>all(p,'measure'));
 if(root.localName==='score-timewise'){
   const parts=new Map();
   for(const measure of all(root,'measure'))for(const p of all(measure,'part')){
     const id=p.getAttribute('id');if(!parts.has(id))parts.set(id,[]);
     parts.get(id).push(p);
   }
   groups=[...parts.values()];
 }
 requireOK(groups.length&&groups.length<=96&&groups.every(m=>m.length<=MAX_BARS),'没有可读声部，或乐谱过长。请尝试按乐章分开导入。');
 const parts=groups.map((g,i)=>scorePart(g,i,{parts:groups.length}));
 const count=Math.max(...parts.map(p=>p.length));
 const ties=new Map(),vols=parts.map(()=>.58),staffVols=parts.map(()=>({})),volEpoch=parts.map(()=>0);
 // A phrase ending plus a new pickup around a double bar can form one
 // metrical unit. Padding both to full bars inserts an audible pause.
 for(let i=1;i+1<count;i++){
    const pairs=parts.map(p=>[p[i],p[i+1]]);
     if(pairs.some(([a])=>a?.boundary||a?.repeat)&&pairs.every(([a,b])=>a&&b&&!b.newSystem&&a.meter===b.meter&&
        a.length>0&&b.length>0&&Math.abs(a.length+b.length-lenFor(a.meter))<1e-6)){
       for(const [a,b] of pairs)a.implicit=b.implicit=true;
       i++;
    }
 }
 const {order,report}=playbackOrder(parts,count);
 music.repeatReport=report;
 let q=0,last=-1;
 for(const i of order){
    if(i<=last)ties.clear();
    last=i;
    const items=parts.map(p=>p[i]),bar=items.find(Boolean);
    const nominal=lenFor(bar.meter),used=Math.max(...items.map(b=>b?.length||0));
    const len=used>0&&(i===0||bar.implicit||i===count-1||used>nominal+.001)?used:nominal;
    requireOK(len>=.001&&len<2048);
    music.bars.push({q,len,meter:bar.meter,key:bar.key});
    items.forEach((b,j)=>{
      if(!b)return;
      let e=0,hit=0,hitAt=-1,hitMap={};
      function advance(until){
        while(e<b.events.length&&b.events[e].q<=until+.00001){
          const evt=b.events[e++];
          if(evt.v){
            if(evt.staff)staffVols[j][evt.staff]={v:evt.v,epoch:volEpoch[j]};
            else{vols[j]=evt.v;volEpoch[j]++;staffVols[j]={}}
          }
          if(evt.hit){
            if(evt.staff)hitMap[evt.staff]={v:evt.hit,at:until};
            else{hit=evt.hit;hitAt=until}
          }
          if(evt.text||evt.wedge||evt.dynamic)music.marks.push({...evt,q:q+evt.q,bar:music.bars.at(-1)});
          if(evt.bpm)music.tempos.push([q+evt.q,evt.bpm]);
          if(evt.pedal!==undefined)music.pedal.push([q+evt.q,evt.pedal]);
        }
      }
      for(const note of b.notes){
        advance(note.q);
        const when=q+note.q,open=ties.get(note.tag);
        let x;
        if(note.tieIn&&open&&Math.abs(open.q+open.d-when)<.02){
           x=open;x.d+=note.d;x.gate=1;
        }else{
           const sv=staffVols[j][note.staff],sh=hitMap[note.staff];
           const hitV=sh&&sh.at===note.q?sh.v:(note.q===hitAt?hit:0);
           const base=note.v||hitV||(sv&&sv.epoch===volEpoch[j]?sv.v:vols[j]);
           x={q:when,d:note.d,n:note.n,staff:note.staff,gate:note.gate,exact:!!note.v,v:clamp(base*note.accent,.08,1)};
           music.notes.push(x);requireOK(music.notes.length<=MAX_NOTES,'音符过多，请拆成几个乐段导入。');
        }
        if(note.tieOut)ties.set(note.tag,x);else ties.delete(note.tag);
      }
      advance(Infinity);
    });
    q+=len;
 }
 expression(music,root);
 return music;
}
function midi(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
 const text=at=>String.fromCharCode(...bytes.slice(at,at+4));
 const music=newPiece();
 const count=v.getUint16(10),ppq=v.getUint16(12),format=v.getUint16(8);
 requireOK(text(0)==='MThd'&&v.getUint32(4)>=6&&[0,1].includes(format)&&count>0&&count<=512&&ppq>0&&ppq<32768,'支持按拍计时的标准 MIDI 0 型和 1 型文件。');
 const meters=[[0,'4/4']],tonalities=[[0,'C']],tracks=new Map(),pedals=[];
 // Some performances supply explicit measure boundaries for pickups, split repeats
 // and unmetered cadenzas. Ignore an incomplete map and use the normal MIDI clock.
 const lines=[];let mapEnd=-1;
 let p=8+v.getUint32(4),max=0,ev=0;
 for(let track=0;track<count;track++){
   requireOK(text(p)==='MTrk','MIDI 音轨不完整。');
   const end=p+8+v.getUint32(p+4);p+=8;
   requireOK(end<=bytes.length);
   let tick=0,last=0;
   const held=new Map();
   function byte(){requireOK(p<end);return bytes[p++]}
   function vlq(){let total=0;for(let i=0;i<4;i++){let b=byte();total=total*128+(b&127);if(b<128)return total}throw Error('MIDI 事件长度错误。')}
   function off(id,when){
     const x=held.get(id);if(x){x.d=Math.max(.016,when-x.q);held.delete(id);max=Math.max(max,when)}
   }
   while(p<end){
     requireOK(++ev<1500000,'MIDI 事件过多。');
     tick+=vlq();const q=tick/ppq;let code=byte();
     if(code<128){p--;code=last}
     if(code===255){
       const type=byte(),length=vlq();requireOK(p+length<=end);
       if(type===81&&length===3){const us=(bytes[p]<<16)|(bytes[p+1]<<8)|bytes[p+2];if(us)music.tempos.push([q,6e7/us])}
       if(type===88&&length>=2&&bytes[p]&&bytes[p]<=64&&bytes[p+1]<=6)meters.push([q,bytes[p]+'/'+(2**bytes[p+1])]);
       if(type===89&&length>=2)tonalities.push([q,keyName(v.getInt8(p),bytes[p+1])]);
       if(track===0&&type===6&&length===13&&text(p)==='Cade'&&lines.length<=MAX_BARS){
          const flag=String.fromCharCode(...bytes.subarray(p,p+length));
          if(flag==='Cadenza/1/bar')lines.push(q);
          if(flag==='Cadenza/1/end')mapEnd=q;
       }
       p+=length;if(type===47){p=end;break}
     }else if(code===240||code===247){const length=vlq();p+=length;requireOK(p<=end)}
     else{
       requireOK(code>=128&&code<240);last=code;
       const mode=code>>4,ch=code&15,n=byte(),vel=(mode===12||mode===13)?0:byte();
       requireOK(n<128&&vel<128);
       if(ch===9)continue;
       const id=128*ch+n;
       if(mode===9&&vel){
         off(id,q);
         const x={q,n,d:.25,v:Math.max(.07,vel/127),track,gate:1};
         held.set(id,x);music.notes.push(x);
         requireOK(music.notes.length<=MAX_NOTES,'音符过多，请分段导入。');
         const stat=tracks.get(track)||[0,0];stat[0]+=n;stat[1]++;tracks.set(track,stat);
       }else if(mode===8||mode===9)off(id,q);
       else if(mode===11){
         if(n===64||n===121)pedals.push([q,ch,n===64&&vel>=64]);
         if(n===120||n===123)for(const k of held.keys())if(k>>7===ch)off(k,q);
       }
     }
   }
   for(const [id,x] of held)off(id,Math.max(x.q+.25,tick/ppq));
 }
 if(!music.tempos.length)music.tempos.push([0,120]);
 const active=new Set();
 for(const [q,ch,on] of pedals.sort((a,b)=>a[0]-b[0])){
    const down=active.size>0;if(on)active.add(ch);else active.delete(ch);
    if(down!==!!active.size)music.pedal.push([q,!down]);
 }
 const sorted=[...tracks].sort((a,b)=>a[1][0]/a[1][1]-b[1][0]/b[1][1]);
 for(const n of music.notes)n.staff=sorted.length===2?(n.track===sorted[0][0]?2:1):n.n<60?2:1;
 meters.sort((a,b)=>a[0]-b[0]);tonalities.sort((a,b)=>a[0]-b[0]);
 const mapped=lines.length>0&&lines.length<=MAX_BARS&&lines[0]===0&&mapEnd>=max-.000001&&mapEnd<=max+64&&
   lines.every((q,i)=>{const span=(lines[i+1]??mapEnd)-q;return span>=.0625&&span<=32});
 for(let q=0,m=0,k=0;q<max-.000001;){
   requireOK(music.bars.length<MAX_BARS,'乐谱过长，请分段导入。');
   while(meters[m+1]?.[0]<=q+.000001)m++;
   while(tonalities[k+1]?.[0]<=q+.000001)k++;
   const meter=meters[m][1],len=mapped?(lines[music.bars.length+1]??mapEnd)-q:
     Math.min(lenFor(meter),(meters[m+1]?.[0]??Infinity)-q);
   music.bars.push({q,len,meter,key:tonalities[k][1]});q+=len;
 }
 return music;
}

function timeMap(changes){
 const points=[];let prev=0,time=.26,bpm=96;
 for(const [at,rate] of [[0,96],...changes.sort((a,b)=>a[0]-b[0])]){
   if(at<0||!Number.isFinite(rate)||rate<=0)continue;
   time+=(at-prev)*60/bpm;prev=at;bpm=clamp(rate,10,500);
   points.push({at,bpm,time});
 }
 return q=>{
   let i=0,j=points.length;
   while(j-i>1){let k=(i+j)>>1;if(points[k].at>q)j=k;else i=k}
   const p=points[i];return p.time+(q-p.at)*60/p.bpm;
 };
}
function performance(raw,title,format){
 const {notes:attacks,bars:measures,tempos}=raw;
 requireOK(measures.length&&attacks.length,'没有可演奏的音符。请确认谱面清晰、有完整的五线谱和音符。');
 const clock=timeMap(tempos),notes=[],pedals=[],last=new Map();
 let i=0,end=0,missed=0;
 for(const b of measures){b.rows=[[],[]];b.start=clock(b.q);b.end=clock(b.q+b.len)}
 for(const x of attacks.sort(sortQ)){
    if(!Number.isInteger(x.n)||x.n<21||x.n>108||!(x.d>0)){missed++;continue}
    const start=clock(x.q),length=Math.max(.016,(clock(x.q+x.d)-start)*x.gate);
    const prev=last.get(x.n);
    if(prev){
       const gap=start-prev[0];
       if(gap<.005){prev[2]=Math.max(prev[2],length);prev[3]=Math.max(prev[3],x.v);end=Math.max(end,start+length);continue}
       prev[2]=Math.min(prev[2],gap*.97);
    }
    const note=[start,x.n,length,x.v];last.set(x.n,note);notes.push(note);
    end=Math.max(end,start+length);
    while(i<measures.length-1&&measures[i+1].q<=x.q+.000001)i++;
    const b=measures[i],row=b.rows[x.staff===2?1:0];
    const pos=clamp((x.q-b.q)/b.len,0,.9999);
    const duration=Math.min(1-pos,x.d/b.len);
    const g=row.at(-1);
    if(g&&start-g[3]<.023&&!g[2].includes(x.n)){
      g[2].push(x.n);g[1]=Math.max(g[1],duration);
    }else row.push([pos,duration,[x.n],start]);
 }
 requireOK(notes.length&&end<12*3600,'没有在 88 键范围内找到可播放的乐段，或时长超出范围。');
 let down=null;
 for(const [q,on] of raw.pedal.sort((a,b)=>a[0]-b[0])){
   const at=clock(q);
   if(on&&down===null)down=at;
   if(!on&&down!==null){if(at>down)pedals.push([down,at]);down=null}
 }
 if(down!==null&&end>down)pedals.push([down,end+.15]);
 while(measures.length>1&&!measures.at(-1).rows.some(s=>s.length))measures.pop();
 let compact=false,tempoName;
 const bars=measures.map(b=>{
   const {start,end,meter,key,rows}=b;
   // The engraved view groups arpeggiated attacks, while playback uses the exact source clock.
   const width=clamp(Math.round(b.len*16),1,192),group=meter.endsWith('/8')?24:16;
   const render=source=>{
     if(source.length>width||source.some(x=>x[2].length>9)){
       compact=true;
       const groups=new Map();
       for(const ev of source){
          const p=Math.floor(ev[0]*width);if(!groups.has(p))groups.set(p,[p/width,ev[1],[],ev[3]]);
          const a=groups.get(p);a[2]=[...new Set(a[2].concat(ev[2]))].sort((a,b)=>a-b).slice(-9);
       }
       source=[...groups.values()];
     }
     return window.Notate(source,start,end,width,group,key);
   };
   const r=render(rows[0]),l=render(rows[1]);
   if(b.tempoName!==undefined)tempoName=b.tempoName;
   return {start,end,key,meter,tempoName,text:b.text,dyn:b.dyn,r:r.line,l:l.line,rt:r.times,lt:l.times};
 });
 const bpm=Math.round(tempos.find(([at])=>at===0)?.[1]||96);
 return {title,format,composer:'我的乐谱',work:format,notes,pedals,score:{key:bars[0].key,meter:bars[0].meter,bars,bpm},duration:end+1.15,
     bpm,repeatReport:raw.repeatReport||'',tempoName:raw.tempoName,estimated:raw.estimated,tempoTrack:tempos.map(([q,rate])=>[clock(q),rate]),singleStaff:new Set(attacks.map(n=>n.staff)).size===1,defaultTempo:!tempos.some(([q])=>q===0),missed,compact};
}
function combine(raw,part){
 if(part.repeatReport)raw.repeatReport=(raw.repeatReport||'')+part.repeatReport;
 const start=raw.bars.length?raw.bars.at(-1).q+raw.bars.at(-1).len:0;
 if(!start){raw.tempoName=part.tempoName;raw.estimated=part.estimated}
 if(start&&part.bars.length&&!part.bars[0].tempoName)part.bars[0].tempoName='';
 if(start&&!part.tempos.some(([at])=>!at))raw.tempos.push([start,96]);
 if(start)raw.pedal.push([start,false]);
 for(const what of ['bars','notes'])for(const x of part[what])raw[what].push({...x,q:x.q+start});
 for(const what of ['tempos','pedal'])for(const [at,x] of part[what])raw[what].push([at+start,x]);
 requireOK(raw.notes.length<=MAX_NOTES&&raw.bars.length<=MAX_BARS,'乐谱太长，请按页码分段导入。');
}
// Each movement has its own time origin, bar map, tempos and damper events.
// Use its standalone performance unchanged, including the natural release tail.
// Concatenating raw beats instead would pad pickups and truncate final chords.
async function series(buffers,title){
 const movements=[],notes=[],bars=[],pedals=[],tempoTrack=[];
 let duration=0,missed=0,compact=false,first;
 for(const buf of buffers){
   const part=await window.CadenzaFiles.parse([buf],title,'MIDI');
   first??=part;
   requireOK(notes.length+part.notes.length<=MAX_NOTES&&bars.length+part.score.bars.length<=MAX_BARS&&
      duration+part.duration<12*3600,'全曲太长，请按乐章分别演奏。');
   movements.push({start:duration,bar:bars.length,bpm:part.bpm});
   const at=t=>duration+t;
   for(const [start,n,d,v] of part.notes)notes.push([at(start),n,d,v]);
   for(const [start,end] of part.pedals)pedals.push([at(start),at(end)]);
   tempoTrack.push([duration,part.bpm]);
   for(const [start,bpm] of part.tempoTrack)tempoTrack.push([at(start),bpm]);
   for(const b of part.score.bars)bars.push({...b,start:at(b.start),end:at(b.end),rt:b.rt.map(at),lt:b.lt.map(at)});
   duration+=part.duration;missed+=part.missed;compact||=part.compact;
 }
 return {...first,score:{...first.score,bars},duration,movements,notes,pedals,tempoTrack,missed,compact};
}
window.CadenzaFiles={
 async parse(buffers,title,format){
   if(format==='MIDI'&&buffers.length>1)return series(buffers,title);
   const raw=newPiece();
   for(const buf of buffers){
     const bytes=new Uint8Array(buf);
     requireOK(bytes.length>=14,'这个文件没有有效的乐谱数据。');
     if(format==='MIDI')combine(raw,midi(bytes));
     else combine(raw,musicXML(parseXML(bytes[0]===80&&bytes[1]===75?await unzip(bytes):bytes)));
   }
   return performance(raw,title,format);
 }
};
})();
