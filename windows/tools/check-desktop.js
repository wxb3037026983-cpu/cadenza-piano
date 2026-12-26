(async()=>{
'use strict';
const result=window.libraryTest={offline:window.testOffline,steps:[],errors:[]};
const $=id=>document.getElementById(id);
const delay=ms=>new Promise(done=>setTimeout(done,ms));
const assert=(value,name)=>{if(!value)throw Error(name);result.steps.push(name)};
const wait=async(fn,name,ms=8000)=>{
 const t=Date.now();
 while(!fn()){
  if(Date.now()-t>ms)throw Error(name+' '+$('onlineStatus')?.textContent+' '+$('fileProblem')?.textContent);
  await delay(80);
 }
};
const capture=async name=>{
 await delay(270);window.takeLibraryShot=name;
 await wait(()=>!window.takeLibraryShot,'capture');
};
const click=id=>$(id).click();
const open=async()=>{click('showLibrary');await wait(()=>$('online').open,'open catalog')};
window.addEventListener('error',e=>result.errors.push(e.message));
window.addEventListener('unhandledrejection',e=>result.errors.push(String(e.reason)));
try{
 await wait(()=>$('loading').hidden&&!!window.CadenzaFiles,'load',30000);
 let hits=[],signal=0,ctx;
 const strike=PianoAudio.prototype.strike;
 PianoAudio.prototype.strike=function(v,b){
   strike.call(this,v,b);
   if(v.source)hits.push(v.midi);
   if(!ctx){
     ctx=this.ctx;
     const analyser=ctx.createAnalyser();this.input.connect(analyser);
     const a=new Float32Array(analyser.fftSize);
     setInterval(()=>{analyser.getFloatTimeDomainData(a);signal=Math.max(signal,...a.map(Math.abs))},35);
   }
 };
 await open();
 assert(document.querySelectorAll('.scoreRow').length===JSON.parse($('onlineIndex').textContent).length,'catalog');
 if(!testOffline){
   assert($('localCount').textContent==='0','new profile');
   await capture('catalog');
   click('libItem1777');click('starScore');click('saveScore');
   await wait(()=>$('scoreProgress').hidden,'download only',33500);
   assert($('localCount').textContent==='1'&&$('transport').hidden,'saved without playing');
   click('saveScore');await delay(400);
   click('libItem295');click('getScore');
 }else{
   assert($('localCount').textContent==='5'&&$('starCount').textContent==='1','persisted downloads and favorites');
   document.querySelector('[data-scope="saved"]').click();
   await capture('saved');
   assert(document.querySelectorAll('.scoreRow').length===5,'saved filter');
   click('libItem295');click('getScore');
 }
 await wait(()=>$('online').open===false&&!$('transport').hidden,'start play',34500);
 await wait(()=>hits.length>0&&signal>.0001&&Number($('seek').value)>.24,'first sound');
 assert(window.cadenzaLastImport?.status==='playable'&&window.cadenzaLastImport?.id==='mutopia-295','correct selected track');
 await wait(()=>hits.length>=3,'play notes');
 click('scoreToggle');
 await wait(()=>$('systems').querySelectorAll('svg .hitBar').length>0,'score drawn');
 assert($('pieceHeading').textContent.includes('悲怆'),'score title');
 await capture('playing');
 assert(document.querySelectorAll('.hitBar').length>0,'interactive bars');
 click('pause');
 const start=Number($('seek').value);await delay(350);
 assert(Math.abs(Number($('seek').value)-start)<.05,'pause');
 click('pause');await wait(()=>Number($('seek').value)>start+.08,'resume');
 result.firstNoteCount=hits.length;result.signal=signal;
 click('stop');click('showImport');
 await wait(()=>document.querySelectorAll('.shelfListen').length===(testOffline?5:2),'shelf');
 const row=[...document.querySelectorAll('.shelfListen')].find(b=>b.textContent.includes('阿拉伯'));
 assert(row,'saved MIDI in my scores');
 hits=[];row.click();
 await wait(()=>window.cadenzaLastImport?.id==='mutopia-1777'&&hits.length>0,'second track');
 assert(!$('transport').hidden,'replay via my scores');
 await open();
 assert(+$('localCount').textContent===(testOffline?5:2),'no duplicates');
 click('closeLibrary');click('stop');
 hits=[];signal=0;
 await open();
 document.querySelector('[data-scope="all"]').click();
 $('scoreQuery').value='月光奏鸣曲';$('scoreQuery').dispatchEvent(new Event('input'));
 assert(document.querySelectorAll('.scoreRow').length===3&&!$('playSuite').hidden,'all Moonlight movements');
 await capture('moonlight');
 click('playSuite');
 await wait(()=>window.cadenzaLastImport?.id==='suite-beeth-14'&&!$('transport').hidden,'complete sonata',42000);
 assert(window.cadenzaLastImport.count===474&&window.cadenzaLastImport.notes===8571,'correct combined sonata');
 await wait(()=>hits.length>=4&&signal>.0001,'Moonlight signal');
 if(!$('systems').getClientRects().length)click('scoreToggle');
 await wait(()=>$('systems').querySelectorAll('svg .hitBar').length>0,'Moonlight score');
 assert($('pieceHeading').textContent.includes('月光'),'Moonlight heading');
 await capture('adagio');
 for(const num of [2,3]){
   hits=[];signal=0;click('next');
   await wait(()=>$('transport').querySelector('strong').textContent.includes('第 '+num+' 乐章')&&hits.length>=4&&signal>.0001,'movement '+num);
   assert(Number($('seek').value)>(num===2?318:468),'transition '+num);
   assert(+$('bpm').value===(num===2?168:158),'movement BPM '+num);
   result['movement'+num]=[hits.length,signal,$('tempo').textContent];
 }
 await capture('presto');
 click('previous');
 assert($('transport').querySelector('strong').textContent.includes('第 2 乐章'),'previous movement');
 click('stop');await open();
 assert($('localCount').textContent==='5','suite saved once per movement');
 click('closeLibrary');
 assert(!result.errors.length,'no page errors');result.ok=true;
}catch(e){result.error=String(e)+' '+e.stack;result.hint=$('onlineStatus')?.textContent;result.ok=false}
})();
