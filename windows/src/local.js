'use strict';
/* Imported scores stay on the device. Online MIDI uses a separate, ID-only desktop request. */
window.createLocalScores=({$,icon,prepare,play,remove,toast,hideMenu,classic})=>{
 const host=window.chrome?.webview;
 const neural=host&&document.body.hasAttribute('data-neural');
 const modeSel=neural?$('omrMode'):null,deviceSel=neural?$('omrDevice'):null;
 if(neural){
   $('engineLine').hidden=false;$('deviceLine').hidden=false;
   const update=()=>{
     const mode=modeSel.value,device=deviceSel.value==='gpu'?'gpu':'cpu';
     deviceSel.disabled=mode==='classic';
     $('preferEdition').disabled=mode==='ai';
     let hint;
     if(mode==='ai')hint=device==='gpu'?'显卡辅助定位谱面，遇到显卡异常会自动改用 CPU 重试。':'本机模型逐页读谱。结果标为“需复核”时可在“我的乐谱”中主动试听。';
     else if(mode==='dual')hint='双引擎会交叉核对音符和节奏，耗时较长。';
     else hint='常规识别会复核音高、拍号、速度和力度，仅使用 CPU。';
     $('omrHint').textContent=hint;
     $('deviceHint').textContent=mode==='ai'?'纯 AI 只用本机离线模型；显卡异常仅同一模型用 CPU 重试':
       mode==='dual'?'双引擎预览：显卡只参与谱面定位，异常时切换 CPU':'常规识别不使用此设置';
     try{localStorage.setItem('omrModeA',mode);localStorage.setItem('omrDeviceA',device)}catch{}
   };
   try{
     const savedMode=localStorage.getItem('omrModeA'),savedDevice=localStorage.getItem('omrDeviceA');
     if(['ai','dual','classic'].includes(savedMode))modeSel.value=savedMode;
     else{
       const old=localStorage.getItem('scanEngine');
       if(old==='classic')modeSel.value='classic';else if(old==='cpu'||old==='gpu')modeSel.value='dual';
     }
     if(savedDevice==='gpu'||savedDevice==='cpu')deviceSel.value=savedDevice;
     else if(localStorage.getItem('scanEngine')==='gpu')deviceSel.value='gpu';
   }catch{}
   modeSel.addEventListener('change',update);deviceSel.addEventListener('change',update);update();
 }
 const modal=$('uploads'),picker=$('scoreFile'),area=$('chooseFile'),busy=$('working'),problem=$('fileProblem');
 const stages=['LOAD','BINARY','SCALE','GRID','HEADERS','STEM_SEEDS','BEAMS','LEDGERS','HEADS','STEMS','REDUCTION','CUE_BEAMS','TEXTS','MEASURES','CHORDS','CURVES','SYMBOLS','LINKS','RHYTHMS','PAGE','EXPORT'];
 const shelf=new Map(),editions=new Map();
 let job=null,watch=0,lastId=0;
 const db=new Promise(resolve=>{
   try{
     const r=indexedDB.open('cadenza-scores-12',1);
     r.onupgradeneeded=()=>r.result.createObjectStore('scores',{keyPath:'id'});
     r.onerror=r.onblocked=()=>resolve(null);r.onsuccess=()=>resolve(r.result);
   }catch{resolve(null)}
 });
 async function storage(op,data){
    const store=await db;
    if(!store)throw Error('storage');
    return new Promise((resolve,reject)=>{
      const tx=store.transaction('scores',op==='getAll'?'readonly':'readwrite');
      const s=tx.objectStore('scores'),r=op==='getAll'?s.getAll():s[op](data);
      tx.oncomplete=()=>resolve(r.result);
      tx.onerror=tx.onabort=()=>reject(Error('storage'));
    });
 }
 function warning(msg,kind){problem.textContent=msg;problem.hidden=!msg;if(msg)problem.dataset.kind=kind||'error';else delete problem.dataset.kind}
 function screen(on){
   area.hidden=on;busy.hidden=!on;
   $('uploadTitle').textContent=on?'读取乐谱':'导入乐谱';
   $('closeImport').hidden=on;
 }
 function deviceName(d){return d==='gpu'?'GPU':'CPU'}
 function deviceSummary(x){
   const ds=x.ai?.runtime?.devices||[];
   if(ds.length)return ds.map(deviceName).join('→');
   return deviceName(x.device||x.requestedDevice||'cpu');
 }
 function exportScore(x){
    const link=document.createElement('a'),midi=x.format==='MIDI';
    link.download=x.title.replace(/[<>:"/\\|?*]/g,'_')+(midi?'.mid':'.mxl');
    link.href=URL.createObjectURL(new Blob([x.buffers[0]],{type:midi?'audio/midi':'application/vnd.recordare.musicxml'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
 }
 async function forget(x){
    if(!x.temp)await storage('delete',x.id);
    shelf.delete(x.id);remove(x.id);list();
 }
 function list(){
    $('shelfRows').replaceChildren();
    $('myShelf').hidden=!shelf.size;
    $('shelfCount').textContent=shelf.size+' 首';
    $('myHint').textContent=shelf.size?shelf.size+' 首  ·  点击查看、重播':host?'拖入 PDF 或五线谱图片':'拖入 MusicXML 或 MIDI';
    const when=x=>x.addedAt||Number(x.id)||0;
    const entries=[...shelf.values()].sort((a,b)=>when(b)-when(a));
    for(const x of entries){
      const item=document.createElement('div');item.className='shelfItem';
      const btn=document.createElement('button');btn.className='shelfListen';
      const name=document.createElement('strong'),info=document.createElement('small'),wrap=document.createElement('span');
      const review=x.scanMode==='ai'&&x.aiStatus==='review';
      let modeText=x.onlineId?x.composer+' · 在线曲库 · ':'';
      if(x.scanMode==='ai')modeText='纯 AI · '+deviceSummary(x)+' · '+(review?'需复核（点击主动试听）':'可演奏')+'  ·  ';
      else if(x.scanMode==='dual')modeText='双引擎预览 · '+(x.requestedDevice==='gpu'||x.device==='gpu'?'GPU':'CPU')+'  ·  ';
      else if(x.scanMode==='classic')modeText='常规识别  ·  ';
      name.textContent=x.title;btn.title=(review?'需复核 · 点击主动试听 ':'播放 ')+x.title;
      info.textContent=modeText+(x.revised?'校订谱':x.embedded?'内嵌谱':x.format)+(x.tempoName?'  ·  '+x.tempoName:'')+'  ·  '+x.count+' 小节  ·  '+(x.estimated?'建议 ':'')+x.bpm+' BPM'+(x.temp?'  ·  仅本次':'')+(x.mono?'  ·  仅一行谱':'');
      btn.innerHTML='<i>'+icon('play')+'</i>';wrap.append(name,info);btn.append(wrap);
      btn.onclick=()=>begin(null,x);
      item.append(btn);
      if((x.scan||x.onlineId)&&x.buffers.length===1){
        const down=document.createElement('button');down.className='iconbtn';down.title=x.onlineId?'另存 MIDI 文件':'保存识别后的 MusicXML 文件';down.setAttribute('aria-label',down.title);
        down.innerHTML=icon('export');
        down.onclick=()=>exportScore(x);
        item.append(down);
      }
      const del=document.createElement('button');del.className='iconbtn';del.title='从我的乐谱移除';del.setAttribute('aria-label','移除 '+x.title);
      del.innerHTML=icon('remove');
      del.onclick=async()=>{
         if(!del.dataset.sure){del.dataset.sure='1';del.textContent='移除';setTimeout(()=>{del.innerHTML=icon('remove');delete del.dataset.sure},3800);return}
         try{await forget(x)}catch{warning('暂时无法移除本机副本，请重试。')}
      };
      item.append(del);$('shelfRows').append(item);
      if(x.report||x.scanLog){
        const note=document.createElement('details'),cap=document.createElement('summary');
        note.className='scanReport';
        if(x.scanMode==='ai')cap.textContent=review?'需复核 · 查看页与小节定位':'纯 AI · 查看校验记录';
        else cap.textContent=/疑似|建议核对|把握不足|暂不拼接/.test(x.report||'')?'有小节需要核对':'查看识谱复核结果';
        note.append(cap,document.createTextNode(x.scanLog||x.report));$('shelfRows').append(note);
      }
    }
 }
 const loaded=storage('getAll').then(rows=>{for(const x of rows)shelf.set(x.id,x);list()}).catch(()=>{$('keepScore').checked=false;$('keepScore').disabled=true;$('rememberLine').lastElementChild.textContent='当前仅在本次打开期间保留'});
 const onlineKey=id=>(id>=100000?'cadenza-':'mutopia-')+id;
 window.createOnlineLibrary({
    $,icon,host,ready:loaded,hideMenu,classic,openable:()=>!job&&!$('settings').open&&!$('guide').open,
    find:id=>shelf.get(onlineKey(id)),listen:rec=>begin(null,rec),exportMidi:exportScore,openLocal:open,forget,
    async store(t,buffer,piece,playNow,series){
       const rec={id:onlineKey(t.id),onlineId:t.id,composer:t.composer,addedAt:Date.now(),
          title:piece.title,format:'MIDI',buffers:[buffer],scan:false,temp:false,
          count:piece.score.bars.length,bpm:piece.bpm};
       try{await storage('put',rec)}
       catch{
          if(!playNow)throw Error('本机存储不可用或空间不足。可选“下载并演奏”仅本次试听。');
          rec.temp=true;
       }
       // The MIDI is enough for offline replay. Avoid retaining hundreds of parsed scores.
       if(playNow&&!series)rec.cached=piece;
       shelf.set(rec.id,rec);list();
       return rec;
    }
 });
 function open(){
    if(job||$('online').open)return;
    warning('');list();screen(false);
    host?.postMessage('catalog|0');if(!modal.open)modal.showModal();
    $('dropPick').focus({preventScroll:true});
 }
 $('showImport').onclick=$('feature').onclick=open;
 $('closeImport').onclick=()=>modal.close();
 modal.oncancel=e=>{if(job){e.preventDefault();cancel()}};
 $('dropPick').onclick=()=>picker.click();
 $('abortImport').onclick=cancel;
 picker.onchange=()=>{const f=picker.files[0];picker.value='';if(f)begin(f)};
 if(!host){
    $('dropPick').querySelector('span').textContent='MusicXML、MXL、MIDI';
    $('pageRange').parentElement.hidden=true;
    $('omrHint').textContent='PDF 和图片识谱请双击完整文件夹里的 Cadenza.exe。浏览器版支持直接导入数字乐谱。';
 }
 function isDrop(e){return e.dataTransfer?.types.includes('Files')}
 let leaveTimer;
 function hide(){modal.classList.remove('over');$('dragSheet').hidden=true}
 window.addEventListener('dragover',e=>{
    if(!isDrop(e))return;e.preventDefault();
    if(job||$('settings').open||$('guide').open||$('online').open)return;
    e.dataTransfer.dropEffect='copy';
    if(modal.open)modal.classList.add('over');else $('dragSheet').hidden=false;
    clearTimeout(leaveTimer);leaveTimer=setTimeout(hide,350);
 });
 window.addEventListener('dragleave',e=>{if(!e.relatedTarget)hide()});
 window.addEventListener('drop',e=>{
    if(!isDrop(e))return;e.preventDefault();hide();
    if(job||$('settings').open||$('guide').open||$('online').open)return;
    if(e.dataTransfer.files.length!==1){open();warning('请一次导入一份乐谱。多页乐谱可以合并成一份 PDF。');return}
    begin(e.dataTransfer.files[0]);
 });
 window.addEventListener('paste',e=>{
   if(job||$('settings').open||$('guide').open||$('online').open)return;
   const f=[...(e.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'));
   if(f){e.preventDefault();begin(f)}
 });
 function cancel(){
   if(!job)return;
   const prior=job;prior.cancelled=true;job=null;prior.ack?.();clearInterval(watch);
   host?.postMessage('cancel|'+prior.id);prior.reject?.(Error('已取消'));
   screen(false);modal.close();
 }
 function phase(text,value){
   $('phase').textContent=text;
   if(value===undefined)$('percent').removeAttribute('value');else $('percent').value=value;
 }
 function step(s){
   const parts=s.split(','),page=parts[0],total=parts[1],key=parts[2],pass=parts[3];
   if(key==='AIPAGE'){
     const t=Number(total),n=Number(page);
     const suffix=pass==='2'?' · 第 2 次尝试（同一模型）':'';
     phase('纯 AI 读谱  ·  第 '+page+(t>0?' / '+total:'')+' 页'+suffix,
       t>0?Math.round(Math.min(95,(Math.max(0,n-1)+0.15)/t*95)):undefined);
     return;
   }
   if(key==='AIFALLBACK'){
     phase('显卡辅助未完成，同一模型改用 CPU 重试第 '+page+' 页',$('percent').value||undefined);return;
   }
   if(key==='AICHECK'){phase('纯 AI 校验拍号、书写时值与反复标记',96);return}
   const k=stages.indexOf(key);
   if(key==='NEURAL'){
      phase('AI 复核音符与时值  ·  第 '+page+(+total?' / '+total:'')+' 页');return;
   }
   if(key==='CPUFALLBACK'){phase('显卡辅助不可用，正在用 CPU 重新读取这一页');return}
   if(key==='CONSENSUS'){phase('核对两份读谱的起拍、时值与表情',93);return}
   const stepName={EMBED:'检查 PDF 中的数字乐谱',COMPARE:'对照原谱复核音高与拍数',RESCAN:'准备另一种分辨率',MERGE:'逐小节比对两遍识别结果',MARKS:'复核文字速度、节拍器与力度'};
   if(stepName[key]){
      const value={EMBED:3,COMPARE:pass==='2'?87:48,RESCAN:50,MERGE:89,MARKS:92}[key];
      phase(stepName[key],value);return;
   }
   if(k<0)return;
   const msg=k<3?'读取谱页':k<6?'定位五线谱和谱号':k<12?'识别音高与符干':k<16?'整理小节与和弦':k<20?'核对声部和节奏':'生成演奏谱';
   const pos=total==='?'?'第 '+page+' 页':page+' / '+total+' 页';
   const from=pass==='2'?50:5,to=pass==='2'?86:47;
   const ratio=(k+1)/stages.length;
   const progress=Number(total)>0&&Number(page)>0&&+page<=+total?(+page-1+ratio)/+total:ratio;
   const now=from+(to-from)*progress;
   phase((pass==='2'?'复扫  ·  ':'')+pos+'  ·  '+msg,Math.round(Math.max($('percent').value,now)));
 }
 function b64(bytes){
    let code='';for(let i=0;i<bytes.length;i+=24576)code+=String.fromCharCode(...bytes.subarray(i,i+24576));
    return btoa(code);
 }
 function publish(rec,piece,state){
    try{
      window.cadenzaLastImport={id:rec.id,title:rec.title,status:state,scanMode:rec.scanMode||null,device:rec.device||null,
        requestedDevice:rec.requestedDevice||null,aiStatus:rec.aiStatus||null,count:rec.count,bpm:rec.bpm,
        notes:piece.notes.length,report:rec.report||'',defaultTempo:!!piece.defaultTempo,revised:!!rec.revised,
        embedded:!!rec.embedded,ai:rec.ai||null};
    }catch{}
 }
 if(host)host.addEventListener('message',e=>{
   const [op,id,s]=String(e.data).split('|');
   if(op==='book'&&/^[0-9a-f]{64}$/.test(id)&&!editions.has(id)){
     const entry={id:'local-'+id,key:id,title:s,format:'MusicXML',revised:true};
     editions.set(id,entry);
     const b=document.createElement('button');b.innerHTML=icon('play');b.append(document.createTextNode(s));
     b.onclick=()=>begin(null,entry);
     $('editionRows').append(b);$('editions').hidden=false;$('editionOption').hidden=false;return;
   }
   if(!job||job.id!==id)return;
   if(op==='ack'){job.ack?.();job.ack=null;return}
   if(op==='step')step(s);
   if(op==='edition'){job.revised=s==='revised';job.embedded=s==='embedded'}
   if(op==='report')job.report=s;
   if(op==='aiinfo'){
     try{const raw=atob(s),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);job.ai=JSON.parse(new TextDecoder().decode(bytes));}
     catch{job.ai=null}
     return;
   }
   if(op==='part')job.buffers.push(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer);
   if(op==='error'){job.failed=true;job.ack?.();job.reject(Error(s))}
   if(op==='done'){job.skipped=s==='True';job.resolve()}
 });
 async function picture(file){
    const image=await createImageBitmap(file,{imageOrientation:'from-image'});
    try{
      if(Math.min(image.width,image.height)<160)throw Error('图片太小，请上传包含完整五线谱的原图。');
      const canvas=document.createElement('canvas'),side=Math.max(image.width,image.height);
      const factor=Math.min(3,Math.max(1,2250/side),3600/side);
      canvas.width=Math.round(image.width*factor);canvas.height=Math.round(image.height*factor);
      const ctx=canvas.getContext('2d',{alpha:false});
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingQuality='high';
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const out=await new Promise(r=>canvas.toBlob(r,'image/png'));
      if(!out)throw Error('不能读取这张图片，请尝试另存为 PNG。');
      return out.arrayBuffer();
    }finally{image.close()}
 }
 async function scan(j,file,extension,pages){
    if(!host)throw Error('请双击 Cadenza.exe 打开桌面版，即可在本机识别 PDF 和图片。');
    const pdf=extension==='pdf';
    phase(pdf?'准备 PDF':'整理图片方向和分辨率');
    // Keep the PDF on disk. Only one chunk at a time can be queued in WebView.
    const source=pdf?file:new Blob([await picture(file)]);
    if(pdf&&!new TextDecoder().decode(await file.slice(0,1024).arrayBuffer()).includes('%PDF-'))throw Error('文件内容与 PDF 扩展名不符。');
    if(job!==j)return;
    const response=new Promise((ok,fail)=>{j.resolve=ok;j.reject=fail});
    const mode=modeSel?modeSel.value:'classic';
    const wantDevice=deviceSel&&deviceSel.value==='gpu'?'gpu':'cpu';
    j.scanMode=mode;j.requestedDevice=mode==='ai'||mode==='dual'?wantDevice:null;
    let tail='';
    if(mode==='ai')tail=':ai:'+wantDevice;
    else if(mode==='dual')tail=':'+wantDevice;
    // Pure AI never sends :local; the edition checkbox is disabled and ignored.
    const edition=pdf&&mode!=='ai'&&$('preferEdition').checked?':local':'';
    host.postMessage('begin|'+j.id+'|'+(pdf?'pdf:'+pages+edition:'png:')+tail);
    const transmit=async()=>{
      const size=327680;
      for(let i=0;i<source.size;i+=size){
        const bytes=new Uint8Array(await source.slice(i,i+size).arrayBuffer());
        if(job!==j||j.failed)return;
        if(!bytes.length)throw Error('文件读取中断，请检查原文件是否仍可打开。');
        if(pdf&&source.size>=8388608)phase('正在读取 PDF  ·  '+Math.floor(i*100/source.size)+'%',3*i/source.size);
        await new Promise(resolve=>{
          j.ack=resolve;
          host.postMessage('bytes|'+j.id+'|'+b64(bytes));
        });
        if(job!==j||j.failed)return;
      }
      phase('正在启动本地识谱');
      host.postMessage('finish|'+j.id);
    };
    transmit().catch(e=>{host.postMessage('cancel|'+j.id);j.reject(e)});
    await response;
 }

 function aiLog(rec,piece){
   const info=rec.ai||{},issues=Array.isArray(info.issues)?info.issues:[];
   let text=info.summary||rec.report||'纯 AI 读谱与校验记录。';
   if(rec.aiStatus==='review'&&issues.length>8)text+='\n'+issues.slice(8).map(x=>'• '+x.message).join('\n');
   if(issues.length&&rec.aiStatus==='review')text+='\n校验只报告问题，没有改写音符、拍号、时值或反复；此结果为需复核，不会自动演奏。';
   if(rec.aiStatus==='review')text+='\n可在「我的乐谱」点击这一条主动试听，试听不会改变需复核状态。';
   return text;
 }
 async function begin(file,prior){
   if(job)return;
   const start=Date.now(),id=String(lastId=Math.max(start,lastId+1));
   const j=job={id,buffers:[],ai:null,scanMode:null,requestedDevice:null};
   prepare();warning('');screen(true);
   if(!modal.open)modal.showModal();
   const fileLabel=file?.name||prior?.title||'乐谱';
   $('fileName').textContent=fileLabel;
   phase('正在打开乐谱');$('counter').textContent='仅在本机处理';
   watch=setInterval(()=>{$('counter').textContent='仅在本机处理  ·  已用时 '+Math.round((Date.now()-start)/1000)+' 秒'},1000);
   try{
      await loaded;
      if(job!==j)return;
      const title=prior?.title||fileLabel.replace(/\.[^/.]+$/,'').replace(/[\u0000-\u001f]/g,'').slice(0,160)||'未命名乐谱';
      let rec=prior;
      if(rec?.key&&!rec.cached){
        const response=new Promise((ok,fail)=>{j.resolve=ok;j.reject=fail});
        host.postMessage('read|'+j.id+'|'+rec.key);
        await response;
        rec.buffers=j.buffers;
      }
      if(!rec){
        if(!file.size)throw Error('这个文件是空的。');
        let ext=file.name.split('.').pop().toLowerCase();
        if(!file.name.includes('.')&&file.type.startsWith('image/'))ext='png';
        const format=({mid:'MIDI',midi:'MIDI',xml:'MusicXML',musicxml:'MusicXML',mxl:'MusicXML',png:'图片',jpg:'图片',jpeg:'图片',webp:'图片',bmp:'图片',pdf:'PDF'})[ext];
        if(typeof format!=='string')throw Error('请选择 PDF、PNG、JPG、WebP、BMP、MusicXML、MXL 或 MIDI 文件。');
        const scanned=['PDF','图片'].includes(format);
        const limit=format==='PDF'?512:scanned?128:32;
        if(file.size>limit*1024*1024)throw Error(format+' 文件大小为 '+(file.size/1048576).toFixed(1)+' MB，超过 '+limit+' MB 上限。请压缩文件或拆分后导入。');
        if(scanned){
          const pages=$('pageRange').value.trim().replace(/[–—~至]/g,'-').replace(/\s/g,'');
          const [a,b]=pages.split('-').map(Number);
          if(ext==='pdf'&&pages&&(!/^[1-9]\d{0,3}(?:-[1-9]\d{0,3})?$/.test(pages)||b<a))throw Error('请填一个页码或连续页码，例如 2-5。留空可识别全部页面。');
          await scan(j,file,ext,pages);
        }else{
          j.buffers.push(await file.arrayBuffer());
        }
        if(job!==j)return;
        rec={id,title:j.revised?'校订 · '+title:title,format,buffers:j.buffers,scan:scanned,skipped:!!j.skipped,revised:!!j.revised,embedded:!!j.embedded,report:j.report||'',
          scanMode:j.scanMode||null,requestedDevice:j.requestedDevice||null,device:null,ai:j.ai||null,aiStatus:null};
        if(rec.ai){rec.aiStatus=rec.ai.status==='playable'?'playable':'review';rec.device=(rec.ai.runtime?.devices||[]).length===1?rec.ai.runtime.devices[0]:null}
      }
      if(job!==j)return;
      phase('正在整理左右手和踏板',94);
      await new Promise(r=>setTimeout(r,25));
      const piece=rec.cached||await CadenzaFiles.parse(rec.buffers,rec.title,rec.format);
      if(job!==j)return;
      piece.id=rec.id;
      if(rec.onlineId){piece.composer=rec.composer;piece.onlineId=rec.onlineId}
      if(rec.suite){
        piece.sources=rec.sources;
        piece.movements.forEach((m,i)=>m.name=rec.names[i]);
        piece.score.sections=piece.movements.map(m=>({bar:m.bar+1,label:m.name.split(' · ').at(-1)}));
      }
      piece.revised=!!rec.revised;piece.embedded=!!rec.embedded;
      if(rec.scanMode)piece.scanMode=rec.scanMode;
      if(rec.aiStatus)piece.aiStatus=rec.aiStatus;
      rec.count=piece.score.bars.length;rec.bpm=piece.bpm;
      if(piece.repeatReport&&!prior)rec.report=(rec.report||'')+piece.repeatReport;
      rec.estimated=piece.estimated;rec.tempoName=piece.tempoName;
      phase('准备演奏',99);
      if(!prior){
        if(rec.scanMode==='ai'){
          rec.aiStatus=rec.ai?.status==='playable'?'playable':'review';
          rec.scanLog=aiLog(rec,piece);
        }else if(rec.scan&&!rec.revised){
           const details=[rec.embedded?'读取到 PDF 内嵌 MusicXML。':'按谱面自动识别。',rec.report||''];
           details.push(piece.defaultTempo?'未读到起速，用 96 BPM。':(piece.tempoName?piece.tempoName+'，':'')+(piece.estimated?'建议起速 ':'起速 ')+piece.bpm+' BPM。');
           const levels=piece.score.bars.map((m,i)=>m.dyn?(i+1)+' '+m.dyn:'').filter(Boolean);
           details.push(levels.length?'力度标记（小节） '+levels.slice(0,30).join('、')+(levels.length>30?' 等':'')+'。':'未读到明确的强弱符号。');
           rec.scanLog=details.join(' ');
        }
        rec.mono=rec.scan&&piece.singleStaff;
        rec.temp=!$('keepScore').checked;
        if(!rec.temp){try{await storage('put',rec)}catch{rec.temp=true}}
        shelf.set(rec.id,rec);
      }
      rec.cached=piece;list();
      if(job!==j)return;
      clearInterval(watch);screen(false);job=null;
      $('pageRange').value='';
      const needsReview=!prior&&rec.scanMode==='ai'&&rec.aiStatus!=='playable';
      const audition=!!prior&&rec.scanMode==='ai'&&rec.aiStatus==='review';
      publish(rec,piece,needsReview?'review':audition?'audition':'playable');
      if(needsReview){
        const count=rec.ai?.issues?.length||0;
        warning(rec.report||rec.scanLog||'纯 AI 校验发现需要确认的位置，需复核，未自动演奏。','review');
        if(!modal.open)modal.showModal();
        toast('需复核，未自动演奏'+(count?' · '+count+' 处需确认':'')+'。页与小节定位见校验记录；可在「我的乐谱」主动试听。',8500);
        return;
      }
      warning('');
      modal.close();
      await play(piece);
      const status=[rec.count+' 小节',piece.notes.length+' 个音'];
      if(rec.scanMode==='ai')status.unshift('纯 AI 离线识谱 · '+deviceSummary(rec)+(audition?' · 主动试听（仍需复核）':''));
      if(rec.embedded)status.unshift('PDF 内嵌 MusicXML');
      if(rec.revised)status.unshift(rec.key?'本机校订谱':'已匹配本机校订谱');
      if(piece.tempoName)status.push(piece.tempoName+' · '+(piece.estimated?'建议 ':rec.revised?'起速 ':'')+piece.bpm+' BPM');
      if(rec.scanMode==='ai'){
        if(rec.ai?.runtime?.fallbacks)status.push((rec.ai.runtime.fallbacks)+' 页显卡不可用，已用同一模型 CPU 重试');
        if(rec.report)status.push('校验记录见「我的乐谱」');
      }else if(rec.report)status.push(rec.report.length>82?'已完成复核，详情见「我的乐谱」':rec.report);
      if(rec.scan&&piece.singleStaff)status.push('只识别到单行谱，请核对左右手');
      if(piece.repeatReport?.includes('安全范围'))status.push('反复异常，按原谱顺序弹奏一次');
      if(rec.skipped)status.push('部分谱页可能缺失');
      if(piece.missed)status.push('已略过 '+piece.missed+' 个超出音域的音');
      if(piece.defaultTempo)status.push(rec.scanMode==='ai'?'未读到谱面速度，按界面默认 96 BPM':'未读到速度，采用 96 BPM');
      else if(rec.scan&&!piece.tempoName)status.push(piece.bpm+' BPM');
      if(piece.compact)status.push('密集段落的跟谱有简化');
      if(rec.suite)status.unshift(rec.temp?'全曲连播 · 部分乐章仅本次可用':'全曲连播 · 各乐章已存入我的乐谱');
      else if(rec.onlineId)status.unshift(rec.temp?'存储不可用，仅本次演奏，请另存 MIDI':'在线曲库 · 已存入我的乐谱');
      else if(rec.temp&&$('keepScore').checked)status.push('存储不足，仅本次保留');
      toast(status.join('  ·  '),rec.report?9200:rec.mono||rec.skipped?6800:4500);
   }catch(e){
      if(j.cancelled||job!==j&&job!==null)return;
      if(job===null&&e.message==='已取消')return;
      clearInterval(watch);job=null;screen(false);
      if(!modal.open)modal.showModal();
      const msg=e.message||'';
      const text=/[\u4e00-\u9fff]/.test(msg)?msg:'无法解析这份乐谱。请检查文件是否完整，或尝试另一张清晰的谱页。';
      warning(text,'error');
      try{window.cadenzaLastImport={status:'error',message:text,scanMode:j.scanMode||null,requestedDevice:j.requestedDevice||null,aiStatus:j.ai?.status||null}}catch{}
   }
 }
};
