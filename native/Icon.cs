using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

class WordCalcIcon {
    static GraphicsPath Round(int x,int y,int w,int h,int r) {
        var p=new GraphicsPath();
        p.AddArc(x,y,r,r,180,90);
        p.AddArc(x+w-r,y,r,r,270,90);
        p.AddArc(x+w-r,y+h-r,r,r,0,90);
        p.AddArc(x,y+h-r,r,r,90,90);
        p.CloseFigure();
        return p;
    }
    static Bitmap Render(int size) {
        using(var canvas=new Bitmap(768,768))
        using(var g=Graphics.FromImage(canvas))
        using(var paper=new GraphicsPath())
        using(var blue=new LinearGradientBrush(new Rectangle(12,8,228,240),Color.FromArgb(39,142,246),Color.FromArgb(20,49,159),60))
        using(var fold=new SolidBrush(Color.FromArgb(157,218,255)))
        using(var tile=Round(10,64,174,182,44))
        using(var navy=new LinearGradientBrush(new Rectangle(10,64,174,182),Color.FromArgb(27,85,209),Color.FromArgb(12,29,106),70)) {
            g.ScaleTransform(3,3);
            g.SmoothingMode=SmoothingMode.AntiAlias;
            paper.AddArc(50,8,40,40,180,90);
            paper.AddLine(178,8,244,74);
            paper.AddArc(204,186,40,40,0,90);
            paper.AddLine(50,226,50,28);
            paper.CloseFigure();
            g.FillPath(blue,paper);
            g.FillPolygon(fold,new[]{new Point(178,8),new Point(244,74),new Point(178,74)});
            for(int i=0;i<3;i++) g.FillRectangle(fold,184,100+i*33,37,10);
            g.FillPath(navy,tile);
            g.FillPolygon(Brushes.White,new[]{new Point(46,96),new Point(148,96),new Point(148,119),new Point(80,119),new Point(113,154),new Point(80,191),new Point(148,191),new Point(148,214),new Point(46,214),new Point(46,193),new Point(82,155),new Point(46,116)});
            var output=new Bitmap(size,size);
            using(var target=Graphics.FromImage(output)) {
                target.InterpolationMode=InterpolationMode.HighQualityBicubic;
                target.PixelOffsetMode=PixelOffsetMode.HighQuality;
                target.DrawImage(canvas,0,0,size,size);
            }
            return output;
        }
    }
    static void Main(string[] args) {
        using(var side=new Bitmap(164,314,PixelFormat.Format24bppRgb))
        using(var g=Graphics.FromImage(side))
        using(var gradient=new LinearGradientBrush(new Rectangle(0,0,164,314),Color.FromArgb(245,250,255),Color.FromArgb(198,222,255),90f))
        using(var mark=Render(112)) {
            g.FillRectangle(gradient,0,0,164,314);
            g.DrawImageUnscaled(mark,26,68);
            side.Save(args[2],ImageFormat.Bmp);
        }
        int[] sizes={16,20,24,32,40,48,64,96,128,256};
        using(var writer=new BinaryWriter(File.Create(args[0]))) {
            writer.Write((short)0);writer.Write((short)1);writer.Write((short)sizes.Length);
            int offset=6+16*sizes.Length;
            foreach(int size in sizes) using(var image=Render(size)) using(var data=new MemoryStream()) {
                image.Save(data,ImageFormat.Png);
                if(size==32) image.Save(args[3],ImageFormat.Png);
                if(size==256) image.Save(args[1],ImageFormat.Png);
                writer.Write((byte)size);writer.Write((byte)size);writer.Write((short)0);
                writer.Write((short)1);writer.Write((short)32);
                writer.Write((int)data.Length);writer.Write(offset);
                long pos=writer.BaseStream.Position;
                writer.BaseStream.Position=offset;writer.Write(data.ToArray());
                offset+=(int)data.Length;writer.BaseStream.Position=pos;
            }
        }
    }
}
