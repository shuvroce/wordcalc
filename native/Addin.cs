using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Word = Microsoft.Office.Interop.Word;
using Office = Microsoft.Office.Core;

[assembly: ComVisible(false)]
[assembly: System.Runtime.CompilerServices.InternalsVisibleTo("WordTest")]
[assembly: System.Reflection.AssemblyCompany("Md. Akram Hossain")]
[assembly: System.Reflection.AssemblyVersion("1.16.5.0")]
namespace WordCalc {
    [ComVisible(true), Guid("704BE5A9-E298-4270-8101-30DAC6BBF379"), InterfaceType(ComInterfaceType.InterfaceIsIDispatch)]
    public interface IButtons {
        [DispId(102)] void RibbonLoaded(Office.IRibbonUI ui);
        [DispId(103)] bool HighlightPressed(Office.IRibbonControl button);
        [DispId(104)] void ToggleHighlight(Office.IRibbonControl button,bool pressed);
        [DispId(107)] object GroupIcon(Office.IRibbonControl group);
        [DispId(101)] void Click(Office.IRibbonControl button);
    }

    [ComVisible(true), Guid("8F6956A9-CF66-479A-BDF5-511E1076CD6A"), ProgId("WordCalc.Native")]
    [ClassInterface(ClassInterfaceType.None), ComDefaultInterface(typeof(IButtons))]
    public class Addin : Extensibility.IDTExtensibility2, Office.IRibbonExtensibility, IButtons {
        sealed class RibbonImage : AxHost {
            RibbonImage():base("") {}
            internal static object LoadIcon() {
                using(var stream=typeof(Addin).Assembly.GetManifestResourceStream("WordCalc.Ribbon.png"))
                using(var image=new System.Drawing.Bitmap(stream))
                    return GetIPictureDispFromPicture(image);
            }
        }
        public object GroupIcon(Office.IRibbonControl group) { return RibbonImage.LoadIcon(); }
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
        readonly StatusPreferences preferences=new StatusPreferences();
        SelectionSummary summary;
        void Configure() {
            using(var settings=new SettingsDialog(preferences))
                if(settings.ShowDialog(new WindowOwner(app.ActiveWindow.Hwnd))==DialogResult.OK) {
                    preferences.Save();
                    if(summary!=null) summary.Queue();
                }
        }
        void SelectionChanged(Word.Selection selection) {
            if(summary!=null) summary.Queue();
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
            if(summary!=null) { summary.Dispose(); summary=null; }
            active=null;
            try {
                if(app.Documents.Count>0) {
                    active=app.ActiveDocument;
                    active.ContentControlOnExit += OnExit;
                    summary=new SelectionSummary(active,preferences,Configure);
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
            if(summary!=null) { summary.Dispose(); summary=null; }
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
              <ribbon><tabs><tab idMso='TabHome'><group id='WordCalcNative' label='WordCalc' getImage='GroupIcon'>
                <button id='wcVariable' label='Variable' imageMso='FieldInsert' keytip='WV' screentip='Insert Variable (Ctrl+/)' supertip='Insert a named value that you can use in calculations. Edit its value in the document to update dependent results.' onAction='Click'/>
                <button id='wcFormula' label='Calculation' imageMso='TableFormulaDialog' keytip='WC' screentip='Insert Calculation (Alt+/)' supertip='Build a formula using variables and functions, preview its result, and insert it into the document.' onAction='Click'/>
                <button id='wcManage' label='Manage Fields' imageMso='NameManager' keytip='WM' screentip='Manage Fields' supertip='Review variables, calculations, and problems. Edit, locate, or delete a field.' onAction='Click'/>
                <separator id='wcBeforeUpdate'/>
                <button id='wcUpdate' label='Recalculate' size='large' imageMso='Calculator' keytip='WU' screentip='Recalculate' supertip='Update all calculation results and report any formula problems.' onAction='Click'/>
                <separator id='wcAfterUpdate'/>
                <toggleButton id='wcHighlight' getPressed='HighlightPressed' label='Highlight' imageMso='TextHighlightColorPicker' keytip='WH' screentip='Highlight Fields' supertip='Turn highlighting on or off for this document. New variables appear in turquoise and calculations in gray when enabled.' onAction='ToggleHighlight'/>
                <button id='wcFlatten' label='Flatten' imageMso='PasteTextOnly' keytip='WF' screentip='Flatten Fields' supertip='Convert calculations and optionally variables to ordinary text. Converted values no longer update.' onAction='Click'/>
                <button id='wcRepair' label='Repair' imageMso='FileDocumentInspect' keytip='WR' screentip='Repair Fields' supertip='Restore missing field tags, recover available formulas, and remove unused WordCalc data.' onAction='Click'/>

                <separator id='wcBeforeSettings'/>
                <button id='wcSettings' label='Settings' showLabel='false' imageMso='AddInManager' keytip='WS' screentip='WordCalc Settings' supertip='Choose status bar statistics or view license and version information. Ctrl+Shift+/ toggles statistics.' onAction='Click'/>
              </group></tab></tabs></ribbon></customUI>";
        }
        public void Click(Office.IRibbonControl button) { Execute(button.Id,false); }
        void Execute(string id,bool pressed) {
            if(busy) return;
            busy=true;
            try {
                if(app.Documents.Count==0) throw new Exception("Open a document first.");
                var doc=app.ActiveDocument;
                if(id=="wcSettings") { Configure(); return; }
                if(id=="wcSummary") {
                    preferences.Enabled=!preferences.Enabled;
                    preferences.Save();
                    if(summary!=null) summary.Queue();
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
