// TT WhatsApp helper (Windows). The "WhatsApp PDF" button on a receipt opens a link like
//   ttbill:live/print3/<receipt id>/<10-digit phone>/<receipt number>/<look>
// and this program: 1) makes the PDF of that page with Chrome, 2) copies the PDF file,
// 3) opens the customer's chat. You press Ctrl+V and Enter. It never sends anything by itself.
//   install.cmd      builds it on this computer and connects it to the button (only for this Windows user)
//   uninstall.cmd    removes it
using System;
using System.Collections.Specialized;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class TTWhatsApp
{
    const string Key = @"Software\Classes\ttbill";
    static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TTWhatsApp");
    // Everything in the link is checked: any website could try to open one
    static readonly Regex Link = new Regex(@"^ttbill:(?://)?(live|local)/(print|print3|printsale)/([0-9a-f]{24})/([6-9][0-9]{9})/([A-Za-z0-9-]{1,20})/([a-z0-9]{1,16})/?$");

    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
    static extern int AssocQueryString(int flags, int str, string assoc, string extra, StringBuilder output, ref uint size);

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            if (args.Length == 1 && args[0] == "/install") { Install(); return 0; }
            if (args.Length == 1 && args[0] == "/uninstall") { Registry.CurrentUser.DeleteSubKeyTree(Key, false); return 0; }
            bool dry = args.Length == 2 && args[0] == "/dry";      // for testing: nothing is copied or opened
            bool copyOnly = args.Length == 2 && args[0] == "/copy"; // for testing: copied, but no chat opened
            if (args.Length != 1 && !dry && !copyOnly) return 2;
            Match m = Link.Match(args[args.Length - 1]);
            if (!m.Success) throw new Exception("This link is not a receipt.");
            using (Mutex one = new Mutex(false, "TTWhatsAppHelper"))
            {
                bool mine; try { mine = one.WaitOne(0); } catch (AbandonedMutexException) { mine = true; }
                if (!mine) return 0;                                 // clicked twice
                string chat;
                try
                {
                    if (!dry) Clipboard.Clear();                     // so an older bill can never be pasted by mistake
                    string pdf = MakePdf(m.Groups[1].Value, m.Groups[2].Value, m.Groups[3].Value, m.Groups[5].Value, m.Groups[6].Value);
                    string web = "https://web.whatsapp.com/send?phone=91" + m.Groups[4].Value;
                    chat = HasApp() ? "whatsapp://send?phone=91" + m.Groups[4].Value : web;
                    if (dry) { File.WriteAllText(Path.Combine(Home, "dry.txt"), pdf + "\r\n" + chat); return 0; }
                    CopyFile(pdf);
                    if (copyOnly) return 0;
                    // the app may be there and still close by itself at once (it does on old Windows): then the chat in Chrome
                    if (!chat.StartsWith("whatsapp:") || !AppOpens(chat)) Process.Start(Browser(), "\"" + web + "\"");
                }
                finally { one.ReleaseMutex(); }
            }
            Tell("PDF copied. In the chat press Ctrl + V, check the name, then Enter.");
            return 0;
        }
        catch (Exception e)
        {
            if (args.Length == 2 && args[0] == "/dry") { Directory.CreateDirectory(Home); File.WriteAllText(Path.Combine(Home, "dry.txt"), "ERROR " + e.Message); return 1; }
            MessageBox.Show(e.Message + "\n\nNothing was copied. Please try again, or print the receipt.", "TT WhatsApp", MessageBoxButtons.OK, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button1, MessageBoxOptions.DefaultDesktopOnly);
            return 1;
        }
    }

    static string MakePdf(string site, string page, string id, string number, string look)
    {
        string url = (site == "local" ? "http://localhost:3000/" : "https://ttconstruction.in/") + page + "/" + id + "?pdf=1&o=" + look;
        // Is it really the receipt? (not an error page or the login page)
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        string html;
        try
        {
            HttpWebRequest q = (HttpWebRequest)WebRequest.Create(url);
            q.Timeout = 15000; q.AllowAutoRedirect = false;
            using (HttpWebResponse r = (HttpWebResponse)q.GetResponse())
            using (StreamReader s = new StreamReader(r.GetResponseStream(), Encoding.UTF8)) html = s.ReadToEnd();
        }
        catch (WebException) { throw new Exception("The receipt could not be opened. Please check the internet."); }
        if (html.IndexOf("class=\"receipt\"") < 0) throw new Exception("The receipt was not found.");
        if (html.IndexOf("bill-whatsapp.js") < 0) throw new Exception("The website needs the latest update for this button.");

        string dir = Path.Combine(Home, "bills");
        Directory.CreateDirectory(dir);
        foreach (string old in Directory.GetFiles(dir, "TT Receipt *.pdf"))
            if (File.GetLastWriteTime(old) < DateTime.Now.AddDays(-2)) try { File.Delete(old); } catch (IOException) { }
        string pdf = Path.Combine(dir, "TT Receipt " + number + ".pdf");
        if (File.Exists(pdf)) try { File.Delete(pdf); } catch (IOException) { pdf = Path.Combine(dir, "TT Receipt " + number + " " + DateTime.Now.ToString("HHmmss") + ".pdf"); }

        ProcessStartInfo i = new ProcessStartInfo(Browser(), "--headless=new --disable-gpu --no-first-run --disable-extensions --no-pdf-header-footer --user-data-dir=\"" + Path.Combine(Home, "chrome") + "\" --print-to-pdf=\"" + pdf + "\" \"" + url + "\"");
        i.UseShellExecute = false; i.CreateNoWindow = true;
        using (Process p = Process.Start(i))
            if (!p.WaitForExit(30000)) { try { p.Kill(); } catch (InvalidOperationException) { } throw new Exception("Making the PDF took too long."); }
        if (!File.Exists(pdf) || new FileInfo(pdf).Length < 2000) throw new Exception("The PDF could not be made.");
        return pdf;
    }

    static void CopyFile(string path)
    {
        DataObject d = new DataObject();
        StringCollection files = new StringCollection(); files.Add(path);
        d.SetFileDropList(files);
        d.SetData("Preferred DropEffect", new MemoryStream(new byte[] { 1, 0, 0, 0 }));   // copy, not move
        Clipboard.SetDataObject(d, true, 20, 100);
    }

    static bool HasApp()
    {
        uint n = 512; StringBuilder b = new StringBuilder(512);
        return AssocQueryString(0x1000, 4, "whatsapp", null, b, ref n) == 0 && b.ToString().IndexOf("WhatsApp", StringComparison.OrdinalIgnoreCase) >= 0;
    }

    // Opens the WhatsApp app and looks whether it stays open
    static bool AppOpens(string link)
    {
        try { using (Process.Start(link)) { } } catch (System.ComponentModel.Win32Exception) { return false; }
        bool seen = false; DateTime start = DateTime.Now, last = start;
        while (true)
        {
            Thread.Sleep(100);
            bool now = false;
            foreach (Process p in Process.GetProcesses()) using (p) if (p.ProcessName.StartsWith("WhatsApp", StringComparison.OrdinalIgnoreCase)) now = true;
            if (now) { seen = true; last = DateTime.Now; }
            if (now && (DateTime.Now - start).TotalSeconds > 5) return true;
            if ((DateTime.Now - last).TotalSeconds > (seen ? 1.5 : 6)) return false;
        }
    }

    static string Browser()
    {
        foreach (string exe in new[] { "chrome.exe", "msedge.exe" })
            foreach (RegistryKey root in new[] { Registry.CurrentUser, Registry.LocalMachine })
                using (RegistryKey k = root.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\App Paths\" + exe))
                {
                    string p = k == null ? null : k.GetValue("") as string;
                    if (!string.IsNullOrEmpty(p) && File.Exists(p.Trim('"'))) return p.Trim('"');
                }
        throw new Exception("Google Chrome was not found on this computer.");
    }

    static void Tell(string text)
    {
        using (NotifyIcon n = new NotifyIcon())
        {
            n.Icon = SystemIcons.Information; n.Text = "TT WhatsApp"; n.Visible = true;
            n.ShowBalloonTip(4000, "TT WhatsApp", text, ToolTipIcon.Info);
            DateTime end = DateTime.Now.AddSeconds(5);
            while (DateTime.Now < end) { Application.DoEvents(); Thread.Sleep(50); }
            n.Visible = false;
        }
    }

    static void Install()
    {
        string exe = Application.ExecutablePath;
        using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Key))
        {
            k.SetValue("", "URL:TT receipt on WhatsApp"); k.SetValue("URL Protocol", "");
            using (RegistryKey c = k.CreateSubKey(@"shell\open\command")) c.SetValue("", "\"" + exe + "\" \"%1\"");
        }
    }
}
