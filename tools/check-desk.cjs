'use strict';
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {launchOptions}=require('./browser.cjs');
const target=pathToFileURL(path.resolve(process.argv[2]||path.join(__dirname,'../dist/Cadenza-Offline-Piano-v1.1.html'))).href;
(async()=>{
const browser=await chromium.launch(launchOptions());
try{
 const p=await browser.newPage({viewport:{width:1440,height:900},offline:true});
 p.setDefaultTimeout(9000);
 const errors=[];
 p.on('request',r=>{if(/^(?:https?|wss?):/.test(r.url()))errors.push(r.url())});
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))});
 const click=s=>p.locator(s).click(),text=s=>p.locator(s).textContent(),selected=()=>text('.barIndex.isCurrent');
 const wait=t=>p.waitForTimeout(t),idle=async()=>{assert(await p.isHidden('#transport'));assert.equal(await p.locator('.key.active,.key.ringing').count(),0)};
 const jump=t=>p.locator('#seek').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'))},t);
 await p.goto(target,{timeout:60000});await p.waitForSelector('#loading',{state:'hidden',timeout:50000});await p.waitForSelector('#viewer canvas');
 await p.evaluate(()=>{
   const old=PianoAudio.prototype.noteOn,hit=PianoAudio.prototype.strike;
   window.fired=[];window.voices=[];
   PianoAudio.prototype.noteOn=function(n,v){fired.push([n,performance.now()]);return old.call(this,n,v)};
   PianoAudio.prototype.strike=function(v,b){const res=hit.call(this,v,b);if(v.source)voices.push(v.midi);return res};
 });
 await click('#feature');await wait(120);
 console.log('Opened',await text('#pieceHeading'));
 assert.equal(await p.locator('#piecePick option').count(),15);
 assert.equal(await selected(),'1');assert.equal(await p.locator('.system').count(),2);
 await click('#pageNext');assert.equal(await selected(),'9');
 await p.selectOption('#part','40');
 assert.equal(await selected(),'41');await click('[data-measure="42"]');assert.equal(await selected(),'42');
 await click('#playScore');await wait(260);
 assert.equal(await selected(),'42');assert(await p.locator('.sounding').count()>0);
 await click('#pause');await click('[data-measure="44"]');assert.equal(await selected(),'44');
 await p.selectOption('#rate','.5');await click('#pause');
 const speed=await p.evaluate(async()=>{
   const s=document.querySelector('#seek'),t0=performance.now(),t=+s.value;
   await new Promise(r=>setTimeout(r,550));return 1000*(+s.value-t)/(performance.now()-t0);
 });
 console.log('Half speed',speed);assert(Math.abs(speed-.5)<.13);
 await click('#pageNext');assert.equal(await p.locator('#follow').getAttribute('aria-pressed'),'false');
 await wait(180);await click('#follow');assert.equal(await selected(),'44');
 await click('#scoreToggle');assert(await p.isVisible('#viewer canvas'));assert(await p.isVisible('#transport'));
 await click('#scoreToggle');assert(await p.isVisible('#stand'));
 await p.keyboard.down('q');assert(await p.locator('[data-midi="60"].active').count()>0);await p.keyboard.up('q');
 await click('#stop');await idle();await p.selectOption('#rate','1');
 await click('#demo');await click('#sonata');assert.equal(await p.locator('#tracks button').count(),3);
 await click('#playall');await wait(590);assert.equal(await selected(),'1');
 const starts=await p.evaluate(()=>window.PIANO_SONATA.map(x=>[x.duration,x.score.bars[8].start,x.title]));
 console.log(starts);
 for(let i=0;i<3;i++){
   await p.waitForFunction(t=>document.querySelector('#transport strong').textContent===t,starts[i][2]);
   await wait(350);assert.equal(await p.inputValue('#piecePick'),String(i));
   await p.evaluate(()=>{fired.length=0;voices.length=0});
   await jump(starts[i][1]-.32);await wait(820);
   assert.equal(await selected(),'9');assert(await p.locator('.sounding').count()>0);
   const ok=await p.evaluate(([i,t])=>{
      const want=PIANO_SONATA[i].notes.filter(n=>n[0]>=t-.01&&n[0]<t+.22).map(n=>n[1]);
      return {want,voices,fired:fired.map(x=>x[0])};
   },[i,starts[i][1]]);
   console.log('Page turn',i,ok);
   assert(ok.want.every(n=>ok.voices.includes(n)&&ok.fired.includes(n)));
   await jump(starts[i][0]-.22);
 }
 await p.waitForSelector('#transport',{state:'hidden'});await idle();
 for(const [width,height] of [[1440,900],[375,667]]){
   await p.setViewportSize({width,height});await wait(160);
   const totals=await p.evaluate(()=>{
     const doc=document;
     const select=doc.querySelector('#piecePick'), next=doc.querySelector('#pageNext');
     const scores=[...PIANO_SONATA.map(p=>p.score),...PIANO_EDITIONS];
     const data={pages:0,bars:0,missing:[],issues:[]};
     for(let s=0;s<scores.length;s++){
       select.value=s;select.dispatchEvent(new Event('change'));
       const bars=scores[s].bars;
       let num=0,guard=0;
       do{
          if(guard++)next.click();
          data.pages++;
          for(const svg of doc.querySelectorAll('.system svg')){
            const vb=svg.viewBox.baseVal, bounds=svg.getBoundingClientRect();
            if(bounds.height<1||bounds.width<1||vb.width<=0||vb.height<=0)data.issues.push([s,num,'empty svg']);
            for(const [j,rect] of [...svg.querySelectorAll('rect.hitBar')].entries()){
                const n=+rect.dataset.measure;
                if(n!==num+1||+rect.getAttribute('width')<=1||rect.getBoundingClientRect().height<1)data.issues.push([s,n,'bad bar']);
                const bar=bars[n-1];
                for(const [v,times] of [bar.rt,bar.lt].entries()){
                   const k=svg.querySelectorAll('g.abcjs-note.abcjs-v'+v+'.abcjs-m'+j+',g.abcjs-rest.abcjs-v'+v+'.abcjs-m'+j).length;
                   if(k!==times.length)data.missing.push([s,n,v,k,times.length]);
                }
                num=n;data.bars++;
            }
          }
       }while(!next.disabled&&guard<300);
       if(num!==bars.length)data.issues.push([s,num,bars.length]);
     }
     return data;
   });
   console.log(width,totals);
   assert.equal(totals.bars,1157);assert.equal(totals.missing.length,0);assert.equal(totals.issues.length,0);
 }
 await p.selectOption('#piecePick','3');await click('#playScore');await wait(550);assert.equal(await text('#kind'),'演奏参考谱');
 assert(await p.locator('.sounding').count()>0);await click('#stop');await idle();
 assert.deepEqual(errors,[]);console.log('Music desk, piano, sonata queue, offline scores all OK');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
