using System;
using System.Globalization;
using System.Numerics;
using System.Text.RegularExpressions;

namespace WordCalc {
    internal static partial class Engine {
        static readonly CultureInfo Invariant=CultureInfo.InvariantCulture;
        static readonly DateTime Epoch=new DateTime(1899,12,30);
        static double Finite(double value) {
            if(Double.IsNaN(value) || Double.IsInfinity(value)) throw new FormulaError("#NUM!");
            return value;
        }
        static bool Numeric(string text,out double value) {
            return Double.TryParse(text,NumberStyles.Float,Invariant,out value) && !Double.IsInfinity(value) && !Double.IsNaN(value);
        }
        internal static object Variable(string raw) {
            var text=(raw??"").Replace('\u00a0',' ').Trim();
            if(text=="") return 0d;
            bool boolean;
            if(Boolean.TryParse(text,out boolean)) return boolean;
            double number;
            if(Regex.IsMatch(text,@"^-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$") && Numeric(text,out number)) return number;
            if(Regex.IsMatch(text,@"^-?[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?$") && Numeric(text.Replace(",",""),out number)) return number;
            return text;
        }
        static double Number(object value) {
            if(value is double) return (double)value;
            if(value is bool) return (bool)value?1:0;
            double number;
            if(Numeric((string)value,out number)) return number;
            throw new FormulaError("#VALUE!",value+" is not a number");
        }
        static bool Logical(object value) {
            if(value is bool) return (bool)value;
            if(value is double) return (double)value!=0;
            bool result;
            if(Boolean.TryParse((string)value,out result)) return result;
            throw new FormulaError("#VALUE!",value+" is not a boolean");
        }
        static string General(double value) {
            if(value==0) return "0";
            string s=value.ToString("G15",Invariant);
            int pos=s.IndexOf('E');
            if(pos<0) return s;
            int exponent=Int32.Parse(s.Substring(pos+1),Invariant);
            if(exponent>=-6 && exponent<0)
                return (value<0?"-":"")+"0."+new string('0',-1-exponent)+s.Substring(0,pos).TrimStart('-').Replace(".","");
            return s.Substring(0,pos+1)+exponent.ToString(Invariant);
        }
        static string Text(object value) {
            if(value is bool) return (bool)value?"TRUE":"FALSE";
            return value is string?(string)value:General((double)value);
        }
        // Round the binary value only once, including when 16-20 digits are requested.
        static string Fixed(double value,int places) {
            double abs=Math.Abs(value);
            if(abs>=1e21) return General(value);
            long bits=BitConverter.DoubleToInt64Bits(abs);
            int exponent=(int)(bits>>52);
            long significand=bits&((1L<<52)-1);
            if(exponent!=0) significand+=1L<<52;
            int shift=Math.Max(exponent,1)-1075;
            BigInteger scaled=significand*BigInteger.Pow(10,places);
            if(shift<0) scaled=(scaled+(BigInteger.One<<(-shift-1)))>>(-shift);
            else scaled<<=shift;
            string digits=scaled.ToString(Invariant).PadLeft(places+1,'0');
            if(places>0) digits=digits.Insert(digits.Length-places,".");
            return value<0?"-"+digits:digits;
        }
        static DateTime DateAt(double serial) {
            try { return Epoch.AddDays(Math.Floor(serial)); }
            catch(ArgumentOutOfRangeException) { throw new FormulaError("#NUM!"); }
        }
        internal static string Display(object value,Format format) {
            if(!(value is double)) return Text(value);
            double number=(double)value;
            if(!String.IsNullOrEmpty(format.date)) {
                var date=DateAt(number);
                return Regex.Replace(format.date,"yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d",m=>{
                    string token=m.Value.Replace('m','M');
                    return date.ToString(token.Length==1?"%"+token:token,Invariant);
                });
            }
            if(format.percent) number=Finite(number*100);
            int? places=format.decimals;
            if(!places.HasValue && format.percent) places=2;
            string body=places.HasValue?Fixed(number,Math.Max(0,Math.Min(20,places.Value))):General(number);
            if(body.Contains(".") && !body.Contains("E")) body=body.TrimEnd('0').TrimEnd('.');
            if(body=="-0") body="0";
            if(format.thousands && !body.Contains("E")) {
                int end=body.IndexOf('.');
                if(end<0) end=body.Length;
                for(int i=end-3;i>(body[0]=='-'?1:0);i-=3) body=body.Insert(i,",");
            }
            return format.prefix+body+(format.percent?"%":"")+format.suffix;
        }
    }
}
