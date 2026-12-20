using System;
using System.Linq;
using System.Collections.Generic;
using System.Xml.Linq;

static partial class Recovery {
    sealed partial class Raster {
        // A stem may survive even when the exporter loses the chord.
        // Check for separate, inclined solid heads on the same stem. Mask
        // the horizontal center, which may itself be a staff or ledger line.
        public bool Filled(double x,double y,double gap){
            int side=0,core=0,edge=0;
            for(int d=-1;d<=1;d+=2){
                for(int k=0;k<4;k++){
                    double yy=(.135+.07*k)*gap*d;
                    for(int j=-2;j<=2;j++)
                        if(Ink(Round(x+j*gap*.105-yy*.32),Round(y+yy)))core++;
                    for(int kx=-1;kx<=1;kx+=2){
                        if(Ink(Round(x+kx*gap*.40-yy*.32),Round(y+yy)))side++;
                        if(Ink(Round(x+kx*gap*.89),Round(y+yy)))edge++;
                    }
                }
            }
            return core>=36&&side>=7&&edge<=7;
        }
        public bool DoubleBeam(double a,double b,double y0,double sp){
            if(b-a<3*sp)return false;
            var bands=new List<double>();
            for(int y=Round(y0-3.2*sp);y<=y0+3.2*sp;y++){
                int hits=0;
                for(int j=0;j<20;j++){
                    int x=Round(a+(b-a)*(j+.5)/20);
                    if(Ink(x,y)||Ink(x,y-1)||Ink(x,y+1))hits++;
                }
                if(hits>=17)bands.Add(y);
            }
            // Two wide dark stripes separated by a light strip; isolated
            // thin horizontal lines can be stave lines.
            var broad=new List<double>();
            for(int i=0;i<bands.Count;){
                int j=i+1;
                while(j<bands.Count&&bands[j]-bands[j-1]<2)j++;
                if(j-i>=sp*.43&&j-i<=sp*.94)broad.Add((bands[i]+bands[j-1])*.5);
                i=j;
            }
            return broad.Zip(broad.Skip(1),(x,y)=>y-x).Any(d=>d>.64*sp&&d<1.32*sp);
        }
        public bool DownStem(double cx,double cy,double gap){
            for(int x=Round(cx-.73*gap);x<=cx-.40*gap;x++){
                int n=0;
                for(int i=0;i<20;i++){
                    int y=Round(cy+gap*(.25+i*.098));
                    if(Ink(x,y)||Ink(x+1,y))n++;
                }
                if(n>=19)return true;
            }
            return false;
        }
        public Attack LedgerHead(double anchor,double step,Staff st,double displacement,int key){
            double sp=st.Space,best=0;
            Attack candidate=null;
            // Scan only a single empty slot above the treble staff. A
            // close tie between two candidate pitches leaves the slot empty.
            for(int pos=-16;pos<=-5;pos++){
                for(int x=Round(anchor-step*.36);x<=anchor+step*.36;x++){
                    double y=st.Height(0,x)+(2+.5*pos)*sp+displacement;
                    if(!Filled(x,y,sp)||!DownStem(x,y,sp))continue;
                    double confidence=Density(x,y,sp)-.12*Math.Abs(x-anchor)/step;
                    if(confidence<.85||confidence<=best)continue;
                    int p=34-LedgerPosition(pos,x,st.Height(0,x),sp)+(st.octaves.Any(o=>x>=o[0]&&x<=o[1])?7:0);
                    if(p>56)continue;
                    if(candidate!=null&&p!=candidate.Diat&&confidence-best<.03)return null;
                    best=confidence;
                    int alter=Symbol(x,y,sp,true);
                    candidate=new Attack{Diat=p,Staff=0,X=x,Beams=2,Length=1,Explicit=alter!=99,
                        Alter=alter==99?ByKey(p,key):alter};
                }
            }
            return candidate;
        }
        public int LedgerPosition(int pos,double x,double top,double gap){
            if(Math.Abs(pos)<6)return pos;
            int direction=Math.Sign(pos);
            double expect=top+(2+pos*.5)*gap;
            int headSum=0,headCount=0;
            for(int y=Round(expect-.76*gap);y<=expect+.76*gap;y++)
                if(Ink(Round(x-.16*gap),y)&&Ink(Round(x),y)&&Ink(Round(x+.16*gap),y)){headSum+=y;headCount++;}
            if(headCount<.56*gap)return pos;
            double center=headSum/(double)headCount;
            // The physical spacing of ledger lines can differ from the
            // five staff lines. Count the short bars outside both flanks.
            int last=0,lines=0;
            for(int i=Round(.55*gap);i<=Math.Abs(center-top-(direction>0?gap*4:0))+.30*gap;i++){
                int y=Round(top+(direction>0?4*gap:0))+direction*i;
                int left=0,right=0;
                for(int j=0;j<4;j++){
                    if(Ink(Round(x-(.77+j*.07)*gap),y))left++;
                    if(Ink(Round(x+(.77+j*.07)*gap),y))right++;
                }
                if(left<2||right<2)continue;
                if(last==0||Math.Abs(y-last)>.53*gap){last=y;lines++;}
            }
            if(lines==0||Math.Abs(center-last)>.82*gap)return pos;
            int p=direction*(4+2*lines+(direction*(center-last)>.34*gap?1:0));
            return Math.Abs(p-pos)==1?p:pos;
        }
        public bool Stem(double cx,double top,double bottom,double sp){
            int a=Round(top),b=Round(bottom);
            if(b-a<sp*1.25||b-a>sp*7)return false;
            for(int d=-1;d<=1;d+=2){
                for(int i=Round(.40*sp);i<=.76*sp;i++){
                    int x=Round(cx)+d*i,ink=0,free=0;
                    for(int y=a;y<=b;y++){
                        if(Ink(x,y)||Ink(x-1,y)||Ink(x+1,y))ink++;
                        if(!Ink(x+Round(d*.34*sp),y))free++;
                    }
                    if(ink>.91*(b-a)&&free>.6*(b-a))return true;
                }
            }
            return false;
        }
    }
    // A series of eighth-note bass chords followed by printed eighth
    // rests provides independent downbeat anchors when a high double beam
    // crosses ledger lines and the original voice is missing from the XML.
    static bool LedgerPassage(XElement row,Graph graph,Staff[] layout,Raster image,XElement[] raw,double left,double right,
                              int width,int div,int key,out int added,out bool holes){
        added=0;holes=false;
        if(image==null||layout.Length!=2||width<8||width>24||width%4!=0||div<4||div%4!=0||Math.Abs(key)>7||
           Pitched(row)+3>raw.Length||row.Descendants().Any(e=>e.Name=="tie"||e.Name=="grace"||e.Name=="time-modification"||e.Name=="tuplet"))return false;
        var st=layout[0];double sp=st.Space;
        if(sp<12||sp>36||layout.Any(s=>s.switches.Count>0)||!graph.Clefs.Any(c=>A(c,"staff")==st.Id&&A(c,"kind")=="TREBLE"&&X(c)<right))return false;
        var all=Attacks(graph,layout,raw,key);if(all==null)return false;
        var line=all.Where(h=>h.Staff==0).OrderBy(h=>h.X).ToArray();
        var bass=Columns(all.Where(h=>h.Staff==1),sp*.68);
        if(line.Length<.72*width||line.Length>width||line.Any(h=>h.Shared)||line.Count(h=>N(h.Source,"pitch")<=-6)<3||
           bass.Count!=width/4||bass.Any(c=>c.Count<1||c.Count>5||c.Any(h=>h.Flag!=1)))return false;
        var anchors=bass.Select(c=>c.Average(h=>h.X)).ToArray();
        double step=(anchors.Last()-anchors.First())/(width-4);
        if(step<1.8*sp||step>5.5*sp||right-anchors.Last()<2.7*step||right-anchors.Last()>4.85*step)return false;
        for(int j=0;j<anchors.Length;j++){
            if(j!=0&&Math.Abs(anchors[j]-anchors[j-1]-4*step)>step*.9)return false;
            if(!graph.Rests.Any(r=>A(r,"staff")==layout[1].Id&&A(r,"shape")=="EIGHTH_REST"&&Math.Abs(X(r)-anchors[j]-2*step)<step*.55))return false;
            foreach(var h in bass[j]){h.Tick=4*j;h.Length=2;}
        }
        var grid=new double[width];var seen=new bool[width];
        for(int i=0;i<width;i++){
            double beat=i/4+1<anchors.Length?anchors[i/4+1]-anchors[i/4]:right-anchors[i/4];
            grid[i]=anchors[i/4]+(i%4)*beat/4;
        }
        foreach(var h in line){
            int k=Nearest(grid,h.X);
            if(seen[k]||Math.Abs(h.X-grid[k])>step*.45)return false;
            seen[k]=true;h.Length=1;h.Tick=k;
        }
        if(!image.DoubleBeam(anchors[0]-.55*sp,anchors[0]+2.45*step,st.Height(0,anchors[0]),sp))return false;
        var offsets=line.Where(h=>N(h.Source,"pitch")<=-6).Select(h=>Y(h.Source)-st.Height(0,h.X)-(2+.5*N(h.Source,"pitch"))*sp).OrderBy(z=>z).ToArray();
        double dy=offsets[offsets.Length/2];if(Math.Abs(dy)>sp*.6)return false;
        for(int i=0;i<width;i++)if(!seen[i]){
            var found=image.LedgerHead(grid[i],step,st,dy,key);
            if(found==null){holes=true;continue;}
            found.Tick=i;all.Add(found);
        }
        // Anchor the recovered pitches in the original pitch spelling. A
        // natural cancels a previous sharp throughout the rest of the bar.
        foreach(var group in all.Where(h=>h.Staff==0).GroupBy(h=>h.Diat)){
            int alt=ByKey(group.Key,key);
            foreach(var h in group.OrderBy(h=>h.Tick)){
                if(h.Explicit)alt=h.Alter;else h.Alter=alt;
            }
        }
        if(all.Count<Pitched(row)+3)return false;
        return WriteGrid(row,all,grid,left,sp,div,ref added);
    }

    static int BassAttack(XElement row,Graph graph,Staff[] layout,Raster image,XElement[] raw,int width,int div,int key){
        if(layout.Length!=2||width<8||width>24||width%2!=0||image==null||div<4||div%4!=0||Math.Abs(key)>7)return 0;
        var staff=layout[1];double sp=staff.Space;
        if(sp<12||sp>40||staff.octaves.Count!=0||row.Descendants().Any(t=>t.Name=="time-modification"||t.Name=="tie"||t.Name=="grace"))return 0;
        var line=Columns(Attacks(graph,layout,raw,key)??new List<Attack>(),.68*sp)
            .Where(c=>c.Any(h=>h.Staff==0)).Select(c=>c.First(h=>h.Staff==0)).ToArray();
        if(line.Length!=width||line.Count(h=>h.Beams==2)<width/2)return 0;
        double anchor=line[0].X;
        var clef=graph.Clefs.Where(c=>A(c,"staff")==staff.Id&&X(c)<anchor).OrderBy(X).LastOrDefault();
        if(clef==null||A(clef,"kind")!="BASS"||staff.switches.Any(x=>x<anchor))return 0;
        if(!graph.Rests.Any(r=>A(r,"staff")==staff.Id&&A(r,"shape")=="EIGHTH_REST"&&Math.Abs(X(r)-line[2].X)<sp*.82))return 0;
        if(graph.Rests.Any(r=>A(r,"staff")==staff.Id&&Math.Abs(X(r)-anchor)<sp))return 0;
        var lower=raw.Where(h=>A(h,"staff")==staff.Id&&Math.Abs(X(h)-anchor)<sp).ToList();
        if(lower.Count>=3||lower.Any(h=>A(h,"shape")!="NOTEHEAD_BLACK"))return 0;
        int cursor=0;
        XElement first=null;
        foreach(var n in row.Elements()){
            if(n.Name=="backup"){cursor-=Duration(n);continue;}
            if(n.Name!="forward"&&n.Name!="note"||n.Element("chord")!=null)continue;
            if(cursor==0&&(int?)n.Element("staff")==2){first=n;break;}
            cursor+=Duration(n);
        }
        if(first==null||first.Element("dot")!=null)return 0;
        var prior=new List<XElement>();
        if(first.Element("pitch")!=null){
            prior.Add(first);prior.AddRange(first.ElementsAfterSelf().TakeWhile(e=>e.Name=="note"&&e.Element("chord")!=null));
        }
        bool tooLong=Duration(first)==div&&prior.Count>0;
        XElement rewind=first.ElementsAfterSelf().SkipWhile(e=>e.Name=="note"&&e.Element("chord")!=null).FirstOrDefault();
        if(tooLong){
            if(rewind==null||rewind.Name!="backup"||Duration(rewind)!=div)return 0;
        }else if(Duration(first)!=div/2)return 0;
        if(prior.Count>=3||prior.Any(n=>n.Element("beam")!=null))return 0;
        double top=staff.Height(0,anchor),gap=(staff.Height(4,anchor)-top)/4;
        int[] pitches=null;
        for(int trial=0;trial<5;trial++){
            double x=anchor+(trial%2==0?-1:1)*((trial+1)/2)*sp*.075;
            var hits=new List<int>();
            for(int p=-12;p<=12;p++){
                if(image.Filled(x,top+(2+p*.5)*gap,gap))hits.Add(p);
            }
            if(hits.Count!=3||hits[1]-hits[0]<2||hits[2]-hits[1]<2||hits[2]-hits[0]>12)continue;
            if(!image.Stem(x,top+(2+hits[0]*.5)*gap,top+(2+hits[2]*.5)*gap,gap))continue;
            if(pitches!=null&&!pitches.SequenceEqual(hits))return 0;
            pitches=hits.ToArray();
        }
        if(pitches!=null){
            pitches[0]=image.LedgerPosition(pitches[0],anchor,top,gap);
            pitches[2]=image.LedgerPosition(pitches[2],anchor,top,gap);
            if(pitches[1]-pitches[0]<2||pitches[2]-pitches[1]<2)return 0;
        }
        if(pitches==null||lower.Any(h=>!pitches.Contains(Round(N(h,"pitch"))))||
           prior.Any(n=>!pitches.Contains(22-Diatonic(n.Element("pitch")))))return 0;
        var notes=new List<XElement>();
        foreach(int p in pitches.Reverse()){
            int diat=22-p;
            var old=prior.FirstOrDefault(n=>Diatonic(n.Element("pitch"))==diat);
            XElement n1;
            if(old!=null){
                n1=new XElement(old);n1.Elements("chord").Remove();
                n1.SetElementValue("type","eighth");n1.SetElementValue("duration",div/2);
                if(notes.Count>0)n1.AddFirst(new XElement("chord"));
            }else{
                int alter=ByKey(diat,key);
                var symbol=lower.FirstOrDefault(h=>Round(N(h,"pitch"))==p);
                if(symbol!=null&&graph.alters.ContainsKey(A(symbol,"id")))alter=graph.alters[A(symbol,"id")];
                if(Math.Abs(alter)>1)return 0;
                var head=new Head{Pitch=diat,Alter=alter};
                n1=head.Note(div,notes.Count!=0,2,(int?)first.Element("voice")??5,false);
            }
            notes.Add(n1);
        }
        if(tooLong)rewind.SetElementValue("duration",div/2);
        foreach(var n in prior.Skip(1))n.Remove();
        first.ReplaceWith(notes);
        return notes.Count-prior.Count;
    }

    // Interlaced stems can produce independent voices that start too early.
    // Retain the written eighth lead-in, if any, then verify both equal
    // alternating pitch sequences against the beam graph.
    static bool Interlaced(XElement row,Graph graph,Staff[] layout,XElement[] raw,double left,int width,int div,int key,out int added){
        added=0;
        if(layout.Length!=2||width<8||width>24||width%2!=0||div<4||div%4!=0||Math.Abs(key)>7||
           row.Descendants().Any(n=>n.Name=="grace"||n.Name=="tie"||n.Name=="time-modification"||n.Name=="tuplet"))return false;
        var all=Attacks(graph,layout,raw,key);if(all==null)return false;
        var upper=all.Where(t=>t.Staff==0).ToArray();var lower=all.Where(t=>t.Staff==1).ToArray();
        if(lower.Length<1||lower.Length>5||lower.Any(h=>h.Flag!=1)||upper.Length<width-1||upper.Length>width)return false;
        int lead=width-upper.Length;
        if(lead==1&&upper[0].Flag!=1)return false;
        if(upper.Skip(lead).Any(h=>h.Beams!=2||h.Shared)||row.Elements("note").Count(n=>n.Element("pitch")!=null)<width-2)return false;
        int first=upper.Length-6;
        if(upper[first].Diat==upper[first+1].Diat)return false;
        for(int j=first+2;j<upper.Length;j++)if(upper[j].Diat!=upper[j-2].Diat||upper[j].Alter!=upper[j-2].Alter)return false;
        double sp=layout[0].Space;
        if(sp<9||sp>40||lower.Any(h=>Math.Abs(upper[0].X-h.X)>.5*sp))return false;
        var grid=new double[width];
        for(int j=0;j<upper.Length;j++){
            int t=j==0?0:j+lead;grid[t]=upper[j].X;
            upper[j].Length=j==0?1+lead:1;upper[j].Tick=t;
            if(j>0){
                double step=(upper[j].X-upper[j-1].X)/sp;
                if(step<1.45||step>(1+lead)*4)return false;
            }
        }
        if(lead==1)grid[1]=(grid[0]+grid[2])/2;
        foreach(var h in lower){h.Length=2;h.Tick=0;}
        foreach(var h in raw.Where(h=>A(h,"shape")!="NOTEHEAD_BLACK")){
            if(A(h,"staff")!=layout[1].Id||!graph.Clefs.Any(c=>A(c,"staff")==layout[1].Id&&Math.Abs(X(h)-X(c))<1.5*sp)&&
                 !layout[1].switches.Any(x=>Math.Abs(X(h)-x)<1.5*sp))return false;
        }
        return WriteGrid(row,all,grid,left,sp,div,ref added);
    }
}
