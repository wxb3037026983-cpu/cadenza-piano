'use strict';
function engrave(chapters) {
 const names={Dm:'D 小调',D:'D 大调',Bb:'降 B 大调',Gm:'G 小调',A:'A 大调',F:'F 大调'};
 const num=['一','二','三'];
 const commentary=[
   'D、A、降 B、F、E、D 先向上跃进，再逐渐回落。第 41 小节由左手接过这句旋律，右手在空出的拍子里作答。副部再现时，调性转为 D 大调。',
   '开头的四个音舒展成一首六八拍的夜歌。中段听左手怎样应答，右手的长音落下后留一点静默。主题再现时，让和声轻轻包住旋律。',
   '短促的跳音与连贯的旋律交替出现。每一次叠部归来，都要让听者认出最初的节奏。到最后才放开音量，让低音托起和弦。'
 ];
 const qs=(el,selector)=>el.querySelector(selector);
 const qsa=(el,selector)=>Array.from(el.querySelectorAll(selector));
 const make=(tag,cls,parent,html='')=>{
   const el=document.createElement(tag);el.className=cls;el.innerHTML=html;parent.appendChild(el);return el;
 };
 function page(type='',caption=''){
   const sheet=make('section','sheet '+type,document.body);
   const number=document.querySelectorAll('.sheet').length;
   if(type!=='cover'){
      make('header','',sheet,'<span>潮汐之间</span><i>'+caption+'</i>');
      make('footer','',sheet,'<span>CADENZA</span><span>'+number+'</span>');
   }
   return [sheet,number];
 }
 function graphic(){
   const lines=[];
   for(let j=0;j<24;j++){
      const f=j/23,pts=[];
      for(let k=0;k<=680;k++){
         const x=k/680,v=x*1.7*Math.PI;
         const a=48*Math.sin(6*x+3*f)*Math.sin(v*f+1.65);
         const b=32*Math.sin(13*x+2.12*f+1)*Math.cos(2*x-f);
         const c=17*Math.sin(17*x-1.9*f+2)*Math.sin(v+2.3*f);
         const y=104+f*102+a+b+c;
         pts.push((!k?'M':'L')+(x*840).toFixed(1)+' '+y.toFixed(1));
      }
      lines.push('<path d="'+pts.join(' ')+'" stroke="'+(j===0||j===8||j===18?'#8e6135':'#305562')+'" stroke-width="'+(j%8===0?1.4:.72)+'"/>');
   }
   return '<svg viewBox="0 0 840 305" fill="none" xmlns="http://www.w3.org/2000/svg">'+lines.join('')+'</svg>';
 }
 const [cover]=page('cover');
 make('div','cover-kicker',cover,'PIANO SONATA IN D MINOR');
 make('div','cover-main',cover,'<h1>潮汐之间</h1><h2>Between Tides</h2>');
 make('div','cover-sub',cover,'D 小调钢琴奏鸣曲');
 make('div','cover-graphic',cover,graphic());
 make('div','cover-foot',cover,'CADENZA<span>MMXXVI</span>');
 const [overview]=page('contents','Between Tides');
 const toc=make('div','toc',overview);
 make('h2','',toc,'乐章<i>Movements</i>');
 const diag={pages:[],bars:0,systems:0,dynamics:0,problems:[]};
 function check(ok,msg){if(!ok)diag.problems.push(msg)}
 function mark(beat){
   return '<svg viewBox="0 0 20 20" fill="#151515"><ellipse cx="6" cy="15" rx="5.2" ry="3.45" transform="rotate(-22 6 15)"/><rect x="9.85" y="0.7" width="1.08" height="14.2"/>'+(beat===6?'<circle cx="15.5" cy="14.7" r="1.6"/>':'')+'</svg>';
 }
 function system(music,score,start,count,target){
   const bars=score.bars.slice(start,start+count);
   const first=bars[0],terminal=score.bars.length===start+count;
   const where='m.'+(start+1)+' '+score.title;
   const next=score.bars[start+count];
   const rule=terminal?' |]':next?.key!==first.key?' ||':' |';
   check(bars.length===count&&bars.every(b=>b.key===first.key),where+' key / length');
   const abc=['X:1','%%stretchlast 1','M:'+(start?'none':score.meter),'L:1/16','%%score {1 | 2}','V:1 clef=treble','V:2 clef=bass','K:'+first.key,
      '[V:1] '+bars.map(b=>(b.dyn?'!'+b.dyn+'!':'')+b.r).join(' | ')+rule,
      '[V:2] '+bars.map(b=>b.l).join(' | ')+rule].join('\n');
   const block=make('figure','system',music);
   const meta=bars.some(b=>b.label||b.text)?make('div','direction',block):null;
   const mount=make('div','engraving',block);
   const tune=ABCJS.renderAbc(mount,abc,{add_classes:true,staffwidth:target,paddingleft:14,paddingright:12,paddingtop:0,paddingbottom:0,stretchlast:true})[0];
   check(!tune.warnings?.length,where+' warnings '+(tune.warnings||[]).join('; '));
   const svg=qs(mount,'svg');
   const initial=svg.getBBox();
   const box={x:initial.x-1,y:initial.y-1,w:initial.width+2,h:initial.height+2};
   check(initial.width<=target+5,where+' compressed '+initial.width);
   svg.setAttribute('viewBox',[box.x,box.y,box.w,box.h].join(' '));svg.removeAttribute('width');svg.removeAttribute('height');
   svg.style.width='100%';svg.style.height='auto';svg.style.overflow='visible';
   const px=x=>100*(x-box.x)/box.w+'%';
   const staff=qs(svg,'.abcjs-staff.abcjs-v0').getBBox();
   const number=make('span','num',mount,String(start+1));
   const bottom=qsa(svg,'g.abcjs-bar.abcjs-v1').map(el=>el.getBBox().x);
   const top=qsa(svg,'g.abcjs-bar.abcjs-v0').map(el=>el.getBBox().x);
   check(top.length===count && bottom.length===count && top.every((x,i)=>Math.abs(bottom[i]-x)<.5),where+' bars '+JSON.stringify([top,bottom]));
   for(const dyn of qsa(svg,'.abcjs-dynamics')){
      const d=dyn.getBBox(); let high=staff.y+staff.height,low=qs(svg,'.abcjs-staff.abcjs-v1').getBBox().y;
      for(const node of qsa(svg,'g.abcjs-note, g.abcjs-rest')){
         const n=node.getBBox();
         if(n.x>d.x+d.width+3||n.x+n.width<d.x-3)continue;
         if(node.classList.contains('abcjs-v0'))high=Math.max(high,n.y+n.height);
         else low=Math.min(low,n.y);
      }
      const gap=low-high-d.height;
      if(gap>2)dyn.setAttribute('transform','translate(0 '+(high+gap/2-d.y)+')');
      else check(false,where+' dynamics '+gap);
      diag.dynamics++;
   }
   const labels=[];
   for(const [i,bar] of bars.entries()){
     const onset=qs(svg,'g.abcjs-note.abcjs-v0.abcjs-m'+i+',g.abcjs-rest.abcjs-v0.abcjs-m'+i);
     const x0=i?top[i-1]+10:box.x+11;
     if(bar.label){
       const cue=make('span','cue',meta,bar.label);
       cue.style.left=px(x0);
       labels.push(cue);
     }
     if(bar.text){
       const text=make('i','',meta,bar.text);
       text.style.left=px(bar.label?x0+12+labels.at(-1).offsetWidth*box.w/mount.clientWidth:Math.min(onset.getBBox().x,box.x+box.w-8));
       if(text.offsetLeft+text.offsetWidth>meta.offsetWidth)text.style.left=(meta.offsetWidth-text.offsetWidth)+'px';
       labels.push(text);
     }
     for(const [j,part] of ['rt','lt'].entries()){
       const n=qsa(svg,'g.abcjs-note.abcjs-v'+j+'.abcjs-m'+i+',g.abcjs-rest.abcjs-v'+j+'.abcjs-m'+i).length;
       check(n===bar[part].length,where+' bar '+i+' '+part+' events '+n+' expected '+bar[part].length);
     }
   }
   const right=mount.getBoundingClientRect().right;
   for(let i=0;i<labels.length;i++){
     const r=labels[i].getBoundingClientRect();
     check(r.right<=right+2,where+' text overflow');
     if(i)check(r.left>=labels[i-1].getBoundingClientRect().right+2,where+' directions touch');
   }
   number.style.top=(mount.offsetTop+(staff.y-box.y)/box.w*mount.clientWidth)+'px';
   diag.bars+=count;diag.systems++;
 }
 chapters.forEach(({score,layout,staffWidth},j)=>{
   const [roman,name]=score.title.split('. ');
   let start=0;
   for(let p=0;p<layout.length;p++){
     const [sheet,numPage]=page('interior',roman+'. &nbsp;'+score.tempo);
     if(!p){
        sheet.id='chapter-'+j;
        const entry=make('a','',toc,'<h3><em>'+roman+'</em>'+name+'<i>'+score.tempo+'</i><span class="leader"></span><strong>'+numPage+'</strong></h3><p>'+commentary[j]+'</p>');
        entry.href='#'+sheet.id;
        make('div','open',sheet,'<h2><span>'+roman+'.</span>'+name+'</h2><div class="tempo"><strong>'+score.tempo+'<i>'+mark(score.beat)+' = '+score.bpm+'</i></strong><small>'+names[score.key]+'</small></div>');
     }
     const music=make('div','music',sheet);
     for(const count of layout[p]){
        system(music,score,start,count,staffWidth);
        start+=count;
     }
     const rows=qsa(music,'.system');
     const rects=rows.map(el=>el.getBoundingClientRect());
     const clearance=rects.slice(1).map((r,i)=>r.top-rects[i].bottom);
     check(rects.at(-1).bottom<music.getBoundingClientRect().bottom+1,'p.'+numPage+' overflow');
     check(Math.min(...clearance)>11,'p.'+numPage+' margins');
     diag.pages.push({page:numPage,first:start-layout[p].reduce((s,e)=>s+e,0)+1,last:start,systems:rows.length,gap:Math.round(Math.min(...clearance))});
   }
   check(start===score.bars.length,'missing bars '+score.title);
 });
 const example=make('section','motif',toc);
 make('h3','',example,'同一句旋律的三种节奏');
 const strips=make('div','strips',example);
 for(const [j,{score:s}] of chapters.entries()){
    const top=make('div','voice',strips);
    make('div','',top,s.title);
    const mini=make('div','',top);
    const content=['X:1','%%stretchlast 1','M:'+s.meter,'L:1/16','K:'+s.key,s.bars.slice(0,[1,2,2][j]).map(b=>b.r).join(' | ')+' |'].join('\n');
    const preview=ABCJS.renderAbc(mini,content,{staffwidth:251,paddingleft:6,paddingright:6,paddingtop:2,paddingbottom:2,add_classes:true})[0];
    check(!preview.warnings,'motif '+j);
    const staff=qs(mini,'svg'),box=staff.getBBox(),clef=qs(mini,'.abcjs-staff').getBBox();
    staff.removeAttribute('width');staff.removeAttribute('height');
    staff.setAttribute('viewBox',[box.x-2,clef.y-29,box.width+4,92].join(' '));
    staff.style.display='block';staff.style.width='100%';staff.style.overflow='visible';
 }
 make('div','note',toc,'<b>演奏提示</b><p>谱行左侧的数字为各乐章的小节号。速度标记给出乐句的基本脉搏，第二乐章以附点四分音符为一拍。延音踏板随和声更换，快速音型宜浅，长音留出自然的余响。</p>');
 check(toc.querySelector('.note').getBoundingClientRect().bottom<toc.getBoundingClientRect().bottom+2,'contents overflow');
 diag.n=document.querySelectorAll('.sheet').length;
 return diag;
}


