using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using Microsoft.Win32;
using System.Windows.Forms;

[assembly: AssemblyTitle("WordCalc")]
[assembly: AssemblyProduct("WordCalc")]
[assembly: AssemblyDescription("Offline calculations for Microsoft Word")]
[assembly: AssemblyCompany("Md. Akram Hossain")]
[assembly: AssemblyVersion("1.9.13.0")]

namespace WordCalc {
    internal static class Setup {
        const string Clsid="{8F6956A9-CF66-479A-BDF5-511E1076CD6A}";
        const string ProgId="WordCalc.Native";
#if SETUP_TEST
        const string Classes=@"Software\WordCalcSetupTest\Classes\";
        const string WordKey=@"Software\WordCalcSetupTest\Word";
#else
        const string Classes=@"Software\Classes\";
        const string WordKey=@"Software\Microsoft\Office\Word\Addins\"+ProgId;
#endif
        const string ClassKey=Classes+@"CLSID\"+Clsid;
        static void Set(string key,string name,object value) {
            using(var k=Registry.CurrentUser.CreateSubKey(key)) k.SetValue(name,value);
        }
        internal static void Register(string path) {
            const string server=ClassKey+@"\InprocServer32";
            Set(Classes+ProgId+@"\CLSID","",Clsid);
            Set(ClassKey,"","WordCalc.Addin");
            Set(ClassKey+@"\ProgId","",ProgId);
            Set(server,"","mscoree.dll");
            Set(server,"ThreadingModel","Both");
            Set(server,"Class","WordCalc.Addin");
            Set(server,"Assembly",AssemblyName.GetAssemblyName(path).FullName);
            Set(server,"RuntimeVersion","v4.0.30319");
            Set(server,"CodeBase",new Uri(path).ToString());
            Set(WordKey,"FriendlyName","WordCalc Native");
            Set(WordKey,"Description","Offline variables and calculations for Word");
            Set(WordKey,"LoadBehavior",3);
        }
        static readonly string[] RegistrationKeys={WordKey,ClassKey,Classes+ProgId};
        internal static bool Registered() {
            foreach(string key in RegistrationKeys)
                using(var k=Registry.CurrentUser.OpenSubKey(key)) if(k!=null) return true;
            return false;
        }
        internal static void Unregister() {
            foreach(string key in RegistrationKeys)
                Registry.CurrentUser.DeleteSubKeyTree(key,false);
        }
        [STAThread] static int Main(string[] args) {
            try {
                if(args.Length==0) {
                    Process.Start(new ProcessStartInfo("winword.exe"){UseShellExecute=true});
                    return 0;
                }
                switch(args[0]) {
                    case "/register":
                        string path=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"WordCalc.dll");
                        if(!File.Exists(Path.Combine(Environment.SystemDirectory,"Chakra.dll"))) return 3;
                        Register(path);
                        return 0;
                    case "/unregister":
                        Unregister();
#if SETUP_TEST
                        Registry.CurrentUser.DeleteSubKeyTree(@"Software\WordCalcSetupTest",false);
#endif
                        return 0;
                    default: return 1;
                }
            } catch(Exception ex) {
                if(args.Length==0) MessageBox.Show("Open desktop Word to use WordCalc on the Home tab.\n\n"+ex.Message,
                    "WordCalc",MessageBoxButtons.OK,MessageBoxIcon.Warning);
                return 1;
            }
        }
    }
}
