using System;
using System.IO;
using System.Text;
using System.Linq;
using System.IO.Compression;
using System.Drawing;
using System.Collections.Generic;
using System.Xml.Linq;
using System.Text.RegularExpressions;
using System.Globalization;

sealed class Directions {
    static double N(XElement item,string key,double fallback=0){
        double v;
        return item!=null&&double.TryParse((string)item.Attribute(key),NumberStyles.Float,CultureInfo.InvariantCulture,out v)?v:fallback;
    }
    static double Fraction(string token){
        if(string.IsNullOrEmpty(token))return 0;
        string[] t=token.Split('/');
        return double.Parse(t[0],CultureInfo.InvariantCulture)/(t.Length==1?1:double.Parse(t[1],CultureInfo.InvariantCulture));
    }
    static Regex tempo=new Regex(@"\b(?:larghissimo|grave|largo|lento|larghetto|adagio|adagietto|andante|andantino|moderato|allegretto|allegro|vivace|vivacissimo|presto|prestissimo)\b",RegexOptions.IgnoreCase);
    // Restrict foreign-language suggestions to the opening band. Descriptive
    // words also occur in lyrics, while a number always has priority.
    static readonly Regex verbalTempo=new Regex(@"^\s*(?:very\s+slow(?:ly)?|not\s+too\s+fast|moderately\s+(?:fast|slow)|very\s+fast|slowly|slow|moderately|briskly|brightly|lively|quickly|fast|tr[eè]s\s+lent|pas\s+(?:trop\s+)?vite|assez\s+vite|très\s+vite|lentement|modérément|modéré|gaiement|vivement|vite|sehr\s+langsam|nicht\s+zu\s+schnell|sehr\s+schnell|langsam|mäßig|mässig|ruhig|munter|lebhaft|schnell|rasch)\b",RegexOptions.IgnoreCase);
    static Regex change=new Regex(@"\b(?:(?:poco|molto|sempre)\s+)?(?:leggiere|leggiero|legato|marcato|dolce|espressivo|cantabile|rit(?:ardando|enuto)?|rall(?:entando)?|accel(?:erando)?|dim(?:inuendo)?|decresc(?:endo)?|cresc(?:endo)?|perdendo|morendo|smorzando|allargando|a tempo|tempo (?:i|primo)|stringendo|sotto voce|pesante)\b\.?",RegexOptions.IgnoreCase);
    static Regex number=new Regex(@"(?:(?<![A-Za-z])(?<unit>[qQhHJj♩♪])(?<dot>[\.\u00b7]?)\s*(?:=|:|≈)?|M\.?\s*M\.?\s*[=:]?|[Bb][Pp][Mm]\s*[=:]?|=|≈)\s*(?<rate>[2-9]\d|1\d\d|2[0-7]\d)(?!\d)|\b(?<rate>[2-9]\d|1\d\d|2[0-7]\d)\s*[Bb][Pp][Mm]\b");
    static Regex dyn=new Regex(@"^(?:p{1,4}|f{1,4}|mp|mf|sfz?|sfp|fp|sffz|rfz)$");
    static Regex relaxedBeat=new Regex(@"^[\s\.,]*[dJjq♩]\s*[=–−-]\s*(?<rate>[2-9]\d|1\d\d|2[0-7]\d)(?!\d)");
    static Regex pianoWord=new Regex(@"\b(?:sempre|molto|e|ma|più|poco)\s+(?<level>piano|forte)\b",RegexOptions.IgnoreCase);
    static Regex staccato=new Regex(@"\b(?:sempre\s+)?staccato\b",RegexOptions.IgnoreCase);
    static Regex label=new Regex(@"^(?:sempre|poco|molto|piano|forte|con|brio|[2-9]\d|[12]\d\d)$",RegexOptions.IgnoreCase);
    static Regex webAddress=new Regex(@"(?:https?://|www\.|[\w-]+\.(?:com|org|net|edu)\b)",RegexOptions.IgnoreCase);
    // In italic music type, the small open c is easily read as e or o.
    // Require an isolated abbreviation and the internal r and s.
    static Regex crescOcr=new Regex(@"^[ceo]r[eé]s[ceo]\.$",RegexOptions.IgnoreCase);
    // A stem touching a label can split a tempo word into separate OCR boxes.
    // A prefix requests a wider reading. It never sets a speed by itself.
    static readonly Regex tempoPrefix=new Regex(@"^(?:[Aa]ll|[Aa]nd|[Pp]re|[Ll]ar|[Mm]od|[Vv]iv|[Aa]da|[Ll]en|[Gg]ra)[a-zA-Z]{0,6}$");
    sealed class Claim{
        public int Bar,Offset,Confidence;
        public string Kind,Value;
    }
    class Row {
        public int Index,Div;
        public double Top,Upper,Lower,Bottom,Left,Right;
        public XElement Stack,Bar;
    }
    List<Claim> found=new List<Claim>();
    List<Row> rows=new List<Row>();
    int speeds,levels,expression;
    public string Report{
        get{
            var lines=new List<string>();
            if(speeds!=0)lines.Add("速度 "+speeds+" 处");
            if(levels!=0)lines.Add("力度 "+levels+" 处");
            if(expression!=0)lines.Add("表情 "+expression+" 处");
            return "版面复核调整了"+string.Join("、",lines)+"。";
        }
    }
    void ClaimAt(List<Row> system,double x,string kind,string value,int confidence,double interline){
        var m=system.LastOrDefault(a=>x>=a.Left-interline*.35)??system[0];
        double beat=0;
        var slots=m.Stack.Elements("slot").Where(z=>z.Attribute("time-offset")!=null).ToArray();
        if(slots.Length>0&&x>m.Left+N(slots[0],"x-offset")+interline*1.25){
            var slot=slots.OrderBy(z=>Math.Abs(m.Left+N(z,"x-offset")-x)).First();
            beat=4*Fraction((string)slot.Attribute("time-offset"));
            double expected=4*Fraction((string)m.Stack.Attribute("expected"));
            double duration=4*Fraction((string)m.Stack.Attribute("duration"));
            if((m.Stack.Attribute("excess")!=null||m.Index>0&&duration>=expected*.8&&duration<expected)&&slots.Length>4){
                // The OMR voice map is incomplete. Regular, evenly spaced subdivisions
                // still locate the beat when the duration sum is unreliable.
                double first=N(slots[0],"x-offset"),span=m.Right-m.Left-first;
                if(span>0&&expected>0&&slots.Length>=expected*3){
                    double pos=(x-m.Left-first)*expected/span;
                    if(Math.Round(pos)<expected&&Math.Abs(pos-Math.Round(pos))<.15&&Math.Abs(pos-beat)>.35)beat=Math.Round(pos);
                }
            }
            if(beat<0||beat>=expected)beat=0;
        }
        found.Add(new Claim{Bar=m.Index,Offset=(int)Math.Round(beat*m.Div),Kind=kind,Value=value,Confidence=confidence});
    }
    static bool UnderLabel(List<WordBox> text,double x,double y,double gap){
        return text.Any(w=>x>=w.X-gap*.2&&x<=w.R+gap*.2&&y>=w.Y-gap*.18&&y<=w.B+gap*.18);
    }
    // The note recognizer sometimes exports the p in "sempre" or the
    // digits of a metronome marking as an independent dynamic. Remove only
    // standalone dynamics with both coordinates inside a verified text box.
    void FilterLabels(List<Row> system,List<WordBox> text,double gap){
        foreach(var row in system){
            double scale=(row.Right-row.Left)/Math.Max(1,N(row.Bar,"width"));
            if(scale<gap*.075||scale>gap*.13)continue;
            foreach(var dir in row.Bar.Elements("direction").ToArray()){
                var d=dir.Elements("direction-type").Elements("dynamics").FirstOrDefault();
                if(d==null||d.Attribute("default-y")==null||d.Attribute("relative-x")==null||d.Elements().Count()!=1||
                   dir.Elements("direction-type").Count()!=1||dir.Element("direction-type").Elements().Count()!=1||
                   dir.Elements("sound").Attributes().Any(a=>a.Name!="dynamics"))continue;
                var note=dir.ElementsAfterSelf("note").FirstOrDefault();
                double y=((string)dir.Element("staff")=="2"?row.Lower:row.Top)-N(d,"default-y")*scale;
                // A rebuilt MusicXML measure may move a direction before all
                // notes and preserve its time with an offset. Use image-space
                // coordinates first, never the unrelated next note in that case.
                string shape="DYNAMICS_"+d.Elements().First().Name.LocalName.ToUpperInvariant();
                var matches=row.Stack.Parent.Descendants("dynamics").Where(e=>(string)e.Attribute("shape")==shape)
                    .Select(e=>e.Element("bounds")).Where(b=>b!=null&&N(b,"x")>=row.Left-gap*.35&&N(b,"x")<row.Right-gap*.35&&
                    Math.Abs(N(b,"y")+N(b,"h")*.5-y)<gap*.9).Take(2).ToArray();
                double x;
                if(matches.Length==1){
                    x=N(matches[0],"x")+N(matches[0],"w")*.5;
                    y=N(matches[0],"y")+N(matches[0],"h")*.5;
                }else if(matches.Length==0&&dir.Element("offset")==null&&note!=null&&note.Attribute("default-x")!=null)
                    x=row.Left+(N(note,"default-x")+N(d,"relative-x"))*scale;
                else continue;
                if(UnderLabel(text,x,y,gap)){dir.Remove();levels++;}
            }
        }
    }
    void Analyze(List<Row> system,List<WordBox> words,double gap,bool topBand){
        if(words.Count==0)return;
        var rowsOfText=new List<List<WordBox>>();
        foreach(var b in words.Where(w=>w.Text.Length>0&&w.B-w.Y>gap*.4&&w.B-w.Y<gap*5).OrderBy(w=>w.Y)){
            double mid=(b.B+b.Y)/2;
            var row=rowsOfText.LastOrDefault(r=>Math.Abs(mid-(r[0].B+r[0].Y)/2)<gap*.95);
            if(row==null){row=new List<WordBox>();rowsOfText.Add(row);}
            row.Add(b);
        }
        foreach(var row in rowsOfText){
            var line=row.OrderBy(w=>w.X).ToArray();
            for(int k=0;k<line.Length;){
                var at=line[k];int end=k+1;
                while(end<line.Length&&line[end].X-line[end-1].R<(topBand?5.25:2.3)*gap&&end-k<18)end++;
                string text=string.Join(" ",line.Skip(k).Take(end-k).Select(w=>w.Text.Trim())).Trim();
                double x=at.X;
                if(topBand&&x<system[0].Right&&system[0].Index==0)x=system[0].Left;
                var t=tempo.Match(text);var bpm=number.Match(text);
                if(!t.Success&&topBand&&system[0].Index==0&&x==system[0].Left&&at.Quality>=60)
                    t=verbalTempo.Match(text);
                if(!bpm.Success&&topBand&&t.Success&&t.Index<5)
                    bpm=relaxedBeat.Match(text.Substring(t.Index+t.Length));
                #if DIAGNOSTICS
                Console.Error.WriteLine("{0} {1} {2:0},{3:0} {4} {5}",system[0].Index+1,topBand,x,at.Y,at.Quality,text);
                #endif
                if(t.Success&&at.Quality>=35&&text.Length<90&&(!topBand||t.Index<5||bpm.Success))
                    ClaimAt(system,x,"tempo",t.Value,at.Quality,gap);
                if(bpm.Success&&text.Length<95&&(t.Success||bpm.Value.Contains("=")||bpm.Value.Contains("≈")||bpm.Value.ToLowerInvariant().Contains("bpm")||bpm.Value.StartsWith("M")||bpm.Value.StartsWith("♪")||bpm.Value.StartsWith("♩")||at.Quality>=64&&topBand&&k==0)){
                    var raw=int.Parse(bpm.Groups["rate"].Value);
                    string unit=bpm.Groups["unit"].Value.ToLowerInvariant();
                    double rate=raw*(unit=="h"?2.0:unit=="♪"?.5:1.0)*(bpm.Groups["dot"].Value==""?1:1.5);
                    if(rate>=16&&rate<=350&&at.Quality>=20)
                        ClaimAt(system,x,"bpm",rate.ToString("0.##",CultureInfo.InvariantCulture),at.Quality+(bpm.Value.Contains("=")?8:0),gap);
                }
                foreach(Match match in change.Matches(text))
                    if(at.Quality>=42)ClaimAt(system,x,"word",match.Value,at.Quality,gap);
                if(!topBand){
                    var st=staccato.Match(text);var level=pianoWord.Match(text);
                    if(st.Success||level.Success){
                        // Locate the start of the phrase, not the first OCR token,
                        // which may be a nearby stem or articulation.
                        int start=st.Success?st.Index:level.Index;
                        var anchor=line[Math.Min(end-1,k+text.Take(start).Count(c=>c==' '))];
                        if(st.Success&&anchor.Quality>=45)ClaimAt(system,anchor.X,"word",st.Value,anchor.Quality,gap);
                        if(level.Success&&anchor.Quality>=50)ClaimAt(system,anchor.X,"dyn",level.Groups["level"].Value.ToLowerInvariant()=="piano"?"p":"f",anchor.Quality,gap);
                    }
                    for(int n=k;n<end;n++){
                        var b=line[n];var value=b.Text.Trim(' ',',','!','.');
                        if(dyn.IsMatch(value)&&(b.Quality>=95||b.Quality>=64&&value.Length>=2)&&b.B-b.Y>=gap*.82&&b.B-b.Y<=gap*3.45&&end-k<=2)
                            ClaimAt(system,b.X,"dyn",value,b.Quality,gap);
                    }
                }
                k=end;
            }
        }
    }
    void Page(XElement sheet,XElement[] bars,ZipArchiveEntry image,int page,ref int div,PdfSource pdf,Ocr ocr){
        int width=(int)N(sheet.Element("picture"),"width"),height=(int)N(sheet.Element("picture"),"height");
        int gap=(int)N(sheet.Element("scale").Element("interline"),"main");
        if(gap<5||width<150||height<100||(long)width*height>65000000)throw new InvalidDataException();
        var words=pdf==null?new List<WordBox>():pdf.Words(page-1,width,height);
        var systems=new List<List<Row>>();
        foreach(var s in sheet.Descendants("system")){
            var staves=s.Elements("part").SelectMany(p=>p.Elements("staff")).ToArray();
            if(staves.Length<1||staves.Length>2||s.Elements("part").Count()!=1)throw new InvalidDataException();
            var lines=staves.Select(st=>st.Element("lines").Elements("line").Select(l=>l.Elements("point").Average(p=>N(p,"y"))).ToArray()).ToArray();
            var system=new List<Row>();
            foreach(var stack in s.Elements("stack")){
                if((string)stack.Attribute("special")=="CAUTIONARY")continue;
                if(rows.Count>=bars.Length)throw new InvalidDataException();
                var b=bars[rows.Count];
                var val=b.Elements("attributes").Elements("divisions").FirstOrDefault();
                if(val!=null)div=(int)val;
                var row=new Row{Index=rows.Count,Stack=stack,Bar=b,Div=div,Left=N(stack,"left"),Right=N(stack,"right"),
                    Top=lines[0].First(),Upper=lines[0].Last(),Lower=lines.Length>1?lines[1].First():lines[0].Last()+6*gap,Bottom=lines.Last().Last()};
                system.Add(row);rows.Add(row);
            }
            if(system.Count>0)systems.Add(system);
        }
        if(systems.Count==0)return;
        using(var stream=image.Open())
        using(var scan=new Bitmap(stream)){
            for(int i=0;i<systems.Count;i++){
                var system=systems[i];var first=system[0];var last=system.Last();
                var symbols=new List<WordBox>();
                var xml=first.Stack.Parent;
                foreach(var e in xml.Descendants("word")){
                    var box=e.Element("bounds");string val=(string)e.Attribute("value");
                    if(box==null||string.IsNullOrEmpty(val))continue;
                    double x=N(box,"x"),y=N(box,"y");
                    symbols.Add(new WordBox(val,x,y,x+N(box,"w"),y+N(box,"h"),(int)(N(e,"grade")*100)+9));
                }
                var text=symbols.Where(w=>webAddress.IsMatch(w.Text)).ToList();
                for(int band=0;band<2;band++){
                    double top=band==0?Math.Max(i==0?0:systems[i-1][0].Bottom+gap*.75,first.Top-gap*(i==0?16:8)):first.Upper+gap*.5;
                    double bottom=band==0?first.Top-gap*.3:first.Lower-gap*.45;
                    int left=Math.Max(0,(int)first.Left-3*gap),right=Math.Min(width,(int)last.Right+gap);
                    if(bottom-top<gap||right-left<5*gap)continue;
                    Func<WordBox,bool> inside=w=>w.X>=left&&w.X<right&&(w.Y+w.B)/2>=top&&(w.Y+w.B)/2<bottom;
                    Analyze(system,words.Where(inside).ToList(),gap,band==0);
                    Analyze(system,symbols.Where(inside).ToList(),gap,band==0);
                    var zone=new Rectangle(left,(int)top,right-left,(int)(bottom-top));
                    try{
                        var runs=new List<Rectangle>();
                        var glyphs=DynamicGlyphs.Find(scan,zone,gap,runs,band==1);
                        var isolated=new List<WordBox>();
                        foreach(var run in runs){
                            var line=ocr.Read(scan,run,Math.Min(2,Math.Max(.7,38.0/run.Height)),7);
                            #if DIAGNOSTICS
                            Console.Error.WriteLine("run {0} {1}",run,string.Join(" ",line.Select(w=>w.Text+"/"+w.Quality)));
                            #endif
                            if(band==0&&line.Count==1&&tempoPrefix.IsMatch(line[0].Text)&&!tempo.IsMatch(line[0].Text)){
                                foreach(var extension in new double[]{4.4,7.2,10}){
                                    int wide=Math.Min(right-run.X,run.Width+(int)Math.Round(gap*extension));
                                    if(wide<=run.Width)break;
                                    var rect=new Rectangle(run.X,run.Y,wide,run.Height);
                                    var retry=ocr.Read(scan,rect,Math.Min(2,Math.Max(.7,48.0/run.Height)),7);
                                    #if DIAGNOSTICS
                                    Console.Error.WriteLine("extend {0} {1}",rect,string.Join(" ",retry.Select(w=>w.Text+"/"+w.Quality)));
                                    #endif
                                    var token=retry.FirstOrDefault();
                                    if(token==null||token.Quality<35)continue;
                                    var mark=tempo.Match(token.Text);
                                    if(mark.Success&&mark.Index==0&&mark.Value.StartsWith(line[0].Text,StringComparison.OrdinalIgnoreCase)){
                                        ClaimAt(system,token.X,"tempo",mark.Value,token.Quality,gap);break;
                                    }
                                }
                            }
                            foreach(var w in line){
                                if(band==1&&w.Quality>=45&&crescOcr.IsMatch(w.Text))w.Text="cresc.";
                                if(w.Quality>=55&&(label.IsMatch(w.Text.Trim('.',' '))||change.IsMatch(w.Text)||tempo.IsMatch(w.Text)||staccato.IsMatch(w.Text)))text.Add(w);
                                isolated.Add(w);
                            }
                        }
                        Analyze(system,isolated,gap,band==0);
                        foreach(var glyph in glyphs)
                            if(!UnderLabel(text,(glyph.X+glyph.R)/2,(glyph.Y+glyph.B)/2,gap))
                                ClaimAt(system,glyph.X,"dyn",glyph.Text,glyph.Quality,gap);
                        double scale=Math.Min(1.65,Math.Max(.54,18.5/gap));
                        var boxes=ocr.Read(scan,zone,scale,11);
                        Analyze(system,boxes,gap,band==0);
                        if(i==0&&band==0){
                            zone.Width=(int)(zone.Width*.68);
                            Analyze(system,ocr.Read(scan,zone,scale,6),gap,true);
                        }
                    }catch(Exception){}
                }
                FilterLabels(system,text,gap);
                foreach(var e in xml.Descendants("dynamics")){
                    var box=e.Element("bounds");string v=((string)e.Attribute("shape")??"").Replace("DYNAMICS_","").ToLowerInvariant();
                    if(box==null||!dyn.IsMatch(v))continue;
                    double x=N(box,"x"),y=N(box,"y")+N(box,"h")*.5;
                    if(UnderLabel(text,x+N(box,"w")*.5,y,gap))continue;
                    bool between=y>first.Upper&&y<first.Lower;
                    if(N(e,"ctx-grade")>.78||between&&N(e,"grade")>.70)
                        ClaimAt(system,x+(v.StartsWith("sf")?N(box,"w"):0),"dyn",v,91,gap);
                }
            }
        }
    }
    static bool Similar(string a,string b){
        string x=a.ToLowerInvariant().Trim('.',' '),y=b.ToLowerInvariant().Trim('.',' ');
        return x==y||x.Contains(y)||y.Contains(x);
    }
    public bool Improve(ZipArchive omr,XDocument score,PdfSource pdf,Ocr ocr){
        if(score.Root.Elements("part").Count()!=1)return false;
        var bars=score.Root.Element("part").Elements("measure").ToArray();
        int div=1;
        foreach(var item in omr.Entries.Where(e=>Regex.IsMatch(e.FullName,@"^sheet#\d+/sheet#\d+\.xml$")).OrderBy(e=>int.Parse(Regex.Match(e.FullName,@"\d+").Value))){
            int num=int.Parse(Regex.Match(item.FullName,@"\d+").Value);
            var image=omr.GetEntry("sheet#"+num+"/BINARY.png");
            if(image==null)return false;
            Page(Reader.Read(item).Root,bars,image,num,ref div,pdf,ocr);
        }
        if(rows.Count!=bars.Length)return false;
        foreach(var group in found.OrderBy(c=>c.Bar).ThenBy(c=>c.Offset).GroupBy(c=>c.Bar)){
            var row=rows[group.Key];var m=row.Bar;
            var before=m.Elements().FirstOrDefault(x=>x.Name=="note"||x.Name=="backup"||x.Name=="forward");
            if(before==null)continue;
            if(group.Key==0&&group.Any(h=>h.Offset==0&&(h.Kind=="bpm"||h.Kind=="tempo"))){
                var opening=m.Elements("direction").Where(d=>d.Descendants("metronome").Any()||d.Descendants("sound").Any(t=>t.Attribute("tempo")!=null)||d.Descendants("words").Any(t=>tempo.IsMatch(t.Value))).ToArray();
                if(opening.Length==1){
                    var d=opening[0];var met=d.Descendants("per-minute").FirstOrDefault();
                    bool same=group.Any(h=>h.Offset==0&&(h.Kind=="bpm"&&((met!=null&&met.Value.Trim()==h.Value)||d.Descendants("sound").Any(t=>(string)t.Attribute("tempo")==h.Value))||h.Kind=="tempo"&&d.Descendants("words").Any(t=>Similar(t.Value,h.Value))));
                    if(same&&(d.Element("offset")!=null||d.ElementsBeforeSelf("note").Any())){
                        d.Elements("offset").Remove();d.Remove();before.AddBeforeSelf(d);speeds++;
                    }
                }
            }
            foreach(var h in group.OrderByDescending(c=>c.Confidence)){
                XElement mark=null,sound=null;
                if(h.Kind=="bpm"){
                    if(m.Descendants("sound").Any(s=>s.Attribute("tempo")!=null)||m.Descendants("metronome").Any())continue;
                    mark=new XElement("metronome",new XElement("beat-unit","quarter"),new XElement("per-minute",h.Value));
                    sound=new XElement("sound",new XAttribute("tempo",h.Value));speeds++;
                }else if(h.Kind=="dyn"){
                    if(m.Descendants("dynamics").Any()||m.Descendants("sound").Any(s=>s.Attribute("dynamics")!=null))continue;
                    mark=new XElement("dynamics",new XElement(h.Value));levels++;
                }else {
                    if(m.Descendants("words").Any(w=>Similar(w.Value,h.Value)))continue;
                    if(h.Kind=="tempo"){
                        if(m.Descendants("words").Any(w=>tempo.IsMatch(w.Value)))continue;
                        speeds++;
                    }else expression++;
                    mark=new XElement("words",h.Value);
                }
                var entry=new XElement("direction",new XAttribute("placement",h.Kind=="dyn"?"below":"above"),new XElement("direction-type",mark));
                if(h.Offset>0)entry.Add(new XElement("offset",h.Offset));
                if(sound!=null)entry.Add(sound);
                before.AddBeforeSelf(entry);
            }
        }
        return speeds+levels+expression>0;
    }
}
