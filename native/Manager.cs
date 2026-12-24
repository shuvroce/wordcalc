using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;
using Word=Microsoft.Office.Interop.Word;

namespace WordCalc {
    internal class WindowOwner : IWin32Window {
        public IntPtr Handle { get; private set; }
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        internal static extern bool SetForegroundWindow(IntPtr hwnd);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        internal static extern IntPtr GetForegroundWindow();
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        static extern IntPtr SetActiveWindow(IntPtr hwnd);
        internal static void RestoreFocus(Word.Window window,bool foreground) {
            try {
                var hwnd=new IntPtr(window.Hwnd);
                if(foreground) SetForegroundWindow(hwnd);
                SetActiveWindow(hwnd);
                window.Activate();
                window.SetFocus();
            } catch(System.Runtime.InteropServices.COMException) { /* Word window closed. */ }
        }
        public WindowOwner(int hwnd) {Handle=new IntPtr(hwnd);}
    }

    internal class Manager : Dialog {
        readonly Word.Document doc;
        internal bool Owns(Word.Document document) {return document==doc;}
        readonly DataGridView[] tables=new DataGridView[3];
        readonly TabControl tabs;
        readonly Button edit,goTo,delete;
        readonly Timer watch=new Timer {Interval=800};
        readonly Label notice;
        string snapshot;
        bool working;
        static readonly string[] names={"Variables","Calculations","Problems"};
        DataGridView Current {get{return tables[tabs.SelectedIndex];}}
        string Selected {get{return Current.CurrentRow==null?null:Current.CurrentRow.Tag as string;}}
        internal Manager(Word.Document document) : base("Manage Fields",714,393) {
            doc=document;
            Text="Manage Fields - "+doc.Name;
            tabs=Place(new TabControl{AccessibleName="Fields"},12,12,690,327);
            for(int i=0;i<3;i++) {
                int index=i;
                var page=new TabPage(names[i]){Padding=new Padding(6),UseVisualStyleBackColor=true};
                tabs.TabPages.Add(page);
                var grid=new DataGridView {
                    AllowUserToAddRows=false,AllowUserToDeleteRows=false,AllowUserToResizeRows=false,
                    AutoSizeColumnsMode=DataGridViewAutoSizeColumnsMode.Fill,SelectionMode=DataGridViewSelectionMode.FullRowSelect,
                    RowHeadersVisible=false,MultiSelect=false,BorderStyle=BorderStyle.Fixed3D,ReadOnly=i!=0,
                    EditMode=DataGridViewEditMode.EditOnKeystrokeOrF2,AccessibleName=names[i],
                    Dock=DockStyle.Fill,BackgroundColor=SystemColors.Window,ColumnHeadersHeightSizeMode=DataGridViewColumnHeadersHeightSizeMode.AutoSize
                };
                // DataGridView uses the native text renderer. Keep headers and cells on the dialog font.
                grid.DefaultCellStyle.Font=Font;
                grid.ColumnHeadersDefaultCellStyle.Font=Font;
                tables[i]=grid;
                page.Controls.Add(grid);
                var labels=i==0?new[]{"Variable","Value","Type"}:
                    i==1?new[]{"Name","Formula","Result","Format"}:new[]{"Field","Problem"};
                foreach(string label in labels) {
                    int col=grid.Columns.Add(label,label);
                    grid.Columns[col].SortMode=DataGridViewColumnSortMode.NotSortable;
                    grid.Columns[col].ReadOnly=i!=0 || col!=1;
                    if(col==1) grid.Columns[col].FillWeight=220;
                }
                grid.CellDoubleClick+=(s,e)=>{
                    if(e.RowIndex<0) return;
                    if(index==0 && e.ColumnIndex==1) grid.BeginEdit(true);
                    else EditSelected();
                };
            }
            tables[0].CellEndEdit+=(s,e)=>{
                if(working || e.RowIndex<0) return;
                var row=tables[0].Rows[e.RowIndex];
                string id=(string)row.Tag, value=Convert.ToString(row.Cells[1].Value);
                Run(data=>{data.SetValue(id,value);return "Value updated.";},false);
                BeginInvoke(new Action(()=>RefreshFields()));
            };
            notice=Caption("",12,350,393);
            notice.Height=36;
            edit=ActionButton("Edit",420,350,88,EditSelected);
            goTo=ActionButton("Go to",517,350,88,()=>Run(data=>{
                data.Reveal(RequireId()); doc.Activate(); return "";
            },false));
            delete=ActionButton("Delete",614,350,88,Remove);
            tabs.SelectedIndexChanged+=delegate {EnableActions();};
            foreach(var grid in tables) grid.CurrentCellChanged+=delegate {EnableActions();};
            Shown+=delegate { RefreshFields(null,false);watch.Start(); };
            watch.Tick+=delegate {
                if(working || !Enabled || Current.IsCurrentCellInEditMode || !Visible || WindowState==FormWindowState.Minimized) return;
                try {
                    if(doc.Application.ActiveDocument!=doc) {Close();return;}
                    if(doc.ReadOnly || doc.ProtectionType!=Word.WdProtectionType.wdNoProtection) { Close();return; }
                    var data=new DocumentData(doc);
                    if(data.Snapshot()!=snapshot) RefreshFields(data,true);
                } catch(Exception ex) {notice.Text=ex.Message;}
            };
        }
        protected override void OnFormClosing(FormClosingEventArgs e) {
            base.OnFormClosing(e);
            if(e.Cancel || e.CloseReason!=CloseReason.UserClosing || !Visible) return;
            watch.Stop();
            // Transfer activation while the dialog still owns its window handle.
            // Destroying the active modeless form first can leave Word without a caret.
            try {
                if(doc.Application.ActiveDocument==doc)
                    WindowOwner.RestoreFocus(doc.Application.ActiveWindow,WindowOwner.GetForegroundWindow()==Handle);
            } catch(System.Runtime.InteropServices.COMException) { /* Document has closed. */ }
        }
        protected override bool ProcessCmdKey(ref Message msg,Keys keys) {
            if(keys==Keys.Escape && !Current.IsCurrentCellInEditMode) {Close();return true;}
            return base.ProcessCmdKey(ref msg,keys);
        }
        void EnableActions() {
            if(!working && !IsDisposed && !Disposing && tabs.SelectedIndex>=0)
                edit.Enabled=goTo.Enabled=delete.Enabled=Selected!=null;
        }
        void Run(Func<DocumentData,string> action,bool refresh=true) {
            if(working) return;
            working=true;
            try {
                if(doc.Application.ActiveDocument!=doc || doc.ReadOnly || doc.ProtectionType!=Word.WdProtectionType.wdNoProtection)
                    throw new Exception("Activate the editable document for this window.");
                var message=action(new DocumentData(doc));
                if(refresh) Populate();
                notice.Text=message;
            } catch(Exception ex) {notice.Text=ex.Message;}
            finally {working=false; EnableActions();}
        }
        void RefreshFields(DocumentData source=null,bool update=true) {
            if(working) return;
            working=true;
            try { Populate(source,update); }
            catch(Exception ex) {notice.Text=ex.Message;}
            finally {working=false; EnableActions();}
        }
        void Populate(DocumentData source=null,bool update=true) {
            var data=source??new DocumentData(doc);
            var result=update?data.Calculate(false):data.Inspect();
            var selected=Selected;
            foreach(var table in tables) table.Rows.Clear();
            foreach(var f in result.fields) {
                if(f.calc) {
                    string format=f.format.date??(f.format.decimals.HasValue?f.format.decimals+" decimals":"General");
                    if(f.format.percent) format+=" %";
                    if(f.format.thousands) format+=" grouped";
                    Add(1,f.id,f.name,"="+f.expression,f.display,f.format.prefix+format+f.format.suffix);
                } else Add(0,f.id,f.name,f.text,f.value is bool?"Boolean":f.value is string?"Text":"Number");
            }
            foreach(var p in result.problems) Add(2,p.controlId,p.label,p.message);
            for(int i=0;i<3;i++) tabs.TabPages[i].Text=names[i]+" ("+tables[i].Rows.Count+")";
            foreach(DataGridViewRow row in Current.Rows)
                if(selected!=null && (string)row.Tag==selected) {Current.CurrentCell=row.Cells[0];break;}
            snapshot=update?new DocumentData(doc).Snapshot():data.Snapshot();
            notice.Text="";
        }
        void Add(int index,string id,params object[] values) {
            var grid=tables[index];
            grid.Rows[grid.Rows.Add(values)].Tag=id;
        }
        string RequireId() {
            if(Selected==null) throw new Exception("Select a field first.");
            return Selected;
        }
        void EditSelected() {
            Word.Window window=null;
            bool saved=false,foreground=false;
            Run(data=>{
                window=doc.Application.ActiveWindow;
                saved=data.Edit(data.Find(RequireId()),this,out foreground);
                return "";
            });
            // Let the grid finish processing the click and refreshing its rows first.
            if(saved && !IsDisposed) BeginInvoke(new Action(()=>{
                if(!Visible || IsDisposed) return;
                WindowOwner.RestoreFocus(window,foreground || WindowOwner.GetForegroundWindow()==Handle);
            }));
        }
        void Remove() {
            string id=Selected;
            if(id==null) return;
            if(!Notice.Confirm(this,"Delete Field","Delete this field and its text from the document?","Delete")) return;
            Run(data=>{data.Remove(data.Find(id),false);return "";});
        }
        protected override void Dispose(bool disposing) {
            if(disposing) watch.Dispose();
            base.Dispose(disposing);
        }
    }

    internal class FlattenDialog : Dialog {
        readonly CheckBox variables;
        public bool IncludeVariables {get{return variables.Checked;}}
        public FlattenDialog() : base("Flatten to plain text",432,136) {
            var warning=Caption("Calculations will become plain text. Save a copy first. You cannot undo this after closing the document.",14,14,404);
            warning.Height=warning.GetPreferredSize(new Size(warning.Width,0)).Height;
            variables=Place(new CheckBox{Text="Also convert variables to plain text"},14,warning.Bottom+8,404,24);
            int buttons=variables.Bottom+12;
            ClientSize=new Size(ClientSize.Width,buttons+26+14);
            AcceptButton=Cancel(222,buttons);
            ActionButton("Flatten",324,buttons,94,()=>DialogResult=DialogResult.OK);
        }
    }
}
