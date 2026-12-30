using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Word = Microsoft.Office.Interop.Word;
using Office = Microsoft.Office.Core;

[assembly: ComVisible(false)]
[assembly: System.Runtime.CompilerServices.InternalsVisibleTo("WordTest")]
[assembly: System.Reflection.AssemblyCompany("Md. Akram Hossain")]
[assembly: System.Reflection.AssemblyVersion("1.14.3.0")]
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
            try { return active!=null && DocumentData.ReadHighlight(active); }
            catch(COMException) { return false; }
        }
        void RefreshHighlight() {
            try { if(ribbon!=null) ribbon.InvalidateControl("wcHighlight"); }
            catch(COMException) {}
        }
        public void ToggleHighlight(Office.IRibbonControl button,bool pressed) {
            try { Execute(button.Id,pressed); }
            finally { RefreshHighlight(); }
        }
        Word.Application app;
        Word.Document active;
        bool busy;
        SelectionSummary summary;
        void SelectionChanged(Word.Selection selection) {
            if(summary!=null) summary.SelectionChanged();
        }
        Manager manager;
        DocumentShortcuts shortcut;
        public void OnConnection(object application,Extensibility.ext_ConnectMode mode,object instance,ref Array custom) {
            Application.EnableVisualStyles();
            app=(Word.Application)application;
            app.DocumentChange += Watch;
            app.WindowSelectionChange+=SelectionChanged;
            shortcut=new DocumentShortcuts(id=>Execute(id,false));
            Watch();
        }
        void Watch() {
            try {
                if(active!=null) active.ContentControlOnExit -= OnExit;
            } catch(COMException) {}
            if(summary!=null) summary.Close();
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
            if(summary!=null) summary.Close();
            try { app.WindowSelectionChange-=SelectionChanged; } catch(COMException) {}
            if(shortcut!=null) { shortcut.Dispose(); shortcut=null; }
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
                <button id='wcVariable' label='Variable' imageMso='FieldInsert' keytip='WV' screentip='Insert Variable (Ctrl+/)' supertip='Insert a named value that you can use in calculations. Edit its value in the document to update dependent results.' onAction='Click'/>
                <button id='wcFormula' label='Calculation' imageMso='TableFormulaDialog' keytip='WC' screentip='Insert Calculation (Alt+/)' supertip='Build a formula using variables and functions, preview its result, and insert it into the document.' onAction='Click'/>
                <button id='wcManage' label='Manage Fields' imageMso='NameManager' keytip='WM' screentip='Manage Fields' supertip='Review variables, calculations, and problems. Edit, locate, or delete a field.' onAction='Click'/>
                <separator id='wcBeforeUpdate'/>
                <button id='wcUpdate' label='Recalculate' size='large' imageMso='Calculator' keytip='WU' screentip='Recalculate' supertip='Update all calculation results and report any formula problems.' onAction='Click'/>
                <separator id='wcAfterUpdate'/>
                <toggleButton id='wcHighlight' getPressed='HighlightPressed' label='Highlight' imageMso='TextHighlightColorPicker' keytip='WH' screentip='Highlight Fields' supertip='Turn highlighting on or off for this document. New variables appear in turquoise and calculations in gray when enabled.' onAction='ToggleHighlight'/>
                <button id='wcFlatten' label='Flatten' imageMso='PasteTextOnly' keytip='WF' screentip='Flatten Fields' supertip='Convert calculations and optionally variables to ordinary text. Converted values no longer update.' onAction='Click'/>
                <button id='wcRepair' label='Repair' imageMso='FileDocumentInspect' keytip='WR' screentip='Repair Fields' supertip='Restore missing field tags, recover available formulas, and remove unused WordCalc data.' onAction='Click'/>

                <separator id='wcBeforeSummary'/>
                <button id='wcSummary' label='Summary' showLabel='false' imageMso='AutoSum' keytip='WS' screentip='Selection Summary (Ctrl+Shift+/)' supertip='Show live statistics for numeric WordCalc fields in selected text or table cells, or pick separate fields.' onAction='Click'/>
                <button id='wcLicense' label='License' showLabel='false' imageMso='FilePermission' keytip='WL' screentip='License' supertip='View license information for WordCalc.' onAction='Click'/>
                <button id='wcAbout' label='About' showLabel='false' imageMso='About' keytip='WA' screentip='About WordCalc' supertip='View the installed version and publisher.' onAction='Click'/>
              </group></tab></tabs></ribbon></customUI>";
        }
        public void Click(Office.IRibbonControl button) { Execute(button.Id,false); }
        void Execute(string id,bool pressed) {
            if(busy) return;
            busy=true;
            try {
                if(app.Documents.Count==0) throw new Exception("Open a document first.");
                var doc=app.ActiveDocument;
                if(id=="wcAbout" || id=="wcLicense") {
                    bool about=id=="wcAbout";
                    string version=typeof(Addin).Assembly.GetName().Version.ToString(3);
                    string message=about?"WordCalc "+version+"\nOffline calculations for Microsoft Word.":
                        "No license terms are bundled with this version. Contact the publisher for licensing information.";
                    Notice.Info(new WindowOwner(app.ActiveWindow.Hwnd),about?"About":"License",
                        message+"\n\nPublisher: Md. Akram Hossain");
                    return;
                }
                if(id=="wcSummary") {
                    if(summary!=null) summary.Close();
                    else {
                        summary=new SelectionSummary(doc);
                        summary.FormClosed+=delegate { summary=null; };
                        summary.Show(new WindowOwner(app.ActiveWindow.Hwnd));
                    }
                    return;
                }
                if(doc.ReadOnly || doc.ProtectionType!=Word.WdProtectionType.wdNoProtection)
                    throw new Exception("WordCalc needs an editable document.");
                switch(id) {
                    case "wcVariable": DocumentData.Insert(doc,false); break;
                    case "wcFormula": DocumentData.Insert(doc,true); break;
                    case "wcManage":
                        if(manager!=null && !manager.IsDisposed && !manager.Owns(doc)) manager.Close();
                        if(manager==null || manager.IsDisposed) {
                            manager=new Manager(doc);
                            manager.Show(new WindowOwner(app.ActiveWindow.Hwnd));
                        } else manager.Activate();
                        break;
                    case "wcUpdate": new DocumentData(doc).Calculate(true); break;
                    case "wcHighlight":
                        DocumentData.Highlight(doc,pressed);
                        break;
                    case "wcFlatten":
                        using(var confirm=new FlattenDialog()) {
                            if(confirm.ShowDialog(new WindowOwner(app.ActiveWindow.Hwnd))==DialogResult.OK)
                                app.StatusBar=new DocumentData(doc).Flatten(confirm.IncludeVariables)+" fields converted to plain text.";
                        }
                        break;
                    case "wcRepair":
                        Notice.Info(new WindowOwner(app.ActiveWindow.Hwnd),"Repair Document",new DocumentData(doc).Repair());
                        break;
                }
            } catch(Exception ex) { Notice.Info(null,"WordCalc",ex.Message); }
            finally { busy=false; }
        }
    }
}
