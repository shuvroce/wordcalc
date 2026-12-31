using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Windows.Automation;
using Microsoft.Win32;
using Word=Microsoft.Office.Interop.Word;

namespace WordCalc {
    internal sealed class StatusPreferences {
        internal static readonly string[] Labels={"Count","Sum","Average","Minimum","Maximum","Subtraction"};
        internal bool Enabled=true;
        internal int Mask=7;
        internal static string Key=@"Software\WordCalcNative\Settings";
        internal StatusPreferences() {
            using(var key=Registry.CurrentUser.OpenSubKey(Key)) {
                if(key==null) return;
                Enabled=!Equals(key.GetValue("ShowStatus"),0);
                int mask;
                if(int.TryParse(key.GetValue("Statistics","").ToString(),out mask) && mask>0 && mask<64) Mask=mask;
            }
        }
        internal void Save() {
            using(var key=Registry.CurrentUser.CreateSubKey(Key)) {
                key.SetValue("ShowStatus",Enabled?1:0);
                key.SetValue("Statistics",Mask);
            }
        }
    }
    internal sealed class SettingsDialog : Dialog {
        internal SettingsDialog(StatusPreferences options):base("Settings",342,210) {
            var tabs=Place(new TabControl{AccessibleName="WordCalc settings"},12,12,318,146);
            foreach(string title in new[]{"Settings","License","About"})
                tabs.TabPages.Add(new TabPage(title){UseVisualStyleBackColor=true,Padding=new Padding(12,8,12,6)});
            var page=tabs.TabPages[0];
            var enabled=new CheckBox{UseCompatibleTextRendering=false,Text="Show summary on Word’s status bar",Checked=options.Enabled};
            enabled.SetBounds(14,12,282,23);
            page.Controls.Add(enabled);
            var checks=new List<CheckBox>();
            for(int i=0;i<6;i++) {
                var check=new CheckBox{UseCompatibleTextRendering=false,Text=StatusPreferences.Labels[i],Checked=(options.Mask & (1<<i))!=0};
                check.SetBounds(24+136*(i%2),35+23*(i/2),132,23);
                page.Controls.Add(check);
                checks.Add(check);
            }
            const string publisher="\n\nPublisher: Md. Akram Hossain";
            tabs.TabPages[1].Controls.Add(new Label{UseCompatibleTextRendering=false,Dock=DockStyle.Fill,UseMnemonic=false,
                Text="No license terms are bundled. Contact the publisher for licensing information."+publisher});
            tabs.TabPages[2].Controls.Add(new Label{UseCompatibleTextRendering=false,Dock=DockStyle.Fill,UseMnemonic=false,
                Text="WordCalc "+typeof(Addin).Assembly.GetName().Version.ToString(3)+"\nOffline calculations for Microsoft Word."+publisher});
            CancelButton=Cancel(236,171);
            AcceptButton=ActionButton("OK",134,171,94,()=>{
                int mask=0;
                for(int i=0;i<6;i++) if(checks[i].Checked) mask|=1<<i;
                if(enabled.Checked && mask==0) { tabs.SelectedIndex=0; Notice.Info(this,"Settings","Select at least one statistic.");return; }
                options.Enabled=enabled.Checked;
                if(mask!=0) options.Mask=mask;
                DialogResult=DialogResult.OK;
            });
            Action sync=()=>checks.ForEach(c=>c.Enabled=enabled.Checked);
            enabled.CheckedChanged+=delegate { sync(); };
            sync();
        }
    }

    // Query accessibility off the Word UI thread. Keep all Word COM calls on the UI thread.
    internal sealed class StatusInfo : Form {
        [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr window);
        [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr window,IntPtr dc);
        [DllImport("gdi32.dll")] static extern int GetPixel(IntPtr dc,int x,int y);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window,int flags);
        readonly Timer layout=new Timer{Interval=600};
        readonly Action configure;
        readonly IntPtr hwnd;
        readonly StatusPreferences options;
        string[] stats;
        bool pending;
        AutomationElement bar;
        internal StatusInfo(IntPtr owner,StatusPreferences settings,Action edit) {
            hwnd=owner; options=settings; configure=edit;
            FormBorderStyle=FormBorderStyle.None;
            ShowInTaskbar=false;
            StartPosition=FormStartPosition.Manual;
            DoubleBuffered=true;
            layout.Tick+=delegate { Locate(); };
            MouseUp+=delegate(object sender,MouseEventArgs e) { if(e.Button==MouseButtons.Right) configure(); };
        }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override void WndProc(ref Message m) {
            if(m.Msg==0x21) { m.Result=new IntPtr(3); return; }
            base.WndProc(ref m);
        }
        internal void Display(string[] values) {
            stats=values;
            layout.Enabled=values!=null;
            if(values==null) Hide(); else Locate();
        }
        internal static Rectangle Gap(IntPtr owner,ref AutomationElement status) {
            if(status==null) {
                var root=AutomationElement.FromHandle(owner);
                status=root.FindFirst(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,System.Windows.Automation.ControlType.StatusBar));
            }
            if(status==null) return Rectangle.Empty;
            var b=status.Current.BoundingRectangle;
            if(b.IsEmpty || b.Height<12 || b.Width<100) return Rectangle.Empty;
            var blocks=new List<System.Windows.Rect>();
            foreach(AutomationElement child in status.FindAll(TreeScope.Children,Condition.TrueCondition)) {
                var rect=child.Current.BoundingRectangle;
                if(!rect.IsEmpty && rect.IntersectsWith(b)) blocks.Add(rect);
            }
            if(blocks.Count<2) return Rectangle.Empty;
            double left=b.Left,best=0,x=0;
            foreach(var rect in blocks.OrderBy(r=>r.Left)) {
                if(rect.Left-left>best) { best=rect.Left-left; x=left; }
                left=Math.Max(left,rect.Right);
            }
            return best<80?Rectangle.Empty:new Rectangle((int)x+8,(int)b.Top+1,(int)best-16,(int)b.Height-2);
        }
        async void Locate() {
            if(pending || IsDisposed || stats==null) return;
            if(IsIconic(hwnd)) { Hide();return; }
            pending=true;
            try {
                var gap=await System.Threading.Tasks.Task.Run(()=>Gap(hwnd,ref bar));
                if(IsDisposed || stats==null) return;
                if(gap.IsEmpty) { Hide(); return; }
                PaintInfo(gap);
            } catch(Exception) {
                bar=null;
                if(!IsDisposed) Hide();
            } finally { pending=false; }
        }
        void PaintInfo(Rectangle gap) {
            int size=Math.Max(10,(int)Math.Round((gap.Height+2)*0.5));
            if(Font.Unit!=GraphicsUnit.Pixel || Font.Size!=size) {
                var old=Font;
                Font=new Font("Segoe UI",size,GraphicsUnit.Pixel);
                if(old.Unit==GraphicsUnit.Pixel) old.Dispose();
            }
            var point=new Point(gap.Left,gap.Top+gap.Height/2);
            int color=-1;
            if(GetAncestor(WindowFromPoint(point),2)==hwnd) {
                var dc=GetDC(IntPtr.Zero);
                try { color=GetPixel(dc,point.X,point.Y); }
                finally { ReleaseDC(IntPtr.Zero,dc); }
            }
            if(color==-1) {
                if(Visible) color=ColorTranslator.ToWin32(BackColor);
                else color=ColorTranslator.ToWin32(SystemColors.Control);
            }
            BackColor=ColorTranslator.FromWin32(color);
            ForeColor=BackColor.GetBrightness()<0.5?Color.White:Color.FromArgb(45,45,45);
            string text="";
            int width=0;
            foreach(int i in new[]{2,0,1,3,4,5}) {
                if((options.Mask&(1<<i))==0) continue;
                string next=text+(text==""?"":"     ")+StatusPreferences.Labels[i]+": "+stats[i];
                int w=TextRenderer.MeasureText(next,Font).Width+6;
                if(w>gap.Width) continue;
                text=next; width=w;
            }
            if(width==0) { Hide();return; }
            var bounds=new Rectangle(gap.Right-width,gap.Top,width,gap.Height);
            if(!IsHandleCreated) CreateHandle();
            if(Bounds!=bounds) Bounds=bounds;
            if(Text!=text) { Text=text; Invalidate(); }
            if(!Visible) Show(new WindowOwner(hwnd.ToInt32()));
        }
        protected override void OnPaint(PaintEventArgs e) {
            TextRenderer.DrawText(e.Graphics,Text,Font,ClientRectangle,ForeColor,TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine);
        }
        protected override void Dispose(bool disposing) {
            if(disposing) { layout.Dispose(); if(Font.Unit==GraphicsUnit.Pixel) Font.Dispose(); }
            base.Dispose(disposing);
        }
    }
}
