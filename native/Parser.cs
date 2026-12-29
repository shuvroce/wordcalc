using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace WordCalc {
    internal sealed class FormulaError : Exception {
        public readonly string Code;
        public FormulaError(string code,string detail=null) : base(detail??code) { Code=code; }
    }

    // Source offsets are UTF-16 indices, just like TextBox.SelectionStart.
    internal sealed class Parser {
        internal const string Identifier=@"(?:[1-9][0-9]*__)?[A-Za-z_][A-Za-z0-9_]*";
        static readonly Regex Lex=new Regex(@"\G(?:(?<id>"+Identifier+@")|(?<num>(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[Ee][+-]?[0-9]+)?)|(?<str>""(?:[^""]|"""")*"")|<>|<=|>=|[(),<>+*/^&%=×÷−≤≥≠-])");
        static readonly Dictionary<string,string> Symbols=new Dictionary<string,string>{
            {"×","*"},{"÷","/"},{"−","-"},{"≤","<="},{"≥",">="},{"≠","<>"}
        };
        static readonly Dictionary<string,int> Priority=new Dictionary<string,int>{
            {"=",1},{"<>",1},{"<",1},{">",1},{"<=",1},{">=",1},{"&",2},
            {"+",3},{"-",3},{"*",4},{"/",4},{"^",5}
        };
        readonly List<Match> tokens=new List<Match>();
        int index,depth;
        Parser(string text) {
            for(int i=0;i<text.Length;) {
                if(Char.IsWhiteSpace(text[i])) { i++; continue; }
                var token=Lex.Match(text,i);
                if(!token.Success) throw new FormulaError("#ERROR!","Invalid input at position "+(i+1));
                tokens.Add(token);
                i+=token.Length;
            }
        }
        string Peek {
            get {
                if(index==tokens.Count) return "";
                var raw=tokens[index].Value;
                string alias;
                return Symbols.TryGetValue(raw,out alias)?alias:raw;
            }
        }
        FormulaError Unexpected() {
            return new FormulaError("#ERROR!",index==tokens.Count?"Unexpected end of formula":"Unexpected "+Peek+" at position "+(tokens[index].Index+1));
        }
        internal static Expression Parse(string source) {
            var parser=new Parser(source);
            var tree=parser.Read(1);
            if(parser.Peek!="") throw parser.Unexpected();
            return tree;
        }
        Expression Read(int minimum) {
            if(++depth>128) throw new FormulaError("#NUM!","Formula nesting is too deep.");
            var node=Primary();
            int priority;
            while(Priority.TryGetValue(Peek,out priority) && priority>=minimum) {
                string op=Peek;
                index++;
                // All binary operators, including power, associate to the left.
                var right=Read(priority+1);
                node=new Expression{kind="binary",left=node,right=right,@operator=op,start=node.start,end=right.end};
            }
            depth--;
            return node;
        }
        Expression Primary() {
            string op=Peek;
            if(op=="") throw Unexpected();
            Match token=tokens[index];
            var node=new Expression{start=token.Index,end=token.Index+token.Length};
            if(op=="+" || op=="-") {
                index++;
                node.kind="unary";
                node.@operator=op;
                node.operand=Read(6);
                node.end=node.operand.end;
                return node;
            }
            if(op=="(") {
                index++;
                node=Read(1);
                if(Peek!=")") throw Unexpected();
                index++;
            } else if(token.Groups["num"].Success) {
                double number;
                if(!Double.TryParse(op,NumberStyles.Float,CultureInfo.InvariantCulture,out number) || Double.IsInfinity(number))
                    throw new FormulaError("#ERROR!","Invalid number "+op);
                node.kind="number"; node.value=number; index++;
            } else if(token.Groups["str"].Success) {
                node.kind="string"; node.value=op.Substring(1,op.Length-2).Replace("\"\"","\""); index++;
            } else if(token.Groups["id"].Success) {
                index++;
                bool boolean;
                if(Boolean.TryParse(op,out boolean)) { node.kind="boolean"; node.value=boolean; }
                else if(Peek!="(") { node.kind="name"; node.name=op; }
                else {
                    index++;
                    var args=new List<Expression>();
                    if(Peek!=")") {
                        while(true) {
                            args.Add(Read(1));
                            if(Peek!=",") break;
                            index++;
                        }
                    }
                    if(Peek!=")") throw Unexpected();
                    node.kind="call"; node.name=op; node.args=args.ToArray();
                    node.end=tokens[index++].Index+1;
                }
            } else throw Unexpected();
            while(Peek=="%") node=new Expression{kind="percent",operand=node,start=node.start,end=tokens[index++].Index+1};
            return node;
        }
        internal static string Rename(string text,string oldName,string newName) {
            Parser parser;
            try { parser=new Parser(text); } catch(FormulaError) { return text; }
            var output=new StringBuilder();
            int cursor=0;
            var list=parser.tokens;
            for(int i=0;i<list.Count;i++) {
                var token=list[i];
                if(!token.Groups["id"].Success || !String.Equals(token.Value,oldName,StringComparison.OrdinalIgnoreCase)
                   || (i+1<list.Count && list[i+1].Value=="(")) continue;
                output.Append(text,cursor,token.Index-cursor).Append(newName);
                cursor=token.Index+token.Length;
            }
            return output.Append(text,cursor,text.Length-cursor).ToString();
        }
    }
}
