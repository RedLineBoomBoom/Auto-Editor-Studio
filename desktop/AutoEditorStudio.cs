using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Auto Editor Studio")]
[assembly: AssemblyDescription("Auto Editor Studio")]
[assembly: AssemblyCompany("Auto Editor")]
[assembly: AssemblyProduct("Auto Editor Studio")]
[assembly: AssemblyCopyright("Auto Editor Studio")]
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyFileVersion("0.1.0.0")]

namespace AutoEditorStudio
{
    internal static class NativeMethods
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        internal static extern bool SetDllDirectory(string lpPathName);

        [DllImport("user32.dll", SetLastError = true)]
        internal static extern bool SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("user32.dll", SetLastError = true)]
        internal static extern bool SetProcessDPIAware();

        [DllImport("dwmapi.dll")]
        internal static extern int DwmSetWindowAttribute(
            IntPtr hwnd,
            int attr,
            ref int attrValue,
            int attrSize
        );

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        internal static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [DllImport("user32.dll")]
        internal static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        internal static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("kernel32.dll")]
        internal static extern bool SetProcessWorkingSetSize(
            IntPtr hProcess,
            IntPtr dwMinimumWorkingSetSize,
            IntPtr dwMaximumWorkingSetSize
        );

        internal static void TrimOwnWorkingSet()
        {
            try
            {
                GC.Collect(GC.MaxGeneration, GCCollectionMode.Optimized, false);
                SetProcessWorkingSetSize(
                    Process.GetCurrentProcess().Handle,
                    new IntPtr(-1),
                    new IntPtr(-1)
                );
            }
            catch { }
        }

        internal const int SW_RESTORE = 9;
        internal const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
        internal const int DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1 = 19;
        internal static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new IntPtr(-4);
    }

    internal static class Program
    {
        private static string _runtimeDir;

        [STAThread]
        private static void Main()
        {
            // Sharp High-DPI rendering on Windows 10/11
            try
            {
                NativeMethods.SetProcessDpiAwarenessContext(
                    NativeMethods.DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2
                );
            }
            catch
            {
                try { NativeMethods.SetProcessDPIAware(); } catch { }
            }

            // Single-instance check: focus existing window if already open
            bool createdNew;
            using (var mutex = new Mutex(true, "Local\\AutoEditorStudio_SingleInstance_v1", out createdNew))
            {
                if (!createdNew)
                {
                    IntPtr existing = NativeMethods.FindWindow(null, "Auto Editor Studio");
                    if (existing != IntPtr.Zero)
                    {
                        NativeMethods.ShowWindow(existing, NativeMethods.SW_RESTORE);
                        NativeMethods.SetForegroundWindow(existing);
                    }
                    return;
                }

                string baseDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
                _runtimeDir = Path.Combine(baseDir, "desktop", "runtime");

                if (Directory.Exists(_runtimeDir))
                {
                    NativeMethods.SetDllDirectory(_runtimeDir);
                    AppDomain.CurrentDomain.AssemblyResolve += OnAssemblyResolve;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                RunMainForm(baseDir);
            }
        }

        private static Assembly OnAssemblyResolve(object sender, ResolveEventArgs args)
        {
            string dllName = new AssemblyName(args.Name).Name + ".dll";
            string candidate = Path.Combine(_runtimeDir, dllName);
            if (File.Exists(candidate))
            {
                return Assembly.LoadFrom(candidate);
            }
            return null;
        }

        // Kept in a separate method so CLR does not resolve WebView2 DLLs before AssemblyResolve is hooked
        private static void RunMainForm(string baseDir)
        {
            Application.Run(new StudioMainForm(baseDir));
        }
    }

    internal sealed class StudioMainForm : Form
    {
        private readonly string _baseDir;
        private readonly int _port;
        private readonly string _appUrl;

        private Panel _splashPanel;
        private Label _statusLabel;
        private WebView2 _webView;
        private Process _backendProc;
        private bool _ownsBackend;
        private StreamWriter _logWriter;
        private readonly object _logLock = new object();

        public StudioMainForm(string baseDir)
        {
            _baseDir = baseDir;
            int parsedPort;
            _port = int.TryParse(Environment.GetEnvironmentVariable("AUTO_EDITOR_PORT"), out parsedPort)
                ? parsedPort
                : 4321;
            _appUrl = "http://127.0.0.1:" + _port;

            Text = "Auto Editor Studio";
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(1380, 860);
            MinimumSize = new Size(1024, 680);
            BackColor = Color.FromArgb(14, 15, 18);
            ForeColor = Color.FromArgb(243, 241, 236);

            string iconPath = Path.Combine(_baseDir, "assets", "app-icon.ico");
            if (File.Exists(iconPath))
            {
                try { Icon = new Icon(iconPath); } catch { }
            }

            BuildSplashOverlay();

            Load += OnFormLoad;
            Resize += OnFormResize;
            FormClosing += OnFormClosing;
        }

        private void OnFormResize(object sender, EventArgs e)
        {
            if (WindowState == FormWindowState.Minimized)
            {
                NativeMethods.TrimOwnWorkingSet();
            }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            ApplyDarkTitleBar();
        }

        private void ApplyDarkTitleBar()
        {
            try
            {
                int dark = 1;
                int hr = NativeMethods.DwmSetWindowAttribute(
                    Handle,
                    NativeMethods.DWMWA_USE_IMMERSIVE_DARK_MODE,
                    ref dark,
                    sizeof(int)
                );
                if (hr != 0)
                {
                    NativeMethods.DwmSetWindowAttribute(
                        Handle,
                        NativeMethods.DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1,
                        ref dark,
                        sizeof(int)
                    );
                }
            }
            catch
            {
                // Ignore on older Windows versions
            }
        }

        private void BuildSplashOverlay()
        {
            _splashPanel = new Panel
            {
                Dock = DockStyle.Fill,
                BackColor = Color.FromArgb(14, 15, 18)
            };

            var stack = new TableLayoutPanel
            {
                AutoSize = true,
                ColumnCount = 1,
                RowCount = 3,
                BackColor = Color.Transparent
            };

            string pngPath = Path.Combine(_baseDir, "assets", "app-icon.png");
            if (File.Exists(pngPath))
            {
                try
                {
                    var pic = new PictureBox
                    {
                        Size = new Size(68, 68),
                        SizeMode = PictureBoxSizeMode.Zoom,
                        Image = Image.FromFile(pngPath),
                        Anchor = AnchorStyles.None,
                        Margin = new Padding(0, 0, 0, 14)
                    };
                    stack.Controls.Add(pic, 0, 0);
                }
                catch { }
            }

            var title = new Label
            {
                Text = "Auto Editor Studio",
                AutoSize = true,
                Font = new Font("Segoe UI", 18f, FontStyle.Bold),
                ForeColor = Color.FromArgb(243, 241, 236),
                Anchor = AnchorStyles.None,
                Margin = new Padding(0, 0, 0, 6)
            };
            stack.Controls.Add(title, 0, 1);

            _statusLabel = new Label
            {
                Text = "Menyalakan engine studio...",
                AutoSize = true,
                Font = new Font("Segoe UI", 10f, FontStyle.Regular),
                ForeColor = Color.FromArgb(156, 160, 172),
                Anchor = AnchorStyles.None
            };
            stack.Controls.Add(_statusLabel, 0, 2);

            _splashPanel.Controls.Add(stack);
            _splashPanel.Resize += (s, e) =>
            {
                stack.Left = Math.Max(0, (_splashPanel.ClientSize.Width - stack.Width) / 2);
                stack.Top = Math.Max(0, (_splashPanel.ClientSize.Height - stack.Height) / 2);
            };

            Controls.Add(_splashPanel);
        }

        private void SetStatus(string text)
        {
            if (IsDisposed) return;
            if (InvokeRequired)
            {
                BeginInvoke((Action)(() => SetStatus(text)));
                return;
            }
            if (_statusLabel != null) _statusLabel.Text = text;
        }

        private async void OnFormLoad(object sender, EventArgs e)
        {
            try
            {
                // Run backend boot and WebView2 creation concurrently for fast startup
                Task backendTask = Task.Run(() => EnsureBackendRunning());

                _webView = new WebView2
                {
                    Dock = DockStyle.Fill,
                    DefaultBackgroundColor = Color.FromArgb(14, 15, 18),
                    Visible = false
                };
                Controls.Add(_webView);

                string userDataDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "AutoEditorStudio",
                    "WebView2"
                );
                Directory.CreateDirectory(userDataDir);

                var envOptions = new CoreWebView2EnvironmentOptions(
                    "--disable-gpu --renderer-process-limit=1 --js-flags=--max-old-space-size=64 --disable-background-networking --disable-component-update --disable-sync --disable-extensions --disable-speech-api --disable-translate --disable-default-apps --disk-cache-size=4194304 --media-cache-size=4194304 --disable-features=msEdgeSidebarV2,msHubApps,msUndersideButton,Translate,OptimizationHints,MediaRouter,BackForwardCache"
                );
                var env = await CoreWebView2Environment.CreateAsync(null, userDataDir, envOptions);
                await _webView.EnsureCoreWebView2Async(env);

                // Official WebView2 Low-Memory Mode for low-spec PCs
                try
                {
                    _webView.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;
                }
                catch { }

                var settings = _webView.CoreWebView2.Settings;
                settings.IsStatusBarEnabled = false;
                settings.IsZoomControlEnabled = false;
                settings.IsSwipeNavigationEnabled = false;
                settings.AreBrowserAcceleratorKeysEnabled = false;
                settings.IsBuiltInErrorPageEnabled = true;

                // Open external links in default OS handler instead of spawning browser popups
                _webView.CoreWebView2.NewWindowRequested += (s, args) =>
                {
                    args.Handled = true;
                    try
                    {
                        Process.Start(new ProcessStartInfo
                        {
                            FileName = args.Uri,
                            UseShellExecute = true
                        });
                    }
                    catch { }
                };

                // Wait for backend to be healthy before navigating
                await backendTask;
                SetStatus("Membuka workspace studio...");

                _webView.NavigationCompleted += (s, args) =>
                {
                    _webView.Visible = true;
                    _webView.BringToFront();
                    if (_splashPanel != null)
                    {
                        _splashPanel.Visible = false;
                        _splashPanel.Dispose();
                        _splashPanel = null;
                    }
                    // Release startup working-set pages once UI is visible
                    Task.Delay(1500).ContinueWith(_ => NativeMethods.TrimOwnWorkingSet());
                };

                _webView.Source = new Uri(_appUrl);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Gagal menjalankan Auto Editor Studio:\n\n" + ex.Message,
                    "Auto Editor Studio",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                Close();
            }
        }

        private bool IsServerHealthy()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(_appUrl + "/api/health");
                req.Method = "GET";
                req.Timeout = 1000;
                req.ReadWriteTimeout = 1000;
                using (var res = (HttpWebResponse)req.GetResponse())
                {
                    return res.StatusCode == HttpStatusCode.OK;
                }
            }
            catch
            {
                return false;
            }
        }

        private string ResolveNodeExe()
        {
            string envNode = Environment.GetEnvironmentVariable("AUTO_EDITOR_NODE");
            if (!string.IsNullOrEmpty(envNode) && File.Exists(envNode)) return envNode;

            string p64 = @"C:\Program Files\nodejs\node.exe";
            if (File.Exists(p64)) return p64;

            string p86 = @"C:\Program Files (x86)\nodejs\node.exe";
            if (File.Exists(p86)) return p86;

            return "node.exe";
        }

        private void AppendLog(string line)
        {
            lock (_logLock)
            {
                if (_logWriter != null)
                {
                    try
                    {
                        _logWriter.WriteLine(line);
                        _logWriter.Flush();
                    }
                    catch { }
                }
            }
        }

        private void EnsureBackendRunning()
        {
            if (IsServerHealthy())
            {
                _ownsBackend = false;
                return;
            }

            string nodeExe = ResolveNodeExe();
            string uiIndex = Path.Combine(_baseDir, "dist", "ui", "index.html");
            if (!File.Exists(uiIndex))
            {
                SetStatus("Membangun tampilan Studio UI pertama kali...");
                string viteBin = Path.Combine(_baseDir, "node_modules", "vite", "bin", "vite.js");
                var buildPsi = new ProcessStartInfo
                {
                    FileName = nodeExe,
                    Arguments = "\"" + viteBin + "\" build",
                    WorkingDirectory = _baseDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardError = true
                };
                using (var bp = Process.Start(buildPsi))
                {
                    string buildErr = bp.StandardError.ReadToEnd();
                    bp.WaitForExit();
                    if (bp.ExitCode != 0)
                    {
                        throw new Exception("Gagal build UI:\n" + buildErr);
                    }
                }
            }

            SetStatus("Menyalakan engine AI & Remotion...");

            string logDir = Path.Combine(_baseDir, "logs");
            Directory.CreateDirectory(logDir);
            _logWriter = new StreamWriter(
                Path.Combine(logDir, "studio-server.log"),
                true,
                Encoding.UTF8
            );
            AppendLog("\n--- Native Desktop launch " + DateTime.Now.ToString("s") + " ---");

            // Prefer pre-compiled JS server (1 tiny node.exe process, zero tsx/esbuild RAM overhead)
            string compiledServer = Path.Combine(_baseDir, "dist", "server", "server", "index.js");
            string serverArgs;
            if (File.Exists(compiledServer))
            {
                serverArgs = "--optimize-for-size --max-semi-space-size=4 \"" + compiledServer + "\"";
            }
            else
            {
                string tsxCli = Path.Combine(_baseDir, "node_modules", "tsx", "dist", "cli.mjs");
                string serverEntry = Path.Combine(_baseDir, "src", "server", "index.ts");
                serverArgs = "\"" + tsxCli + "\" \"" + serverEntry + "\"";
            }

            var psi = new ProcessStartInfo
            {
                FileName = nodeExe,
                Arguments = serverArgs,
                WorkingDirectory = _baseDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true
            };
            psi.EnvironmentVariables["AUTO_EDITOR_PORT"] = _port.ToString();

            var errBuffer = new StringBuilder();
            _backendProc = new Process { StartInfo = psi, EnableRaisingEvents = true };
            _backendProc.OutputDataReceived += (s, ev) =>
            {
                if (ev.Data != null) AppendLog(ev.Data);
            };
            _backendProc.ErrorDataReceived += (s, ev) =>
            {
                if (ev.Data != null)
                {
                    AppendLog(ev.Data);
                    if (errBuffer.Length < 1000) errBuffer.AppendLine(ev.Data);
                }
            };

            _backendProc.Start();
            _backendProc.BeginOutputReadLine();
            _backendProc.BeginErrorReadLine();
            _ownsBackend = true;

            var sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < 25000)
            {
                if (IsServerHealthy()) return;
                if (_backendProc.HasExited)
                {
                    throw new Exception("Engine server berhenti tak terduga:\n" + errBuffer);
                }
                Thread.Sleep(200);
            }

            throw new Exception("Engine server tidak merespons dalam 25 detik.");
        }

        private void StopBackendIfOwned()
        {
            if (!_ownsBackend || _backendProc == null) return;
            _ownsBackend = false;
            try
            {
                if (!_backendProc.HasExited)
                {
                    int pid = _backendProc.Id;
                    var killPsi = new ProcessStartInfo
                    {
                        FileName = "taskkill.exe",
                        Arguments = "/PID " + pid + " /T /F",
                        UseShellExecute = false,
                        CreateNoWindow = true
                    };
                    using (var kp = Process.Start(killPsi))
                    {
                        kp.WaitForExit(3000);
                    }
                }
            }
            catch { }
            finally
            {
                try { _backendProc.Dispose(); } catch { }
                _backendProc = null;
                lock (_logLock)
                {
                    if (_logWriter != null)
                    {
                        try { _logWriter.Dispose(); } catch { }
                        _logWriter = null;
                    }
                }
            }
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            try
            {
                if (_webView != null)
                {
                    _webView.Dispose();
                    _webView = null;
                }
            }
            catch { }
            StopBackendIfOwned();
        }
    }
}
