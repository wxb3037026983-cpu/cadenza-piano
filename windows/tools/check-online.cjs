'use strict';
// Runs on-built-file, fully offline. A small bridge double supplies a previously
// verified local MIDI, stalls, or corrupts it on demand. Real HTTPS is exercised
// by CheckPlayer.exe --library on Windows.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core');
const source=process.argv[2],dir=process.argv[3];
if(!source||!dir)throw Error('Usage: node tools/check-online.cjs <Cadenza.html> <MIDI fixtures>');
const catalog=require('../catalog/scores.json');
const exe=[process.env.CADENZA_BROWSER,'C:/Program Files/Google/Chrome/Application/chrome.exe',
 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p=>p&&fs.existsSync(p));
const url=pathToFileURL(path.resolve(source)).href;
const getFile=n=>path.resolve(dir,n+'.mid');
const data=n=>fs.readFileSync(getFile(n)).toString('base64');
(async()=>{
 const browser=await chromium.launch({executablePath:exe,headless:true,args:['--mute-audio','--disable-background-networking','--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({offline:true,viewport:{width:1200,height:814}});
  const p=await context.newPage();
  p.setDefaultTimeout(7000);
  const errors=[],traffic=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))traffic.push(r.url())});
  await p.exposeFunction('readFixture',data);
  await p.addInitScript(()=>{
    const bus=new EventTarget();
    window.chrome.webview=bus;window.requests=[];window.mode='normal';
    bus.postMessage=async msg=>{
      const [op,id,key]=msg.split('|');
      if(op!=='getScore')return;
      const mode=window.mode;
      window.requests.push(+key);
      if(mode==='hang')return;
      const send=data=>bus.dispatchEvent(new MessageEvent('message',{data}));
      if(mode==='fail'){send('scoreError|'+id+'|测试连接中断');return}
      const b64=await window.readFixture(key);
      const deliver=()=>send('scoreData|'+id+'|'+(mode==='corrupt'?b64.slice(0,50)+'XX'+b64.slice(52):b64));
      if(mode==='late')window.deliverLate=deliver;
      else deliver();
    };
  });
  const click=s=>p.locator(s).click(),count=s=>p.locator(s).count(),read=s=>p.locator(s).innerText();
  const open=async()=>{await click('#showLibrary');await p.waitForSelector('#online[open]')};
  const query=async s=>p.fill('#scoreQuery',s);
  const ready=async()=>p.waitForSelector('#loading',{state:'hidden',timeout:22000});
  const idle=async()=>p.waitForSelector('#scoreProgress',{state:'hidden'});
  const mode=async v=>p.evaluate(v=>window.mode=v,v);
  const requests=()=>p.evaluate(()=>window.requests);
  const lateResponse=async()=>{
    await p.waitForFunction(()=>!!window.deliverLate);
    await p.evaluate(()=>{window.deliverLate();window.deliverLate=null});
  };
  await p.goto(url);await ready();await p.keyboard.press('Control+k');await p.waitForSelector('#online[open]');
  assert.equal(await count('.scoreRow'),catalog.length);
  for(const [q,id]of [['悲怆第二乐章',295],['贝多芬悲怆',295],['革命',743],['Pathétique',295],['Chopin Op.10 No.12',743],['K.457',356],['Schubert',1193],['车尔尼 840',2146],['xiaoBANG',743],['op10-12',743]]){
    await query(q);assert(await count('#libItem'+id),q);
  }
  for(const [q,id]of [['月光奏鸣曲',100141],['贝多芬月光奏鸣曲第三乐章',100143],['月光2',100142],
      ['贝多芬 第十四号钢琴奏鸣曲',100141],['第14号奏鸣曲',100141],['Beethoven Moonlight',100141],
      ['Op. 27 No. 2',100142],['Op27-2',100143],['yueguangzoumingqu',100141],
      ['德彪西 月光',1778],['野蜂飞舞',200014],['爱之梦',200013]]){
    await query(q);assert(await count('#libItem'+id),q);
  }
  await query('月光奏鸣曲');assert.equal(await count('.scoreRow'),3);
  assert(await p.isVisible('#playSuite'));await click('#showSource');
  assert.match(await read('#sourceText'),/Durand.*1915/);await click('#showSource');
  await query('月光');assert(await count('#libItem1778'));
  await click('#libItem1778');assert(!(await p.isVisible('#playSuite')));
  for(const q of ['土耳其进行曲','肖邦 降E大调夜曲','BWV846','Gymnopédie']){
    await query(q);assert(await p.isVisible('#classicMatch'),q);
  }
  await click('[data-scope="featured"]');
  assert.equal(await count('.scoreRow'),catalog.filter(t=>t.featured).length);
  await click('[data-scope="all"]');
  await query('不存在的曲名');assert(await p.isVisible('#noScores'));await click('#resetLibrary');
  await p.selectOption('#composerFilter','肖邦');await p.selectOption('#genreFilter','练习曲');
  assert.equal(await count('.scoreRow'),catalog.filter(t=>t.composer==='肖邦'&&t.category==='练习曲').length);
  await p.selectOption('#librarySort','short');
  const sorted=await p.locator('.scoreRow').evaluateAll(rows=>rows.map(r=>+r.dataset.id));
  const times=sorted.map(i=>catalog.find(t=>t.id===i).duration);
  assert.deepEqual(times,times.slice().sort((a,b)=>a-b));
  await click('[data-scope="all"]');await p.selectOption('#librarySort','picks');
  await query('悲怆');await p.keyboard.press('ArrowDown');await p.keyboard.press('ArrowDown');
  assert.equal(await read('#onlineName'),'悲怆奏鸣曲 · 第 1 乐章');
  await p.keyboard.press('Home');await click('#starScore');await click('[data-scope="stars"]');
  assert.equal(await count('.scoreRow'),1);await click('#showSource');
  assert((await read('#sourceText')).includes('1908'));await click('#showSource');
  assert.deepEqual(await requests(),[]);assert.equal(await count('.key.active'),0);
  console.log('PASS local search, categories, keyboard, favorites, source and no traffic');
  await mode('fail');await click('#saveScore');await idle();
  assert.match(await read('#onlineStatus'),/连接中断/);
  await mode('corrupt');await click('#saveScore');await idle();assert.match(await read('#onlineStatus'),/校验/);
  await mode('late');await click('#saveScore');await click('#stopScore');
  await mode('hang');await click('#saveScore');await lateResponse();
  assert(await p.isVisible('#scoreProgress'));await p.keyboard.press('Escape');await idle();
  assert.equal(await read('#localCount'),'0');assert.equal(await count('.shelfItem'),0);
  console.log('PASS invalid file, error, cancel, late response');
  await mode('normal');await click('#getScore');await p.waitForSelector('#transport');
  await p.waitForFunction(()=>Number(document.querySelector('#seek').value)>.5);
  assert.equal(await p.evaluate(()=>window.cadenzaLastImport.id),'mutopia-295');
  await open();await click('[data-scope="all"]');await click('#libItem1777');await click('#saveScore');await idle();
  assert.equal(await read('#localCount'),'2');assert(await p.isVisible('#transport'));
  assert.match(await read('#transport strong'),/悲怆/);
  await click('#closeLibrary');await click('#stop');
  await p.reload();await ready();await mode('fail');
  await click('#demo');await click('#discoverMore');await p.waitForSelector('#online[open]');
  assert.equal(await read('#localCount'),'2');assert.equal(await read('#starCount'),'1');
  await click('[data-scope="saved"]');await click('#libItem1777');await click('#getScore');await p.waitForSelector('#transport');
  await click('#scoreToggle');await p.waitForSelector('#systems .hitBar');
  assert.match(await read('#pieceHeading'),/阿拉伯/);assert.deepEqual(await requests(),[]);
  await click('#stop');await click('#showImport');
  assert.equal(await count('.shelfItem'),2);await click('#importOnline');await p.waitForSelector('#online[open]');
  await click('#closeLibrary');await click('#showImport');
  const remove=p.locator('.shelfItem').filter({hasText:'阿拉伯'}).locator('button[aria-label^="移除"]');
  await remove.click();await remove.click();await p.waitForFunction(()=>document.querySelectorAll('.shelfItem').length===1);
  await click('#closeImport');await open();await click('[data-scope="saved"]');
  assert.equal(await count('.scoreRow'),1);assert.equal(await read('#localCount'),'1');
  assert.deepEqual(await requests(),[]);
  console.log('PASS autoplay, download only, persistent replay, shelf deletion and deduplication');
  await click('#forgetScore');assert.equal(await read('#localCount'),'1');
  await click('#forgetScore');await idle();assert.equal(await read('#localCount'),'0');
  assert.equal(await read('#starCount'),'1');assert(await p.isVisible('#noScores'));
  await click('#fromComputer');assert(await p.isVisible('#uploads'));await click('#closeImport');
  await open();await click('[data-scope="all"]');
  console.log('PASS double confirmation, favorites survive deletion, local import fallback');
  for(const [width,height] of [[1450,900],[1110,700],[975,702],[855,620],[770,624],[716,590],[620,550],[435,780],[375,667],[320,540],[740,390]]){
    await p.setViewportSize({width,height});
    const ok=await p.evaluate(()=>{
      const r=sel=>document.querySelector(sel).getBoundingClientRect();
      return r('nav').left>=r('.wordmark').right&&r('nav').right<=innerWidth+1&&
       r('#online').top>=-1&&r('#online').bottom<=innerHeight+1&&
       ['#online','.onlineGrid','#scoreDetails','.libFilters','.libControls','#scoreButtons'].every(s=>{
         const el=document.querySelector(s);return el.scrollWidth<=el.clientWidth+1
       })&&r('#scoreResults').height>=40;
    });
    assert(ok,'layout '+width);
  }
  console.log('PASS 11 viewport sizes');
  await p.setViewportSize({width:1240,height:826});
  await query('土耳其进行曲');await click('#classicMatch');
  await p.waitForSelector('#transport');assert.match(await read('#transport strong'),/土耳其/);await click('#stop');
  await open();await query('月光奏鸣曲');await mode('normal');
  await click('#getScore');await p.waitForSelector('#transport');
  assert.equal(await p.evaluate(()=>window.cadenzaLastImport.id),'cadenza-100141');
  await click('#stop');await open();await mode('fail');await click('#playSuite');await idle();
  assert.match(await read('#onlineStatus'),/第 2 乐章未完成/);assert.equal(await read('#localCount'),'1');
  await mode('late');await click('#playSuite');await click('#stopScore');await idle();
  await lateResponse();assert.match(await read('#onlineStatus'),/已取消连播/);
  assert.equal(await read('#localCount'),'1');
  await mode('normal');await click('#playSuite');await p.waitForSelector('#transport');
  const combined=await p.evaluate(()=>window.cadenzaLastImport);
  assert.equal(combined.id,'suite-beeth-14');assert.equal(combined.notes,8571);assert.equal(combined.count,474);
  assert.deepEqual(await requests(),[100141,100142,100142,100142,100143]);
  await click('#pause');await click('#next');assert.match(await read('#transport strong'),/第 2 乐章/);
  assert(+await p.inputValue('#seek')>318);assert.equal(await p.inputValue('#bpm'),'168');
  await click('#next');assert.match(await read('#transport strong'),/第 3 乐章/);
  assert(+await p.inputValue('#seek')>468);assert.equal(await p.inputValue('#bpm'),'158');
  await p.fill('#bpm','79');await p.locator('#bpm').focus();await p.keyboard.press('Enter');
  await click('#previous');assert.match(await read('#transport strong'),/第 2 乐章/);
  assert.equal(await p.inputValue('#bpm'),'84');
  await click('#stop');await p.reload();await ready();await open();await mode('fail');
  await query('月光奏鸣曲第三乐章');assert.equal(await count('.scoreRow'),1);
  assert.equal(await read('#localCount'),'3');assert.match(await read('#playSuite'),/全曲连播/);
  await click('#playSuite');await p.waitForSelector('#transport');
  assert.match(await read('#transport strong'),/第 1 乐章/);assert.deepEqual(await requests(),[]);
  await click('#stop');await open();await click('[data-scope="saved"]');
  while(await count('.scoreRow')){
    await click('#forgetScore');await click('#forgetScore');await idle();
  }
  assert.equal(await read('#localCount'),'0');await click('[data-scope="all"]');
  console.log('PASS built-in search, Moonlight, interrupted download, retry, movements and offline replay');
  if(process.argv.includes('--all')){
    await mode('normal');
    for(const item of catalog){
      await p.evaluate(n=>{document.getElementById('libItem'+n).click();document.getElementById('saveScore').click()},item.id);
      await idle();assert.match(await read('#onlineStatus'),/已添加/,String(item.id));
    }
    assert.equal(+await read('#localCount'),catalog.length);
    await p.reload();await ready();await open();await click('[data-scope="saved"]');
    assert.equal(await count('.scoreRow'),catalog.length);
    assert.deepEqual(await requests(),[]);
    console.log('PASS every item imported and restored',catalog.length);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(traffic,[]);
  await context.close();
  const standalone=await browser.newPage({offline:true});
  standalone.on('pageerror',e=>errors.push(e.message));
  await standalone.goto(url);
  await standalone.waitForSelector('#loading',{state:'hidden',timeout:22000});
  await standalone.click('#showLibrary');await standalone.waitForSelector('#online[open]');
  assert.match(await standalone.innerText('#getScore'),/下载 MIDI/);
  await standalone.click('#libItem295');
  await standalone.setInputFiles('#pickMidi',getFile(1777));
  await standalone.waitForFunction(()=>document.getElementById('onlineStatus').dataset.kind==='warn');
  assert.equal(await standalone.locator('.shelfItem').count(),0);
  await standalone.setInputFiles('#pickMidi',getFile(295));
  await standalone.waitForSelector('#transport');
  assert.equal(await standalone.evaluate(()=>window.cadenzaLastImport.id),'mutopia-295');
  await standalone.close();
  const limited=await browser.newPage({offline:true});
  limited.on('pageerror',e=>errors.push(e.message));
  await limited.addInitScript(()=>Object.defineProperty(window,'indexedDB',{get(){throw Error('storage disabled')}}));
  await limited.goto(url);
  await limited.waitForSelector('#loading',{state:'hidden',timeout:22000});
  await limited.click('#showLibrary');await limited.waitForSelector('#online[open]');
  await limited.click('#libItem295');
  await limited.setInputFiles('#pickMidi',getFile(295));await limited.waitForSelector('#transport');
  await limited.click('#showLibrary');await limited.waitForSelector('#online[open]');
  assert.match(await limited.innerText('#onlineStatus'),/仅本次/);
  assert.equal(await limited.innerText('#localCount'),'0');
  assert.deepEqual(errors,[]);
  console.log('PASS browser import fallback and storage failure');
  await limited.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(String(e.stack).slice(0,1000));process.exitCode=1});
