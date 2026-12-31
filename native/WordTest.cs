using System;
using System.IO;
using System.Drawing;
using System.Linq;
using System.Collections.Generic;
using System.Windows.Forms;
using Word = Microsoft.Office.Interop.Word;

namespace WordCalc {
    class WordTest {
        static void CheckFieldBoxes(Word.Document doc,params string[] names) {
            if(doc.ContentControls.Count!=names.Length) throw new Exception("Unexpected field count.");
            for(int i=0;i<names.Length;i++) {
                var field=doc.ContentControls[i+1];
                if(field.Appearance!=Word.WdContentControlAppearance.wdContentControlBoundingBox || (field.Title??"")!=names[i])
                    throw new Exception("Expected field title '"+names[i]+"', got '"+field.Title+"'.");
            }
        }
        static void Render(System.Windows.Forms.Form form,string file) {
            using(form) {
                form.StartPosition=System.Windows.Forms.FormStartPosition.Manual;
                form.Location=new System.Drawing.Point(-15000,-15000);
                form.Show();
                System.Windows.Forms.Application.DoEvents();
                if(form.Controls.OfType<Label>().Any(c=>c.UseCompatibleTextRendering) ||
                   form.Controls.OfType<ButtonBase>().Any(c=>c.UseCompatibleTextRendering))
                    throw new Exception("Expected GDI text rendering in "+form.Text);
                using(var image=new System.Drawing.Bitmap(form.Width,form.Height)) {
                    form.DrawToBitmap(image,new System.Drawing.Rectangle(0,0,image.Width,image.Height));
                    image.Save(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,file));
                    if(form.Controls.OfType<Equation>().Any()) CheckResultBorder(form,image);
                }
                var inputs=form.Controls.OfType<Dialog.InputFrame>().SelectMany(frame=>frame.Controls.OfType<TextBox>());
                if(form is Editor && form.Controls.OfType<Equation>().Any()) {
                    var formula=inputs.Single(c=>c.AccessibleName=="Formula");
                    var result=inputs.Single(c=>c.AccessibleName=="Result");
                    var name=inputs.Single(c=>c.AccessibleName=="Name");
                    var references=form.Controls.OfType<ComboBox>().Single(c=>c.AccessibleName=="References");
                    if(name.Parent.Top!=references.Top || name.Parent.Right>=references.Left || name.Parent.Bottom>=result.Parent.Top || result.Width!=formula.Width)
                        throw new Exception("Calculation layout changed.");
                    if(!result.ReadOnly || result.Parent.Bottom>=formula.Parent.Top || result.Text!="18")
                        throw new Exception("Result field is missing, misplaced, or wrong: "+result.Text);
                    var decimals=form.Controls.OfType<ComboBox>().Single(c=>c.AccessibleName=="Decimals");
                    if(decimals.Text!="2") throw new Exception("Default decimals");
                    var originalFormula=formula.Text;
                    formula.Text="1/8";
                    decimals.SelectedIndex=2;
                    if(result.Text!="0.1") throw new Exception("Immediate decimals: "+result.Text);
                    decimals.SelectedIndex=3;
                    if(result.Text!="0.13") throw new Exception("Two decimals");
                    formula.Text=originalFormula;
                    decimals.SelectedIndex=0;
                    if(result.Text!="18") throw new Exception("Immediate General format");
                    if(form.Controls.OfType<ComboBox>().Any(c=>c.AccessibleName=="Date format"))
                        throw new Exception("The date picker should have been removed.");
                    if(!SystemInformation.HighContrast && Application.RenderWithVisualStyles) {
                        var frame=name.Parent;
                        using(var a=new System.Drawing.Bitmap(frame.Width,frame.Height))
                        using(var b=new System.Drawing.Bitmap(references.Width,references.Height)) {
                            frame.DrawToBitmap(a,frame.ClientRectangle);
                            references.DrawToBitmap(b,references.ClientRectangle);
                            CheckShade(a.GetPixel(20,0),b.GetPixel(20,0));
                            CheckShade(a.GetPixel(0,10),b.GetPixel(0,10));
                            CheckShade(a.GetPixel(20,a.Height-1),b.GetPixel(20,b.Height-1));
                        }
                    }
                    if(inputs.Any(c=>c.BorderStyle!=BorderStyle.None))
                        throw new Exception("Input draws an extra border.");
                    if(form.Controls.OfType<CheckBox>().Any(c=>c.Text=="Visual math") || !form.Controls.OfType<Equation>().Single().Visible) throw new Exception("Expected a single visual editor.");
                    var buttons=form.Controls.OfType<Button>();
                    formula.SelectAll();
                    buttons.Single(c=>c.Text=="√").PerformClick();
                    if(!formula.Text.StartsWith("SQRT((SIGMA(")) throw new Exception("Math template");
                    formula.SelectAll();
                    buttons.Single(c=>c.Text=="½").PerformClick();
                    if(!formula.Text.Contains("/")) throw new Exception("Fraction template");
                    var category=form.Controls.OfType<ComboBox>().Single(c=>c.AccessibleName=="Function category");
                    category.SelectedItem="Calculus";
                    formula.Clear();
                    buttons.Single(c=>c.Text=="Insert function").PerformClick();
                    if(!formula.Text.StartsWith("SIGMA(")) throw new Exception("Function palette");
                    formula.Text="CountA*3";
                    var wait=System.Diagnostics.Stopwatch.StartNew();
                    while(result.Text!="33" && wait.ElapsedMilliseconds<2000) {
                        Application.DoEvents();
                        System.Threading.Thread.Sleep(10);
                    }
                    if(result.Text!="33") throw new Exception("The live result did not refresh.");
                    form.AcceptButton.PerformClick();
                    if(((Editor)form).Output.fields.Last().display!="33") throw new Exception("Dialog commit");
                } else if(form is Editor) {
                    var name=inputs.Single(c=>c.AccessibleName=="Name");
                    var value=inputs.Single(c=>c.AccessibleName=="Value");
                    if(name.Parent.Left!=value.Parent.Left || name.Width!=value.Width || name.Parent.Bottom>=value.Parent.Top)
                        throw new Exception("Variable layout changed.");
                } else if(form is Manager) {
                    var tabs=form.Controls.OfType<TabControl>().Single();
                    if(tabs.TabCount!=3 || !form.Controls.OfType<Button>().Select(b=>b.Text).SequenceEqual(new[]{"Edit","Go to","Delete"}))
                        throw new Exception("Unexpected Manage Fields controls");
                    var grid=tabs.SelectedTab.Controls.OfType<DataGridView>().Single();
                    if(!form.Font.Equals(grid.DefaultCellStyle.Font) || !form.Font.Equals(grid.ColumnHeadersDefaultCellStyle.Font))
                        throw new Exception("Manager text differs from the native dialog font.");
                    if(grid.Rows.Count!=1) throw new Exception("Missing variable");
                    grid.CurrentCell=grid.Rows[0].Cells[1];
                    grid.BeginEdit(true);
                    ((TextBox)grid.EditingControl).Text="12";
                    grid.EndEdit();
                    Application.DoEvents();
                    tabs.SelectedIndex=1;
                    grid=tabs.SelectedTab.Controls.OfType<DataGridView>().Single();
                    if(Convert.ToString(grid.Rows[0].Cells[2].Value)!="96") throw new Exception("Inline edits");
                    tabs.SelectedIndex=2;
                    if(tabs.SelectedTab.Controls.OfType<DataGridView>().Single().Rows.Count!=0 || form.Controls.OfType<Button>().Any(b=>b.Enabled)) throw new Exception("Problem count");
                }
                form.Close();
            }
        }
        static void CheckShade(Color input,Color dropdown) {
            int delta=dropdown.R-input.R;
            if(delta<6 || delta>10) throw new Exception("Unexpected border contrast: "+delta);
        }
        static void CheckResultBorder(Form form,Bitmap image) {
            var label=form.Controls.OfType<Label>().Single(c=>c.Text=="Result");
            var frame=form.Controls.OfType<Dialog.InputFrame>().Single(c=>c.Controls[0].AccessibleName=="Result");
            if(label.Bottom>=frame.Top) throw new Exception("Result label overlaps frame.");
            var point=frame.PointToScreen(Point.Empty);
            int x=point.X-form.Left, y=point.Y-form.Top;
            Color edge=image.GetPixel(x+frame.Width/2,y);
            for(int i=4;i<frame.Width-4;i++)
                if(image.GetPixel(x+i,y)!=edge) throw new Exception("Result frame is interrupted.");
        }
        static void CheckScaling(DocumentData data,int percent) {
            var f=new Field{id="new",calc=true,expression="(SIGMA(i,1,3,i^2) / SQRT(4) + CountA) * EXP(0)"};
            using(var form=new Editor(f,data.Inspect().fields,preview=>data.Prepare(f,null,preview))) {
                form.StartPosition=FormStartPosition.Manual;
                form.Location=new Point(-15000,-15000);
                form.Show();
                Application.DoEvents();
                float factor=666f/form.ClientSize.Width*percent/100;
                form.AutoScaleMode=AutoScaleMode.None;
                form.Scale(new SizeF(factor,factor));
                using(var font=new Font(form.Font.FontFamily,form.Font.Size*factor)) {
                    form.Font=font;
                    Application.DoEvents();
                    var eq=form.Controls.OfType<Equation>().Single();
                    using(var image=new Bitmap(form.Width,form.Height)) {
                        form.DrawToBitmap(image,new Rectangle(Point.Empty,image.Size));
                        CheckResultBorder(form,image);
                        if(eq.AutoScrollMinSize.Height>eq.Height)
                            throw new Exception("Sample formula overflows at "+percent+"%.");
                        image.Save(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"editor-"+percent+".png"));
                    }
                    form.Close();
                }
            }
        }
        static void DrawDialogs(Word.Document doc) {
            var data=new DocumentData(doc);
            var f=new Field{id="new",calc=true,expression="(SIGMA(i,1,3,i^2) / SQRT(4) + CountA) * EXP(0)"};
            Render(new Editor(f,data.Inspect().fields,preview=>data.Prepare(f,null,preview)),"editor.png");
            foreach(int scale in new[]{100,125,150}) CheckScaling(data,scale);
            Render(new Manager(doc),"manager.png");
            Render(new FlattenDialog(),"flatten.png");
            Render(new Notice("Repair Document",new DocumentData(doc).Repair(),null),"repair.png");
            Render(new Editor(new Field{id="new"},data.Inspect().fields,preview=>null),"variable.png");
        }
        static void CloseTestDocument(Word.Document doc) {
            var timeout=System.Diagnostics.Stopwatch.StartNew();
            while(true) {
                try {
                    if(doc.Application.BackgroundSavingStatus==0) {
                        ((Word._Document)doc).Close(false);
                        return;
                    }
                } catch(System.Runtime.InteropServices.COMException ex) {
                    if(ex.ErrorCode!=unchecked((int)0x80010001)) throw;
                }
                if(timeout.ElapsedMilliseconds>5000) throw new TimeoutException("Word did not finish saving.");
                Application.DoEvents();
                System.Threading.Thread.Sleep(50);
            }
        }
        static void CheckCalculationCopies(Word.Application app) {
            var source=app.Documents.Add();
            try {
                source.Content.Text="Start    End";
                foreach(var name in new[]{"Gross","Net"}) {
                    int end=source.Content.End-1;
                    source.Range(end,end).Select();
                    var data=new DocumentData(source);
                    var field=new Field{id="new",calc=true,name=name,expression="12345/10",
                        format=new Format{decimals=name=="Gross"?1:4,thousands=true,prefix="$",suffix=" USD"}};
                    data.Commit(data.Prepare(field,null),field,false);
                    source.Range(source.Content.End-1,source.Content.End-1).InsertAfter("  ");
                }
                var original=source.ContentControls[2];
                var range=source.Range(original.Range.Start-1,original.Range.End+1);
                source.Range(0,0).FormattedText=range.FormattedText;
                var pasted=source.ContentControls[1];
                var dataAfterPaste=new DocumentData(source);
                var preview=dataAfterPaste.Inspect().fields[0];
                if(preview.name!="2__Net" || preview.format.decimals!=4) throw new Exception("Copy preview lost metadata.");
                var net=dataAfterPaste.Find(original.ID);
                var edited=net.Copy();
                edited.format.decimals=0;
                var editPreview=dataAfterPaste.Prepare(edited,net,true);
                if(editPreview.fields[0].format.decimals!=4 || editPreview.fields[2].format.decimals!=0)
                    throw new Exception("Original and copied formats were not independent.");
                dataAfterPaste.Calculate(false);
                CheckFieldBoxes(source,"2__Net","Gross","Net");
                if(pasted.Range.Text!="$1,234.5 USD") throw new Exception("Paste before original: "+pasted.Range.Text);
                var target=app.Documents.Add();
                try {
                    target.Range(0,0).FormattedText=source.Range(original.Range.Start-1,original.Range.End+1).FormattedText;
                    var result=new DocumentData(target).Calculate(false).fields.Single();
                    if(result.name!="Net" || result.format.decimals!=4 || result.display!="$1,234.5 USD")
                        throw new Exception("Cross-document copy: "+result.name+" "+result.display);
                    CheckFieldBoxes(target,"Net");
                    // A 1.9.8 portable tag without the corresponding document variable.
                    var oldField=target.ContentControls[1];
                    target.Variables["WordCalc_"+oldField.ID].Delete();
                    oldField.Tag="wc3:c:{\"name\":\"Net\",\"expression\":\"1/8\",\"format\":{\"decimals\":null,\"thousands\":false,\"percent\":false,\"prefix\":\"€\",\"suffix\":\"\",\"date\":null}}";
                    var recovered=new DocumentData(target).Calculate(false).fields.Single();
                    if(recovered.name!="Net" || recovered.format.decimals!=null || recovered.display!="€0.125")
                        throw new Exception("Existing portable field did not survive migration.");
                } finally { CloseTestDocument(target); }
                // Simulate an earlier build's formula-only tag before migration.
                var old=source.ContentControls.Add(Word.WdContentControlType.wdContentControlText,source.Range(0,0));
                old.Tag="wc2:c:12345/10"; old.Title="Net";
                var migrated=new DocumentData(source).Calculate(false).fields[0];
                if(migrated.name!="3__Net" || migrated.format.decimals!=4) throw new Exception("Legacy paste recovery.");
                Console.WriteLine("Named calculation copies and decimal formats passed.");
            } finally { CloseTestDocument(source); }
        }
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        static extern bool GetGUIThreadInfo(uint thread,ref GuiInfo info);
        [System.Runtime.InteropServices.DllImport("user32.dll")]
        static extern uint GetWindowThreadProcessId(IntPtr window,IntPtr process);
        [System.Runtime.InteropServices.DllImport("user32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]
        static extern int GetClassName(IntPtr window,System.Text.StringBuilder name,int length);
        struct GuiInfo {
            public int size,flags;
            public IntPtr active,focus,capture,menu,move,caret;
            public Rectangle rect;
        }
        static string FocusClass(int hwnd) {
            var info=new GuiInfo{size=System.Runtime.InteropServices.Marshal.SizeOf(typeof(GuiInfo))};
            GetGUIThreadInfo(GetWindowThreadProcessId(new IntPtr(hwnd),IntPtr.Zero),ref info);
            var name=new System.Text.StringBuilder(64);
            GetClassName(info.focus,name,64);
            return name.ToString();
        }
        static void InsertSelection(Word.Document doc,bool calc,string expected,string replacement,bool cancel=false) {
            string actual=null;
            using(var timer=new Timer{Interval=150}) {
                timer.Tick+=delegate {
                    var editor=Application.OpenForms.OfType<Editor>().FirstOrDefault();
                    if(editor==null) return;
                    timer.Stop();
                    var inputs=editor.Controls.OfType<Dialog.InputFrame>().SelectMany(frame=>frame.Controls.OfType<TextBox>());
                    var box=inputs.Single(t=>t.AccessibleName==(calc?"Formula":"Value"));
                    actual=box.Text;
                    if(cancel || actual!=expected) { editor.CancelButton.PerformClick(); return; }
                    if(!calc) inputs.Single(t=>t.AccessibleName=="Name").Text="Units";
                    box.Text=replacement;
                    editor.AcceptButton.PerformClick();
                };
                timer.Start();
                DocumentData.Insert(doc,calc);
            }
            if(actual!=expected) throw new Exception("Expected selection "+expected+" got "+actual);
        }
        static void CheckSelection(Word.Application app) {
            var doc=app.Documents.Add();
            try {
                doc.Content.Text="Before two words after 2+3.";
                doc.Range(7,17).Select();
                InsertSelection(doc,false,"two words","",true);
                if(doc.Content.Text!="Before two words after 2+3.\r" || doc.ContentControls.Count!=0 ||
                   app.Selection.Start!=7 || app.Selection.End!=17) throw new Exception("Cancel changed selection");
                InsertSelection(doc,false,"two words","7");
                if(doc.Content.Text!="Before 7 after 2+3.\r") throw new Exception("Variable replacement "+doc.Content.Text);
                var formula=doc.Content;
                if(!formula.Find.Execute(FindText:"2+3",MatchWildcards:false,Wrap:Word.WdFindWrap.wdFindStop)) throw new Exception("Find selection");
                formula.Select();
                InsertSelection(doc,true,"2+3","Units*2");
                if(doc.Content.Text!="Before 7 after 14.\r") throw new Exception("Calculation replacement "+doc.Content.Text);
                var table=doc.Tables.Add(doc.Range(doc.Content.End-1,doc.Content.End-1),1,2);
                table.Cell(1,1).Range.Text="12.50";
                table.Cell(1,2).Range.Text="Keep";
                table.Cell(1,1).Range.Select();
                InsertSelection(doc,true,"12.50","12.50");
                if(table.Cell(1,1).Range.Text.TrimEnd('\r','\a')!="12.5" ||
                   table.Cell(1,1).Range.ContentControls.Count!=1 || table.Cell(1,2).Range.Text!="Keep\r\a")
                    throw new Exception("Table selection replacement "+DocumentData.Json.Serialize(new[]{table.Cell(1,1).Range.Text,table.Cell(1,2).Range.Text,doc.Content.Text}));
                table.Cell(1,2).Range.Text="";
                table.Cell(1,2).Select();
                InsertSelection(doc,true,"","4+5");
                if(table.Cell(1,2).Range.ContentControls[1].Range.Text!="9") throw new Exception("Empty cell insertion");
                var rows=doc.Tables.Add(doc.Range(0,0),2,2);
                rows.Cell(1,2).Range.Text="abc";
                foreach(int row in new[]{1,2}) {
                    int mark=rows.Cell(row,2).Range.End;
                    doc.Range(mark,mark).Select();
                    if(!app.Selection.Range.IsEndOfRowMark) throw new Exception("Expected row marker");
                    InsertSelection(doc,true,"","",true);
                    if(app.Selection.Start!=mark) throw new Exception("Cancel moved row cursor");
                    InsertSelection(doc,true,"","6*7");
                    string expected=row==1?"abc42":"42";
                    if(rows.Cell(row,2).Range.Text.TrimEnd('\r','\a')!=expected || rows.Rows.Count!=2 ||
                        rows.Cell(row,1).Range.Text!="\r\a") throw new Exception("Row-end insertion failed: "+row+" "+rows.Rows.Count+" "+DocumentData.Json.Serialize(rows.Range.Text));
                }
                Console.WriteLine("Row ends, selected text, cancellation and table replacement passed.");
            } finally { CloseTestDocument(doc); }
        }
        static void CheckCancelFocus(Word.Document doc) {
            var app=doc.Application;
            doc.Content.Text="before after";
            app.Visible=true;
            var window=app.ActiveWindow;
            WindowOwner.SetForegroundWindow(new IntPtr(window.Hwnd));
            window.Activate();
            window.SetFocus();
            foreach(bool calc in new[]{false,true})
            foreach(string action in new[]{"Escape","Close","Cancel"}) {
                doc.Range(6,6).Select();
                bool foreground=false;
                using(var timer=new Timer{Interval=200}) {
                    timer.Tick+=delegate {
                        var dialog=Application.OpenForms.OfType<Editor>().FirstOrDefault();
                        if(dialog==null) return;
                        timer.Stop();
                        foreground=dialog.Handle==WindowOwner.GetForegroundWindow();
                        if(action=="Escape") {
                            var key=Message.Create(dialog.Handle,0x100,(IntPtr)Keys.Escape,IntPtr.Zero);
                            dialog.PreProcessMessage(ref key);
                        } else if(action=="Close") dialog.Close();
                        else dialog.CancelButton.PerformClick();
                        if(dialog.Visible && dialog.DialogResult==DialogResult.None) dialog.Close();
                    };
                    timer.Start();
                    DocumentData.Insert(doc,calc);
                }
                Application.DoEvents();
                System.Threading.Thread.Sleep(150);
                if(!foreground) Console.WriteLine("Background test: checking Word pane and selection only.");
                if(window.Selection.Start!=6 || window.Selection.End!=6 || doc.ContentControls.Count!=0 ||
                   (foreground && WindowOwner.GetForegroundWindow()!=new IntPtr(window.Hwnd)) || FocusClass(window.Hwnd)!="_WwG")
                    throw new Exception("Word focus or cursor lost after "+action);
                Console.WriteLine((calc?"Calculation":"Variable")+" "+action+" focus passed.");
            }
        }
        static void CheckManagerFocus(Word.Document doc) {
            var window=doc.Application.ActiveWindow;
            var data=new DocumentData(doc);
            var field=new Field{id="new",calc=true,expression="2+3"};
            data.Commit(data.Prepare(field,null),field,false);
            doc.Range(0,0).Select();
            data=new DocumentData(doc);
            var variable=new Field{id="new",name="Units",text="3"};
            data.Commit(data.Prepare(variable,null),variable,false);
            doc.Range(4,4).Select();
            using(var manager=new Manager(doc))
            using(var timer=new Timer{Interval=200}) {
                manager.Show(new WindowOwner(window.Hwnd));
                Application.DoEvents();
                var tabs=manager.Controls.OfType<TabControl>().Single();
                bool foreground=false,inputFocused=false;
                timer.Tick+=delegate {
                    var editor=Application.OpenForms.OfType<Editor>().FirstOrDefault();
                    if(editor==null) return;
                    timer.Stop();
                    foreground=WindowOwner.GetForegroundWindow()==editor.Handle;
                    var inputs=editor.Controls.OfType<Dialog.InputFrame>().SelectMany(c=>c.Controls.OfType<TextBox>());
                    bool calc=tabs.SelectedIndex==1;
                    inputFocused=inputs.Single(t=>t.AccessibleName==(calc?"Formula":"Value")).Focused;
                    inputs.Single(t=>t.AccessibleName==(calc?"Formula":"Value")).Text=calc?"Units*7":"6";
                    editor.AcceptButton.PerformClick();
                };
                for(int i=0;i<2;i++) {
                    tabs.SelectedIndex=i;
                    timer.Start();
                    manager.Controls.OfType<Button>().Single(b=>b.Text=="Edit").PerformClick();
                    Application.DoEvents();
                    var grid=tabs.SelectedTab.Controls.OfType<DataGridView>().Single();
                    if(!manager.Visible || !grid.ContainsFocus || tabs.SelectedIndex!=i ||
                       doc.ContentControls[i+1].Range.Text!=(i==0?"6":"42") ||
                       (foreground && WindowOwner.GetForegroundWindow()!=manager.Handle))
                        throw new Exception("Manage Fields lost focus or result on tab "+i+" focus "+FocusClass(window.Hwnd));
                    if(!inputFocused) throw new Exception("Value or Formula did not receive focus.");
                    Console.WriteLine("Manager tab "+i+" retained focus. Foreground check: "+foreground);
                }

                bool active=WindowOwner.GetForegroundWindow()==manager.Handle;
                Console.WriteLine("Before close: "+FocusClass(window.Hwnd)+" foreground "+active);
                manager.Close();
                Application.DoEvents();
                Console.WriteLine("After close: "+FocusClass(window.Hwnd));
                if(FocusClass(window.Hwnd)!="_WwG" || window.Selection.Start!=4 ||
                   (active && WindowOwner.GetForegroundWindow()!=new IntPtr(window.Hwnd)))
                    throw new Exception("Closing Manage Fields lost focus.");
            }
        }
        static bool Gesture(ReferencePicker picker,Point first,Point last) {
            bool visible=false;
            var guides=picker.OwnedForms.Single(f=>!(f is Dialog));
            foreach(string method in new[]{"OnMouseDown","OnMouseMove","OnMouseUp"}) {
                var p=picker.PointToClient(method=="OnMouseDown"?first:last);
                typeof(Control).GetMethod(method,System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Instance)
                    .Invoke(picker,new object[]{new MouseEventArgs(MouseButtons.Left,1,p.X,p.Y,0)});
                if(method=="OnMouseMove") {
                    using(var image=new Bitmap(guides.Width,guides.Height)) {
                        guides.DrawToBitmap(image,guides.ClientRectangle);
                        var a=guides.PointToClient(first);
                        int pixels=0;
                        for(int x=Math.Max(0,a.X-24);x<Math.Min(image.Width,a.X+24);x++)
                            for(int y=Math.Max(0,a.Y-24);y<Math.Min(image.Height,a.Y+24);y++)
                                if(image.GetPixel(x,y).ToArgb()==SystemColors.Highlight.ToArgb()) pixels++;
                        visible=pixels>0;
                    }
                }
            }
            return visible;
        }
        static void CheckPicker(Word.Document doc,bool cancel,bool insert=false) {
            doc.Application.Visible=true;
            doc.Application.ScreenRefresh();
            var points=new List<Point>();
            foreach(Word.ContentControl cc in doc.ContentControls) {
                int x,y,w,h;
                doc.ActiveWindow.GetPoint(out x,out y,out w,out h,cc.Range);
                points.Add(new Point(x+w/3,y+h/2));
            }
            doc.Range(0,0).Select();
            string actual=null;
            string one=doc.ContentControls[1].Title,two=doc.ContentControls[2].Title;
            bool valid=true;
            using(var timer=new Timer{Interval=250}) {
                timer.Tick+=delegate {
                    var editor=Application.OpenForms.OfType<Editor>().FirstOrDefault();
                    if(editor==null) return;
                    timer.Stop();
                    var box=editor.Controls.OfType<Dialog.InputFrame>().SelectMany(t=>t.Controls.OfType<TextBox>()).Single(t=>t.AccessibleName=="Formula");
                    var picker=Application.OpenForms.OfType<ReferencePicker>().FirstOrDefault();
                    if(picker==null) { editor.Close();return; }
                    valid &= picker.Enabled && picker.Visible && editor.Visible && !editor.Controls.OfType<Button>().Any(b=>b.Text=="Pick") && !picker.OwnedForms.OfType<Dialog>().Any();
                    box.Text="SUM(□)";
                    box.Select(4,1);
                    valid &= Gesture(picker,points[0],points[0]);
                    valid &= box.Text=="SUM("+one+")" && box.Focused;
                    editor.InsertReferences(two,true);
                    valid &= box.Text=="SUM("+one+", "+two+")";
                    box.SelectAll();
                    valid &= Gesture(picker,points[1],points[0]);
                    valid &= box.Text==one+", "+two;
                    box.SelectAll();
                    valid &= Gesture(picker,points[0],points[0]);
                    box.SelectedText="*";
                    valid &= Gesture(picker,points[1],points[1]);
                    actual=box.Text;
                    if(cancel) editor.CancelButton.PerformClick();
                    else if(insert) editor.AcceptButton.PerformClick();
                    else editor.Close();
                };
                timer.Start();
                DocumentData.Insert(doc,true);
            }
            if(insert) {
                if(doc.ContentControls.Count!=3 || doc.ContentControls[1].Range.Text!="294") throw new Exception("Insert after picking failed");
                Console.WriteLine("Saved picked calculation passed.");
                return;
            }
            if(!valid || actual!=one+"*"+two || doc.Application.Selection.Start!=0)
                throw new Exception("Direct reference insertion failed: "+actual+" valid="+valid);
            Console.WriteLine(cancel?"Picker cancellation passed.":"Direct click, append, reverse drag and original caret passed.");
        }
        static void CheckStatus(Word.Document doc) {
            var app=doc.Application;
            app.Visible=true;
            var window=doc.ActiveWindow;
            window.WindowState=Word.WdWindowState.wdWindowStateMaximize;
            doc.Content.Text="10 20 test";
            foreach(int p in new[]{3,0}) {
                var control=doc.ContentControls.Add(Word.WdContentControlType.wdContentControlText,doc.Range(p,p+2));
                control.Tag="wc2:v:x"+p;
            }
            doc.Content.Select();
            window.Activate();
            window.SetFocus();
            var hwnd=new IntPtr(window.Hwnd);
            WindowOwner.SetForegroundWindow(hwnd);
            Console.WriteLine("Settings command "+app.CommandBars.GetLabelMso("AddInManager"));
            foreach(int scale in new[]{100,125,150}) using(var preview=new SettingsDialog(new StatusPreferences())) {
                preview.StartPosition=FormStartPosition.Manual;
                preview.Location=new Point(-15000,-15000);
                preview.Show();
                preview.AutoScaleMode=AutoScaleMode.None;
                float factor=342f/preview.ClientSize.Width*scale/100;
                preview.Scale(new SizeF(factor,factor));
                using(var font=new Font(preview.Font.FontFamily,preview.Font.Size*factor)) {
                    preview.Font=font;
                    var pages=preview.Controls.OfType<TabControl>().Single();
                    for(int index=0;index<3;index++) {
                        pages.SelectedIndex=index;
                        Application.DoEvents();
                        using(var image=new Bitmap(preview.Width,preview.Height)) {
                            preview.DrawToBitmap(image,new Rectangle(Point.Empty,image.Size));
                            image.Save(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"settings-"+scale+"-"+index+".png"));
                        }
                    }
                    preview.Close();
                }
            }
            StatusPreferences.Key=Dialog.PositionKey+@"\Settings";
            var options=new StatusPreferences();
            if(!options.Enabled || options.Mask!=7) throw new Exception("Status defaults");
            using(var dialog=new SettingsDialog(options)) {
                dialog.Opacity=0;
                dialog.Show();
                var tabs=dialog.Controls.OfType<TabControl>().Single();
                if(tabs.SelectedIndex!=0 || String.Join(",",tabs.TabPages.Cast<TabPage>().Select(t=>t.Text))!="Settings,License,About")
                    throw new Exception("Settings tab order");
                foreach(var check in tabs.TabPages[0].Controls.OfType<CheckBox>()) {
                    if(check.UseCompatibleTextRendering) throw new Exception("Settings checkbox must use GDI");
                    check.Checked=true;
                }
                foreach(int i in new[]{1,2}) {
                    tabs.SelectedIndex=i;
                    var label=tabs.SelectedTab.Controls.OfType<Label>().Single();
                    if(label.UseCompatibleTextRendering || !label.Visible || !label.Text.Contains("Md. Akram Hossain") ||
                       !label.Text.Contains(i==1?"license terms":typeof(Addin).Assembly.GetName().Version.ToString(3)))
                        throw new Exception("Settings information missing");
                }
                dialog.AcceptButton.PerformClick();
                options.Save();
                if(new StatusPreferences().Mask!=63) throw new Exception("Status options");
            }
            options.Enabled=false;
            options.Save();
            if(new StatusPreferences().Enabled) throw new Exception("Hidden preference");
            options.Enabled=true;
            options.Mask=7;
            using(var summary=new SelectionSummary(doc,options,delegate {})) {
                for(int i=0;i<100;i++) {
                    Application.DoEvents();
                    System.Threading.Thread.Sleep(50);
                    var status=Application.OpenForms.OfType<StatusInfo>().FirstOrDefault();
                    if(status==null || !status.Visible) continue;
                    Console.WriteLine(status.Bounds+" "+status.Text);
                    if(status.Text!="Average: 15     Count: 2     Sum: 30") throw new Exception("Unexpected status text");
                    if(status.Height>28*status.Font.Size/12) throw new Exception("Overlay too tall");
                    options.Mask=63;
                    summary.Queue();
                    for(int j=0;j<40 && !status.Text.Contains("Subtraction: -10");j++) {
                        System.Threading.Thread.Sleep(50); Application.DoEvents();
                    }
                    if(!status.Text.Contains("Minimum: 10") || !status.Text.Contains("Maximum: 20") || !status.Text.Contains("Subtraction: -10"))
                        throw new Exception("Custom statistics: "+status.Text);
                    doc.Range(doc.Content.End-1,doc.Content.End-1).Select();
                    summary.Queue();
                    System.Threading.Thread.Sleep(180);
                    Application.DoEvents();
                    if(status.Visible) throw new Exception("Summary did not hide");
                    Console.WriteLine("Live status checks passed.");
                    return;
                }
                throw new Exception("No overlay. Word foreground: "+(WindowOwner.GetForegroundWindow()==hwnd));
            }
        }
        static void CheckSummary(Word.Document doc) {
            var table=doc.Tables.Add(doc.Range(0,0),3,2);
            for(int row=1;row<=3;row++) for(int col=1;col<=2;col++) {
                var cell=table.Cell(row,col);
                cell.Range.Text=col==2?"999":new[]{"100","20","30"}[row-1];
                var r=cell.Range;
                r.MoveEnd(Word.WdUnits.wdCharacter,-1);
                var cc=doc.ContentControls.Add(Word.WdContentControlType.wdContentControlText,r);
                cc.Tag=col==1 && row==3?"wc2:c:15*2":"wc2:v:x"+row+col;
            }
            var sel=doc.Application.Selection;
            int start=doc.Content.End-1;
            doc.Range(start,start).Text="1234  55\rtext  77";
            var first=doc.ContentControls.Add(Word.WdContentControlType.wdContentControlText,doc.Range(start+6,start+8));
            first.Tag="wc2:v:First";
            int last=doc.Content.End-1;
            var second=doc.ContentControls.Add(Word.WdContentControlType.wdContentControlText,doc.Range(last-2,last));
            second.Tag="wc2:c:70+7";
            using(var summary=new SelectionSummary(doc,new StatusPreferences(),delegate {})) {
                table.Columns[1].Select();
                var stats=String.Join(",",SelectionSummary.Statistics(summary.Read(sel)));
                if(!SelectionSummary.InTable(sel) || stats!="3,150,50,20,100,50") throw new Exception("Column: "+stats);
                table.Cell(1,1).Range.Select();
                if(summary.Read(sel).Single()!=100) throw new Exception("Single cell");
                table.Cell(1,1).Merge(table.Cell(1,2));
                table.Cell(1,1).Select();
                if(summary.Read(sel).Sum()!=1099) throw new Exception("Merged cell");
                table.Select();
                if(summary.Read(sel).Count!=6) throw new Exception("Whole table");
                doc.Range(doc.Content.End-1,doc.Content.End-1).Select();
                if(SelectionSummary.InTable(sel)) throw new Exception("Outside table");
                if(SelectionSummary.Statistics(new List<double>{-1.125,2,0})[2]!="0.29") throw new Exception("Average");
                doc.Range(first.Range.Start+1,first.Range.Start+1).Select();
                if(!summary.Read(sel).SequenceEqual(new[]{55d})) throw new Exception("Single field");
                doc.Range(start,doc.Content.End).Select();
                if(!summary.Read(sel).SequenceEqual(new[]{55d,77d})) throw new Exception("Paragraphs");
                doc.Range(start,start+4).Select();
                if(summary.Read(sel).Count!=0) throw new Exception("Ordinary numbers");
                doc.Content.Select();
                if(summary.Read(sel).Count!=8) throw new Exception("Whole document "+summary.Read(sel).Count);
                Console.WriteLine("Table and text summary checks passed.");
            }
        }
        static void BenchmarkHighlight(Word.Document doc) {
            const int count=200;
            doc.Content.Text=String.Concat(Enumerable.Repeat("1 ",count));
            for(int i=count-1;i>=0;i--) {
                var cc=doc.ContentControls.Add(Word.WdContentControlType.wdContentControlText,doc.Range(i*2,i*2+1));
                cc.Tag=i%2==0?"wc2:v:x"+i:"wc2:c:1";
            }
            new DocumentData(doc).Calculate(true);
            foreach(bool enabled in new[]{true,false,true,false}) {
                var timer=System.Diagnostics.Stopwatch.StartNew();
                DocumentData.Highlight(doc,enabled);
                timer.Stop();
                Console.WriteLine("{0} fields, highlight {1}: {2} ms",count,enabled,timer.ElapsedMilliseconds);
                if(doc.ContentControls[1].Range.HighlightColorIndex!=(enabled?Word.WdColorIndex.wdTurquoise:Word.WdColorIndex.wdNoHighlight) ||
                   doc.ContentControls[count].Range.HighlightColorIndex!=(enabled?Word.WdColorIndex.wdGray25:Word.WdColorIndex.wdNoHighlight))
                    throw new Exception("Unexpected benchmark colors");
            }
        }
        [STAThread] static int Main(string[] args) {
            Application.EnableVisualStyles();
            Dialog.PositionKey=@"Software\WordCalcPositionTest_"+Guid.NewGuid().ToString("N");
            AppDomain.CurrentDomain.ProcessExit+=delegate { Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(Dialog.PositionKey,false); };
            using(var dlg=new FlattenDialog()) {
                if(dlg.StartPosition!=FormStartPosition.CenterScreen) throw new Exception("Dialog alignment");
                dlg.Opacity=0;
                dlg.Show();
                var area=Screen.FromControl(dlg).WorkingArea;
                if(Math.Abs(dlg.Left-area.Left-(area.Width-dlg.Width)/2)>1 ||
                   Math.Abs(dlg.Top-area.Top-(area.Height-dlg.Height)/2)>1)
                    throw new Exception("Dialog did not open at screen center.");
                var moved=new Point(area.Left+12,area.Top+16);
                dlg.Location=moved;
                dlg.Close();
                using(var reopened=new FlattenDialog()) {
                    reopened.Opacity=0;
                    reopened.Show();
                    if(reopened.Location!=moved) throw new Exception("Dialog position was not restored: "+reopened.Location);
                    reopened.Close();
                }
            }
            var sum=new Expression {kind="binary",@operator="+"};
            var product=new Expression {kind="binary",@operator="*"};
            var fraction=new Expression {kind="binary",@operator="/"};
            if(Equation.NeedsGroup(product,"+") || Equation.NeedsGroup(sum,"+",true) ||
               Equation.NeedsGroup(fraction,"*") || !Equation.NeedsGroup(sum,"*") ||
               !Equation.NeedsGroup(sum,"-",true) || !Equation.NeedsGroup(product,"^"))
                throw new Exception("Incorrect equation grouping.");
            var ribbon=new System.Xml.XmlDocument();
            ribbon.LoadXml(new Addin().GetCustomUI(""));
            if(ribbon.GetElementsByTagName("button").Count!=7 || ribbon.GetElementsByTagName("toggleButton").Count!=1) throw new Exception("Ribbon button count");
            var keys=new HashSet<string>();
            foreach(System.Xml.XmlElement button in ribbon.SelectNodes("//*[local-name()='button' or local-name()='toggleButton']")) {
                if(button.GetAttribute("imageMso")=="" || button.GetAttribute("screentip")=="" ||
                   button.GetAttribute("supertip")=="" || !keys.Add(button.GetAttribute("keytip")))
                    throw new Exception("Ribbon icon, ScreenTip or KeyTip missing or duplicated.");
            }
            foreach(var key in new[]{Keys.OemQuestion,Keys.Divide}) {
                if(DocumentShortcuts.Command(key,Keys.Control)!="wcVariable" ||
                   DocumentShortcuts.Command(key,Keys.Alt)!="wcFormula" ||
                   DocumentShortcuts.Command(key,Keys.Alt|Keys.Control)!=null ||
                   DocumentShortcuts.Command(key,Keys.Control|Keys.Shift)!="wcSummary" ||
                   DocumentShortcuts.Command(key,Keys.None)!=null)
                    throw new Exception("Document shortcut modifiers");
            }
            var group=ribbon.GetElementsByTagName("group")[0];
            if(group.Attributes["getImage"].Value!="GroupIcon" || new Addin().GroupIcon(null)==null)
                throw new Exception("Collapsed WordCalc group icon missing");
            var ids=String.Join(",",group.ChildNodes.Cast<System.Xml.XmlElement>().Select(el=>el.GetAttribute("id")));
            if(ids!="wcVariable,wcFormula,wcManage,wcBeforeUpdate,wcUpdate,wcAfterUpdate,wcHighlight,wcFlatten,wcRepair,wcBeforeSettings,wcSettings"
                || ribbon.GetElementsByTagName("separator").Count!=3 || ribbon.SelectNodes("//*[@showLabel='false' and @id='wcSettings' and @imageMso='AddInManager']").Count!=1 ||
                group.ChildNodes[0].Attributes["imageMso"].Value!="FieldInsert" ||
                group.ChildNodes[1].Attributes["imageMso"].Value!="TableFormulaDialog")
                throw new Exception("Ribbon groups or icons");
            Console.WriteLine("Ribbon and positioning checks passed.");
            Word.Application app=null;
            Word.Document doc=null;
            string file=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,Guid.NewGuid()+".docx");
            bool register=!Setup.Registered();
            try {
                if(register) Setup.Register(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"WordCalc.dll"));
                app=new Word.Application();
                if(app.Visible || app.Documents.Count>0) { app=null; throw new Exception("Expected a separate hidden Word instance."); }
                app.DisplayAlerts=Word.WdAlertLevel.wdAlertsNone;
                var addon=app.COMAddIns.Item("WordCalc.Native");
                Console.WriteLine(addon.Guid+" "+addon.Description+" "+addon.Connect);
                if(!addon.Connect) addon.Connect=true;
                if(!addon.Connect) throw new Exception("Word did not connect the COM add-in.");
                Console.WriteLine("Connected to Word "+app.Version);
                doc=app.Documents.Add();
                if(args.Contains("--status")) { CheckStatus(doc);return 0; }
                if(args.Contains("--summary")) { CheckSummary(doc); return 0; }
                if(args.Contains("--benchmark")) { BenchmarkHighlight(doc); return 0; }
                if(args.Contains("--focus")) { CheckCancelFocus(doc); CheckManagerFocus(doc); return 0; }
                if(DocumentData.ReadHighlight(doc)) throw new Exception("Default highlight");
                DocumentData.Highlight(doc,true);
                if(!DocumentData.ReadHighlight(doc)) throw new Exception("Saved highlight");
                doc.Content.Text="Units:    Total:    ";
                var v=new Field{id="new",name=args.Contains("--pick")?"":"Units",text="7"};
                doc.Range(7,7).Select();
                new DocumentData(doc).Commit(Engine.Run(new List<Field>{v},v),v);
                var price=doc.ContentControls[1];
                v.name=price.Title;
                if(args.Contains("--pick") && !v.name.StartsWith("v_")) throw new Exception("Missing variable name");
                var pos=doc.Content.End-1;
                doc.Range(pos,pos).Select();
                var c=new Field{id="new",calc=true,expression="="+v.name+"*6"};
                new DocumentData(doc).Commit(Engine.Run(new List<Field>{v,c},c),c);
                var total=doc.ContentControls[2];
                c.name=total.Title;
                if(!c.name.StartsWith("c_")) throw new Exception("Missing generated name");
                if(args.Contains("--pick")) { CheckPicker(doc,true); CheckPicker(doc,false); CheckPicker(doc,false,true); return 0; }
                if(price.Range.HighlightColorIndex!=Word.WdColorIndex.wdTurquoise ||
                   total.Range.HighlightColorIndex!=Word.WdColorIndex.wdGray25)
                    throw new Exception("New fields did not inherit highlighting.");
                price.Range.HighlightColorIndex=Word.WdColorIndex.wdYellow;
                bool redraw=app.ScreenUpdating;
                try {
                    app.ScreenUpdating=false;
                    DocumentData.Highlight(doc,false);
                    if(app.ScreenUpdating || price.Range.HighlightColorIndex!=Word.WdColorIndex.wdYellow ||
                       total.Range.HighlightColorIndex!=Word.WdColorIndex.wdNoHighlight)
                        throw new Exception("Clear changed manual highlighting or screen updates.");
                } finally { app.ScreenUpdating=redraw; }
                price.Range.HighlightColorIndex=Word.WdColorIndex.wdNoHighlight;
                CheckFieldBoxes(doc,"Units",c.name);
                if(total.Range.Text!="42" || !total.LockContents) throw new Exception("Expected locked 42, got "+total.Range.Text);
                // Connect the build under test only while exercising automatic updates.
                var testAddin=new Addin();
                Array custom=null;
                testAddin.OnConnection(app,0,null,ref custom);
                try {
                    price.Range.Select();
                    price.Range.Text="9";
                    doc.Range(0,0).Select();
                    // Allow the out-of-process event sink to receive Word's exit notification.
                    var wait=System.Diagnostics.Stopwatch.StartNew();
                    while(wait.ElapsedMilliseconds<2000) {
                        Application.DoEvents();
                        System.Threading.Thread.Sleep(20);
                        if(total.Range.Text=="54") break;
                    }
                    Console.WriteLine("After variable exit: "+total.Range.Text);
                    if(total.Range.Text!="54") throw new Exception("Automatic update failed");
                } finally { testAddin.OnDisconnection(0,ref custom); }
                v.text="9";
                var change=c.Copy();
                change.expression="Units*8";
                change.format.decimals=2;
                new DocumentData(doc).Commit(Engine.Run(new List<Field>{v,c},change),change);
                doc.SaveAs2(file,Word.WdSaveFormat.wdFormatXMLDocument,AddToRecentFiles:false);
                CloseTestDocument(doc);
                doc=app.Documents.Open(file,AddToRecentFiles:false);
                CheckFieldBoxes(doc,"Units",c.name);
                doc.ContentControls[1].Tag="v";
                doc.ContentControls[1].Title="WordCalc variable: Units";
                doc.ContentControls[2].Tag="c";
                doc.ContentControls[2].Title="=Units*8";
                DocumentData.Highlight(doc,true);
                if(doc.ContentControls[1].Range.HighlightColorIndex!=Word.WdColorIndex.wdTurquoise ||
                   doc.ContentControls[2].Range.HighlightColorIndex!=Word.WdColorIndex.wdGray25 ||
                   doc.ContentControls[2].Tag!="c" || app.ScreenUpdating!=redraw)
                    throw new Exception("Legacy highlight changed tags, colors or screen updates.");
                DocumentData.Highlight(doc,false);
                foreach(Word.ContentControl control in doc.ContentControls)
                    control.Appearance=Word.WdContentControlAppearance.wdContentControlHidden;
                new DocumentData(doc).Calculate(false);
                CheckFieldBoxes(doc,"Units",c.name);
                var text=doc.Content.Text;
                Console.WriteLine(text);
                if(!text.Contains("72")) throw new Exception("Persistence failed.");
                var view=new DocumentData(doc);
                var units=view.Inspect().fields[0];
                DocumentData.Highlight(doc,true);
                if(doc.ContentControls[2].Range.HighlightColorIndex!=Word.WdColorIndex.wdGray25)
                    throw new Exception("Expected Gray 25% on calculation.");
                CheckFieldBoxes(doc,"Units",c.name);
                if(!DocumentData.ReadHighlight(doc) || !doc.ContentControls[2].LockContents) throw new Exception("Highlight failed.");
                DocumentData.Highlight(doc,false);
                CheckFieldBoxes(doc,"Units",c.name);
                if(DocumentData.ReadHighlight(doc)) throw new Exception("Clear highlights failed.");
                var renamed=units.Copy(); renamed.name="CountA";
                view.Commit(view.Prepare(renamed,units),renamed,false);
                view=new DocumentData(doc);
                view.SetValue(units.id,"11");
                view=new DocumentData(doc);
                var rewritten=view.Calculate(false);
                if(rewritten.fields[1].expression!="CountA*8" || rewritten.fields[1].display!="88") throw new Exception("Rename failed.");
                CheckFieldBoxes(doc,"CountA",c.name);
                view.Reveal(units.id);
                doc.Range(0,0).Select();
                doc.ContentControls[1].Tag="";
                doc.ContentControls[2].Tag="";
                doc.Variables.Add("WordCalc_12345678901","{}");
                Console.WriteLine(new DocumentData(doc).Repair());
                if(doc.ContentControls[1].Tag!="wc2:v:CountA" || !doc.ContentControls[2].Tag.StartsWith("wc3:c:")) throw new Exception("Tag repair failed.");
                if(doc.Variables.Cast<Word.Variable>().Any(x=>x.Name=="WordCalc_12345678901")) throw new Exception("Orphan metadata");
                CheckFieldBoxes(doc,"CountA",c.name);
                DrawDialogs(doc);
                if(!doc.Content.Text.Contains("96")) throw new Exception("Inline edit was not applied");
                Console.WriteLine("Native dialog controls passed.");
                new DocumentData(doc).SetValue(units.id,"11");
                if(new DocumentData(doc).Flatten(false)!=1 || !doc.Content.Text.Contains("88") || doc.ContentControls.Count!=1) throw new Exception("Flatten results");
                if(new DocumentData(doc).Flatten(true)!=1 || doc.ContentControls.Count!=0 || !doc.Content.Text.Contains("11")) throw new Exception("Flatten variables");
                doc.Range(0,0).Select();
                view=new DocumentData(doc);
                var extra=new Field{id="new",name="extra",text="DeleteThis"};
                view.Commit(view.Prepare(extra,null),extra,false);
                view=new DocumentData(doc);
                view.Remove(view.Find(extra.id),false);
                if(doc.Content.Text.Contains("DeleteThis")) throw new Exception("Delete field");
                var fallback=doc.ContentControls.Add(Word.WdContentControlType.wdContentControlText,doc.Range(0,0));
                fallback.Tag="wc1:c"; fallback.Title="=6*7";
                view=new DocumentData(doc);
                Console.WriteLine(view.Repair());
                if(fallback.Range.Text!="42" || !fallback.Tag.StartsWith("wc3:c:")) throw new Exception("Formula recovery");
                doc.Variables["WordCalc_"+fallback.ID].Delete();
                view=new DocumentData(doc);
                if(view.Find(fallback.ID).expression!="6*7") throw new Exception("Missing tag backup.");
                view.Repair();
                CheckFieldBoxes(doc,view.Find(fallback.ID).name);
                view.Remove(view.Find(fallback.ID),true);
                if(!doc.Content.Text.StartsWith("42")) throw new Exception("Unlink failed");
                var longFormula=new Field{id="new",calc=true,expression=String.Join("+",Enumerable.Repeat("2",45))};
                doc.Range(0,0).Select();
                view=new DocumentData(doc);
                view.Commit(view.Prepare(longFormula,null),longFormula,false);
                var copy=doc.ContentControls.Add(Word.WdContentControlType.wdContentControlText,doc.Range(doc.Content.End-1,doc.Content.End-1));
                copy.Tag=doc.ContentControls[1].Tag;
                new DocumentData(doc).Calculate(false);
                if(copy.Range.Text!="90" || new DocumentData(doc).Find(copy.ID).expression!=longFormula.expression)
                    throw new Exception("Long formula copy lost data.");
                var autoName=new DocumentData(doc).Find(longFormula.id).name;
                CheckFieldBoxes(doc,autoName,"2__"+autoName);
                var cost=new Field{id="new",name="cost",text="7"};
                doc.Range(0,0).Select();
                view=new DocumentData(doc);
                view.Commit(view.Prepare(cost,null),cost,false);
                doc.Range(0,0).Select();
                Application.DoEvents();
                var original=doc.ContentControls[1];
                var destination=doc.Content.End-1;
                doc.Range(destination,destination).FormattedText=doc.Range(original.Range.Start-1,original.Range.End+1).FormattedText;
                Application.DoEvents();
                new DocumentData(doc).Calculate(false);
                view=new DocumentData(doc);
                var copied=view.Inspect().fields.Single(field=>field.name=="2__cost");
                view.SetValue(copied.id,"8");
                for(int i=0;i<3;i++) {
                    doc.Range(0,0).Select();
                    view=new DocumentData(doc);
                    var reference=new Field{id="new",calc=true,expression="cost"};
                    view.Commit(view.Prepare(reference,null),reference,false);
                    if(!doc.ContentControls[1].Title.StartsWith("c_")) throw new Exception("Missing reference name");
                }
                view=new DocumentData(doc);
                var unnamed=view.Find(copy.ID);
                var named=unnamed.Copy();
                named.name="2__result";
                view.Commit(view.Prepare(named,unnamed),named,false);
                var linked=new Field{id="new",calc=true,expression="2__result + 2__cost"};
                doc.Range(0,0).Select();
                view=new DocumentData(doc);
                view.Commit(view.Prepare(linked,null),linked,false);
                if(doc.ContentControls[1].Range.Text!="98") throw new Exception("Prefixed field reference.");
                doc.Save();
                CloseTestDocument(doc);
                doc=app.Documents.Open(file,AddToRecentFiles:false);
                view=new DocumentData(doc);
                var reopened=view.Calculate(false).fields;
                if(reopened.Where(f=>f.expression=="cost" && f.name.StartsWith("c_") && f.display=="7").Select(f=>f.name).Distinct().Count()!=3)
                    throw new Exception("Repeated generated references after reopen");
                if(reopened[0].display!="98") throw new Exception("Copy persistence.");
                Console.WriteLine("Copied field references passed.");
                string json="{\"calcs\":{\"99\":{\"name\":\"area\",\"expression\":\"6*7\",\"format\":{\"decimals\":3}}}}";
                var xml="<we:property xmlns:we='http://schemas.microsoft.com/office/webextensions/webextension/2010/11' name='wordcalc.v1' value='"+DocumentData.Json.Serialize(json)+"'/>";
                var legacy=DocumentData.Legacy(xml)["99"];
                if(legacy.name!="area" || legacy.format.decimals!=3) throw new Exception("Legacy metadata");
                CheckCalculationCopies(app);
                CheckSelection(app);
                Console.WriteLine("Document integration tests passed.");
                return 0;
            } catch(Exception ex) { Console.WriteLine(ex); return 1; }
            finally {
                try {
                    try { if(doc!=null) CloseTestDocument(doc); }
                    finally { if(app!=null) ((Word._Application)app).Quit(false); }
                } finally {
                    if(register) Setup.Unregister();
                    if(File.Exists(file)) File.Delete(file);

                }
            }
        }
    }
}
