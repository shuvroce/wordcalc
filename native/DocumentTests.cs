using System;
using System.Collections.Generic;
using System.Linq;

namespace WordCalc {
    internal static class DocumentTests {
        static void Equal(object actual,object expected) {
            if(!Object.Equals(actual,expected)) throw new Exception("Expected "+expected+", got "+actual);
        }
        static Field Variable(string name,string text) {
            return new Field{id=Guid.NewGuid().ToString(),name=name,text=text};
        }
        static Field Calc(string expression,string name="") {
            return new Field{id=Guid.NewGuid().ToString(),calc=true,name=name,expression=expression};
        }
        static Result Compute(params Field[] fields) {
            return Engine.Run(fields.ToList());
        }
        internal static void Run() {
            Equal(Engine.Variable("  "),0d);
            Equal(Engine.Variable("42"),42d);
            Equal(Engine.Variable("-3.5"),-3.5d);
            Equal(Engine.Variable("1,234.50"),1234.5d);
            Equal(Engine.Variable("1.5e3"),1500d);
            Equal(Engine.Variable("true"),true);
            Equal(Engine.Variable("FALSE"),false);
            Equal(Engine.Variable("hello"),"hello");
            Equal(Engine.Variable("1,23"),"1,23");
            Equal(Engine.Variable("12 apples"),"12 apples");
            foreach(var name in new[]{"subtotal","_rate2","2__unit","10___cost"})
                Equal(Engine.Validate(name),null);
            foreach(var name in new[]{"","SUM","true","2bad","has space","2__3__cost","2__","2","2.5__x","2e3"})
                Equal(Engine.Validate(name)!=null,true);
            Equal(Parser.Rename("Rate + rate2","rate","tax"),"tax + rate2");
            Equal(Parser.Rename("2__X + 12__x & \"2__x\"","2__x","3__qty"),"3__qty + 12__x & \"2__x\"");
            Equal(Parser.Rename("rate * 2 + \"rate\" + SUM(rate, 1)","rate","tax"),"tax * 2 + \"rate\" + SUM(tax, 1)");
            Equal(Parser.Rename("sum + SUM(2,3)","sum","x"),"x + SUM(2,3)");

            var result=Compute(Calc("net*1.2","gross"),Calc("subtotal-discount","net"),
                Calc("GROSS+1"),Variable("Subtotal","100"),Variable("discount","10"));
            Equal(result.fields[2].display,"109");
            Equal(Compute(Calc("2__p+10__P+2e3+2.5"),Variable("2__P","4"),Variable("10__p","5")).fields[0].display,"2011.5");
            Equal(Compute(Calc("DERIVATIVE(x,x^2)"),Variable("x","3")).fields[0].display,"6");
            Equal(Compute(Calc("DERIVATIVE(x,SIN(x))"),Variable("x","0")).fields[0].display,"1");
            Equal(Compute(Calc("TODAY()")).fields[0].value,(DateTime.Today-new DateTime(1899,12,30)).TotalDays);
            result=Compute(Calc("a+1"),Calc("b+1","a"),Calc("a+1","b"),Calc("ghost"),Calc("IFERROR(a,3)"));
            Equal(result.problems.Length,4);
            Equal(result.fields.Count(f=>f.display=="#CYCLE!"),3);
            Equal(result.fields[3].display,"#NAME?");
            Equal(result.fields[4].display,"3");
            var missing=Calc(null);
            missing.text="123";
            Equal(Compute(missing).fields[0].display,"123");
            Equal(Compute(missing).problems.Length,1);

            result=Compute(Variable("price","10"),Variable("price","11"),Calc("price","2__price"),Calc("price"),Calc("price"));
            Equal(result.fields[1].name,"3__price");
            Equal(result.fields[4].display,"10");
            Equal(result.fields[4].name.StartsWith("calc_"),true);
            Equal(result.fields[3].name!=result.fields[4].name,true);
            var blank=Variable("  ","3");
            var generated=Engine.Run(new List<Field>{blank,Calc("old*2")},blank,"old");
            Equal(generated.fields[0].name.StartsWith("var_"),true);
            Equal(generated.fields[1].display,"6");
            result=Compute(Variable("price__2","8"),Variable("2__price","5"),Variable("2__price","3"),
                Calc("price__2 + 2__price","2__sum"),Calc("2__sum + 3__price"));
            Equal(result.fields[2].name,"3__price");
            Equal(result.fields[4].display,"16");
            var stem=new string('x',40);
            Equal(Compute(Calc("1",stem),Calc("1",stem)).fields[1].name.Length,40);
            var pasted=Calc("1","amount");
            pasted.pendingCopy=true;
            Equal(Compute(pasted,Calc("2","amount")).fields[0].name,"2__amount");
            Equal(pasted.name,"amount");

            Equal(Engine.Display(1d/3,new Format()),"0.33");
            Equal(Engine.Display(1d/3,new Format{decimals=null}),"0.333333333333333");
            Equal(Engine.Display(-0.001,new Format()),"0");
            Equal(Engine.Display(120d,new Format{decimals=0}),"120");
            Equal(Engine.Display(100.1,new Format{decimals=4}),"100.1");
            Equal(Engine.Display(1234.5678,new Format{thousands=true}),"1,234.57");
            Equal(Engine.Display(-1234d,new Format{thousands=true}),"-1,234");
            Equal(Engine.Display(0.125,new Format{percent=true}),"12.5%");
            Equal(Engine.Display(12d,new Format{prefix="$"}),"$12");
            Equal(Engine.Display(3d,new Format{suffix=" kg"}),"3 kg");
            Equal(Engine.Display("n/a",new Format{prefix="$"}),"n/a");
            Equal(Engine.Display(true,new Format()),"TRUE");
            var date=Calc("DATE(2024,3,9)");
            date.format.date="d mmm yyyy";
            Equal(Compute(date).fields[0].display,"9 Mar 2024");
            date.format.date="dddd, mmmm d, yyyy";
            Equal(Compute(date).fields[0].display,"Saturday, March 9, 2024");
            Equal(Compute(Calc("DATE(1970,1,1)")).fields[0].display,"25569");
            Equal(Compute(Calc("DATE(1900,3,1)")).fields[0].display,"61");
            Equal(Compute(Calc("1/3","third"),Calc("third*3")).fields[1].display,"1");
            Console.WriteLine("Document calculations and formatting passed.");
        }
    }
}
