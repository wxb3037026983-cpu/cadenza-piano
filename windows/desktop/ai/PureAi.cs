using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

// Scheme A: a pure-AI recogniser.  This partial class is compiled only into the
// NEURAL (preview / candidate) build.  It never invokes Audiveris, the embedded
// MusicXML reader, an edition or TryNeural.
sealed partial class Job {
    readonly bool pureAI,pureGpu;
    public string AiInfo;

    sealed class AiAttempt {
        public string Requested,Device,Reason;
        public long ElapsedMs;
        public int ExitCode=-1;
        public bool Ok;
    }
    sealed class AiPageRun {
        public int Page,ReportedTotal;
        public string Requested,Device,FallbackReason,RawSha256;
        public bool Fallback;
        public long ElapsedMs,RawBytes;
        public List<AiAttempt> Attempts=new List<AiAttempt>();
    }
    sealed class AiProcessResult {
        public bool Ok,TimedOut,Started;
        public int ExitCode=-1;
        public long ElapsedMs;
        public string Stderr="",LaunchError;
    }

    static string AiJson(string value){
        if(value==null)return "null";
        var sb=new StringBuilder("\"");
        foreach(char c in value){
            if(c=='"'||c=='\\'){sb.Append('\\');sb.Append(c);}
            else if(c=='\n')sb.Append("\\n");
            else if(c=='\r')sb.Append("\\r");
            else if(c=='\t')sb.Append("\\t");
            else if(c<32)sb.Append("\\u").Append(((int)c).ToString("x4"));
            else sb.Append(c);
        }
        return sb.Append('"').ToString();
    }
    static string AiLastLine(string text){
        if(String.IsNullOrEmpty(text))return "";
        var lines=text.Replace("\r","\n").Split(new[]{'\n'},StringSplitOptions.RemoveEmptyEntries);
        for(int i=lines.Length-1;i>=0;i--){string s=lines[i].Trim();if(s.Length>0)return s.Length>260?s.Substring(0,260):s;}
        return "";
    }
    static string AiLineContaining(string text,string needle){
        if(String.IsNullOrEmpty(text))return "";
        foreach(string raw in text.Replace("\r","\n").Split('\n')){
            string s=raw.Trim();
            if(s.IndexOf(needle,StringComparison.OrdinalIgnoreCase)>=0)return s.Length>260?s.Substring(0,260):s;
        }
        return "";
    }
    static bool AiInputFailure(string stderr){
        if(String.IsNullOrEmpty(stderr))return false;
        return stderr.Contains("Pages outside document")||stderr.Contains("Unexpected image page")||
            stderr.Contains("No pitched staff")||stderr.Contains("Bad input")||
            stderr.IndexOf("password",StringComparison.OrdinalIgnoreCase)>=0||
            stderr.Contains("No module named")||stderr.Contains("can not be opened")||
            stderr.Contains("cannot be opened");
    }
    string AiFailureReason(AiProcessResult r){
        if(r.LaunchError!=null)return "无法启动离线读谱程序："+r.LaunchError;
        if(r.TimedOut)return "单页读取超时";
        string err=r.Stderr??"";
        if(err.Contains("No module named")){
            string s=AiLineContaining(err,"No module named");
            return "离线模型或 Python 依赖缺失"+(s.Length>0?"（"+s+"）":"");
        }
        if(err.Contains("Pages outside document"))return "所选页码超出 PDF 的页数";
        if(err.Contains("Unexpected image page"))return "五线谱图片只能按第 1 页识别";
        if(err.Contains("No pitched staff"))return "没有读到可用的五线谱或音符";
        if(err.Contains("Bad input"))return "纯 AI 读谱参数无效";
        if(Regex.IsMatch(err,"password|encrypted",RegexOptions.IgnoreCase))return "PDF 有密码保护或无法读取";
        string last=AiLastLine(err);
        if(last.Length>0)return last;
        return "读谱进程异常退出（退出码 "+r.ExitCode+"）";
    }

    AiProcessResult RunAiProcess(string exe,string arguments,int timeoutMs,Action<string> onLine){
        var result=new AiProcessResult();
        var sw=Stopwatch.StartNew();
        var err=new StringBuilder();
        var si=new ProcessStartInfo(exe,arguments){
            WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,
            RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8};
        si.EnvironmentVariables["APPDATA"]=dir;si.EnvironmentVariables["LOCALAPPDATA"]=dir;
        si.EnvironmentVariables["TEMP"]=dir;si.EnvironmentVariables["TMP"]=dir;
        si.EnvironmentVariables["OMP_NUM_THREADS"]="4";
        si.EnvironmentVariables["PYTHONIOENCODING"]="utf-8";
        using(var p=new Process()){
            p.StartInfo=si;
            p.OutputDataReceived+=delegate(object sender,DataReceivedEventArgs e){
                if(String.IsNullOrEmpty(e.Data))return;
                try{if(onLine!=null)onLine(e.Data);}catch{}
            };
            p.ErrorDataReceived+=delegate(object sender,DataReceivedEventArgs e){
                if(String.IsNullOrEmpty(e.Data))return;
                lock(err){if(err.Length<120000)err.Append(e.Data).Append('\n');}
            };
            lock(gate){
                if(cancelled){result.Stderr="cancelled";return result;}
                try{p.Start();child=p;result.Started=true;}catch(Exception ex){result.LaunchError=ex.Message;return result;}
            }
            bool exited=false;
            try{
                p.BeginOutputReadLine();p.BeginErrorReadLine();
                exited=p.WaitForExit(timeoutMs);
                if(!exited){
                    result.TimedOut=true;
                    try{if(!p.HasExited)p.Kill();}catch{}
                    try{p.WaitForExit(5000);}catch{}
                }else p.WaitForExit();
            }catch(Exception ex){result.LaunchError=ex.Message;}
            finally{lock(gate){if(child==p)child=null;}}
            sw.Stop();result.ElapsedMs=sw.ElapsedMilliseconds;
            if(exited){try{result.ExitCode=p.ExitCode;}catch{}}
            lock(err)result.Stderr=err.ToString();
            result.Ok=!cancelled&&!result.TimedOut&&String.IsNullOrEmpty(result.LaunchError)&&exited&&result.ExitCode==0;
        }
        return result;
    }
#if QA
    void CopyAiTrace(){
        string td=Environment.GetEnvironmentVariable("CADENZA_AI_TRACE_DIR");
        if(String.IsNullOrWhiteSpace(td))return;
        try{
            Directory.CreateDirectory(td);
 string[] patterns={"read*.musicxml","read*.marks.json","ai.mxl","ai-report.json","ai-report.txt","ai-telemetry.json","ai-error.txt","ai-error-stderr.txt","ai-history.txt"};
            foreach(string pattern in patterns)
                foreach(string file in Directory.GetFiles(dir,pattern))
                    File.Copy(file,Path.Combine(td,Path.GetFileName(file)),true);
            if(!File.Exists(Path.Combine(td,"ai-report.txt"))){
                File.WriteAllText(Path.Combine(td,"trace-status.txt"),AiInfo==null?"no ai-report":"aiinfo present",new UTF8Encoding(false));
            }
        }catch(Exception ex){try{File.AppendAllText(Path.Combine(Entry.Root,"qa-trace-error.txt"),ex.ToString()+"\r\n",new UTF8Encoding(false));}catch{}}
    }
#else
    void CopyAiTrace(){}
#endif

    public string[] TranscribePureAi(IProgress<string> status){
        try{
            var home=Path.Combine(Entry.Runtime,"AI");
            var exe=Path.Combine(home,"python.exe");
            var reader=Path.Combine(home,"read_page.py");
            var assembler=Path.Combine(home,"ai_assemble.py");
            foreach(var must in new[]{exe,reader,assembler,Path.Combine(home,"python312.dll")}){
                if(!File.Exists(must))throw new InvalidDataException("纯 AI 识谱组件不完整：缺少 runtime\\AI 中的 "+Path.GetFileName(must)+"。请重新解压完整程序包。");
            }
            if(extension=="png"&&range!=""&&range!="1")throw new InvalidDataException("五线谱图片只能作为第 1 页识别。");
            if(cancelled)return new string[0];
            int start=1,total=0;
            if(extension=="pdf"){
                if(range.Length>0){
                    var rr=range.Split('-');start=Int32.Parse(rr[0],CultureInfo.InvariantCulture);
                    total=rr.Length>1?Int32.Parse(rr[1],CultureInfo.InvariantCulture):start;
                }
            }else{start=1;total=1;}
            if(start<1||start>9999||(total!=0&&(total<start||total>9999)))throw new InvalidDataException("纯 AI 页码范围无效。");
            int timeoutMs=300000;
            int custom;
            if(Int32.TryParse(Environment.GetEnvironmentVariable("CADENZA_AI_TIMEOUT_MS"),out custom))timeoutMs=Math.Max(10000,Math.Min(3600000,custom));
            bool gpu=pureGpu;
            var pages=new List<AiPageRun>();
            var all=Stopwatch.StartNew();
            int page=start;
            while(true){
                if(cancelled)return new string[0];
                if(total>0&&page>total)break;
                if(page>9999)throw new InvalidDataException("纯 AI 页码范围超过 9999，未完成。");
                string displayTotal=total>0?total.ToString(CultureInfo.InvariantCulture):"?";
                var run=new AiPageRun{Page=page,Requested=gpu?"gpu":"cpu"};
                var pageSw=Stopwatch.StartNew();
                bool pageOk=false;
                string pageError=null;
                for(int attempt=1;attempt<=2;attempt++){
                    if(cancelled)return new string[0];
                    string mode=gpu?"gpu":"cpu";
                    string wantDevice=gpu?"gpu":"cpu";
                    if(gpu)status.Report(page+","+displayTotal+",AIPAGE,"+attempt);
                    else status.Report(page+","+displayTotal+",AIPAGE,"+(attempt==1?"1":"2"));
                    string readFile=Path.Combine(dir,"read"+page+".musicxml");
                    try{if(File.Exists(readFile))File.Delete(readFile);}catch{}
                    string actual=null;int last=0;
                    var attemptSw=Stopwatch.StartNew();
                    AiProcessResult pr;
#if QA
                    if(gpu&&Environment.GetEnvironmentVariable("CADENZA_QA_SIMULATE_GPU_FAILURE")=="1"){
                        pr=new AiProcessResult{Started=false,ExitCode=1,Stderr="QA simulated DirectML failure: DmlExecutionProvider could not be created",ElapsedMs=0,Ok=false};
                    }else
#endif
                    {
                        string arguments="-I -B -X utf8 -u "+Quote(reader)+" "+mode+" "+extension+" "+page+" "+start+" "+total;
                        pr=RunAiProcess(exe,arguments,timeoutMs,delegate(string line){
                            try{File.AppendAllText(Path.Combine(dir,"ai-history.txt"),line+"\r\n",Encoding.UTF8);}catch{}
                            if(line.StartsWith("TOTAL ",StringComparison.Ordinal)){
                                string rest=line.Substring(6).Trim();
                                if(Regex.IsMatch(rest,"^[1-9][0-9]{0,3}$"))Int32.TryParse(rest,out last);
                            }else if(line=="PAGE gpu"||line=="PAGE cpu"){
                                actual=line.Substring(5);
                            }
                        });
                    }
                    attemptSw.Stop();
                    var at=new AiAttempt{Requested=mode,Device=mode,ElapsedMs=attemptSw.ElapsedMilliseconds,ExitCode=pr.ExitCode,Ok=false,Reason=null};
                    run.Attempts.Add(at);
                    if(cancelled)return new string[0];
                    if(pr.Ok){
                        at.Ok=true;
                        if(actual!="cpu"&&actual!="gpu"){
                            pageError="读谱进程没有按要求报告实际设备（TOTAL/PAGE）";
                            at.Ok=false;at.Reason=pageError;
                        }else if(last<page||last>9999){
                            pageError="读谱进程没有报告有效总页数（TOTAL）";
                            at.Ok=false;at.Reason=pageError;
                        }else if(total>0&&last!=total){
                            pageError="总页数与请求不一致（请求 "+total+"，读到 "+last+"）";
                            at.Ok=false;at.Reason=pageError;
                        }else if(!File.Exists(readFile)||new FileInfo(readFile).Length==0){
                            pageError="读谱进程结束但没有生成第 "+page+" 页的原始 MusicXML";
                            at.Ok=false;at.Reason=pageError;
                        }else{
                            total=last;
                            run.ReportedTotal=last;run.Device=actual;
                            if(wantDevice=="gpu"&&actual=="cpu"){
                                run.Fallback=true;run.FallbackReason="显卡辅助未能启用（运行库回退 CPU）；同一模型已改用 CPU 完成本页";
                                gpu=false;
                                status.Report(page+","+displayTotal+",AIFALLBACK,2");
                            }
                            run.ElapsedMs=pageSw.ElapsedMilliseconds;pageOk=true;
                        }
                    }else{
                        string why=AiFailureReason(pr);
                        at.Reason=why;
                        if(wantDevice=="gpu"&&!AiInputFailure(pr.Stderr)){
                            try{File.AppendAllText(Path.Combine(dir,"ai-history.txt"),"GPU attempt failed page "+page+": "+why+"\r\n",Encoding.UTF8);}catch{}
                            run.Fallback=true;run.FallbackReason=why;gpu=false;
                            status.Report(page+","+(total>0?total.ToString(CultureInfo.InvariantCulture):"?")+",AIFALLBACK,2");
                            continue;
                        }
                        pageError=why;
                        pageOk=false;
                    }
#if QA
                    if(!pr.Ok&&!String.IsNullOrEmpty(pr.Stderr)){
                        try{File.AppendAllText(Path.Combine(dir,"ai-error-stderr.txt"),pr.Stderr,Encoding.UTF8);}catch{}
                    }
#endif
                    break;
                }
                if(!pageOk){
                    run.ElapsedMs=pageSw.ElapsedMilliseconds;
                    throw new InvalidDataException("纯 AI 读谱未完成（第 "+page+" 页）："+(pageError??"读谱进程未成功")+"。未生成可演奏谱，未调用常规识谱或校订谱。");
                }
                try{
                    using(var fs=File.OpenRead(Path.Combine(dir,"read"+page+".musicxml")))
                    using(var sha=SHA256.Create()){
                        var hash=sha.ComputeHash(fs);var sb=new StringBuilder();
                        foreach(byte b in hash)sb.Append(b.ToString("x2"));
                        run.RawSha256=sb.ToString();
                        run.RawBytes=fs.Length;
                    }
                }catch{}
                pages.Add(run);page++;
            }
            if(pages.Count==0)throw new InvalidDataException("纯 AI 没有读到任何页面，未完成。");
            all.Stop();
            // Telemetry is evidence, not a repair channel: it only records what
            // happened (requested/actual device, wall time, attempts, hashes).
            var tsb=new StringBuilder();tsb.Append("{\"requested\":").Append(AiJson(pureGpu?"gpu":"cpu"));
            var devices=pages.Select(x=>x.Device).Where(x=>!String.IsNullOrEmpty(x)).Distinct().ToList();
            tsb.Append(",\"devices\":[");for(int i=0;i<devices.Count;i++){if(i>0)tsb.Append(',');tsb.Append(AiJson(devices[i]));}
            tsb.Append("],\"fallbacks\":").Append(pages.Count(x=>x.Fallback).ToString(CultureInfo.InvariantCulture));
            tsb.Append(",\"retriedPages\":[");
            bool first=true;foreach(var prun in pages){if(!prun.Fallback)continue;if(!first)tsb.Append(',');first=false;tsb.Append(prun.Page.ToString(CultureInfo.InvariantCulture));}
            tsb.Append("],\"totalElapsedMs\":").Append(all.ElapsedMilliseconds.ToString(CultureInfo.InvariantCulture));
            tsb.Append(",\"pages\":[");
            for(int i=0;i<pages.Count;i++){
                var fr=pages[i];if(i>0)tsb.Append(',');
                tsb.Append("{\"page\":").Append(fr.Page.ToString(CultureInfo.InvariantCulture));
                tsb.Append(",\"requested\":").Append(AiJson(fr.Requested));
                tsb.Append(",\"device\":").Append(AiJson(fr.Device));
                tsb.Append(",\"fallback\":").Append(fr.Fallback?"true":"false");
                tsb.Append(",\"fallbackReason\":").Append(AiJson(fr.FallbackReason));
                tsb.Append(",\"elapsedMs\":").Append(fr.ElapsedMs.ToString(CultureInfo.InvariantCulture));
                tsb.Append(",\"rawSha256\":").Append(AiJson(fr.RawSha256));
                tsb.Append(",\"rawBytes\":").Append(fr.RawBytes.ToString(CultureInfo.InvariantCulture));
                tsb.Append(",\"attempts\":[");
                for(int j=0;j<fr.Attempts.Count;j++){
                    var at=fr.Attempts[j];if(j>0)tsb.Append(',');
                    tsb.Append("{\"requested\":").Append(AiJson(at.Requested)).Append(",\"device\":").Append(AiJson(at.Device))
                       .Append(",\"exitCode\":").Append(at.ExitCode.ToString(CultureInfo.InvariantCulture))
                       .Append(",\"elapsedMs\":").Append(at.ElapsedMs.ToString(CultureInfo.InvariantCulture))
                       .Append(",\"ok\":").Append(at.Ok?"true":"false")
                       .Append(",\"reason\":").Append(AiJson(at.Reason)).Append('}');
                }
                tsb.Append("]}");
            }
            tsb.Append("]}");
            File.WriteAllText(Path.Combine(dir,"ai-telemetry.json"),tsb.ToString(),new UTF8Encoding(false));
            if(cancelled)return new string[0];
            status.Report(",,AICHECK");
            string asm="-I -B -X utf8 "+Quote(assembler)+" --dir "+Quote(dir)+" --start "+start.ToString(CultureInfo.InvariantCulture)+
                " --total "+total.ToString(CultureInfo.InvariantCulture)+" --out ai.mxl --report ai-report.json --text ai-report.txt --telemetry ai-telemetry.json";
            var ar=RunAiProcess(exe,asm,180000,delegate{});
            if(cancelled)return new string[0];
            if(!ar.Ok){
                string msg="";
                try{if(File.Exists(Path.Combine(dir,"ai-error.txt")))msg=File.ReadAllText(Path.Combine(dir,"ai-error.txt"),Encoding.UTF8).Trim();}catch{}
                if(msg.Length==0)msg=AiLastLine(ar.Stderr);
                if(msg.Length==0)msg="校验进程异常退出（退出码 "+ar.ExitCode+"）";
                try{File.WriteAllText(Path.Combine(dir,"ai-error-stderr.txt"),ar.Stderr??"",Encoding.UTF8);}catch{}
                throw new InvalidDataException("纯 AI 拼接/校验未完成："+msg+" 未生成可演奏谱。");
            }
            string mxl=Path.Combine(dir,"ai.mxl"),rep=Path.Combine(dir,"ai-report.json"),txt=Path.Combine(dir,"ai-report.txt");
            if(!File.Exists(mxl)||!File.Exists(rep)||new FileInfo(mxl).Length==0||new FileInfo(mxl).Length>20000000)
                throw new InvalidDataException("纯 AI 生成结果缺失或超过 20 MB，未完成。请按页码分段导入。");
            AiInfo=File.ReadAllText(rep,Encoding.UTF8);
            if(AiInfo.IndexOf("\"schema\": \"cadenza.schemeA.report/1\"",StringComparison.Ordinal)<0)
                throw new InvalidDataException("纯 AI 校验报告格式无法识别，未完成。");
            Report=File.Exists(txt)?File.ReadAllText(txt,Encoding.UTF8).Trim():"";
            Skipped=false;
            return new[]{Convert.ToBase64String(File.ReadAllBytes(mxl))};
        }catch(InvalidDataException){throw;}
        catch(Exception ex){throw new InvalidDataException("纯 AI 识谱内部错误："+ex.Message);}
        finally{CopyAiTrace();}
    }
}
