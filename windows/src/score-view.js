// The music stand uses the same playback clock as the sampler. No fetch, fonts or server.
(() => {
'use strict';
const $=id=>document.getElementById(id);
const svgNode=(tag,props)=>{
 const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [key,val] of Object.entries(props))node.setAttribute(key,val);
 return node;
};
const findBefore=(items,test)=>{
 let left=0,right=items.length;
 while(left<right){
   const mid=(left+right)>>1;
   if(test(items[mid]))left=mid+1;
   else right=mid;
 }
 return Math.max(0,left-1);
};
window.createMusicDesk=function(collections,player){
 const requestIdleCallback=window.requestIdleCallback?.bind(window)||((fn)=>setTimeout(fn,110));
 const cancelIdleCallback=window.cancelIdleCallback?.bind(window)||clearTimeout;
 const tracks=[];
 let fallback=0;
 for(const group of ['sonata','classics','originals']){
   const opt=document.createElement('optgroup');
   opt.label={sonata:'潮汐之间 · 第二稿',classics:'钢琴名曲',originals:'原创小品'}[group];
   collections[group].forEach((piece,index)=>{
      const score=piece.score||window.PIANO_EDITIONS[fallback++];
      const label=piece.cycle?piece.cycle+'  ·  '+piece.title:piece.title;
      opt.appendChild(new Option(label,String(tracks.length)));
      tracks.push({id:tracks.length,score,label,group,index,piece});
   });
   $('piecePick').appendChild(opt);
 }
 const box=$('systems'),stand=$('stand');
 let cache=null,preparing=0;
 let track=tracks[0],pages=[],page=0,here=0,stamp=0,auto=true,displayed=[],highlight=[],parts=[];
 const visible=()=>!stand.hidden;
 function follow(enabled){
   auto=enabled;
   $('follow').setAttribute('aria-pressed',String(auto));
   $('follow').title=enabled?'暂时关闭自动跟谱':'回到当前演奏位置';
 }
 function where(t){
    return findBefore(track.score.bars,b=>Math.min(b.start,...b.rt,...b.lt)<=t+.021);
 }
 function location(){
   const count=track.score.bars.length;
   const part=parts[findBefore(parts,b=>b.bar<=here+1)];
   $('partName').textContent=part.label;
   $('part').value=part.bar-1;
   $('barNumber').textContent='第 '+(here+1)+' / '+count+' 小节';
   $('playScore').lastElementChild.textContent=here?'从此处播放':track.group==='sonata'&&track.index===0?'播放全曲':track.group==='sonata'?'从本章播放':'播放本曲';
 }
 function choose(item,at=0){
    track=item;stamp=at;here=where(at);follow(true);
    $('pieceHeading').textContent=track.label;
    $('piecePick').value=item.id;
    $('kind').textContent=item.piece.onlineId?item.piece.composer+' · MIDI 参考谱':item.piece.revised?'校订谱':item.piece.embedded?'PDF 内嵌谱':item.piece.format?'导入参考谱':item.piece.score?'原创双手谱':'演奏参考谱';
    $('tempo').textContent=(item.piece.format?item.piece.format+'  ·  '+item.score.bars.length+' 小节':item.piece.score?item.piece.work:item.piece.composer)+'  ·  '+item.score.meter;
    tempoDisplay(at);
    const count=item.score.bars.length;
    parts=item.score.sections||Array.from({length:Math.ceil(count/8)},(_,n)=>({bar:n*8+1,label:'第 '+(n*8+1)+' – '+Math.min(n*8+8,count)+' 小节'}));
    $('part').replaceChildren();
    for(const part of parts)$('part').appendChild(new Option((item.score.sections?part.bar+'   ':'')+part.label,part.bar-1));
    $('playScore').hidden=player.active();
    location();
    if(visible())layout();
 }
 // Break at key changes, and leave more room in passages with dense ornaments.
 function layout(){
    if(!visible()||!box.clientWidth)return;
    cache=null;
    const w=box.clientWidth,h=box.clientHeight;
    const lines=h>=317&&w>=600||h>=267&&w<600?2:1;
    const tiny=w<480;
    const count=tiny?2:w<750?3:4;
    const budget=tiny?26:w<750?42:70;
    const bars=track.score.bars,rows=[];
    const starts=new Set(track.piece.movements?.map(m=>m.bar));
    let a=0;
    while(a<bars.length){
      let b=a,used=0;
      while(b<bars.length&&b-a<count&&bars[b].key===bars[a].key&&(b===a||!starts.has(b))){
         const cost=Math.max(bars[b].rt.length,bars[b].lt.length)+.28*Math.max(0,bars[b].r.length-30);
         if(used&&used+cost>budget)break;
         used+=cost;b++;
      }
      rows.push([a,b]);a=b;
    }
    pages=[];
    for(const row of rows){
      if(!pages.length||pages.at(-1).length>=lines||starts.has(row[0]))pages.push([]);
      pages.at(-1).push(row);
    }
    draw(pageFor(here));
    paint(stamp);
 }
 function pageFor(bar){return findBefore(pages,lines=>lines[0][0]<=bar)}
 function draw(p){
    page=Math.max(0,Math.min(pages.length-1,p));
    box.replaceChildren();displayed=[];highlight=[];
    cancelIdleCallback(preparing);
    $('pageBack').disabled=page===0;$('pageNext').disabled=page===pages.length-1;
    $('pageNumber').textContent=(page+1)+' / '+pages.length;
    if(cache?.page===page){
      box.append(...cache.nodes);displayed=cache.lines;cache=null;
    }else{
      for(const [a,b] of pages[page])system(a,b);
      alignRows(box);
    }
    if(page+1<pages.length)preparing=requestIdleCallback(()=>{
      if(!visible()||!auto||!player.active())return;
      // Prepare the next page before the beat so that engraving never delays a turn.
      const scratch=document.createElement('div');
      scratch.style.cssText='position:absolute;visibility:hidden;pointer-events:none;top:0;left:0;width:100%;height:1px;overflow:hidden';
      box.append(scratch);
      const lines=[];
      try{
        for(const [a,b] of pages[page+1])system(a,b,scratch,lines);
        alignRows(scratch);
        cache={page:page+1,nodes:[...scratch.children],lines};
      }finally{scratch.remove()}
    },{timeout:600});
 }
 function alignRows(mount){
    const systems=[...mount.querySelectorAll('svg')];
    const height=Math.max(...systems.map(svg=>svg.viewBox.baseVal.height));
    for(const svg of systems){
      const b=svg.viewBox.baseVal;
      svg.setAttribute('viewBox',[b.x,b.y-(height-b.height)/2,b.width,height].join(' '));
    }
 }
 function system(start,end,mount=box,lines=displayed){
    const score=track.score, slice=score.bars.slice(start,end);
    const key=slice[0].key||score.key;
    const barline=end===score.bars.length?' |]':score.bars[end].key!==slice[0].key?' ||':' |';
    const change=(b,i)=>i&&b.meter&&b.meter!==slice[i-1].meter?'[M:'+b.meter+'] ':'';
    const abc=['X:1','%%stretchlast 1','M:'+(slice[0].meter||(start?'none':score.meter)),'L:1/16','%%score {1 | 2}',
       'V:1 clef=treble','V:2 clef=bass','K:'+key,
       '[V:1] '+slice.map((b,i)=>change(b,i)+(b.dyn?'!'+b.dyn+'!':'')+b.r).join(' | ')+barline,
       '[V:2] '+slice.map((b,i)=>change(b,i)+b.l).join(' | ')+barline].join('\n');
    const el=document.createElement('div');el.className='system';mount.appendChild(el);
    const narrow=box.clientWidth<480;
    const width=narrow?446:box.clientWidth<750?710:1050;
    ABCJS.renderAbc(el,abc,{add_classes:true,staffwidth:width, paddingleft:14,paddingright:9,paddingtop:0,paddingbottom:0});
    const svg=el.querySelector('svg'), rect=svg.getBBox();
    svg.removeAttribute('width');svg.removeAttribute('height');
    svg.setAttribute('viewBox',[rect.x-6,rect.y-22,rect.width+12,rect.height+31].join(' '));
    svg.setAttribute('preserveAspectRatio','xMidYMid meet');
    svg.setAttribute('aria-label',track.label+'，第 '+(start+1)+' 至 '+end+' 小节');
    const edges=[...svg.querySelectorAll('g.abcjs-bar.abcjs-v0')].map(b=>b.getBBox().x);
    const notes=[...svg.querySelectorAll('g.abcjs-note,g.abcjs-rest')];
    const backing=svgNode('g',{});svg.prepend(backing);
    for(let j=0;j<slice.length;j++){
      const idx=start+j,bar=slice[j];
      const voices=[bar.rt,bar.lt].map((times,v)=>{
         const groups=notes.filter(el=>el.classList.contains('abcjs-m'+j)&&el.classList.contains('abcjs-v'+v));
         return groups.map((node,i)=>({node,time:times[i],rest:node.classList.contains('abcjs-rest')}));
      });
      const left=j?edges[j-1]:Math.min(...voices.flat().map(v=>v.node.getBBox().x))-9,right=edges[j];
      const shade=svgNode('rect',{x:left+1,y:rect.y-4,width:Math.max(1,right-left-2),height:rect.height+8,rx:5,class:'barShade'});
      backing.append(shade);
      const num=svgNode('text',{x:left+1,y:rect.y-8,class:'barIndex'});
      num.textContent=idx+1;svg.append(num);
      if(bar.text&&right-left>bar.text.length*6.9+45){
        const text=svgNode('text',{x:left+30,y:rect.y-8,class:'barText'});
        text.textContent=bar.text;svg.append(text);
      }
      const hit=svgNode('rect',{x:left,y:rect.y-20,width:Math.max(1,right-left),height:rect.height+26,
        fill:'transparent',class:'hitBar','data-measure':idx+1,role:'button',tabindex:'0','aria-label':'定位到第 '+(idx+1)+' 小节'});
      hit.onclick=()=>jump(idx);
      hit.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();jump(idx)}};
      svg.appendChild(hit);
      lines.push({idx,shade,num,voices});
    }
 }
 function paint(t){
   const upcoming=[];
   for(const line of displayed){
      const selected=line.idx===here;
      line.shade.classList.toggle('isCurrent',selected);
      line.num.classList.toggle('isCurrent',selected);
      if(!selected||!player.active())continue;
      for(const voice of line.voices){
        if(!voice.length||voice[0].time>t+.016)continue;
        const node=voice[findBefore(voice,e=>e.time<=t+.016)];
        if(!node.rest)upcoming.push(node.node);
      }
   }
   for(const n of highlight)if(!upcoming.includes(n))n.classList.remove('sounding');
   for(const n of upcoming)if(!highlight.includes(n))n.classList.add('sounding');
   highlight=upcoming;
 }
 function tempoDisplay(t){
    const p=track.piece,changes=p.tempoTrack;
    if(!p.format)return;
    const bar=track.score.bars[where(t)];
    const meter=bar?.meter||track.score.meter;
    const point=changes?.length?changes[findBefore(changes,row=>row[0]<=t+.01)]:null;
    const rate=point&&point[0]<=t+.01?point[1]:p.bpm;
    const bpm=Math.round(rate*(p.chosen||p.bpm)/p.bpm*Number($('rate').value));
    const name=bar?.tempoName??p.tempoName;
    const label=(name?name+'  ·  ':'')+bpm+' BPM  ·  '+meter+'  ·  '+track.score.bars.length+' 小节';
    if($('tempo').textContent!==label)$('tempo').textContent=label;
 }
 function update(t,force=false){
    stamp=t;
    if(!visible())return;
    tempoDisplay(t);
    const idx=where(t);
    if(force||idx!==here){
      here=idx;location();
      if(auto&&pageFor(idx)!==page)draw(pageFor(idx));
    }
    paint(t);
 }
 function jump(i){
    const bar=track.score.bars[i];
    const t=i?Math.max(0,Math.min(bar.start,...bar.rt,...bar.lt)-.015):0;
    follow(true);
    if(player.active())player.seek(t);
    here=i;stamp=t;tempoDisplay(t);
    if(pageFor(i)!==page)draw(pageFor(i));
    location();paint(t);
 }
 function turn(delta){
    if(page+delta<0||page+delta>=pages.length)return;
    draw(page+delta);
    if(player.active())follow(false);
    else{here=pages[page][0][0];stamp=track.score.bars[here].start;location()}
    paint(stamp);
 }
 function open(on){
    stand.hidden=!on;
    $('instrument').classList.toggle('reading',on);
    $('scoreToggle').setAttribute('aria-pressed',String(on));
    $('scoreToggle').setAttribute('aria-label',on?'返回钢琴':'显示琴谱');
    $('scoreToggle').title=on?'返回钢琴':'显示琴谱';
    $('scoreToggle').lastElementChild.textContent=on?'返回钢琴':'琴谱';
    if(on){tempoDisplay(stamp);here=where(stamp);location();follow(true);layout()}
 }
 $('scoreToggle').onclick=()=>open(!visible());

 $('piecePick').onchange=()=>{
   const pick=tracks[+$('piecePick').value];
   player.stop();choose(pick);$('piecePick').blur();
 };
 $('part').onchange=()=>{jump(+$('part').value);$('part').blur()};
 $('pageBack').onclick=()=>turn(-1);$('pageNext').onclick=()=>turn(1);
 $('follow').onclick=()=>{
   follow(!auto);
   if(auto){if(pageFor(here)!==page)draw(pageFor(here));paint(stamp)}
 };
 $('rate').onchange=()=>{player.rate(+$('rate').value);tempoDisplay(stamp);$('rate').blur()};
 $('playScore').onclick=()=>player.start(track.group,track.index,track.group==='sonata',here?Math.max(0,Math.min(track.score.bars[here].start,...track.score.bars[here].rt,...track.score.bars[here].lt)-.015):0);
 let resize;
 new ResizeObserver(()=>{cancelAnimationFrame(resize);resize=requestAnimationFrame(layout)}).observe(box);
 const fixed=tracks.length,local=document.createElement('optgroup');
 local.label='我的乐谱';
 function refresh(){
    const prior=track.piece;
    tracks.length=fixed;local.replaceChildren();
    collections.mine.forEach((piece,index)=>{
      const id=tracks.length, label=piece.title;
      local.appendChild(new Option(label,String(id)));
      tracks.push({id,score:piece.score,label,group:'mine',index,piece});
    });
    if(collections.mine.length)$('piecePick').prepend(local);else local.remove();
    const current=tracks.find(t=>t.piece===prior);
    if(current){track=current;$('piecePick').value=current.id}else choose(tracks[0]);
 }
 choose(track);
 return {
    update,refresh,
    start(piece,t){choose(tracks.find(track=>track.piece===piece),t)},
    stopped(){
      $('playScore').hidden=false;
      here=0;stamp=0;follow(true);location();tempoDisplay(0);
      if(visible()){if(page!==0)draw(0);paint(0)}
    }
 };
};
})();