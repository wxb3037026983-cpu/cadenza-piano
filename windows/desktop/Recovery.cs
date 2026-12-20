using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

// Audiveris can leave a chord in a sheet's symbol graph but omit it from
// MusicXML when its voice could not be timed. Never invent a missing pitch.
// Repair is limited to measures whose exported prefix, layout and beam
// evidence agree. Else report the suspect measure and keep the export.
static partial class Recovery {
    static string A(XElement x,string name){ return (string)x.Attribute(name)??""; }
    static double Number(string text,double fallback){
        double n;
        return double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out n)&&!double.IsInfinity(n)&&!double.IsNaN(n)?n:fallback;
    }
    static double X(XElement symbol){
        var box=symbol.Element("bounds");
        return box==null?-1:Number(A(box,"x"),-1)+Number(A(box,"w"),0)/2;
    }
    static XDocument Read(ZipArchiveEntry entry) {
        if(entry==null||entry.Length>33554432)throw new InvalidDataException();
        using(var data=entry.Open())
        using(var reader=XmlReader.Create(data,new XmlReaderSettings{DtdProcessing=DtdProcessing.Ignore,XmlResolver=null,MaxCharactersInDocument=33554432}))
            return XDocument.Load(reader);
    }
    // Read only the binary image produced by the local recognizer. All spatial
    // thresholds are relative to the staff interline, never page-specific pixels.
    static double N(XElement x,string key){return Number(A(x,key),0);}
    static int Round(double x){return (int)Math.Round(x);}
    static double Y(XElement symbol){
        var b=symbol.Element("bounds");
        return b==null?-1:N(b,"y")+N(b,"h")/2;
    }
    sealed partial class Raster {
        byte[] pixels;int w,h;
        public bool Black(int x,int y){return Ink(x,y);}
        bool Ink(int x,int y){return x>=0&&x<w&&y>=0&&y<h&&pixels[y*w+x]<128;}
        public static Raster Load(ZipArchiveEntry file){
            if(file==null||file.Length>16000000)return null;
            try{
                using(var input=file.Open())
                using(var data=new MemoryStream()){
                    input.CopyTo(data);data.Position=0;
                    using(var bmp=new Bitmap(data)){
                        if((long)bmp.Width*bmp.Height>36000000)return null;
                        var img=new Raster{w=bmp.Width,h=bmp.Height,pixels=new byte[bmp.Width*bmp.Height]};
                        var region=new Rectangle(0,0,bmp.Width,bmp.Height);
                        var bits=bmp.LockBits(region,ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
                        try{
                            var line=new byte[bmp.Width*3];
                            for(int i=0;i<img.h;i++){
                                Marshal.Copy(IntPtr.Add(bits.Scan0,i*bits.Stride),line,0,line.Length);
                                for(int j=0;j<img.w;j++)img.pixels[i*img.w+j]=line[3*j];
                            }
                        }finally{bmp.UnlockBits(bits);}
                        return img;
                    }
                }
            }catch(Exception){return null;}
        }
        // Learn the printing style from confident accidentals in this system.
        // Voting removes pieces of staff, stems and neighboring symbols.
        readonly Dictionary<int,bool[,]> masks=new Dictionary<int,bool[,]>();
        public void Learn(XElement system,double space){
            masks.Clear();if(space<9||space>40)return;
            foreach(int alter in new int[]{-1,0,1}){
                string kind=alter<0?"FLAT":alter>0?"SHARP":"NATURAL";
                var items=system.Element("sig").Descendants("alter").Where(a=>A(a,"shape")==kind&&N(a,"ctx-grade")>=.6)
                                  .Select(a=>a.Element("bounds")).Where(b=>b!=null&&N(b,"w")>.5*space&&N(b,"w")<1.5*space
                                  &&N(b,"h")>space*2&&N(b,"h")<space*3.7).Take(24).ToArray();
                if(items.Length<2)continue;
                int width=Round(space*(alter==0?.82:alter<0?.98:1.08)),height=Round(space*(alter<0?2.53:3));
                var votes=new byte[width,height];
                foreach(var b in items){
                    int left=Round(N(b,"x")),top=Round(N(b,"y")),bw=Round(N(b,"w")),bh=Round(N(b,"h"));
                    for(int j=0;j<height;j++)for(int i=0;i<width;i++)
                        if(Ink(left+(2*i+1)*bw/(2*width),top+(2*j+1)*bh/(2*height)))votes[i,j]++;
                }
                var mask=masks[alter]=new bool[width,height];
                for(int j=0;j<height;j++)for(int i=0;i<width;i++)mask[i,j]=votes[i,j]>=items.Length*.62;
            }
        }
        public int Symbol(double x,double y,double space,bool allowNatural,bool paired=false){
            if(masks.Count<(paired?1:2))return 99;
            double first=0,second=0;int result=99;
            foreach(var m in masks){
                int width=m.Value.GetLength(0),height=m.Value.GetLength(1);
                double best=0;int stride=space>=26?2:1;
                for(int sx=Round(x-width*.5-space*1.88);sx<=x-width*.5-space*1.23;sx+=stride)
                for(int sy=Round(y-space*(m.Key<0?2.19:1.71));sy<=y-space*(m.Key<0?1.78:1.29);sy+=stride){
                    int match=0,ink=0;
                    for(int j=0;j<height;j+=stride)for(int i=0;i<width;i+=stride){
                        bool a=m.Value[i,j],b=Ink(sx+i,sy+j);
                        if(a||b)ink++;if(a&&b)match++;
                    }
                    if(ink>0)best=Math.Max(best,match/(double)ink);
                }
                if(best>first){second=first;first=best;result=m.Key;}
                else second=Math.Max(second,best);
            }
            return first>=(allowNatural?.59:.645)&&first-second>.085&&(result!=0||allowNatural)?result:99;
        }
        double Density(double cx,double cy,double space){
            int x=Round(cx),y=Round(cy),dx=Round(space*.36),dy=Round(space*.32),tot=0;
            for(int i=x-dx;i<=x+dx;i++)for(int j=y-dy;j<=y+dy;j++)if(Ink(i,j))tot++;
            return tot/(double)((2*dx+1)*(2*dy+1));
        }
        public bool Band(double x,double y,double space){
            int on=0,total=0;int width=Round(space*.88);
            for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int i=-width;i<=width;i++){
                if(Ink(Round(x)+i,Round(y+k*.5*space)+j))on++;total++;
            }
            return on>total*.854;
        }
        public int Center(double x,double y,double space){
            if(Density(x,y,space)>.53)return 0;
            double above=Density(x,y-space/2,space),below=Density(x,y+space/2,space);
            return above>.865&&below<.57?1:below>.865&&above<.57?-1:0;
        }

        // Follow a chain of successive small isolated dashes. Slurs and ledger
        // lines are deliberately too long. Stop at wide gaps and vertical hooks.
        public double Guide(XElement sign,double space,double right){
            int start=Round(X(sign)),last=start,y=Round(Y(sign)),count=0;
            // Antique engravings put dots level with the top of the 8.
            if(N(sign.Element("bounds"),"h")>space*1.15)y-=Round(space*.48);
            int jump=Round(9*space),limit=Round(.49*space),band=Round(.30*space);
            for(int x=start+Round(.75*space);x<Math.Min(right+space,w)&&x-last<(count<8?3*space:jump);x++){
                bool found=false;
                for(int d=0;d<=(count==0?band+7:band+(x-last)/8)&&!found;d++)for(int dir=-1;dir<=1;dir+=2){
                    int row=y+d*dir;
                    if(!Ink(x,row)||Ink(x-1,row))continue;
                    int a=x;while(a-x<=limit&&Ink(a,row))a++;
                    if(a-x<2||a-x>limit)continue;
                    int mid=(x+a)/2,b=row,t=row;
                    while(row-t<=limit&&Ink(mid,t-1))t--;
                    while(b-row<=limit&&Ink(mid,b+1))b++;
                    if(b-t<1||b-t>=limit)continue;
                    int z=(t+b)/2;
                    if(Math.Abs(z-y)>(count==0 ? .7*space : .14*(mid-last)+.13*space))continue;
                    int l=mid,r=mid;
                    while(mid-l<=limit&&Ink(l-1,z))l--;
                    while(r-mid<=limit&&Ink(r+1,z))r++;
                    if(r-l<1||r-l>=limit||mid-last<.32*space)continue;
                    last=mid;y=z;count++;x=r;found=true;break;
                }
            }
            return count>=9&&last-start>5*space&&count*1.7*space>=last-start?last:0;
        }
        // Small mid-system G clefs can be split into spurious hollow heads.
        // Compare the source print's own G-clef stencil with the local crop,
        // masking the horizontal staff lines that would bias the correlation.
        public double Clef(XElement template,double cx,double top,double space){
            var box=template.Element("bounds");if(box==null)return 0;
            int sx=Round(N(box,"x")),sy=Round(N(box,"y")),sw=Round(N(box,"w")),sh=Round(N(box,"h"));
            if(sw<10||sh<32||sw>4*space||sh>9*space)return 0;
            double best=0,bestX=0;
            int stride=Math.Max(1,Round(space/10));
            foreach(double scale in new[]{.78,.82,.86,.90,.94,.96,.98,1.0,1.02}){
                int ww=Round(sw*scale),hh=Round(sh*scale);
                for(int x=Round(cx-ww*.65);x<=cx-ww*.1;x+=stride)
                for(int y=Round(top+1.85*space-hh/2);y<top+2.94*space-hh/2;y+=stride){
                    int both=0,one=0;
                    for(int v=1;v<hh;v+=stride){
                        double offset=(y+v-top)/space;
                        if(offset>-.14&&offset<4.14&&Math.Abs(offset-Math.Round(offset))<.13)continue;
                        int yy=sy+v*sh/hh;
                        for(int u=0;u<ww;u+=stride){
                            bool a=Ink(sx+u*sw/ww,yy),b=Ink(x+u,y+v);
                            if(a||b)one++;if(a&&b)both++;
                        }
                    }
                    if(one>90&&both>best*one){best=both/(double)one;bestX=x+ww*.5;}
                }
            }
            return best>.516?bestX:0;
        }
    }
    sealed class Staff {
        readonly XElement[] lines;
        public readonly string Id;public readonly double Space;
        public readonly List<double> switches=new List<double>();
        public readonly List<double[]> octaves=new List<double[]>();
        public Staff(XElement staff){
            lines=staff.Elements("lines").Elements("line").ToArray();Id=A(staff,"id");
            if(lines.Length==5)Space=(Height(4,N(staff,"left"))-Height(0,N(staff,"left")))/4;
        }
        public double Height(int k,double x){
            double a=-1,b=0;
            foreach(var p in lines[k].Elements("point")){
                double c=N(p,"x"),d=N(p,"y");
                if(c>=x)return a<0||c==a?d:b+(x-a)*(d-b)/(c-a);
                a=c;b=d;
            }
            return b;
        }
        public void Inspect(Graph graph,Raster image,XElement system){
            if(image==null||Space<8||Space>55)return;
            var clefs=graph.Clefs.Where(c=>A(c,"staff")==Id).OrderBy(X).ToArray();
            var template=graph.Clefs.FirstOrDefault(c=>A(c,"kind")=="TREBLE"&&A(c,"frozen")=="true"&&N(c,"ctx-grade")>.68);
            foreach(var sign in system.Element("sig").Descendants("octave-shift").Where(s=>A(s,"staff")==Id&&A(s,"shape")=="OTTAVA"&&A(s,"kind")=="ALTA"&&N(s,"ctx-grade")>.5)){
                double end=image.Guide(sign,Space,system.Elements("stack").Max(s=>N(s,"right")));
                if(end>0)octaves.Add(new[]{X(sign)-.4*Space,end+.3*Space});
            }
            foreach(var sign in system.Element("sig").Descendants("word").Where(s=>A(s,"value").Trim().TrimEnd('.')=="8"&&s.Element("bounds")!=null)){
                double above=(Height(0,X(sign))-Y(sign))/Space;
                if(above<1.35||above>10||N(sign.Element("bounds"),"h")<Space*.92)continue;
                double end=image.Guide(sign,Space,system.Elements("stack").Max(s=>N(s,"right")));
                if(end>0)octaves.Add(new[]{X(sign)-.78*Space,end+.3*Space});
            }
            if(clefs.Any(c=>A(c,"kind")=="TREBLE")&&system.Elements("stack").Any())
                image.DashedOttavas(this,graph,system.Elements("stack").Min(s=>N(s,"left")),system.Elements("stack").Max(s=>N(s,"right")));
            if(template==null)return;
            foreach(var h in graph.Heads.Where(c=>A(c,"staff")==Id&&A(c,"shape")=="NOTEHEAD_VOID"&&Math.Abs(N(c,"pitch"))<=6).OrderBy(X).Take(72)){
                var last=clefs.LastOrDefault(c=>X(c)<X(h));
                if(last==null||A(last,"kind")!="BASS"||switches.Any(ix=>ix>X(last))||clefs.Any(c=>Math.Abs(X(c)-X(h))<Space))continue;
                double x=image.Clef(template,X(h),Height(0,X(h)),Space);
                if(x>0)switches.Add(x);
            }
        }
    }
    static int Diatonic(XElement p){return ((int?)p.Element("octave")??-9)*7+"CDEFGAB".IndexOf((string)p.Element("step")??"?");}
    static int ByKey(int diatonic,int key){
        char c="CDEFGAB"[diatonic%7];
        return key>0&&"FCGDAEB".IndexOf(c)<key?1:key<0&&"BEADGCF".IndexOf(c)<-key?-1:0;
    }
    static void Pitch(XElement p,int n,int alter){
        p.SetElementValue("step","CDEFGAB"[n%7].ToString());
        p.SetElementValue("octave",n/7);
        if(p.Element("alter")!=null)p.Element("alter").Remove();
        if(alter!=0)p.Element("step").AddAfterSelf(new XElement("alter",alter));
    }
    static bool InspectAlterations(XElement row,Graph g,Staff staff,int index,XElement[] heads,double left,int key,Raster image){
        if(image==null||staff.Space<9||staff.Space>40||Math.Abs(key)>7||row.Descendants("tie").Any())return false;
        var active=new Dictionary<int,int>();bool changed=false;
        var notes=row.Elements("note").Where(n=>((int?)n.Element("staff")??1)==index&&n.Element("pitch")!=null&&n.Attribute("default-x")!=null)
                     .OrderBy(e=>N(e,"default-x")).ToArray();
        if(notes.Length<2||notes.Length>64)return false;
        for(int j=0;j<notes.Length;j++){
            var note=notes[j];var p=note.Element("pitch");int n=Diatonic(p);if(n<0||n>56)continue;
            if(note.Element("accidental")!=null){active.Remove(n);continue;}
            if(note.Element("grace")!=null||note.Element("type")==null)continue;
            bool next=notes.Skip(j+1).Any(v=>Diatonic(v.Element("pitch"))==n&&v.Element("accidental")!=null);
            bool chord=note.Element("chord")!=null&&j>0&&notes[j-1].Element("accidental")!=null;
            double x=left+(N(note,"default-x")/10+.65)*staff.Space;
            var h=heads.Where(e=>A(e,"staff")==staff.Id&&Math.Abs(X(e)-x)<staff.Space*.54).OrderBy(e=>Math.Abs(X(e)-x)).FirstOrDefault(e=>{
                var clef=g.Clefs.Where(c=>A(c,"staff")==staff.Id&&X(c)<X(e)).OrderBy(X).LastOrDefault();
                if(clef==null)return false;
                bool gclef=A(clef,"kind")=="TREBLE"||staff.switches.Any(v=>v>X(clef)&&X(e)>v+staff.Space);
                if(!gclef&&A(clef,"kind")!="BASS")return false;
                return ((gclef?34:22)-Round(N(e,"pitch"))-n)%7==0;
            });
            if(h==null)continue;
            bool blurred=A(h,"shape")=="NOTEHEAD_VOID"&&N(h,"ctx-grade")<.81&&note.Elements("beam").Count()==2;
            if(!blurred&&!next&&!chord&&!active.ContainsKey(n))continue;
            if(g.alters.ContainsKey(A(h,"id")))continue;
            x=X(h);double y=staff.Height(0,x)+(2+N(h,"pitch")*.5)*staff.Space;
            int delta=blurred?image.Center(x,y,staff.Space):0;
            if(delta!=0){n+=delta;y-=delta*staff.Space*.5;}
            if(n<6||n>56)continue;
            int alt=image.Symbol(x,y,staff.Space,blurred),old=(int?)p.Element("alter")??0;
            if(alt!=99){
                active[n]=alt;
                if(alt!=old||delta!=0)(note.Elements("dot").LastOrDefault()??note.Element("type")).AddAfterSelf(new XElement("accidental",alt==0?"natural":alt<0?"flat":"sharp"));
            }else if(!active.TryGetValue(n,out alt)){
                if(delta==0)continue;
                alt=ByKey(n,key);
                for(int k=j-1;k>=0;k--)if(Diatonic(notes[k].Element("pitch"))==n){alt=(int?)notes[k].Element("pitch").Element("alter")??0;break;}
            }
            if(delta==0&&alt==old)continue;
            Pitch(p,n,alt);changed=true;
        }
        return changed;
    }

    static bool Recheck(XElement row,Graph graph,Staff staff,int index,XElement[] heads,double left,int key,int total){
        if(staff.Space<8||staff.Space>55||Math.Abs(key)>7)return false;
        var clefs=graph.Clefs.Where(c=>A(c,"staff")==staff.Id).OrderBy(X).ToArray();
        bool changed=false;var omit=new HashSet<XElement>();
        var alterState=new Dictionary<int,int>();
        foreach(var note in row.Elements("note").Where(n=>((int?)n.Element("staff")??1)==index&&n.Element("pitch")!=null&&n.Attribute("default-x")!=null).OrderBy(e=>N(e,"default-x"))){
            var p=note.Element("pitch");int diat= Diatonic(p);
            if(diat<0||note.Element("tie")!=null||note.Element("grace")!=null)continue;
            double x=left+(N(note,"default-x")/10+.65)*staff.Space;
            var head=heads.Where(h=>A(h,"staff")==staff.Id).OrderBy(h=>Math.Abs(X(h)-x)).FirstOrDefault(h=>{
                var c=clefs.LastOrDefault(v=>X(v)<X(h));
                return c!=null&&(A(c,"kind")=="TREBLE"||A(c,"kind")=="BASS")
                  && Math.Abs(X(h)-x)<staff.Space*.90&&((A(c,"kind")=="TREBLE"?34:22)-Round(N(h,"pitch"))-diat)==0;});
            if(head==null)continue;
            x=X(head);
            var actual=clefs.Last(c=>X(c)<x);
            int printed=(A(actual,"kind")=="TREBLE"?34:22)-Round(N(head,"pitch"));
            if(A(head,"shape")=="NOTEHEAD_VOID"&&staff.switches.Any(z=>Math.Abs(z-x)<staff.Space*1.05)&&total>0&&Duration(note)>=total){
                omit.Add(note);continue;
            }
            bool treble=staff.switches.Any(z=>z>X(actual)&&x>z+staff.Space);
            bool raised=staff.octaves.Any(b=>x>=b[0]&&x<=b[1]);
            if(!raised&&(!treble||diat!=printed))continue;
            int n=printed+(treble?12:0)+(raised?7:0);
            if(n<6||n>56||diat==n)continue;
            int alter;
            if(!graph.alters.TryGetValue(A(head,"id"),out alter)&&!alterState.TryGetValue(n,out alter))
                alter=treble?ByKey(n,key):(int?)p.Element("alter")??0;
            if(Math.Abs(alter)>1)continue;
            alterState[n]=alter;
            Pitch(p,n,alter);changed=true;
        }
        // Only delete a false chord at the end of a voice when it would
        // otherwise overrun the bar. Keep the backup cursor balanced.
        if(omit.Count>0){
            int pos=0;
            foreach(var e in row.Elements().ToArray()){
                if(e.Name=="forward")pos+=Duration(e);
                if(e.Name=="backup")pos-=Duration(e);
                if(e.Name!="note"||e.Element("chord")!=null)continue;
                var next=e.ElementsAfterSelf().FirstOrDefault(q=>q.Name=="backup"||q.Name=="forward"||q.Name=="note"&&q.Element("chord")==null);
                if(omit.Contains(e)&&pos+Duration(e)>total&&(next==null||next.Name=="backup")){
                    var chord=e.ElementsAfterSelf().TakeWhile(q=>q.Name=="note"&&q.Element("chord")!=null).ToArray();
                    if(chord.All(omit.Contains)&&(next==null||Duration(next)==pos+Duration(e))){
                        if(next!=null)next.SetElementValue("duration",pos);
                        e.Remove();foreach(var item in chord)item.Remove();changed=true;continue;
                    }
                }
                pos+=Duration(e);
            }
        }
        return changed;
    }

    class Head {
        public string Stem; public int Beams, Pitch, Alter;
        public bool Flagged, Known; public double Left;
        public string Step {get{return "CDEFGAB"[Pitch%7].ToString();}}
        public bool Matches(XElement n) {
            var p=n.Element("pitch");
            return p!=null&&(string)p.Element("step")==Step&&(int?)p.Element("octave")==Pitch/7&&Number((string)p.Element("alter"),0)==Alter;
        }
        public XElement Note(int div,bool chord,int staff,int voice,bool running) {
            var p=new XElement("pitch",new XElement("step",Step));
            if(Alter!=0)p.Add(new XElement("alter",Alter));
            p.Add(new XElement("octave",Pitch/7));
            return new XElement("note",chord?new XElement("chord"):null,p,
                new XElement("duration",div/(running?4:2)),new XElement("voice",voice),
                new XElement("type",running?"16th":"eighth"),new XElement("staff",staff));
        }
    }
    // Gather the connections once per system. Glyph ids are local to a page.
    class Graph {
        public XElement[] Clefs,Heads,Rests;
        public Dictionary<string,string> st=new Dictionary<string,string>();
        public Dictionary<string,int> alters=new Dictionary<string,int>(),beams=new Dictionary<string,int>();
        public Dictionary<string,int> hooks=new Dictionary<string,int>();
        public Dictionary<string,XElement> accidentalSigns=new Dictionary<string,XElement>();
        public HashSet<string> flags=new HashSet<string>();
        public Graph(XElement system){
            var sig=system.Element("sig");
            if(sig==null)throw new InvalidDataException();
            var symbols=sig.Descendants().Where(n=>n.Attribute("id")!=null).ToDictionary(n=>A(n,"id"));
            Clefs=symbols.Values.Where(n=>n.Name=="clef").ToArray();
            Heads=symbols.Values.Where(n=>n.Name=="head").ToArray();
            Rests=symbols.Values.Where(n=>n.Name=="rest").ToArray();
            foreach(var link in sig.Descendants("relation")){
                string src=A(link,"source"),dst=A(link,"target");
                XElement glyph;
                if(link.Element("head-stem")!=null)st[src]=dst;
                else if(link.Element("beam-stem")!=null)beams[dst]=beams.ContainsKey(dst)?beams[dst]+1:1;
                else if(link.Element("flag-stem")!=null&&symbols.TryGetValue(src,out glyph)&&Regex.IsMatch(A(glyph,"shape"),@"^FLAG_[12](_DOWN)?$")){
                    hooks[dst]=A(glyph,"shape")[5]-'0';
                    if(hooks[dst]==1)flags.Add(dst);
                }
                else if(link.Element("alter-head")!=null&&symbols.TryGetValue(src,out glyph)){
                    accidentalSigns[dst]=glyph;
                    string z=A(glyph,"shape");
                    alters[dst]=z=="SHARP"?1:z=="FLAT"?-1:z=="NATURAL"?0:z=="DOUBLE_SHARP"?2:z=="DOUBLE_FLAT"?-2:99;
                }
            }
        }
        public Head[] ForStaff(XElement[] heads,string staff,double right,int key){
            string sharp="FCGDAEB",flat="BEADGCF";var state=new Dictionary<int,int>();var output=new List<Head>();
            var clefs=Clefs.Where(c=>A(c,"staff")==staff&&X(c)<right).OrderBy(X).ToArray();
            foreach(var h in heads.Where(n=>A(n,"staff")==staff).OrderBy(X)){
                string id=A(h,"id"),stem;
                if(!st.TryGetValue(id,out stem))return null;
                var clef=clefs.LastOrDefault(c=>X(c)<X(h)); if(clef==null)return null;
                string kind=A(clef,"kind");
                if(kind!="TREBLE"&&kind!="BASS")return null;
                double pos=Number(A(h,"pitch"),100);
                if(pos!=Math.Round(pos)||Math.Abs(pos)>22||A(h,"shape")!="NOTEHEAD_BLACK")return null;
                int pitch=(kind=="TREBLE"?34:22)-(int)pos,alter;
                if(!alters.TryGetValue(id,out alter)&&!state.TryGetValue(pitch,out alter)){
                    char c="CDEFGAB"[pitch%7];
                    alter=key>0&&sharp.IndexOf(c)<key?1:key<0&&flat.IndexOf(c)<-key?-1:0;
                }
                if(Math.Abs(alter)>1)return null;
                state[pitch]=alter;
                output.Add(new Head{Left=X(h),Pitch=pitch,Alter=alter,Stem=stem,Known=Number(A(h,"ctx-grade"),0)>=.78,
                  Beams=beams.ContainsKey(stem)?beams[stem]:0,Flagged=flags.Contains(stem)});
            }
            return output.ToArray();
        }
    }
    // A hollow head attached to two beams, or an isolated false dot, can
    // push a complete beamed run past the bar. Verify a full grid against the
    // actual stems before touching duration or any polyphonic backup offsets.
    static bool NormalizeBeams(XElement row,Graph graph,XElement[] raw,string staff,int div,int width){
        if(width<8||width>32||div<4||div>65536||div%4!=0||row.Elements("attributes").Count()>1)return false;
        if(row.Descendants().Any(t=>t.Name=="time-modification"||t.Name=="tuplet"||t.Name=="grace"||t.Name=="tie"))return false;
        int tick=div/4,total=tick*width;
        var upper=row.Elements("note").Where(n=>IsUpper(n)&&n.Elements("beam").Count()==2).ToArray();
        if(upper.Length!=width||upper.All(e=>Duration(e)==tick)||upper.Any(n=>n.Element("pitch")==null||
          n.Element("chord")!=null||Duration(n)<tick||Duration(n)>tick*2||n.Attribute("default-x")==null))return false;
        var pack=raw.Where(h=>A(h,"staff")==staff&&graph.st.ContainsKey(A(h,"id"))).Where(h=>{
            var stem=graph.st[A(h,"id")];return graph.beams.ContainsKey(stem)&&graph.beams[stem]==2;
        }).OrderBy(X).ToArray();
        if(pack.Length!=width||pack.Select(h=>graph.st[A(h,"id")]).Distinct().Count()!=width)return false;
        var span=(X(pack.Last())-X(pack.First()))/(width-1);
        if(span<3)return false;
        for(int i=1;i<width;i++){
            double gap=X(pack[i])-X(pack[i-1]);
            if(gap<span*.42||gap>span*1.78||N(upper[i],"default-x")<=N(upper[i-1],"default-x"))return false;
        }
        var anchors=new Dictionary<int,int>();
        int before=0;
        for(int i=0;i<width;i++){
            if(before!=i*tick)anchors[before]=i*tick;
            before+=Duration(upper[i]);
        }
        anchors[before]=total;
        int old=0,now=0,idx=0;
        var durations=new Dictionary<XElement,int>();
        foreach(var e in row.Elements()){
            int d=Duration(e);
            if(e.Name=="backup"||e.Name=="forward"){
                int step=e.Name=="backup"?-1:1;
                old+=step*d;
                int next;
                if(!anchors.TryGetValue(old,out next)||old%tick==0&&old<total&&old%(2*tick)==0)next=old;
                int revised=(next-now)*step;
                if(revised<=0||next>total||next<0)return false;
                if(d!=revised)durations[e]=revised;
                now=next;continue;
            }
            if(e.Name!="note"||e.Element("chord")!=null)continue;
            if(idx<width&&e==upper[idx]){
                if(now!=idx*tick)return false;
                idx++;old+=d;now+=tick;
            }else{
                old+=d;now+=d;
                if(now>total)return false;
            }
        }
        if(idx!=width)return false;
        foreach(var note in upper){
            note.SetElementValue("duration",tick);note.SetElementValue("type","16th");
            note.Elements("dot").Remove();
        }
        foreach(var v in durations)v.Key.SetElementValue("duration",v.Value);
        return true;
    }

    static bool IsUpper(XElement n){return ((string)n.Element("staff")??"1")=="1";}
    static int Duration(XElement n){return (int?)n.Element("duration")??0;}
    // A lower chord omitted entirely from the export may be restored only
    // at an anchored subdivision, with its own independent eighth flag.
    static int AddBass(XElement measure,Head[] line,Head[] bass,int div,double spacing) {
        if(bass==null||bass.Length==0||bass.Length>5||bass.Any(h=>!h.Known||!h.Flagged||h.Beams>0||h.Stem!=bass[0].Stem))return 0;
        if(measure.Elements("note").Any(n=>!IsUpper(n))||measure.Elements("backup").Count()!=1)return 0;
        int at=Array.FindIndex(line,h=>bass.All(b=>Math.Abs(h.Left-b.Left)<spacing*.24));
        if(at<0||at%2!=0||measure.Elements("barline").Any())return 0;
        for(int p=0;p<line.Length;p+=2){
            if(p==at){
                int k=0;
                foreach(var h in bass.OrderBy(n=>n.Pitch))measure.Add(h.Note(div,k++>0,2,5,false));
            }else measure.Add(new XElement("note",new XElement("rest"),new XElement("duration",div/2),new XElement("voice",5),new XElement("type","eighth"),new XElement("staff",2)));
        }
        return bass.Length;
    }
    static bool TryFix(XElement measure,Graph g,XElement[] raw,string[] staff,double left,double right,int div,int width,int key,out int recovered) {
        recovered=0;
        if(div<4||div>65536||div%4!=0||width<8||width>24||width%2!=0||Math.Abs(key)>7)return false;
        if(measure.Descendants().Any(t=>t.Name=="tuplet"||t.Name=="time-modification"||t.Name=="grace"||t.Name=="octave-shift"||t.Name=="tie"))return false;
        var notes=measure.Elements("note").Where(IsUpper).ToArray();
        if(notes.Length<2||notes.Length>width||notes.Any(n=>n.Element("pitch")==null||n.Element("chord")!=null||n.Element("dot")!=null))return false;
        if(notes.Select(n=>(string)n.Element("voice")).Distinct().Count()!=1)return false;
        // No other voice, crossed hands or mid-phrase directives in this run.
        if(measure.Elements().SkipWhile(n=>n!=notes[0]).TakeWhile(n=>n!=notes.Last()).Any(n=>n.Name!="note"||!IsUpper(n)))return false;
        if(measure.Elements().TakeWhile(n=>n!=notes[0]).Any(n=>n.Name=="note"||n.Name=="backup"||n.Name=="forward"))return false;
        if(g.Rests.Any(r=>A(r,"staff")==staff[0]&&X(r)>=left&&X(r)<right))return false;
        var line=g.ForStaff(raw,staff[0],right,key);
        if(line==null||line.Length!=width||line.Select(h=>h.Stem).Distinct().Count()!=width)return false;
        if(line.Count(h=>h.Beams==2)<width/2||line.Any(h=>h.Beams>2))return false;
        double spacing=(line.Last().Left-line[0].Left)/(width-1);
        if(spacing<=0||spacing*width<(right-left)*.62||right-line.Last().Left>spacing*1.7)return false;
        for(int i=0;i<width;i++){
            double gap=i==0?spacing:line[i].Left-line[i-1].Left;
            if(gap<.53*spacing||gap>1.58*spacing)return false;
            if(i<notes.Length){if(!line[i].Matches(notes[i]))return false;}
            else if(!line[i].Known)return false;
        }
        int tick=div/4,total=tick*width,old=notes.Sum(n=>Duration(n));
        if(notes.Length==width&&old<=total)return false;
        if(old!=total&&measure.Elements("note").Any(n=>!IsUpper(n)&&n.Element("pitch")!=null)){
            if(old<total||measure.Elements("note").Where(n=>!IsUpper(n)&&n.Element("chord")==null).Sum(n=>Duration(n))>total)return false;
        }
        var backup=measure.Elements("backup").FirstOrDefault();
        if(backup!=null&&Duration(backup)!=old)return false;
        if(backup!=null&&measure.Elements("backup").Count()!=1)return false;
        if(measure.Elements("forward").Any())return false;
        if(notes.Any(n=>n.Element("type")==null||n.Element("duration")==null))return false;
        if(notes.Any(n=>Duration(n)!=tick&&n.Elements("beam").Any()&&n.Elements("beam").Count()!=2))return false;
        foreach(var note in notes){
            note.SetElementValue("duration",tick);
            note.SetElementValue("type","16th");
        }
        XElement last=notes.Last();
        int voice=(int?)last.Element("voice")??1;
        for(int i=notes.Length;i<width;i++){
            var added=line[i].Note(div,false,1,voice,true);last.AddAfterSelf(added);last=added;recovered++;
        }
        if(backup!=null)backup.SetElementValue("duration",total);
        foreach(var rest in measure.Elements("note").Where(n=>!IsUpper(n)&&n.Element("rest")!=null&&Duration(n)==old))
            rest.SetElementValue("duration",total);
        if(staff.Length==2)recovered+=AddBass(measure,line,g.ForStaff(raw,staff[1],right,key),div,spacing);
        return true;
    }

    // A thick pair of beams crossing a staff line can be split into a
    // row of fictitious black heads. Require raster evidence, a distinct
    // stem for every real attack, matching left-hand attacks AND rests.
    static bool RecoverBand(XElement row,Graph graph,Staff[] layout,Raster image,XElement[] raw,double left,double right,int key,int width,int div,out int added){
        added=0;
        if(layout.Length!=2||width<8||width>24||width%2!=0||div<4||div%4!=0||image==null||Math.Abs(key)>7)return false;
        if(row.Descendants().Any(t=>t.Name=="tie"||t.Name=="time-modification"||t.Name=="grace"||t.Name=="tuplet"||t.Name=="octave-shift"))return false;
        if(row.Elements().SkipWhile(x=>x.Name!="note").Any(x=>x.Name!="note"&&x.Name!="backup"&&x.Name!="forward"))return false;
        int count=Pitched(row);if(raw.Length<=count+3)return false;
        var top=layout[0];var bottom=layout[1];double space=top.Space;
        if(space<9||space>40||layout.Any(s=>s.switches.Count!=0))return false;
        var ghost=raw.Where(x=>A(x,"staff")==top.Id&&image.Band(X(x),Y(x),space)).ToArray();
        if(ghost.Length<3||ghost.Max(e=>Y(e))-ghost.Min(e=>Y(e))>space*.52||ghost.Max(e=>X(e))-ghost.Min(e=>X(e))<3*space)return false;
        if(ghost.Any(e=>!graph.st.ContainsKey(A(e,"id"))))return false;
        var heads=graph.ForStaff(raw.Except(ghost).ToArray(),top.Id,right,key);
        var bass=graph.ForStaff(raw,bottom.Id,right,key);
        if(heads==null||bass==null||bass.Length<2||bass.Any(h=>!h.Known||!h.Flagged||h.Beams!=0))return false;
        var line=heads.Where(h=>!h.Flagged).ToArray();
        if(line.Length!=width||line.Any(h=>!h.Known||h.Beams>2)||line.Count(h=>h.Beams==2)<width/2||line.Select(h=>h.Stem).Distinct().Count()!=width)return false;
        if(ghost.Any(h=>!line.Any(v=>v.Stem==graph.st[A(h,"id")])))return false;
        double step=(line.Last().Left-line[0].Left)/(width-1);
        if(step<1.4*space||step*width<(right-left)*.60)return false;
        for(int j=1;j<width;j++){
            double gap=line[j].Left-line[j-1].Left;
            if(gap<step*.52||gap>step*1.58)return false;
        }
        int total=div*width/4;
        var other=heads.Where(h=>h.Flagged).ToArray();
        var voices=new List<XElement>();
        for(int s=0;s<2;s++){
            var extra=s==0?other:bass;
            if(extra.Length==0)continue;
            var chords=new Dictionary<int,Head[]>();
            foreach(var group in extra.GroupBy(h=>h.Stem)){
                if(group.Count()>5||group.Max(h=>h.Left)-group.Min(h=>h.Left)>space*1.45)return false;
                int slot=Array.FindIndex(line,h=>Math.Abs(h.Left-group.Average(a=>a.Left))<step*.32);
                if(slot<0||slot%2!=0||chords.ContainsKey(slot))return false;
                chords[slot]=group.OrderBy(h=>h.Pitch).ToArray();
            }
            int voice=s==0?2:5;
            voices.Add(new XElement("backup",new XElement("duration",total)));
            for(int i=0;i<width;i+=2){
                if(chords.ContainsKey(i)){
                    int k=0;
                    foreach(var h in chords[i])voices.Add(h.Note(div,k++!=0,s+1,voice,false));
                }else{
                    if(s==1&&!graph.Rests.Any(r=>A(r,"staff")==bottom.Id&&A(r,"shape")=="EIGHTH_REST"&&Math.Abs(X(r)-line[i].Left)<step*.4))return false;
                    voices.Add(new XElement("note",new XElement("rest"),new XElement("duration",div/2),new XElement("voice",voice),new XElement("type","eighth"),new XElement("staff",s+1)));
                }
            }
        }
        if(heads.Length+bass.Length<=count)return false;
        var upper=new List<XElement>();
        foreach(var h in line){
            var n=h.Note(div,false,1,1,true);
            if(top.octaves.Any(o=>h.Left>=o[0]&&h.Left<=o[1])){
                if(h.Pitch+7>56)return false;
                Pitch(n.Element("pitch"),h.Pitch+7,h.Alter);
            }
            upper.Add(n);
        }
        row.Elements().Where(e=>e.Name=="note"||e.Name=="forward"||e.Name=="backup").Remove();
        row.Add(upper);row.Add(voices);
        added=heads.Length+bass.Length-count;
        return true;
    }

    static int Sixteenths(XElement stack){
        var words=A(stack,"expected").Split('/');
        int n,d;
        if(words.Length==1&&words[0]=="1")return 16;
        if(words.Length!=2||!int.TryParse(words[0],out n)||!int.TryParse(words[1],out d)||n<=0||n>64||d<=0||16*n%d!=0)return 0;
        return 16*n/d;
    }
    static int Pitched(XElement row){
        return row.Elements("note").Count(n=>n.Element("pitch")!=null);
    }
    // Audiveris can omit the opening measure (including divisions) if an
    // untimed wedge prevented export. Accept only agreement between printed
    // bar numbers, the symbol graph and at least eight undotted note types.
    static XElement OpeningAttributes(XElement[] rows,XElement system,XElement stack,Staff[] layout){
        if(rows.Length<2||N(rows[0],"number")!=2||N(stack,"id")!=1||layout.Length!=2||
           rows[0].Element("attributes")!=null||Sixteenths(stack)!=16)return null;
        var sig=system.Element("sig");
        if(sig==null||sig.Descendants("key").Any()||
           sig.Descendants("time-whole").Count(x=>A(x,"shape")=="COMMON_TIME")!=2)return null;
        var units=new List<int>();
        foreach(var row in rows.Take(4)){
            if(row.Element("attributes")!=null)break;
            foreach(var note in row.Elements("note")){
                if(note.Element("time-modification")!=null||note.Element("dot")!=null||note.Element("pitch")==null)continue;
                int d=Duration(note);
                if(d<1||d>100000)continue;
                switch((string)note.Element("type")){
                    case "quarter":units.Add(d);break;
                    case "eighth":units.Add(2*d);break;
                    case "16th":units.Add(4*d);break;
                    case "32nd":units.Add(8*d);break;
                }
            }
        }
        if(units.Count<8||units.Distinct().Count()!=1||units[0]%4!=0)return null;
        var attributes=new XElement("attributes",new XElement("divisions",units[0]),
             new XElement("key",new XElement("fifths",0)),
             new XElement("time",new XAttribute("symbol","common"),new XElement("beats",4),new XElement("beat-type",4)),
             new XElement("staves",2));
        for(int i=0;i<2;i++){
            var clef=sig.Descendants("clef").Where(n=>A(n,"staff")==layout[i].Id).OrderBy(X).FirstOrDefault();
            if(clef==null||!new[]{"TREBLE","BASS"}.Contains(A(clef,"kind")))return null;
            bool high=A(clef,"kind")=="TREBLE";
            attributes.Add(new XElement("clef",new XAttribute("number",i+1),new XElement("sign",high?"G":"F"),new XElement("line",high?2:4)));
        }
        return attributes;
    }
    // Only called on a fresh optical result. Check the opening time signature
    // against consecutive fully populated two-staff bars, excluding pickups.
    static string CheckOpeningPulse(XElement[] rows){
        if(rows.Length<17)return "";
        var attr=rows[0].Element("attributes");
        if(attr==null||(int?)attr.Element("staves")!=2||attr.Elements("time").Count()!=1)return "";
        var time=attr.Element("time");
        int stated=(int?)time.Element("beats")??0;
        int div=(int?)attr.Element("divisions")??0;
        if(div<=0||div>100000||stated<2||stated>4||(int?)time.Element("beat-type")!=4||time.Attribute("symbol")!=null)return "";
        var counts=new List<int>();
        foreach(var m in rows.Skip(1).Take(16)){
            if(m.Descendants("time").Any()||m.Descendants("divisions").Any())return "";
            if(!m.Elements("note").Any(n=>!IsUpper(n)&&n.Element("pitch")!=null)||
               !m.Elements("note").Any(n=>IsUpper(n)&&n.Element("pitch")!=null))continue;
            long q=0,top=0;
            foreach(var c in m.Elements()){
                if(c.Name=="backup")q-=Duration(c);
                else if(c.Name=="forward"||c.Name=="note"&&c.Element("chord")==null)q+=Duration(c);
                top=Math.Max(top,q);
            }
            if(top>0&&top%div==0&&top<=4*div)counts.Add((int)(top/div));
        }
        if(counts.Count<12)return "";
        var common=counts.GroupBy(v=>v).OrderByDescending(x=>x.Count()).First();
        if(common.Key<2||common.Key>=stated||common.Count()<12||counts.Count(n=>n==stated)>3)return "";
        time.SetElementValue("beats",common.Key);
        return "根据开头双手小节的实际时值，将起始拍号从 "+stated+"/4 复核为 "+common.Key+"/4。";
    }
    public static byte[] Repair(string omrPath,string mxlPath,out string report){
        byte[] data=File.ReadAllBytes(mxlPath);
        report="";
        if(!File.Exists(omrPath))return data;
        try{
            using(var file=File.OpenRead(omrPath))
            using(var omr=new ZipArchive(file,ZipArchiveMode.Read))
            using(var output=new MemoryStream()){
                output.Write(data,0,data.Length);output.Position=0;
                using(var mxl=new ZipArchive(output,ZipArchiveMode.Update,true)){
                    var entries=mxl.Entries.Where(e=>!e.FullName.StartsWith("META-INF/",StringComparison.OrdinalIgnoreCase)&&Regex.IsMatch(e.FullName,@"\.(musicxml|xml)$",RegexOptions.IgnoreCase)).ToArray();
                    if(entries.Length!=1)return data;
                    var entry=entries[0];var score=Read(entry);
                    if(score.Root.Elements("part").Count()!=1)return data;
                    if(score.Descendants("transpose").Any())return data;
                    var rows=score.Root.Element("part").Elements("measure").ToArray();
                    int index=0,div=0,key=0,added=0,changed=0;
                    int[] numbers=rows.Select(r=>(int)N(r,"number")).ToArray();
                    bool numbered=numbers.Length>=2&&(numbers[0]==1||numbers[0]==2)&&numbers.Skip(1).Select((v,i)=>v>numbers[i]&&v-numbers[i]<=2).All(x=>x);
                    int gaps=0;
                    string pulse=CheckOpeningPulse(rows);
                    var suspect=new List<int>();
                    var sheets=omr.Entries.Where(e=>Regex.IsMatch(e.FullName,@"^sheet#\d+/sheet#\d+\.xml$")).OrderBy(e=>int.Parse(Regex.Match(e.FullName,@"\d+").Value));
                    foreach(var page in sheets){
                    var doc=Read(page);var image=Raster.Load(omr.GetEntry(page.FullName.Split('/')[0]+"/BINARY.png"));
                    foreach(var system in doc.Descendants("system")){
                        var stacks=system.Elements("stack").ToArray();
                        var parts=system.Elements("part").ToArray();
                        if(parts.Length!=1)return data;
                        var measures=parts[0].Elements("measure").ToArray();
                        var staff=parts[0].Elements("staff").Select(s=>A(s,"id")).ToArray();
                        if(staff.Length<1||staff.Length>2||measures.Length!=stacks.Length)return data;
                        var graph=new Graph(system);
                        // A legitimate modulation is normally printed on both
                        // staves. A lone, shortened signature between matching
                        // full signatures is often a scan dropout.
                        int? consensus=SurroundingKey(system);
                        bool keyRepair=false;
                        var layout=parts[0].Elements("staff").Select(s=>new Staff(s)).ToArray();
                        foreach(var line in layout)line.Inspect(graph,image,system);
                        if(image!=null)image.Learn(system,layout[0].Space);
                        int consensusMeter=MeterConsensus(graph,layout,stacks);
                        for(int j=0;j<stacks.Length;j++){
                            if(A(stacks[j],"special")=="CAUTIONARY")continue;
                            if(index>=rows.Length)return data;
                            var stack=stacks[j];var row=rows[index];
                            bool gap=numbered&&numbers[index]==index+gaps+2&&N(stack,"id")==index+gaps+1&&(j>0||index==0&&gaps==0);
                            if(gap){row=new XElement("measure",new XAttribute("number",index+gaps+1));}
                            else index++;
                            if(gap&&index==0){
                                var header=OpeningAttributes(rows,system,stack,layout);
                                if(header==null){report="首小节及其时值信息遗漏，无法可靠复原。";return data;}
                                row.Add(header);
                            }
                            var attr=row.Element("attributes");
                            if(attr!=null){
                                div=(int?)attr.Element("divisions")??div;
                                var k=attr.Element("key");
                                if(k!=null){
                                    int previousKey=key;
                                    key=(int?)k.Element("fifths")??99;
                                    // Reject a single-staff "signature" drawn inside a
                                    // running group, long after the first note. This is
                                    // usually a misread accidental in an older engraving.
                                    if(j>0&&staff.Length==2&&Math.Abs(key)==1&&k.Attribute("number")!=null){
                                        double start=N(stack,"left"),end=N(stack,"right");
                                        var keys=system.Element("sig").Descendants("key").Where(e=>e.Attribute("fifths")!=null&&X(e)>start&&X(e)<end).ToArray();
                                        if(keys.Length==1&&N(keys[0],"ctx-grade")<.65&&graph.Heads.Count(h=>X(h)>start&&X(h)<X(keys[0])-layout[0].Space)>2&&
                                           !row.Descendants("clef").Any()&&consensusMeter>0){
                                            key=previousKey;k.Remove();keyRepair=true;changed++;
                                        }
                                    }
                                    if(j==0&&consensus.HasValue&&key!=consensus.Value&&Math.Sign(key)==Math.Sign(consensus.Value)&&Math.Abs(key)<Math.Abs(consensus.Value)){
                                        key=consensus.Value;k.SetElementValue("fifths",key);
                                        keyRepair=true;changed++;
                                    }
                                }
                            }
                            double left=Number(A(stack,"left"),-1),right=Number(A(stack,"right"),-1);
                            if(left<0||right<=left)continue;
                            var raw=graph.Heads.Where(h=>X(h)>=left&&X(h)<right).ToArray();
                            if(keyRepair)RestoreSignature(row,key);
                            int recovered;
                            int units=Sixteenths(stack);
                            bool section=j>0&&!gap&&index>1&&rows[index-2].Elements("barline").Elements("bar-style").Any(b=>b.Value=="light-light")&&A(stacks[j-1],"duration")!=A(stacks[j-1],"expected");
                            bool incomplete;
                            if(CrossStaff(row,graph,layout,image,raw,left,right,key,units>0?units:consensusMeter,div,out recovered,out incomplete)||
                               LedgerPassage(row,graph,layout,image,raw,left,right,units,div,key,out recovered,out incomplete)||
                               Interlaced(row,graph,layout,raw,left,units,div,key,out recovered)||
                               HandOff(row,graph,layout,raw,left,right,key,units,div,out recovered)||
                               AlternatingOctaves(row,graph,layout,raw,left,key,units,div,out recovered)||
                               EvenRun(row,graph,layout,raw,left,right,key,units,div,section,out recovered)){
                                if(gap){rows[index].AddBeforeSelf(row);gaps++;}
                                added+=recovered;changed++;
                                for(int k=0;k<layout.Length;k++)InspectAlterations(row,graph,layout[k],k+1,raw,left,key,image);
                                if(incomplete||raw.Length>Pitched(row)+3||A(measures[j],"abnormal")=="true")suspect.Add(index+gaps);
                                continue;
                            }
                            if(gap&&index==0&&div>0){
                                row.Add(new XElement("note",new XElement("rest",new XAttribute("measure","yes")),new XElement("duration",div*4),new XElement("staff",1)));
                                rows[0].AddBeforeSelf(row);gaps++;changed++;suspect.Add(1);
                                pulse+="首小节缺失，已保留其拍数并恢复后续计时，首小节暂时静音。";continue;
                            }
                            if(gap){report="导出缺少第 "+(index+gaps+1)+" 小节，无法确认其节奏。";return data;}
                            if(RecoverBand(row,graph,layout,image,raw,left,right,key,Sixteenths(stack),div,out recovered)){
                                added+=recovered;changed++;continue;
                            }
                            bool revised=NormalizeBeams(row,graph,raw,staff[0],div,Sixteenths(stack));
                            for(int k=0;k<layout.Length;k++)revised|=Recheck(row,graph,layout[k],k+1,raw,left,key,Sixteenths(stack)*div/4);
                            bool suspectHere=raw.Length>Pitched(row)||A(measures[j],"abnormal")=="true"||A(stack,"excess")!="";
                            bool bassPresent=row.Elements("note").Any(n=>!IsUpper(n)&&n.Element("pitch")!=null);
                            int count;
                            if(suspectHere&&row.Elements("attributes").Count()<=1&&TryFix(row,graph,raw,staff,left,right,div,Sixteenths(stack),key,out count)){
                                added+=count;revised=true;
                                if(raw.Length==Pitched(row)&&(staff.Length==1||bassPresent))suspectHere=false;
                            }
                            for(int k=0;k<layout.Length;k++)
                                revised|=InspectAlterations(row,graph,layout[k],k+1,raw,left,key,image);
                            int missingBass=BassAttack(row,graph,layout,image,raw,units,div,key);
                            if(missingBass>0){added+=missingBass;revised=true;}
                            if(revised)changed++;
                            if(suspectHere)suspect.Add(index+gaps);
                        }
                    }
                    }
                    if(index!=rows.Length)return data;
                    if(suspect.Count>0)report=string.Format("疑似节奏异常或漏音 {0} 小节（第 {1} 小节{2}）。",suspect.Count,string.Join("、",suspect.Take(8)),suspect.Count>8?"等":"");
                    if(gaps>0&&!pulse.Contains("静音"))report="按谱面还原 "+gaps+" 个被跳过的小节。"+report;
                    report=pulse+report;
                    if(changed==0&&pulse.Length==0)return data;
                    using(var dst=entry.Open()){dst.SetLength(0);score.Save(dst,SaveOptions.DisableFormatting);}
                    if(changed>0)report=string.Format("符头复核修正 {0} 小节，补回 {1} 个音。",changed,added)+report;
                }
                return output.ToArray();
            }
        }catch(Exception){report="符头复核未完成，已保留原始识别结果。";return data;}
    }
}
