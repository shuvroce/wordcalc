using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using System.Linq;

using System.Windows.Forms;
using System.Xml;
using Word = Microsoft.Office.Interop.Word;

namespace WordCalc {
    internal class DocumentData {
        // Match the dictionary and member layout used by existing documents.
        internal static class Json {
            static class Codec<T> {
                internal static readonly DataContractJsonSerializer Serializer=new DataContractJsonSerializer(
                    typeof(T),new DataContractJsonSerializerSettings {UseSimpleDictionaryFormat=true});
            }
            internal static string Serialize<T>(T data) {
                using(var stream=new MemoryStream()) {
                    Codec<T>.Serializer.WriteObject(stream,data);
                    return Encoding.UTF8.GetString(stream.ToArray());
                }
            }
            internal static T Deserialize<T>(string json) {
                using(var stream=new MemoryStream(Encoding.UTF8.GetBytes(json)))
                    return (T)Codec<T>.Serializer.ReadObject(stream);
            }
        }
        const string Prefix="WordCalc variable: ";
        const string VariableTag="wc2:v:", FormulaTag="wc2:c:", ReferenceTag="wc2:ref:";
        const string PortableTag="wc3:c:";
        const string HighlightKey="WordCalc_Highlight";
        Word.Variable highlightSetting;
        readonly Word.Document doc;
        readonly Dictionary<string,Word.ContentControl> controls=new Dictionary<string,Word.ContentControl>();
        readonly List<Field> fields=new List<Field>();
        readonly Dictionary<string,Word.Variable> meta=new Dictionary<string,Word.Variable>();
        static string Key(string id) { return "WordCalc_"+id; }
        internal static bool IsVariable(Word.ContentControl cc) {
            return IsVariable(cc.Tag??"",cc.Title??"");
        }
        static bool IsVariable(string tag,string title) {
            return tag.StartsWith(VariableTag) || tag.StartsWith("wc1:v:") || ((tag=="v" || tag=="") && title.StartsWith(Prefix));
        }

        // Older Office.js documents can carry a JSON store in a web extension
        // property. Inspect it only for calculations without native metadata.
        internal static Dictionary<string,Field> Legacy(string xml) {
            var empty=new Dictionary<string,Field>();
            if(!xml.Contains("wordcalc.v1")) return empty;
            using(var reader=XmlReader.Create(new StringReader(xml),new XmlReaderSettings {XmlResolver=null,DtdProcessing=DtdProcessing.Prohibit})) {
                while(reader.Read()) {
                    if(reader.NodeType!=XmlNodeType.Element || reader.LocalName!="property" ||
                       reader.GetAttribute("name")!="wordcalc.v1" ||
                       reader.NamespaceURI!="http://schemas.microsoft.com/office/webextensions/webextension/2010/11") continue;
                    var data=reader.GetAttribute("value");
                    if(String.IsNullOrEmpty(data)) continue;
                    if(data.StartsWith("\"")) data=Json.Deserialize<string>(data);
                    var store=Json.Deserialize<Store>(data);
                    if(store!=null && store.calcs!=null) return store.calcs;
                }
            }
            return empty;
        }
        [DataContract] class Store { [DataMember] public Dictionary<string,Field> calcs; }

        internal DocumentData(Word.Document document) {
            doc=document;
            Dictionary<string,Field> legacy=null;
            foreach(Word.Variable v in doc.Variables) {
                if(v.Name==HighlightKey) { highlightSetting=v; continue; }
                long number;
                if(v.Name.StartsWith("WordCalc_") && long.TryParse(v.Name.Substring(9),out number)) meta[v.Name]=v;
            }
            foreach(Word.ContentControl cc in doc.Content.ContentControls) {
                string id=cc.ID, title=cc.Title??"", tag=cc.Tag??"";
                Field f=new Field();
                bool variable=IsVariable(tag,title);
                Word.Variable savedValue;
                string backup=!variable && meta.TryGetValue(Key(id),out savedValue)?savedValue.Value:"";
                if(variable) {
                    f.name=tag.StartsWith(VariableTag)?tag.Substring(VariableTag.Length):
                        tag.StartsWith("wc1:v:")?tag.Substring(6):title.Substring(Prefix.Length).Trim();
                } else if(tag=="" && backup.StartsWith(VariableTag)) {
                    f.name=backup.Substring(VariableTag.Length);
                } else if(tag.StartsWith(PortableTag) || tag.StartsWith(FormulaTag) || tag.StartsWith(ReferenceTag) || tag=="wc1:c" || (tag=="c" && title=="") ||
                        ((tag=="c" || tag=="") && (title.StartsWith("=") || backup!=""))) {
                    // Word changes the control ID on paste. The tag travels with the field.
                    if(backup=="" && tag.StartsWith(PortableTag)) backup=tag.Substring(PortableTag.Length);
                    // Previous versions used a source ID for long formulas.
                    if(backup=="" && tag.StartsWith(ReferenceTag)) {
                        Word.Variable source;
                        if(meta.TryGetValue(Key(tag.Substring(ReferenceTag.Length)),out source)) backup=source.Value;
                    }
                    if(backup!="") {
                        try { f=Json.Deserialize<Field>(backup) ?? new Field(); }
                        catch(SerializationException) {} catch(XmlException) {} catch(ArgumentException) {}
                        f.hasMeta=!String.IsNullOrWhiteSpace(f.expression);
                    }
                    if(!f.hasMeta && tag.StartsWith(FormulaTag)) {
                        f.expression=tag.Substring(FormulaTag.Length);
                        if(!title.StartsWith("=")) f.name=title;
                    } else if(!f.hasMeta && !tag.StartsWith(ReferenceTag) && !tag.StartsWith(PortableTag)) {
                        if(legacy==null) {
                            try { legacy=Legacy(doc.WordOpenXML); }
                            catch(Exception) { legacy=new Dictionary<string,Field>(); }
                        }
                        Field saved;
                        uint unsigned;
                        if((legacy.TryGetValue(id,out saved) || (uint.TryParse(id,out unsigned) && legacy.TryGetValue(unchecked((int)unsigned).ToString(),out saved))) &&
                           saved!=null && !String.IsNullOrEmpty(saved.expression)) {
                            f=saved; f.hasMeta=true;
                        } else f.expression=title.StartsWith("=")?title.Substring(1):"";
                    }
                    f.calc=true;
                    f.name=f.name??"";
                    f.format=f.format??new Format();
                } else continue;
                f.pendingCopy=!meta.ContainsKey(Key(id));
                f.id=id;
                f.text=cc.ShowingPlaceholderText?"":(cc.Range.Text??"").TrimEnd('\r','\n','\a');
                fields.Add(f);
                controls[id]=cc;
            }
            // A legacy short tag held only the formula. Match its title as well
            // when present, since two calculations can share a formula.
            foreach(var copy in fields.Where(f=>f.calc && !f.hasMeta && !String.IsNullOrEmpty(f.expression))) {
                var matches=fields.Where(f=>f.calc && f.hasMeta && !f.pendingCopy &&
                    f.expression==copy.expression && (copy.name=="" || f.name==copy.name)).Take(2).ToList();
                if(matches.Count==1) {
                    copy.format=matches[0].format;
                    copy.name=matches[0].name;
                    copy.hasMeta=true;
                }
            }
            Engine.NameLegacyFields(fields);
        }
        internal List<ReferencePicker.Span> Spans(IEnumerable<Field> items) {
            var spans=new List<ReferencePicker.Span>();
            foreach(var item in items) {
                if(String.IsNullOrEmpty(item.name)) continue;
                var range=controls[item.id].Range;
                spans.Add(new ReferencePicker.Span(item.name,range.Start,range.End,item.id));
            }
            return spans;
        }
        internal Field[] Snapshot() { return fields.ToArray(); }
        internal bool Matches(Field[] previous) {
            if(previous==null || previous.Length!=fields.Count) return false;
            for(int i=0;i<previous.Length;i++) {
                var a=previous[i];
                var b=fields[i];
                if(a.id!=b.id || a.name!=b.name || a.text!=b.text || a.expression!=b.expression ||
                   a.calc!=b.calc || a.hasMeta!=b.hasMeta || a.pendingCopy!=b.pendingCopy ||
                   a.format.decimals!=b.format.decimals || a.format.thousands!=b.format.thousands ||
                   a.format.percent!=b.format.percent || a.format.date!=b.format.date ||
                   a.format.prefix!=b.format.prefix || a.format.suffix!=b.format.suffix) return false;
            }
            return true;
        }
        static void Unlocked(Word.ContentControl cc,Action action) {
            bool locked=cc.LockContents;
            try {
                if(locked) cc.LockContents=false;
                action();
            } finally { if(locked) cc.LockContents=true; }
        }
        static void Write(Word.ContentControl cc,string value) {
            Unlocked(cc,delegate { cc.Range.Text=value; });
        }
        static string Backup(Field f) {
            return f.calc?Json.Serialize(f):VariableTag+f.name;
        }
        static string Tag(Field f,string backup) {
            return f.calc?PortableTag+backup:backup;
        }
        void Save(Field f,Word.ContentControl cc) {
            string key=Key(f.id), backup=Backup(f), tag=Tag(f,backup);
            if(meta.ContainsKey(key)) {
                if(meta[key].Value!=backup) meta[key].Value=backup;
            } else meta[key]=doc.Variables.Add(key,backup);
            // Word shows the title on the bounding box. Keep formulas and metadata out of it.
            if(cc.Tag!=tag) cc.Tag=tag;
            string title=f.name??"";
            if((cc.Title??"")!=title) cc.Title=title;
            if(cc.Appearance!=Word.WdContentControlAppearance.wdContentControlBoundingBox)
                cc.Appearance=Word.WdContentControlAppearance.wdContentControlBoundingBox;
            if(f.calc && !cc.LockContents) cc.LockContents=true;
        }
        internal Result Inspect() { return Engine.Run(fields); }
        internal Result Calculate(bool manual) {
            var result=Inspect();
            Apply(result,null,manual);
            return result;
        }
        internal static event Action<Word.Document> Changed;
        void Apply(Result result,Field edit,bool manual) {
            bool highlight=Highlighted;
            int updated=0,adopted=0;
            var before=fields.ToDictionary(f=>f.id);
            foreach(var f in result.fields) {
                var cc=controls[f.id];
                Field old;
                before.TryGetValue(f.id,out old);
                bool editing=edit!=null && edit.id==f.id;
                if(f.calc && String.IsNullOrEmpty(f.expression)) continue;
                bool missing=!meta.ContainsKey(Key(f.id)) || (f.calc && !f.hasMeta);
                if(f.calc && missing) adopted++;
                Save(f,cc);
                bool changed=f.calc ? old==null || f.display!=f.text : editing && (old==null || old.text!=f.text);
                if(changed) {
                    Write(cc,f.calc?f.display:f.text);
                    if(f.calc) updated++;
                }
                if(old==null || (highlight && (changed || manual || missing))) SetHighlight(f.calc,cc,highlight);
            }
            result.adopted=adopted;
            if(Changed!=null) Changed(doc);
            if(manual) {
                doc.Application.StatusBar="WordCalc updated "+updated+" fields.";
                if(result.problems.Length>0) Notice.Info(new WindowOwner(doc.Application.ActiveWindow.Hwnd),"Calculation Problems",result.Summary);
            }
        }
        internal string Repair() {
            int tags=0,removed=0;
            foreach(var f in fields) {
                var cc=controls[f.id];
                if((!f.calc || !String.IsNullOrEmpty(f.expression)) && cc.Tag!=Tag(f,Backup(f))) tags++;
            }
            var result=Calculate(false);
            var live=new HashSet<string>(fields.Select(f=>Key(f.id)));
            foreach(var pair in meta.Where(p=>!live.Contains(p.Key))) { pair.Value.Delete(); removed++; }
            return String.Format("Rebuilt {0} tags, recovered {1} formulas, removed {2} stale entries.",tags,result.adopted,removed);
        }
        internal void Remove(Field f,bool keepText) {
            var cc=controls[f.id];
            bool locked=cc.LockContents;
            if(locked) cc.LockContents=false;
            try { cc.Delete(!keepText); }
            catch { if(locked) cc.LockContents=true; throw; }
            if(meta.ContainsKey(Key(f.id))) meta[Key(f.id)].Delete();
            if(Changed!=null) Changed(doc);
        }
        internal void Reveal(string id) { controls[id].Range.Select(); }
        internal Field Find(string id) {
            var f=fields.FirstOrDefault(item=>item.id==id);
            if(f==null) throw new Exception("That field no longer exists. Refresh the list.");
            return f;
        }
        internal int Flatten(bool includeVariables) {
            Calculate(false);
            int count=0;
            foreach(var f in fields.Where(item=>item.calc || includeVariables).Reverse()) {
                Remove(f,true); count++;
            }
            return count;
        }
        static Word.WdColorIndex HighlightColor(bool calc) {
            return calc?Word.WdColorIndex.wdGray25:Word.WdColorIndex.wdTurquoise;
        }
        static bool IsHighlighted(bool calc,Word.WdColorIndex color) {
            return color==HighlightColor(calc) || (calc && color==Word.WdColorIndex.wdBrightGreen);
        }
        internal static bool ReadHighlight(Word.Document document) {
            try { return document.Variables[HighlightKey].Value=="1"; }
            catch(System.Runtime.InteropServices.COMException) {
                // Older documents store highlighting only on the fields themselves.
                return new DocumentData(document).Highlighted;
            }
        }
        internal bool Highlighted {
            get {return highlightSetting!=null ? highlightSetting.Value=="1" : fields.Any(f=>IsHighlighted(f.calc,controls[f.id].Range.HighlightColorIndex));}
        }
        static void SetHighlight(bool calc,Word.ContentControl cc,bool enabled) {
            var range=cc.Range;
            var current=range.HighlightColorIndex;
            var color=enabled?HighlightColor(calc):Word.WdColorIndex.wdNoHighlight;
            if(current==color || (!enabled && !IsHighlighted(calc,current))) return;
            Unlocked(cc,delegate { range.HighlightColorIndex=color; });
        }
        // Only older or stripped tags need a lookup in the document variables.
        static bool? CalculationKind(Word.ContentControl cc,Word.Variables variables) {
            string tag=cc.Tag??"";
            if(tag.StartsWith(VariableTag) || tag.StartsWith("wc1:v:")) return false;
            if(tag.StartsWith(PortableTag) || tag.StartsWith(FormulaTag) ||
               tag.StartsWith(ReferenceTag) || tag=="wc1:c") return true;
            if(tag!="" && tag!="v" && tag!="c") return null;
            string title=cc.Title??"";
            if(IsVariable(tag,title)) return false;
            if(tag=="v") return null;
            if(title.StartsWith("=") || (tag=="c" && title=="")) return true;
            string backup;
            try { backup=variables[Key(cc.ID)].Value; }
            catch(System.Runtime.InteropServices.COMException) { return null; }
            if(String.IsNullOrEmpty(backup)) return null;
            return tag!="" || !backup.StartsWith(VariableTag);
        }
        internal static void Highlight(Word.Document document,bool enabled) {
            var app=document.Application;
            bool redraw=app.ScreenUpdating;
            try {
                if(redraw) app.ScreenUpdating=false;
                var variables=document.Variables;
                foreach(Word.ContentControl cc in document.Content.ContentControls) {
                    var calc=CalculationKind(cc,variables);
                    if(calc.HasValue) SetHighlight(calc.Value,cc,enabled);
                }
                Word.Variable setting;
                try { setting=variables[HighlightKey]; }
                catch(System.Runtime.InteropServices.COMException) { setting=null; }
                string value=enabled?"1":"0";
                if(setting==null) variables.Add(HighlightKey,value);
                else setting.Value=value;
            } finally {
                if(redraw) app.ScreenUpdating=true;
            }
        }
        // Use the same resolved names in the editor as in Manage Fields, even
        // when the user edits an original before recalculating pasted copies.
        List<Field> editorFields;
        List<Field> EditorFields {
            get {
                if(editorFields==null) editorFields=fields.Any(f=>f.pendingCopy)?Inspect().fields:fields;
                return editorFields;
            }
        }
        internal Result Prepare(Field f,Field original,bool preview=false) {
            var list=EditorFields.ToList();
            if(original==null) list.Add(f);
            return Engine.Run(list,f,original==null?null:original.name,preview);
        }
        internal void SetValue(string id,string text) {
            var f=Find(id);
            if(f.calc) throw new Exception("Edit the formula to change its result.");
            if(text!=f.text) Write(controls[id],text);
        }
        static void CheckTarget(Word.Range range) {
            if(range.StoryType!=Word.WdStoryType.wdMainTextStory)
                throw new InvalidOperationException("Place the cursor in the document body or a table cell.");
            if(range.Start!=range.End) {
                var edge=range.Duplicate;
                edge.SetRange(range.Start,range.Start+1);
                bool overlaps=edge.ParentContentControl!=null;
                edge.SetRange(range.End-1,range.End);
                if(overlaps || edge.ParentContentControl!=null || range.ContentControls.Count!=0)
                    throw new InvalidOperationException("The selection overlaps an existing field. Select only plain text or place the cursor outside the field.");
            } else if(range.ParentContentControl!=null)
                throw new InvalidOperationException("The cursor is inside an existing field. Move outside its border to insert a new field, or use Manage Fields to edit it.");
        }
        internal static void Insert(Word.Document doc,bool calc) {
            // Hold the original range across the modal dialog. Word can include
            // a trailing space, paragraph mark or cell marker in a word selection.
            var target=doc.Application.Selection.Range.Duplicate;
            // The row terminator is a separate Word position after the last
            // cell. Move only our duplicate range so Cancel keeps the caret.
            if(target.Start==target.End && target.IsEndOfRowMark) {
                int cellEnd=target.Start-1;
                target.SetRange(cellEnd,cellEnd);
            }
            if(target.Text=="\r\a" && target.Cells.Count==1)
                target.Collapse(Word.WdCollapseDirection.wdCollapseStart);
            string selected="";
            if(target.Start!=target.End) {
                if(target.ContentControls.Count!=0 || target.Fields.Count!=0 || target.InlineShapes.Count!=0)
                    throw new Exception("Select plain text outside existing fields and objects.");
                string text=target.Text??"";
                if(text.EndsWith("\r\a")) {
                    target.MoveEnd(Word.WdUnits.wdCharacter,-1);
                    text=target.Text??"";
                }
                selected=text.Trim();
                if(selected.Length==0 || selected.IndexOfAny(new[]{'\r','\n','\a','\v'})>=0 || selected.Length>4096)
                    throw new Exception("Select up to 4096 characters in one paragraph or table cell.");
                int start=target.Start+text.Length-text.TrimStart().Length;
                int end=target.End-(text.Length-text.TrimEnd().Length);
                target.SetRange(start,end);
                if(target.Text!=selected)
                    throw new Exception("Select only the text to replace.");
            }
            CheckTarget(target);
            var field=new Field{id="new",calc=calc};
            if(calc) field.expression=selected;
            else field.text=selected;
            // Only the formula editor needs field references before the user saves.
            var data=calc?new DocumentData(doc):null;
            bool foreground;
            Edit(doc,data,field,null,null,out foreground,target);
        }
        internal bool Edit(Field original,IWin32Window owner,out bool foreground) {
            if(original.pendingCopy) original=EditorFields.First(f=>f.id==original.id);
            return Edit(doc,this,original.Copy(),original,owner,out foreground);
        }
        static bool Edit(Word.Document doc,DocumentData data,Field f,Field original,IWin32Window owner,out bool foreground,Word.Range target=null) {
            var window=doc.Application.ActiveWindow;
            bool editorActive=false;
            using(var dialog=new Editor(f,data==null?null:data.EditorFields,preview=>{
                if(data==null) data=new DocumentData(doc);
                return data.Prepare(f,original,preview);
            })) {
                dialog.FormClosing+=delegate { editorActive=WindowOwner.GetForegroundWindow()==dialog.Handle; };
                var parent=owner??new WindowOwner(window.Hwnd);
                var refs=f.calc?data.EditorFields.Where(x=>x.id!=f.id).ToList():null;
                while(true) {
                    DialogResult result;
                    using(var surface=refs!=null && refs.Count>0?new ReferencePicker(window,data.Spans(refs),dialog):null) {
                        // Shown only fires on the first display of a reused WinForms dialog.
                        EventHandler show=delegate {
                            if(!dialog.Visible || surface==null || surface.Visible) return;
                            surface.Show(parent);
                            dialog.BringToFront();
                        };
                        dialog.VisibleChanged+=show;
                        try { result=dialog.ShowDialog(parent); }
                        finally { dialog.VisibleChanged-=show; }
                    }
                    foreground=editorActive;
                    if(owner!=null && foreground) WindowOwner.SetForegroundWindow(owner.Handle);
                    if(result!=DialogResult.OK) break;
                    try {
                        data.Commit(dialog.Output,f,owner==null,target);
                        return true;
                    } catch(InsertionRejected ex) {
                        Notice.Info(parent,"Cannot insert field",ex.Message);
                        dialog.DialogResult=DialogResult.None;
                    }
                }
            }
            // Restore the editing pane after WinForms has released its modal owner.
            // A manager-owned editor returns to Manage Fields instead.
            if(owner==null) WindowOwner.RestoreFocus(window,foreground);
            return false;
        }
        sealed class InsertionRejected : Exception {
            internal InsertionRejected(System.Runtime.InteropServices.COMException error)
                : base("Word could not insert a field here. Your entry is still in the editor. Copy it before cancelling to try another location.\n\n"+
                    error.Message+" (0x"+error.ErrorCode.ToString("X8")+")",error) {}
        }
        Word.ContentControl AddTextControl(Word.Range target) {
            CheckTarget(target);
            int start=target.Start,end=target.End;
            var kind=Word.WdContentControlType.wdContentControlText;
            int count=doc.ContentControls.Count;
            try {
                return doc.ContentControls.Add(kind,doc.Range(start,end));
            } catch(System.Runtime.InteropServices.COMException first) {
                // Retry via Word's current selection only if nothing was inserted
                // and Word can select the exact original range without expanding it.
                if(doc.ContentControls.Count!=count || target.Start!=start || target.End!=end ||
                   doc.Application.ActiveDocument!=doc) throw new InsertionRejected(first);
                try {
                    target.Select();
                    var selected=doc.Application.Selection.Range;
                    if(selected.StoryType!=target.StoryType || selected.Start!=start || selected.End!=end)
                        throw new InsertionRejected(first);
                    return doc.ContentControls.Add(kind);
                } catch(System.Runtime.InteropServices.COMException retry) {
                    throw new InsertionRejected(retry);
                }
            }
        }
        internal void Commit(Result result,Field f,bool manual=true,Word.Range target=null) {
            bool inserted=f.id=="new";
            if(inserted) {
                var range=target??doc.Application.Selection.Range;
                if(target==null) range.Collapse(Word.WdCollapseDirection.wdCollapseEnd);
                var cc=AddTextControl(range);
                result.fields.First(x=>x.id=="new").id=f.id=cc.ID;
                controls[f.id]=cc;
            }
            Apply(result,f,manual);
            if(!inserted) return;
            var end=controls[f.id].Range.End+1;
            if(end<doc.Content.End) doc.Range(end,end).Select();
        }
    }
}
