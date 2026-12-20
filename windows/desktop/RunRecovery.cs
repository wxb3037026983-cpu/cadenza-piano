using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Xml.Linq;

// Reconstruct a regular, beamed layer only when the physical note columns,
// beam evidence, meter and accompaniment agree. A gap consumes time but
// never supplies a new pitch. Every emitted key comes from a printed head.
static partial class Recovery {
    static int? SurroundingKey(XElement system){
        var here=system.Element("sig").Descendants("key").Where(e=>e.Attribute("fifths")!=null).ToArray();
        if(here.Length!=1||system.Elements("part").Elements("staff").Count()!=2)return null;
        var prior=system.ElementsBeforeSelf("system").LastOrDefault();
        var next=system.ElementsAfterSelf("system").FirstOrDefault();
        if(prior==null||next==null)return null;
        var keys=new[]{prior,next}.SelectMany(s=>s.Element("sig").Descendants("key"))
            .Where(e=>e.Attribute("fifths")!=null).Select(e=>(int)N(e,"fifths")).ToArray();
        return keys.Length==4&&keys.Distinct().Count()==1&&Math.Abs(keys[0])<=7?(int?)keys[0]:null;
    }
    static void RestoreSignature(XElement row,int key){
        var marked=new HashSet<string>();
        foreach(var n in row.Elements("note").Where(n=>n.Element("pitch")!=null).OrderBy(n=>N(n,"default-x"))){
            var p=n.Element("pitch");int diat=Diatonic(p);if(diat<5||diat>56)continue;
            string id=(string)n.Element("staff")+"-"+diat;
            if(n.Element("accidental")!=null||n.Element("tie")!=null){marked.Add(id);continue;}
            if(!marked.Contains(id)&&p.Element("alter")==null&&ByKey(diat,key)!=0)Pitch(p,diat,ByKey(diat,key));
        }
    }
    sealed class Attack {
        public double X;
        public int Staff,Diat,Alter,Beams,Flag,Tick,Length;
        public bool Shared,Explicit;
        public XElement Source;
    }
    static List<Attack> Attacks(Graph g,Staff[] layout,XElement[] raw,int key){
        var notes=new List<Attack>();
        foreach(var e in raw.OrderBy(X)){
            if(A(e,"shape")!="NOTEHEAD_BLACK"||N(e,"ctx-grade")<.55)continue;
            int ix=Array.FindIndex(layout,v=>v.Id==A(e,"staff"));
            if(ix<0)continue;
            var st=layout[ix];double x=X(e);
            var clef=g.Clefs.Where(c=>A(c,"staff")==st.Id&&X(c)<x).OrderBy(X).LastOrDefault();
            if(clef==null||(A(clef,"kind")!="TREBLE"&&A(clef,"kind")!="BASS"))continue;
            int pitch=(A(clef,"kind")=="TREBLE"?34:22)-Round(N(e,"pitch"));
            if(st.switches.Any(v=>v>X(clef)&&x>v+st.Space))pitch+=12;
            if(st.octaves.Any(v=>x>=v[0]&&x<=v[1]))pitch+=7;
            if(pitch<5||pitch>56)continue;
            string stem;int beams=0,flag=0,alt;
            if(g.st.TryGetValue(A(e,"id"),out stem)){
                g.beams.TryGetValue(stem,out beams);g.hooks.TryGetValue(stem,out flag);
            }
            bool mark=g.alters.TryGetValue(A(e,"id"),out alt);
            if(mark&&Math.Abs(alt)>2)return null;
            var last=notes.LastOrDefault(z=>z.Staff==ix&&z.Diat==pitch);
            if(!mark)alt=last==null?ByKey(pitch,key):last.Alter;
            if(last!=null&&Math.Abs(last.X-x)<.4*st.Space){
                last.Shared=true;
                last.Beams=Math.Max(last.Beams,beams);last.Flag=Math.Max(last.Flag,flag);
                if(mark){last.Alter=alt;last.Explicit=true;}
                continue;
            }
            notes.Add(new Attack{X=x,Staff=ix,Diat=pitch,Alter=alt,Explicit=mark,Source=e,Beams=beams,Flag=flag});
        }
        return notes;
    }
    static List<List<Attack>> Columns(IEnumerable<Attack> notes,double tolerance){
        var columns=new List<List<Attack>>();
        foreach(var h in notes.OrderBy(z=>z.X)){
            if(columns.Count==0||h.X-columns.Last()[0].X>tolerance)columns.Add(new List<Attack>());
            columns.Last().Add(h);
        }
        return columns;
    }
    static int Nearest(double[] x,double pos){
        int best=0;for(int i=1;i<x.Length;i++)if(Math.Abs(x[i]-pos)<Math.Abs(x[best]-pos))best=i;
        return best;
    }
    // In interlocking octaves each column must have one unique octave
    // dyad, exactly one hand, and the complete number of eighths.
    static bool AlternatingOctaves(XElement row,Graph g,Staff[] layout,XElement[] raw,double left,int key,int width,int div,out int added){
        added=0;
        if(layout.Length!=2||layout.Any(st=>st.Space<9||st.Space>45)||width<8||width>24||width%2!=0||div<4||div%4!=0||Math.Abs(key)>7||
            layout[0].octaves.Count==0||row.Descendants().Any(x=>x.Name=="tie"||x.Name=="grace"||x.Name=="tuplet"||x.Name=="time-modification"))return false;
        var all=Attacks(g,layout,raw,key);
        if(all==null||all.Count<width-2||all.Count>width+1)return false;
        double sp=layout[0].Space;
        var cols=Columns(all,sp*.8);bool pickup=cols.Count==width/2-1&&layout[1].switches.Any(v=>v>left&&v<cols[0][0].X)&&
            g.Rests.Any(r=>A(r,"staff")==layout[1].Id&&X(r)>cols.Last()[0].X-sp&&A(r,"shape")=="EIGHTH_REST");
        if(cols.Count!=width/2&&!pickup)return false;
        var result=new List<Attack>();var xs=new double[cols.Count];
        for(int j=0;j<cols.Count;j++){
            var chord=cols[j];
            if(chord.Count<2||chord.Count>3||chord.Any(v=>v.Staff!=chord[0].Staff||v.Beams>1||v.Flag>1))return false;
            var pair=chord.Where(h=>chord.Any(z=>Math.Abs(h.Diat-z.Diat)==7&&h.Alter==z.Alter)).ToList();
            if(pair.Count!=2)return false;
            xs[j]=pair.Average(h=>h.X);
            if(j>0&&(xs[j]-xs[j-1]<sp*1.4||xs[j]-xs[j-1]>sp*4.5))return false;
            foreach(var h in pair){h.Tick=(j+(pickup?1:0))*2;h.Length=2;result.Add(h);}
        }
        if(result.GroupBy(h=>h.Staff).Count()!=2||result.Count(h=>h.Beams==1||h.Flag==1)<width/2)return false;
        if(layout[1].switches.Count==0&&g.Clefs.Any(c=>A(c,"staff")==layout[1].Id&&A(c,"kind")=="BASS"))return false;
        var grid=new double[width];
        if(pickup){grid[0]=2*xs[0]-xs[1];grid[1]=(grid[0]+xs[0])*.5;}
        for(int i=0;i<xs.Length;i++){
            int at=2*(i+(pickup?1:0));
            grid[at]=xs[i];grid[at+1]=i+1<xs.Length?(xs[i]+xs[i+1])/2:xs[i]+sp;
        }
        bool rebuilt=WriteGrid(row,result,grid,left,sp,div,ref added);
        if(rebuilt&&pickup){
            var first=row.Elements("direction").FirstOrDefault(d=>d.Descendants("dynamics").Any());
            if(first!=null&&first.Element("offset")!=null)first.SetElementValue("offset",div/2);
        }
        return rebuilt;
    }
    // A single beamed line may pass from one hand to the other. Require
    // every column, no overlap, one transfer, and beams on both sides.
    static bool HandOff(XElement row,Graph g,Staff[] layout,XElement[] raw,double left,double right,int key,int width,int div,out int added){
        added=0;
        if(layout.Length!=2||layout.Any(st=>st.Space<9||st.Space>45)||width<8||width>24||width%4!=0||div<4||div%4!=0||Math.Abs(key)>7||
           row.Descendants().Any(n=>n.Name=="tie"||n.Name=="grace"||n.Name=="time-modification"||n.Name=="tuplet"))return false;
        var all=Attacks(g,layout,raw,key);
        if(all==null||all.Count!=width||Pitched(row)>width+2||all.Any(h=>h.Shared||h.Flag>0)||all.Count(h=>h.Beams==2)<width*.6)return false;
        int change=all.FindIndex(z=>z.Staff!=all[0].Staff);
        if(change<3||change>width-3||all.Skip(change).Any(h=>h.Staff==all[0].Staff)||
           all.GroupBy(h=>h.Staff).Any(v=>v.Count(h=>h.Beams==2)<2))return false;
        var grid=all.Select(n=>n.X).ToArray();
        double step=(grid.Last()-grid.First())/(width-1);
        if(step<layout[0].Space*1.5||step*width<(right-left)*.7||right-grid.Last()>step*1.6)return false;
        for(int i=0;i<width;i++){
            if(i>0&&(grid[i]-grid[i-1]<.57*step||grid[i]-grid[i-1]>1.52*step))return false;
            all[i].Length=1;all[i].Tick=i;
        }
        if(row.Elements("attributes").Any(e=>e.ElementsBeforeSelf("note").Any()&&e.Elements().Any(z=>z.Name!="clef")))return false;
        return WriteGrid(row,all,grid,left,layout[0].Space,div,ref added);
    }
    static bool EvenRun(XElement row,Graph graph,Staff[] layout,XElement[] raw,double left,double right,int key,int width,int div,bool section,out int added){
        added=0;
        if(layout.Length!=2||div<4||div%4!=0||div>100000||Math.Abs(key)>7||width<8||width>32||width%2!=0)return false;
        if(layout.Any(s=>s.Space<9||s.Space>45)||row.Descendants().Any(n=>n.Name=="time-modification"||n.Name=="tuplet"||n.Name=="grace"||n.Name=="lyric"))return false;
        if(row.Elements("attributes").Count()>1||row.Elements("attributes").Any(e=>e.ElementsBeforeSelf("note").Any()))return false;
        var all=Attacks(graph,layout,raw,key);if(all==null)return false;
        double sp=layout[0].Space;
        var top=all.Where(t=>t.Staff==0).ToList();
        var bottom=all.Where(t=>t.Staff==1).ToList();
        int shared=top.Count(t=>t.Shared);
        bool detached=top.Count(t=>t.Flag==2)>=3;
        if(!detached&&shared<3)return false;
        if(section&&shared>=3&&top.Count>=8&&top.Count%4==0&&top.Count<width&&bottom.Count==0&&top.All(h=>h.Beams==2))width=top.Count;
        if(top.Count(t=>t.Beams==2)<width*(shared>=4?.30:.49)||top.Count<width-2||top.Count>2*width)return false;
        // Horizontal seconds may be displaced to the other side of a stem.
        if(shared>=3&&top.Count>width){
            // Interior beam fragments can look like extra black heads.
            // Discard only co-located, unstemmed blocks touching a beam.
            foreach(var duplicate in top.Where(h=>!h.Shared&&h.Beams==0&&h.Flag==0&&top.Any(t=>t.Shared&&Math.Abs(t.X-h.X)<sp*.32&&Math.Abs(h.Diat-t.Diat)>=4)).ToList()){
                if(duplicate.Explicit||N(duplicate.Source,"ctx-grade")>.87)continue;
                all.Remove(duplicate);top.Remove(duplicate);
            }
        }
        var line=Columns(top.Where(h=>!detached||h.Flag!=2||h.Beams>=2),sp*.88);
        if(detached&&line.Any(c=>c.Count>1)){
            foreach(var chord in line.Where(c=>c.Count>1)){
                var lead=chord.OrderByDescending(h=>h.Diat).First();
                if(lead.Beams<1||chord.Count>4)return false;
                foreach(var h in chord.Where(h=>h!=lead).ToList()){h.Flag=2;chord.Remove(h);}
            }
        }
        if(line.Count>width||line.Count<width-2||line.Count<7)return false;
        var xs=line.Select(c=>c.Average(h=>h.X)).ToArray();
        double spacing=(xs.Last()-xs[0])/(width-1);
        if(spacing<1.55*sp||spacing*width<(right-left)*.55||right-xs.Last()>spacing*1.9)return false;
        var grid=new double[width];grid[0]=xs[0];int tick=0;
        for(int j=1;j<line.Count;j++){
            double ratio=(xs[j]-xs[j-1])/spacing;
            int distance=ratio>1.57?2:1;
            if(ratio<.47||ratio>2.42||tick+distance>=width)return false;
            if(distance==2)grid[++tick]=(xs[j]+xs[j-1])/2;
            grid[++tick]=xs[j];
        }
        if(tick!=width-1)return false;
        if(!detached&&top.Count(t=>t.Shared&&Nearest(grid,t.X)%2==0)<3)return false;
        foreach(var h in top){
            h.Tick=Nearest(grid,h.X);h.Length=1;
            if(Math.Abs(h.X-grid[h.Tick])>spacing*.52||detached&&h.Flag==2&&h.Tick%2!=0)return false;
        }
        foreach(var chord in Columns(bottom,sp*1.18)){
            double x=chord.Average(h=>h.X);int t=Nearest(grid,x);
            if(Math.Abs(grid[t]-x)>spacing*.45||t%2!=0||chord.Count>5||chord.Any(h=>h.Beams>=2))return false;
            int length=chord.Any(h=>h.Flag==1||h.Beams==1)?2:4;
            if(length==4&&shared>=3&&t+2<width&&graph.Rests.Any(r=>A(r,"staff")==layout[1].Id&&A(r,"shape")=="EIGHTH_REST"&&Math.Abs(X(r)-grid[t+2])<spacing*.8))length=2;
            if(length==4&&shared>=3&&bottom.Count>=4&&bottom.Count(h=>h.Flag==1)>=2&&
               graph.Rests.Any(r=>A(r,"staff")==layout[1].Id&&X(r)>left&&X(r)<right&&A(r,"shape")=="EIGHTH_REST"))length=2;
            if(length>2&&graph.Rests.Any(r=>A(r,"staff")==layout[1].Id&&A(r,"shape")=="EIGHTH_REST"&&t+2<width&&Math.Abs(X(r)-grid[t+2])<spacing*.55))length=2;
            foreach(var h in chord){h.Tick=t;h.Length=length;}
        }
        if(bottom.Count==0&&row.Elements("note").Any(n=>!IsUpper(n)&&n.Element("pitch")!=null))return false;
        if(all.Count<Pitched(row)-shared-2)return false;
        // Do not discard an existing tied note, or an independently timed voice.
        if(row.Descendants("tie").Any())return false;
        return WriteGrid(row,all,grid,left,sp,div,ref added);
    }
    static bool WriteGrid(XElement row,List<Attack> all,double[] grid,double left,double sp,int div,ref int added){
        int unit=div/4;
        var output=new List<XElement>();
        var previous=row.Elements("note").Where(z=>z.Element("pitch")!=null&&z.Attribute("default-x")!=null).ToArray();
        for(int staff=0;staff<2;staff++){
            int end=0;
            if(staff==1&&!all.Any(h=>h.Staff==1))break;
            if(staff>0)output.Add(new XElement("backup",new XElement("duration",unit*grid.Length)));
            foreach(var group in all.Where(h=>h.Staff==staff).GroupBy(h=>h.Tick).OrderBy(g=>g.Key)){
                if(group.Key<end)return false;
                if(group.Key>end)output.Add(new XElement("forward",new XElement("duration",(group.Key-end)*unit)));
                int k=0;
                foreach(var h in group.OrderByDescending(v=>v.Diat)){
                    var p=new XElement("pitch");Pitch(p,h.Diat,h.Alter);
                    int len=Math.Min(h.Length,grid.Length-group.Key);
                    var n=new XElement("note",new XAttribute("default-x",Round(10*((h.X-left)/sp-.65))),
                        k++==0?null:new XElement("chord"),p,new XElement("duration",unit*len),new XElement("voice",staff==0?1:5),
                        new XElement("type",len==1?"16th":len==2?"eighth":"quarter"),new XElement("staff",staff+1));
                    if(h.Explicit)n.Element("type").AddAfterSelf(new XElement("accidental",new[]{"flat-flat","flat","natural","sharp","double-sharp"}[2+h.Alter]));
                    var matching=previous.Where(z=>((int?)z.Element("staff")??1)==staff+1&&Diatonic(z.Element("pitch"))==h.Diat)
                        .OrderBy(z=>Math.Abs(N(z,"default-x")-N(n,"default-x"))).FirstOrDefault();
                    if(matching!=null&&Math.Abs(N(matching,"default-x")-N(n,"default-x"))<6){
                        foreach(var attr in matching.Attributes().Where(a=>a.Name=="dynamics"||a.Name=="end-dynamics"))n.Add(new XAttribute(attr));
                        var expressions=matching.Elements("notations").Elements().Where(z=>z.Name=="articulations"||z.Name=="fermata"||z.Name=="arpeggiate"||z.Name=="dynamics"||z.Name=="ornaments").ToList();
                        if(expressions.Count!=0)n.Add(new XElement("notations",expressions));
                    }
                    output.Add(n);
                    end=group.Key+len;
                }
            }
            if(end<grid.Length)output.Add(new XElement("forward",new XElement("duration",(grid.Length-end)*unit)));
        }
        // Directions were relative to cursors in the discarded voices. Keep
        // marks at the printed x or their associated note's column.
        int at=0;
        foreach(var e in row.Elements().ToArray()){
            if(e.Name=="direction"||e.Name=="sound"){
                var sign=e.Descendants().FirstOrDefault(z=>z.Attribute("default-x")!=null);
                var next=e.ElementsAfterSelf("note").FirstOrDefault(n=>n.Attribute("default-x")!=null);
                int pos=at;
                if(sign!=null)pos=unit*Nearest(grid,left+sp*N(sign,"default-x")/10);
                else if(next!=null)pos=unit*Nearest(grid,left+sp*(N(next,"default-x")/10+.65));
                int value=Math.Max(0,Math.Min(grid.Length*unit,pos+((int?)e.Element("offset")??0)));
                if(e.Name=="direction"){
                    e.Elements("offset").Remove();
                    if(value!=0&&e.Elements("direction-type").Any())e.Elements("direction-type").Last().AddAfterSelf(new XElement("offset",value));
                }
            }
            if(e.Name=="backup")at-=Duration(e);
            if(e.Name=="forward"||e.Name=="note"&&e.Element("chord")==null)at+=Duration(e);
        }
        added=Math.Max(0,all.Count-Pitched(row));
        row.Elements().Where(e=>e.Name=="note"||e.Name=="forward"||e.Name=="backup").Remove();
        var tail=row.Elements("barline").LastOrDefault(x=>A(x,"location")=="right");
        if(tail!=null)tail.AddBeforeSelf(output);else row.Add(output);
        return true;
    }
}
