// This worker runs outside the WebView process. It never executes attachment content.
using System;
using System.IO;
using System.IO.MemoryMappedFiles;
using Microsoft.Win32.SafeHandles;
using System.Text;
using System.Linq;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.IO.Compression;
using System.Collections.Generic;
using System.Xml;
using System.Xml.Linq;
using System.Text.RegularExpressions;

sealed class WordBox {
    public double X,Y,R,B;
    public string Text;
    public int Quality;
    public WordBox(string t,double x,double y,double r,double b,int quality){Text=t;X=x;Y=y;R=r;B=b;Quality=quality;}
}
sealed class PdfSource:IDisposable {
    const string Lib="pdfium.dll";
    [DllImport(Lib)] static extern void FPDF_InitLibrary();
    [DllImport(Lib)] static extern void FPDF_DestroyLibrary();
    [DllImport(Lib)] static extern IntPtr FPDF_LoadMemDocument64(SafeMemoryMappedViewHandle data,ulong size,IntPtr password);
    [DllImport(Lib)] static extern void FPDF_CloseDocument(IntPtr document);
    [DllImport(Lib)] static extern IntPtr FPDF_LoadPage(IntPtr doc,int index);
    [DllImport(Lib)] static extern void FPDF_ClosePage(IntPtr page);
    [DllImport(Lib)] static extern int FPDF_GetPageCount(IntPtr doc);
    [DllImport(Lib)] static extern int FPDFDoc_GetAttachmentCount(IntPtr doc);
    [DllImport(Lib)] static extern IntPtr FPDFDoc_GetAttachment(IntPtr doc,int index);
    [DllImport(Lib)] static extern uint FPDFAttachment_GetName(IntPtr item,[Out] byte[] buf,uint length);
    [DllImport(Lib)] static extern int FPDFAttachment_GetFile(IntPtr item,[Out] byte[] data,uint len,out uint size);
    [DllImport(Lib)] static extern IntPtr FPDFText_LoadPage(IntPtr page);
    [DllImport(Lib)] static extern int FPDFText_CountChars(IntPtr text);
    [DllImport(Lib)] static extern uint FPDFText_GetUnicode(IntPtr text,int index);
    [DllImport(Lib)] static extern int FPDFText_GetCharBox(IntPtr text,int index,out double l,out double r,out double b,out double t);
    [DllImport(Lib)] static extern void FPDFText_ClosePage(IntPtr text);
    [DllImport(Lib)] static extern int FPDF_PageToDevice(IntPtr page,int startX,int startY,int width,int height,int rotate,double px,double py,out int x,out int y);
    IntPtr doc;
    MemoryMappedFile map;
    MemoryMappedViewAccessor view;
    public PdfSource(string name){
        // Offset zero keeps the mapped address aligned. PDFium can read on demand
        // without allocating a pinned managed copy of the complete PDF.
        FPDF_InitLibrary();
        try{
            using(var file=File.OpenRead(name))
                map=MemoryMappedFile.CreateFromFile(file,null,0,MemoryMappedFileAccess.Read,HandleInheritability.None,true);
            view=map.CreateViewAccessor(0,0,MemoryMappedFileAccess.Read);
            doc=FPDF_LoadMemDocument64(view.SafeMemoryMappedViewHandle,(ulong)view.Capacity,IntPtr.Zero);
        }catch{Dispose();throw;}
    }
    public void Dispose(){
        if(doc!=IntPtr.Zero)FPDF_CloseDocument(doc);
        if(view!=null)view.Dispose();
        if(map!=null)map.Dispose();
        FPDF_DestroyLibrary();
    }
    [DllImport(Lib)] static extern float FPDF_GetPageWidthF(IntPtr page);
    [DllImport(Lib)] static extern float FPDF_GetPageHeightF(IntPtr page);
    [DllImport(Lib)] static extern IntPtr FPDFBitmap_CreateEx(int width,int height,int format,IntPtr data,int stride);
    [DllImport(Lib)] static extern void FPDFBitmap_Destroy(IntPtr bitmap);
    [DllImport(Lib)] static extern void FPDF_RenderPageBitmap(IntPtr bitmap,IntPtr page,int x,int y,int width,int height,int rotate,int flags);

    Bitmap RenderPage(int index,int dpi){
        var page=FPDF_LoadPage(doc,index);
        if(page==IntPtr.Zero)throw new InvalidDataException();
        try{
            int w=(int)Math.Ceiling((double)FPDF_GetPageWidthF(page)*dpi/72);
            int h=(int)Math.Ceiling((double)FPDF_GetPageHeightF(page)*dpi/72);
            if(w<320||h<320||w>6000||h>6000||(long)w*h>15000000L)throw new InvalidDataException();
            var bmp=new Bitmap(w,h,PixelFormat.Format24bppRgb);
            try{
                using(var g=Graphics.FromImage(bmp))g.Clear(Color.White);
                var lockData=bmp.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadWrite,PixelFormat.Format24bppRgb);
                try{
                    var b=FPDFBitmap_CreateEx(w,h,2,lockData.Scan0,lockData.Stride);
                    if(b==IntPtr.Zero)throw new InvalidDataException();
                    try{FPDF_RenderPageBitmap(b,page,0,0,w,h,0,1);}
                    finally{FPDFBitmap_Destroy(b);}
                }finally{bmp.UnlockBits(lockData);}
                return bmp;
            }catch{bmp.Dispose();throw;}
        }finally{FPDF_ClosePage(page);}
    }

    static EncoderParameters Flags(EncoderValue flag){
        var p=new EncoderParameters(1);
        p.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.SaveFlag,(long)flag);
        return p;
    }

    // Alternate PDF renderer for scans where the first reader could not
    // produce measures. Keep only the first page and current page in memory.
    public void RasterBook(string dest,int dpi){
        if(doc==IntPtr.Zero||dpi<180||dpi>400)throw new InvalidDataException();
        int total=FPDF_GetPageCount(doc);
        if(total<1||total>32)throw new InvalidDataException();
        var codec=ImageCodecInfo.GetImageEncoders().First(c=>c.FormatID==ImageFormat.Tiff.Guid);
        using(var first=RenderPage(0,dpi))
        using(var begin=Flags(EncoderValue.MultiFrame))
        using(var more=Flags(EncoderValue.FrameDimensionPage))
        using(var end=Flags(EncoderValue.Flush)){
            first.Save(dest,codec,begin);
            for(int n=1;n<total;n++){
                if(new FileInfo(dest).Length>350L*1024*1024)throw new InvalidDataException();
                using(var next=RenderPage(n,dpi))first.SaveAdd(next,more);
            }
            first.SaveAdd(end);
        }
    }
    public byte[] Attachment(){
        if(doc==IntPtr.Zero)return null;
        var count=FPDFDoc_GetAttachmentCount(doc);
        if(count>64)return null;
        IntPtr selected=IntPtr.Zero;
        for(int i=0;i<count;i++){
            IntPtr item=FPDFDoc_GetAttachment(doc,i);
            if(item==IntPtr.Zero)continue;
            byte[] name=new byte[1024];uint n=FPDFAttachment_GetName(item,name,(uint)name.Length);
            if(n==0||n>name.Length)continue;
            if(!Regex.IsMatch(Encoding.Unicode.GetString(name,0,(int)n).TrimEnd('\0'),@"\.(musicxml|mxl|xml)$",RegexOptions.IgnoreCase))continue;
            if(selected!=IntPtr.Zero)return null;
            selected=item;
        }
        uint size;
        if(selected==IntPtr.Zero||FPDFAttachment_GetFile(selected,null,0,out size)==0||size>20000000||size<25)return null;
        var bytes=new byte[size];
        if(FPDFAttachment_GetFile(selected,bytes,size,out size)==0||size!=bytes.Length)return null;
        return Reader.VerifiedScore(bytes);
    }
    static readonly Dictionary<uint,string> font=new Dictionary<uint,string>{
        {0xe520,"p"},{0xe521,"m"},{0xe522,"f"},{0xe524,"s"},{0xe525,"z"},
        {0xe52a,"ppp"},{0xe52b,"pp"},{0xe52c,"mp"},{0xe52d,"mf"},{0xe52e,"ff"},{0xe52f,"fff"},
        {0x1d15e,"h"},{0x1d15f,"q"},{0x1d160,"♪"},{0x2669,"q"},{0x266a,"♪"},
        {0xeca3,"h"},{0xeca5,"q"},{0xeca7,"♪"},{0xecb7,"."}
    };
    public List<WordBox> Words(int pageIndex,int width,int height){
        var result=new List<WordBox>();
        if(doc==IntPtr.Zero||pageIndex<0||pageIndex>=FPDF_GetPageCount(doc))return result;
        IntPtr page=FPDF_LoadPage(doc,pageIndex);
        if(page==IntPtr.Zero)return result;
        try{
            var tp=FPDFText_LoadPage(page);
            if(tp==IntPtr.Zero)return result;
            try{
                int count=FPDFText_CountChars(tp);WordBox current=null;
                for(int j=0;j<Math.Min(count,60000);j++){
                    uint c=FPDFText_GetUnicode(tp,j);string ch;
                    if(!font.TryGetValue(c,out ch)){
                        if(c<33||c>65535||(c>=0xe000&&c<=0xf8ff)){current=null;continue;}
                        ch=((char)c).ToString();
                    }
                    double l,r,b,t;int x,y,u,v;
                    if(FPDFText_GetCharBox(tp,j,out l,out r,out b,out t)==0||
                       FPDF_PageToDevice(page,0,0,width,height,0,l,t,out x,out y)==0||
                       FPDF_PageToDevice(page,0,0,width,height,0,r,b,out u,out v)==0)continue;
                    if(x<0||y<0||x>width||y>height||u<=x||v<=y)continue;
                    if(current==null||x<current.R-(v-y)*.45||x-current.R>Math.Max(v-y,current.B-current.Y)*.58||
                       y>current.B||v<current.Y||current.Text.Length>50){
                        current=new WordBox(ch,x,y,u,v,100);result.Add(current);
                    }else{current.R=Math.Max(u,current.R);current.Y=Math.Min(y,current.Y);current.B=Math.Max(v,current.B);current.Text+=ch;}
                }
            }finally{FPDFText_ClosePage(tp);}
        }finally{FPDF_ClosePage(page);}
        return result;
    }
}

sealed class Ocr:IDisposable {
    const string Lib="libtesseract55.dll";
    [DllImport(Lib)] static extern IntPtr TessBaseAPICreate();
    [DllImport(Lib)] static extern int TessBaseAPIInit3(IntPtr api,byte[] directory,string lang);
    [DllImport(Lib)] static extern void TessBaseAPISetImage(IntPtr api,IntPtr raw,int w,int h,int size,int stride);
    [DllImport(Lib)] static extern void TessBaseAPISetSourceResolution(IntPtr api,int dpi);
    [DllImport(Lib)] static extern void TessBaseAPISetPageSegMode(IntPtr api,int mode);
    [DllImport(Lib)] static extern IntPtr TessBaseAPIGetTsvText(IntPtr api,int pageIndex);
    [DllImport(Lib)] static extern void TessDeleteText(IntPtr text);
    [DllImport(Lib)] static extern void TessBaseAPIClear(IntPtr api);
    [DllImport(Lib)] static extern void TessBaseAPIDelete(IntPtr api);
    IntPtr api;
    public Ocr(){
        api=TessBaseAPICreate();
        // Use a relative path inside the runtime for installations in non-ASCII folders.
        var cwd=Environment.CurrentDirectory;
        try{
            Environment.CurrentDirectory=AppDomain.CurrentDomain.BaseDirectory;
            if(TessBaseAPIInit3(api,Encoding.UTF8.GetBytes("../tessdata\0"),"eng")!=0)Dispose();
        }finally{Environment.CurrentDirectory=cwd;}
    }
    public void Dispose(){if(api!=IntPtr.Zero)TessBaseAPIDelete(api);api=IntPtr.Zero;}
    public List<WordBox> Read(Bitmap picture,Rectangle zone,double scale,int psm){
        var list=new List<WordBox>();
        zone.Intersect(new Rectangle(0,0,picture.Width,picture.Height));
        if(api==IntPtr.Zero||zone.Width<50||zone.Height<15)return list;
        int w=(int)(zone.Width*scale),h=(int)(zone.Height*scale);
        if(w<=0||h<=0||(long)w*h>9500000)return list;
        using(var src=new Bitmap(w,h,PixelFormat.Format24bppRgb)){
            using(var g=Graphics.FromImage(src)){
                g.Clear(Color.White);g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                g.DrawImage(picture,new Rectangle(0,0,w,h),zone,GraphicsUnit.Pixel);
            }
            var data=src.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format24bppRgb);
            try{
                TessBaseAPISetPageSegMode(api,psm);
                TessBaseAPISetImage(api,data.Scan0,w,h,3,data.Stride);
                TessBaseAPISetSourceResolution(api,300);
                IntPtr tsv=TessBaseAPIGetTsvText(api,0);
                if(tsv==IntPtr.Zero)return list;
                string rows;
                try{
                    int len=0;while(len<800000&&Marshal.ReadByte(tsv,len)!=0)len++;
                    byte[] bytes=new byte[len];Marshal.Copy(tsv,bytes,0,len);
                    rows=Encoding.UTF8.GetString(bytes);
                }finally{TessDeleteText(tsv);}
                foreach(var row in rows.Split('\n')){
                    var f=row.Split('\t');if(f.Length<12||f[0]!="5")continue;
                    double x=zone.X+int.Parse(f[6])/scale,y=zone.Y+int.Parse(f[7])/scale;
                    double size=int.Parse(f[9])/scale;
                    if(size<5||f[11].Length>50)continue;
                    list.Add(new WordBox(f[11].Trim(),x,y,x+int.Parse(f[8])/scale,y+size,(int)double.Parse(f[10],System.Globalization.CultureInfo.InvariantCulture)));
                }
            }finally{TessBaseAPIClear(api);src.UnlockBits(data);}
        }
        return list;
    }
}
