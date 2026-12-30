using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace WordCalc {
    // Word owns its message loop, so a WinForms IMessageFilter cannot see document keys.
    // Handle Ctrl+/ and Alt+/ only on the current Word UI thread, never as a global hotkey.
    internal sealed class DocumentShortcuts : IDisposable {
        const int WH_GETMESSAGE=3, PM_REMOVE=1, WM_KEYDOWN=0x100, WM_SYSKEYDOWN=0x104;
        delegate IntPtr Filter(int code,IntPtr removed,IntPtr message);
        [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int kind,Filter filter,IntPtr module,uint thread);
        [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr handle);
        [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr handle,int code,IntPtr removed,IntPtr message);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window,StringBuilder name,int size);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window,int flags);
        readonly Filter filter;
        readonly Control dispatcher=new Control();
        readonly Action<string> open;
        IntPtr handle;

        internal DocumentShortcuts(Action<string> open) {
            this.open=open;
            dispatcher.CreateControl();
            filter=Process;
            handle=SetWindowsHookEx(WH_GETMESSAGE,filter,IntPtr.Zero,GetCurrentThreadId());
        }
        static string ClassName(IntPtr window) {
            var name=new StringBuilder(64);
            GetClassName(window,name,name.Capacity);
            return name.ToString();
        }
        internal static string Command(Keys key,Keys modifiers) {
            if(key!=Keys.OemQuestion && key!=Keys.Divide) return null;
            if(modifiers==(Keys.Control|Keys.Shift)) return "wcSummary";
            if(modifiers==Keys.Control) return "wcVariable";
            if(modifiers==Keys.Alt) return "wcFormula";
            return null;
        }
        IntPtr Process(int code,IntPtr removed,IntPtr message) {
            if(code>=0 && removed==(IntPtr)PM_REMOVE) {
                int kind=Marshal.ReadInt32(message,IntPtr.Size);
                if(kind!=WM_KEYDOWN && kind!=WM_SYSKEYDOWN)
                    return CallNextHookEx(handle,code,removed,message);
                var window=Marshal.ReadIntPtr(message);
                var key=(Keys)Marshal.ReadInt32(message,2*IntPtr.Size);
                string command=Command(key,Control.ModifierKeys);
                if(command!=null && ClassName(window)=="_WwG" &&
                   ClassName(GetAncestor(window,2))=="OpusApp") {
                    // Replace this key with WM_NULL. Open after Word finishes processing the message.
                    Marshal.WriteInt32(message,IntPtr.Size,0);
                    if((Marshal.ReadInt32(message,3*IntPtr.Size) & (1<<30))==0)
                        dispatcher.BeginInvoke(open,command);
                }
            }
            return CallNextHookEx(handle,code,removed,message);
        }
        public void Dispose() {
            if(handle!=IntPtr.Zero) UnhookWindowsHookEx(handle);
            handle=IntPtr.Zero;
            dispatcher.Dispose();
        }
    }
}
