using System;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

// Detached ink between staves. Compare normalized patches to complete markings,
// not individual letters cut out of words, slurs or the ends of stems.
static class DynamicGlyphs {
    sealed class Stamp {
        public string Name;
        public double Ratio;
        public byte[] Data;
    }
    static Stamp[] Load(){
        string path=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"marks.dat");
        if(!File.Exists(path))return new Stamp[0];
        return File.ReadAllLines(path).Select(row=>{
            var f=row.Split(' ');
            return new Stamp{Name=f[0],Ratio=double.Parse(f[1],CultureInfo.InvariantCulture),Data=Convert.FromBase64String(f[2])};
        }).ToArray();
    }
    static readonly Stamp[] stamps=Load();
    static string Best(byte[] gray,int stride,Rectangle box){
        double ratio=(double)box.Width/box.Height;
        var sample=new int[384];
        for(int y=0;y<16;y++)for(int x=0;x<24;x++){
            int dark=0;
            for(int a=0;a<3;a++)for(int b=0;b<3;b++){
                int i=box.X+(x*6+2*a+1)*box.Width/144;
                int j=box.Y+(y*6+2*b+1)*box.Height/96;
                if(gray[j*stride+i*3]<128)dark++;
            }
            sample[y*24+x]=dark*255/9;
        }
        var scores=new Dictionary<string,double>();
        foreach(var stamp in stamps){
            double shape=Math.Abs(Math.Log(stamp.Ratio/ratio));
            if(shape>.42)continue;
            double count=0,err=0;
            for(int k=0;k<384;k++){
                var v=stamp.Data[k];var d=sample[k]-v;err+=d*d;count+=v*v+sample[k]*sample[k];
            }
            double score=err/Math.Max(1,count)+shape*.26;
            if(!scores.ContainsKey(stamp.Name)||score<scores[stamp.Name])scores[stamp.Name]=score;
        }
        if(scores.Count==0)return null;
        var top=scores.OrderBy(x=>x.Value).Take(2).ToArray();
        if(top[0].Value>.215||top.Length>1&&top[1].Value-top[0].Value<.045)return null;
        return top[0].Key;
    }
    // Isolate short lines of type so staff fragments, slurs and fingering
    // digits are less likely to confuse the general-purpose OCR pass.
    static void TextRuns(List<Rectangle> boxes,Rectangle area,int spacing,List<Rectangle> runs){
        var candidates=boxes.Where(b=>b.Top>0&&b.Bottom<area.Height-1&&b.Width<spacing*3.5&&b.Height<spacing*2.9).ToArray();
        var used=new bool[candidates.Length];
        for(int i=0;i<candidates.Length&&runs.Count<10;i++){
            if(used[i])continue;
            var rect=candidates[i];int count=1;
            for(int j=i+1;j<candidates.Length;j++){
                var next=candidates[j];
                if(next.Left>rect.Right+spacing*.85)break;
                if(used[j]||next.Bottom<=rect.Top||next.Top>=rect.Bottom)continue;
                var union=Rectangle.Union(next,rect);
                if(union.Height>spacing*2.95||Math.Abs(next.Top+next.Bottom-rect.Top-rect.Bottom)>spacing*1.6)continue;
                rect=union;count++;used[j]=true;
            }
            if(count<3||rect.Width<spacing*3||rect.Width>spacing*24||rect.Height<spacing*.84)continue;
            rect.Offset(area.Left,area.Top);
            rect.Inflate((int)(spacing*.46),(int)(spacing*.25));
            runs.Add(rect);
        }
    }
    public static List<WordBox> Find(Bitmap picture,Rectangle area,int spacing,List<Rectangle> runs,bool dynamics){
        var output=new List<WordBox>();
        area.Intersect(new Rectangle(0,0,picture.Width,picture.Height));
        if(area.Width*area.Height<50||area.Width*area.Height>5000000)return output;
        int w=area.Width,h=area.Height;
        using(var b=new Bitmap(w,h,PixelFormat.Format24bppRgb)){
            using(var g=Graphics.FromImage(b))g.DrawImageUnscaled(picture,-area.X,-area.Y);
            var data=b.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
            int stride=data.Stride;
            byte[] pixels=new byte[stride*h];Marshal.Copy(data.Scan0,pixels,0,pixels.Length);b.UnlockBits(data);
            var dark=new bool[w*h];var queue=new int[dark.Length];
            for(int y=0;y<h;y++)for(int x=0;x<w;x++)dark[y*w+x]=pixels[y*stride+x*3]<128;
            var boxes=new List<Rectangle>();
            for(int i=0;i<dark.Length;i++){
                if(!dark[i])continue;
                int start=0,end=1,l=w,t=h,r=0,d=0;
                queue[0]=i;dark[i]=false;
                while(start<end){
                    int n=queue[start++],x=n%w,y=n/w;
                    l=Math.Min(l,x);t=Math.Min(t,y);r=Math.Max(r,x);d=Math.Max(d,y);
                    for(int yy=Math.Max(0,y-1);yy<=Math.Min(y+1,h-1);yy++)
                    for(int xx=Math.Max(0,x-1);xx<=Math.Min(x+1,w-1);xx++){
                        int k=yy*w+xx;if(!dark[k])continue;
                        dark[k]=false;queue[end++]=k;
                    }
                }
                if(end>=spacing*spacing*.055&&r-l>spacing*.21&&d-t>spacing*.38)
                    boxes.Add(new Rectangle(l,t,r-l+1,d-t+1));
            }
            boxes.Sort((a,z)=>a.X-z.X);
            TextRuns(boxes,area,spacing,runs);
            if(!dynamics)return output;
            for(int i=0;i<boxes.Count;i++){
                Rectangle rect=boxes[i];
                if(rect.IsEmpty||rect.Top<=1||rect.Bottom>=h-1||rect.Width>spacing*5.7)continue;
                for(int j=i+1;j<boxes.Count;j++){
                    var other=boxes[j];
                    if(other.IsEmpty)continue;
                    if(other.X-rect.Right>spacing*.46)break;
                    if(other.Bottom<=rect.Top||other.Top>=rect.Bottom)continue;
                    rect=Rectangle.Union(rect,other);boxes[j]=Rectangle.Empty;
                }
                if(rect.Width<spacing*.69||rect.Height<spacing*.85||rect.Width>spacing*5.7||rect.Height>spacing*3.25||rect.Top<=1||rect.Bottom>=h-1)continue;
                string label=Best(pixels,stride,rect);
                if(label==null)continue;
                output.Add(new WordBox(label,area.X+rect.X,area.Y+rect.Y,area.X+rect.Right,area.Y+rect.Bottom,93));
            }
        }
        return output;
    }
}
