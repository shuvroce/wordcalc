import { build } from "esbuild";
await build({
  entryPoints:["native/bridge.js"], outfile:"release/native-build/engine.js",
  bundle:true, globalName:"WordCalc", target:"es2015", format:"iife", charset:"ascii",
  banner:{js:`if(!Array.prototype.flatMap) Array.prototype.flatMap=function(fn){ return [].concat.apply([],this.map(fn)); };
  if(!Object.fromEntries) Object.fromEntries = function(entries){
    var result={}; entries.forEach(function(pair){result[pair[0]]=pair[1]}); return result;
  };
  if(!String.prototype.padStart) String.prototype.padStart=function(n,ch){
    var value=String(this); while(value.length<n)value=ch+value;return value;
  };`}
});
