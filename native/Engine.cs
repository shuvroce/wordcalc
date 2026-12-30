using System;
using System.Linq;
using System.Runtime.Serialization;
using System.Text.RegularExpressions;
using System.Collections.Generic;

namespace WordCalc {
    [DataContract]
    internal class Format {
        public Format Copy() { return (Format)MemberwiseClone(); }
        [DataMember(Order=0)] public int? decimals=2;
        [DataMember(Order=1)] public bool thousands;
        [DataMember(Order=2)] public bool percent;
        [DataMember(Order=3)] public string prefix="";
        [DataMember(Order=4)] public string suffix="";
        [DataMember(Order=5)] public string date;
        [OnDeserializing] void Defaults(StreamingContext context) {
            decimals=2; prefix=suffix="";
        }
    }
    // Only the three persisted properties belong in the portable Word tag.
    [DataContract]
    internal class Field {
        [DataMember(Order=0)] public string name="";
        [DataMember(Order=1)] public string expression="";
        [DataMember(Order=2)] public Format format=new Format();
        public string id, text="", display;
        public bool calc, hasMeta, pendingCopy;
        public object value;

        public Field Copy() {
            var copy = (Field)MemberwiseClone();
            copy.format = (format??new Format()).Copy();
            return copy;
        }
    }
    internal class Problem {
        public string controlId, label, message;
    }
    internal class FunctionInfo {
        public string group, name, signature, description;
        public int minArgs,maxArgs;
        public FunctionInfo(string group,string name,int min,int max,string signature,string description) {
            this.group=group; this.name=name; minArgs=min; maxArgs=max;
            this.signature=signature; this.description=description;
        }
    }
    internal class Expression {
        public string kind, name, @operator;
        public object value;
        public int start, end;
        public Expression left, right, operand;
        public Expression[] args;
    }
    internal class Result {
        public List<Field> fields;
        public Problem[] problems;
        public Expression tree;
        public string normalized;
        public int offset,adopted;
        public string Summary { get { return String.Join(Environment.NewLine,Array.ConvertAll(problems,p=>p.message)); } }
    }

    internal static partial class Engine {
        static readonly StringComparer Names=StringComparer.OrdinalIgnoreCase;
        static readonly Dictionary<string,FunctionInfo> Functions;
        static Engine() {
            Functions=Catalog.ToDictionary(f=>f.name,Names);
        }
        static bool ValidIdentifier(string name) {
            return !String.IsNullOrEmpty(name) && name.Length<=40 && Regex.IsMatch(name,@"\A"+Parser.Identifier+@"\z");
        }
        internal static string Validate(string name) {
            if(!ValidIdentifier(name)) return "Use up to 40 letters, digits or underscores. Start with a letter, underscore or copy prefix such as 2__.";
            if(Names.Equals(name,"TRUE") || Names.Equals(name,"FALSE") || Functions.ContainsKey(name))
                return name+" is reserved.";
            return null;
        }
        static string GenerateName(bool calc,HashSet<string> taken) {
            string name;
            do { name=(calc?"calc_":"var_")+Guid.NewGuid().ToString("N").Substring(0,6); }
            while(!taken.Add(name));
            return name;
        }
        internal static void NameLegacyFields(List<Field> fields) {
            // Use the existing Word control ID until saved, so repeated reads and
            // cancelled dialogs agree without writing to the document.
            if(!fields.Any(f=>String.IsNullOrWhiteSpace(f.name))) return;
            var taken=new HashSet<string>(fields.Select(f=>f.name),Names);
            foreach(var f in fields.Where(f=>String.IsNullOrWhiteSpace(f.name))) {
                string stem=(f.calc?"calc_":"var_")+f.id.TrimStart('-');
                f.name=stem;
                for(int i=2;!taken.Add(f.name);i++) f.name=stem+"_"+i.ToString(Invariant);
            }
        }
        static void AssignCopyNames(IEnumerable<Field> fields) {
            var taken=new HashSet<string>(fields.Select(f=>f.name),Names);
            var seen=new HashSet<string>(Names);
            // A paste can be above the source. Preserve document order in the result.
            foreach(var f in fields.OrderBy(f=>f.calc).ThenBy(f=>f.pendingCopy)) {
                if(String.IsNullOrWhiteSpace(f.name)) f.name=GenerateName(f.calc,taken);
                if(seen.Add(f.name)) continue;
                string stem=Regex.Replace(f.name.Trim(),@"^[1-9]\d*__","");
                string plain=Regex.Replace(stem,@"__\d+$","");
                if(plain!="") stem=plain;
                for(int i=2;;i++) {
                    string prefix=i.ToString(Invariant)+"__";
                    string candidate=prefix+stem.Substring(0,Math.Min(40-prefix.Length,stem.Length));
                    if(taken.Add(candidate)) { f.name=candidate; break; }
                }
            }
        }
        internal static Result Run(List<Field> fields,Field edit=null,string previous=null,bool preview=false) {
            // Keep dialog previews and canceled edits isolated from the document snapshot.
            var items=fields.Select(f=>f.Copy()).ToList();
            var result=new Result{fields=items};
            if(edit!=null) {
                var candidate=edit.Copy();
                candidate.name=(candidate.name??"").Trim();
                if(candidate.name=="") candidate.name=GenerateName(candidate.calc,new HashSet<string>(items.Select(f=>f.name),Names));
                else {
                    string error=Validate(candidate.name);
                    if(error!=null) throw new ArgumentException(error);
                    if(items.Any(f=>f.id!=edit.id && Names.Equals(f.name,candidate.name)))
                        throw new ArgumentException("The name "+candidate.name+" is already in use.");
                }
                if(candidate.calc) PrepareFormula(candidate,items,result,preview);
                int index=result.fields.FindIndex(f=>f.id==candidate.id);
                result.fields[index]=candidate;
                if(!String.IsNullOrEmpty(previous) && previous!=candidate.name)
                    foreach(var f in result.fields.Where(f=>f.calc && !String.IsNullOrEmpty(f.expression)))
                        f.expression=Parser.Rename(f.expression,previous,candidate.name);
            }
            AssignCopyNames(result.fields);
            result.problems=new Calculation(result.fields).Problems();
            return result;
        }

        // Each recalculation has its own dependency cache and active path.
        sealed class Calculation {
            readonly List<Field> fields;
            readonly Dictionary<string,Field> lookup=new Dictionary<string,Field>(Names);
            readonly Dictionary<Field,FormulaError> errors=new Dictionary<Field,FormulaError>();
            readonly List<Field> path=new List<Field>();
            internal Calculation(List<Field> fields) {
                this.fields=fields;
                foreach(var f in fields) {
                    f.value=f.calc?null:Variable(f.text);
                    if(!String.IsNullOrEmpty(f.name) && (!f.calc || !String.IsNullOrEmpty(f.expression)))
                        lookup[f.name]=f;
                }
            }
            object Resolve(string name) {
                Field field;
                if(!lookup.TryGetValue(name,out field)) throw new FormulaError("#NAME?",name);
                return Value(field);
            }
            object Value(Field f) {
                if(f.value!=null) return f.value;
                FormulaError error;
                if(errors.TryGetValue(f,out error)) throw error;
                int cycle=path.IndexOf(f);
                if(cycle>=0) {
                    error=new FormulaError("#CYCLE!");
                    for(int i=cycle;i<path.Count;i++) errors[path[i]]=error;
                    throw error;
                }
                path.Add(f);
                try {
                    var value=Evaluate(Parser.Parse(f.expression.Trim()),Resolve);
                    // Even an IFERROR inside the cycle cannot resolve its own reference.
                    if(errors.TryGetValue(f,out error)) throw error;
                    return f.value=value;
                } catch(FormulaError ex) { errors[f]=ex; throw; }
                catch(InsufficientExecutionStackException) { throw new FormulaError("#NUM!","Formula nesting is too deep."); }
                catch(OverflowException) { throw new FormulaError("#NUM!"); }
                finally { path.RemoveAt(path.Count-1); }
            }
            internal Problem[] Problems() {
                var problems=new List<Problem>();
                foreach(var f in fields) {
                    if(!f.calc) {
                        string issue=Validate(f.name);
                        if(issue!=null) problems.Add(new Problem{controlId=f.id,label=f.name,message=issue});
                    } else if(String.IsNullOrEmpty(f.expression)) {
                        f.display=f.text;
                        problems.Add(new Problem{controlId=f.id,label="Control "+f.id,message="This calculation has no stored formula. Run Repair to recover it."});
                    } else {
                        try { f.display=Display(Value(f),f.format); }
                        catch(FormulaError error) {
                            f.display=error.Code;
                            problems.Add(new Problem{controlId=f.id,label="="+f.expression,message=Describe(error)});
                        }
                    }
                }
                return problems.ToArray();
            }
            static string Describe(FormulaError error) {
                switch(error.Code) {
                    case "#NAME?": return "\""+error.Message+"\" is not a known variable or calculation name.";
                    case "#CYCLE!": return "This calculation depends on itself, directly or through other calculations.";
                    case "#DIV/0!": return "A division by zero was attempted.";
                    case "#NUM!": return "The result is not a valid number.";
                    case "#VALUE!": return error.Message==error.Code?"A value has the wrong type.":error.Message;
                    default: return error.Message;
                }
            }
        }
    }
}
