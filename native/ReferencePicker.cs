using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Word=Microsoft.Office.Interop.Word;

namespace WordCalc {
    // A modal, nearly transparent surface captures gestures without moving Word's selection.
    internal sealed class ReferencePicker : Form {
        internal sealed class Span {
            internal readonly string Name,Id;
            internal readonly int Start,End;
            internal Span(string name,int start,int end,string id) { Id=id; Name=name; Start=start; End=end; }
        }
        internal sealed class Picks {
            readonly List<Span> fields;
            readonly List<Span> selected=new List<Span>();
            internal Picks(List<Span> spans) { fields=spans.OrderBy(s=>s.Start).ToList(); }
            internal Span[] Selected { get { return selected.ToArray(); } }
            internal string Text { get { return String.Join(", ",selected.Select(s=>s.Name)); } }
            internal Span At(int pos) { return fields.FirstOrDefault(s=>s.Start<=pos && pos<s.End); }
            internal void Select(int from,int to,bool drag) {
                int first=Math.Min(from,to),last=Math.Max(from,to);
                foreach(var s in fields) {
                    if(s.Start>last) break;
                    if(s.End<=first) continue;
                    if(!selected.Contains(s)) selected.Add(s);
                    else if(!drag) selected.Remove(s);
                    if(!drag) break;
                }
            }
        }
        // The capture form's opacity also fades its paint. Draw at full contrast
        // in a separate click-through window below the floating controls.
        sealed class Guides : Form {
            internal Rectangle Hover,Drag;
            internal Guides() {
                FormBorderStyle=FormBorderStyle.None;
                StartPosition=FormStartPosition.Manual;
                ShowInTaskbar=false;
                BackColor=TransparencyKey=Color.Magenta;
                DoubleBuffered=true;
            }
            protected override bool ShowWithoutActivation { get { return true; } }
            protected override CreateParams CreateParams {
                get {
                    var cp=base.CreateParams;
                    cp.ExStyle|=0x08000020; // WS_EX_NOACTIVATE | WS_EX_TRANSPARENT
                    return cp;
                }
            }
            internal void Draw(Rectangle hover,Rectangle drag) {
                if(Hover==hover && Drag==drag) return;
                Hover=hover; Drag=drag;
                Invalidate();
            }
            protected override void OnPaint(PaintEventArgs e) {
                using(var pen=new Pen(SystemColors.Highlight,2)) {
                    if(!Hover.IsEmpty) e.Graphics.DrawRectangle(pen,Hover);
                    if(!Drag.IsEmpty) {
                        pen.DashStyle=System.Drawing.Drawing2D.DashStyle.Dash;
                        e.Graphics.DrawRectangle(pen,Drag);
                    }
                }
            }
        }
        sealed class Bar : Dialog {
            readonly TextBox names;
            readonly Button done;
            internal Bar(ReferencePicker picker) : base("Pick references",445,108) {
                Caption("Click to toggle a field or drag across several. Scroll with the wheel.",12,9,421);
                names=Input(new TextBox{ReadOnly=true,AccessibleName="Picked references"},12,33,421,25);
                done=ActionButton("Done",241,70,92,picker.Finish);
                done.Enabled=false;
                AcceptButton=done;
                CancelButton=ActionButton("Cancel",341,70,92,Close);
                FormClosed+=delegate { if(!picker.IsDisposed) picker.DialogResult=picker.accepted?DialogResult.OK:DialogResult.Cancel; };
                MouseWheel+=picker.ScrollWord;
            }
            internal void UpdateNames(string value) {
                names.Text=value;
                names.SelectionStart=value.Length;
                names.ScrollToCaret();
                done.Enabled=value.Length!=0;
            }
        }
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out Rect rect);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
        [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left,Top,Right,Bottom; }
        readonly Word.Window window;
        readonly Picks picks;
        readonly Bar bar;
        readonly Guides guides;
        Span hovered;
        readonly IntPtr hwnd;
        bool accepted;
        Point? down;
        int? start;
        ReferencePicker(Word.Window word,List<Span> spans) {
            window=word;
            hwnd=new IntPtr(word.Hwnd);
            picks=new Picks(spans);
            FormBorderStyle=FormBorderStyle.None;
            StartPosition=FormStartPosition.Manual;
            ShowInTaskbar=false;
            Opacity=0.01;
            Cursor=Cursors.Cross;
            Rect r;
            if(!GetWindowRect(hwnd,out r)) throw new InvalidOperationException("Word window unavailable.");
            Bounds=Rectangle.FromLTRB(r.Left,r.Top,r.Right,r.Bottom);
            bar=new Bar(this);
            guides=new Guides();
            Shown+=delegate {
                guides.Bounds=Bounds;
                guides.Show(this);
                bar.Show(this);
            };
            MouseMove+=(sender,e)=>ShowGuides(PointToScreen(e.Location));
            MouseLeave+=delegate { if(!down.HasValue) ClearGuides(); };
            MouseCaptureChanged+=delegate {
                if(!Capture && down.HasValue && Control.MouseButtons!=MouseButtons.None) {
                    down=null;
                    ClearGuides();
                }
            };
            MouseWheel+=ScrollWord;
            MouseDown+=(sender,e)=>{
                if(e.Button!=MouseButtons.Left) return;
                down=PointToScreen(e.Location);
                start=Position(down.Value);
            };
            MouseUp+=(sender,e)=>{
                if(e.Button!=MouseButtons.Left || !down.HasValue) return;
                var point=PointToScreen(e.Location);
                bool drag=Math.Abs(point.X-down.Value.X)>3 || Math.Abs(point.Y-down.Value.Y)>3;
                down=null;
                ShowGuides(point);
                int? end=drag?Position(point):start;
                if(start.HasValue && end.HasValue) {
                    picks.Select(start.Value,end.Value,drag);
                    bar.UpdateNames(picks.Text);
                }
                bar.Activate();
            };
        }
        void ClearGuides() {
            hovered=null;
            guides.Draw(Rectangle.Empty,Rectangle.Empty);
        }
        void ShowGuides(Point p) {
            var drag=Rectangle.Empty;
            if(down.HasValue && (Math.Abs(p.X-down.Value.X)>3 || Math.Abs(p.Y-down.Value.Y)>3)) {
                var a=PointToClient(down.Value);
                var b=PointToClient(p);
                drag=new Rectangle(Math.Min(a.X,b.X),Math.Min(a.Y,b.Y),
                    Math.Max(3,Math.Abs(a.X-b.X)),Math.Max(3,Math.Abs(a.Y-b.Y)));
            }
            var pos=Position(p);
            var field=pos.HasValue?picks.At(pos.Value):null;
            var box=guides.Hover;
            if(field!=hovered) {
                hovered=field;
                box=Rectangle.Empty;
                if(field!=null) {
                    try {
                        int x,y,w,h;
                        window.GetPoint(out x,out y,out w,out h,window.Document.Range(field.Start,field.End));
                        box=new Rectangle(PointToClient(new Point(x,y)),new Size(w,h));
                        box.Inflate(2,2);
                    } catch(COMException) { hovered=null; }
                }
            }
            guides.Draw(box,drag);
        }
        int? Position(Point p) {
            try {
                var range=window.RangeFromPoint(p.X,p.Y) as Word.Range;
                if(range!=null && range.StoryType==Word.WdStoryType.wdMainTextStory) return range.Start;
            } catch(COMException) { }
            return null;
        }
        void ScrollWord(object sender,MouseEventArgs e) {
            ClearGuides();
            try { window.SmallScroll(Down:-3*Math.Sign(e.Delta)); }
            catch(COMException) { }
        }
        void Finish() {
            if(picks.Text.Length==0) return;
            accepted=true;
            bar.Close();
        }
        protected override bool ProcessCmdKey(ref Message msg,Keys key) {
            if(key==Keys.Escape) { bar.Close(); return true; }
            if(key==Keys.Enter) { Finish(); return true; }
            return base.ProcessCmdKey(ref msg,key);
        }
        internal static Span[] Run(Form editor,Form manager,Word.Window window,List<Span> spans) {
            using(var picker=new ReferencePicker(window,spans))
            using(var timer=new Timer{Interval=300}) {
                double opacity=editor.Opacity,prior=manager==null?1:manager.Opacity;
                timer.Tick+=delegate { if(!IsWindow(picker.hwnd)) picker.DialogResult=DialogResult.Cancel; };
                try {
                    editor.Opacity=0;
                    if(manager!=null) manager.Opacity=0;
                    timer.Start();
                    return picker.ShowDialog(editor)==DialogResult.OK?picker.picks.Selected:null;
                } finally {
                    timer.Stop();
                    if(manager!=null && !manager.IsDisposed) manager.Opacity=prior;
                    if(!editor.IsDisposed) editor.Opacity=opacity;
                }
            }
        }
    }
}
