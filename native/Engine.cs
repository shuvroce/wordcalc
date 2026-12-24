using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Collections.Generic;

namespace WordCalc {
    internal class Format {
        public int? decimals=2;
        public bool thousands, percent;
        public string prefix = "", suffix = "", date;
    }
    internal class Field {
        public string id, name = "", text = "", expression = "", display;
        public bool calc, hasMeta, visual, pendingCopy;
        public object value;
        public Format format = new Format();
        public Field Copy() {
            var copy = (Field)MemberwiseClone();
            copy.format = Engine.Json.Deserialize<Format>(Engine.Json.Serialize(format));
            return copy;
        }
    }
    internal class Problem {
        public string controlId, label, message;
    }
    internal class FunctionInfo {
        public string group, name, signature, description;
        public int minArgs;
    }
    internal class Expression {
        public string kind, name, @operator;
        public int start, end;
        public Expression left, right, operand;
        public Expression[] args;
    }
    internal class Result {
        public string error;
        public List<Field> fields;
        public Problem[] problems;
        public Expression tree;
        public string normalized;
        public FunctionInfo[] functions;
        public int offset,adopted;
        public string Summary { get { return String.Join(Environment.NewLine,Array.ConvertAll(problems,p=>p.message)); } }
    }

    // JsRT has no browser, file or network host objects. Only the embedded
    // engine is compiled. Document text is passed as a string argument.
    internal static class Engine {
        internal static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
        const string Dll = "Chakra.dll";
        [DllImport(Dll)] static extern int JsCreateRuntime(int flags, IntPtr callback, out IntPtr runtime);
        [DllImport(Dll)] static extern int JsCreateContext(IntPtr runtime, out IntPtr context);
        [DllImport(Dll)] static extern int JsGetCurrentContext(out IntPtr context);
        [DllImport(Dll)] static extern int JsSetCurrentContext(IntPtr context);
        [DllImport(Dll,CharSet=CharSet.Unicode,ExactSpelling=true)]
        static extern int JsRunScript(string source, UIntPtr cookie, string url, out IntPtr result);
        [DllImport(Dll,CharSet=CharSet.Unicode,ExactSpelling=true)]
        static extern int JsPointerToString(string text, UIntPtr length, out IntPtr result);
        [DllImport(Dll)] static extern int JsStringToPointer(IntPtr value, out IntPtr data, out UIntPtr length);
        [DllImport(Dll)] static extern int JsCallFunction(IntPtr func, IntPtr[] args, ushort count, out IntPtr result);
        [DllImport(Dll)] static extern int JsDisposeRuntime(IntPtr runtime);
        [DllImport(Dll)] static extern int JsGetAndClearException(out IntPtr error);
        [DllImport(Dll)] static extern int JsConvertValueToString(IntPtr value, out IntPtr result);

        static string Read(IntPtr value) {
            IntPtr data; UIntPtr length;
            if (JsStringToPointer(value,out data,out length)!=0) throw new Exception("Invalid engine result.");
            return Marshal.PtrToStringUni(data,(int)length);
        }
        static void Check(int code) {
            if (code==0) return;
            IntPtr error, message;
            if (JsGetAndClearException(out error)==0 && JsConvertValueToString(error,out message)==0)
                throw new Exception(Read(message));
            throw new Exception("WordCalc runtime error " + code);
        }
        internal static Result Run(List<Field> fields, Field edit=null, string previous=null,bool preview=false,bool catalog=false) {
            var input=Json.Serialize(new {fields,edit,previous,preview,catalog});
            IntPtr runtime, context, old, fn, arg, value;
            Check(JsGetCurrentContext(out old));
            Check(JsCreateRuntime(0,IntPtr.Zero,out runtime));
            try {
                Check(JsCreateContext(runtime,out context));
                Check(JsSetCurrentContext(context));
                using(var reader=new StreamReader(typeof(Engine).Assembly.GetManifestResourceStream("engine.js")))
                    Check(JsRunScript(reader.ReadToEnd()+"\nWordCalc.run;",UIntPtr.Zero,"engine.js",out fn));
                Check(JsPointerToString(input,(UIntPtr)input.Length,out arg));
                Check(JsCallFunction(fn,new[]{fn,arg},2,out value));
                var result=Json.Deserialize<Result>(Read(value));
                if(result.error!=null) throw new ArgumentException(result.error);
                return result;
            } finally {
                JsSetCurrentContext(old);
                JsDisposeRuntime(runtime);
            }
        }
    }
}
