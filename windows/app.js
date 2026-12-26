(() => {
'use strict';
const $=id=>document.getElementById(id);
const paths={
  cloud:'M6 18H5a4 4 0 0 1-.6-7.95 7.5 7.5 0 0 1 14.35-1.8A5 5 0 0 1 19 18h-1M12 10v11m-3.5-3.5L12 21l3.5-3.5',
  search:'M18 10A7.5 7.5 0 1 1 3 10a7.5 7.5 0 0 1 15 0Zm-2 5.5 5 5',
  heart:'M20 5.8C18 3.7 14.3 3.8 12 6.5 9.7 3.8 6 3.7 4 5.8c-2.2 2.3-2.1 5.7.5 8.4L12 21l7.5-6.8c2.6-2.7 2.7-6.1.5-8.4z',
  checked:'M4 12l5.5 5.5L20 6.8',
  plusList:'M3 5h18M3 12h12M3 19h8m7-5v8m-4-4h8',
  sheetIn:'M14 2H5a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9l-7-7zM14 2v7h7M12 18V10M8.7 13.4 12 10l3.3 3.4',
  remove:'M4 6h16M10 3h4M6 6l1 14h10l1-14M10 10v6M14 10v6',
  export:'M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5',
  score:'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1zM12 6v14M6 9h3M6 12h3M15 9h3M15 12h3',
  back:'m15 5-7 7 7 7',more:'m9 5 7 7-7 7',
  music:'M9 18V5l11-2v13M9 9l11-2M9 18a3.5 2.7 0 1 1-7 0 3.5 2.7 0 1 1 7 0M20 16a3.5 2.7 0 1 1-7 0 3.5 2.7 0 1 1 7 0',
  keyboard:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15.4h8',
  chevron:'m6 9 6 6 6-6',full:'M4 9V4h5M15 4h5v5M4 15v5h5M15 20h5v-5',exit:'M9 4v5H4M20 9h-5V4M4 15h5v5M15 20v-5h5',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.6 2.5q-1.6.8-1.6 2.2M12 17h.01',
  close:'M5 5l14 14M5 19 19 5',volume:'M3 9v6h4l5 4V5L7 9ZM16 9q3 3 0 6M19 5.5q6.5 6.5 0 13',
  touch:'M3 17v3M7.5 13v7M12 10v10M16.5 7v13M21 4v16',
  wave:'M2 10v4M6 7v10M10 3v18M14 8v8M18 5v14M22 10v4',
  reset:'M3 11a9 9 0 1 1 2 7M3 5v6h6',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  lid:'M3 13h18v4H3zM4 17v3M19 17v3M3 11l17-8M16 13V5',
  orbit:'M9 18c-4.1-.5-7-2-7-4s2.7-3.6 6.7-4.3m6.6 0C19.2 10.4 22 12 22 14c0 2.5-4.5 4.5-10 4.5M6 14l3.3 4-4 2.6M12 3v10',
  previous:'M5 5v14M19 5v14L8 12z',next:'M19 5v14M5 5v14l11-7z',
  pause:'M7 5h3v14H7zM14 5h3v14h-3z',play:'M6 4v16l13-8z',stop:'M5 5h14v14H5z'
};
function icon(id){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="'+(['play','stop','pause','previous','next'].includes(id)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon));
function aria(el,val){el.setAttribute('aria-pressed',String(val))}
function title(el,t){el.setAttribute('aria-label',t);el.title=t}
let timer;
function toast(msg,timeout=2400){clearTimeout(timer);$('toast').textContent=msg;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,timeout)}
const storeKey='cadenza1.';
function read(key,def){try{return JSON.parse(localStorage.getItem(storeKey+key))??def}catch{return def}}
function save(key,value){try{localStorage.setItem(storeKey+key,JSON.stringify(value));return true}catch{return false}}
const notes=Array.from({length:88},(_,i)=>i+21);
const isBlack=n=>[1,3,6,8,10].includes(n%12);
const note=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
const glyph={Backquote:'`',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Backslash:'\\',Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',ArrowLeft:'←',ArrowRight:'→',ArrowDown:'↓',ArrowUp:'↑',Enter:'↵',Backspace:'⌫',NumpadAdd:'N+',NumpadSubtract:'N-',NumpadDecimal:'N.',NumpadDivide:'N/',NumpadMultiply:'N*',NumpadEnter:'N↵'};
function pretty(code){return glyph[code]??code.replace(/^Key|^Digit/,'').replace(/^Numpad/,'N')}
function allowed(code){return Object.hasOwn(glyph,code)||/^(Key[A-Z]|Digit[0-9]|Numpad[0-9])$/.test(code)}
function showBind(key){return key.startsWith('+')?'⇧ '+pretty(key.slice(1)):pretty(key)}
const lower='KeyZ KeyS KeyX KeyD KeyC KeyV KeyG KeyB KeyH KeyN KeyJ KeyM';
const upper='KeyQ Digit2 KeyW Digit3 KeyE KeyR Digit5 KeyT Digit6 KeyY Digit7 KeyU KeyI Digit9 KeyO Digit0 KeyP BracketLeft Equal BracketRight';
const main=('Backquote Digit1 Digit4 Digit8 Minus KeyA KeyF KeyK Quote Comma KeyL Period '+lower+' '+upper).split(' ');
const extra=('Comma KeyL Period '+lower+' Backquote Digit1 Digit4 Digit8 '+upper+' Minus KeyA KeyF KeyK Quote').split(' ');
const defaults=notes.map(n=>n<36?'+'+extra[n-21]:n<80?main[n-36]:'+'+extra[n-65]);
function validMap(a){return Array.isArray(a)&&a.length===88&&new Set(a).size===88&&a.every(v=>typeof v==='string'&&allowed(v.replace(/^\+/,'')))}
if(!validMap(defaults))throw Error('默认键位配置异常');
let mapping=read('mapping',defaults);
if(!validMap(mapping))mapping=[...defaults];
let label=read('label','key'),shiftLock=false,heldShifts=new Set(),extended=false;
const keys={},byCode=new Map(),down=new Map(),latched=new Set();
const auxHeld=[false,false],auxLock=[false,false],captured=new Set();
let soft=false,sostenuto=false;
let panelOpen=()=> $('settings').open||$('guide').open||$('uploads').open||$('online').open;
let audio,view,volume,velocity,reverb,manualPedal=false,spaceHeld=false,demoPedal=false,sustain=false;
function failSound(e){$('loading').hidden=false;$('loading').textContent='录音加载失败，请使用最新版 Chrome 或 Edge 打开完整文件';console.error(e)}
try{
  audio=new PianoAudio(f=>{
    $('loading').textContent='准备钢琴录音 '+Math.round(f*100)+'%';
    if(f>=1)$('loading').hidden=true;
  });
  audio.ready.catch(failSound);
}catch(e){failSound(e)}
function controls(){
  for(const id of ['volume','velocity','reverb']){
    const slider=$(id),out=document.querySelector('output[for="'+id+'"]');
    slider.value=read(id,slider.value);
    slider.oninput=()=>{
      const v=Number(slider.value)/100;
      slider.style.setProperty('--pos',((slider.value-slider.min)/(slider.max-slider.min)*100)+'%');
      out.value=slider.value+'%';
      if(id==='volume'){volume=v;audio?.setVolume(v)}
      if(id==='velocity'){velocity=v;slider.setAttribute('aria-valuetext',slider.value+'% '+(v<.4?'轻柔':v<.83?'中等':'强奏'))}
      if(id==='reverb'){reverb=v;audio?.setReverb(v)}
    };
    slider.onchange=()=>{save(id,slider.value);if(id==='velocity')audio?.prepareVelocity(velocity).catch(failSound)};
    slider.oninput();
  }
  if(velocity<.4||velocity>=.83)audio?.prepareVelocity(velocity).catch(failSound);
}
controls();
function makeKeys(){
  let ix=0;
  for(const n of notes){
    const black=isBlack(n),key=document.createElement('button');
    key.className='key '+(black?'black':'white')+(n===60?' middle':'');
    key.dataset.midi=n;
    key.style.setProperty('--x',(ix/52*100)+'%');
    key.innerHTML='<span class="symbol"></span>'+((n%12===0)?'<span class="octave">'+note(n)+'</span>':'');
    key.tabIndex=-1;keys[n]=key;if(!black)ix++;
    $('keys').appendChild(key);
  }
  const sc=$('scroll');sc.scrollLeft=(sc.scrollWidth-sc.clientWidth)*.455;
  sc.addEventListener('wheel',e=>{if(sc.scrollWidth>sc.clientWidth){e.preventDefault();sc.scrollLeft+=e.deltaY+e.deltaX}},{passive:false});
}
function updateLabels(){
  extended=shiftLock||heldShifts.size>0;aria($('shift'),extended);
  $('keys').dataset.mode=label;
  document.querySelectorAll('[data-label]').forEach(b=>aria(b,b.dataset.label===label));
  for(const n of notes){
    const bind=mapping[n-21],symbol=keys[n].firstElementChild;
    const enabled=bind.startsWith('+')===extended;
    const txt=label==='key'?(enabled?pretty(bind.replace(/^\+/,'')):''):label==='note'?note(n):'';
    symbol.textContent=txt;
    symbol.classList.toggle('long',txt.length>1);
    title(keys[n],note(n)+'  ·  '+showBind(bind));
  }
}
for(const b of document.querySelectorAll('[data-label]'))b.onclick=()=>{label=b.dataset.label;updateLabels();save('label',label)};
makeKeys();updateLabels();
for(const [button,direction] of [['left',-1],['right',1]]){
  $(button).onclick=()=>$('scroll').scrollBy({left:direction*$('scroll').scrollWidth*7/52,behavior:'smooth'});
}
window.addEventListener('resize',()=>{
  const sc=$('scroll');if(sc.clientWidth<sc.scrollWidth&&sc.scrollLeft===0)sc.scrollLeft=(sc.scrollWidth-sc.clientWidth)*.455;
});
function feedback(){
  const t=[...down.keys()].sort((a,b)=>a-b);
  $('nameplate').hidden=!!t.length;
  $('playing').textContent=t.slice(0,8).map(note).join(' ')+(t.length>8?' …':'');
}
function press(id,midi,v=velocity){
  if(byCode.get(id)===midi)return;
  if(byCode.has(id))lift(id);
  byCode.set(id,midi);down.set(midi,(down.get(midi)||0)+1);
  latched.delete(midi);keys[midi].classList.remove('ringing');
  keys[midi].classList.add('active');view?.key(midi,true);
  audio?.noteOn(midi,soft?v*.55:v,String(id).startsWith('demo'));feedback();
}
function lift(id){
  if(!byCode.has(id))return;
  const n=byCode.get(id);byCode.delete(id);
  if(down.get(n)>1){down.set(n,down.get(n)-1);return}
  down.delete(n);keys[n].classList.remove('active');
  view?.key(n,false);if(!captured.has(n))audio?.noteOff(n);
  if((sustain||captured.has(n))&&n<90){latched.add(n);keys[n].classList.add('ringing')}
  feedback();
}
function updatePedal(){
  sustain=manualPedal||spaceHeld||demoPedal;
  view?.sustain(sustain);audio?.setSustain(sustain);aria($('sustain'),sustain);
  if(!sustain){for(const n of latched)if(!captured.has(n)){keys[n].classList.remove('ringing');latched.delete(n)}}
}
function updateAux(){
  soft=auxHeld[0]||auxLock[0];
  const next=auxHeld[1]||auxLock[1];
  if(next&&!sostenuto)for(const n of down.keys())if(n<90)captured.add(n);
  if(!next&&sostenuto){
    for(const n of captured)if(!down.has(n))audio?.noteOff(n);
    captured.clear();updatePedal();
  }
  sostenuto=next;
  view?.pedal(0,soft);view?.pedal(1,sostenuto,captured);
  $('aux').hidden=!(soft||sostenuto);
  $('aux').textContent=[soft?'柔音':'',sostenuto?'选择延音':''].filter(Boolean).join(' · ');
}
function togglePedal(i){
  if(i===2){manualPedal=!manualPedal;updatePedal()}
  else {auxLock[i]=!auxLock[i];updateAux()}
}
$('sustain').onclick=()=>{manualPedal=!manualPedal;updatePedal()};
$('shift').onclick=()=>{shiftLock=!shiftLock;updateLabels()};
function panic(){
  stopDemo();
  for(const id of [...byCode.keys()])lift(id);
  auxHeld.fill(false);auxLock.fill(false);updateAux();
  manualPedal=spaceHeld=shiftLock=false;heldShifts.clear();
  updatePedal();updateLabels();audio?.panic();
}
const pointers=new Set();
function triggerAt(e){
  const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('.key');
  const id='pointer'+e.pointerId;
  if(hit)press(id,Number(hit.dataset.midi));
  else {
    const r=$('keys').getBoundingClientRect(),s=$('scroll').getBoundingClientRect();
    const index=Math.floor(52*(e.clientX-r.left)/r.width);
    if(e.clientX>=s.left&&e.clientX<s.right&&e.clientY>=r.top&&e.clientY<r.bottom&&index>=0&&index<52)
      press(id,notes.filter(n=>!isBlack(n))[index]);
    else lift(id);
  }
}
$('keys').onpointerdown=e=>{
  if(e.button!==0)return;e.preventDefault();$('keys').setPointerCapture(e.pointerId);
  pointers.add(e.pointerId);triggerAt(e);
};
$('keys').onpointermove=e=>{if(pointers.has(e.pointerId))triggerAt(e)};
$('keys').onpointerup=$('keys').onlostpointercapture=$('keys').onpointercancel=e=>{
  pointers.delete(e.pointerId);lift('pointer'+e.pointerId);
};
$('keys').oncontextmenu=e=>e.preventDefault();
function releasePhysical(){
  for(const id of [...byCode.keys()])if(!id.startsWith('demo'))lift(id);
  pointers.clear();auxHeld.fill(false);updateAux();spaceHeld=false;heldShifts.clear();updatePedal();updateLabels();
}
window.addEventListener('blur',releasePhysical);
document.addEventListener('visibilitychange',()=>{if(document.hidden)panic()});
window.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.code==='KeyK'&&!panelOpen()){e.preventDefault();$('showLibrary').click();return}
  if((e.metaKey||e.ctrlKey)&&e.code==='KeyO'&&!panelOpen()){e.preventDefault();$('showImport').click();return}
  if(e.target===$('bpm')){if(e.code==='Enter'||e.code==='Escape')e.target.blur();return}
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(panelOpen()){
    if($('settings').open&&selected!==null&&e.code!=='Escape'&&!e.code.startsWith('Shift')){
      if(e.code==='Tab')return;e.preventDefault();
      if(e.repeat)return;
      if(!allowed(e.code)){$('capture').textContent='请使用字母、数字、标点或方向键，可搭配 Shift';return}
      capture((e.shiftKey?'+':'')+e.code);
    }
    return;
  }
  if(e.code==='Escape'){panic();menu(false);return}
  if(e.target.matches?.('select')&&['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Enter','Space','Home','End'].includes(e.code))return;
  if(e.code.startsWith('Shift')){
    if(!e.repeat){heldShifts.add(e.code);updateLabels()}return;
  }
  if(e.code==='Space'){
    e.preventDefault();if(!e.repeat){spaceHeld=true;updatePedal()}return;
  }
  if(e.target.matches?.('input')&&e.code.startsWith('Arrow'))return;
  if(e.code==='Enter'&&e.target.matches?.('button:focus-visible'))return;
  const index=mapping.indexOf(((extended||e.shiftKey)?'+':'')+e.code);
  if(index<0){
    const aux=['Semicolon','Slash'].indexOf(e.code);
    if(aux>=0){e.preventDefault();if(!e.repeat){auxHeld[aux]=true;updateAux()}}
    return;
  }
  e.preventDefault();
  if(e.repeat||byCode.has(e.code))return;
  press(e.code,index+21);
});
window.addEventListener('keyup',e=>{
  if(e.code.startsWith('Shift')){heldShifts.delete(e.code);updateLabels()}
  else if(e.code==='Space'){spaceHeld=false;updatePedal()}
  else {
    const aux=['Semicolon','Slash'].indexOf(e.code);
    if(aux>=0&&auxHeld[aux]){auxHeld[aux]=false;updateAux()}
    lift(e.code);
  }
});
let draft,selected;
function select(n){
  selected=n;
  document.querySelectorAll('#bindings button').forEach(b=>b.classList.toggle('selected',Number(b.dataset.midi)===n));
  $('capture').textContent=n?'正在设置 '+note(n)+'，请按下新键位':'选择一个琴键开始改绑';
}
function drawMap(){
  $('bindings').replaceChildren();
  for(const n of notes){
    const el=document.createElement('button');
    el.dataset.midi=n;
    if(isBlack(n))el.classList.add('sharp');
    if(n===21)el.style.gridColumnStart=getComputedStyle($('bindings')).gridTemplateColumns.split(' ').length===12?'10':'4';
    const text=document.createElement('span');text.textContent=note(n);
    el.append(text,showBind(draft[n-21]));
    el.onclick=()=>select(n);
    $('bindings').appendChild(el);
  }
}
function capture(code){
  const n=selected,old=draft[n-21],other=draft.indexOf(code);
  if(other>=0)draft[other]=old;
  draft[n-21]=code;
  const pos=$('bindings').scrollTop;drawMap();$('bindings').scrollTop=pos;select(null);
  $('capture').textContent=note(n)+' 已设为 '+showBind(code)+(other>=0&&other!==n-21?'，与 '+note(other+21)+' 交换':'');
}
$('mapping').onclick=()=>{
  panic();draft=mapping.slice();$('settings').showModal();drawMap();select(null);
};
$('restore').onclick=()=>{draft=defaults.slice();drawMap();select(null);$('capture').textContent='已恢复默认键位，保存后生效'};
$('cancel').onclick=()=>$('settings').close();
$('save').onclick=()=>{
  mapping=draft.slice();updateLabels();$('settings').close();
  toast(save('mapping',mapping)?'88 个键位已保存':'浏览器限制了本地存储，改绑仅本次有效');
};
$('help').onclick=()=>{panic();$('guide').showModal()};
$('fullscreen').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{toast('请按 F11 切换全屏')}
};
document.addEventListener('fullscreenchange',()=>{
  const full=!!document.fullscreenElement;
  $('fullscreen').firstElementChild.innerHTML=icon(full?'exit':'full');title($('fullscreen'),full?'退出全屏':'全屏');
});
const collections={sonata:window.PIANO_SONATA,classics:window.PIANO_CLASSICS,originals:window.PIANO_ORIGINALS};
const library=[];
Object.defineProperty(collections,'mine',{value:library});
const seek=$('seek'), clock=$('transport').querySelector('time');
const time=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
let song=null,ticker,category='classics',speed=1;
function elapsed(){return (performance.now()-song.start)*speed/1000}
function changeSpeed(){
  const now=song&&!song.paused&&!song.seeking?elapsed():null;
  const piece=song?.piece;
  speed=+$('rate').value*(piece?.format?(piece.chosen||piece.bpm)/piece.bpm:1);
  if(now!==null)song.start=performance.now()-now*1000/speed;
}
$('bpm').onchange=()=>{
  if(!song?.piece.format)return;
  const p=song.piece;
  const base=p.movements?.[song.chapter]?.bpm||p.bpm;
  const chosen=Math.min(320,Math.max(20,Math.round(+$('bpm').value||base)));
  p.chosen=p.bpm*chosen/base;
  $('bpm').value=chosen;
  changeSpeed();desk.update(song.paused?song.at:elapsed());
};
const desk=window.createMusicDesk(collections,{
  active:()=>Boolean(song),stop:stopDemo,start:playDemo,
  seek:t=>{
    if(!song)return;
    clearDemoNotes();song.seeking=false;song.at=t;showPosition(t);
    if(!song.paused)resumeDemo();
  },
  rate:changeSpeed
});
function markTrack(){
  for(const [index,btn] of [...$('tracks').children].entries()){
    const playing=song?.group===category&&index===song.index;
    btn.classList.toggle('chosen',playing);
    if(playing)btn.setAttribute('aria-current','true');else btn.removeAttribute('aria-current');
  }
}
function renderList(group){
  category=group;
  $('album').hidden=group!=='sonata';
  $('playall').lastChild.textContent=group==='sonata'?'播放全曲':'全部播放';
  for(const key in collections)aria($(key),key===category);
  $('tracks').replaceChildren();
  collections[group].forEach((piece,index)=>{
    const btn=document.createElement('button');
    btn.innerHTML='<span class="number">'+String(index+1).padStart(2,'0')+'</span><i>'+icon('play')+'</i><span class="meta"><strong>'+piece.title+'</strong><small>'+piece.composer+' · '+piece.work+'</small></span><time>'+time(piece.duration)+'</time>';
    btn.onclick=()=>playDemo(group,index,false);
    $('tracks').appendChild(btn);
  });
  $('tracks').scrollTop=0;
  markTrack();
}
function menu(open){
  $('menu').hidden=!open;$('demo').setAttribute('aria-expanded',open);
  if(open&&song&&song.group!=='mine'){
    if(category!==song.group)renderList(song.group);
    $('tracks').querySelector('.chosen')?.scrollIntoView({block:'nearest'});
  }
}
$('demo').onclick=()=>menu($('menu').hidden);
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.demo'))menu(false)});
for(const key in collections)$(key).onclick=()=>renderList(key);
$('playall').onclick=()=>playDemo(category,0,true);
renderList('sonata');

function clearDemoNotes(){
  demoPedal=false;updatePedal();
  for(const id of [...byCode.keys()])if(id.startsWith('demo'))lift(id);
}
function stopDemo(switching=false){
  clearInterval(ticker);
  if(!song)return;
  song=null;clearDemoNotes();$('bpmBox').hidden=true;$('previous').hidden=$('next').hidden=false;if(switching!==true)desk.stopped();
  $('transport').hidden=true;$('hint').hidden=!view;
  markTrack();
}
function showPosition(t){
  const chapters=song.piece.movements;
  if(chapters){
    const i=Math.max(0,chapters.findLastIndex(m=>m.start<=t));
    if(song.chapter!==i){
      song.chapter=i;
      const label=$('transport').querySelector('strong');
      const movement=chapters[i],p=song.piece;
      const names=movement.name.split(' · ');
      label.textContent=names.length===2?names[1]+' · '+names[0]:movement.name;
      label.title=p.composer+' · '+movement.name+' · '+(i+1)+' / '+chapters.length;
      $('bpm').value=Math.round(movement.bpm*(p.chosen||p.bpm)/p.bpm);
      $('bpmBox').title='当前乐章起速 '+movement.bpm+' BPM。调速会按相同比例影响全曲。';
    }
  }
  desk.update(t);
  const total=song.piece.duration;
  seek.value=t;
  seek.style.setProperty('--pos',(100*t/total)+'%');
  const label=time(t)+' / '+time(total);
  if(clock.textContent!==label){
    clock.textContent=label;seek.setAttribute('aria-valuetext',label);
  }
}
function tick(){
  if(!song||song.paused||song.seeking)return;
  const t=elapsed();
  if(t>=song.piece.duration){
    if(song.all&&song.index+1<collections[song.group].length)playDemo(song.group,song.index+1,true);
    else stopDemo();
    return;
  }
  // Keep the warm-up window in wall time when the tempo is increased.
  // Bound the score-time span so long, dense passages cannot evict the next chord.
  const ahead=Math.min(3,Math.max(.75,speed*.75));
  while(song.warm<song.events.length&&song.events[song.warm][0]<=t+ahead){
    const [,action,n,v]=song.events[song.warm++];
    if(action===2)audio?.warmNote(n,soft?v*.55:v).catch(failSound);
  }
  while(song.idx<song.events.length&&song.events[song.idx][0]<=t){
    const [,action,n,v]=song.events[song.idx++];
    if(action===1){demoPedal=n;updatePedal()}
    else if(action===2)press('demo'+n,n,v);
    else lift('demo'+n);
  }
  if(t-song.drawn>=.025*speed){showPosition(t);song.drawn=t}
}
function playDemo(group,index,all,at=0){
  stopDemo(true);menu(false);
  audio?.unlock().catch(failSound);
  const piece=collections[group][index],events=[];
  for(const [start,n,duration,v] of piece.notes)events.push([start,2,n,v],[start+duration,0,n]);
  for(const [start,end] of piece.pedals)events.push([start,1,true],[end,1,false]);
  events.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  song={group,index,all,events,piece,idx:0,warm:0,drawn:-1,at:0,paused:false,seeking:false,start:performance.now()};
  markTrack();
  $('transport').hidden=false;$('hint').hidden=true;
  const name=$('transport').querySelector('strong');
  name.textContent=piece.title;
  name.title=piece.composer+' · '+piece.work+(all?' · 顺序播放':'');
  $('pause').firstElementChild.innerHTML=icon('pause');title($('pause'),'暂停');
  seek.max=piece.duration;
  $('bpmBox').hidden=!piece.format;
  $('previous').hidden=$('next').hidden=!piece.movements&&group==='mine'&&library.length===1;
  title($('previous'),piece.movements?'上一乐章':'上一首');
  title($('next'),piece.movements?'下一乐章':'下一首');
  if(piece.format){
    $('bpm').value=piece.chosen||piece.bpm;
    $('bpmBox').title=(piece.tempoName?piece.tempoName+' · ':'')+(piece.defaultTempo?'未读到起速，默认 ':piece.estimated?'按文字速度建议 ':piece.revised?'校订演奏起速 ':'基础速度 ')+piece.bpm+' BPM。修改起速时保留曲中速度变化。';
  }
  changeSpeed();
  desk.start(piece,at);
  song.start=performance.now();
  ticker=setInterval(tick,8);
  if(at>0){song.at=at;resumeDemo()}else tick();
}
function skip(delta){
  if(!song)return;
  const movements=song.piece.movements;
  if(movements){
    const i=((song.chapter||0)+delta+movements.length)%movements.length;
    clearDemoNotes();song.seeking=false;song.at=movements[i].start;
    showPosition(song.at);
    if(!song.paused)resumeDemo();
    return;
  }
  const len=collections[song.group].length;
  playDemo(song.group,(song.index+delta+len)%len,song.all);
}
function resumeDemo(){
  const {piece,events,at}=song;
  audio?.unlock().catch(failSound);
  // Resume only notes physically held at the cursor. Never replay skipped attacks.
  let i=0;
  while(i<events.length&&events[i][0]<at)i++;
  song.warm=song.idx=i;
  song.drawn=-1;
  demoPedal=piece.pedals.some(([t,end])=>t<at&&end>at);
  updatePedal();
  for(const [start,n,d,v] of piece.notes){
    if(start>=at)break;
    if(start+d>at)press('demo'+n,n,v);
  }
  song.start=performance.now()-at*1000/speed;
  tick();
}
$('previous').onclick=()=>skip(-1);
$('next').onclick=()=>skip(1);
$('stop').onclick=stopDemo;
$('pause').onclick=()=>{
  if(!song)return;
  song.paused=!song.paused;
  if(song.paused){
    song.at=Math.min(song.piece.duration,elapsed());
    clearDemoNotes();showPosition(song.at);
  }else resumeDemo();
  if(song){$('pause').firstElementChild.innerHTML=icon(song.paused?'play':'pause');title($('pause'),song.paused?'继续':'暂停')}
};
seek.oninput=()=>{
  if(!song)return;
  if(!song.seeking){song.seeking=true;clearDemoNotes()}
  song.at=+seek.value;showPosition(song.at);
};
seek.onchange=seek.onpointercancel=seek.onblur=()=>{
  if(!song?.seeking)return;
  song.seeking=false;
  if(!song.paused)resumeDemo();
};
window.createLocalScores({
  $,icon,toast,classic:i=>playDemo('classics',i,false),hideMenu:()=>menu(false),prepare:()=>{panic();menu(false);audio?.unlock().catch(failSound)},
  async play(piece){
    await audio?.ready;
    if(!library.includes(piece)){
      const existing=piece.id&&library.findIndex(p=>p.id===piece.id);
      if(Number.isInteger(existing)&&existing>=0)library[existing]=piece;
      else library.push(piece);
      desk.refresh();
    }
    await Promise.all(piece.notes.filter(n=>n[0]<.9).map(n=>audio?.warmNote(n[1],n[3]).catch(failSound)));
    playDemo('mine',library.indexOf(piece),false);
  },
  remove(key){
    for(let i=library.length-1;i>=0;i--){
      if(library[i].id!==key&&!library[i].sources?.includes(key))continue;
      if(song?.group==='mine'){
        if(song.index===i)stopDemo();else if(song.index>i)song.index--;
      }
      library.splice(i,1);
    }
    desk.refresh();
  }
});
function loadView(){
  try{
    view=Piano.createViewer($('viewer'),{on:n=>press('model',n),off:()=>lift('model'),pedal:togglePedal});
    for(const n of down.keys())view.key(n,true);
    view.sustain(sustain);updateAux();
    $('reset').onclick=()=>view.reset();
    $('plus').onclick=()=>view.zoom(1.18);
    $('minus').onclick=()=>view.zoom(1/1.18);
    $('lid').onclick=()=>{const open=view.lid();aria($('lid'),open);title($('lid'),open?'合上琴盖':'打开琴盖')};
  }catch(e){
    console.warn('三维视图不可用',e);
    $('viewer').innerHTML='<img src="preview.png" alt="三角钢琴模型预览">';
    document.querySelector('.views').hidden=true;$('hint').hidden=true;
    toast('当前浏览器不支持 WebGL 2，已切换静态预览，仍可演奏');
  }
}
requestAnimationFrame(()=>requestAnimationFrame(loadView));
})();