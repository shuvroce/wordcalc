using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Word = Microsoft.Office.Interop.Word;
using Office = Microsoft.Office.Core;

[assembly: ComVisible(false)]
[assembly: System.Runtime.CompilerServices.InternalsVisibleTo("WordTest")]
[assembly: System.Reflection.AssemblyCompany("Md. Akram Hossain")]
[assembly: System.Reflection.AssemblyVersion("1.9.4.0")]
namespace WordCalc {
    [ComVisible(true), Guid("704BE5A9-E298-4270-8101-30DAC6BBF379"), InterfaceType(ComInterfaceType.InterfaceIsIDispatch)]
    public interface IButtons {
        [DispId(102)] void RibbonLoaded(Office.IRibbonUI ui);
        [DispId(103)] bool HighlightPressed(Office.IRibbonControl button);
        [DispId(104)] void ToggleHighlight(Office.IRibbonControl button,bool pressed);
        [DispId(101)] void Click(Office.IRibbonControl button);
    }

    [ComVisible(true), Guid("8F6956A9-CF66-479A-BDF5-511E1076CD6A"), ProgId("WordCalc.Native")]
    [ClassInterface(ClassInterfaceType.None), ComDefaultInterface(typeof(IButtons))]
    public class Addin : Extensibility.IDTExtensibility2, Office.IRibbonExtensibility, IButtons {
        Office.IRibbonUI ribbon;
        public void RibbonLoaded(Office.IRibbonUI ui) { ribbon=ui; }
        public bool HighlightPressed(Office.IRibbonControl button) {
            try { return active!=null && new DocumentData(active).Highlighted; }
            catch(COMException) { return false; }
        }
        void RefreshHighlight() {
            try { if(ribbon!=null) ribbon.InvalidateControl("wcHighlight"); }
            catch(COMException) {}
        }
        public void ToggleHighlight(Office.IRibbonControl button,bool pressed) {
            try { Execute(button,pressed); }
            finally { RefreshHighlight(); }
        }
        Word.Application app;
        Word.Document active;
        bool busy;
        Manager manager;
        public void OnConnection(object application,Extensibility.ext_ConnectMode mode,object instance,ref Array custom) {
            Application.EnableVisualStyles();
            app=(Word.Application)application;
            app.DocumentChange += Watch;
            Watch();
        }
        void Watch() {
            try {
                if(active!=null) active.ContentControlOnExit -= OnExit;
            } catch(COMException) {}
            active=null;
            try {
                if(app.Documents.Count>0) {
                    active=app.ActiveDocument;
                    active.ContentControlOnExit += OnExit;
                }
                if(manager!=null && !manager.IsDisposed && !manager.Owns(active)) manager.Close();
            } catch(COMException) {}
            RefreshHighlight();
        }
        void OnExit(Word.ContentControl control,ref bool cancel) {
            if(busy || cancel || active==null) return;
            try {
                if(!DocumentData.IsVariable(control) || active.ReadOnly || active.ProtectionType!=Word.WdProtectionType.wdNoProtection) return;
                busy=true;
                new DocumentData(active).Calculate(false);
            } catch(Exception ex) { app.StatusBar="WordCalc: "+ex.Message; }
            finally { busy=false; }
        }
        public void OnDisconnection(Extensibility.ext_DisconnectMode mode,ref Array custom) {
            try { app.DocumentChange -= Watch; } catch(COMException) {}
            try { if(active!=null) active.ContentControlOnExit -= OnExit; } catch(COMException) {}

            if(manager!=null) manager.Dispose();
            ribbon=null; active=null; app=null;
        }
        public void OnAddInsUpdate(ref Array custom) {}
        public void OnStartupComplete(ref Array custom) { Watch(); }
        public void OnBeginShutdown(ref Array custom) {}
        public string GetCustomUI(string ribbonID) {
            return @"<customUI onLoad='RibbonLoaded' xmlns='http://schemas.microsoft.com/office/2009/07/customui'>
              <ribbon><tabs><tab idMso='TabHome'><group id='WordCalcNative' label='WordCalc'>
                <button id='wcVariable' label='Variable' imageMso='FieldInsert' onAction='Click'/>
                <button id='wcFormula' label='Calculation' imageMso='TableFormulaDialog' onAction='Click'/>
                <button id='wcManage' label='Manage Fields' imageMso='NameManager' onAction='Click'/>
                <separator id='wcBeforeUpdate'/>
                <button id='wcUpdate' label='Recalculate' size='large' imageMso='Calculator' onAction='Click'/>
                <separator id='wcAfterUpdate'/>
                <toggleButton id='wcHighlight' getPressed='HighlightPressed' label='Highlight' imageMso='TextHighlightColorPicker' screentip='Highlight or clear WordCalc fields' onAction='ToggleHighlight'/>
                <button id='wcFlatten' label='Flatten' imageMso='PasteTextOnly' screentip='Convert fields to plain text' onAction='Click'/>
                <button id='wcRepair' label='Repair' imageMso='FileDocumentInspect' screentip='Repair WordCalc fields and metadata' onAction='Click'/>
              </group></tab></tabs></ribbon></customUI>";
        }
        public void Click(Office.IRibbonControl button) { Execute(button,false); }
        void Execute(Office.IRibbonControl button,bool pressed) {
            if(busy) return;
            busy=true;
            try {
                if(app.Documents.Count==0) throw new Exception("Open a document first.");
                var doc=app.ActiveDocument;
                if(doc.ReadOnly || doc.ProtectionType!=Word.WdProtectionType.wdNoProtection)
                    throw new Exception("WordCalc needs an editable document.");
                var data=new DocumentData(doc);
                switch(button.Id) {
                    case "wcVariable": data.Edit(null,false); break;
                    case "wcFormula": data.Edit(null,true); break;
                    case "wcManage":
                        if(manager!=null && !manager.IsDisposed && !manager.Owns(doc)) manager.Close();
                        if(manager==null || manager.IsDisposed) {
                            manager=new Manager(doc);
                            manager.Show(new WindowOwner(app.ActiveWindow.Hwnd));
                        } else manager.Activate();
                        break;
                    case "wcUpdate": data.Calculate(true); break;
                    case "wcHighlight":
                        data.Highlight(pressed);
                        break;
                    case "wcFlatten":
                        using(var confirm=new FlattenDialog()) {
                            if(confirm.ShowDialog(new WindowOwner(app.ActiveWindow.Hwnd))==DialogResult.OK)
                                app.StatusBar=data.Flatten(confirm.IncludeVariables)+" fields converted to plain text.";
                        }
                        break;
                    case "wcRepair":
                        Notice.Info(new WindowOwner(app.ActiveWindow.Hwnd),"Repair Document",data.Repair());
                        break;
                }
            } catch(Exception ex) { Notice.Info(null,"WordCalc",ex.Message); }
            finally { busy=false; }
        }
    }
}
