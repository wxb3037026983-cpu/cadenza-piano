using System;
using System.Collections.Generic;
using System.Linq;
using System.Xml.Linq;

static partial class Recovery {
    // Engraved 8va lines sometimes survive only in the bitmap. Look for
    // a double-loop numeral immediately followed by evenly spaced dashes.
    sealed partial class Raster {
        bool HolePair(int right,int y,double sp,out double center){
            center=0;
            int l=right-Round(2.15*sp),t=y-Round(1.28*sp),wd=right-l,ht=Round(2.56*sp);
            if(l<0||t<0||right>=w||t+ht>=h)return false;
            var seen=new bool[wd*ht];
            var holes=new List<double[]>();
            var q=new int[wd*ht];
            for(int iy=0;iy<ht;iy++)for(int ix=0;ix<wd;ix++){
                int idx=iy*wd+ix;
                if(seen[idx]||Ink(l+ix,t+iy))continue;
                int a=0,b=0,minx=ix,maxx=ix,miny=iy,maxy=iy;
                q[b++]=idx;seen[idx]=true;
                while(a<b){
                    int next=q[a++],xx=next%wd,yy=next/wd;
                    minx=Math.Min(minx,xx);maxx=Math.Max(maxx,xx);
                    miny=Math.Min(miny,yy);maxy=Math.Max(maxy,yy);
                    for(int d=0;d<4;d++){
                        int x1=xx+(d==0?-1:d==1?1:0),y1=yy+(d==2?-1:d==3?1:0);
                        if(x1<0||x1>=wd||y1<0||y1>=ht||Ink(l+x1,t+y1))continue;
                        int j=y1*wd+x1;if(seen[j])continue;
                        seen[j]=true;q[b++]=j;
                    }
                }
                if(minx>0&&maxx<wd-1&&miny>0&&maxy<ht-1&&b>=.035*sp*sp&&b<.9*sp*sp&&
                    maxx-minx>.14*sp&&maxx-minx<sp&&maxy-miny<sp)
                    holes.Add(new[]{l+.5*(minx+maxx),t+.5*(miny+maxy)});
            }
            foreach(var upper in holes)foreach(var lower in holes){
                double dy=lower[1]-upper[1];
                if(dy<.37*sp||dy>1.28*sp||Math.Abs(lower[0]-upper[0])>.3*sp||
                    Math.Abs(y-(upper[1]+lower[1])*.5)>.67*sp)continue;
                center=.5*(upper[0]+lower[0]);
                if(right-center>.43*sp&&right-center<1.65*sp)return true;
            }
            return false;
        }
        public void DashedOttavas(Staff staff,Graph graph,double left,double right){
            double sp=staff.Space;
            int start=Math.Max(0,Round(left)),end=Math.Min(w-1,Round(right));
            double top=staff.Height(0,left),far=staff.Height(0,right);
            int count=0;
            var candidates=new List<double[]>();
            for(int y=Round(Math.Max(0,Math.Min(top,far)-10*sp));y<Math.Max(top,far)-1.75*sp;y++){
                var starts=new List<int>();
                var stops=new List<int>();
                for(int x=start;x<=end;){
                    if(!Ink(x,y)){x++;continue;}
                    int a=x;while(x<=end&&Ink(x,y))x++;
                    int span=x-a,mid=a+span/2;
                    if(span<.45*sp||span>1.44*sp)continue;
                    if(Ink(mid,y-Round(.36*sp))&&Ink(mid,y+Round(.36*sp)))continue;
                    starts.Add(a);stops.Add(x);
                }
                for(int i=0;i+3<starts.Count&&count<160;i++){
                    double step=starts[i+1]-starts[i];
                    if(step<.78*sp||step>1.83*sp||stops[i]>=starts[i+1]-.06*sp)continue;
                    int j=i+1,periods=1;
                    for(int k=j+1;k<starts.Count;k++){
                        double dx=starts[k]-starts[j];
                        int n=Round(dx/step);
                        if(n>3)break;
                        if(n<1||Math.Abs(dx-n*step)>.42*sp)continue;
                        j=k;periods+=n;step=(starts[j]-starts[i])/(double)periods;
                    }
                    if(j-i<3||stops[j]-starts[i]<4*sp||j-i<.65*periods)continue;
                    count++;
                    double cx=0;
                    bool eight=false;
                    for(int shift=0;shift<=2&&!eight;shift++)
                        eight=HolePair(starts[i]-Round(shift*step),y,sp,out cx);
                    if(!eight)continue;
                    double lo=cx-.61*sp,hi=stops[j]+.55*sp;
                    if(graph.Heads.Any(h=>A(h,"staff")==staff.Id&&X(h)>=lo&&X(h)<=hi&&N(h,"pitch")<=-5))
                        candidates.Add(new[]{lo,hi,(double)y});
                    i=j;
                }
            }
            foreach(var c in candidates){
                if(staff.octaves.Any(o=>Math.Abs(o[0]-c[0])<sp))continue;
                var group=candidates.Where(v=>Math.Abs(v[0]-c[0])<sp*.7&&Math.Abs(v[2]-c[2])<=.45*sp).ToList();
                if(group.Select(v=>v[2]).Distinct().Count()<2)continue;
                // Prefer a vertical hook, even when a fingering immediately
                // after the line resembles another dash.
                double hi=group.Max(v=>v[1]);
                double midY=group.Average(v=>v[2]);
                for(int x=Round(hi-3.5*sp);x<hi;x++){
                    int hits=0;
                    for(int y=Round(midY+.42*sp);y<midY+1.40*sp;y++)if(Ink(x,y))hits++;
                    if(hits>.71*sp&&group.Any(v=>Math.Abs(x-v[1])<3.20*sp)){hi=x+.22*sp;break;}
                }
                staff.octaves.Add(new[]{c[0],hi});
            }
        }
    }

    // Fit a continuous sixteenth-note part to its printed spacing, even
    // when the engraver moves it between staves. Empty interior slots are
    // allowed, but no note is inferred from the surrounding melody.
    sealed class Passage {
        public double[] Grid;
        public List<Attack> Line;
        public int Gaps;
    }
    static Passage FitRun(Graph g,Staff[] layout,XElement[] raw,double left,double right,int key,int expected){
        if(layout.Length!=2||Math.Abs(key)>7||layout.Any(st=>st.Space<10||st.Space>42))return null;
        var all=Attacks(g,layout,raw,key);
        if(all==null||all.Count<7||all.Count>40)return null;
        var line=all.Where(t=>t.Beams==2&&t.Flag==0).ToList();
        // A fragment of a nearby sharp can attach to the stem as a second
        // head. Only remove it if both the stem evidence and spacing are poor.
        foreach(var h in line.Where(h=>N(h.Source,"ctx-grade")<.70&&!h.Explicit).ToArray()){
            int i=line.IndexOf(h);
            if(i<=0||i>=line.Count-1||Math.Min(h.X-line[i-1].X,line[i+1].X-h.X)>1.34*layout[h.Staff].Space)continue;
            double typical=line.Zip(line.Skip(1),(a,b)=>b.X-a.X).OrderBy(v=>v).ElementAt((line.Count-1)/2);
            if(line[i+1].X-line[i-1].X<1.55*layout[h.Staff].Space||line[i+1].X-line[i-1].X>1.46*typical)continue;
            if(N(line[i-1].Source,"ctx-grade")<.85||N(line[i+1].Source,"ctx-grade")<.85)continue;
            line.Remove(h);all.Remove(h);
        }
        if(line.Count<7||line.Count<all.Count-2||line.Count(h=>h.Shared)>1)return null;
        if(line.GroupBy(t=>t.Staff).Count()!=2||line.Count(t=>t.Staff==1)<2)return null;
        int change=line.FindIndex(h=>h.Staff!=line[0].Staff);
        if(change<2||line.Count-change<2||line.Skip(change).Any(h=>h.Staff==line[0].Staff))return null;
        double sp=layout[0].Space;
        var intervals=line.Zip(line.Skip(1),(p,q)=>q.X-p.X).OrderBy(z=>z).ToArray();
        double step=intervals[intervals.Length/2];
        if(step<sp*1.48||step>sp*5.7||right-line.Last().X>1.72*step||step*line.Count<(right-left)*.56)return null;
        var grid=new List<double>();
        var rest=g.Rests.FirstOrDefault(r=>X(r)>left&&A(r,"staff")==layout[line[0].Staff].Id&&
              A(r,"shape")=="ONE_16TH_REST"&&line[0].X-X(r)>.52*step&&line[0].X-X(r)<1.66*step);
        if(rest!=null)grid.Add(X(rest));
        int holes=0;
        for(int i=0;i<line.Count;i++){
            var h=line[i];
            if(i>0){
                var p=line[i-1];double ratio=(h.X-p.X)/step;
                if(ratio<.58||ratio>2.37)return null;
                if(ratio>1.53){
                    if(ratio<1.63||++holes>1)return null;
                    grid.Add((h.X+p.X)/2);
                }
            }
            h.Tick=grid.Count;h.Length=1;grid.Add(h.X);
        }
        if(expected>0?grid.Count!=expected:grid.Count%4!=0||grid.Count<8)return null;
        if(grid.Count>32||all.Except(line).Any(h=>!line.Any(t=>t.Staff==h.Staff&&Math.Abs(t.X-h.X)<.5*sp&&h.Diat==t.Diat)))return null;
        return new Passage{Line=line,Grid=grid.ToArray(),Gaps=holes};
    }
    static int MeterConsensus(Graph g,Staff[] layout,XElement[] stacks){
        if(stacks.Length<2||stacks.Any(s=>s.Attribute("expected")!=null))return 0;
        var counts=new List<int>();
        foreach(var s in stacks){
            double l=N(s,"left"),r=N(s,"right");
            var p=FitRun(g,layout,g.Heads.Where(h=>X(h)>=l&&X(h)<r).ToArray(),l,r,0,0);
            if(p!=null)counts.Add(p.Grid.Length);
        }
        return counts.Count>=2&&counts.Distinct().Count()==1?counts[0]:0;
    }
    // Verify accidentals in a single file of separated sixteenths. Multi-
    // note chord columns, where alterations can be far to the left, do not
    // enter this routine. Carry changes only within the written octave.
    static void CheckRunSigns(Graph graph,Staff[] layout,Raster image,Passage p,int key){
        var state=new Dictionary<int,int>();
        for(int i=0;i<p.Line.Count;i++){
            var h=p.Line[i];var st=layout[h.Staff];int pos=Round(N(h.Source,"pitch"));
            int id=100*h.Staff+pos;
            XElement sign;
            if(h.Explicit&&graph.accidentalSigns.TryGetValue(A(h.Source,"id"),out sign)&&
                N(sign,"ctx-grade")<.68&&(h.X-X(sign))>st.Space*2.88&&
                p.Line.Any(n=>n.X<h.X-st.Space&&n.X>X(sign)+st.Space*.6)){
                h.Explicit=false;
            }
            if(!h.Explicit){
                int alt;
                h.Alter=state.TryGetValue(id,out alt)?alt:ByKey(h.Diat,key);
                if(i>0&&h.X-p.Line[i-1].X>st.Space*2.41){
                    double y=st.Height(0,h.X)+(2+.5*pos)*st.Space;
                    int mark=image.Symbol(h.X,y,st.Space,false);
                    if(mark!=99){h.Explicit=true;h.Alter=mark;}
                }
            }
            if(h.Explicit)state[id]=h.Alter;
        }
    }
    static bool CrossStaff(XElement row,Graph graph,Staff[] layout,Raster image,XElement[] raw,double left,double right,
                           int key,int width,int div,out int added,out bool incomplete){
        added=0;incomplete=false;
        if(width<8||width>32||div<4||div%4!=0||div>100000||image==null||
           row.Elements("attributes").Any(e=>e.ElementsBeforeSelf("note").Any())||
           row.Descendants().Any(n=>n.Name=="grace"||n.Name=="tie"||n.Name=="lyric"||n.Name=="multiple-rest"))return false;
        var p=FitRun(graph,layout,raw,left,right,key,width);
        if(p==null)return false;
        if(Pitched(row)>p.Line.Count+1||row.Elements("note").Any(n=>n.Element("pitch")!=null&&Duration(n)>div))return false;
        if(Pitched(row)>p.Line.Count&&!p.Line.Any(h=>h.Shared)&&!raw.Any(h=>N(h,"ctx-grade")<.70))return false;
        if(row.Descendants("time-modification").Any()&&p.Line.Count<width-1)return false;
        CheckRunSigns(graph,layout,image,p,key);
        if(!WriteGrid(row,p.Line,p.Grid,left,layout[0].Space,div,ref added))return false;
        incomplete=p.Gaps>0;
        if(width==16&&graph.Clefs.Any(c=>A(c,"staff")==layout[1].Id&&A(c,"kind")=="BASS"&&X(c)<p.Grid[0])&&
           !layout[1].switches.Any()&&layout[1].octaves.Count==0){
            added+=LongBass(row,layout[1],image,raw,p.Grid[0],key,div);
        }
        return true;
    }

    // Whole notes have two solid sides and a bright interior. Compare both
    // sides and the counter away from the staff line. Require independent
    // evidence at both ends of an octave and a common horizontal center.
    static double Ring(Raster image,double cx,double cy,double sp){
        int side=0,inside=0,outside=0;
        for(int i=-4;i<=4;i++){
            if(i==0)continue;
            double v=i*.084;int y=Round(cy+v*sp);
            for(int j=0;j<3;j++){
                if(image.Black(Round(cx+(j-1)*sp*.105+v*.26*sp),y))inside++;
                for(int d=-1;d<=1;d+=2){
                    if(image.Black(Round(cx+d*(.38+.105*j)*sp),y))side++;
                    if(image.Black(Round(cx+d*(.98+.10*j)*sp),y))outside++;
                }
            }
        }
        if(side<28||inside>13||outside>24)return 0;
        return (side*1.0+2*(24-inside)+.45*(48-outside))/117.6;
    }
    static int LongBass(XElement row,Staff staff,Raster image,XElement[] raw,double anchor,int key,int div){
        double sp=staff.Space;
        if(raw.Any(h=>A(h,"staff")==staff.Id&&A(h,"shape")=="NOTEHEAD_VOID"))return 0;
        int best=0;double bx=0,score=0;
        for(int x=Round(anchor-sp*.77);x<=anchor+sp*.77;x++){
            double top=staff.Height(0,x),gap=(staff.Height(4,x)-top)/4;
            for(int pos=-4;pos<=9;pos++){
                double a=top+(2+.5*pos)*gap,b=a+3.5*gap;
                double upper=Math.Max(Ring(image,x,a,gap),Math.Max(Ring(image,x,a-gap*.11,gap),Ring(image,x,a+gap*.11,gap)));if(upper<.73)continue;
                double lower=Math.Max(Ring(image,x,b,gap),Math.Max(Ring(image,x,b-gap*.11,gap),Ring(image,x,b+gap*.11,gap)));if(lower<.73)continue;
                if(upper+lower>score){score=upper+lower;bx=x;best=pos;}
            }
        }
        if(score<1.61)return 0;
        int high=22-best;
        if(high-7<5)return 0;
        int alter=ByKey(high,key);
        double y0=staff.Height(0,bx),space=(staff.Height(4,bx)-y0)/4;
        int highMark=image.Symbol(bx,y0+(2+.5*best)*space,space,true);
        int lowMark=image.Symbol(bx,y0+(5.5+.5*best)*space,space,true);
        if(highMark==99&&lowMark==99){
            // An octave may be engraved with both accidentals aligned.
            // Accept a lone stencil class only if it matches in both places.
            highMark=image.Symbol(bx-.30*space,y0+(2+.5*best)*space,space,true,true);
            lowMark=image.Symbol(bx-.30*space,y0+(5.5+.5*best)*space,space,true,true);
        }
        if(highMark!=99||lowMark!=99){
            if(highMark!=lowMark)return 0;
            alter=lowMark;
        }
        var output=new List<XElement>{new XElement("backup",new XElement("duration",4*div))};
        foreach(int diat in new[]{high-7,high}){
            var pitch=new XElement("pitch");Pitch(pitch,diat,alter);
            output.Add(new XElement("note",diat==high?new XElement("chord"):null,pitch,
               new XElement("duration",div*4),new XElement("voice",6),new XElement("type","whole"),new XElement("staff",2)));
        }
        var tail=row.Elements("barline").LastOrDefault(t=>A(t,"location")=="right");
        if(tail==null)row.Add(output);else tail.AddBeforeSelf(output);
        return 2;
    }
}
