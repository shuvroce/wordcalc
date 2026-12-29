using System;
using System.Linq;
using System.Text.RegularExpressions;

namespace WordCalc {
    internal static partial class Engine {
        static int Rank(object v) { return v is double?0:v is string?1:2; }
        static int Compare(object a,object b) {
            int diff=Rank(a)-Rank(b);
            if(diff!=0) return diff;
            if(a is string) return StringComparer.OrdinalIgnoreCase.Compare((string)a,(string)b);
            return Number(a).CompareTo(Number(b));
        }
        static double Power(double x,double y) {
            if(x==0 && y<0) throw new FormulaError("#DIV/0!");
            return Finite(Math.Pow(x,y));
        }
        static object Binary(string op,object a,object b) {
            switch(op) {
                case "&": return Text(a)+Text(b);
                case "=": return Compare(a,b)==0;
                case "<>": return Compare(a,b)!=0;
                case ">": return Compare(a,b)>0;
                case "<": return Compare(a,b)<0;
                case ">=": return Compare(a,b)>=0;
                case "<=": return Compare(a,b)<=0;
                case "+": return Finite(Number(a)+Number(b));
                case "-": return Finite(Number(a)-Number(b));
                case "*": return Finite(Number(a)*Number(b));
                case "/":
                    double divisor=Number(b);
                    if(divisor==0) throw new FormulaError("#DIV/0!");
                    return Finite(Number(a)/divisor);
                case "^": return Power(Number(a),Number(b));
                default: throw new FormulaError("#ERROR!");
            }
        }
        internal static object Evaluate(Expression node,Func<string,object> resolve) {
            System.Runtime.CompilerServices.RuntimeHelpers.EnsureSufficientExecutionStack();
            switch(node.kind) {
                case "name": return resolve(node.name);
                case "unary": return (node.@operator=="-"?-1:1)*Number(Evaluate(node.operand,resolve));
                case "percent": return Number(Evaluate(node.operand,resolve))/100;
                case "binary": return Binary(node.@operator,Evaluate(node.left,resolve),Evaluate(node.right,resolve));
                case "call": return Call(node,resolve);
                default: return node.value;
            }
        }
        static object Call(Expression node,Func<string,object> resolve) {
            string name=node.name.ToUpperInvariant();
            var args=node.args;
            FunctionInfo info;
            if(!Functions.TryGetValue(name,out info)) throw new FormulaError("#NAME?",name);
            if(args.Length<info.minArgs || args.Length>info.maxArgs || (name=="IFS" && args.Length%2!=0))
                throw new FormulaError("#VALUE!","Expected "+info.signature);
            // Branches and locally bound expressions must stay unevaluated until selected.
            switch(name) {
                case "IF":
                    if(Logical(Evaluate(args[0],resolve))) return Evaluate(args[1],resolve);
                    return args.Length==3?Evaluate(args[2],resolve):false;
                case "IFS":
                    for(int i=0;i<args.Length;i+=2)
                        if(Logical(Evaluate(args[i],resolve))) return Evaluate(args[i+1],resolve);
                    throw new FormulaError("#N/A","No IFS condition was true.");
                case "IFERROR":
                    try { return Evaluate(args[0],resolve); }
                    catch(FormulaError) { return Evaluate(args[1],resolve); }
                case "SIGMA": case "INTEGRAL": case "DERIVATIVE":
                    return Calculus(name,args,resolve);
            }
            var value=Builtin(name,args.Select(a=>Evaluate(a,resolve)).ToArray());
            if(value is double) Finite((double)value);
            return value;
        }
        static double Calculus(string name,Expression[] args,Func<string,object> resolve) {
            if(args[0].kind!="name") throw new FormulaError("#VALUE!",name+" needs a variable name first");
            string variable=args[0].name;
            double point=0;
            Func<string,object> local=id=>String.Equals(id,variable,StringComparison.OrdinalIgnoreCase)?point:resolve(id);
            Func<double,double> sample=x=>{
                point=x;
                return Number(Evaluate(args[args.Length-1],local));
            };
            if(name=="DERIVATIVE") {
                double x=Number(resolve(variable));
                double h=Math.Pow(2,-52.0/3)*Math.Max(1,Math.Abs(x));
                return Finite((sample(x-2*h)-8*sample(x-h)+8*sample(x+h)-sample(x+2*h))/(12*h));
            }
            double start=Number(Evaluate(args[1],resolve)), end=Number(Evaluate(args[2],resolve));
            if(name=="SIGMA") {
                start=Math.Truncate(start);
                end=Math.Truncate(end);
                if(end-start>100000) throw new FormulaError("#NUM!","SIGMA range is too large");
                double sum=0;
                for(int i=0;i<=end-start;i++) sum+=sample(start+i);
                return Finite(sum);
            }
            if(start==end) return 0;
            const int steps=1000;
            double low=Math.Min(start,end), high=Math.Max(start,end), step=(high-low)/steps;
            double total=sample(low)+sample(high);
            for(int i=1;i<steps;i++) total+=sample(low+i*step)*(i%2==0?2:4);
            return Finite((end<start?-1:1)*(step/3)*total);
        }
        static double Round(double x,double digits,string mode) {
            double factor=Math.Pow(10,Math.Max(-300,Math.Min(300,Math.Truncate(digits))));
            double scaled=Double.Parse(Finite(x*factor).ToString("G15",Invariant),Invariant);
            if(mode=="ROUND") return Math.Round(scaled,MidpointRounding.AwayFromZero)/factor;
            if(mode=="ROUNDDOWN") return Math.Truncate(scaled)/factor;
            return Math.Sign(scaled)*Math.Ceiling(Math.Abs(scaled))/factor;
        }
        static object Builtin(string name,object[] a) {
            switch(name) {
                case "SUM": return a.Select(Number).Sum();
                case "PRODUCT": return a.Aggregate(1d,(product,item)=>product*Number(item));
                case "AVERAGE": return a.Select(Number).Average();
                case "MIN": return a.Select(Number).Min();
                case "MAX": return a.Select(Number).Max();
                case "COUNT": return (double)a.Count(v=>{ double n; return !(v is string) || Numeric((string)v,out n); });
                case "AND": return a.All(Logical);
                case "OR": return a.Any(Logical);
                case "NOT": return !Logical(a[0]);
                case "CONCAT": return String.Concat(a.Select(Text));
                case "LEN": return (double)Text(a[0]).Length;
                case "UPPER": return Text(a[0]).ToUpperInvariant();
                case "LOWER": return Text(a[0]).ToLowerInvariant();
                case "TRIM": return Regex.Replace(Text(a[0]).Trim()," +"," ");
                case "LEFT": case "RIGHT": case "MID":
                    string text=Text(a[0]);
                    double start=name=="MID"?Number(a[1]):1;
                    double count=a.Length==1?1:Number(a[a.Length-1]);
                    if(start<1 || count<0) throw new FormulaError("#VALUE!");
                    int offset=(int)Math.Min(start-1,text.Length);
                    int length=(int)Math.Min(count,text.Length-offset);
                    return text.Substring(name=="RIGHT"?text.Length-length:offset,length);
                case "PI": return Math.PI;
                case "TODAY": return (DateTime.Today-Epoch).TotalDays;
            }
            double x=Number(a[0]), y=a.Length>1?Number(a[1]):0;
            switch(name) {
                case "TEXT": return Fixed(x,(int)Math.Min(20,Math.Max(0,y)));
                case "ROUND": case "ROUNDUP": case "ROUNDDOWN": return Round(x,y,name);
                case "INT": return Math.Floor(x);
                case "MOD":
                    if(y==0) throw new FormulaError("#DIV/0!");
                    return x-y*Math.Floor(x/y);
                case "ABS": return Math.Abs(x);
                case "POWER": return Power(x,y);
                case "SQRT": return Math.Sqrt(x);
                case "ROOT":
                    if(x<=0 || (y<0 && x%2!=1)) throw new FormulaError("#NUM!");
                    return Math.Sign(y)*Math.Pow(Math.Abs(y),1/x);
                case "EXP": return Math.Exp(x);
                case "LN": return Math.Log(x);
                case "LOG":
                    if(a.Length==1) y=10;
                    if(x<=0 || y<=0) throw new FormulaError("#NUM!");
                    if(y==1) throw new FormulaError("#DIV/0!");
                    return Math.Log(x)/Math.Log(y);
                case "SIN": return Math.Sin(x);
                case "COS": return Math.Cos(x);
                case "TAN": return Math.Tan(x);
                case "ASIN": return Math.Asin(x);
                case "ACOS": return Math.Acos(x);
                case "ATAN": return Math.Atan(x);
                case "DATE":
                    try {
                        int year=checked((int)x);
                        if(year<0 || year>9999) throw new FormulaError("#NUM!");
                        var date=new DateTime(year<1900?year+1900:year,1,1);
                        return (date.AddMonths(checked((int)y-1)).AddDays(Math.Truncate(Number(a[2]))-1)-Epoch).TotalDays;
                    } catch(ArgumentOutOfRangeException) { throw new FormulaError("#NUM!"); }
                case "YEAR": case "MONTH": case "DAY":
                    if(x<0) throw new FormulaError("#NUM!");
                    var parts=DateAt(x);
                    return (double)(name=="YEAR"?parts.Year:name=="MONTH"?parts.Month:parts.Day);
                default: throw new FormulaError("#NAME?",name);
            }
        }
    }
}
