using System;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("名人杀 · 海上暗局")]
[assembly: System.Reflection.AssemblyProduct("名人杀 · 海上暗局")]
[assembly: System.Reflection.AssemblyFileVersion("0.1.5.19")]

internal sealed class Salon : Form
{
    private readonly WebView2 view = new WebView2();
    private FormWindowState previousState;
    private const string OfflineOrigin = "https://salon.localhost";
    private string tableOrigin;
    private bool connecting;
    private int navigationTicket;

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Salon());
    }

    private Salon()
    {
        Text = "名人杀";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(22, 15, 14);
        ClientSize = new Size(1366, 768);
        MinimumSize = new Size(800, 500);
        StartPosition = FormStartPosition.CenterScreen;
        WindowState = FormWindowState.Maximized;
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Shown += OpenSalon;
    }

    private async void OpenSalon(object sender, EventArgs args)
    {
        try
        {
            string content = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "game");
            if (!File.Exists(Path.Combine(content, "index.html")))
                throw new FileNotFoundException("请解压整个试玩包，将 game 目录与游戏程序放在一起。");
            string profile = Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER");
            // A drive-relative path such as C:profile also counts as rooted on .NET Framework.
            if (String.IsNullOrWhiteSpace(profile) || Path.GetPathRoot(profile).Length < 3)
                profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MingRenSha", "Salon");
            else
                profile = Path.GetFullPath(profile);
            var environment = await CoreWebView2Environment.CreateAsync(null, profile);
            await view.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;
            var core = view.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping("salon.localhost", content, CoreWebView2HostResourceAccessKind.Deny);
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsZoomControlEnabled = false;
            core.NewWindowRequested += (s, e) => e.Handled = true;
            core.NavigationStarting += (s, e) => {
                Uri dest;
                e.Cancel = !Uri.TryCreate(e.Uri, UriKind.Absolute, out dest) || !AllowedOrigin(dest);
            };
            core.WebMessageReceived += HandleTableRequest;
            view.KeyDown += (s, e) => {
                if (e.KeyCode == Keys.F11) {
                    bool enter = FormBorderStyle != FormBorderStyle.None;
                    if (enter) previousState = WindowState;
                    WindowState = FormWindowState.Normal;
                    FormBorderStyle = enter ? FormBorderStyle.None : FormBorderStyle.Sizable;
                    WindowState = enter ? FormWindowState.Maximized : previousState;
                    e.Handled = true;
                }
            };
            view.Resize += (s, e) => FitBoard();
            FitBoard();
            core.Navigate("https://salon.localhost/index.html");
        }
        catch (WebView2RuntimeNotFoundException)
        {
            ShowFailure("此电脑需要 Microsoft Edge WebView2 运行时。安装 x64 Evergreen 运行时后即可离线试玩。");
        }
        catch (Exception e)
        {
            if (!IsDisposed) ShowFailure(e.Message);
        }
    }

    private bool AllowedOrigin(Uri uri)
    {
        return (uri.Scheme == "https" || uri.Scheme == "http") && String.IsNullOrEmpty(uri.UserInfo)
            && (uri.GetLeftPart(UriPartial.Authority) == OfflineOrigin || uri.GetLeftPart(UriPartial.Authority) == tableOrigin);
    }

    private async void HandleTableRequest(object sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        Uri source;
        if (!Uri.TryCreate(args.Source, UriKind.Absolute, out source) || !AllowedOrigin(source)) return;
        string message;
        try { message = args.TryGetWebMessageAsString(); } catch { return; }
        var core = view.CoreWebView2;
        if (message == "home") {
            navigationTicket++; connecting = false;
            tableOrigin = null;
            core.Navigate(OfflineOrigin + "/index.html?hall=1");
            return;
        }
        if (connecting) return;
        connecting = true;
        int ticket = ++navigationTicket;
        try {
            Uri target;
            if (source.GetLeftPart(UriPartial.Authority) == OfflineOrigin && message.StartsWith("open|") && message.Length < 1200) {
                if (!Uri.TryCreate(message.Substring(5), UriKind.Absolute, out target) ||
                    (target.Scheme != "http" && target.Scheme != "https") ||
                    !String.IsNullOrEmpty(target.UserInfo) || target.AbsolutePath != "/" ||
                    Array.IndexOf(target.Query.TrimStart('?').Split('&'), "view=online") < 0)
                    throw new IOException("服务器地址无效。");
                if (!await IsServerReady(target)) throw new IOException("联机服务尚未就绪，请核对游戏服务器地址。");
            } else return;
            if (ticket != navigationTicket || IsDisposed || view.Source == null || view.Source.GetLeftPart(UriPartial.Authority) != source.GetLeftPart(UriPartial.Authority)) return;
            tableOrigin = target.GetLeftPart(UriPartial.Authority);
            core.Navigate(target.AbsoluteUri);
        } catch (Exception error) {
            if (!IsDisposed && ticket == navigationTicket) core.PostWebMessageAsString("error|" + error.Message);
        } finally { if (ticket == navigationTicket) connecting = false; }
    }

    private static async Task<bool> IsServerReady(Uri target)
    {
        try {
            var request = (HttpWebRequest)WebRequest.Create(new Uri(target, "/health/ready"));
            request.AllowAutoRedirect = false;
            var responseTask = request.GetResponseAsync();
            if (await Task.WhenAny(responseTask, Task.Delay(2500)) != responseTask) { request.Abort(); return false; }
            using (var response = (HttpWebResponse)await responseTask)
            using (var reader = new StreamReader(response.GetResponseStream())) {
                if (response.StatusCode != HttpStatusCode.OK) return false;
                var buffer = new char[4096];
                var reading = reader.ReadBlockAsync(buffer, 0, buffer.Length);
                if (await Task.WhenAny(reading, Task.Delay(2500)) != reading) { request.Abort(); return false; }
                int length = await reading;
                if (length == buffer.Length) return false;
                var result = new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(new string(buffer,0,length));
                return result.ContainsKey("status") && Object.Equals(result["status"], "ready");
            }
        } catch { return false; }
    }

    private void FitBoard()
    {
        if (view.ClientSize.Height < 1 || view.CoreWebView2 == null) return;
        using (var graphics = CreateGraphics()) {
            double dpi = graphics.DpiX / 96.0;
            view.ZoomFactor = Math.Max(0.45, Math.Min(1.0, Math.Min(view.ClientSize.Width / (1280.0 * dpi), view.ClientSize.Height / (720.0 * dpi))));
        }
    }

    private void ShowFailure(string detail)
    {
        MessageBox.Show(this, detail, Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
        Close();
    }
}
