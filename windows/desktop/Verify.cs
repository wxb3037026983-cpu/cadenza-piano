using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
sealed partial class PianoWindow {
  static string QaTrim(string value){
    if(value==null)return "";
    value=value.Trim();
    if(value.Length>=2&&value[0]=='"'&&value[value.Length-1]=='"')return value.Substring(1,value.Length-2);
    return value;
  }
  static async Task QaShot(CoreWebView2 view,string path){
    using(var png=File.Create(path))await view.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,png);
  }
  async Task<string> QaSaveSnapshot(CoreWebView2 view,string dir,string prefix){
    string status=QaTrim(await view.ExecuteScriptAsync("(window.cadenzaLastImport?window.cadenzaLastImport.status:'')"));
    var utf8=new UTF8Encoding(false);
    File.WriteAllText(Path.Combine(dir,prefix+"-import.json"),await view.ExecuteScriptAsync("window.cadenzaLastImport||null"),utf8);
    File.WriteAllText(Path.Combine(dir,prefix+"-ai-report.json"),await view.ExecuteScriptAsync("(window.cadenzaLastImport&&window.cadenzaLastImport.ai)||null"),utf8);
    File.WriteAllText(Path.Combine(dir,prefix+"-messages.json"),await view.ExecuteScriptAsync("window.qaMessages||[]"),utf8);
    if(status=="playable"||status=="audition"||status=="review"){
      File.WriteAllText(Path.Combine(dir,prefix+"-result.json"),await view.ExecuteScriptAsync("window.parsed||null"),utf8);
      var buffer=await view.ExecuteScriptAsync("(()=>{if(!window.buffers||!buffers[0])return '';const bytes=new Uint8Array(buffers[0]);let text='';for(let i=0;i<bytes.length;i+=16384)text+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(text)})()");
      buffer=QaTrim(buffer);
      if(buffer.Length>0)File.WriteAllBytes(Path.Combine(dir,prefix+"-export.mxl"),Convert.FromBase64String(buffer));
    }
    return status;
  }
  async Task<bool> QaWaitPlayback(CoreWebView2 view,int seconds){
    var sw=Stopwatch.StartNew();
    while(sw.Elapsed.TotalSeconds<seconds){
      var ok=await view.ExecuteScriptAsync("(!document.getElementById('transport').hidden&&keys.length>0&&signal>0.0001)");
      if(QaTrim(ok).ToLowerInvariant()=="true")return true;
      await Task.Delay(300);
    }
    return false;
  }
  async Task<bool> QaWaitStatus(CoreWebView2 view,string wanted,int seconds){
    var sw=Stopwatch.StartNew();
    while(sw.Elapsed.TotalSeconds<seconds){
      string status=QaTrim(await view.ExecuteScriptAsync("(window.cadenzaLastImport?window.cadenzaLastImport.status:'')"));
      if(status==wanted)return true;
      await Task.Delay(300);
    }
    return false;
  }
  async void Verify(object sender,CoreWebView2NavigationCompletedEventArgs ev){
    string outDir=Environment.GetEnvironmentVariable("CADENZA_QA_OUT");
    if(String.IsNullOrWhiteSpace(outDir))outDir=Path.Combine(Entry.Root,"qa-out");
    Directory.CreateDirectory(outDir);
    string log=Path.Combine(outDir,"qa-log.txt"),utf8=null;
    var utf8Enc=new UTF8Encoding(false);utf8=log;
    File.WriteAllText(log,"",utf8Enc);
    try{
      var view=web.CoreWebView2;view.IsMuted=true;
      if(!ev.IsSuccess)throw new Exception("Load "+ev.WebErrorStatus);
      if(args.Length>0&&(args[0]=="--library"||BlockScoreRequests)){
        await VerifyOnline(view,outDir,log);
        return;
      }
      if(args.Length<1)throw new Exception("Missing score fixture path");
      var file=args[0];
      string mode=Environment.GetEnvironmentVariable("CADENZA_QA_MODE");if(mode!="ai"&&mode!="dual"&&mode!="classic")mode="ai";
      string device=Environment.GetEnvironmentVariable("CADENZA_QA_DEVICE");if(device!="gpu")device="cpu";
      bool audition=Environment.GetEnvironmentVariable("CADENZA_QA_AUDITION")=="1";
      bool replay=Environment.GetEnvironmentVariable("CADENZA_QA_REPLAY_ONLY")=="1";
      var install=await view.ExecuteScriptAsync(@"(function(){
        if(!window.CadenzaFiles)return 'no import script';
        window.trial=0;window.signal=0;window.keys=[];window.grab='';window.qaMessages=[];
        window.chrome.webview.addEventListener('message',e=>{
          const s=String(e.data),op=s.split('|')[0];
          if((op==='step'||op==='report'||op==='error'||op==='done')&&qaMessages.length<5000)qaMessages.push(s.slice(0,700));
        });
        window.cold=[];window.alternate=[];window.intended=[];window.strikeClock=[];
        const originalNote=PianoAudio.prototype.noteOn;
        PianoAudio.prototype.noteOn=function(midi,velocity){
          intended.push([midi,performance.now()]);
          originalNote.apply(this,arguments);
          const v=this.held.get(midi);
          if(v&&!v.source)cold.push([intended.length-1,midi,v.layer]);
          const bank=window.PIANO_BANK[midi];
          if(v&&bank){
            const layer=velocity<.4&&bank.pp?'pp':velocity>=.83&&bank.ff?'ff':bank.mf?'mf':'ff';
            if(layer!==v.layer)alternate.push([intended.length-1,midi,layer,v.layer]);
          }
        };
        const original=PianoAudio.prototype.strike;
        PianoAudio.prototype.strike=function(v,b){
          original.call(this,v,b);
          if(v.source){keys.push(v.midi);strikeClock.push(performance.now())}
          if(!window.testAnalyser){
            const a=window.testAnalyser=this.ctx.createAnalyser();this.input.connect(a);
            setInterval(()=>{const f=new Float32Array(a.fftSize);a.getFloatTimeDomainData(f);signal=Math.max(signal,...f.map(Math.abs))},60);
          }
        };
        const parser=CadenzaFiles.parse;
        CadenzaFiles.parse=async(...v)=>{window.buffers=v[0];const p=window.parsed=await parser(...v);trial=p.notes.length;return p};
        document.getElementById('showImport').click();document.getElementById('keepScore').checked=true;
        return [location.href,typeof window.chrome.webview,document.getElementById('uploads').open,document.getElementById('omrMode').value,document.getElementById('omrDevice').value]
      })()");
      File.AppendAllText(log,"install "+install+"\n");
      #if NEURAL
      var config=await view.ExecuteScriptAsync("(()=>{const m=document.getElementById('omrMode'),d=document.getElementById('omrDevice');m.value='"+mode+"';m.dispatchEvent(new Event('change'));d.value='"+device+"';d.dispatchEvent(new Event('change'));return JSON.stringify({mode:m.value,device:d.value,deviceDisabled:d.disabled,deviceLineHidden:document.getElementById('deviceLine').hidden,preferEditionDisabled:document.getElementById('preferEdition').disabled})})()");
      File.AppendAllText(log,"config "+config+"\n");
      #endif
      await Task.Delay(450);
      await QaShot(view,Path.Combine(outDir,"qa-open.png"));
      if(replay){
        await view.ExecuteScriptAsync("document.getElementById('showImport').click()");
        await Task.Delay(500);
        var clickReplay=await view.ExecuteScriptAsync("(()=>{const b=document.querySelector('#shelfRows .shelfListen');if(!b)return 'missing';b.click();return 'clicked'})()");
        File.AppendAllText(log,"replay "+clickReplay+"\n");
        if(!clickReplay.Contains("clicked"))throw new Exception("No saved score to replay");
      }else{
        string rangeValue=Environment.GetEnvironmentVariable("CADENZA_QA_RANGE");if(rangeValue==null)rangeValue=preset(args);
        var label=Convert.ToBase64String(Encoding.UTF8.GetBytes(Path.GetFileName(file)));
        string upload=@"(()=>{const f=new File([Uint8Array.from(atob(grab),v=>v.charCodeAt(0))],new TextDecoder().decode(Uint8Array.from(atob('"+label+@"'),v=>v.charCodeAt(0))));
          const d=new DataTransfer();d.items.add(f);
          const el=document.getElementById('scoreFile');el.files=d.files;
          document.getElementById('pageRange').value='"+rangeValue+@"';
          el.dispatchEvent(new Event('change'));return document.getElementById('phase').textContent})()";
        if(new FileInfo(file).Length>8*1024*1024){
          await view.ExecuteScriptAsync("window.portions=[]");
          using(var source=File.OpenRead(file)){
            byte[] chunk=new byte[786432];int n;
            while((n=source.Read(chunk,0,chunk.Length))>0){
              string sent=await view.ExecuteScriptAsync("(()=>{let s=atob('"+Convert.ToBase64String(chunk,0,n)+"'),a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);portions.push(new Blob([a]));return a.length})()");
              if(sent!=n.ToString())throw new Exception("File fixture transfer mismatch "+sent);
            }
          }
          upload=upload.Replace("[Uint8Array.from(atob(grab),v=>v.charCodeAt(0))]","portions").Replace("const d=new DataTransfer();","portions.length=0;const d=new DataTransfer();");
          File.AppendAllText(log,"PDF bytes "+new FileInfo(file).Length+"\n");
        }else{
          var data=Convert.ToBase64String(File.ReadAllBytes(file));
          for(int i=0;i<data.Length;i+=150000)await view.ExecuteScriptAsync("grab+='"+data.Substring(i,Math.Min(150000,data.Length-i))+"';void 0;");
        }
        if(args.Length>2){
          await view.ExecuteScriptAsync(upload);
          int cancelDelay=2300;int.TryParse(Environment.GetEnvironmentVariable("CADENZA_QA_CANCEL_MS"),out cancelDelay);if(cancelDelay<500)cancelDelay=2300;
          await Task.Delay(cancelDelay);
          File.AppendAllText(log,"before cancel "+await view.ExecuteScriptAsync("JSON.stringify({open:document.getElementById('uploads').open,working:!document.getElementById('working').hidden,last:window.cadenzaLastImport?window.cadenzaLastImport.status:'',phase:document.getElementById('phase').textContent})")+"\n");
          await view.ExecuteScriptAsync("document.getElementById('abortImport').click()");
          await Task.Delay(600);
          var closed=await view.ExecuteScriptAsync("document.getElementById('uploads').open");
          var afterCancel=await view.ExecuteScriptAsync("JSON.stringify({open:document.getElementById('uploads').open,working:!document.getElementById('working').hidden,last:window.cadenzaLastImport?window.cadenzaLastImport.status:'',saved:document.querySelectorAll('#shelfRows .shelfItem').length})");
          File.AppendAllText(log,"cancelled "+closed+" "+afterCancel+"\n");
          if(QaTrim(closed)!="false")throw new Exception("Cancel did not close the dialog");
          await view.ExecuteScriptAsync("document.getElementById('showImport').click()");
          await Task.Delay(500);
        }
        var start=await view.ExecuteScriptAsync(upload);
        File.AppendAllText(log,"start "+start+"\n");
      }
      int limit=1800;int.TryParse(Environment.GetEnvironmentVariable("CADENZA_QA_TIMEOUT_SEC"),out limit);if(limit<10)limit=1800;
      var watch=Stopwatch.StartNew();string status="",lastLine="";
      while(watch.Elapsed.TotalSeconds<limit){
        await Task.Delay(500);
        status=QaTrim(await view.ExecuteScriptAsync("(window.cadenzaLastImport?window.cadenzaLastImport.status:'')"));
        if(status=="review"||status=="playable"||status=="audition")break;
        if(status=="error"){
          string msg=QaTrim(await view.ExecuteScriptAsync("(window.cadenzaLastImport&&window.cadenzaLastImport.message)||''"));
          throw new Exception("Import error: "+msg);
        }
        string phase=QaTrim(await view.ExecuteScriptAsync("document.getElementById('phase').textContent"));
        string line=((int)watch.Elapsed.TotalSeconds)+"s "+phase;
        if(line!=lastLine&&((int)watch.Elapsed.TotalSeconds)%2==0){File.AppendAllText(log,"waiting "+line+"\n");lastLine=line;}
      }
      if(status!="review"&&status!="playable"&&status!="audition")throw new Exception("Timed out waiting for import; last phase "+QaTrim(await view.ExecuteScriptAsync("document.getElementById('phase').textContent")));
      status=await QaSaveSnapshot(view,outDir,"qa");
      File.AppendAllText(log,"status "+status+"\n");
      var importSummary=await view.ExecuteScriptAsync("JSON.stringify({status:cadenzaLastImport.status,aiStatus:cadenzaLastImport.aiStatus,device:cadenzaLastImport.device,requestedDevice:cadenzaLastImport.requestedDevice,count:cadenzaLastImport.count,bpm:cadenzaLastImport.bpm,notes:cadenzaLastImport.notes,defaultTempo:cadenzaLastImport.defaultTempo,reportLength:(cadenzaLastImport.report||'').length,issues:cadenzaLastImport.ai?cadenzaLastImport.ai.issues.length:0,devices:cadenzaLastImport.ai?cadenzaLastImport.ai.runtime.devices:[]})");
      File.AppendAllText(log,"summary "+importSummary+"\n");
      if(status=="review"){
        await Task.Delay(650);
        await QaShot(view,Path.Combine(outDir,"qa-review.png"));
        var check=await view.ExecuteScriptAsync("({dialogOpen:document.getElementById('uploads').open,transportHidden:document.getElementById('transport').hidden,keys:keys.length,signal:signal,problemKind:document.getElementById('fileProblem').dataset.kind||'',problemHidden:document.getElementById('fileProblem').hidden,workingHidden:document.getElementById('working').hidden})");
        File.WriteAllText(Path.Combine(outDir,"qa-review-check.json"),check,utf8Enc);
        File.AppendAllText(log,"reviewCheck "+check+"\n");
        if(QaTrim(await view.ExecuteScriptAsync("document.getElementById('transport').hidden"))!="true"||QaTrim(await view.ExecuteScriptAsync("String(keys.length)"))!="0")
          throw new Exception("Review unexpectedly auto-played");
        File.WriteAllText(Path.Combine(outDir,"qa-strikes.json"),await view.ExecuteScriptAsync("({expected:parsed.notes.map(n=>n[1]),actual:keys})"),utf8Enc);
        if(!audition){File.AppendAllText(log,"PASS review (not auto-played)\n");return;}
        var clickAudition=await view.ExecuteScriptAsync("(()=>{const b=document.querySelector('#shelfRows .shelfListen');if(!b)return 'missing';b.click();return 'clicked'})()");
        File.AppendAllText(log,"auditionClick "+clickAudition+"\n");
        if(!clickAudition.Contains("clicked"))throw new Exception("No shelf item for audition");
        if(!await QaWaitStatus(view,"audition",20))throw new Exception("Audition status not reached");
        if(!await QaWaitPlayback(view,30))throw new Exception("Audition did not start playing");
        status=await QaSaveSnapshot(view,outDir,"qa-audition");
        await Task.Delay(500);
        await QaShot(view,Path.Combine(outDir,"qa-audition.png"));
        File.AppendAllText(log,"audition started status="+status+" transportHidden="+QaTrim(await view.ExecuteScriptAsync("document.getElementById('transport').hidden"))+"\n");
      }else{
        if(!await QaWaitPlayback(view,45))throw new Exception("Playback did not start");
        await Task.Delay(400);
        await QaShot(view,Path.Combine(outDir,"qa-play.png"));
      }
      await view.ExecuteScriptAsync("document.getElementById('scoreToggle').click()");
      await Task.Delay(680);
      await QaShot(view,Path.Combine(outDir,"qa-score.png"));
      var ui=await view.ExecuteScriptAsync("[document.querySelector('#barNumber').textContent,document.querySelectorAll('.key.active').length,document.querySelectorAll('.sounding').length,document.querySelector('#pieceHeading').textContent,document.querySelector('#kind').textContent,document.querySelector('#tempo').textContent]");
      File.AppendAllText(log,"ui "+ui+"\n");
      string playArg=args.Length>1?args[1]:"";
      bool tail=playArg=="tail",fast=playArg=="fast",complete=fast||playArg=="full";
      if(tail){
        await view.ExecuteScriptAsync(@"(()=>{
           const s=document.getElementById('seek');s.value=parsed.duration-5;
           s.dispatchEvent(new Event('input'));keys.length=0;
           window.finalNotes=parsed.notes.filter(n=>n[0]>=Number(s.value)).map(n=>n[1]);
           s.dispatchEvent(new Event('change'));
        })()");
        await Task.Delay(1900);
        File.AppendAllText(log,"ending "+await view.ExecuteScriptAsync("document.querySelector('#barNumber').textContent")+"\n");
        await QaShot(view,Path.Combine(outDir,"qa-ending.png"));
        await Task.Delay(5000);
        File.AppendAllText(log,"tail "+await view.ExecuteScriptAsync("[finalNotes.length,keys.length,document.getElementById('transport').hidden,parsed.repeatReport]")+"\n");
        var tailOk=await view.ExecuteScriptAsync("finalNotes.length>0&&keys.slice(-finalNotes.length).join()===finalNotes.join()&&document.getElementById('transport').hidden");
        if(QaTrim(tailOk).ToLowerInvariant()!="true")throw new Exception("Ending playback mismatch");
      }
      if(complete){
        if(fast)await view.ExecuteScriptAsync("(()=>{let b=document.getElementById('bpm');b.value=320;b.dispatchEvent(new Event('change'));let r=document.getElementById('rate');r.value='1.25';r.dispatchEvent(new Event('change'))})()");
        var limitSecs=Double.Parse(QaTrim(await view.ExecuteScriptAsync("String(Math.ceil(parsed.duration+10))")),System.Globalization.CultureInfo.InvariantCulture);
        for(int j=0;j<limitSecs;j++){
          await Task.Delay(1000);
          var ended=await view.ExecuteScriptAsync("document.getElementById('transport').hidden");
          if(QaTrim(ended)=="true")break;
        }
        var report=await view.ExecuteScriptAsync(@"(()=>{const target=parsed.notes.map(n=>n[1]),bad=target.filter((n,i)=>keys[i]!==n).length;
          return JSON.stringify({strikes:keys.length,expected:target.length,mismatches:bad,closed:document.querySelector('#transport').hidden})})()");
        File.AppendAllText(log,"playback "+report+"\n");
        var fullOk=await view.ExecuteScriptAsync("keys.length===parsed.notes.length&&parsed.notes.every((n,i)=>n[1]===keys[i])&&document.querySelector('#transport').hidden");
        File.WriteAllText(Path.Combine(outDir,"qa-notes.json"),await view.ExecuteScriptAsync("({expected:parsed.notes.map(n=>[n[0],n[1]]),actual:keys,intended,strikeClock,cold,alternate})"),utf8Enc);
        if(QaTrim(fullOk).ToLowerInvariant()!="true")throw new Exception("Full playback mismatch");
      }
      File.WriteAllText(Path.Combine(outDir,"qa-strikes.json"),await view.ExecuteScriptAsync("({expected:parsed.notes.map(n=>n[1]),actual:keys})"),utf8Enc);
      File.AppendAllText(log,"PASS "+status+"\n");
      return;
    }catch(Exception ex){File.AppendAllText(log,"FAIL "+ex+"\n");}
    finally{Close();}
  }
  static string preset(string[] args){
    if(args.Length>1&&args[1]!="fast"&&args[1]!="full"&&args[1]!="tail"&&args[1]!="catalog")return args[1];
    return "";
  }
}
