using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

// Independent local passes. Preserve the primary layout, flow and directions.
// Never concatenate pitch lists, and never infer a pitch from its neighbours.
static class Ensemble {
    const int MaxXml=33554432;
    static readonly Regex Tempo=new Regex(@"^(?:(?:tempo\s+(?:di\s+)?|molto\s+)?(?:larghissimo|grave|largo|lento|larghetto|adagio|adagietto|andante|andantino|moderato|allegretto|allegro|vivace|vivacissimo|presto|prestissimo)\b|(?:[♩♪]|[qh]|M\.?\s*M\.?|BPM)\s*\.?\s*[=:]?\s*\d{2,3}\b)",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
    static readonly Regex Style=new Regex(@"^(?:(?:poco|molto|più|sempre|meno)\s+)*(?:leggiere|leggiero|leggierissimo|legato|marcato|staccato|dolce|cantabile|espressivo|rit(?:ardando|enuto)?|rall(?:entando)?|accelerando|accel|dim(?:inuendo)?|decresc(?:endo)?|cresc(?:endo)?|perdendo|morendo|smorzando|allargando|a tempo|tempo (?:i|primo)|rubato|stringendo|agitato|sostenuto|pesante|con brio)\b",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
    static readonly Regex Dynamic=new Regex(@"^(?:p{1,4}|f{1,4}|mp|mf|sfz|sf|fp|sffz|fz|rfz)$");
    static double Num(string s,double fallback=0){
        double n;
        return double.TryParse(s,NumberStyles.Float,CultureInfo.InvariantCulture,out n)&&Math.Abs(n)<10000000?n:fallback;
    }
    static int Int(XElement x,string name,int fallback=0){return (int?)x.Element(name)??fallback;}
    static bool Eq(double a,double b){return Math.Abs(a-b)<0.000001;}
    static bool Timed(XElement n){return n.Name=="note"||n.Name=="forward"||n.Name=="backup";}
    static bool Directive(XElement n){return n.Name=="direction"||n.Name=="sound";}
    static bool Has(XElement n,params string[] names){return n.Descendants().Any(x=>names.Contains(x.Name.LocalName));}
    static ZipArchiveEntry Root(ZipArchive zip){
        return zip.Entries.Single(e=>!e.FullName.StartsWith("META-INF/",StringComparison.OrdinalIgnoreCase)&&Regex.IsMatch(e.FullName,@"\.(musicxml|xml)$",RegexOptions.IgnoreCase));
    }
    static XDocument Read(byte[] data){
        if(data==null||data.Length>MaxXml)throw new InvalidDataException();
        using(var source=new MemoryStream(data,false))
        using(var zip=new ZipArchive(source,ZipArchiveMode.Read)){
            var entry=Root(zip);
            if(entry.Length>MaxXml)throw new InvalidDataException();
            using(var file=entry.Open())
            using(var reader=XmlReader.Create(file,new XmlReaderSettings{DtdProcessing=DtdProcessing.Ignore,XmlResolver=null,MaxCharactersInDocument=MaxXml})){
                var doc=XDocument.Load(reader);
                if(doc.Root.Name!="score-partwise"||doc.Root.Elements("part").Count()!=1||doc.Descendants("transpose").Any())throw new InvalidDataException();
                return doc;
            }
        }
    }
    static byte[] Write(byte[] original,XDocument doc){
        using(var data=new MemoryStream()){
            data.Write(original,0,original.Length);data.Position=0;
            using(var zip=new ZipArchive(data,ZipArchiveMode.Update,true))
            using(var file=Root(zip).Open()){
                file.SetLength(0);doc.Save(file,SaveOptions.DisableFormatting);
                if(file.Length>MaxXml)throw new InvalidDataException();
            }
            return data.ToArray();
        }
    }
    class State {
        public int Beats,Unit,Div,Staves=1,Page=1,System=1;
        public string[] Clef={"",""},Key={"0","0"},Octave={"",""};
        public void Attributes(XElement a){
            Div=Int(a,"divisions",Div);Staves=Int(a,"staves",Staves);
            if(Staves<1||Staves>2||Div>65536)throw new InvalidDataException();
            var time=a.Element("time");
            if(time!=null){Beats=Int(time,"beats");Unit=Int(time,"beat-type");}
            foreach(var clef in a.Elements("clef")){
                var id=(int?)clef.Attribute("number")??1;
                Clef[id-1]=(string)clef.Element("sign")+":"+Int(clef,"line")+":"+Int(clef,"clef-octave-change");
            }
            foreach(var key in a.Elements("key")){
                var id=(int?)key.Attribute("number")??0;
                var value=Int(key,"fifths",99).ToString(CultureInfo.InvariantCulture);
                for(int j=0;j<2;j++)if(id==0||j==id-1)Key[j]=value;
            }
        }
    }
    class Hit {
        public XElement Xml;
        public int Staff,Pitch;
        public double Start,Duration,X;
        public bool Chord,Beamed;
        public long Id {get{return Staff*1000+Pitch;}}
        public long At {get{return Id*100000000L+(long)Math.Round(Start*100000);}}
    }
    class Mark {
        public XElement Xml;
        public double Start;
        public string Kind;
        public Mark(XElement xml,double start){
            Xml=xml;Start=start;
            var sound=xml.Name=="sound"?xml:xml.Element("sound");
            if(sound!=null&&Num((string)sound.Attribute("tempo"))>0||xml.Descendants("metronome").Any())Kind="number";
            else if(sound!=null&&Num((string)sound.Attribute("dynamics"))>0||xml.Descendants("dynamics").Any())Kind="dynamic";
            else foreach(var w in xml.Descendants("words")){
                var s=w.Value.Trim();
                if(Tempo.IsMatch(s))Kind="tempo";
                else if(Style.IsMatch(s))Kind="style";
                else if(Dynamic.IsMatch(s))Kind="dynamic";
                if(Kind!=null)break;
            }
        }
        public bool Speed {get{return Kind=="number"||Kind=="tempo";}}
        public Mark Converted(){
            if(Kind!="dynamic"||!Xml.Descendants("words").Any())return this;
            var copy=new XElement(Xml);
            foreach(var w in copy.Descendants("words").ToList()){
                string value=w.Value.Trim();
                if(Dynamic.IsMatch(value))w.ReplaceWith(new XElement("dynamics",new XElement(value)));
            }
            return new Mark(copy,Start);
        }
        public bool CanImport(){
            if(Kind==null||Start<0||Has(Xml,"rehearsal","pedal","wedge","octave-shift","dashes","bracket","segno","coda"))return false;
            var sound=Xml.Name=="sound"?Xml:Xml.Element("sound");
            if(sound!=null&&sound.Attributes().Any(a=>a.Name!="tempo"&&a.Name!="dynamics"))return false;
            if(Xml.Descendants("words").Any(w=>w.Value.Trim().Length>72))return false;
            if(Kind=="number"&&sound!=null&&sound.Attribute("tempo")!=null){
                var bpm=Num((string)sound.Attribute("tempo"));if(bpm<15||bpm>400)return false;
            }
            return Xml.Name!="sound"||Eq(Start,0);
        }
    }
    class Bar {
        public XElement Row;
        public int Page,System,Div,Beats,Unit,Staves,BadBeam,Voices,Gaps;
        public string[] Key;
        public string Clefs,Shifts,LowerOctave;
        public List<Hit> Notes=new List<Hit>();
        public List<Mark> Marks=new List<Mark>();
        public double Width,Length,Nominal;
        public bool Safe=true,HasGap,Incomplete,Split;
        public bool Full {get{return Nominal>0&&Eq(Length,Nominal);}}
        public Bar(State state,XElement row){
            Row=row;Width=Num((string)row.Attribute("width"));
            var p=row.Element("print");
            if(p!=null){
                if((string)p.Attribute("new-page")=="yes"){state.Page++;state.System=1;}
                else if((string)p.Attribute("new-system")=="yes")state.System++;
            }
            Page=state.Page;System=state.System;
            var voices=new HashSet<string>();
            var limits=new double[2];
            var seen=new HashSet<long>();
            var shifts=new List<string>(state.Octave);LowerOctave=state.Octave[1];
            double pos=0,prev=0;
            bool started=false;
            foreach(var n in row.Elements()){
                if(n.Name=="attributes"){
                    if(started)Safe=false;
                    state.Attributes(n);
                }else if(Timed(n)){
                    started=true;
                    if(state.Div<=0)throw new InvalidDataException();
                    double duration=Num((string)n.Element("duration"))/state.Div;
                    if(duration<=0||duration>128)Safe=false;
                    if(n.Name=="backup"){
                        pos-=duration;
                        if(pos<-.000001)Safe=false;
                    }else if(n.Name=="forward"){
                        HasGap=true;Gaps++;pos+=duration;Length=Math.Max(pos,Length);
                    }else{
                        var staff=Int(n,"staff",1);
                        if(staff<1||staff>state.Staves)throw new InvalidDataException();
                        var chord=n.Element("chord")!=null;
                        if(!chord){prev=pos;pos+=duration;}
                        Length=Math.Max(prev+duration,Length);
                        limits[staff-1]=Math.Max(limits[staff-1],prev+duration);
                        voices.Add((string)n.Element("voice")??"1");
                        var pitch=n.Element("pitch");
                        if(pitch==null)continue;
                        int step="C D EF G A B".IndexOf((string)pitch.Element("step"),StringComparison.Ordinal);
                        var note=12*(Int(pitch,"octave")+1)+step+Int(pitch,"alter");
                        if(step<0||note<21||note>108)Safe=false;
                        int beams=n.Elements("beam").Count();
                        if(beams>0&&n.Element("time-modification")==null){
                            double expected=1/Math.Pow(2,beams);
                            for(int j=1;j<=n.Elements("dot").Count();j++)expected+=1/Math.Pow(2,beams+j);
                            if(!Eq(expected,duration))BadBeam++;
                        }
                        var hit=new Hit{Xml=n,Staff=staff,Pitch=note,Start=prev,Duration=duration,X=Num((string)n.Attribute("default-x"),-1),Chord=chord,Beamed=beams>0};
                        if(!seen.Add(hit.At))Split=true;
                        Notes.Add(hit);
                    }
                }else if(Directive(n)){
                    var when=pos+Num((string)n.Element("offset"))/Math.Max(1,state.Div);
                    foreach(var o in n.Descendants("octave-shift")){
                        int j=Int(n,"staff",1)-1;
                        string sign=(string)o.Attribute("type");
                        if(sign!="continue")state.Octave[j]=sign=="stop"?"":sign+(string)o.Attribute("size");
                        shifts.Add(j+"-"+sign+"-"+(string)o.Attribute("size")+"-"+Math.Round(when*1000));
                    }
                    Marks.Add(new Mark(n,when));
                    if(n.Name=="sound"&&!Eq(pos,0))Safe=false;
                }else if(n.Name!="print"&&n.Name!="barline")Safe=false;
            }
            Voices=voices.Count;Div=state.Div;Beats=state.Beats;Unit=state.Unit;Staves=state.Staves;
            Nominal=Unit>0?4.0*Beats/Unit:0;
            Clefs=string.Join(",",state.Clef);Key=state.Key.ToArray();Shifts=string.Join(",",shifts);
            Incomplete=limits.Take(Staves).Any(t=>t<Nominal-.000001);
            if(Div<1||Nominal<=0||Nominal>64||Notes.Count>256||(string)row.Attribute("implicit")=="yes"||Has(row,"tie","tied","grace","cue","lyric","measure-style","unpitched","instrument"))Safe=false;
        }
    }
    static Bar[] Bars(XDocument doc){
        var state=new State();
        var bars=doc.Root.Element("part").Elements("measure").Take(5001).Select(r=>new Bar(state,r)).ToArray();
        if(bars.Length==0||bars.Length>5000)throw new InvalidDataException();
        return bars;
    }
    static XElement Credit(XDocument doc){
        return doc.Root.Elements("credit").Where(c=>((int?)c.Attribute("page")??1)==1).SelectMany(c=>c.Elements("credit-words")).FirstOrDefault(w=>w.Value.Length<72&&Tempo.IsMatch(w.Value.Trim()));
    }
    public static bool NeedsReview(byte[] mxl){
        try{
            var doc=Read(mxl);
            var bars=Bars(doc);
            if(Credit(doc)==null&&!bars[0].Marks.Any(m=>m.Speed))return true;
            if(!bars.Any(b=>b.Marks.Any(m=>m.Kind=="dynamic")||Has(b.Row,"wedge")))return true;
            return bars.Any(b=>!b.Full||b.BadBeam>0||b.Split||b.Incomplete||b.HasGap||b.Voices>b.Staves||b.Notes.Count>=Math.Max(8,4*b.Nominal)||b.Notes.Count(h=>h.Duration<=.25)>=4);
        }catch(Exception){return true;}
    }
    static int Common(Bar a,Bar b){
        var left=a.Notes.GroupBy(n=>n.Id).ToDictionary(g=>g.Key,g=>g.Count());
        int match=0;
        foreach(var n in b.Notes)if(left.ContainsKey(n.Id)&&left[n.Id]>0){left[n.Id]--;match++;}
        return match;
    }
    static bool SamePlace(Bar a,Bar b,bool requireShifts=true){
        return a.Page==b.Page&&a.System==b.System&&a.Staves==b.Staves&&a.Unit==b.Unit&&a.Beats==b.Beats&&a.Clefs==b.Clefs&&(!requireShifts||a.Shifts==b.Shifts)
            // Audiveris sometimes repeats a printed measure number at a line break.
            // Global row and system correspondence was checked before this call.
            &&((string)a.Row.Attribute("number")==(string)b.Row.Attribute("number")||
               a.Width>0&&b.Width>0&&Math.Abs(a.Width/b.Width-1)<.05&&Common(a,b)>=Math.Max(a.Notes.Count,b.Notes.Count)*.8)
            &&(a.Width==0||b.Width==0||Math.Abs(a.Width/b.Width-1)<.17);
    }
    // A key change read in only one pass is dangerous. In that case permit a
    // replacement only when every old pitch survives and the new altered
    // pitches carry their own explicit accidental or a matching key signature.
    static int Adjustment(string key,string step){
        int fifths=int.Parse(key,CultureInfo.InvariantCulture);
        if(Math.Abs(fifths)>7)throw new InvalidDataException();
        if(fifths>0&&"FCGDAEB".Substring(0,fifths).Contains(step))return 1;
        if(fifths<0&&"BEADGCF".Substring(0,-fifths).Contains(step))return -1;
        return 0;
    }
    static bool KeysAgree(Bar a,Bar b){
        for(int i=0;i<a.Staves;i++){
            if(a.Key[i]==b.Key[i])continue;
            var originals=a.Notes.Where(n=>n.Staff==i+1).Select(n=>n.Pitch).ToList();
            var others=b.Notes.Where(n=>n.Staff==i+1).ToList();
            foreach(var p in originals){
                int k=others.FindIndex(n=>n.Pitch==p);
                if(k<0)return false;
                others.RemoveAt(k);
            }
            foreach(var hit in others){
                if(hit.Xml.Element("accidental")!=null)continue;
                var pitch=hit.Xml.Element("pitch");
                var step=(string)pitch.Element("step");
                if(Adjustment(a.Key[i],step)!=Int(pitch,"alter")||Adjustment(b.Key[i],step)!=Int(pitch,"alter"))return false;
            }
        }
        return true;
    }
    static bool Prefer(Bar a,Bar b,int common,bool edge){
        if(!a.Safe||!b.Safe||!b.Full||b.Split||b.BadBeam>0||!KeysAgree(a,b))return false;
        int na=a.Notes.Count,nb=b.Notes.Count;
        if(common<Math.Min(3,na)||common<na*.76||common<nb*.58)return false;
        if(b.Incomplete&&!a.Incomplete||nb+Math.Max(1,na/10)<na)return false;
        // Exact bar fill beats an overrun. Do not lengthen a pickup or finale.
        if(!a.Full){
            if(a.Length<a.Nominal&&(edge||nb<=na))return false;
            return b.Voices<=a.Voices+1;
        }
        if(common<na||b.Voices>a.Voices)return false;
        if(na==nb){
            // A dotted head can produce overlapping fake voices. Require
            // matching pitch content and a regular, actually beamed alternative.
            return (a.BadBeam>0||a.HasGap&&!b.HasGap&&a.Voices>b.Voices)&&
                b.Notes.Count(n=>n.Beamed)>=4&&b.Notes.Count(n=>n.Beamed)>=a.Notes.Count(n=>n.Beamed)
                &&a.Notes.Count(n=>n.Xml.Element("dot")!=null)>b.Notes.Count(n=>n.Xml.Element("dot")!=null);
        }
        // A fuller reading still has to explain every original attack, its
        // duration and staff. Require either a timed hole closing or a chord
        // whose geometry and neighbours confirm the extra heads.
        if(a.Split)return false;
        var orig=a.Notes.ToDictionary(n=>n.At);
        int kept=0;
        foreach(var n in b.Notes){
            Hit o;
            if(orig.TryGetValue(n.At,out o)){
                if(!Eq(o.Duration,n.Duration))return false;
                kept++;continue;
            }
            var near=a.Notes.Where(x=>x.Staff==n.Staff&&Eq(x.Start,n.Start)&&Eq(x.Duration,n.Duration)).ToList();
            if(near.Count==0){
                if(!(a.Gaps>b.Gaps||a.Incomplete&&!b.Incomplete))return false;
                if(!b.Notes.Any(x=>x.Staff!=n.Staff&&Eq(x.Start,n.Start))&&!n.Beamed)return false;
            }else{
                var group=b.Notes.Where(x=>x.Staff==n.Staff&&Eq(x.Start,n.Start)).ToList();
                if(!group.Any(x=>x.Chord)||group.Count>5||group.Max(x=>x.Pitch)-group.Min(x=>x.Pitch)>16)return false;
                if(!a.Notes.Any(x=>x.Staff==n.Staff&&x.Chord&&!Eq(x.Start,n.Start)))return false;
                if(n.X>=0&&group.Any(x=>x.X>=0&&Math.Abs(x.X-n.X)>18))return false;
            }
        }
        return kept==na;
    }
    // A glyph may be mistaken for a neighbouring staff position when a
    // natural or flat touches the notehead. Accept the alternate spelling
    // only on the same rhythm and physical columns, with explicit accidental
    // evidence (e.g. a natural that actually cancels an earlier sharp).
    static string Letter(Hit h){
        var p=h.Xml.Element("pitch");
        return (string)p.Element("step")+(string)p.Element("octave");
    }
    static bool Cancelled(Hit[] row,int at,bool after){
        int d=after?1:-1;
        for(int k=at+d;k>=0&&k<row.Length;k+=d){
            if(Letter(row[at])!=Letter(row[k]))continue;
            if(after&&row[k].Pitch==row[at].Pitch)continue;
            return row[k].Pitch!=row[at].Pitch&&(string)row[after?k:at].Xml.Element("accidental")=="natural";
        }
        return false;
    }
    static bool BetterSpelling(Bar a,Bar b){
        if(!a.Safe||!b.Safe||!a.Full||!b.Full||b.BadBeam>0||a.Width<=0||b.Width<=0||a.Split||b.Split)return false;
        bool changed=false;
        for(int staff=1;staff<=a.Staves;staff++){
            var one=a.Notes.Where(n=>n.Staff==staff).OrderBy(n=>n.Start).ThenBy(n=>n.Pitch).ToArray();
            var two=b.Notes.Where(n=>n.Staff==staff).OrderBy(n=>n.Start).ThenBy(n=>n.Pitch).ToArray();
            if(one.Length<5||one.Length!=two.Length||a.Key[staff-1]!=b.Key[staff-1])continue;
            var edit=new List<int>();
            int support=0;
            bool conflict=false;
            for(int k=0;k<one.Length;k++){
                var x=one[k];var y=two[k];
                if(!Eq(x.Start,y.Start)||!Eq(x.Duration,y.Duration)||x.X<0||y.X<0||Math.Abs(x.X/a.Width-y.X/b.Width)>.035||Math.Abs(x.Pitch-y.Pitch)>2){conflict=true;break;}
                if(x.Pitch==y.Pitch)continue;
                string old=(string)x.Xml.Element("accidental"),alt=(string)y.Xml.Element("accidental");
                if(old!=null&&(old!=alt||old!="natural"||Cancelled(one,k,false))){conflict=true;break;}
                if(alt=="natural"&&Cancelled(two,k,false))support++;
                if((alt=="sharp"||alt=="flat")&&(Cancelled(two,k,true)||
                   b.Notes.Any(n=>n.Staff!=staff&&Math.Abs(n.Pitch-y.Pitch)==12&&Letter(n)[0]==Letter(y)[0]&&(string)n.Xml.Element("accidental")==alt)))support++;
                edit.Add(k);
            }
            if(conflict||support==0||edit.Count>one.Length/2)continue;
            // Do not smuggle unrelated disagreements into the repair.
            if(edit.Any(k=>two[k].Xml.Element("accidental")==null&&!edit.Any(j=>two[j].Xml.Element("accidental")!=null&&(Math.Abs(j-k)==1||Letter(two[j])==Letter(two[k])))))continue;
            foreach(int k in edit){
                var x=one[k].Xml;var y=two[k].Xml;
                x.Element("pitch").ReplaceWith(new XElement(y.Element("pitch")));
                var alt=y.Element("accidental");
                if(alt==null)continue;
                var old=x.Element("accidental");
                if(old!=null)old.ReplaceWith(new XElement(alt));
                else x.Elements().Last(n=>n.Name=="type"||n.Name=="dot"||n.Name=="duration"||n.Name=="voice").AddAfterSelf(new XElement(alt));
            }
            changed=true;
        }
        return changed;
    }
    // If the engine omitted an entire staff there is no backup, forward or
    // rest to repair. Recover just one full-bar held note. Require the other
    // staff to agree attack for attack, including engraving positions.
    static bool HeldStaff(Bar a,Bar b){
        if(a.Staves!=2||!a.Safe||!b.Safe||!a.Full||!b.Full||!a.Incomplete||b.Incomplete||
           a.Voices!=1||b.Voices!=2||a.Split||b.Split||a.BadBeam!=0||b.BadBeam!=0||
           a.Width<=0||b.Width<=0||Math.Abs(a.Width/b.Width-1)>.08||!a.Key.SequenceEqual(b.Key)||
           a.Notes.Count<3||b.Notes.Count!=a.Notes.Count+1)return false;
        // Even an invisible rest may denote deliberate silence. Also avoid
        // cross-staff voices and independent time changes inside the bar.
        int present=a.Notes[0].Staff;
        if(a.Notes.Any(n=>n.Staff!=present)||a.Notes.Count(n=>!n.Chord)<3||
           a.Row.Elements().Count(Timed)!=a.Notes.Count||b.Row.Elements().Count(Timed)!=b.Notes.Count+1||
           b.Row.Elements("backup").Count()!=1)return false;
        var same=b.Notes.Where(n=>n.Staff==present).ToArray();
        if(same.Length!=a.Notes.Count)return false;
        for(int k=0;k<same.Length;k++){
            var x=a.Notes[k];var y=same[k];
            if(x.Pitch!=y.Pitch||!Eq(x.Start,y.Start)||!Eq(x.Duration,y.Duration)||x.Chord!=y.Chord||
               x.X<0||y.X<0||Math.Abs(x.X/a.Width-y.X/b.Width)>.02)return false;
        }
        var held=b.Notes.First(n=>n.Staff!=present);
        var note=held.Xml;
        if(held.Chord||held.Beamed||!Eq(held.Start,0)||!Eq(held.Duration,b.Nominal)||
           held.X<0||Math.Abs(held.X-same[0].X)>Math.Min(10,b.Width*.035)||
           (string)note.Attribute("print-object")=="no"||Has(note,"slur","tuplet","time-modification")||
           note.Element("voice")==null||same.Any(n=>(string)n.Xml.Element("voice")==note.Element("voice").Value))return false;
        string type=(string)note.Element("type");
        double written=type=="whole"?4:type=="half"?2:type=="quarter"?1:0;
        if(written==0||!Eq(written*(2-Math.Pow(.5,note.Elements("dot").Count())),held.Duration)||
           (type!="whole"&&note.Element("stem")==null))return false;
        int duration=(int)Math.Round(a.Nominal*a.Div);
        if(!Eq(duration,a.Nominal*a.Div))return false;
        var copy=new XElement(note);
        copy.SetElementValue("duration",duration);
        copy.SetAttributeValue("default-x",Math.Round(held.X*a.Width/b.Width));
        a.Row.Elements().Last(Timed).AddAfterSelf(new XElement("backup",new XElement("duration",duration)),copy);
        return true;
    }
    // A silent forward at voice entry can mean an untimed chord. Only fill
    // that existing slot, never a printed rest. The two views must share
    // upper notehead positions and the same following lower rest.
    static bool BassEntry(Bar a,Bar b){
        if(!a.Safe||!b.Safe||a.Staves!=2||!a.HasGap||a.Key[1]!=b.Key[1]||a.LowerOctave!=b.LowerOctave||
           a.Width<=0||b.Width<=0||!SamePlace(a,b,false))return false;
        if(a.Marks.Concat(b.Marks).Any(m=>Int(m.Xml,"staff",1)==2&&Has(m.Xml,"octave-shift")))return false;
        var bottom=a.Row.Elements().FirstOrDefault(n=>Timed(n)&&Int(n,"staff")==2);
        if(bottom==null||bottom.Name!="forward"||!bottom.ElementsBeforeSelf().Any()||bottom.ElementsBeforeSelf().Last().Name!="backup")return false;
        var rest=bottom.ElementsAfterSelf().FirstOrDefault();
        if(rest==null||rest.Element("rest")==null||Int(rest,"staff")!=2||rest.Attribute("default-x")==null)return false;
        int d=Int(bottom,"duration");
        var chord=b.Notes.Where(n=>n.Staff==2&&Eq(n.Start,0)).ToArray();
        if(chord.Length<2||chord.Length>5||chord[0].Chord||chord.Skip(1).Any(n=>!n.Chord)||
           chord.Max(n=>n.Pitch)-chord.Min(n=>n.Pitch)>16||chord.Select(n=>n.Pitch).Distinct().Count()!=chord.Length)return false;
        if(a.Notes.Any(n=>n.Staff==2&&n.Start*a.Div<d-.00001))return false;
        var upper=a.Notes.Where(n=>n.Staff==1&&n.X>=0).ToArray();
        if(upper.Length<3||!Eq(upper[0].Start,0)||upper.Count(n=>b.Notes.Any(k=>k.Id==n.Id&&k.X>=0&&Math.Abs(k.X/b.Width-n.X/a.Width)<.02))<3)return false;
        if(chord.Any(n=>!Eq(n.Duration*a.Div,d)||n.Beamed||n.X<0||Math.Abs(n.X/b.Width-upper[0].X/a.Width)>.03||
           n.Xml.Element("stem")==null||Int(n.Xml,"voice")!=Int(bottom,"voice")||Has(n.Xml,"slur","tuplet")))return false;
        var after=chord.Last().Xml.ElementsAfterSelf().FirstOrDefault();
        if(after==null||after.Element("rest")==null||Int(after,"staff")!=2||
           Int(after,"duration")*a.Div!=Int(rest,"duration")*b.Div||
           Math.Abs(Num((string)after.Attribute("default-x"),-1000)/b.Width-Num((string)rest.Attribute("default-x"))/a.Width)>.02)return false;
        foreach(var h in chord){
            var note=new XElement(h.Xml);
            note.SetElementValue("duration",d);
            bottom.AddBeforeSelf(note);
        }
        bottom.Remove();
        return true;
    }
    // A horizontal beam is occasionally exported a second time as a
    // one-bar multirest followed by an invisible whole rest. Reject that
    // impossible extra voice only if physical columns on both staves prove
    // the full subdivision grid and the other pass confirms its start.
    static bool HiddenRest(Bar a,Bar b){
        if(a.Staves!=2||b.Staves!=2||a.Unit!=b.Unit||a.Beats!=b.Beats||a.Div%4!=0||a.Div<=0||
           a.Width<=0||b.Width<=0||Math.Abs(a.Width/b.Width-1)>.08||a.Marks.Count>0||
           a.Length<=a.Nominal||Has(a.Row,"time-modification","tie","tuplet","dot","grace","lyric")||
           Has(b.Row,"multiple-rest"))return false;
        var row=a.Row;
        var hidden=row.Elements().LastOrDefault(Timed);
        if(hidden==null||(string)hidden.Attribute("print-object")!="no"||hidden.Element("rest")==null||
           (string)hidden.Element("rest").Attribute("measure")!="yes")return false;
        var attr=hidden.ElementsBeforeSelf().LastOrDefault();
        if(attr==null||attr.Name!="attributes"||attr.Elements().Count()!=1||!attr.Descendants("multiple-rest").Any(x=>x.Value=="1"))return false;
        var upper=a.Notes.Where(h=>h.Staff==1).ToList();
        int count=upper.Count;
        if(count<8||count>24||count%4!=0||!Eq(count,4*a.Nominal)||upper.Any(h=>h.Chord||!h.Beamed||h.X<0)||
           upper.Count(h=>h.Xml.Elements("beam").Count()==2)<count/2)return false;
        var verify=b.Notes.Where(h=>h.Staff==1).ToList();
        if(upper.Count(h=>verify.Any(t=>t.Pitch==h.Pitch&&t.X>=0&&Math.Abs(h.X/a.Width-t.X/b.Width)<.025))<count/2)return false;
        var backup=row.Elements("backup").FirstOrDefault();
        if(backup==null||!backup.ElementsBeforeSelf().Where(Timed).SequenceEqual(upper.Select(h=>h.Xml)))return false;
        double spacing=(upper.Last().X-upper[0].X)/(count-1);
        if(spacing<1||spacing*count<.7*a.Width)return false;
        for(int j=0;j<count;j++){
            var h=upper[j];
            int beams=h.Xml.Elements("beam").Count();
            if((beams!=1&&beams!=2)||!Eq(h.Duration,beams==1 ? .5 : .25)||Math.Abs(h.X-upper[0].X-j*spacing)>.5*spacing)return false;
            if(j>0&&(h.X-upper[j-1].X<.52*spacing||h.X-upper[j-1].X>1.6*spacing))return false;
        }
        var lower=backup.ElementsAfterSelf().Where(Timed).TakeWhile(n=>n!=hidden).ToArray();
        int unit=a.Div/4,index=0;
        foreach(var n in lower){
            if(n.Name=="note"){
                if(Int(n,"staff")!=2||Int(n,"duration")!=2*unit)return false;
                if(n.Element("chord")!=null)continue;
                if(index>=count||Math.Abs(Num((string)n.Attribute("default-x"),-1000)-upper[index].X)>.3*spacing)return false;
                index+=2;
            }else if(n.Name=="backup"){
                if(Int(n,"duration")!=index*unit||index==0)return false;
            }else if(n.Name=="forward"){
                if(n.ElementsBeforeSelf().Last().Name!="backup"||Int(n,"staff")!=2)return false;
            }
        }
        if(index!=count||lower.Count(n=>n.Name=="forward")!=lower.Count(n=>n.Name=="backup"))return false;
        foreach(var h in upper){
            h.Xml.SetElementValue("duration",unit);h.Xml.SetElementValue("type","16th");
            if(h.Xml.Elements("beam").Count()==1){
                var beam=h.Xml.Element("beam");
                beam.AddAfterSelf(new XElement("beam",new XAttribute("number",2),beam.Value));
            }
        }
        backup.SetElementValue("duration",unit*count);
        foreach(var n in lower.Where(n=>n.Name=="forward"))n.SetElementValue("duration",Int(n.ElementsBeforeSelf().Last(),"duration"));
        attr.Remove();hidden.Remove();
        return true;
    }
    static XElement Place(Mark mark,int div){
        var copy=new XElement(mark.Xml);
        if(copy.Name=="sound")return copy;
        int at=(int)Math.Round(mark.Start*div);
        var offset=copy.Element("offset");
        if(offset!=null)offset.Value=at.ToString(CultureInfo.InvariantCulture);
        else if(at!=0)copy.Elements("direction-type").Last().AddAfterSelf(new XElement("offset",at));
        return copy;
    }
    // A line of credits below the last staff can span several measures.
    // A different resolution may split it into single-letter dynamics.
    static double[] FooterLines(IEnumerable<Bar> system){
        return system.SelectMany(b=>b.Marks.Where(m=>m.Kind==null&&Int(m.Xml,"staff",1)==b.Staves))
            .SelectMany(m=>m.Xml.Descendants("words"))
            .Where(w=>w.Value.Trim().Length>=24||Regex.IsMatch(w.Value,@"©|copyright|www\.|https?://",RegexOptions.IgnoreCase))
            .Select(w=>Num((string)w.Attribute("default-y"))).Where(y=>y<=-90).Distinct().ToArray();
    }
    static List<Mark> Extra(Bar a,Bar b,bool hasOpeningTempo,double[] footer){
        var added=new List<Mark>();
        if(a.Div<=0||a.Row.Elements().SkipWhile(n=>!Timed(n)).Any(n=>n.Name=="attributes"&&n.Element("divisions")!=null))return added;
        foreach(var n in b.Marks){
            if(!n.CanImport()||n.Start>=a.Nominal||!Eq(Math.Round(n.Start*a.Div),n.Start*a.Div))continue;
            if(hasOpeningTempo&&n.Kind=="tempo"&&n.Start<.25)continue;
            if(n.Kind=="dynamic"){
                if(footer!=null&&Int(n.Xml,"staff",1)==b.Staves){
                    double scale=a.Width>0&&b.Width>0?a.Width/b.Width:1;
                    if(n.Xml.Descendants().Where(d=>d.Name=="dynamics"||d.Name=="words")
                       .Any(d=>footer.Any(y=>Math.Abs(y-scale*Num((string)d.Attribute("default-y")))<16)))continue;
                }
                // Isolated pp/p fragments are frequently the first letter of
                // a damaged expression word. Keep the primary text in a conflict.
                if(a.Marks.Any(m=>m.Kind=="dynamic"||!m.Speed&&m.Xml.Descendants("words").Any()))continue;
                if(b.Marks.Count(m=>m.Kind=="dynamic"&&Math.Abs(m.Start-n.Start)<.5)>1)continue;
            }
            if(a.Marks.Concat(added).Any(m=>Math.Abs(m.Start-n.Start)<.51&&(m.Kind==n.Kind||m.Speed&&n.Kind=="tempo")))continue;
            added.Add(n.Converted());
        }
        return added;
    }
    static int Gcd(int a,int b){while(b!=0){int r=a%b;a=b;b=r;}return a;}
    static XElement Divisions(int div){return new XElement("attributes",new XElement("divisions",div));}
    static bool Replace(Bar a,Bar b,List<Mark> added){
        var anchor=a.Row.Elements().FirstOrDefault(Timed);
        if(anchor==null||a.Marks.Any(m=>m.Start<0||m.Start>a.Nominal))return false;
        long lcm=(long)a.Div/Gcd(a.Div,b.Div)*b.Div;
        if(lcm>65536)return false;
        int div=(int)lcm;
        var replacement=new List<XElement>();
        bool exact=b.Row.Elements().Where(Timed).All(e=>((long)Int(e,"duration")*a.Div)%b.Div==0);
        if(exact)div=a.Div;
        if(div!=a.Div)replacement.Add(Divisions(div));
        foreach(var m in a.Marks.Concat(added).OrderBy(m=>m.Start))replacement.Add(Place(m,div));
        // Keep primary slurs, articulations and touch weights on corresponding
        // heads, even when only the division grid changes (e.g. a new tuplet).
        var notes=a.Notes.GroupBy(n=>n.Id).ToDictionary(g=>g.Key,g=>new Queue<Hit>(g));
        int k=0;
        foreach(var e in b.Row.Elements().Where(Timed)){
            var c=new XElement(e);
            c.SetElementValue("duration",(long)Int(e,"duration")*div/b.Div);
            if(c.Element("pitch")!=null){
                var hit=b.Notes[k++];
                Queue<Hit> prior;
                c.Descendants("slur").Remove();
                if(notes.TryGetValue(hit.Id,out prior)&&prior.Count>0){
                    var old=prior.Dequeue().Xml;
                    if(old.Attribute("dynamics")!=null)c.SetAttributeValue("dynamics",(string)old.Attribute("dynamics"));
                    foreach(var x in old.Elements("notations").Elements().Where(t=>t.Name=="slur"||t.Name=="articulations"||t.Name=="fermata"||t.Name=="ornaments")){
                        var z=c.Element("notations");
                        if(z==null){z=new XElement("notations");c.Add(z);}
                        if(x.Name!="slur")z.Elements(x.Name).Remove();
                        z.Add(new XElement(x));
                    }
                }
                c.Elements("notations").Where(t=>!t.HasElements).Remove();
            }
            replacement.Add(c);
        }
        if(notes.Values.SelectMany(q=>q).Any(h=>Has(h.Xml,"slur","articulations","ornaments","fermata")))return false;
        if(div!=a.Div)replacement.Add(Divisions(a.Div));
        var remove=a.Row.Elements().Where(x=>Timed(x)||Directive(x)).ToArray();
        anchor.AddBeforeSelf(replacement);remove.Remove();
        return true;
    }
    public static byte[] Merge(byte[] first,byte[] second,out string report){
        report="";
        try{
            var source=Read(first);var alt=Read(second);
            var a=Bars(source);var b=Bars(alt);
            if(a.Last().Page!=b.Last().Page)return first;
            // A bad barline must not shift the next systems. Only compare systems
            // with identical bar counts and substantial independent pitch agreement.
            Func<Bar,int> group=x=>x.Page*10000+x.System;
            var primary=a.GroupBy(group).ToArray();
            var others=b.GroupBy(group).ToDictionary(g=>g.Key,g=>g.ToArray());
            if(primary.Length!=others.Count||primary.Any(g=>!others.ContainsKey(g.Key)))return first;
            var matches=new int[a.Length];
            var aligned=new Bar[a.Length];
            int start=0,common=0,total=0;
            foreach(var g in primary){
                var right=others[g.Key];
                int count=g.Count(),n=0,w=0;
                if(count==right.Length){
                    for(int j=0;j<count;j++){
                        var x=a[start+j];var y=right[j];
                        n+=(matches[start+j]=Common(x,y));w+=Math.Max(x.Notes.Count,y.Notes.Count);
                    }
                    if(n>0&&n>=w*.58)Array.Copy(right,0,aligned,start,count);
                    common+=n;total+=w;
                }
                start+=count;
            }
            if(common<1||common<total*.64)return first;
            var footers=primary.GroupBy(g=>g.First().Page).Select(p=>p.Last()).ToDictionary(g=>g.Key,g=>FooterLines(g));
            int changed=0,extra=0;
            var credit=Credit(source);
            if(credit==null&&aligned[0]!=null&&!a[0].Marks.Any(m=>m.Speed)&&SamePlace(a[0],aligned[0])){
                credit=Credit(alt);
                var list=source.Root.Element("part-list");
                if(credit!=null&&list!=null){
                    list.AddBeforeSelf(new XElement("credit",new XAttribute("page",1),new XElement(credit)));
                    extra++;
                }
            }
            for(int i=0;i<a.Length;i++){
                var x=a[i];var y=aligned[i];
                if(y==null||matches[i]<1)continue;
                if(HiddenRest(x,y)){changed++;continue;}
                if(!SamePlace(x,y)||matches[i]<Math.Min(x.Notes.Count,y.Notes.Count)*.65){
                    if(BassEntry(x,y))changed++;
                    continue;
                }
                var anchor=x.Row.Elements().FirstOrDefault(Timed);
                if(anchor==null)continue;
                double[] footer;
                footers.TryGetValue(group(x),out footer);
                var marks=Extra(x,y,i==0&&credit!=null,footer);
                if(Prefer(x,y,matches[i],i==0||i==a.Length-1)&&Replace(x,y,marks))changed++;
                else {
                    if(HeldStaff(x,y)||(BetterSpelling(x,y)|BassEntry(x,y)))changed++;
                    foreach(var m in marks)anchor.AddBeforeSelf(Place(m,x.Div));
                }
                extra+=marks.Count;
            }
            if(changed+extra==0)return first;
            var data=Write(first,source);
            report=(changed>0?"二次识谱择优修正 "+changed+" 小节。":"")+(extra>0?"补充 "+extra+" 处演奏标记。":"");
            return data;
        }catch(Exception){report="两次识谱结果无法安全合并，已保留首次结果。";return first;}
    }
}
