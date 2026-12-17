const {chromium}=require('playwright-core');
const {pathToFileURL}=require('url'),path=require('path'),assert=require('assert/strict');
const {launchOptions}=require('./browser.cjs');
const target=pathToFileURL(path.resolve(process.argv[2]||path.join(__dirname,'../dist/Cadenza-Offline-Piano-v1.1.html'))).href;
(async()=>{
const browser=await chromium.launch(launchOptions());
try{
const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
const errors=[], external=[];
page.on('pageerror',e=>{errors.push(String(e));console.error(e)});
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}});
page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())});
await page.goto(target);
await page.waitForSelector('#loading',{state:'hidden'});
await page.waitForSelector('canvas');
const k=page.keyboard,m=page.mouse,wait=ms=>page.waitForTimeout(ms);
const active=()=>page.evaluate(()=>[...document.querySelectorAll('.active')].map(e=>+e.dataset.midi).sort((a,b)=>a-b));
assert.equal(await page.locator('.white').count(),52);assert.equal(await page.locator('.black').count(),36);
await page.evaluate(()=>{
  const orig=PianoAudio.prototype.noteOn;
  window.testNotes=[];
  PianoAudio.prototype.noteOn=function(n,v){window.instrumentAudio=this;testNotes.push([n,v]);orig.call(this,n,v)};
});
await k.down('q');await k.down('e');await k.down('t');assert.deepEqual(await active(),[60,64,67]);
await k.down('Space');await k.up('q');await k.up('t');await k.up('e');
assert.equal(await page.locator('.ringing').count(),3);
await k.up('Space');
assert.equal(await page.locator('.ringing').count(),0);
await k.down('q');await k.down('/');await k.up('q');await k.press('e');
assert.equal(await page.locator('.ringing').count(),1);
assert.deepEqual(await page.evaluate(()=>[...instrumentAudio.held.keys()]),[60]);
await k.up('/');assert.equal(await page.locator('.ringing').count(),0);
await k.down(';');await k.press('q');await k.up(';');assert.ok(await page.evaluate(()=>testNotes.at(-1)[1]<.4));
await k.down('Shift');await k.down(',');assert.deepEqual(await active(),[21]);await k.up('Shift');await k.up(',');assert.deepEqual(await active(),[]);
await k.down('Shift');await k.down("'");assert.deepEqual(await active(),[108]);await k.up("'");await k.up('Shift');
await k.press('Escape');
console.log('Both extremes, chord, three pedals and key-up order OK');
const all=await page.evaluate(()=>{
  const list=[];
  const run=(type,code,shiftKey=false)=>window.dispatchEvent(new KeyboardEvent(type,{code,shiftKey,bubbles:true,cancelable:true}));
  const codes=['Backquote','Minus','Quote','Comma','Period','Equal','BracketLeft','BracketRight',...Array.from('0123456789',i=>'Digit'+i),...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',x=>'Key'+x)];
  for(const shift of [false,true]){
    if(shift)run('keydown','ShiftLeft',true);
    for(const code of codes){
      const len=testNotes.length;
      run('keydown',code,shift);const el=document.querySelector('.active');
      if(el&&testNotes.length===len+1&&testNotes.at(-1)[0]===+el.dataset.midi)list.push(+el.dataset.midi);
      run('keyup',code,shift);
    }
    if(shift)run('keyup','ShiftLeft');
  }
  run('keydown','Escape');
  return list.sort((a,b)=>a-b);
});
assert.deepEqual(all,Array.from({length:88},(_,i)=>i+21));
console.log('All 88 hardware key mappings match the on-screen keys and sampler');
await page.screenshot({path:path.join(__dirname,'ready.png')});
await m.move(652,854);await m.down();assert.deepEqual(await active(),[60]);await m.move(704,853);assert.deepEqual(await active(),[64]);await m.up();
await m.move(663,741);await m.down();assert.deepEqual(await active(),[61]);await m.up();
await m.move(668,381);await m.down();console.log('Picked 3D key', await active());await m.up();
await page.click('#lid');await wait(2000);await page.screenshot({path:path.join(__dirname,'closed.png')});
assert.equal(await page.locator('#lid').getAttribute('aria-pressed'),'false');
await page.click('#lid');
await m.move(994,341);await m.down();await m.move(1048,419,{steps:3});await m.up();await wait(1600);await page.screenshot({path:path.join(__dirname,'rotated.png')});
await page.click('#reset');await page.click('#mapping');
assert.equal(await page.locator('#bindings button').count(),88);
await page.click('#bindings button[data-midi="60"]');await k.press('z');await page.click('#save');await k.down('z');assert.deepEqual(await active(),[60]);await k.up('z');
await page.reload();await page.waitForSelector('#loading',{state:'hidden'});await k.down('q');assert.deepEqual(await active(),[48]);await k.up('q');
await page.click('#mapping');await page.click('#restore');await page.click('#save');await k.down('q');assert.deepEqual(await active(),[60]);await k.up('q');
console.log('Mapping edit, persistence and reset OK');
await page.click('#demo');await page.click('#tracks button:first-child');await wait(1100);await page.click('#pause');await wait(300);
assert.deepEqual(await active(),[]);await page.click('#pause');await wait(500);
await page.click('#stop');assert.deepEqual(await active(),[]);assert.equal(await page.locator('#transport').isVisible(),false);
await page.click('[data-label=note]');assert.equal(await page.locator('.middle .symbol').textContent(),'C4');
await page.click('[data-label=off]');assert.equal(await page.locator('.middle .symbol').textContent(),'');
await page.click('#help');await k.press('Escape');assert.equal(await page.locator('#guide').isVisible(),false);
assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
console.log('Demo, labels, dialogs, no errors, no network requests OK');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
