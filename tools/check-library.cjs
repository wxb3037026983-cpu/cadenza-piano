'use strict';
// node tools/check-library.cjs [path/to/local.html]
// Tests run in an isolated offline context, with the system speakers muted.
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const assert=require('node:assert/strict');
const {launchOptions}=require('./browser.cjs');
const target=pathToFileURL(process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(__dirname,'../dist/Cadenza-Offline-Piano-v1.1.html')).href;

async function run(){
  const browser=await chromium.launch(launchOptions());
  const errors=[],external=[];
  try {
    const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
    page.setDefaultTimeout(15000);
    page.on('pageerror',e=>{errors.push(String(e));console.error(e)});
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}});
    page.on('request',r=>{if(/^https?:|^wss?:/.test(r.url()))external.push(r.url())});
    const loc=s=>page.locator(s),click=s=>loc(s).click();
    const shot=label=>page.screenshot({path:path.join(__dirname,'library-'+label+'.png')});
    const seek=loc('#seek'), panel=loc('#transport'), rows=loc('#tracks button');
    const title=loc('#transport strong');
    const assertInside=async selector=>{
      const r=await loc(selector).boundingBox(), v=page.viewportSize();
      assert(r&&r.width>1&&r.height>1&&r.x>=-.5&&r.y>=-.5&&r.x+r.width<=v.width+.5&&r.y+r.height<=v.height+.5,
        selector+' outside '+JSON.stringify(v)+' '+JSON.stringify(r));
    };
    const assertIdle=async()=>{
      const state=await page.evaluate(()=>({
        keys:document.querySelectorAll('#keys .active,#keys .ringing').length,
        pedal:document.querySelector('#sustain').getAttribute('aria-pressed'),
        held:window.probe.audio.held.size
      }));
      assert.deepEqual(state,{keys:0,pedal:'false',held:0});
    };
    const assertStopped=async()=>{
      await panel.waitFor({state:'hidden'});
      await assertIdle();
      assert.equal(await loc('#tracks .chosen').count(),0);
    };
    await page.goto(target,{timeout:75000});
    await loc('#loading').waitFor({state:'hidden',timeout:75000});
    await loc('#viewer canvas').waitFor();
    assert.equal(await loc('#keys .key').count(),88);

    // Observe the actual audio pipeline. A fresh per-voice analyser excludes
    // reverb from previous songs. A second probe verifies master output.
    const library=await page.evaluate(()=>{
      const info=list=>list.map(p=>({name:p.title,duration:p.duration,
        first:p.notes.filter(n=>n[0]===p.notes[0][0]).map(n=>n[1]),
        middle:p.notes[Math.floor(p.notes.length/2)][0]}));
      const state=window.probe={hits:[],voices:[],audio:null};
      const analyser=node=>{
        const a=node.context.createAnalyser();
        a.fftSize=8192;
        node.connect(a);
        const wave=new Float32Array(a.fftSize);
        return {read(){
          a.getFloatTimeDomainData(wave);
          let peak=0;
          for(const sample of wave)peak=Math.max(peak,Math.abs(sample));
          return peak;
        }};
      };
      state.reset=()=>{
        // The sampler disconnects its own voice gain when the note ends.
        state.voices=[];
        state.hits=[];
      };
      const proto=PianoAudio.prototype;
      const note=proto.noteOn, strike=proto.strike;
      proto.noteOn=function(n,v){
        state.audio=this;
        const el=document.querySelector('#keys [data-midi="'+n+'"]');
        state.hits.push({n,v,active:el.classList.contains('active')});
        return note.call(this,n,v);
      };
      proto.strike=function(voice,buffer){
        const result=strike.call(this,voice,buffer);
        if(voice.source&&voice.gain&&state.voices.length<6){
          state.voices.push(analyser(voice.gain));
          state.master??=analyser(this.master);
        }
        return result;
      };
      return {classics:info(window.PIANO_CLASSICS),originals:info(window.PIANO_ORIGINALS)};
    });
    assert.equal(library.classics.length,10);
    assert.equal(library.originals.length,2);
    assert.equal(new Set([...library.classics,...library.originals].map(p=>p.name)).size,12);
    const open=async(group)=>{
      if(!await loc('#menu').isVisible())await click('#demo');
      if(await loc('#'+group).getAttribute('aria-pressed')!=='true')await click('#'+group);
      assert.equal(await loc('#demo').getAttribute('aria-expanded'),'true');
      assert.equal(await loc('#'+group).getAttribute('aria-pressed'),'true');
      assert.deepEqual(await loc('#tracks strong').allTextContents(),library[group].map(p=>p.name));
      for(const id of ['menu','playall','classics','originals','tracks'])await assertInside('#'+id);
    };
    const assertSong=async piece=>{
      await panel.waitFor({state:'visible'});
      assert.equal(await title.textContent(),piece.name);
      assert.equal(+await seek.getAttribute('max'),piece.duration);
      assert.equal(await loc('#demo').getAttribute('aria-expanded'),'false');
      assert.equal(await loc('#tracks [aria-current=true] strong').textContent(),piece.name);
    };
    const checkPiano=async piece=>{
      await assertSong(piece);
      await page.waitForFunction(()=>{
        const p=window.probe;
        if(!p.hits.length||!p.voices.length||p.audio.ctx.state!=='running')return false;
        p.voicePeak=Math.max(...p.voices.map(a=>a.read()));
        p.masterPeak=p.master.read();
        return p.voicePeak>.0001&&p.masterPeak>.0001;
      },null,{polling:40,timeout:10000});
      const {hits,voicePeak,masterPeak}=await page.evaluate(()=>{
        const {hits,voicePeak,masterPeak}=window.probe;
        return {hits,voicePeak,masterPeak};
      });
      assert(hits.length&&hits.every(h=>h.active&&h.v>0&&h.v<=1),piece.name+' missing visual feedback');
      assert(piece.first.includes(hits[0].n),piece.name+' disagrees with first score note');
      console.log(piece.name,'MIDI',hits[0].n,'sample peak',voicePeak.toFixed(5),'master',masterPeak.toFixed(5));
    };
    const start=async(group,index)=>{
      await open(group);
      await page.evaluate(()=>window.probe.reset());
      await rows.nth(index).click();
      await checkPiano(library[group][index]);
    };
    // Trigger range input exactly as the browser does on a seek. This uses the
    // public slider only, without editing the event list or playback clock.
    const jump=async seconds=>seek.evaluate((el,t)=>{
      el.value=String(t);
      el.dispatchEvent(new Event('input',{bubbles:true}));
      el.dispatchEvent(new Event('change',{bubbles:true}));
    },seconds);
    const playlist=async group=>{
      const songs=library[group];
      await open(group);
      await click('#playall');
      for(const [i,piece] of songs.entries()){
        await assertSong(piece);
        assert.match(await title.getAttribute('title'),/顺序播放/);
        await jump(piece.duration-.18);
        if(i+1===songs.length)await assertStopped();
        else await page.waitForFunction(next=>document.querySelector('#transport strong').textContent===next,songs[i+1].name);
      }
      console.log('Autoplay advanced through',songs.length,'songs and stopped');
    };

    await open('classics');
    await shot('desktop');
    await open('originals');
    for(const [group,list] of Object.entries(library)){
      for(let i=0;i<list.length;i++){
        await start(group,i);
        await click('#stop');
        await assertStopped();
      }
    }

    await start('classics',0);
    await page.waitForFunction(()=>+document.querySelector('#seek').value>.2);
    await click('#pause');
    assert.equal(await loc('#pause').getAttribute('aria-label'),'继续');
    await assertIdle();
    const frozen=await seek.inputValue();
    await page.waitForTimeout(330);
    assert.equal(await seek.inputValue(),frozen);
    const middle=library.classics[0].middle;
    await jump(middle);
    assert(Math.abs(+await seek.inputValue()-middle)<.011);
    await assertIdle();
    await page.evaluate(()=>window.probe.reset());
    await click('#pause');
    await page.waitForFunction(t=>+document.querySelector('#seek').value>t+.15&&window.probe.hits.length>0,middle);
    assert.equal(await loc('#pause').getAttribute('aria-label'),'暂停');
    await click('#next');await assertSong(library.classics[1]);
    await click('#previous');await assertSong(library.classics[0]);
    await jump(library.classics[0].duration-.18);
    await assertStopped();
    console.log('Pause, seek, resume, skip, previous and single-track finish OK');
    await playlist('classics');

    await page.setViewportSize({width:375,height:667});
    await open('classics');
    await shot('narrow');
    await start('classics',9);
    for(const id of ['transport','previous','pause','next','stop','seek'])await assertInside('#'+id);
    await shot('playing');
    await click('#demo');
    assert(await loc('#tracks .chosen').evaluate(el=>{
      const bounds=el.parentElement.getBoundingClientRect(),rect=el.getBoundingClientRect();
      return rect.y>=bounds.y-1&&rect.bottom<=bounds.bottom+1;
    }),'Current song is out of view');
    await open('originals');
    await click('#demo');
    await click('#stop');
    await playlist('originals');
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    console.log('Desktop and narrow playback checks passed. No browser errors or remote requests.');
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
