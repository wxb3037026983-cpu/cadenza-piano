using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly:AssemblyTitle("Cadenza")]
[assembly:AssemblyProduct("Cadenza · 离线三角钢琴")]
[assembly:AssemblyDescription("本地钢琴模拟器与自动跟谱演奏")]
#if NEURAL
[assembly:AssemblyVersion("1.6.0.0")]
[assembly:AssemblyFileVersion("1.6.0.2")]
[assembly:AssemblyInformationalVersion("1.6.0-preview.2")]
#else
[assembly:AssemblyVersion("1.4.1.0")]
[assembly:AssemblyFileVersion("1.4.1.0")]
#endif
static class Entry {
    public static string Root=AppDomain.CurrentDomain.BaseDirectory;
    public static string Editions=Path.Combine(Root,"校订谱");
    public static string Runtime=Path.Combine(Root,"runtime");
#if NEURAL
    public static string State=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Cadenza","Preview-1.6.0-1");
#else
    public static string State=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Cadenza","Player12");
#endif
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [STAThread] public static void Main(string[] args) {
        AppDomain.CurrentDomain.AssemblyResolve+=delegate(object sender,ResolveEventArgs e) {
            string simple=new AssemblyName(e.Name).Name;
            if(simple=="Microsoft.Web.WebView2.Core" || simple=="Microsoft.Web.WebView2.WinForms")
                return Assembly.LoadFrom(Path.Combine(Runtime,simple+".dll"));
            return null;
        };
        try {
            try {SetProcessDpiAwarenessContext(new IntPtr(-4));} catch {}
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Launch(args);
        }catch(Exception e){Problem(e);}
    }
    public static void Problem(Exception e){
        #if QA
        File.WriteAllText(Path.Combine(Root,"qa-error.txt"),e.ToString());
        #else
        MessageBox.Show("启动失败。请先把整个文件夹解压到本机，并确认电脑已安装 Microsoft Edge WebView2 运行时。\r\n"+e.Message,"Cadenza",MessageBoxButtons.OK,MessageBoxIcon.Information);
        #endif
    }
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void Launch(string[] args){
        CoreWebView2Environment.SetLoaderDllFolderPath(Runtime);
        Application.Run(new PianoWindow(args));
    }
}

sealed partial class PianoWindow:Form {
    readonly WebView2 web=new WebView2();
    readonly string page=new Uri(Path.Combine(Entry.Runtime,"Cadenza.html")).AbsoluteUri;
    readonly string[] args;
    Job active;
    bool closing;
    public PianoWindow(string[] argv) {
        args=argv;
        Text="Cadenza   ·   离线三角钢琴  v1.6.0-preview.2";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(248,246,241);
        StartPosition=FormStartPosition.CenterScreen;
        var bounds=Screen.PrimaryScreen.WorkingArea;
        Size=new Size(Math.Min(1460,bounds.Width),Math.Min(960,bounds.Height));
        MinimumSize=new Size(620,550);
        web.Dock=DockStyle.Fill;web.DefaultBackgroundColor=BackColor;
        Controls.Add(web);
        #if QA
        Opacity=0;ShowInTaskbar=false;
        #endif
        Shown+=Start;
        FormClosing+=delegate{closing=true;CancelScoreRequest();if(active!=null)active.Cancel();};
    }
    async void Start(object sender,EventArgs e){
        try{
            if(!File.Exists(Path.Combine(Entry.Runtime,"Cadenza.html")))throw new FileNotFoundException("找不到 runtime 文件夹中的主程序。");
            string profile=Path.Combine(Entry.State,"WebView");
            #if QA
            profile=Path.Combine(Entry.Root,"qa-profile");
            var qaOut=Environment.GetEnvironmentVariable("CADENZA_QA_OUT");
            if(!String.IsNullOrEmpty(qaOut))profile=Path.Combine(qaOut,"qa-profile");
            #endif
            var options=new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required --disable-background-networking");
            var env=await CoreWebView2Environment.CreateAsync(null,profile,options);
            await web.EnsureCoreWebView2Async(env);
            var view=web.CoreWebView2;
            view.Settings.AreHostObjectsAllowed=false;
            view.Settings.AreDefaultContextMenusEnabled=false;
            view.Settings.AreDevToolsEnabled=false;
            view.Settings.IsStatusBarEnabled=false;
            view.Settings.IsZoomControlEnabled=true;
            view.Settings.IsWebMessageEnabled=true;
            view.Settings.AreBrowserAcceleratorKeysEnabled=false;
            view.NavigationStarting+=(s,a)=>{if(a.Uri!=page)a.Cancel=true;else {CancelScoreRequest();if(active!=null)active.Cancel();}};
            view.NewWindowRequested+=(s,a)=>{a.Handled=true;};
            view.ContainsFullScreenElementChanged+=(s,a)=>{
                if(view.ContainsFullScreenElement){before=WindowState;FormBorderStyle=FormBorderStyle.None;WindowState=FormWindowState.Maximized;}
                else {FormBorderStyle=FormBorderStyle.Sizable;WindowState=before;}
            };
            view.WebMessageReceived+=Message;
            #if QA
            view.NavigationCompleted+=Verify;
            #endif
            view.Navigate(page);
        }catch(Exception ex){Entry.Problem(ex);Close();}
    }
    FormWindowState before=FormWindowState.Normal;
    void Post(string msg){
        if(!closing && !web.IsDisposed && web.CoreWebView2.Source==page)web.CoreWebView2.PostWebMessageAsString(msg);
    }
    async void Message(object sender,CoreWebView2WebMessageReceivedEventArgs e){
        if(closing || e.Source!=page)return;
        string raw;
        try{raw=e.TryGetWebMessageAsString();}catch{return;}
        if(String.IsNullOrEmpty(raw)||raw.Length>540000)return;
        var m=raw.Split(new[]{'|'},3);if(m.Length<2||!Regex.IsMatch(m[1],"^[0-9]{1,16}$"))return;
        string id=m[1];string payload=m.Length<3?"":m[2];
        if(m[0]=="getScore" || m[0]=="stopScore"){
            #if QA
            if(m[0]=="getScore"){
                qaScores++;
                if(BlockScoreRequests){Post("scoreError|"+id+"|QA offline");return;}
            }
            #endif
            await OnlineMessage(m[0],id,payload);
            return;
        }
        try{
            if(m[0]=="catalog"){
                if(!Directory.Exists(Entry.Editions))return;
                foreach(var file in Directory.EnumerateFiles(Entry.Editions,"*.mxl").Take(100)){
                    var key=Path.GetFileNameWithoutExtension(file);
                    if(!Regex.IsMatch(key,@"\A[0-9a-f]{64}\z"))continue;
                    var label=new FileInfo(Path.ChangeExtension(file,".txt"));
                    if(!label.Exists||label.Length>1024)continue;
                    var name=Regex.Replace(File.ReadAllText(label.FullName),@"[\r\n|]"," ").Trim();
                    if(name.Length>0)Post("book|"+key+"|"+name);
                }
                return;
            }
            if(m[0]=="read"&&active==null&&Regex.IsMatch(payload,@"\A[0-9a-f]{64}\z")){
                var file=new FileInfo(Path.Combine(Entry.Editions,payload+".mxl"));
                if(!file.Exists||file.Length>20000000||file.Length==0)
                    throw new InvalidDataException("找不到这份本机校订谱，请重新导入乐谱。");
                Post("part|"+id+"|"+Convert.ToBase64String(File.ReadAllBytes(file.FullName)));
                Post("done|"+id+"|False");
                return;
            }
            if(m[0]=="begin"){
                CancelScoreRequest();
                if(active!=null){active.Cancel();active=null;}
                active=new Job(id,payload);
                return;
            }
            Job job=active;
            if(job==null||job.ID!=id)return;
            if(m[0]=="cancel"){active=null;job.Cancel();return;}
            if(job.Running)return;
            if(m[0]=="bytes"){job.Append(payload);Post("ack|"+id+"|");return;}
            if(m[0]!="finish")return;
            job.Running=true;
            var progress=new Progress<string>(line=>{if(active==job)Post("step|"+id+"|"+line);});
            var parts=await Task.Run(()=>job.Transcribe(progress));
            if(active!=job||closing)return;
            if(job.Embedded)Post("edition|"+id+"|embedded");
            if(job.Revised)Post("edition|"+id+"|revised");
            if(!String.IsNullOrEmpty(job.AiInfo))Post("aiinfo|"+id+"|"+Convert.ToBase64String(Encoding.UTF8.GetBytes(job.AiInfo)));
            if(!String.IsNullOrEmpty(job.Report))Post("report|"+id+"|"+job.Report);
            foreach(var part in parts)Post("part|"+id+"|"+part);
            Post("done|"+id+"|"+job.Skipped);
            active=null;
        }catch(Exception ex){
            if(active!=null&&active.ID!=id)return;
            bool pure=active!=null&&active.PureAI;
            if(active!=null)active.Cancel();active=null;
            string issue=ex is InvalidDataException?ex.Message:
                pure?"纯 AI 识谱未能完成。请确认预览版文件夹的 runtime\\AI 完整、模型文件未被移动，或重新导入重试。":
                "未能启动本地识谱。请检查文件夹内的 runtime 和 Audiveris 是否完整，或换一页清晰的五线谱再试。";
            Post("error|"+id+"|"+issue);
        }
    }
}

sealed partial class Job {
    public readonly string ID;
    public bool Running,Skipped,Revised,Embedded;
    readonly bool useEdition;
    public string Report;
    public bool PureAI {get{return pureAI;}}
    readonly string dir,source,extension,range;
    FileStream stream;
    readonly object gate=new object();
    Process child;
    volatile bool cancelled;
    public Job(string id,string format){
#if NEURAL
        if(format.EndsWith(":cpu",StringComparison.Ordinal)||format.EndsWith(":gpu",StringComparison.Ordinal)){
            engine=format.Substring(format.Length-3);
            format=format.Substring(0,format.Length-4);
        }
#endif
        var items=format.Split(':');
        useEdition=items.Length==3&&items[2]=="local";
#if NEURAL
        pureAI=items.Length==3&&items[2]=="ai";
        pureGpu=pureAI&&engine=="gpu";
        if(pureAI&&engine==null)throw new InvalidDataException("纯 AI 识谱需要明确的计算设备（CPU 或 GPU）。");
        if(items.Length==3&&items[2]!="local"&&items[2]!="ai")throw new InvalidDataException("无法识别的识谱模式。");
#endif
        if((items.Length!=2&&!useEdition&&!pureAI)||(items[0]!="pdf"&&items[0]!="png")||!Regex.IsMatch(items[1],@"^(?:[1-9]\d{0,3}(?:-[1-9]\d{0,3})?)?$"))
            throw new InvalidDataException("请选择 PDF 或五线谱图片。");
        ID=id;range=items[1];extension=items[0];
        dir=Path.Combine(Path.GetTempPath(),"CadenzaOMR-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        source=Path.Combine(dir,"score."+extension);
        stream=new FileStream(source,FileMode.CreateNew,FileAccess.Write,FileShare.None);
    }
    public void Append(string data){
        var chunk=Convert.FromBase64String(data);
        long limit=extension=="pdf"?512L:128L;
        if(stream.Length+chunk.Length>limit*1024*1024)throw new InvalidDataException("文件超过 "+limit+" MB，请拆分或减小文件。");
        stream.Write(chunk,0,chunk.Length);
    }
    public void Cancel(){
        cancelled=true;
        lock(gate){if(child!=null)try{if(!child.HasExited)child.Kill();}catch{}}
        if(!Running)Cleanup();
    }
    void Cleanup(){
        try{if(stream!=null)stream.Dispose();}catch{}
        try{if(Path.GetDirectoryName(dir)==Path.GetTempPath().TrimEnd('\\')&&Regex.IsMatch(Path.GetFileName(dir),"^CadenzaOMR-[0-9a-f]{32}$"))Directory.Delete(dir,true);}catch{}
    }
    static int Movement(string file){
        var m=Regex.Match(Path.GetFileNameWithoutExtension(file),@"(\d+)$");
        return m.Success?Int32.Parse(m.Value):0;
    }
    sealed class Pass {
        public bool Skipped,OpeningLost;
        public int Spacing;
        public byte[][] Data;
        public string Omr, Report;
        public bool Good {get{return Data!=null&&Data.Length>0;}}
    }
    string Quote(string path){return "\""+path+"\"";}
    bool Run(string exe,string args,Action<string> read,int timeout=0){
        if(cancelled)return false;
        var si=new ProcessStartInfo(exe,args){
            WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,
            RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8};
        si.EnvironmentVariables["TESSDATA_PREFIX"]=Path.Combine(Entry.Runtime,"tessdata");
        si.EnvironmentVariables["APPDATA"]=dir;si.EnvironmentVariables["LOCALAPPDATA"]=dir;
        si.EnvironmentVariables["TEMP"]=dir;si.EnvironmentVariables["TMP"]=dir;
        si.EnvironmentVariables["OMP_THREAD_LIMIT"]="2";
        using(var p=new Process()){
            p.StartInfo=si;
            p.OutputDataReceived+=delegate(object sender,DataReceivedEventArgs e){if(!cancelled&&!String.IsNullOrEmpty(e.Data))read(e.Data);};
            p.ErrorDataReceived+=delegate{};
            lock(gate){if(cancelled)return false;p.Start();child=p;}
            try{
                p.BeginOutputReadLine();p.BeginErrorReadLine();
                if(timeout>0&&!p.WaitForExit(timeout)){try{p.Kill();p.WaitForExit();}catch{}return false;}
                p.WaitForExit();return !cancelled&&p.ExitCode==0;
            }finally{lock(gate){child=null;}}
        }
    }
    bool Reader(string args,int ms,Action<string> line){
        try{return Run(Path.Combine(Entry.Runtime,"readers","ReadScore.exe"),args,line,ms);}
        catch(Exception){return false;}
    }
    Pass Recognize(string path,bool retry,int dpi,IProgress<string> status){
        var result=new Pass();
        var outDir=Path.Combine(dir,retry?"review":"result");
        Directory.CreateDirectory(outDir);
        string page=range.Length>0?range.Split('-')[0]:"1",pages="?";
        bool password=false;var spacing=new System.Collections.Generic.List<int>();
        var exe=Path.Combine(Entry.Runtime,"Audiveris","Audiveris.exe");
        var options=retry&&extension=="pdf"?"-option org.audiveris.omr.image.ImageLoading.pdfResolution="+dpi+" ":"";
        var switches="-batch -export -swap "+options+"-output "+Quote(outDir)+" "+(range==""?"":"-sheets "+range+" ")+"-- "+Quote(path);
        bool ok=Run(exe,switches,delegate(string line){
            if(line.Contains("Error visiting Measure{#1}"))result.OpeningLost=true;
            if(line.IndexOf("password",StringComparison.OrdinalIgnoreCase)>=0)password=true;
            if(Regex.IsMatch(line,@"(?i)sheet.*(discarded|invalid|failed)|ignored sheet|processing aborted|error.*sheet"))result.Skipped=true;
            var book=Regex.Match(line,@"\|\s+(\d+) sheets? in ");if(book.Success)pages=book.Groups[1].Value;
            var which=Regex.Match(line,@"Loaded image #(\d+)");if(which.Success)page=which.Groups[1].Value;
            var pitch=Regex.Match(line,@"Scale\{\s*interline\(\d+,(\d+),");
            if(pitch.Success)spacing.Add(int.Parse(pitch.Groups[1].Value));
            var step=Regex.Match(line,@"StepMonitoring.+\|\s+([A-Z_]+)");
            string key=step.Success?step.Groups[1].Value:line.Contains("PartwiseBuilder")&&line.Contains("Exporting")?"EXPORT":null;
            if(key!=null)status.Report(page+","+pages+","+key+","+(retry?"2":"1"));
        });
        if(!ok)result.Skipped=true;
        if(cancelled)return result;
        if(password)throw new InvalidDataException("PDF 有密码保护，请先保存一份可以直接打开的 PDF。");
        if(spacing.Count>0)result.Spacing=spacing.OrderBy(n=>n).ElementAt(spacing.Count/2);
        var files=Directory.GetFiles(outDir,"*.mxl",SearchOption.AllDirectories).OrderBy(Movement).ToArray();
        if(files.Length==0)return result;
        if(files.Sum(f=>new FileInfo(f).Length)>20000000||files.Length>150)
            throw new InvalidDataException("这份乐谱较长，请一次选择较少的页数。");
        var origins=Directory.GetFiles(outDir,"*.omr",SearchOption.AllDirectories);
        if(origins.Length==1&&files.Length==1&&!result.Skipped){
            status.Report(",,COMPARE,"+(retry?"2":"1"));
            result.Omr=origins[0];
            result.Data=new[]{Recovery.Repair(result.Omr,files[0],out result.Report)};
        }else result.Data=files.Select(File.ReadAllBytes).ToArray();
        return result;
    }
    void AddReport(string msg){
        if(!String.IsNullOrWhiteSpace(msg))Report+=msg.Trim().Replace("|"," ");
    }
    public string[] Transcribe(IProgress<string> status){
        try{
            stream.Dispose();
            if(cancelled)return new string[0];
            #if NEURAL
            if(pureAI)return TranscribePureAi(status);
            #endif
            if(range==""&&extension=="pdf"){
                if(useEdition&&Directory.Exists(Entry.Editions)){
                    string key;
                    using(var input=File.OpenRead(source))
                    using(var sha=System.Security.Cryptography.SHA256.Create())
                        key=BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant();
                    var edition=new FileInfo(Path.Combine(Entry.Editions,key+".mxl"));
                    if(edition.Exists&&edition.Length>0&&edition.Length<=20000000){
                        Revised=true;return new[]{Convert.ToBase64String(File.ReadAllBytes(edition.FullName))};
                    }
                }
                status.Report(",,EMBED");
                if(Reader("embed score.pdf inside.mxl",12000,delegate{})&&File.Exists(Path.Combine(dir,"inside.mxl"))){
                    Embedded=true;
                    return new[]{Convert.ToBase64String(File.ReadAllBytes(Path.Combine(dir,"inside.mxl")))};
                }
            }
            if(cancelled)return new string[0];
            var result=Recognize(source,false,300,status);
            bool check=!result.Good||result.Skipped||result.OpeningLost||result.Data.Length==1&&(!String.IsNullOrWhiteSpace(result.Report)||Ensemble.NeedsReview(result.Data[0]));
            string extra="";
            if(!cancelled&&check){
                status.Report(",,RESCAN,2");
                string alternate=source;
                var dpi=result.Spacing<=0?365:result.Spacing<18?Math.Min(435,Math.Max(340,6300/result.Spacing)):result.Spacing<=22?235:Math.Max(160,5700/result.Spacing);
                if(extension=="pdf"&&!result.Good&&result.Spacing>=17&&result.Spacing<=22)dpi=275;
                if(extension=="pdf"&&range==""&&result.OpeningLost&&result.Good){
                    string raster=Path.Combine(dir,"review.tif");
                    if(Reader("raster score.pdf review.tif 300",80000,delegate{})&&File.Exists(raster))alternate=raster;
                }
                if(extension=="png"){
                    alternate=Path.Combine(dir,"enhanced.png");
                    if(!Reader("photo score.png enhanced.png "+result.Spacing,30000,delegate{})||!File.Exists(alternate))alternate=null;
                }
                if(alternate!=null&&!cancelled){
                    try{
                        var alt=Recognize(alternate,true,dpi,status);
                        if(!cancelled&&alt.Good){
                            if(!result.Good||(result.Skipped||result.OpeningLost&&!alt.OpeningLost)&&!alt.Skipped&&alt.Data.Length>=result.Data.Length){
                                result=alt;extra="首遍未能完整读取，已采用复扫结果。";
                            }else if(!result.Skipped&&!alt.Skipped&&result.Data.Length==1&&alt.Data.Length==1){
                                status.Report(",,MERGE");
                                result.Data[0]=Ensemble.Merge(result.Data[0],alt.Data[0],out extra);
                                if(String.IsNullOrEmpty(extra))extra="已复扫，保留首遍结果。";
                            }else extra="两次识别的谱页不一致，保留首遍结果。";
                        }else extra="复扫未成功，保留首遍结果。";
                    }catch(Exception){if(!result.Good)throw;extra="复扫未完成，保留首遍结果。";}
                }
            }
            if(cancelled)return new string[0];
#if NEURAL
            bool rescue=!result.Good||result.Skipped;
            if(!cancelled&&engine!=null&&rescue){
                byte[] full=TryNeural(null,status);
                if(full!=null){result=new Pass{Data=new[]{full}};extra="";}
            }
#endif
            if(!result.Good)throw new InvalidDataException(range==""?
                "两次识别都未能得到可演奏的五线谱。请确认谱面清晰、正向，或按页码跳过封面。":
                "所选页没有识别到音符。请检查实际页码，或换一张清晰的谱页。");
            AddReport(result.Report);AddReport(extra);
            if(result.Omr!=null){
                status.Report(",,MARKS");
                string raw=Path.Combine(dir,"merged.mxl"),final=Path.Combine(dir,"directed.mxl");
                File.WriteAllBytes(raw,result.Data[0]);
                string info="";
                if(Reader("marks "+Quote(source)+" "+Quote(result.Omr)+" merged.mxl directed.mxl",Math.Min(360000,30000+(int)(new FileInfo(result.Omr).Length/1024)*6),s=>info=s)){
                    if(File.Exists(final)&&new FileInfo(final).Length<=20000000){result.Data[0]=File.ReadAllBytes(final);AddReport(info);}
                }else if(!cancelled)AddReport("额外标记复核未完成，已保留原识别标记。");
            }
#if NEURAL
            if(!cancelled&&engine!=null&&!rescue){
                if(result.Data.Length==1){
                    byte[] merged=TryNeural(result.Data[0],status);
                    if(merged!=null)result.Data[0]=merged;
                }else AddReport("识别到多个独立乐章，保留分章结果。");
            }
            #if QA
            File.WriteAllText(Path.Combine(Entry.Root,"qa-report.txt"),Report??"");
            #endif
#endif
            Skipped=result.Skipped;
            return result.Data.Select(a=>Convert.ToBase64String(a)).ToArray();
        }finally{Cleanup();}
    }
}
