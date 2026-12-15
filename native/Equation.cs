using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;

namespace WordCalc {
    // Every visual box keeps the source span from the shared formula parser.
    // Selecting a term edits the same string used by the plain text editor.
    internal sealed class Equation : Panel {
        class Box {
            public int width, height;
            public Action<int,int> paint;
        }
        readonly TextBox input;
        readonly List<Tuple<Rectangle,Expression>> hits=new List<Tuple<Rectangle,Expression>>();
        string source="";
        Expression tree;
        string normalizedInput;
        int offset;
        Graphics canvas;
        readonly Dictionary<int,Font> fonts=new Dictionary<int,Font>();
        public Equation(TextBox input) {
            this.input=input;
            DoubleBuffered=true;
            AutoScroll=true;
            Cursor=Cursors.Hand;
            AccessibleName="Visual formula. Click a term to edit it.";
            input.KeyUp+=delegate { Invalidate(); };
            input.MouseUp+=delegate { Invalidate(); };
        }
        public void ShowTree(Result result) {
            normalizedInput=input.Text;
            source=result==null?input.Text:result.normalized??input.Text;
            tree=result==null?null:result.tree;
            offset=result==null?0:result.offset;
            Invalidate();
        }
        protected override void Dispose(bool disposing) {
            if(disposing) foreach(var font in fonts.Values) font.Dispose();
            base.Dispose(disposing);
        }
        protected override void OnMouseDown(MouseEventArgs e) {
            base.OnMouseDown(e);
            if(source!=input.Text && normalizedInput!=input.Text) return;
            for(int i=hits.Count-1;i>=0;i--) {
                if(!hits[i].Item1.Contains(e.Location)) continue;
                var node=hits[i].Item2;
                if(input.Text!=source) input.Text=source;
                input.Focus();
                input.Select(node.start+offset,node.end-node.start);
                Invalidate(); return;
            }
            input.Focus();
        }
        Box TextBoxFor(string text,int size) {
            Font font;
            if(!fonts.TryGetValue(size,out font)) fonts[size]=font=new Font("Cambria Math",size,GraphicsUnit.Pixel);
            const TextFormatFlags flags=TextFormatFlags.NoPadding | TextFormatFlags.NoPrefix |
                TextFormatFlags.SingleLine | TextFormatFlags.PreserveGraphicsClipping;
            var extent=TextRenderer.MeasureText(canvas,text,font,new Size(Int32.MaxValue,Int32.MaxValue),flags);
            // GDI includes room for tall math constructions on every Cambria Math line.
            // Center its glyphs in an ordinary line. Stacks and powers supply their own spacing.
            int height=(int)Math.Ceiling(size*1.2);
            int inset=(extent.Height-height)/2;
            return new Box {width=extent.Width+3,height=height,
                paint=(x,y)=>TextRenderer.DrawText(canvas,text,font,new Point(x+1,y-inset),ForeColor,flags)};
        }
        Box Row(params Box[] boxes) {
            int h=boxes.Max(b=>b.height);
            return new Box {width=boxes.Sum(b=>b.width),height=h,paint=(x,y)=>{
                foreach(var b in boxes) { b.paint(x,y+(h-b.height)/2); x+=b.width; }
            }};
        }
        Box Enclose(Box body,int size,bool bars=false) {
            if(body.height<=Math.Ceiling(size*1.2))
                return Row(TextBoxFor(bars?"|":"(",size),body,TextBoxFor(bars?"|":")",size));
            int h=body.height, w=bars?size/4:size/2+2;
            return new Box {width=body.width+2*w,height=h,paint=(x,y)=>{
                body.paint(x+w,y);
                var previous=canvas.SmoothingMode;
                canvas.SmoothingMode=System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                using(var pen=new Pen(ForeColor,Math.Max(1f,size/14f))) {
                    for(int side=0;side<2;side++) {
                        int edge=side==0?x+2:x+body.width+2*w-2;
                        int tip=edge+(side==0?1:-1)*(w-4);
                        if(bars) canvas.DrawLine(pen,edge,y+1,edge,y+h-1);
                        else canvas.DrawBezier(pen,tip,y+1,edge,y+h/5,edge,y+4*h/5,tip,y+h-1);
                    }
                }
                canvas.SmoothingMode=previous;
            }};
        }
        Box Stack(Box top,Box bottom,bool bar) {
            int w=Math.Max(top.width,bottom.width)+8;
            return new Box {width=w,height=top.height+bottom.height+4,paint=(x,y)=>{
                top.paint(x+(w-top.width)/2,y);
                y+=top.height+2;
                if(bar) using(var pen=new Pen(ForeColor)) canvas.DrawLine(pen,x+2,y,x+w-2,y);
                bottom.paint(x+(w-bottom.width)/2,y+2);
            }};
        }
        Box Power(Box a,Box b) {
            int rise=b.height/2;
            return new Box {width=a.width+b.width,height=Math.Max(a.height+rise,b.height),
                paint=(x,y)=>{a.paint(x,y+rise);b.paint(x+a.width,y);}};
        }
        Box Root(Box radicand,int size,Box degree=null) {
            var sign=TextBoxFor("√",size+5);
            var root=Row(sign,radicand);
            var draw=root.paint;
            root.paint=(x,y)=>{
                draw(x,y);
                using(var pen=new Pen(ForeColor)) canvas.DrawLine(pen,x+sign.width-3,y+2,x+root.width,y+2);
            };
            if(degree==null) return root;
            return new Box {width=degree.width+root.width,height=Math.Max(degree.height+4,root.height+4),
                paint=(x,y)=>{degree.paint(x,y);root.paint(x+degree.width,y+4);}};
        }
        static int Precedence(string op) {
            switch(op) {
                case "&": return 1;
                case "+": case "-": return 2;
                case "*": return 3;
                case "^": return 4;
                default: return 0; // comparisons
            }
        }
        internal static bool NeedsGroup(Expression child,string parent,bool right=false) {
            if(child.kind=="unary") return right || parent=="^" || parent=="%" || parent=="sign";
            if(child.kind!="binary") return false;
            string op=child.@operator;
            // A stacked fraction already delimits its numerator and denominator.
            if(parent=="^" || parent=="%") return true;
            if(op=="/") return false;
            if(parent=="sign") return Precedence(op)<3;
            int outer=Precedence(parent), inner=Precedence(op);
            return inner<outer || (inner==outer && (outer==0 || (right && parent=="-")));
        }
        Box Build(Expression n,int size,bool group=false) {
            int small=Math.Max(12,size*3/4);
            Func<string,Box> text=s=>TextBoxFor(s,size);
            Box b;
            if(n.kind=="binary") {
                string op=n.@operator;
                if(op=="/") b=Stack(Build(n.left,small),Build(n.right,small),true);
                else if(op=="^") b=Power(Build(n.left,size,NeedsGroup(n.left,op)),Build(n.right,small));
                else {
                    var symbol=op=="*"?"×":op=="-"?"−":op=="<>"?"≠":op=="<="?"≤":op==">="?"≥":op;
                    b=Row(Build(n.left,size,NeedsGroup(n.left,op)),text(" "+symbol+" "),Build(n.right,size,NeedsGroup(n.right,op,true)));
                }
            } else if(n.kind=="unary") b=Row(text(n.@operator),Build(n.operand,size,NeedsGroup(n.operand,"sign")));
            else if(n.kind=="percent") b=Row(Build(n.operand,size,NeedsGroup(n.operand,"%")),text("%"));
            else if(n.kind=="call") {
                var a=n.args;
                var name=n.name.ToUpperInvariant();
                if(name=="SQRT" && a.Length==1) b=Root(Build(a[0],size),size);
                else if(name=="ROOT" && a.Length==2) b=Root(Build(a[1],size),size,Build(a[0],small));
                else if(name=="ABS" && a.Length==1) b=Enclose(Build(a[0],size),size,true);
                else if(name=="POWER" && a.Length==2) b=Power(Build(a[0],size,NeedsGroup(a[0],"^")),Build(a[1],small));
                else if(name=="PI" && a.Length==0) b=text("π");
                else if(name=="DERIVATIVE" && a.Length==2)
                    b=Row(Stack(TextBoxFor("d",small),Row(TextBoxFor("d",small),Build(a[0],small)),true),Enclose(Build(a[1],size),size));
                else if((name=="SIGMA" || name=="INTEGRAL") && a.Length==4) {
                    bool sum=name=="SIGMA";
                    Box lower=sum?Row(Build(a[0],small),TextBoxFor("=",small),Build(a[1],small)):Build(a[1],small);
                    Box limits=Stack(Build(a[2],small),Stack(text(sum?"∑":"∫"),lower,false),false);
                    b=Row(limits,Build(a[3],size,NeedsGroup(a[3],"*")));
                    if(!sum) b=Row(b,text(" d"),Build(a[0],size));
                } else {
                    var args=new List<Box>();
                    foreach(var arg in a) {
                        if(args.Count>0) args.Add(text(", "));
                        args.Add(Build(arg,size));
                    }
                    b=args.Count==0?text(name+"()"):Row(text(name),Enclose(Row(args.ToArray()),size));
                }
            } else b=text(source.Substring(offset+n.start,n.end-n.start));
            if(group) b=Enclose(b,size);
            var paint=b.paint;
            b.paint=(x,y)=>{
                var area=new Rectangle(x,y,b.width,b.height);
                hits.Add(Tuple.Create(area,n));
                if(input.SelectionStart==offset+n.start && input.SelectionLength==n.end-n.start)
                    using(var fill=new SolidBrush(Color.FromArgb(75,60,142,232))) canvas.FillRectangle(fill,area);
                paint(x,y);
            };
            return b;
        }
        protected override void OnPaint(PaintEventArgs e) {
            base.OnPaint(e);
            hits.Clear();
            canvas=e.Graphics;
            // Scale with the native dialog font (about 19 pixels for 9 pt at 96 DPI).
            int size=(int)Math.Round(Font.SizeInPoints*canvas.DpiY/72*1.58);
            var box=tree==null?TextBoxFor(source==""?"Choose a template or type a formula":source,size):Build(tree,size);
            var extent=new Size(box.width+24,box.height+10);
            if(AutoScrollMinSize!=extent) AutoScrollMinSize=extent;
            box.paint(AutoScrollPosition.X+Math.Max(10,(ClientSize.Width-box.width)/2),
                      AutoScrollPosition.Y+Math.Max(4,(ClientSize.Height-box.height)/2));
            canvas=null;
        }
    }
}
