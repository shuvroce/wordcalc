using System;
using System.Linq;
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace WordCalc {
    internal static partial class Engine {
        const RegexOptions Ignore=RegexOptions.IgnoreCase|RegexOptions.CultureInvariant;
        const string Upper=@"(?:\((?<upper>[^()]*)\)|(?<upper>[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(?<upper>[^\s^()]+))";
        static string Strip(string body) {
            body=body.Trim();
            if(!body.StartsWith("(") || !body.EndsWith(")")) return body;
            int depth=0;
            for(int i=0;i<body.Length;i++) {
                if(body[i]=='(') depth++;
                if(body[i]==')' && --depth==0 && i<body.Length-1) return body;
            }
            return depth==0?body.Substring(1,body.Length-2).Trim():body;
        }
        internal static string Natural(string text) {
            var parts=text.Trim().Split('"');
            for(int i=0;i<parts.Length;i+=2) parts[i]=ConvertChunk(parts[i],0);
            return String.Join("\"",parts).Trim();
        }
        static string ConvertChunk(string s,int depth) {
            if(depth>64) throw new FormulaError("#NUM!","Too many nested math expressions.");
            Func<string,string> convert=part=>ConvertChunk(part,depth+1);
            s=s.Replace("≠","<>").Replace("≤","<=").Replace("≥",">=").Replace('×','*')
                .Replace('÷','/').Replace('−','-').Replace('⋅','*').Replace('·','*').Replace("-:","/");
            s=Regex.Replace(s,@"\barc(sin|cos|tan)\b",m=>"A"+m.Groups[1].Value.ToUpperInvariant(),Ignore);
            s=Regex.Replace(s,@"\b(sin|cos|tan)\s*\^\s*\(\s*-\s*1\s*\)\s*\(",m=>"A"+m.Groups[1].Value.ToUpperInvariant()+"(",Ignore);
            s=Regex.Replace(s,@"\blog\s*_\(?([A-Za-z0-9_]+)\)?\s*\(([^()]*)\)",m=>
                "LOG("+convert(m.Groups[2].Value)+", "+convert(m.Groups[1].Value)+")",Ignore);
            s=Regex.Replace(s,@"\broot\s*\(([^()]*)\)\s*\(([^()]*)\)",m=>
                "ROOT("+convert(m.Groups[1].Value)+", "+convert(m.Groups[2].Value)+")",Ignore);
            s=Regex.Replace(s,@"\|([^|]*)\|",m=>"ABS("+convert(m.Groups[1].Value)+")");
            s=Regex.Replace(s,@"^\s*sum\s*_\(\s*("+Parser.Identifier+@")\s*=\s*([^()]+)\)\s*\^\s*"+Upper+@"\s*([\s\S]*)$",m=>
                "SIGMA("+m.Groups[1].Value+", "+convert(m.Groups[2].Value.Trim())+", "+convert(m.Groups["upper"].Value)+", "+convert(Strip(m.Groups[3].Value))+")",Ignore);
            s=Regex.Replace(s,@"^\s*int\s*_(?:\((?<lower>[^()]*)\)|(?<lower>[^\s^()]+))\s*\^\s*"+Upper+@"\s*([\s\S]*?)\s*d\s*([A-Za-z])\s*$",m=>
                "INTEGRAL("+m.Groups[2].Value+", "+convert(m.Groups["lower"].Value)+", "+convert(m.Groups["upper"].Value)+", "+convert(Strip(m.Groups[1].Value))+")",Ignore);
            s=Regex.Replace(s,@"^\(\s*d\s*\)\s*/\s*\(\s*d\s*([A-Za-z])\s*\)\s*(\([\s\S]*\))$",m=>
                "DERIVATIVE("+m.Groups[1].Value+", "+convert(Strip(m.Groups[2].Value))+")",Ignore);
            s=Regex.Replace(s,@"_\(([^()]*)\)",m=>"_"+Regex.Replace(m.Groups[1].Value,@"\s+",""));
            s=Regex.Replace(s,@"(?<=[A-Za-z])\s+(?=[A-Za-z])","");
            s=Regex.Replace(s,@"("+Parser.Identifier+@")\s*\(",m=>m.Groups[1].Value+(Functions.ContainsKey(m.Groups[1].Value)?"(":"*("));
            s=Regex.Replace(s,@"\b[1-9]\d*__[A-Za-z_]\w*|(\d)\s*(?![eE][+-]?\d)([A-Za-z])",m=>
                m.Groups[1].Success?m.Groups[1].Value+"*"+m.Groups[2].Value:m.Value);
            s=Regex.Replace(s,@"(\d)\s*\(","$1*(");
            return Regex.Replace(s,@"\)\s*(?=[A-Za-z0-9(])",")*");
        }
        static void PrepareFormula(Field edit,IEnumerable<Field> fields,Result result,bool preview) {
            string raw=edit.expression;
            string text=raw.Trim();
            int offset=raw.Length-raw.TrimStart().Length;
            if(text.StartsWith("=")) {
                text=text.Substring(1);
                offset+=1+text.Length-text.TrimStart().Length;
                text=text.TrimStart();
            }
            if(text.Length==0) throw new ArgumentException("Enter a formula.");
            if(!text.Contains("□")) {
                bool convert;
                try {
                    var root=Parser.Parse(text);
                    convert=(root.kind=="call" && !Functions.ContainsKey(root.name)) ||
                        Regex.IsMatch(text,@"\b(?:arcsin|arctan|arccos|log\s*_\w+)\s*\(|\b(?:sin|cos|tan)\s*\^\s*\(-1\)",Ignore) ||
                        fields.Any(f=>ValidIdentifier(f.name) && Regex.IsMatch(text,@"\b"+Regex.Escape(f.name)+@"\s*\(",Ignore));
                } catch(FormulaError) { convert=true; }
                if(convert) {
                    try {
                        var converted=Natural(text);
                        Parser.Parse(converted);
                        if(converted!=text) { result.normalized=text=converted; offset=0; }
                    } catch(FormulaError) { /* Keep unfinished input for the diagnostic. */ }
                }
            }
            edit.expression=text;
            if(preview) {
                result.offset=offset;
                try { result.tree=Parser.Parse(text.Replace('□','_')); }
                catch(FormulaError) { /* Fall back to plain text until parsing succeeds. */ }
            }
        }
    }
}
