// Compiled only for -QA. Reuse the same QA output directory for --library then
// --offline-library. The second process refuses every attempted score download.
using System;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

sealed partial class PianoWindow {
    int qaScores;
    bool BlockScoreRequests {get {return args.Length>0&&args[0]=="--offline-library";}}

    async Task VerifyOnline(CoreWebView2 view,string folder,string log) {
        var offline=BlockScoreRequests;
        string label=offline?"replay":"live";
        string result=Path.Combine(folder,label+".json");
        string midi=Path.Combine(folder,"saved.mid");
        view.DownloadStarting+=(s,a)=>{
            a.Handled=true;
            a.ResultFilePath=midi;
        };
        string script;
        using(var file=typeof(PianoWindow).Assembly.GetManifestResourceStream("Cadenza.CheckOnline"))
        using(var reader=new StreamReader(file))script=reader.ReadToEnd();
        await view.ExecuteScriptAsync("window.testOffline="+(offline?"true":"false")+";\n"+script);
        int last=-1;
        for(int i=0;i<650;i++){
            await Task.Delay(200);
            string summary=await view.ExecuteScriptAsync("window.libraryTest||{}");
            if(summary.Length!=last){
                File.WriteAllText(result,summary);last=summary.Length;
            }
            var snap=QaTrim(await view.ExecuteScriptAsync("window.takeLibraryShot||''"));
            if(snap!=""&&snap.Length<24){
                await QaShot(view,Path.Combine(folder,label+"-"+snap+".png"));
                await view.ExecuteScriptAsync("window.takeLibraryShot=''");
            }
            if(summary.Contains("\"ok\":false"))throw new Exception(summary);
            if(!summary.Contains("\"ok\":true"))continue;
            int requests=qaScores;
            File.AppendAllText(log,label+" network requests: "+requests+"\n");
            if(requests!=(offline?0:5))throw new Exception("Request count "+requests);
            if(!offline){
                for(int k=0;k<35&&!File.Exists(midi);k++)await Task.Delay(200);
                ScoreCatalog.Verify(ScoreCatalog.Find("1777"),File.ReadAllBytes(midi));
            }
            File.AppendAllText(log,"PASS "+label+"\n");
            return;
        }
        throw new TimeoutException("Online library test did not finish.");
    }
}
