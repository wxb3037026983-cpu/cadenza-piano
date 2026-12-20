using System;
using System.IO;
using System.Text;
using System.Linq;
using System.IO.Compression;
using System.Xml;
using System.Xml.Linq;
using System.Text.RegularExpressions;

static class Reader {
    public static XDocument SafeRead(Stream s){
        using(var xml=XmlReader.Create(s,new XmlReaderSettings{XmlResolver=null,DtdProcessing=DtdProcessing.Ignore,MaxCharactersInDocument=32000000}))
            return XDocument.Load(xml);
    }
    public static XDocument Read(ZipArchiveEntry entry){
        if(entry==null||entry.Length>32000000)throw new InvalidDataException();
        using(var s=entry.Open())return SafeRead(s);
    }
    static ZipArchiveEntry Root(ZipArchive z){
        if(z.Entries.Count>4096)return null;
        var container=z.GetEntry("META-INF/container.xml");
        if(container!=null){
            var root=Read(container).Descendants().FirstOrDefault(n=>n.Name.LocalName=="rootfile");
            if(root!=null)return z.GetEntry((string)root.Attribute("full-path"));
        }
        return z.Entries.FirstOrDefault(e=>!e.FullName.StartsWith("META-INF/")&&Regex.IsMatch(e.FullName,@"\.(musicxml|xml)$",RegexOptions.IgnoreCase));
    }
    static byte[] Wrap(XDocument xml){
        using(var output=new MemoryStream()){
            using(var z=new ZipArchive(output,ZipArchiveMode.Create,true)){
                using(var s=new StreamWriter(z.CreateEntry("META-INF/container.xml").Open(),new UTF8Encoding(false)))
                    s.Write("<container><rootfiles><rootfile full-path=\"score.musicxml\" media-type=\"application/vnd.recordare.musicxml+xml\"/></rootfiles></container>");
                using(var s=z.CreateEntry("score.musicxml").Open())xml.Save(s,SaveOptions.DisableFormatting);
            }
            return output.ToArray();
        }
    }
    public static byte[] VerifiedScore(byte[] data){
        XDocument xml;
        using(var src=new MemoryStream(data)){
            if(data[0]==80&&data[1]==75){
                using(var archive=new ZipArchive(src,ZipArchiveMode.Read))xml=Read(Root(archive));
            }else xml=SafeRead(src);
        }
        if(xml.Root==null||(xml.Root.Name.LocalName!="score-partwise"&&xml.Root.Name.LocalName!="score-timewise")
            ||!xml.Descendants().Any(x=>x.Name.LocalName=="pitch")||!xml.Descendants().Any(x=>x.Name.LocalName=="measure"))return null;
        var packed=Wrap(xml);
        return packed.Length<20000000?packed:null;
    }
    public static int Main(string[] args){
        try{
            Console.OutputEncoding=new UTF8Encoding(false);
            if(args[0]=="embed"){
                using(var pdf=new PdfSource(args[1])){
                    var data=pdf.Attachment();
                    if(data!=null)File.WriteAllBytes(args[2],data);
                }
            }else if(args[0]=="raster"){
                using(var pdf=new PdfSource(args[1]))pdf.RasterBook(args[2],int.Parse(args[3]));
            }else if(args[0]=="photo"){
                Photo.Improve(args[1],args[2],int.Parse(args[3]));
            }else if(args[0]=="marks"){
                using(var z=ZipFile.OpenRead(args[2]))
                using(var mxl=ZipFile.OpenRead(args[3]))
                using(var pdf=args[1].EndsWith(".pdf",StringComparison.OrdinalIgnoreCase)?new PdfSource(args[1]):null)
                using(var ocr=new Ocr()){
                    var xml=Read(Root(mxl));
                    var analyzer=new Directions();
                    if(analyzer.Improve(z,xml,pdf,ocr)){
                        File.WriteAllBytes(args[4],Wrap(xml));
                        Console.WriteLine(analyzer.Report);
                    }
                }
            }
            return 0;
        }catch(Exception ex){Console.Error.WriteLine(ex.ToString());return 2;}
    }
}
