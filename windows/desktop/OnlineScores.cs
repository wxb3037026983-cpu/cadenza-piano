// Optional, user-initiated MIDI downloads. The WebView can request a number,
// never a URL, path, destination, request header or script.
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

sealed partial class PianoWindow {
    CancellationTokenSource scoreRequest;
    string scoreRequestID;

    void CancelScoreRequest() {
        var pending = scoreRequest;
        scoreRequest = null;
        scoreRequestID = null;
        if(pending != null) pending.Cancel();
    }

    async Task OnlineMessage(string op, string id, string key) {
        if(op == "stopScore") {
            if(id == scoreRequestID) CancelScoreRequest();
            return;
        }
        if(active != null || scoreRequest != null) {
            Post("scoreError|" + id + "|另一份乐谱正在处理，请稍后再试。");
            return;
        }
        using(var pending = new CancellationTokenSource()) {
            string response;
            scoreRequestID = id;
            scoreRequest = pending;
            try {
                var item = Mutopia.Find(key);
                byte[] midi = await Mutopia.Fetch(item, pending.Token);
                response = "scoreData|" + id + "|" + Convert.ToBase64String(midi);
            } catch(InvalidDataException ex) {
                response = "scoreError|" + id + "|" + ex.Message;
            } catch(OperationCanceledException) {
                response = "scoreError|" + id + "|下载超时。请检查网络后重试，已下载的曲目仍可演奏。";
            } catch(Exception) {
                response = "scoreError|" + id + "|暂时连不上 Mutopia。请检查网络后重试，或从“已下载”中选曲。";
            }
            if(scoreRequest != pending) return;  // Cancelled, closed or navigated.
            scoreRequest = null;
            scoreRequestID = null;
            Post(response);
        }
    }
}

static class Mutopia {
    public sealed class Item {
        public int id {get;set;}
        public string path {get;set;}
        public string sha256 {get;set;}
        public int bytes {get;set;}
    }
    const int Limit = 256 * 1024;
    const string Origin = "https://www.mutopiaproject.org/ftp/";
    static readonly Lazy<Dictionary<string,Item>> entries =
        new Lazy<Dictionary<string,Item>>(ReadCatalog);
    static readonly Lazy<HttpClient> http = new Lazy<HttpClient>(CreateHttp);

    static Dictionary<string,Item> ReadCatalog() {
        using(var input = Assembly.GetExecutingAssembly().GetManifestResourceStream("Cadenza.Catalog"))
        using(var reader = new StreamReader(input, Encoding.UTF8)) {
            var items = new JavaScriptSerializer().Deserialize<Item[]>(reader.ReadToEnd());
            var dict = new Dictionary<string,Item>(StringComparer.Ordinal);
            foreach(Item item in items) {
                if(item.id < 1 || item.bytes < 22 || item.bytes > Limit ||
                   !Regex.IsMatch(item.path, @"\A(?:[a-zA-Z0-9_-][a-zA-Z0-9_.-]*/)+[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.mid\z") ||
                   !Regex.IsMatch(item.sha256, @"\A[0-9a-f]{64}\z"))
                    throw new InvalidDataException("曲目索引无效，请重新解压完整的 Cadenza。");
                dict.Add(item.id.ToString(System.Globalization.CultureInfo.InvariantCulture),item);
            }
            return dict;
        }
    }

    public static Item Find(string key) {
        Item result;
        if(!Regex.IsMatch(key,@"\A[1-9][0-9]{0,6}\z") || !entries.Value.TryGetValue(key,out result))
            throw new InvalidDataException("当前曲库不包含这首曲目。");
        return result;
    }

    static HttpClient CreateHttp() {
        // Older .NET Framework applications might otherwise offer only TLS 1.0.
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        var handler = new HttpClientHandler {
            AllowAutoRedirect=false, UseCookies=false, UseDefaultCredentials=false,
            AutomaticDecompression=DecompressionMethods.None
        };
        var client = new HttpClient(handler);
        client.Timeout = Timeout.InfiniteTimeSpan;
        client.MaxResponseContentBufferSize = Limit;
        client.DefaultRequestHeaders.UserAgent.ParseAdd("Cadenza/1.6");
        return client;
    }

    public static void Verify(Item item, byte[] data) {
        if(data.Length == item.bytes && data.Length >= 22 &&
           data[0]==77 && data[1]==84 && data[2]==104 && data[3]==100) {
            using(var hash=SHA256.Create()) {
                string hex=BitConverter.ToString(hash.ComputeHash(data)).Replace("-","");
                if(String.Equals(hex,item.sha256,StringComparison.OrdinalIgnoreCase))return;
            }
        }
        throw new InvalidDataException("文件不完整或曲源版本已变化，未导入。请稍后重试或换一首。");
    }

    public static async Task<byte[]> Fetch(Item item, CancellationToken token) {
        // No cross-host redirects or cookies. Buffering is capped and cancellable.
        // Retry a transient connection failure once, never retry changed content.
        for(int attempt=0;;attempt++) {
            token.ThrowIfCancellationRequested();
            using(var timeout=CancellationTokenSource.CreateLinkedTokenSource(token)) {
                timeout.CancelAfter(TimeSpan.FromSeconds(12));
                try {
                    using(var res=await http.Value.GetAsync(Origin+item.path, HttpCompletionOption.ResponseContentRead,timeout.Token).ConfigureAwait(false)) {
                        if(res.StatusCode!=HttpStatusCode.OK) {
                            if((int)res.StatusCode>=500)throw new HttpRequestException();
                            if((int)res.StatusCode==429)throw new InvalidDataException("曲源暂时繁忙，请稍后再试。");
                            throw new InvalidDataException("曲源暂时无法提供此文件，请稍后重试或换一首。");
                        }
                        byte[] data=await res.Content.ReadAsByteArrayAsync().ConfigureAwait(false);
                        token.ThrowIfCancellationRequested();
                        Verify(item,data);
                        return data;
                    }
                } catch(HttpRequestException) {
                    if(attempt!=0)throw;
                } catch(OperationCanceledException) {
                    if(token.IsCancellationRequested || attempt!=0)throw;
                }
            }
            await Task.Delay(450,token).ConfigureAwait(false);
        }
    }
}
