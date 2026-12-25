using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Auto Editor Studio Setup")]
[assembly: AssemblyDescription("Installer for Auto Editor Studio v0.1.0")]
[assembly: AssemblyCompany("RedLineBoomBoom")]
[assembly: AssemblyProduct("Auto Editor Studio Setup")]
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyFileVersion("0.1.0.0")]

namespace AutoEditorSetup
{
    internal static class NativeWin
    {
        [DllImport("dwmapi.dll")]
        internal static extern int DwmSetWindowAttribute(
            IntPtr hwnd,
            int attr,
            ref int attrValue,
            int attrSize
        );

        [DllImport("user32.dll", SetLastError = true)]
        internal static extern bool SetProcessDPIAware();
    }

    internal sealed class SetupForm : Form
    {
        private const string RepoZipUrl =
            "https://github.com/RedLineBoomBoom/Auto-Editor-Studio/archive/refs/heads/main.zip";
        private const string AppName = "Auto Editor Studio";
        private const string AppVersion = "v0.1.0";

        private readonly TextBox _dirBox;
        private readonly Button _browseBtn;
        private readonly CheckBox _desktopChk;
        private readonly CheckBox _startMenuChk;
        private readonly CheckBox _launchChk;
        private readonly ProgressBar _progress;
        private readonly Label _statusLabel;
        private readonly TextBox _logBox;
        private readonly Button _installBtn;
        private readonly Button _closeBtn;

        private bool _installing;

        public SetupForm()
        {
            Text = AppName + " " + AppVersion + " — Setup";
            Size = new Size(640, 520);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(14, 16, 22);
            ForeColor = Color.FromArgb(241, 245, 249);
            Font = new Font("Segoe UI", 9.5f);

            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { }

            HandleCreated += (s, e) =>
            {
                try
                {
                    int dark = 1;
                    NativeWin.DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int));
                }
                catch { }
            };

            // Header panel
            var header = new Panel
            {
                Dock = DockStyle.Top,
                Height = 86,
                BackColor = Color.FromArgb(20, 23, 31),
                Padding = new Padding(22, 16, 22, 12)
            };
            var title = new Label
            {
                Text = AppName + "  " + AppVersion,
                Font = new Font("Segoe UI", 16f, FontStyle.Bold),
                ForeColor = Color.White,
                AutoSize = true,
                Location = new Point(22, 16)
            };
            var subtitle = new Label
            {
                Text = "AI-Agent Automated Editorial Video Editor • Native Windows Setup Wizard",
                Font = new Font("Segoe UI", 9.2f),
                ForeColor = Color.FromArgb(156, 163, 175),
                AutoSize = true,
                Location = new Point(24, 50)
            };
            var accentLine = new Panel
            {
                Dock = DockStyle.Bottom,
                Height = 2,
                BackColor = Color.FromArgb(230, 126, 69)
            };
            header.Controls.Add(title);
            header.Controls.Add(subtitle);
            header.Controls.Add(accentLine);
            Controls.Add(header);

            // Install path
            var dirLabel = new Label
            {
                Text = "Install Location:",
                Location = new Point(24, 104),
                AutoSize = true,
                ForeColor = Color.FromArgb(203, 213, 225),
                Font = new Font("Segoe UI", 9.2f, FontStyle.Bold)
            };
            Controls.Add(dirLabel);

            string defaultDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                AppName
            );
            _dirBox = new TextBox
            {
                Text = defaultDir,
                Location = new Point(24, 128),
                Width = 482,
                BackColor = Color.FromArgb(24, 28, 38),
                ForeColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle
            };
            _browseBtn = new Button
            {
                Text = "Browse...",
                Location = new Point(514, 126),
                Width = 86,
                Height = 27,
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(36, 42, 56),
                ForeColor = Color.White
            };
            _browseBtn.FlatAppearance.BorderColor = Color.FromArgb(60, 68, 86);
            _browseBtn.Click += (s, e) =>
            {
                using (var dlg = new FolderBrowserDialog())
                {
                    dlg.SelectedPath = _dirBox.Text;
                    if (dlg.ShowDialog(this) == DialogResult.OK)
                    {
                        _dirBox.Text = dlg.SelectedPath;
                    }
                }
            };
            Controls.Add(_dirBox);
            Controls.Add(_browseBtn);

            // Checkboxes
            _desktopChk = new CheckBox
            {
                Text = "Create Desktop shortcut",
                Checked = true,
                AutoSize = true,
                Location = new Point(24, 166),
                ForeColor = Color.FromArgb(226, 232, 240)
            };
            _startMenuChk = new CheckBox
            {
                Text = "Create Start Menu shortcut",
                Checked = true,
                AutoSize = true,
                Location = new Point(214, 166),
                ForeColor = Color.FromArgb(226, 232, 240)
            };
            _launchChk = new CheckBox
            {
                Text = "Launch after install",
                Checked = true,
                AutoSize = true,
                Location = new Point(422, 166),
                ForeColor = Color.FromArgb(226, 232, 240)
            };
            Controls.Add(_desktopChk);
            Controls.Add(_startMenuChk);
            Controls.Add(_launchChk);

            // Status + Progress
            _statusLabel = new Label
            {
                Text = "Ready to install Auto Editor Studio (checks Node.js & FFmpeg automatically).",
                Location = new Point(24, 200),
                Width = 576,
                Height = 22,
                ForeColor = Color.FromArgb(255, 184, 149)
            };
            Controls.Add(_statusLabel);

            _progress = new ProgressBar
            {
                Location = new Point(24, 226),
                Width = 576,
                Height = 14,
                Minimum = 0,
                Maximum = 100,
                Value = 0
            };
            Controls.Add(_progress);

            // Log console
            _logBox = new TextBox
            {
                Location = new Point(24, 250),
                Width = 576,
                Height = 166,
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BackColor = Color.FromArgb(9, 11, 16),
                ForeColor = Color.FromArgb(148, 163, 184),
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 8.5f)
            };
            Controls.Add(_logBox);

            // Bottom buttons
            _installBtn = new Button
            {
                Text = "Install Auto Editor Studio",
                Location = new Point(366, 430),
                Width = 152,
                Height = 34,
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(230, 126, 69),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            _installBtn.FlatAppearance.BorderSize = 0;
            _installBtn.Click += async (s, e) => await RunInstallAsync();

            _closeBtn = new Button
            {
                Text = "Cancel",
                Location = new Point(526, 430),
                Width = 74,
                Height = 34,
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(36, 42, 56),
                ForeColor = Color.White
            };
            _closeBtn.FlatAppearance.BorderColor = Color.FromArgb(60, 68, 86);
            _closeBtn.Click += (s, e) => Close();

            Controls.Add(_installBtn);
            Controls.Add(_closeBtn);
        }

        private void SetUiStatus(string text, int pct)
        {
            if (InvokeRequired)
            {
                BeginInvoke((Action)(() => SetUiStatus(text, pct)));
                return;
            }
            _statusLabel.Text = text;
            _progress.Value = Math.Max(0, Math.Min(100, pct));
        }

        private void AppendLog(string line)
        {
            if (string.IsNullOrWhiteSpace(line)) return;
            if (InvokeRequired)
            {
                BeginInvoke((Action)(() => AppendLog(line)));
                return;
            }
            _logBox.AppendText(line.TrimEnd() + Environment.NewLine);
        }

        private static string RefreshProcessPath()
        {
            string machine = Environment.GetEnvironmentVariable("Path", EnvironmentVariableTarget.Machine) ?? "";
            string user = Environment.GetEnvironmentVariable("Path", EnvironmentVariableTarget.User) ?? "";
            string combined = machine + ";" + user;
            // Ensure standard Node.js directory is also checked immediately after winget install
            string progNode = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs");
            if (Directory.Exists(progNode) && combined.IndexOf(progNode, StringComparison.OrdinalIgnoreCase) < 0)
            {
                combined = progNode + ";" + combined;
            }
            Environment.SetEnvironmentVariable("Path", combined, EnvironmentVariableTarget.Process);
            return combined;
        }

        private Task<int> RunCmdAsync(string fileName, string args, string workDir, bool logOutput)
        {
            return Task.Run(() =>
            {
                var psi = new ProcessStartInfo
                {
                    FileName = fileName,
                    Arguments = args,
                    WorkingDirectory = string.IsNullOrEmpty(workDir) ? Environment.CurrentDirectory : workDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                using (var proc = new Process { StartInfo = psi })
                {
                    proc.OutputDataReceived += (s, e) =>
                    {
                        if (logOutput && !string.IsNullOrWhiteSpace(e.Data)) AppendLog(e.Data);
                    };
                    proc.ErrorDataReceived += (s, e) =>
                    {
                        if (logOutput && !string.IsNullOrWhiteSpace(e.Data)) AppendLog(e.Data);
                    };
                    proc.Start();
                    proc.BeginOutputReadLine();
                    proc.BeginErrorReadLine();
                    proc.WaitForExit();
                    return proc.ExitCode;
                }
            });
        }

        private async Task<bool> IsToolAvailableAsync(string cmd, string args)
        {
            try
            {
                int code = await RunCmdAsync("cmd.exe", "/c " + cmd + " " + args, "", false);
                return code == 0;
            }
            catch
            {
                return false;
            }
        }

        private static void CopyDirectory(string sourceDir, string destDir)
        {
            Directory.CreateDirectory(destDir);
            foreach (string file in Directory.GetFiles(sourceDir))
            {
                string targetFile = Path.Combine(destDir, Path.GetFileName(file));
                // Never overwrite user's existing .env on upgrade!
                if (string.Equals(Path.GetFileName(file), ".env", StringComparison.OrdinalIgnoreCase) &&
                    File.Exists(targetFile))
                {
                    continue;
                }
                File.Copy(file, targetFile, true);
            }
            foreach (string dir in Directory.GetDirectories(sourceDir))
            {
                string name = Path.GetFileName(dir);
                if (name == ".git" || name == "projects" || name == "node_modules") continue;
                CopyDirectory(dir, Path.Combine(destDir, name));
            }
        }

        private async Task CreateShortcutAsync(string shortcutPath, string targetExe, string workDir, string iconPath)
        {
            string ps = string.Format(
                "$w = New-Object -ComObject WScript.Shell; " +
                "$s = $w.CreateShortcut('{0}'); " +
                "$s.TargetPath = '{1}'; " +
                "$s.WorkingDirectory = '{2}'; " +
                "$s.IconLocation = '{3}'; " +
                "$s.Description = 'Auto Editor Studio v0.1.0'; " +
                "$s.Save();",
                shortcutPath.Replace("'", "''"),
                targetExe.Replace("'", "''"),
                workDir.Replace("'", "''"),
                iconPath.Replace("'", "''")
            );
            await RunCmdAsync("powershell.exe", "-NoProfile -ExecutionPolicy Bypass -Command \"" + ps.Replace("\"", "\\\"") + "\"", workDir, false);
        }

        private async Task RunInstallAsync()
        {
            if (_installing) return;
            _installing = true;
            _installBtn.Enabled = false;
            _browseBtn.Enabled = false;
            _dirBox.Enabled = false;

            string installDir = _dirBox.Text.Trim();
            string tempZip = Path.Combine(Path.GetTempPath(), "AutoEditorStudio_Setup_" + Guid.NewGuid().ToString("N") + ".zip");
            string tempExtract = Path.Combine(Path.GetTempPath(), "AutoEditorStudio_Extract_" + Guid.NewGuid().ToString("N"));

            try
            {
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)3072;
                Directory.CreateDirectory(installDir);

                // STEP 1: Check / Install Node.js
                SetUiStatus("1/6 Checking Node.js LTS...", 8);
                AppendLog("[1/6] Checking Node.js runtime...");
                if (!await IsToolAvailableAsync("node", "--version"))
                {
                    AppendLog("Node.js not found. Installing Node.js LTS via winget...");
                    SetUiStatus("1/6 Installing Node.js LTS (please wait)...", 12);
                    int wc = await RunCmdAsync(
                        "winget",
                        "install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements",
                        installDir,
                        true
                    );
                    RefreshProcessPath();
                    if (wc != 0 && !await IsToolAvailableAsync("node", "--version"))
                    {
                        throw new Exception("Node.js could not be installed automatically. Please install Node.js 20+ from https://nodejs.org and re-run Setup.");
                    }
                }
                else
                {
                    AppendLog("Node.js detected.");
                }

                // STEP 2: Check / Install FFmpeg
                SetUiStatus("2/6 Checking FFmpeg...", 22);
                AppendLog("[2/6] Checking FFmpeg...");
                if (!await IsToolAvailableAsync("ffmpeg", "-version"))
                {
                    AppendLog("FFmpeg not found. Installing FFmpeg Essentials via winget...");
                    SetUiStatus("2/6 Installing FFmpeg (please wait)...", 26);
                    await RunCmdAsync(
                        "winget",
                        "install --id Gyan.FFmpeg.Essentials -e --silent --accept-package-agreements --accept-source-agreements",
                        installDir,
                        true
                    );
                    RefreshProcessPath();
                }
                else
                {
                    AppendLog("FFmpeg detected.");
                }

                // STEP 3: Download clean release package from GitHub
                SetUiStatus("3/6 Downloading Auto Editor Studio " + AppVersion + "...", 36);
                AppendLog("[3/6] Downloading package from GitHub...");
                using (var wc = new WebClient())
                {
                    wc.Headers.Add("User-Agent", "AutoEditorStudioSetup/0.1.0");
                    wc.DownloadProgressChanged += (s, ev) =>
                    {
                        int p = 36 + (int)(ev.ProgressPercentage * 0.16);
                        SetUiStatus("3/6 Downloading package (" + ev.ProgressPercentage + "%)...", p);
                    };
                    await wc.DownloadFileTaskAsync(new Uri(RepoZipUrl), tempZip);
                }

                SetUiStatus("3/6 Extracting application files...", 54);
                AppendLog("Extracting files into " + installDir + "...");
                await Task.Run(() =>
                {
                    ZipFile.ExtractToDirectory(tempZip, tempExtract);
                    string[] roots = Directory.GetDirectories(tempExtract);
                    string payloadRoot = roots.Length == 1 ? roots[0] : tempExtract;
                    CopyDirectory(payloadRoot, installDir);
                });

                // Prepare .env from .env.example if user doesn't have one yet
                string envPath = Path.Combine(installDir, ".env");
                string envExample = Path.Combine(installDir, ".env.example");
                if (!File.Exists(envPath) && File.Exists(envExample))
                {
                    File.Copy(envExample, envPath, false);
                }

                // STEP 4: npm install
                SetUiStatus("4/6 Installing dependencies (npm install)...", 64);
                AppendLog("[4/6] Running npm install (this takes 1-2 minutes on first install)...");
                RefreshProcessPath();
                int npmCode = await RunCmdAsync("cmd.exe", "/c npm.cmd install --no-audit --no-fund", installDir, true);
                if (npmCode != 0)
                {
                    throw new Exception("npm install failed (exit code " + npmCode + "). Please check your internet connection.");
                }

                // STEP 5: Build server & UI
                SetUiStatus("5/6 Building Studio UI & server...", 84);
                AppendLog("[5/6] Building server & Studio UI...");
                int buildCode = await RunCmdAsync("cmd.exe", "/c npm.cmd run server:build && npm.cmd run ui:build", installDir, true);
                if (buildCode != 0)
                {
                    throw new Exception("Build failed (exit code " + buildCode + ").");
                }

                // STEP 6: Shortcuts & Uninstaller
                SetUiStatus("6/6 Creating shortcuts...", 94);
                AppendLog("[6/6] Creating shortcuts and uninstaller...");
                string exePath = Path.Combine(installDir, "Auto Editor Studio.exe");
                string iconPath = Path.Combine(installDir, "assets", "app-icon.ico");

                if (_desktopChk.Checked)
                {
                    string desktopLnk = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                        AppName + ".lnk"
                    );
                    await CreateShortcutAsync(desktopLnk, exePath, installDir, iconPath);
                }
                if (_startMenuChk.Checked)
                {
                    string startDir = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                        AppName
                    );
                    Directory.CreateDirectory(startDir);
                    await CreateShortcutAsync(Path.Combine(startDir, AppName + ".lnk"), exePath, installDir, iconPath);
                }

                string uninstallBat = Path.Combine(installDir, "Uninstall Auto Editor Studio.bat");
                File.WriteAllText(uninstallBat,
                    "@echo off\r\n" +
                    "echo Removing shortcuts and closing Auto Editor Studio...\r\n" +
                    "taskkill /F /IM \"Auto Editor Studio.exe\" >nul 2>&1\r\n" +
                    "del /Q \"%USERPROFILE%\\Desktop\\Auto Editor Studio.lnk\" >nul 2>&1\r\n" +
                    "rmdir /S /Q \"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Auto Editor Studio\" >nul 2>&1\r\n" +
                    "echo Done! You may now delete the folder: \"%~dp0\"\r\n" +
                    "pause\r\n"
                );

                SetUiStatus("Installation complete! Auto Editor Studio " + AppVersion + " is ready.", 100);
                AppendLog("SUCCESS! Installed to: " + installDir);
                _closeBtn.Text = "Finish";

                if (_launchChk.Checked && File.Exists(exePath))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = exePath,
                        WorkingDirectory = installDir,
                        UseShellExecute = true
                    });
                }
            }
            catch (Exception ex)
            {
                SetUiStatus("Installation failed: " + ex.Message, 0);
                AppendLog("ERROR: " + ex.Message);
                MessageBox.Show(this, ex.Message, AppName + " Setup Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                _installBtn.Enabled = true;
                _browseBtn.Enabled = true;
                _dirBox.Enabled = true;
            }
            finally
            {
                _installing = false;
                try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
                try { if (Directory.Exists(tempExtract)) Directory.Delete(tempExtract, true); } catch { }
            }
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            try { NativeWin.SetProcessDPIAware(); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupForm());
        }
    }
}
