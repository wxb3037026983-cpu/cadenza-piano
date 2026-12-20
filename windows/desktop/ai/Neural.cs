using System;
using System.IO;
using System.Text.RegularExpressions;

sealed partial class Job {
    readonly string engine;

    // Workers get only the temporary score and generated XML. No title,
    // original filename, library key or reference performance is supplied.
    byte[] TryNeural(byte[] prior,IProgress<string> status){
        try {
            var home=Path.Combine(Entry.Runtime,"AI");
            var exe=Path.Combine(home,"python.exe");
            var read="-I -B -X utf8 "+Quote(Path.Combine(home,"read_page.py"))+" ";
            string[] pages=range.Split('-');
            int start=range==""?1:Int32.Parse(pages[0]);
            int stop=range==""?0:Int32.Parse(pages[pages.Length-1]);
            bool gpu=engine=="gpu",fallback=false;
            int total=stop;
            for(int page=start;page<=9999;page++){
                if(cancelled)return null;
                status.Report(page+","+total+",NEURAL");
                int last=0;
                string actual=null;
                bool ok=false;
                for(int turn=0;turn<2&&!cancelled;turn++){
                    last=0;actual=null;
                    var args=read+(gpu?"gpu":"cpu")+" "+extension+" "+page+" "+start+" "+stop;
                    ok=Run(exe,args,line=>{
                        if(Regex.IsMatch(line,@"^TOTAL [1-9]\d{0,3}$"))last=Int32.Parse(line.Substring(6));
                        if(line=="PAGE gpu"||line=="PAGE cpu")actual=line.Substring(5);
                    },180000);
                    ok=ok&&actual!=null&&last>=page&&(total==0||total==last)&&File.Exists(Path.Combine(dir,"read"+page+".musicxml"));
                    if(ok||!gpu||cancelled)break;
                    status.Report(page+","+total+",CPUFALLBACK");
                    gpu=false;fallback=true;
                }
                if(!ok){
                    if(!cancelled)AddReport("第 "+page+" 页未能完成 AI 复核，保留常规识别结果。");
                    return null;
                }
                if(gpu&&actual=="cpu"){gpu=false;fallback=true;}
                total=last;
                if(page==total)break;
            }
            if(cancelled)return null;
            status.Report(",,CONSENSUS");
            if(prior!=null)File.WriteAllBytes(Path.Combine(dir,"prior.mxl"),prior);
            #if QA
            if(prior!=null)File.WriteAllBytes(Path.Combine(Entry.Root,"qa-prior.mxl"),prior);
            if(total==start)File.Copy(Path.Combine(dir,"read"+start+".musicxml"),Path.Combine(Entry.Root,"qa-ai.musicxml"),true);
            #endif
            string message=null;
            bool use=false;
            var done=Run(exe,"-I -B -X utf8 "+Quote(Path.Combine(home,"fuse.py"))+" "+start+" "+total,line=>{
                if(line.StartsWith("REPORT ",StringComparison.Ordinal))message=line.Substring(7);
                if(line=="USE")use=true;
            },120000);
            var output=new FileInfo(Path.Combine(dir,"ai.mxl"));
            if(!done||message==null||use&&(!output.Exists||output.Length==0||output.Length>20000000)){
                if(!cancelled)AddReport("AI 复核未完成，保留常规识别结果。");
                return null;
            }
            AddReport((fallback?"显卡辅助不可用，已切换 CPU。":gpu?"本机 AI（显卡辅助）。":"本机 AI（CPU）。")+message);
            return use?File.ReadAllBytes(output.FullName):null;
        }catch(Exception){
            if(!cancelled)AddReport("未能运行本机 AI，已回到常规识别。");
            return null;
        }
    }
}
