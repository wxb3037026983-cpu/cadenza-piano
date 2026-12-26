// The catalog contains metadata only. No network calls on startup, browse or search.
(()=>{
'use strict';
const norm=s=>String(s).normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
 .replace(/♭/g,'降').replace(/♯/g,'升').replace(/[^a-z0-9\u3400-\u9fff]/g,'');
// Match e.g. 第二乐章 with 第 2 乐章.
const searchText=s=>norm(s).replace(/第([一二三四五六七八九十]+)(号|首|乐章|钢琴|奏鸣)/g,(_,number,unit)=>{
   const digits='零一二三四五六七八九';
   const [a,b]=number.split('十');
   return '第'+(b===undefined?digits.indexOf(a):10*(digits.indexOf(a)||1)+digits.indexOf(b))+unit;
});
const clock=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
const starKey='cadenza1.catalogStars';
const colors=['#254d48','#773e33','#2f455e','#655033','#554262','#3d535b'];
const nameOf=t=>t.title+(t.opus?' · '+t.opus:'');
const direct=t=>(t.provider==='cadenza'?'https://raw.githubusercontent.com/Haeney/cadenza-piano/v1.6.0-preview.2/windows/catalog/':'https://www.mutopiaproject.org/ftp/')+t.path;
const site=t=>t.source||'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id='+t.id;
function node(tag,cls,text){
 const b=document.createElement(tag);if(cls)b.className=cls;if(text!=null)b.textContent=text;return b;
}
function cover($){
 // Ivory keys and the radiating strings of the soundboard. Render once per window.
 const add=(id,tag,attrs)=>{
   const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
   for(const [name,v] of Object.entries(attrs))el.setAttribute(name,v);
   $(id).appendChild(el);
 };
 for(let i=0;i<28;i++)add('coverStrings','path',{d:'M '+(-154+i*6)+' 190 Q '+(212+i*2)+' '+(144-i*2)+' '+(175+i*7)+' -28','stroke-width':.72});
 for(let i=0;i<14;i++)add('coverKeys','rect',{x:i*17.5,y:1,width:16.7,height:92,rx:1.5,fill:'#efe5cd'});
 for(let i=0;i<14;i++)if(i%7!==2&&i%7!==6)
   add('coverKeys','rect',{x:i*17.5+12,y:0,width:10,height:57,rx:1.5,fill:'#201f1a'});
}
async function checkBytes(item,buffer){
 const bytes=new Uint8Array(buffer);
 if(bytes.length!==item.bytes||bytes.length>262144||String.fromCharCode(...bytes.slice(0,4))!=='MThd')
   throw Error('文件与所选 MIDI 不符，未导入。请确认曲目后重试。');
 if(!window.crypto?.subtle)throw Error('此环境无法校验文件，请使用 Cadenza.exe。');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(hash!==item.sha256)throw Error('文件校验未通过，未导入。请确认曲目或稍后重试。');
}
window.createOnlineLibrary=({$,icon,host,ready,openable,hideMenu,find,store,listen,exportMidi,openLocal,forget,classic})=>{
 const modal=$('online'),list=$('scoreResults'),details=$('scoreDetails');
 const input=$('scoreQuery'),author=$('composerFilter'),genre=$('genreFilter'),sort=$('librarySort');
 const tabs=[...$('libraryTabs').querySelectorAll('[data-scope]')];
 const all=JSON.parse($('onlineIndex')?.textContent||'[]');
 const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
 const byName=(a,b)=>collator.compare(a.composer,b.composer)||collator.compare(a.opus,b.opus)||collator.compare(a.title,b.title);
 const names=[...new Set(all.map(t=>t.composer))].sort(collator.compare);
 const index=new Map(all.map(t=>[t.id,t]));
 const groups=new Map();
 for(const t of all)if(t.suite){
    if(!groups.has(t.suite))groups.set(t.suite,[]);
    groups.get(t.suite).push(t);
 }
 for(const items of groups.values())items.sort((a,b)=>a.movement-b.movement);
 function whole(t){
   const group=groups.get(t?.suite);
   return group?.length===t?.parts&&group?.every((v,i)=>v.movement===i+1&&v.parts===group.length)?group:null;
 }
 // These local demonstrations have no matching score in the download catalog.
 // Surface them when the user searches, keeping the online item count separate.
 const localNames=[
   [1,'肖邦 夜曲 降E夜曲 降E大调夜曲 Chopin Nocturne Op9No2 Op92 xiaobang yequ'],
   [2,'莫扎特 土耳其进行曲 Turkish March Mozart Alla Turca K331 KV331 tuerqijinxingqu'],
   [4,'巴赫 C大调前奏曲 平均律 第一首 Bach Prelude in C BWV846 bahe qianzouqu'],
   [8,'萨蒂 吉姆诺佩迪 裸体舞曲 第1号 Satie Gymnopedie No1 jimunuopeidi']
 ].map(([i,alias])=>{
   const t=window.PIANO_CLASSICS?.[i];
   if(!t)return null;
   return {i,t,terms:[alias,t.composer+t.title,t.composer+t.work,t.title,t.work].map(searchText)};
 }).filter(Boolean);
 const classicMatch=node('button',null);classicMatch.id='classicMatch';classicMatch.hidden=true;
 const route=$('playSuite');
 let stars=new Set(),scope='all',visible=[],chosen=null,job=null,lastId=0,initial=true;
 try{const ids=JSON.parse(localStorage.getItem(starKey)||'[]');if(Array.isArray(ids))stars=new Set(ids.filter(id=>index.has(id)))}catch{}
 for(const name of names)author.add(new Option(name,name));
 for(const name of new Set(all.map(t=>t.category)))genre.add(new Option(name,name));
 for(const t of all){
   const alt=t.opus.replace(/No\./i,'').replace(/KV/i,'K');
   const cn=t.title.replace(/大调|小调/g,'');
   const short=t.title.replace(/钢琴奏鸣曲|奏鸣曲|练习曲/g,'');
   const number=t.title.match(/第 (\d+) 乐章/)?.[1];
   const pieces=[t.title,cn,t.composer+t.title,t.composer+cn,short,t.composer+short,
     t.composer,t.opus,alt,t.latin,t.original,t.aliases,t.category,t.subtitle||'',t.work||''];
   if(t.suite){
     const seq=String(t.movement),work=t.work;
     const opus=t.opus.replace(/No\./i,'');
     pieces.push(work+seq,work+'第'+seq+'乐章',t.composer+work+'第'+seq+'乐章',t.latin+opus,
       '第'+seq+'乐章',work.replace('奏鸣曲','')+seq,work.replace('奏鸣曲','')+'第'+seq+'乐章',
       t.composer+work.replace('奏鸣曲','')+'第'+seq+'乐章',t.opus+'第'+seq+'乐章');
     if(t.suite.startsWith('beeth-')){
       const no=t.suite.split('-')[1];
       pieces.push('第'+no+'号钢琴奏鸣曲','第'+no+'号奏鸣曲','贝多芬第'+no+'号钢琴奏鸣曲','贝多芬第'+no+'钢琴奏鸣曲','Beethoven Piano Sonata No '+no);
     }
   }
   if(number)pieces.push(short.replace('第 ',''),t.title.replace('第 '+number+' 乐章',number));
   t.terms=pieces.map(searchText);
   t.terms.push(norm(t.latin+t.opus),norm(t.latin+alt),norm(t.composer+t.opus),norm(t.composer+alt));
 }
 $('librarySize').textContent=all.length+' 项';
 cover($);
 const scopeBtn=(key)=>tabs.find(b=>b.dataset.scope===key);
 const downloaded=t=>{const rec=find(t.id);return !!rec&&!rec.temp};
 let forgetTimer;
 function clearForget(){
    clearTimeout(forgetTimer);
    delete $('forgetScore').dataset.confirm;
    $('forgetScore').textContent='移除本机副本';
 }
 function counts(){
   $('localCount').textContent=all.filter(downloaded).length;
   $('starCount').textContent=stars.size;
 }
 function message(text='',kind=''){
    $('onlineStatus').textContent=text;
    $('onlineStatus').dataset.kind=kind;
 }
 function heart(){
    if(!chosen)return;
    const on=stars.has(chosen.id),b=$('starScore');
    b.setAttribute('aria-pressed',String(on));
    b.title=on?'取消收藏':'收藏这首曲目';b.setAttribute('aria-label',b.title);
 }
 function showDetails(){
    clearForget();details.hidden=!chosen;
    $('sourceText').hidden=true;$('showSource').setAttribute('aria-expanded','false');
    $('showSource').textContent='查看谱源';
    if(!chosen)return;
    const t=chosen,saved=find(t.id);
    details.style.setProperty('--tone',colors[names.indexOf(t.composer)%colors.length]);
    $('coverComposer').textContent=t.latin;
    $('onlineName').textContent=t.title;
    $('onlineAuthor').textContent=[t.composer,t.opus,t.category].filter(Boolean).join('  ·  ');
    $('onlineMovement').hidden=!t.subtitle;
    $('onlineMovement').textContent=t.subtitle||'';
    const members=whole(t);
    const available=members&&(host||members.every(v=>find(v.id)));
    details.classList.toggle('hasSuite',Boolean(available));
    route.hidden=!available;
    if(available){
      const missing=members.filter(v=>!find(v.id)).length;
      route.querySelector('span').textContent=(missing?'下载并连播':'全曲连播')+' · '+members.length+' 乐章';
      route.querySelector('small').textContent='约 '+clock(t.totalDuration);
      route.title=missing?'依次下载尚未保存的 '+missing+' 个乐章，然后从第 1 乐章开始演奏':'从第 1 乐章起依次演奏已保存的乐章';
    }
    $('onlineLength').textContent=clock(t.duration);
    $('onlineBPM').textContent=t.bpm+' BPM';$('onlineBPM').title='起始速度，可在演奏时调整';
    $('onlineBars').textContent=t.bars+' 小节';
    $('sourceLabel').textContent=t.provider==='cadenza'?'Cadenza  ·  MIDI':'Mutopia Project  ·  MIDI';
    $('sourceText').textContent=[t.original,t.edition,(t.provider==='cadenza'?'公版谱源  ·  ':'Public Domain  ·  ')+t.bytes.toLocaleString()+' 字节',site(t),
      t.provider==='cadenza'?'由项目曲库提供，连接失败时可读取程序内的校验副本。':''].filter(Boolean).join('\n');
    $('forgetScore').hidden=!saved;
    const get=$('getScore'),save=$('saveScore');
    get.innerHTML=icon(saved?'play':'cloud');
    get.append(document.createTextNode(saved?'演奏乐曲':host?'下载并演奏':'下载 MIDI'));
    save.textContent=saved?'另存 MIDI':host?'仅下载':'导入文件';
    get.title=(saved?'从本机演奏 ':host?'下载到我的乐谱并演奏 ':'下载 MIDI ')+nameOf(t);
    save.title=saved?'另存为 MIDI 文件':host?'保存到我的乐谱，不打断当前演奏':'选择刚下载的 MIDI 文件';
    heart();
    if(saved)message(saved.temp?'仅本次可用，请另存 MIDI。':'已下载到“我的乐谱”，可离线演奏。',saved.temp?'warn':'ok');
    else message(host?'下载后保存在“我的乐谱”，可离线重播。':'浏览器中请先下载 MIDI，再选择“导入文件”。');
    details.scrollTop=0;
 }
 function select(t,reveal=false){
    if(job||!t)return;
    const button=$('libItem'+t.id);
    if(!button)return;
    if(chosen!==t){
      if(chosen)$('libItem'+chosen.id)?.setAttribute('aria-selected','false');
      chosen=t;showDetails();
    }
    list.setAttribute('aria-activedescendant',button.id);
    button.setAttribute('aria-selected','true');
    if(reveal){
      const rect=button.getBoundingClientRect(),outer=list.getBoundingClientRect();
      if(rect.top<outer.top)list.scrollTop+=rect.top-outer.top;
      else if(rect.bottom>outer.bottom)list.scrollTop+=rect.bottom-outer.bottom;
    }
 }
 function draw(reset=false){
    if(job)return;
    const pos=reset?0:list.scrollTop,terms=input.value.trim().split(/\s+/).map(searchText).filter(Boolean);
    visible=all.filter(t=>
       (scope==='all'||(scope==='featured'?t.featured:scope==='saved'?downloaded(t):stars.has(t.id)))&&
       (!author.value||t.composer===author.value)&&(!genre.value||genre.value===t.category)&&
       terms.every(word=>t.terms.some(term=>term.includes(word))||String(t.id)===word));
    if(sort.value==='short')visible.sort((a,b)=>a.duration-b.duration);
    if(sort.value==='long')visible.sort((a,b)=>b.duration-a.duration);
    if(sort.value==='composer')visible.sort(byName);
    for(const tab of tabs)tab.setAttribute('aria-pressed',String(scope===tab.dataset.scope));
    const builtin=terms.length&&scope==='all'&&!genre.value&&localNames.find(({t,terms:words})=>
       (!author.value||author.value===t.composer)&&terms.every(w=>words.some(v=>v.includes(w))));
    $('resultCount').textContent=visible.length+' 项';
    classicMatch.remove();classicMatch.hidden=!builtin;
    if(builtin){
       classicMatch.replaceChildren(node('strong','',builtin.t.title+' · '+builtin.t.composer),node('small','','内置演奏 ▶'));
       classicMatch.onclick=()=>{if(!job){modal.close();classic(builtin.i)}};
    }
    counts();
    const fragment=document.createDocumentFragment();
    visible.forEach((t,i)=>{
       const row=node('div','scoreRow');
       row.setAttribute('role','option');row.setAttribute('aria-selected','false');
       row.dataset.id=t.id;row.id='libItem'+t.id;
       const text=node('div','libNames'),small=node('small','',[t.composer,t.opus].filter(Boolean).join('  ·  '));
       text.append(node('strong','',t.title),small);
       row.append(node('em','libNum',String(i+1).padStart(2,'0')),text);
       const marks=node('div','libMarks');
       for(const [flag,symbol,label] of [[stars.has(t.id),'heart','已收藏'],[downloaded(t),'checked','已下载']]){
          if(!flag)continue;
          const m=node('i',symbol);m.innerHTML=icon(symbol);m.title=label;m.setAttribute('aria-label',label);marks.append(m);
       }
       row.append(marks,node('time','',clock(t.duration)));
       fragment.append(row);
    });
    if(builtin&&visible.length)fragment.prepend(classicMatch);
    list.replaceChildren(fragment);
    list.removeAttribute('aria-activedescendant');
    const next=(!reset&&visible.includes(chosen))?chosen:visible[0];
    chosen=null;
    const empty=!next;
    modal.classList.toggle('emptyLibrary',empty);
    list.hidden=empty;$('noScores').hidden=!empty;
    if(empty){
       const filtered=!!(terms.length||author.value||genre.value);
       $('noScoresTitle').textContent=filtered?'没找到匹配的乐曲':scope==='stars'?'还没有收藏':scope==='saved'?'还没有下载':'曲库未载入';
       $('noScoresHint').textContent=filtered?'可改搜作曲家或作品号，也可导入自己的乐谱。':scope==='stars'?'选中曲目后，点心形图标加入收藏。':'在全部曲目中选择乐曲，下载后可离线演奏。';
       if(builtin){
          $('noScoresTitle').textContent='在内置示范曲中找到了这首作品';
          $('noScoresHint').textContent='无需下载，点击即可演奏。';
          $('noScoresHint').after(classicMatch);
       }
       showDetails();
    }else{
       list.scrollTop=pos;select(next);
    }
 }
 function switchScope(key){
    if(job)return;
    scope=key;input.value='';author.value=genre.value='';draw(true);
 }
 for(const tab of tabs)tab.onclick=()=>switchScope(tab.dataset.scope);
 $('fromComputer').onclick=()=>{modal.close();openLocal()};
 $('resetLibrary').onclick=()=>{switchScope('all');input.focus()};
 input.oninput=()=>draw(true);author.onchange=genre.onchange=sort.onchange=()=>draw(true);
 input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Enter'&&!visible.length&&!classicMatch.hidden){e.preventDefault();classicMatch.click();return}
    if((e.key==='ArrowDown'||e.key==='Enter')&&visible.length){e.preventDefault();list.focus();select(chosen,true)}
 };
 list.onclick=e=>{const row=e.target.closest('.scoreRow');if(row)select(index.get(+row.dataset.id),true)};
 list.ondblclick=e=>{if(e.target.closest('.scoreRow')&&chosen&&!job)$('getScore').click()};
 list.onkeydown=e=>{
    if(job||!chosen)return;
    const i=visible.indexOf(chosen);
    if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)$('getScore').click();return}
    const j=({ArrowUp:i-1,ArrowDown:i+1,Home:0,End:visible.length-1,PageUp:i-6,PageDown:i+6})[e.key];
    if(typeof j==='number'){e.preventDefault();select(visible[Math.min(visible.length-1,Math.max(0,j))],true)}
 };
 $('starScore').onclick=()=>{
    if(!chosen||job)return;
    if(stars.has(chosen.id))stars.delete(chosen.id);else stars.add(chosen.id);
    draw();
    try{localStorage.setItem(starKey,JSON.stringify([...stars]))}catch{message('仅能在本次打开期间记住收藏。','warn')}
    if(!chosen)scopeBtn('stars').focus();
 };
 $('forgetScore').onclick=async()=>{
    if(!chosen||job)return;
    const rec=find(chosen.id),b=$('forgetScore');
    if(!rec)return;
    if(b.dataset.confirm!==String(chosen.id)){
       b.dataset.confirm=String(chosen.id);
       b.textContent='再点一次移除';
       forgetTimer=setTimeout(clearForget,4000);return;
    }
    clearForget();
    job={committing:true};busy(true);
    $('stopScore').disabled=true;$('closeLibrary').disabled=true;
    $('netPhase').textContent='正在移除本机副本…';
    try{
       await forget(rec);
       job=null;busy(false);draw();
       if(chosen){message('已移除本机副本，收藏会保留。');$('getScore').focus()}
       else scopeBtn(scope).focus();
    }catch{
       job=null;busy(false);message('暂时无法移除本机副本，请重试。','warn');
    }
 };
 $('showSource').onclick=()=>{
    const open=$('sourceText').hidden;
    $('sourceText').hidden=!open;$('showSource').setAttribute('aria-expanded',String(open));
    $('showSource').textContent=open?'收起谱源':'查看谱源';
    if(open)$('sourceText').scrollIntoView({block:'nearest'});
 };

 function busy(on){
    $('scoreProgress').hidden=!on;$('scoreButtons').hidden=on;
    route.hidden=on||!details.classList.contains('hasSuite');
    $('stopScore').disabled=false;$('closeLibrary').disabled=false;
    modal.querySelector('.browseScores').inert=on;
    clearForget();$('starScore').disabled=on;$('forgetScore').disabled=on;
    details.setAttribute('aria-busy',String(on));
    if(on){message('');$('netPhase').textContent=chosen?.provider==='cadenza'?'正在连接曲库…':'正在连接 Mutopia…';$('stopScore').focus()}
 }
 function request(j){
    return new Promise((resolve,reject)=>{
       j.resolve=resolve;j.reject=reject;
       j.timer=setTimeout(()=>{
         if(job===j){
           host.postMessage('stopScore|'+j.id);
           reject(Error('下载超时，请检查网络后重试。'));
         }
       },30000);
       host.postMessage('getScore|'+j.id+'|'+j.item.id);
    });
 }
 if(host)host.addEventListener('message',event=>{
    if(!job||!job.resolve||typeof event.data!=='string')return;
    const [op,id,s]=event.data.split('|',3);
    if(id!==job.id||!['scoreData','scoreError'].includes(op))return;
    const current=job;
    clearTimeout(current.timer);
    try{
       if(op==='scoreError')throw Error(s||'下载失败，请稍后重试。');
       if(!s||s.length>350000)throw Error('文件大小异常，未导入。');
       const binary=atob(s),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
       current.resolve(bytes.buffer);
    }catch(e){current.reject(e)}
    current.resolve=null;
 });
 function abort(){
    const j=job;
    if(!j||j.committing)return;
    job=null;clearTimeout(j.timer);
    j.reject?.(Error('已取消'));
    if(j.resolve)host?.postMessage('stopScore|'+j.id);
    busy(false);
    if(j.series)draw();
    message(j.series?'已取消连播，下载完成的乐章已保留。':'下载已取消，未添加乐谱。');$('getScore').focus();
 }
 async function prepare(j,t,playNow,file,progress=''){
    const saved=find(t.id);
    if(saved)return saved;
    if(!host&&!file)throw Error('请先下载所有乐章。');
    if(file&&file.size!==t.bytes)throw Error('文件大小不符，请选择刚下载的这首 MIDI。');
    j.item=t;j.id=String(lastId=Math.max(lastId+1,Date.now()));
    const data=await (file?file.arrayBuffer():request(j));
    if(job!==j)return;
    $('netPhase').textContent=progress+'正在校验乐谱…';
    await checkBytes(t,data);
    if(job!==j)return;
    const piece=await window.CadenzaFiles.parse([data],nameOf(t),'MIDI');
    if(job!==j)return;
    if(piece.notes.length!==t.notes||piece.score.bars.length!==t.bars||piece.missed)throw Error('解析结果与曲库记录不一致，未保存。');
    $('netPhase').textContent=progress+'正在添加到我的乐谱…';
    j.committing=true;
    $('stopScore').disabled=true;$('closeLibrary').disabled=true;
    try{return await store(t,data,piece,playNow,!!j.series)}
    finally{j.committing=false;$('stopScore').disabled=false;$('closeLibrary').disabled=false}
 }
 route.onclick=async()=>{
    const members=whole(chosen);
    if(job||!members||!modal.open)return;
    const first=members[0],j=job={series:true},items=[];
    busy(true);
    try{
       for(const [ix,t] of members.entries()){
          const prefix='第 '+(ix+1)+' / '+members.length+' 乐章 · ';
          $('netPhase').textContent=prefix+'正在准备…';
          const rec=await prepare(j,t,true,null,prefix);
          if(job!==j)return;
          items.push(rec);
          counts();
       }
       job=null;busy(false);modal.close();
       listen({id:'suite-'+first.suite,onlineId:first.suite,suite:true,title:first.work+' · 全曲',
          composer:first.composer,format:'MIDI',buffers:items.map(rec=>rec.buffers[0]),temp:items.some(r=>r.temp),
          names:members.map(t=>t.title),sources:items.map(rec=>rec.id),scan:false});
    }catch(e){
       if(job!==j)return;
       job=null;busy(false);draw();
       message('第 '+(items.length+1)+' 乐章未完成。'+(/[\u4e00-\u9fff]/.test(e.message)?e.message:'请重试。')+(items.length?' 已完成的乐章会保留。':''),'warn');
    }finally{clearTimeout(j.timer)}
 };
 async function run(playNow,file){
    if(!chosen||job||!modal.open)return;
    const t=chosen,saved=find(t.id);
    if(saved){
       clearForget();if(!playNow){exportMidi(saved);return}
       modal.close();listen(saved);return;
    }
    if(!host&&!file){
       if(!playNow){$('pickMidi').click();return}
       const link=node('a');link.target='_blank';link.rel='noopener noreferrer';link.href=direct(t);link.click();
       message('保存 MIDI 后，点“导入文件”选择这首曲目。');
       return;
    }
    const j=job={};
    busy(true);
    try{
       const rec=await prepare(j,t,playNow,file);
       if(job!==j)return;
       job=null;busy(false);draw();
       if(playNow){modal.close();listen(rec)}
       else{message('已添加到“我的乐谱”，可以离线演奏。','ok');$('getScore').focus()}
    }catch(e){
       if(job!==j)return;
       job=null;busy(false);
       message(/[\u4e00-\u9fff]/.test(e.message)?e.message:'未能下载或读取 MIDI。请检查网络后重试。','warn');
       $('getScore').focus();
    }finally{clearTimeout(j.timer)}
 }
 $('getScore').onclick=()=>run(true);
 $('saveScore').onclick=()=>run(false);
 $('pickMidi').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)run(true,file)};
 $('stopScore').onclick=abort;
 $('closeLibrary').onclick=()=>{if(!job?.committing){abort();modal.close()}};
 modal.oncancel=e=>{if(job){e.preventDefault();abort()}};
 modal.onclose=()=>{if(job&&!job.committing)abort()};
 function open(){
    if(modal.open||!openable())return;
    hideMenu();
    if($('uploads').open)$('uploads').close();
    modal.showModal();
    draw(initial);initial=false;input.focus({preventScroll:true});input.select();
    if(chosen)select(chosen,true);
 }
 // The local store is read before enabling downloads, so a saved copy wins on restart.
 for(const id of ['showLibrary','discoverMore','importOnline'])$(id).onclick=()=>ready.then(open);
};
})();
