// TT Print (Windows). Runs quietly on the computer that has the printer, next to the clock.
// Somebody presses "Print at shop" on a bill, on a phone or another computer; this program asks the website
// for work all the time, makes the PDF of that bill with Chrome and prints it. It can print our own bills only.
//   TT-Print-Setup.cmd builds it on this computer (only for this Windows user) and starts it with Windows.
//   TTPrint.exe /uninstall takes it out again.
using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Printing;
using System.IO;
using System.Management;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;
using Windows.Data.Pdf;
using Windows.Foundation;
using Windows.Storage.Streams;

static class TTPrint
{
    const string Key = @"Software\Classes\ttprint", RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run", Live = "https://ttconstruction.in";
    static readonly string Home = Environment.GetEnvironmentVariable("TTPRINT_HOME") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TTPrint");
    static readonly string Config = Path.Combine(Home, "connected.txt");       // first line the website, second line the key of this computer
    static readonly string ToFile = Environment.GetEnvironmentVariable("TTPRINT_FILE");   // for testing: a file or a picture, no paper
    static readonly Regex Pair = new Regex(@"^ttprint:(?://)?pair/(live|local)/([0-9a-f]{64})/?$");
    static readonly Regex Job = new Regex(@"^job ([0-9a-f]{24}) (print|print3|printsale) ([0-9a-f]{24}) ([A-Za-z0-9-]{1,20}) ([a-z0-9]{1,16})$");
    static NotifyIcon tray;

    [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);

    [STAThread]
    static int Main(string[] args)
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        string a = args.Length > 0 ? args[0] : "/run";
        try
        {
            if (a == "/install") { Install(); return 0; }
            if (a == "/uninstall") { Uninstall(); return 0; }
            if (a == "/pdf" && args.Length == 3) { PrintPdf(args[1], args[2], "TT test"); return 0; }   // for testing
            if (a == "/run") return Run();
            Match m = Pair.Match(a);
            if (!m.Success) throw new Exception("This link is not right. Please press Connect on the website again.");
            if (MessageBox.Show("Use this computer as the shop printer?\n\nBills sent with \"Print at shop\" will come out here.", "TT Print", MessageBoxButtons.OKCancel, MessageBoxIcon.Question, MessageBoxDefaultButton.Button1, MessageBoxOptions.DefaultDesktopOnly) != DialogResult.OK) return 0;
            Directory.CreateDirectory(Home);
            File.WriteAllLines(Config, new[] { m.Groups[1].Value == "local" ? "http://localhost:3000" : Live, m.Groups[2].Value });
            Process.Start(Application.ExecutablePath, "/run");                    // nothing happens if it is running: it reads the new key by itself
            return 0;
        }
        catch (Exception e)
        {
            if (a == "/pdf") { Console.Error.WriteLine(e); return 1; }
            MessageBox.Show(e.Message, "TT Print", MessageBoxButtons.OK, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button1, MessageBoxOptions.DefaultDesktopOnly);
            return 1;
        }
    }

    static int Run()
    {
        bool mine; Mutex one = new Mutex(true, "TTPrintHelper" + (ToFile == null ? "" : "Test"), out mine);
        if (!mine) return 0;
        using (tray = new NotifyIcon())
        {
            tray.Icon = SystemIcons.Application; tray.Text = "TT Print: starting"; tray.Visible = ToFile == null;
            tray.ContextMenu = new ContextMenu(new[] { new MenuItem("Stop until Windows starts again", delegate { Application.Exit(); }) });
            Thread t = new Thread(Work); t.IsBackground = true; t.Start();
            Application.Run();
            tray.Visible = false;
        }
        GC.KeepAlive(one);
        return 0;
    }

    static void Say(string s) { try { tray.Text = "TT Print: " + s; } catch (Exception) { } }

    static void Work()
    {
        while (true)
        {
            int rest = 5000;
            try
            {
                string[] c = File.Exists(Config) ? File.ReadAllLines(Config) : new string[0];
                if (c.Length < 2 || !Regex.IsMatch(c[0], @"^(https://ttconstruction\.in|http://localhost:\d+)$") || !Regex.IsMatch(c[1], "^[0-9a-f]{64}$")) { Say("not connected yet"); Thread.Sleep(3000); continue; }
                // do not fall asleep by itself while on the charger; closing the lid still can
                SetThreadExecutionState(SystemInformation.PowerStatus.PowerLineStatus == PowerLineStatus.Online ? 0x80000001 : 0x80000000);
                List<string> all = new List<string>(); foreach (string p in PrinterSettings.InstalledPrinters) all.Add(p);
                NameValueCollection q = new NameValueCollection(); q["pc"] = Environment.MachineName; q["first"] = new PrinterSettings().PrinterName; q["printers"] = string.Join("\n", all.ToArray());
                string[] answer = Post(c, "/shopprint/next", q, 40000).Split('\n');      // the website answers when there is work, or after 25 seconds
                Say("ready"); rest = 0;
                Match m = Job.Match(answer[0]);
                if (!m.Success) continue;
                string bad = "";
                try
                {
                    string printer = answer.Length > 1 ? answer[1] : "";
                    if (!all.Contains(printer)) throw new Exception("The chosen printer is not on the shop computer any more.");
                    if ((ToFile == null || Environment.GetEnvironmentVariable("TTPRINT_CHECK") != null) && Offline(printer)) throw new Exception("The printer is off or its cable is out.");
                    Say("printing " + m.Groups[4].Value);
                    string name = "TT " + m.Groups[4].Value + " " + m.Groups[1].Value.Substring(18), pdf = MakePdf(c[0] + "/" + m.Groups[2].Value + "/" + m.Groups[3].Value + "?pdf=1&o=" + m.Groups[5].Value, m.Groups[1].Value);
                    PrintPdf(pdf, printer, name);
                    bad = Stuck(name);
                }
                catch (Exception e) { bad = e.Message; }
                Remove(Path.Combine(Path.Combine(Home, "bills"), m.Groups[1].Value + ".pdf"));
                GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect();      // it runs all day: give the memory of the pages back now
                NameValueCollection d = new NameValueCollection(); d["job"] = m.Groups[1].Value; d["bad"] = bad;
                for (int i = 0; i < 3; i++) try { Post(c, "/shopprint/done", d, 15000); break; } catch (WebException) { Thread.Sleep(2000); }
            }
            catch (WebException e)
            {
                HttpWebResponse r = e.Response as HttpWebResponse;
                if (r != null && r.StatusCode == HttpStatusCode.Unauthorized) { Say("not connected. Open Print at shop on the website"); rest = 15000; }
                else Say("no internet, trying again");
            }
            catch (Exception) { Say("trying again"); }
            Thread.Sleep(rest);
        }
    }

    class Web : WebClient { public int Wait; protected override WebRequest GetWebRequest(Uri u) { HttpWebRequest r = (HttpWebRequest)base.GetWebRequest(u); r.Timeout = Wait; r.AllowAutoRedirect = false; return r; } }
    static string Post(string[] c, string path, NameValueCollection q, int wait)
    {
        using (Web w = new Web()) { w.Wait = wait; w.Headers["X-TT-Print"] = c[1]; return Encoding.UTF8.GetString(w.UploadValues(c[0] + path, "POST", q)); }
    }

    // Tidying up never counts as "not printed"
    static void Remove(string file) { try { File.Delete(file); } catch (Exception) { } }

    static string MakePdf(string url, string job)
    {
        string html;
        try { using (Web w = new Web()) { w.Wait = 20000; w.Encoding = Encoding.UTF8; html = w.DownloadString(url); } }
        catch (WebException e) { throw new Exception(e.Response is HttpWebResponse ? "The bill was not found." : "The shop computer could not open the bill. Please check its internet."); }
        if (html.IndexOf("class=\"receipt\"") < 0) throw new Exception("The bill was not found.");
        string dir = Path.Combine(Home, "bills"); Directory.CreateDirectory(dir);
        foreach (string old in Directory.GetFiles(dir, "*.pdf")) Remove(old);
        string pdf = Path.Combine(dir, job + ".pdf");
        ProcessStartInfo i = new ProcessStartInfo(Browser(), "--headless=new --disable-gpu --no-first-run --disable-extensions --no-pdf-header-footer --user-data-dir=\"" + Path.Combine(Home, "chrome") + "\" --print-to-pdf=\"" + pdf + "\" \"" + url + "\"");
        i.UseShellExecute = false; i.CreateNoWindow = true;
        using (Process p = Process.Start(i))
            if (!p.WaitForExit(40000)) { try { p.Kill(); } catch (InvalidOperationException) { } throw new Exception("Making the page took too long."); }
        if (!File.Exists(pdf) || new FileInfo(pdf).Length < 2000) throw new Exception("The page could not be made.");
        return pdf;
    }

    // The shop prints on A5. The bills are made for A4, which has the same shape, so a page is made smaller and nothing is cut off.
    // Each page is turned into a sharp picture (600 dots per inch, for the small letters) by Windows and sent to the printer.
    static void PrintPdf(string path, string printer, string name)
    {
        // read into memory first: Windows would keep the file itself locked
        using (InMemoryRandomAccessStream all = new InMemoryRandomAccessStream())
        {
        using (DataWriter w0 = new DataWriter(all.GetOutputStreamAt(0))) { w0.WriteBytes(File.ReadAllBytes(path)); Until(w0.StoreAsync()); }
        IAsyncOperation<PdfDocument> l = PdfDocument.LoadFromStreamAsync(all); Until(l);
        PdfDocument pdf = l.GetResults();
        using (PrintDocument d = new PrintDocument())
        {
            d.PrinterSettings.PrinterName = printer; d.DocumentName = name; d.PrintController = new StandardPrintController();   // no window
            if (ToFile != null) { d.PrinterSettings.PrintToFile = true; d.PrinterSettings.PrintFileName = ToFile; }
            foreach (PaperSize s in d.PrinterSettings.PaperSizes) if (s.Kind == PaperKind.A5) { d.DefaultPageSettings.PaperSize = s; break; }
            d.DefaultPageSettings.Margins = new Margins(0, 0, 0, 0); d.OriginAtMargins = false;
            uint n = 0;
            d.PrintPage += delegate(object o, PrintPageEventArgs e)
            {
                using (PdfPage page = pdf.GetPage(n))
                using (InMemoryRandomAccessStream s = new InMemoryRandomAccessStream())
                {
                    PdfPageRenderOptions r = new PdfPageRenderOptions(); r.DestinationWidth = (uint)(e.PageBounds.Width * 6);
                    Until(page.RenderToStreamAsync(s, r));
                    byte[] b = new byte[s.Size];
                    using (DataReader d2 = new DataReader(s.GetInputStreamAt(0))) { Until(d2.LoadAsync((uint)b.Length)); d2.ReadBytes(b); }
                    using (Image im = Image.FromStream(new MemoryStream(b)))
                    {
                        e.Graphics.PageUnit = GraphicsUnit.Display;                // hundredths of an inch
                        float k = (float)Math.Min(e.PageBounds.Width / page.Size.Width, e.PageBounds.Height / page.Size.Height), w = (float)page.Size.Width * k, h = (float)page.Size.Height * k;
                        e.Graphics.DrawImage(im, -e.PageSettings.HardMarginX, -e.PageSettings.HardMarginY, w, h);
                    }
                }
                e.HasMorePages = ++n < pdf.PageCount;
            };
            PreviewPrintController look = null;
            if (ToFile != null && ToFile.EndsWith(".png")) d.PrintController = look = new PreviewPrintController();
            d.Print();
            if (look != null) { PreviewPageInfo[] seen = look.GetPreviewPageInfo(); for (int i = 0; i < seen.Length; i++) seen[i].Image.Save(ToFile.Replace(".png", "-" + (i + 1) + ".png"), System.Drawing.Imaging.ImageFormat.Png); }
        }
        }
    }

    // Waits for Windows; written out by hand because the usual shortcut needs a developer kit that shop computers do not have
    static void Until(object work)
    {
        IAsyncInfo w = (IAsyncInfo)work;
        for (int i = 0; w.Status == AsyncStatus.Started; i++) { if (i > 6000) throw new Exception("The page could not be read."); Thread.Sleep(5); }
        if (w.Status != AsyncStatus.Completed) throw new Exception("The page could not be read.");
    }

    static bool Offline(string printer)
    {
        try
        {
            using (ManagementObjectSearcher q = new ManagementObjectSearcher("SELECT WorkOffline FROM Win32_Printer WHERE Name = '" + printer.Replace("\\", "\\\\").Replace("'", "\\'") + "'"))
                foreach (ManagementObject p in q.Get()) return Convert.ToBoolean(p["WorkOffline"]);
        }
        catch (ManagementException) { }
        return false;
    }

    // Windows takes the page at once, also when there is no paper. Look if it leaves the queue.
    static string Stuck(string name)
    {
        try
        {
            for (int i = 0; i < 25; i++)
            {
                bool here = false; string status = "";
                using (ManagementObjectSearcher q = new ManagementObjectSearcher("SELECT Document, JobStatus FROM Win32_PrintJob"))
                    foreach (ManagementObject j in q.Get()) if ((j["Document"] as string) == name) { here = true; status = (j["JobStatus"] as string) ?? ""; }
                if (!here) return "";
                if (i > 3 && Regex.IsMatch(status, "error|offline|paper|blocked|intervention", RegexOptions.IgnoreCase)) return "The page is waiting in the printer. Please check paper and power; it comes out by itself then.";
                Thread.Sleep(1000);
            }
        }
        catch (ManagementException) { }
        return "";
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
        throw new Exception("Google Chrome was not found on the shop computer.");
    }

    static void Install()
    {
        string exe = Application.ExecutablePath;
        using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Key))
        {
            k.SetValue("", "URL:TT print at shop"); k.SetValue("URL Protocol", "");
            using (RegistryKey c = k.CreateSubKey(@"shell\open\command")) c.SetValue("", "\"" + exe + "\" \"%1\"");
        }
        using (RegistryKey r = Registry.CurrentUser.CreateSubKey(RunKey)) r.SetValue("TTPrint", "\"" + exe + "\" /run");
    }

    static void Uninstall()
    {
        Registry.CurrentUser.DeleteSubKeyTree(Key, false);
        using (RegistryKey r = Registry.CurrentUser.CreateSubKey(RunKey)) r.DeleteValue("TTPrint", false);
        if (File.Exists(Config)) File.Delete(Config);
    }
}
