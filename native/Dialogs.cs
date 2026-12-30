using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;


namespace WordCalc {
    internal class Dialog : Form {
        // Use a steady dropdown-style frame regardless of keyboard focus.
        internal sealed class InputFrame : Panel {
            readonly TextBox edit;
            public InputFrame(TextBox box) {
                edit=box;
                edit.BorderStyle=BorderStyle.None;
                edit.BackColor=SystemColors.Window;
                DoubleBuffered=true;
                ResizeRedraw=true;
                Controls.Add(edit);
                Click+=delegate {edit.Focus();};
            }
            protected override void OnLayout(LayoutEventArgs e) {
                base.OnLayout(e);
                if(edit==null) return;
                int top=edit.Multiline?4:Math.Max(1,(Height-edit.PreferredHeight)/2);
                edit.SetBounds(4,top,Math.Max(1,Width-8),Math.Max(1,Height-2*top));
            }
            protected override void OnPaint(PaintEventArgs e) {
                base.OnPaint(e);
                if(Application.RenderWithVisualStyles && !SystemInformation.HighContrast) {
                    // CP_READONLY, CBRO_NORMAL
                    var frame=new System.Windows.Forms.VisualStyles.VisualStyleRenderer("COMBOBOX",5,1);
                    frame.DrawBackground(e.Graphics,ClientRectangle);
                    // Shade only the straight edges. Keep the themed corners and bottom contrast.
                    using(var edge=new Pen(Color.FromArgb(10,Color.Black))) {
                        e.Graphics.DrawLine(edge,2,0,Width-3,0);
                        e.Graphics.DrawLine(edge,2,Height-1,Width-3,Height-1);
                        e.Graphics.DrawLine(edge,0,2,0,Height-3);
                        e.Graphics.DrawLine(edge,Width-1,2,Width-1,Height-3);
                    }
                } else {
                    ControlPaint.DrawBorder(e.Graphics,ClientRectangle,SystemColors.WindowFrame,ButtonBorderStyle.Solid);
                }
                e.Graphics.FillRectangle(SystemBrushes.Window,2,2,Width-4,Height-4);
            }
        }
        protected TextBox Input(TextBox edit,int x,int y,int width,int height) {
            Place(new InputFrame(edit),x,y,width,height);
            return edit;
        }
        internal static string PositionKey=@"Software\WordCalcNative\DialogPositions";
        readonly string positionName;
        static bool SettingsUnavailable(Exception ex) {
            return ex is UnauthorizedAccessException || ex is System.Security.SecurityException || ex is System.IO.IOException;
        }
        Point? SavedPosition() {
            try {
                using(var key=Microsoft.Win32.Registry.CurrentUser.OpenSubKey(PositionKey)) {
                    var coords=key==null?null:key.GetValue(positionName) as string[];
                    int x,y;
                    if(coords!=null && coords.Length==2 && int.TryParse(coords[0],out x) && int.TryParse(coords[1],out y))
                        return new Point(x,y);
                }
            } catch(Exception ex) { if(!SettingsUnavailable(ex)) throw; }
            return null;
        }
        protected override void OnFormClosed(FormClosedEventArgs e) {
            if(StartPosition==FormStartPosition.CenterScreen && WindowState==FormWindowState.Normal) {
                try {
                    using(var key=Microsoft.Win32.Registry.CurrentUser.CreateSubKey(PositionKey))
                        key.SetValue(positionName,new[]{Left.ToString(),Top.ToString()});
                } catch(Exception ex) { if(!SettingsUnavailable(ex)) throw; }
            }
            base.OnFormClosed(e);
        }
        protected Dialog(string title,int width,int height,string position=null) {
            positionName=position??title;
            Font=SystemFonts.MessageBoxFont;
            Text=title+" - WordCalc";
            StartPosition=FormStartPosition.CenterScreen;
            FormBorderStyle=FormBorderStyle.FixedDialog;
            MaximizeBox=MinimizeBox=false;
            ShowInTaskbar=false;
            ShowIcon=false;
            AutoScaleMode=AutoScaleMode.Dpi;
            AutoScaleDimensions=new SizeF(96,96);
            AutoScroll=true;
            ClientSize=new Size(width,height);
            Load+=delegate {
                if(StartPosition==FormStartPosition.CenterScreen) {
                    var owner=GetWindow(Handle,4); // GW_OWNER
                    var area=Screen.FromHandle(owner==IntPtr.Zero?Handle:owner).WorkingArea;
                    var saved=SavedPosition();
                    var screen=saved.HasValue?Screen.AllScreens.FirstOrDefault(s=>s.WorkingArea.Contains(saved.Value)):null;
                    if(screen!=null) area=screen.WorkingArea;
                    Size=new Size(Math.Min(Width,area.Width),Math.Min(Height,area.Height));
                    Location=screen==null
                        ?new Point(area.Left+(area.Width-Width)/2,area.Top+(area.Height-Height)/2)
                        :new Point(Math.Min(saved.Value.X,area.Right-Width),Math.Min(saved.Value.Y,area.Bottom-Height));
                }
            };
        }
        [DllImport("user32.dll")]
        static extern IntPtr GetWindow(IntPtr hwnd,int command);

        protected T Place<T>(T control,int x,int y,int w,int h) where T:Control {
            // Use Windows GDI for captions, buttons and checkboxes without changing Word's process defaults.
            var label=control as Label;
            if(label!=null) label.UseCompatibleTextRendering=false;
            var button=control as ButtonBase;
            if(button!=null) button.UseCompatibleTextRendering=false;
            control.SetBounds(x,y,w,h); Controls.Add(control); return control;
        }
        protected Label Caption(string text,int x,int y,int w) {
            return Place(new Label{Text=text,AutoEllipsis=true,UseMnemonic=false},x,y,w,23);
        }
        protected Button ActionButton(string title,int x,int y,int w,Action click) {
            var b=Place(new Button{Text=title,UseVisualStyleBackColor=true,UseMnemonic=false},x,y,w,26);
            if(click!=null) b.Click+=delegate {click();};
            return b;
        }
        protected Button Cancel(int x,int y) {
            var b=ActionButton("Cancel",x,y,94,null);
            b.DialogResult=DialogResult.Cancel; CancelButton=b; return b;
        }
        protected void Warn(Exception ex) {Notice.Info(this,"WordCalc",ex.Message);}
    }

    internal sealed class Notice : Dialog {
        internal Notice(string title,string message,string action) : base(title,380,90) {
            Text=title=="WordCalc"?title:Text;
            const int margin=14, width=352, maxHeight=110;
            var label=Caption(message,margin,margin,width);
            int height=label.GetPreferredSize(new Size(width,0)).Height;
            if(height>maxHeight) {
                label.Visible=false;
                height=maxHeight;
                Input(new TextBox{Text=message,Multiline=true,ScrollBars=ScrollBars.Vertical,ReadOnly=true},margin,margin,width,height);
            } else label.Height=height;
            int buttons=margin+height+14;
            ClientSize=new Size(ClientSize.Width,buttons+26+margin);
            var ok=ActionButton(action??"OK",action==null?272:170,buttons,94,null);
            ok.DialogResult=DialogResult.OK;
            if(action!=null) AcceptButton=Cancel(272,buttons);
            else { AcceptButton=ok; CancelButton=ok; }
        }
        internal static void Info(IWin32Window owner,string title,string message) {
            using(var dlg=new Notice(title,message,null)) dlg.ShowDialog(owner);
        }
        internal static bool Confirm(IWin32Window owner,string title,string message,string action) {
            using(var dlg=new Notice(title,message,action)) return dlg.ShowDialog(owner)==DialogResult.OK;
        }
    }

    internal class Editor : Dialog {
        readonly TextBox name,input;
        readonly Field field;
        readonly Func<bool,Result> evaluate;
        readonly Timer debounce=new Timer {Interval=180};
        readonly ToolTip tips=new ToolTip();
        Action readFormat;
        Equation math;
        TextBox preview;
        public Result Output;
        public Editor(Field f,List<Field> fields,Func<bool,Result> prepare)
            : base((f.id=="new"?"Insert ":"Edit ")+(f.calc?"Calculation":"Variable"),f.calc?666:420,f.calc?598:232,f.calc?"Calculation":"Variable") {
            field=f; evaluate=prepare;
            int w=ClientSize.Width;
            Caption(f.calc?"Calculation name (auto if blank)":"Variable name (auto if blank)",18,14,300);
            name=Input(new TextBox{Text=f.name,MaxLength=40,AccessibleName="Name"},18,38,f.calc?300:w-36,25);
            if(f.calc) {
                Caption("Result",18,75,180).Height=19;
                preview=Input(new TextBox{ReadOnly=true,TabStop=false,AccessibleName="Result",
                    BackColor=SystemColors.Window},18,96,w-36,25);
            }
            Caption(f.calc?"Formula":"Value",18,f.calc?131:79,180);
            input=Input(new TextBox{Text=f.calc?f.expression:f.text,MaxLength=4096,HideSelection=false,
                AccessibleName=f.calc?"Formula":"Value"},18,f.calc?154:102,w-36,25);
            if(!f.calc) Caption("Start with a letter, underscore, or copy prefix such as 2__.",18,140,w-36);
            if(f.calc) {
                BuildFormula(fields);
                ActiveControl=name;
            }
            int bottom=ClientSize.Height-51;
            Cancel(w-220,bottom);
            AcceptButton=ActionButton(f.id=="new"?"Insert":"Save",w-114,bottom,96,Save);
            if(f.calc) {
                debounce.Tick+=delegate {debounce.Stop(); Preview();};
                foreach(Control c in Controls) {
                    var edit=c is InputFrame?c.Controls[0]:c;
                    if(edit!=preview && edit is TextBox) edit.TextChanged+=Queue;
                    if(c is CheckBox) ((CheckBox)c).CheckedChanged+=Queue;
                }
                Shown+=delegate {input.Select(input.TextLength,0);Preview();name.Focus();};
            }
        }
        void Queue(object sender,EventArgs e) {debounce.Stop();debounce.Start();}
        void ReadInput() {
            field.name=name.Text.Trim();
            if(field.calc) {field.expression=input.Text; readFormat();}
            else field.text=input.Text;
        }
        void Save() {
            try {
                ReadInput();
                if(field.calc && field.expression.Contains("□")) throw new Exception("Fill in the remaining boxes. Press Tab to select the next box.");
                Output=evaluate(false);
                DialogResult=DialogResult.OK;
            } catch(Exception ex) {Warn(ex);}
        }
        void Preview() {
            try {
                ReadInput();
                if(input.Text.Trim()=="") {math.ShowTree(null);preview.Text="—"; return;}
                var result=evaluate(true);
                math.ShowTree(result);
                var item=result.fields.First(f=>f.id==field.id);
                var issue=result.problems.FirstOrDefault(p=>p.controlId==field.id);
                preview.Text=input.Text.Contains("□")?"Fill in the boxes. Press Tab to move between them.":
                    item.display+(issue==null?"":"    "+issue.message);
            } catch(Exception ex) {math.ShowTree(null);preview.Text=ex.Message;}
        }
        void Insert(string text) {
            debounce.Stop();
            int start=input.SelectionStart;
            var selected=input.SelectedText;
            int slot=text.IndexOf('□');
            if(slot>=0 && selected.Length>0 && selected!="□")
                text=text.Remove(slot,1).Insert(slot,selected);
            input.SelectedText=text;
            input.Focus();
            slot=text.IndexOf('□');
            if(slot>=0) input.Select(start+slot,1);
            else input.Select(start+text.Length,0);
            debounce.Stop();
            Preview();
        }
        protected override bool ProcessCmdKey(ref Message msg,Keys keys) {
            if(input.Focused && field.calc && keys==Keys.Tab && input.Text.Contains("□")) {
                int pos=input.Text.IndexOf('□',input.SelectionStart+input.SelectionLength);
                input.Select(pos<0?input.Text.IndexOf('□'):pos,1);return true;
            }
            return base.ProcessCmdKey(ref msg,keys);
        }
        ComboBox Pick(int x,int y,int width,string label) {
            return Place(new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,AccessibleName=label},x,y,width,28);
        }
        internal Func<Editor,string> PickReferences;
        void PickFromWord() {
            if(PickReferences==null) return;
            int start=input.SelectionStart,length=input.SelectionLength;
            string names=null;
            try { names=PickReferences(this); }
            catch(Exception ex) { Warn(ex); }
            Activate();
            input.Focus();
            input.Select(start,length);
            if(String.IsNullOrEmpty(names)) return;
            if(input.TextLength-length+names.Length>input.MaxLength) {
                Notice.Info(this,"Formula","The selected references would exceed 4096 characters.");
                return;
            }
            Insert(names);
        }
        void BuildFormula(List<Field> fields) {
            Caption("Variables and named results",336,14,312);
            var names=Pick(336,38,160,"References");
            foreach(var f in fields.Where(x=>x.id!=field.id && !String.IsNullOrEmpty(x.name))) names.Items.Add(f.name);
            if(names.Items.Count>0) names.SelectedIndex=0;
            ActionButton("Insert",502,37,67,()=>Insert(names.Text)).Enabled=names.Items.Count>0;
            var pick=ActionButton("Pick",575,37,73,PickFromWord);
            pick.Enabled=names.Items.Count>0;
            pick.TextImageRelation=TextImageRelation.ImageBeforeText;
            var icon=new Bitmap(16,16);
            using(var g=Graphics.FromImage(icon)) {
                g.DrawRectangle(SystemPens.ControlText,1,2,12,11);
                g.DrawLine(SystemPens.ControlText,1,6,13,6);
                g.DrawLine(SystemPens.ControlText,5,2,5,13);
                g.FillRectangle(SystemBrushes.Highlight,6,7,7,6);
            }
            pick.Image=icon;
            pick.Disposed+=delegate { icon.Dispose(); };
            tips.SetToolTip(pick,"Pick variables and named calculations from the document.");
            math=Place(new Equation(input){BackColor=SystemColors.Window},18,193,630,109);
            Caption("Click a term to select it. Tab moves between template boxes.",18,310,630);
            input.KeyPress+=(sender,e)=>{
                if(e.KeyChar!='/' && e.KeyChar!='^') return;
                int pos=input.SelectionStart;
                if(pos==0 || input.SelectionLength>0 || input.Text.Substring(0,pos).Count(ch=>ch=='"')%2!=0) return;
                if(pos==input.Text.Length && (Char.IsLetterOrDigit(input.Text[pos-1]) || input.Text[pos-1]==')')) {
                    e.Handled=true;
                    Insert(e.KeyChar+"□");
                }
            };
            string[] labels={"½","xⁿ","√","ⁿ√","|x|","( )","Σ","∫","d/dx","×","÷","+","−","%","π"};
            string[] templates={"(□)/(□)","(□)^(□)","SQRT(□)","ROOT(□, □)","ABS(□)","(□)","SIGMA(i, □, □, □)","INTEGRAL(x, □, □, □)","DERIVATIVE(x, □)","*","/","+","-","%","PI()"};
            int left=18;
            for(int i=0;i<templates.Length;i++) {
                string template=templates[i];
                int width=labels[i]=="d/dx"?56:38;
                var b=ActionButton(labels[i],left,336,width,()=>Insert(template));
                left+=width+3;
                tips.SetToolTip(b,template);
            }
            var catalog=Engine.Catalog;
            var group=Pick(18,384,154,"Function category");
            var function=Pick(182,384,336,"Function signature");
            var description=Caption("",18,419,630);
            FunctionInfo[] choices=null;
            function.SelectedIndexChanged+=delegate {
                if(function.SelectedIndex>=0) description.Text=choices[function.SelectedIndex].description;
            };
            group.SelectedIndexChanged+=delegate {
                choices=catalog.Where(fn=>fn.group==group.Text).ToArray();
                function.Items.Clear();
                foreach(var fn in choices) function.Items.Add(fn.signature);
                function.SelectedIndex=0;
            };
            foreach(var category in catalog.Select(fn=>fn.group).Distinct()) group.Items.Add(category);
            group.SelectedIndex=0;
            ActionButton("Insert function",528,382,120,()=>{
                var fn=choices[function.SelectedIndex];
                Insert(fn.name+"("+String.Join(", ",Enumerable.Repeat("□",fn.minArgs))+")");
            });
            Caption("Decimals",18,451,112);
            var decimals=Pick(18,474,116,"Decimals");
            decimals.Items.Add("General");
            for(int i=0;i<=20;i++) decimals.Items.Add(i.ToString());
            decimals.SelectedIndex=Math.Min(21,Math.Max(0,(field.format.decimals??-1)+1));
            decimals.SelectedIndexChanged+=delegate {debounce.Stop(); Preview();};
            Caption("Prefix",154,451,237);
            var prefix=Input(new TextBox{Text=field.format.prefix,AccessibleName="Prefix"},154,474,237,25);
            Caption("Suffix",411,451,237);
            var suffix=Input(new TextBox{Text=field.format.suffix,AccessibleName="Suffix"},411,474,237,25);
            var thousands=Place(new CheckBox{Text="Thousands separator",Checked=field.format.thousands},18,512,218,26);
            var percent=Place(new CheckBox{Text="Percentage",Checked=field.format.percent},245,512,160,26);
            readFormat=delegate{
                // Preserve existing documents' date metadata without displaying a date selector.
                field.format.decimals=decimals.SelectedIndex==0?(int?)null:decimals.SelectedIndex-1;
                field.format.prefix=prefix.Text; field.format.suffix=suffix.Text;
                field.format.percent=percent.Checked; field.format.thousands=thousands.Checked;
            };
        }
        protected override void Dispose(bool disposing) {
            if(disposing) {debounce.Dispose();tips.Dispose();}
            base.Dispose(disposing);
        }
    }
}
