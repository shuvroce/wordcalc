using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Word=Microsoft.Office.Interop.Word;

namespace WordCalc {
    internal sealed class SelectionSummary : Dialog {
        readonly Word.Document doc;
        readonly Timer refresh=new Timer{Interval=120};
        readonly Label[] values=new Label[6];
        readonly Label status;
        Dictionary<string,Field> snapshot;
        protected override bool ShowWithoutActivation { get { return true; } }
        internal SelectionSummary(Word.Document document):base("Summary",254,246) {
            doc=document;
            string[] labels={"Count","Sum","Average","Minimum","Maximum","Subtraction"};
            for(int i=0;i<labels.Length;i++) {
                Caption(labels[i],14,12+i*29,92);
                values[i]=Caption("—",106,12+i*29,134);
                values[i].TextAlign=ContentAlignment.TopRight;
            }
            status=Caption("",14,185,226);
            ActionButton("Pick",152,209,88,PickFields);
            status.ForeColor=SystemColors.GrayText;
            refresh.Tick+=delegate { UpdateSelection(); };
            Shown+=delegate { DocumentData.Changed+=InvalidateData; UpdateSelection(); };
        }
        void InvalidateData(Word.Document source) {
            if(source==doc) { snapshot=null; Queue(); }
        }
        internal void Queue() { refresh.Stop(); refresh.Start(); }
        protected override void Dispose(bool disposing) {
            if(disposing) { DocumentData.Changed-=InvalidateData; refresh.Dispose(); }
            base.Dispose(disposing);
        }
        protected override bool ProcessCmdKey(ref Message msg,Keys keys) {
            if(keys==Keys.Escape || keys==(Keys.Control|Keys.Shift|Keys.OemQuestion)) { Close();return true; }
            return base.ProcessCmdKey(ref msg,keys);
        }
        internal static bool InTable(Word.Selection selection) {
            try { return selection!=null && (bool)selection.get_Information(Word.WdInformation.wdWithInTable)
                && selection.StoryType==Word.WdStoryType.wdMainTextStory; }
            catch(COMException) { return false; }
        }
        string[] picked;
        bool picking;
        internal void SelectionChanged() {
            if(picking) return;
            picked=null;
            Queue();
        }
        void LoadNumbers(DocumentData data) {
            var result=data.Inspect();
            var errors=new HashSet<string>(result.problems.Select(p=>p.controlId));
            snapshot=result.fields.Where(f=>!errors.Contains(f.id) && f.value is double &&
                (f.calc || !String.IsNullOrWhiteSpace(f.text))).ToDictionary(f=>f.id);
        }
        void PickFields() {
            refresh.Stop();
            picking=true;
            try {
                var data=new DocumentData(doc);
                LoadNumbers(data);
                if(snapshot.Count==0) { status.Text="No numeric fields available"; return; }
                var chosen=ReferencePicker.Run(this,null,doc.Application.ActiveWindow,data.Spans(snapshot.Values));
                if(chosen!=null) picked=chosen.OrderBy(x=>x.Start).Select(x=>x.Id).ToArray();
            } catch(COMException) { picked=null; }
            finally {
                picking=false;
                if(!IsDisposed) UpdateSelection();
            }
        }
        List<double> Numbers(IEnumerable<string> ids) {
            if(snapshot==null) LoadNumbers(new DocumentData(doc));
            return ids.Distinct().Where(snapshot.ContainsKey).Select(id=>(double)snapshot[id].value).ToList();
        }
        internal List<double> Read(Word.Selection selection) {
            if(selection.StoryType!=Word.WdStoryType.wdMainTextStory) return new List<double>();
            var range=selection.Range;
            var controls=new SortedDictionary<int,string>();
            Action<Word.ContentControl> add=cc=>{
                if(cc!=null) controls[cc.Range.Start]=cc.ID;
            };
            // A column's continuous range includes unrelated cells between rows.
            bool cells=false;
            if(InTable(selection) && selection.Tables.Count==1) {
                var table=selection.Tables[1].Range;
                cells=range.Start>=table.Start && range.End<=table.End;
            }
            if(cells) {
                foreach(Word.Cell cell in selection.Cells)
                    foreach(Word.ContentControl cc in cell.Range.ContentControls) add(cc);
            } else {
                foreach(Word.ContentControl cc in range.ContentControls) add(cc);
                // Word omits controls only partially covered at the selection edges.
                var edge=range.Duplicate;
                if(range.Start<range.End) edge.SetRange(range.Start,range.Start+1);
                add(edge.ParentContentControl);
                if(range.End-range.Start>1) {
                    edge.SetRange(range.End-1,range.End);
                    add(edge.ParentContentControl);
                }
            }
            return controls.Count==0?new List<double>():Numbers(controls.Values);
        }
        internal static string[] Statistics(List<double> numbers) {
            if(numbers.Count==0) return new[]{"0","—","—","—","—","—"};
            var format=new Format();
            var results=new[]{numbers.Sum(),numbers.Average(),numbers.Min(),numbers.Max(),
                numbers.Skip(1).Aggregate(numbers[0],(a,b)=>a-b)};
            return new[]{numbers.Count.ToString()}.Concat(results.Select(n=>Double.IsInfinity(n)||Double.IsNaN(n)?"—":Engine.Display(n,format))).ToArray();
        }
        void UpdateSelection() {
            refresh.Stop();
            var numbers=new List<double>();
            try {
                var selection=doc.Application.Selection;
                if(selection.Document==doc) numbers=picked==null?Read(selection):Numbers(picked);
                status.Text=numbers.Count==0?"No numeric fields selected":picked==null?"":"Picked fields";
            } catch(COMException) { status.Text="No numeric fields selected"; }
            var text=Statistics(numbers);
            for(int i=0;i<values.Length;i++) values[i].Text=text[i];
        }
    }
}
