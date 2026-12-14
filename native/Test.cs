using System;
using System.Collections.Generic;
namespace WordCalc {
    class Test {
        static void Main() {
            var v=new Field{id="1",name="price",text="12.5"};
            var c=new Field{id="2",calc=true,name="amount",expression="price*2"};
            var d=new Field{id="3",calc=true,expression="SUM(amount, 5)"};
            var fields=new List<Field>{v,c,d};
            var r=Engine.Run(fields);

            if(r.fields[2].display!="30") throw new Exception("chain");
            var edit=v.Copy();
            edit.name="cost";
            r=Engine.Run(fields,edit,"price");
            if(r.fields[1].expression!="cost*2" || r.fields[2].display!="30") throw new Exception("rename");
            c.expression="amount+1";
            if(Engine.Run(fields).fields[1].display!="#CYCLE!") throw new Exception("cycle");
            c.expression="DATE(2026,1,9)";
            c.format.date="yyyy-mm-dd";
            if(Engine.Run(fields).fields[1].display!="2026-01-09") throw new Exception("date");
            edit.name="amount";
            try {Engine.Run(fields,edit,"price");throw new Exception("duplicate");} catch(ArgumentException) {}
            var catalog=Engine.Run(fields,null,null,false,true).functions;
            if(catalog.Length<40) throw new Exception("Missing functions");
            Console.WriteLine("Function catalog: "+catalog.Length);
            var copy=v.Copy();copy.id="4";
            fields.Add(copy);
            var copyCalc=c.Copy();copyCalc.id="5"; copyCalc.name="";
            fields.Add(copyCalc);
            r=Engine.Run(fields);
            if(r.fields[3].name!="2__price" || r.fields[4].name!="2__amount") throw new Exception("copy");
            var prefixed=d.Copy();
            prefixed.visual=true;
            prefixed.expression="2__price(3+1)";
            if(Engine.Run(r.fields,prefixed,"",true).fields[2].display!="50") throw new Exception("Prefixed preview");
            fields.RemoveRange(3,2);
            c.format=new Format{decimals=2};
            var formula=c.Copy();
            formula.expression=" = SIGMA(i,1,3,i^2) / SQRT(4)";
            r=Engine.Run(fields,formula,"amount",true);
            if(r.offset!=3 || r.tree.@operator!="/" || r.fields[1].display!="7.00") throw new Exception("preview");
            formula.expression="INTEGRAL(x,0,1,x)";
            if(Engine.Run(fields,formula,"amount",true).fields[1].display!="0.50") throw new Exception("integral");
            formula.expression="missing/2";
            if(Engine.Run(fields,formula,"amount",true).problems[0].controlId!="2") throw new Exception("issue");
            formula.visual=true;
            formula.expression="2price + |(-5)|";
            r=Engine.Run(fields,formula,"amount",true);
            if(r.fields[1].display!="30.00" || r.normalized==null) throw new Exception("Natural math");
            formula.expression="price(3+1)";
            if(Engine.Run(fields,formula,"amount",true).fields[1].display!="50.00") throw new Exception("Implied multiplication");
            Console.WriteLine("Native formula bridge tests passed.");
        }
    }
}
