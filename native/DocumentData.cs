using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

using System.Windows.Forms;
using System.Xml;
using Word = Microsoft.Office.Interop.Word;

namespace WordCalc {
    internal class DocumentData {
        const string Prefix="WordCalc variable: ";
        const string VariableTag="wc2:v:", FormulaTag="wc2:c:", ReferenceTag="wc2:ref:";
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
                    if(data.StartsWith("\"")) data=Engine.Json.Deserialize<string>(data);
                    var store=Engine.Json.Deserialize<Store>(data);
                    if(store!=null && store.calcs!=null) return store.calcs;
                }
            }
            return empty;
        }
        class Store { public Dictionary<string,Field> calcs; }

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
                } else if(tag=="" && title=="" && backup.StartsWith(VariableTag)) {
                    f.name=backup.Substring(VariableTag.Length);
                } else if(tag.StartsWith(FormulaTag) || tag.StartsWith(ReferenceTag) || tag=="wc1:c" || (tag=="c" && title=="") ||
                        ((tag=="c" || tag=="") && (title.StartsWith("=") || backup!=""))) {
                    // A pasted long calculation carries the original control ID until its first update.
                    if(backup=="" && tag.StartsWith(ReferenceTag)) {
                        Word.Variable source;
                        if(meta.TryGetValue(Key(tag.Substring(ReferenceTag.Length)),out source)) backup=source.Value;
                    }
                    if(backup!="") {
                        try { f=Engine.Json.Deserialize<Field>(backup) ?? new Field(); }
                        catch(ArgumentException) {} catch(InvalidOperationException) {}
                        f.hasMeta=!String.IsNullOrWhiteSpace(f.expression);
                    }
                    if(!f.hasMeta && tag.StartsWith(FormulaTag)) {
                        f.expression=tag.Substring(FormulaTag.Length);
                    } else if(!f.hasMeta && !tag.StartsWith(ReferenceTag)) {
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
                f.id=id;
                f.text=cc.ShowingPlaceholderText?"":(cc.Range.Text??"").TrimEnd('\r','\n','\a');
                fields.Add(f);
                controls[id]=cc;
            }
        }
        internal string Snapshot() { return Engine.Json.Serialize(fields); }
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
        static string Tag(Field f) {
            if(!f.calc) return VariableTag+f.name;
            // Keep a portable formula when it fits in Word's 64-character tag.
            // Never evaluate a truncated expression as a backup.
            return f.expression.Length<=64-FormulaTag.Length && f.expression.IndexOfAny(new[]{'\r','\n'})<0
                ?FormulaTag+f.expression:ReferenceTag+f.id;
        }
        void Save(Field f,Word.ContentControl cc) {
            string key=Key(f.id), tag=Tag(f);
            string backup=f.calc?Engine.Json.Serialize(new {f.name,f.expression,f.format}):tag;
            if(meta.ContainsKey(key)) {
                if(meta[key].Value!=backup) meta[key].Value=backup;
            } else meta[key]=doc.Variables.Add(key,backup);
            // Word shows the title on the bounding box. Persist the data before clearing it.
            if(cc.Tag!=tag) cc.Tag=tag;
            if(!String.IsNullOrEmpty(cc.Title)) cc.Title="";
            if(cc.Appearance!=Word.WdContentControlAppearance.wdContentControlBoundingBox)
                cc.Appearance=Word.WdContentControlAppearance.wdContentControlBoundingBox;
            if(f.calc && !cc.LockContents) cc.LockContents=true;
        }
        internal Result Inspect() { return Engine.Run(fields); }
        internal Result Calculate(bool manual) {
            var result=Engine.Run(fields);
            Apply(result,null,manual);
            return result;
        }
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
                bool changed=f.calc ? f.display!=f.text : editing && (old==null || old.text!=f.text);
                if(!f.calc) {
                    if(changed) Write(cc,f.text);
                } else if(f.display!=f.text || old==null) { Write(cc,f.display); updated++; }
                if(old==null || (highlight && (changed || manual || missing))) SetHighlight(f,cc,highlight);
            }
            result.updated=updated;
            result.adopted=adopted;
            if(manual) {
                doc.Application.StatusBar="WordCalc updated "+updated+" fields.";
                if(result.problems.Length>0) Notice.Info(new WindowOwner(doc.Application.ActiveWindow.Hwnd),"Calculation Problems",result.Summary);
            }
        }
        internal string Repair() {
            int tags=0,removed=0;
            foreach(var f in fields) {
                var cc=controls[f.id];
                if((!f.calc || !String.IsNullOrEmpty(f.expression)) && cc.Tag!=Tag(f)) tags++;
            }
            var result=Engine.Run(fields);
            Apply(result,null,false);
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
        static Word.WdColorIndex HighlightColor(Field field) {
            return field.calc?Word.WdColorIndex.wdGray25:Word.WdColorIndex.wdTurquoise;
        }
        static bool IsHighlighted(Field field,Word.WdColorIndex color) {
            return color==HighlightColor(field) || (field.calc && color==Word.WdColorIndex.wdBrightGreen);
        }
        internal static bool ReadHighlight(Word.Document document) {
            try { return document.Variables[HighlightKey].Value=="1"; }
            catch(System.Runtime.InteropServices.COMException) {
                // Older documents store highlighting only on the fields themselves.
                return new DocumentData(document).Highlighted;
            }
        }
        internal bool Highlighted {
            get {return highlightSetting!=null ? highlightSetting.Value=="1" : fields.Any(f=>IsHighlighted(f,controls[f.id].Range.HighlightColorIndex));}
        }
        static void SetHighlight(Field item,Word.ContentControl cc,bool enabled) {
            var current=cc.Range.HighlightColorIndex;
            var color=enabled?HighlightColor(item):Word.WdColorIndex.wdNoHighlight;
            if(current==color || (!enabled && !IsHighlighted(item,current))) return;
            Unlocked(cc,delegate { cc.Range.HighlightColorIndex=color; });
        }
        internal void Highlight(bool enabled) {
            foreach(var item in fields) {
                var cc=controls[item.id];
                if(!item.calc || !String.IsNullOrEmpty(item.expression)) Save(item,cc);
                SetHighlight(item,cc,enabled);
            }
            string value=enabled?"1":"0";
            if(highlightSetting==null) highlightSetting=doc.Variables.Add(HighlightKey,value);
            else highlightSetting.Value=value;
        }
        internal Result Prepare(Field f,Field original,bool preview=false) {
            var list=fields.ToList();
            if(original==null) list.Add(f);
            return Engine.Run(list,f,original==null?null:original.name,preview);
        }
        internal void SetValue(string id,string text) {
            var f=Find(id);
            if(f.calc) throw new Exception("Edit the formula to change its result.");
            if(text!=f.text) Write(controls[id],text);
        }
        internal static void InsertVariable(Word.Document doc) {
            // Variable entry needs the document only when validating and saving.
            var f=new Field{id="new"};
            DocumentData data=null;
            using(var dialog=new Editor(f,null,preview=>{
                data=new DocumentData(doc);
                return data.Prepare(f,null);
            })) {
                if(dialog.ShowDialog(new WindowOwner(doc.Application.ActiveWindow.Hwnd))==DialogResult.OK)
                    data.Commit(dialog.Output,f);
            }
        }
        internal void Edit(Field original,bool calc,IWin32Window owner=null) {
            var f=original==null?new Field{id="new",calc=calc}:original.Copy();
            Result result=null;
            using(var dialog=new Editor(f,fields,preview=>Prepare(f,original,preview))) {
                if(dialog.ShowDialog(owner??new WindowOwner(doc.Application.ActiveWindow.Hwnd))!=DialogResult.OK) return;
                result=dialog.Output;
            }
            Commit(result,f,owner==null);
        }
        internal void Commit(Result result,Field f,bool manual=true) {
            bool inserted=f.id=="new";
            if(f.id=="new") {
                var range=doc.Application.Selection.Range;
                if(range.StoryType!=Word.WdStoryType.wdMainTextStory || range.ParentContentControl!=null)
                    throw new Exception("Place the cursor in the document body outside an existing control.");
                range.Collapse(Word.WdCollapseDirection.wdCollapseEnd);
                var cc=doc.ContentControls.Add(Word.WdContentControlType.wdContentControlText,range);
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
