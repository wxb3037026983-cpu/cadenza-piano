using System;
using System.IO;
using System.Collections.Generic;
using System.Linq;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
static class Photo {
    static double Score(List<Point> ink,double theta,int w,int h){
        double tan=Math.Tan(theta*Math.PI/180);
        int[] hist=new int[h+w+4];
        foreach(var p in ink)hist[(int)(p.Y+(p.X-w/2)*tan+w/2)]++;
        double sum=0;
        foreach(int n in hist)sum+=(double)n*n;
        return sum;
    }
    static float Skew(Bitmap gray){
        int w=Math.Min(1100,gray.Width),h=(int)Math.Round((double)gray.Height*w/gray.Width);
        if(h<100||h>3500)return 0;
        var ink=new List<Point>();
        using(var small=new Bitmap(gray,w,h)){
            var data=small.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
            byte[] raw=new byte[h*data.Stride];
            Marshal.Copy(data.Scan0,raw,0,raw.Length);
            small.UnlockBits(data);
            for(int y=h/50;y<h-h/50;y++)
            for(int x=w/24;x<w-w/24;x+=2)
                if(raw[y*data.Stride+4*x]<145)ink.Add(new Point(x,y));
        }
        if(ink.Count<350||ink.Count>300000)return 0;
        double normal=Score(ink,0,w,h),best=normal,theta=0;
        for(int i=-32;i<=32;i++){
            double s=Score(ink,i*.25,w,h);
            if(s>best){best=s;theta=i*.25;}
        }
        double around=theta;
        for(int i=-6;i<=6;i++){
            double s=Score(ink,around+i*.04,w,h);
            if(s>best){best=s;theta=around+i*.04;}
        }
        return best>normal*1.12&&Math.Abs(theta)>.07?(float)theta:0;
    }
    public static void Improve(string source,string dest,int spacing){
        using(var input=new Bitmap(source)){
            int w=input.Width,h=input.Height;
            if(w<100||h<100||w>6000||h>6000||(long)w*h>16000000)return;
            using(var canvas=new Bitmap(w,h,PixelFormat.Format24bppRgb)){
                using(var g=Graphics.FromImage(canvas)){g.Clear(Color.White);g.DrawImageUnscaled(input,0,0);}
                var data=canvas.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadWrite,PixelFormat.Format24bppRgb);
                int stride=data.Stride;
                byte[] rgb=new byte[h*stride],gray=new byte[w*h];
                Marshal.Copy(data.Scan0,rgb,0,rgb.Length);
                var tones=new int[256];
                for(int y=0;y<h;y++)
                for(int x=0;x<w;x++){
                    int j=y*stride+x*3;
                    byte v=(byte)((rgb[j]*29+rgb[j+1]*150+rgb[j+2]*77)>>8);
                    gray[y*w+x]=v;tones[v]++;
                }
                bool reverse=tones.Take(100).Sum()>w*h*.64;
                // A rolling estimate of the paper, so shadows and uneven phone lighting
                // don't turn into false noteheads. Retain smooth antialiased edges.
                int r=Math.Max(22,Math.Min(w,h)/38);
                var col=new int[w];
                if(reverse)for(int i=0;i<gray.Length;i++)gray[i]=(byte)(255-gray[i]);
                for(int y=0;y<r;y++)for(int x=0;x<w;x++)col[x]+=gray[y*w+x];
                for(int y=0;y<h;y++){
                    int height=Math.Min(h,y+r+1)-Math.Max(0,y-r);
                    for(int x=0;x<w;x++){
                        if(y+r<h)col[x]+=gray[(y+r)*w+x];
                        if(y>r)col[x]-=gray[(y-r-1)*w+x];
                    }
                    int sum=0;
                    for(int x=0;x<r;x++)sum+=col[x];
                    for(int x=0;x<w;x++){
                        if(x+r<w)sum+=col[x+r];
                        if(x>r)sum-=col[x-r-1];
                        int area=height*(Math.Min(w,x+r+1)-Math.Max(0,x-r));
                        int avg=sum/area;
                        int v=gray[y*w+x];
                        int local=255+(v-avg+9)*2;
                        int shade=Math.Min(local,v*300/Math.Max(40,avg));
                        byte t=(byte)Math.Max(0,Math.Min(255,shade));
                        int j=y*stride+x*3;
                        rgb[j]=rgb[j+1]=rgb[j+2]=t;
                    }
                }
                Marshal.Copy(rgb,0,data.Scan0,rgb.Length);canvas.UnlockBits(data);
                float angle=Skew(canvas);
                double factor=spacing>0?(spacing<21?24.0:18.5)/spacing:3000.0/Math.Max(w,h);
                double scale=Math.Min(3750.0/Math.Max(w,h),Math.Max(.62,Math.Min(2.15,factor)));
                double sine=Math.Abs(Math.Sin(Math.PI*angle/180));
                int ow=(int)Math.Ceiling(scale*(w+h*sine))+54,oh=(int)Math.Ceiling(scale*(h+w*sine))+54;
                using(var output=new Bitmap(ow,oh,PixelFormat.Format24bppRgb)){
                    using(var g=Graphics.FromImage(output)){
                        g.Clear(Color.White);
                        g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                        g.PixelOffsetMode=PixelOffsetMode.HighQuality;
                        g.TranslateTransform(ow/2f,oh/2f);
                        g.RotateTransform(angle);
                        g.ScaleTransform((float)scale,(float)scale);
                        g.DrawImage(canvas,-w/2,-h/2,w,h);
                    }
                    output.Save(dest,ImageFormat.Png);
                }
            }
        }
    }
}
