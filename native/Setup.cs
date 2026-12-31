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
[assembly: AssemblyVersion("1.16.5.0")]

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
#if SETUP_TEST
        const string ClassKey=@"Software\Classes\CLSID\{75F18F45-B6DB-4D76-8281-78DB73D17CA8}";
#else
        const string ClassKey=Classes+@"CLSID\"+Clsid;
#endif
        // In-process COM classes have separate registry views even for an AnyCPU DLL.
        static readonly RegistryView[] Views=Environment.Is64BitOperatingSystem
            ? new[]{RegistryView.Registry64,RegistryView.Registry32}
            : new[]{RegistryView.Registry32};
        static void Set(string key,string name,object value) {
            using(var k=Registry.CurrentUser.CreateSubKey(key)) k.SetValue(name,value);
        }
        internal static void Register(string path) {
            string assembly=AssemblyName.GetAssemblyName(path).FullName;
            Set(Classes+ProgId+@"\CLSID","",Clsid);
            foreach(var view in Views)
                using(var root=RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,view))
                using(var cls=root.CreateSubKey(ClassKey))
                using(var prog=cls.CreateSubKey("ProgId"))
                using(var server=cls.CreateSubKey("InprocServer32")) {
                    cls.SetValue("","WordCalc.Addin");
                    prog.SetValue("",ProgId);
                    server.SetValue("","mscoree.dll");
                    server.SetValue("ThreadingModel","Both");
                    server.SetValue("Class","WordCalc.Addin");
                    server.SetValue("Assembly",assembly);
                    server.SetValue("RuntimeVersion","v4.0.30319");
                    server.SetValue("CodeBase",new Uri(path).ToString());
                }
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
            foreach(var view in Views)
                using(var root=RegistryKey.OpenBaseKey(RegistryHive.CurrentUser,view))
                    foreach(string key in RegistrationKeys) root.DeleteSubKeyTree(key,false);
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
