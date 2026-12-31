using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Word=Microsoft.Office.Interop.Word;

namespace WordCalc {
    internal sealed class SelectionSummary : IDisposable {
        readonly Word.Document doc;
        readonly Timer refresh=new Timer{Interval=120};
        readonly StatusInfo status;
        readonly StatusPreferences settings;
        Dictionary<string,Field> snapshot;
        internal SelectionSummary(Word.Document document,StatusPreferences options,Action configure) {
            doc=document;
            settings=options;
            status=new StatusInfo(new IntPtr(doc.ActiveWindow.Hwnd),settings,configure);
            refresh.Tick+=delegate { UpdateSelection(); };
            DocumentData.Changed+=InvalidateData;
            Queue();
        }
        void InvalidateData(Word.Document source) {
            if(source==doc) { snapshot=null; Queue(); }
        }
        internal void Queue() {
            refresh.Stop();
            if(settings.Enabled) refresh.Start();
            else status.Display(null);
        }
        public void Dispose() {
            DocumentData.Changed-=InvalidateData;
            refresh.Dispose();
            status.Dispose();
        }
        internal static bool InTable(Word.Selection selection) {
            try { return selection!=null && (bool)selection.get_Information(Word.WdInformation.wdWithInTable)
                && selection.StoryType==Word.WdStoryType.wdMainTextStory; }
            catch(COMException) { return false; }
        }
        void LoadNumbers(DocumentData data) {
            var result=data.Inspect();
            var errors=new HashSet<string>(result.problems.Select(p=>p.controlId));
            snapshot=result.fields.Where(f=>!errors.Contains(f.id) && f.value is double &&
                (f.calc || !String.IsNullOrWhiteSpace(f.text))).ToDictionary(f=>f.id);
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
                if(selection.Document==doc) numbers=Read(selection);
            } catch(COMException) { snapshot=null; }
            status.Display(numbers.Count==0?null:Statistics(numbers));
        }
    }
}
