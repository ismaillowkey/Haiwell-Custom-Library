using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using HaiwellCustomLibraryManager.Models;
using HaiwellCustomLibraryManager.Services;

namespace HaiwellCustomLibraryManager
{
    public class MainForm : Form
    {
        private const string GitHubLatestReleaseApiUrl = "https://api.github.com/repos/ismaillowkey/Haiwell-Custom-Library/releases/latest";
        private const string GitHubReleasesPageUrl = "https://github.com/ismaillowkey/Haiwell-Custom-Library/releases/latest";

        private readonly HaiwellInstallerService _installer = new HaiwellInstallerService();
        private readonly List<LibraryItem> _libraries;

        private TextBox _txtHaiwellPath;
        private Button _btnBrowsePath;
        private Label _lblPathStatus;

        private ListView _lvLibraries;
        private Button _btnInstallSelected;
        private Button _btnInstallAll;
        private Button _btnUninstallSelected;
        private Button _btnRestoreBackup;
        private Button _btnRefresh;

        private Label _lblLibTitle;
        private Label _lblLibMeta;
        private Label _lblLibDesc;

        private TabControl _tabRight;
        private ComboBox _cboExamples;
        private Label _lblExampleDesc;
        private TextBox _txtExampleCode;
        private Button _btnCopyScript;

        private Label _lblHwdevFile;
        private Label _lblHwdevNotes;
        private Button _btnOpenHwdev;
        private Button _btnSaveHwdevCopy;

        private TextBox _txtLog;
        private Button _btnClearLog;
        private ToolStripMenuItem _menuCheckUpdate;

        public MainForm()
        {
            _libraries = HaiwellLibraryCatalog.GetAllLibraries();
            InitializeUi();
            LoadInitialState();
            Shown += OnMainFormShown;
        }

        private void InitializeUi()
        {
            Text = "Haiwell Custom Library v0.3.1 by Ismail Lowkey";
            try
            {
                Icon appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (appIcon != null)
                {
                    Icon = appIcon;
                }
            }
            catch
            {
                // Ignore if icon cannot be loaded
            }
            Size = new Size(1120, 720);
            MinimumSize = new Size(960, 620);
            StartPosition = FormStartPosition.CenterScreen;
            WindowState = FormWindowState.Maximized;
            Font = new Font("Segoe UI", 9.5F);
            BackColor = Color.FromArgb(245, 247, 250);

            // Top bar: Haiwell Cloud SCADA installation path
            var topPanel = new Panel
            {
                Dock = DockStyle.Top,
                Height = 68,
                Padding = new Padding(14, 10, 14, 8),
                BackColor = Color.White
            };

            var lblPath = new Label
            {
                Text = "Haiwell Cloud SCADA Installation Folder:",
                Location = new Point(14, 10),
                AutoSize = true,
                Font = new Font("Segoe UI", 9F, FontStyle.Bold),
                ForeColor = Color.FromArgb(30, 41, 59)
            };

            _txtHaiwellPath = new TextBox
            {
                Location = new Point(14, 33),
                Width = 650,
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right
            };
            _txtHaiwellPath.TextChanged += (s, e) => UpdatePathStatusAndList();

            _btnBrowsePath = new Button
            {
                Text = "Browse...",
                Location = new Point(674, 31),
                Size = new Size(95, 27),
                Anchor = AnchorStyles.Top | AnchorStyles.Right
            };
            _btnBrowsePath.Click += OnBrowsePathClick;

            _lblPathStatus = new Label
            {
                Text = "Checking...",
                Location = new Point(780, 36),
                Size = new Size(300, 22),
                Anchor = AnchorStyles.Top | AnchorStyles.Right,
                Font = new Font("Segoe UI", 9F, FontStyle.Bold)
            };

            topPanel.Controls.Add(lblPath);
            topPanel.Controls.Add(_txtHaiwellPath);
            topPanel.Controls.Add(_btnBrowsePath);
            topPanel.Controls.Add(_lblPathStatus);

            // Main Split Container (keep left table panel compact)
            var split = new SplitContainer
            {
                Dock = DockStyle.Fill,
                FixedPanel = FixedPanel.Panel1,
                Panel1MinSize = 360,
                SplitterDistance = 420,
                Padding = new Padding(12),
                BackColor = Color.FromArgb(245, 247, 250)
            };
            Shown += (s, e) =>
            {
                split.SplitterDistance = 420;
            };

            // Left Panel: Library Checklist + Action Buttons
            var leftGroup = new GroupBox
            {
                Text = "Custom Libraries",
                Dock = DockStyle.Fill,
                Padding = new Padding(10),
                BackColor = Color.White
            };

            _lvLibraries = new ListView
            {
                Dock = DockStyle.Fill,
                View = View.Details,
                CheckBoxes = true,
                FullRowSelect = true,
                GridLines = true,
                MultiSelect = false
            };
            _lvLibraries.Columns.Add("Library", 220);
            _lvLibraries.Columns.Add("Version", 55);
            _lvLibraries.Columns.Add("Status", 95);
            _lvLibraries.SelectedIndexChanged += OnLibrarySelected;

            var actionPanel = new FlowLayoutPanel
            {
                Dock = DockStyle.Bottom,
                Height = 84,
                Padding = new Padding(0, 8, 0, 0),
                FlowDirection = FlowDirection.LeftToRight,
                WrapContents = true
            };

            _btnInstallSelected = CreatePrimaryButton("Install Selected");
            _btnInstallSelected.Click += OnInstallSelectedClick;

            _btnInstallAll = CreateSecondaryButton("Install All");
            _btnInstallAll.Click += OnInstallAllClick;

            _btnUninstallSelected = CreateDangerSecondaryButton("Uninstall Selected");
            _btnUninstallSelected.Click += OnUninstallSelectedClick;

            _btnRestoreBackup = CreateSecondaryButton("Restore variable.js");
            _btnRestoreBackup.Click += OnRestoreBackupClick;

            _btnRefresh = CreateSecondaryButton("Refresh");
            _btnRefresh.Click += (s, e) => RefreshLibraryStatuses();

            actionPanel.Controls.Add(_btnInstallSelected);
            actionPanel.Controls.Add(_btnInstallAll);
            actionPanel.Controls.Add(_btnUninstallSelected);
            actionPanel.Controls.Add(_btnRestoreBackup);
            actionPanel.Controls.Add(_btnRefresh);

            leftGroup.Controls.Add(_lvLibraries);
            leftGroup.Controls.Add(actionPanel);
            split.Panel1.Controls.Add(leftGroup);

            // Right Panel: Library Details + Tabs (Task Script, Example .hwdev, Log)
            var rightTopPanel = new Panel
            {
                Dock = DockStyle.Top,
                Height = 102,
                Padding = new Padding(12),
                BackColor = Color.White
            };

            _lblLibTitle = new Label
            {
                Text = "Select a library on the left",
                Location = new Point(12, 8),
                AutoSize = true,
                Font = new Font("Segoe UI", 12F, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42)
            };

            _lblLibMeta = new Label
            {
                Text = "",
                Location = new Point(12, 34),
                AutoSize = true,
                Font = new Font("Segoe UI", 9F, FontStyle.Bold),
                ForeColor = Color.FromArgb(37, 99, 235)
            };

            _lblLibDesc = new Label
            {
                Text = "",
                Location = new Point(12, 56),
                Size = new Size(600, 40),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                ForeColor = Color.FromArgb(71, 85, 105)
            };

            rightTopPanel.Controls.Add(_lblLibTitle);
            rightTopPanel.Controls.Add(_lblLibMeta);
            rightTopPanel.Controls.Add(_lblLibDesc);

            _tabRight = new TabControl
            {
                Dock = DockStyle.Fill,
                Padding = new Point(10, 6)
            };

            // Tab 1: Example Task Script
            var tabScript = new TabPage("Example Task Script");
            tabScript.Padding = new Padding(10);
            tabScript.BackColor = Color.White;

            var scriptHeader = new Panel { Dock = DockStyle.Top, Height = 72 };
            var lblSelectEx = new Label
            {
                Text = "Select Script Example:",
                Location = new Point(0, 4),
                AutoSize = true,
                Font = new Font("Segoe UI", 9F, FontStyle.Bold)
            };

            _cboExamples = new ComboBox
            {
                Location = new Point(155, 1),
                Width = 340,
                DropDownStyle = ComboBoxStyle.DropDownList
            };
            _cboExamples.SelectedIndexChanged += OnExampleSelected;

            _btnCopyScript = CreatePrimaryButton("Copy Script");
            _btnCopyScript.Location = new Point(510, 0);
            _btnCopyScript.Size = new Size(115, 28);
            _btnCopyScript.Click += OnCopyScriptClick;

            _lblExampleDesc = new Label
            {
                Location = new Point(0, 34),
                Size = new Size(620, 34),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                ForeColor = Color.FromArgb(71, 85, 105)
            };

            scriptHeader.Controls.Add(lblSelectEx);
            scriptHeader.Controls.Add(_cboExamples);
            scriptHeader.Controls.Add(_btnCopyScript);
            scriptHeader.Controls.Add(_lblExampleDesc);

            _txtExampleCode = new TextBox
            {
                Dock = DockStyle.Fill,
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Both,
                WordWrap = false,
                Font = new Font("Consolas", 10F),
                BackColor = Color.FromArgb(15, 23, 42),
                ForeColor = Color.FromArgb(226, 232, 240)
            };

            tabScript.Controls.Add(_txtExampleCode);
            tabScript.Controls.Add(scriptHeader);

            // Tab 2: Example HMI Program (.hwdev)
            var tabHwdev = new TabPage("Example HMI Program (.hwdev)");
            tabHwdev.Padding = new Padding(16);
            tabHwdev.BackColor = Color.White;

            _lblHwdevFile = new Label
            {
                Location = new Point(16, 16),
                Size = new Size(600, 26),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                Font = new Font("Segoe UI", 10F, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42)
            };

            _lblHwdevNotes = new Label
            {
                Location = new Point(16, 48),
                Size = new Size(600, 60),
                Anchor = AnchorStyles.Top | AnchorStyles.Left | AnchorStyles.Right,
                ForeColor = Color.FromArgb(71, 85, 105)
            };

            _btnOpenHwdev = CreatePrimaryButton("Open in Haiwell");
            _btnOpenHwdev.Location = new Point(16, 120);
            _btnOpenHwdev.Size = new Size(160, 36);
            _btnOpenHwdev.Click += OnOpenHwdevClick;

            _btnSaveHwdevCopy = CreateSecondaryButton("Save .hwdev Copy...");
            _btnSaveHwdevCopy.Location = new Point(188, 120);
            _btnSaveHwdevCopy.Size = new Size(190, 36);
            _btnSaveHwdevCopy.Click += OnSaveHwdevCopyClick;

            tabHwdev.Controls.Add(_lblHwdevFile);
            tabHwdev.Controls.Add(_lblHwdevNotes);
            tabHwdev.Controls.Add(_btnOpenHwdev);
            tabHwdev.Controls.Add(_btnSaveHwdevCopy);

            // Tab 3: Install Log
            var tabLog = new TabPage("Install Log");
            tabLog.Padding = new Padding(10);
            tabLog.BackColor = Color.White;

            _txtLog = new TextBox
            {
                Dock = DockStyle.Fill,
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                Font = new Font("Consolas", 9.5F),
                BackColor = Color.FromArgb(248, 250, 252),
                ForeColor = Color.FromArgb(30, 41, 59)
            };

            var logFooter = new Panel { Dock = DockStyle.Bottom, Height = 38, Padding = new Padding(0, 6, 0, 0) };
            _btnClearLog = CreateSecondaryButton("Clear Log");
            _btnClearLog.Dock = DockStyle.Right;
            _btnClearLog.Click += (s, e) => _txtLog.Clear();
            logFooter.Controls.Add(_btnClearLog);

            tabLog.Controls.Add(_txtLog);
            tabLog.Controls.Add(logFooter);

            _tabRight.TabPages.Add(tabScript);
            _tabRight.TabPages.Add(tabHwdev);
            _tabRight.TabPages.Add(tabLog);

            split.Panel2.Controls.Add(_tabRight);
            split.Panel2.Controls.Add(rightTopPanel);

            var menuStrip = new MenuStrip
            {
                Dock = DockStyle.Top,
                BackColor = Color.White,
                Font = new Font("Segoe UI", 9.5F)
            };

            var menuFile = new ToolStripMenuItem("File");
            var menuExit = new ToolStripMenuItem("Exit");
            menuExit.Click += (s, e) => Close();
            menuFile.DropDownItems.Add(menuExit);

            var menuAbout = new ToolStripMenuItem("About");
            var subMenuAbout = new ToolStripMenuItem("About");
            subMenuAbout.Click += OnAboutClick;
            var subMenuWhatsNew = new ToolStripMenuItem("What's New");
            subMenuWhatsNew.Click += OnWhatsNewClick;
            menuAbout.DropDownItems.Add(subMenuAbout);
            menuAbout.DropDownItems.Add(subMenuWhatsNew);

            _menuCheckUpdate = new ToolStripMenuItem("Check for Update");
            _menuCheckUpdate.Click += OnCheckForUpdateClick;

            menuStrip.Items.Add(menuFile);
            menuStrip.Items.Add(menuAbout);
            menuStrip.Items.Add(_menuCheckUpdate);

            Controls.Add(split);
            Controls.Add(topPanel);
            Controls.Add(menuStrip);
            MainMenuStrip = menuStrip;
        }

        private Button CreatePrimaryButton(string text)
        {
            var btn = new Button
            {
                Text = text,
                AutoSize = true,
                MinimumSize = new Size(105, 32),
                Padding = new Padding(10, 2, 10, 2),
                Margin = new Padding(0, 0, 6, 6),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(37, 99, 235),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 9F, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            btn.FlatAppearance.BorderSize = 0;
            btn.FlatAppearance.MouseOverBackColor = Color.FromArgb(29, 78, 216);
            return btn;
        }

        private Button CreateSecondaryButton(string text)
        {
            var btn = new Button
            {
                Text = text,
                AutoSize = true,
                MinimumSize = new Size(105, 32),
                Padding = new Padding(10, 2, 10, 2),
                Margin = new Padding(0, 0, 6, 6),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(248, 250, 252),
                ForeColor = Color.FromArgb(30, 41, 59),
                Font = new Font("Segoe UI", 9F, FontStyle.Regular),
                Cursor = Cursors.Hand
            };
            btn.FlatAppearance.BorderSize = 1;
            btn.FlatAppearance.BorderColor = Color.FromArgb(203, 213, 225);
            btn.FlatAppearance.MouseOverBackColor = Color.FromArgb(241, 245, 249);
            return btn;
        }

        private Button CreateDangerSecondaryButton(string text)
        {
            var btn = new Button
            {
                Text = text,
                AutoSize = true,
                MinimumSize = new Size(105, 32),
                Padding = new Padding(10, 2, 10, 2),
                Margin = new Padding(0, 0, 6, 6),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.White,
                ForeColor = Color.FromArgb(185, 28, 28),
                Font = new Font("Segoe UI", 9F, FontStyle.Regular),
                Cursor = Cursors.Hand
            };
            btn.FlatAppearance.BorderSize = 1;
            btn.FlatAppearance.BorderColor = Color.FromArgb(252, 165, 165);
            btn.FlatAppearance.MouseOverBackColor = Color.FromArgb(254, 242, 242);
            return btn;
        }

        private void LoadInitialState()
        {
            _txtHaiwellPath.Text = _installer.DetectHaiwellRoot();

            _lvLibraries.Items.Clear();
            foreach (LibraryItem lib in _libraries)
            {
                var lvi = new ListViewItem(lib.DisplayName);
                lvi.SubItems.Add(lib.Version);
                lvi.SubItems.Add("...");
                lvi.Tag = lib;
                _lvLibraries.Items.Add(lvi);
            }

            RefreshLibraryStatuses();

            if (_lvLibraries.Items.Count > 0)
            {
                _lvLibraries.Items[0].Selected = true;
            }
        }

        private void UpdatePathStatusAndList()
        {
            bool valid = _installer.IsValidHaiwellRoot(_txtHaiwellPath.Text.Trim());
            if (valid)
            {
                _lblPathStatus.Text = "OK - Haiwell Cloud SCADA Detected";
                _lblPathStatus.ForeColor = Color.FromArgb(22, 163, 74);
            }
            else
            {
                _lblPathStatus.Text = "Haiwell installation folder not found";
                _lblPathStatus.ForeColor = Color.FromArgb(220, 38, 38);
            }

            RefreshLibraryStatuses();
        }

        private void RefreshLibraryStatuses()
        {
            string root = _txtHaiwellPath.Text.Trim();
            foreach (ListViewItem lvi in _lvLibraries.Items)
            {
                var lib = lvi.Tag as LibraryItem;
                if (lib == null)
                {
                    continue;
                }

                bool installed = _installer.IsLibraryInstalled(root, lib);
                if (installed)
                {
                    lvi.SubItems[2].Text = "Installed";
                    lvi.ForeColor = Color.FromArgb(21, 128, 61);
                }
                else
                {
                    lvi.SubItems[2].Text = "Not Installed";
                    lvi.ForeColor = Color.FromArgb(51, 65, 85);
                }
            }
        }

        private LibraryItem GetSelectedLibrary()
        {
            if (_lvLibraries.SelectedItems.Count == 0)
            {
                return null;
            }
            return _lvLibraries.SelectedItems[0].Tag as LibraryItem;
        }

        private void OnLibrarySelected(object sender, EventArgs e)
        {
            LibraryItem lib = GetSelectedLibrary();
            if (lib == null)
            {
                return;
            }

            _lblLibTitle.Text = lib.DisplayName;
            _lblLibMeta.Text = "Category: " + lib.Category + "   |   Version: " + lib.Version + "   |   Usage: Common." + lib.CommonExportName;
            _lblLibDesc.Text = lib.Description;

            _cboExamples.Items.Clear();
            foreach (TaskScriptExample ex in lib.Examples)
            {
                _cboExamples.Items.Add(ex.Title);
            }

            if (_cboExamples.Items.Count > 0)
            {
                _cboExamples.SelectedIndex = 0;
            }
            else
            {
                _lblExampleDesc.Text = "";
                _txtExampleCode.Text = "";
            }

            UpdateHwdevPanel(lib);
        }

        private void OnExampleSelected(object sender, EventArgs e)
        {
            LibraryItem lib = GetSelectedLibrary();
            if (lib == null || _cboExamples.SelectedIndex < 0 || _cboExamples.SelectedIndex >= lib.Examples.Count)
            {
                return;
            }

            TaskScriptExample ex = lib.Examples[_cboExamples.SelectedIndex];
            _lblExampleDesc.Text = ex.Description;
            string codeText = ex.Code ?? string.Empty;
            codeText = codeText.Replace("\r\n", "\n").Replace("\r", "\n").Replace("\n", Environment.NewLine);
            _txtExampleCode.Text = codeText;
        }

        private void UpdateHwdevPanel(LibraryItem lib)
        {
            string hwdevPath = HaiwellLibraryCatalog.ResolveResourcePath(lib.AssetHwdevRelativePath, lib.RepoHwdevRelativePath);
            if (!string.IsNullOrEmpty(hwdevPath) && File.Exists(hwdevPath))
            {
                _lblHwdevFile.Text = "Example File: " + Path.GetFileName(hwdevPath);
                _lblHwdevNotes.Text = lib.HwdevNotes + Environment.NewLine + "Path: " + hwdevPath;
                _btnOpenHwdev.Enabled = true;
                _btnSaveHwdevCopy.Enabled = true;
            }
            else
            {
                _lblHwdevFile.Text = "Example file (.hwdev) is not available yet";
                _lblHwdevNotes.Text = lib.HwdevNotes;
                _btnOpenHwdev.Enabled = false;
                _btnSaveHwdevCopy.Enabled = false;
            }
        }

        private void OnBrowsePathClick(object sender, EventArgs e)
        {
            using (var dlg = new FolderBrowserDialog())
            {
                dlg.Description = "Select HaiwellScada3 installation folder";
                dlg.SelectedPath = _txtHaiwellPath.Text;
                if (dlg.ShowDialog() == DialogResult.OK)
                {
                    _txtHaiwellPath.Text = dlg.SelectedPath;
                }
            }
        }

        private void OnInstallSelectedClick(object sender, EventArgs e)
        {
            var targets = new List<LibraryItem>();
            foreach (ListViewItem lvi in _lvLibraries.CheckedItems)
            {
                var lib = lvi.Tag as LibraryItem;
                if (lib != null)
                {
                    targets.Add(lib);
                }
            }

            if (targets.Count == 0)
            {
                LibraryItem selected = GetSelectedLibrary();
                if (selected != null)
                {
                    targets.Add(selected);
                }
            }

            if (targets.Count == 0)
            {
                MessageBox.Show("Please check or select at least one library.", "Info", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }

            RunInstallBatch(targets);
        }

        private void OnInstallAllClick(object sender, EventArgs e)
        {
            RunInstallBatch(_libraries);
        }

        private void RunInstallBatch(List<LibraryItem> targets)
        {
            string root = _txtHaiwellPath.Text.Trim();
            if (!_installer.IsValidHaiwellRoot(root))
            {
                MessageBox.Show("Invalid Haiwell Cloud SCADA folder. Please check the installation path.", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            _tabRight.SelectedIndex = 2; // Switch to Install Log tab
            AppendLog("=== Starting installation (" + targets.Count + " libraries) ===");

            try
            {
                string bak = _installer.BackupVariableJs(root);
                AppendLog("[BACKUP] variable.js -> " + bak);
            }
            catch (Exception ex)
            {
                AppendLog("[ERROR] Failed to backup variable.js: " + ex.Message);
                MessageBox.Show("Failed to backup variable.js: " + ex.Message, "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            int successCount = 0;
            foreach (LibraryItem lib in targets)
            {
                OperationResult res = _installer.InstallLibrary(root, lib, AppendLog);
                if (res.IsSuccess)
                {
                    successCount++;
                    AppendLog("[OK] " + res.Message);
                }
                else
                {
                    AppendLog("[FAIL] " + res.Message);
                }
            }

            RefreshLibraryStatuses();
            AppendLog("=== Completed: " + successCount + "/" + targets.Count + " libraries installed ===");

            MessageBox.Show(
                successCount + " of " + targets.Count + " libraries installed successfully.\n\nPlease restart Scada.Develop.exe / Scada.CloudRuntime.exe if currently running.",
                "Installation Complete",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information
            );
        }

        private void OnUninstallSelectedClick(object sender, EventArgs e)
        {
            var targets = new List<LibraryItem>();
            foreach (ListViewItem lvi in _lvLibraries.CheckedItems)
            {
                var lib = lvi.Tag as LibraryItem;
                if (lib != null)
                {
                    targets.Add(lib);
                }
            }

            if (targets.Count == 0)
            {
                LibraryItem selected = GetSelectedLibrary();
                if (selected != null)
                {
                    targets.Add(selected);
                }
            }

            if (targets.Count == 0)
            {
                MessageBox.Show("Please check or select a library to uninstall.", "Info", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }

            string root = _txtHaiwellPath.Text.Trim();
            if (!_installer.IsValidHaiwellRoot(root))
            {
                MessageBox.Show("Invalid Haiwell Cloud SCADA folder.", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            _tabRight.SelectedIndex = 2;
            string bak = _installer.BackupVariableJs(root);
            AppendLog("[BACKUP] variable.js -> " + bak);

            foreach (LibraryItem lib in targets)
            {
                OperationResult res = _installer.UninstallLibrary(root, lib, AppendLog);
                if (res.IsSuccess)
                {
                    AppendLog("[OK] " + res.Message);
                }
                else
                {
                    AppendLog("[FAIL] " + res.Message);
                }
            }

            RefreshLibraryStatuses();
            MessageBox.Show("Uninstall process completed.", "Info", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        private void OnRestoreBackupClick(object sender, EventArgs e)
        {
            string root = _txtHaiwellPath.Text.Trim();
            if (!_installer.IsValidHaiwellRoot(root))
            {
                MessageBox.Show("Invalid Haiwell Cloud SCADA folder.", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            List<FileInfo> backups = _installer.GetBackupFiles(root);
            if (backups.Count == 0)
            {
                MessageBox.Show("No variable.js_bak backup file found.", "Restore", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }

            string selectedBackupPath = PromptSelectBackupFile(backups);
            if (string.IsNullOrEmpty(selectedBackupPath))
            {
                return;
            }

            string fileName = Path.GetFileName(selectedBackupPath);
            DialogResult confirm = MessageBox.Show(
                "Are you sure you want to restore variable.js from '" + fileName + "'?\nThis will overwrite the current variable.js.",
                "Confirm Restore",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Warning
            );

            if (confirm != DialogResult.Yes)
            {
                return;
            }

            OperationResult res = _installer.RestoreBackupFile(root, selectedBackupPath);
            RefreshLibraryStatuses();

            if (res.IsSuccess)
            {
                AppendLog("[RESTORE] " + res.Message);
                MessageBox.Show(res.Message, "Restore Successful", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            else
            {
                AppendLog("[ERROR] " + res.Message);
                MessageBox.Show(res.Message, "Restore Failed", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private string PromptSelectBackupFile(List<FileInfo> backups)
        {
            using (var dlg = new Form())
            {
                dlg.Text = "Select variable.js Backup to Restore";
                dlg.Size = new Size(520, 320);
                dlg.StartPosition = FormStartPosition.CenterParent;
                dlg.FormBorderStyle = FormBorderStyle.FixedDialog;
                dlg.MaximizeBox = false;
                dlg.MinimizeBox = false;
                dlg.Font = Font;

                var lbl = new Label
                {
                    Text = "Choose a backup file (oldest backup is usually the clean original file):",
                    Location = new Point(14, 12),
                    Size = new Size(475, 22)
                };

                var lb = new ListBox
                {
                    Location = new Point(14, 38),
                    Size = new Size(475, 185)
                };

                for (int i = 0; i < backups.Count; i++)
                {
                    FileInfo fi = backups[i];
                    string tag = "";
                    if (i == 0)
                    {
                        tag = " [Oldest / Original]";
                    }
                    else if (i == backups.Count - 1)
                    {
                        tag = " [Latest]";
                    }
                    lb.Items.Add(fi.Name + "  (" + fi.LastWriteTime.ToString("yyyy-MM-dd HH:mm:ss") + ")" + tag);
                }

                lb.SelectedIndex = 0;

                var btnOk = CreatePrimaryButton("Restore");
                btnOk.Location = new Point(268, 234);
                btnOk.DialogResult = DialogResult.OK;

                var btnCancel = CreateSecondaryButton("Cancel");
                btnCancel.Location = new Point(384, 234);
                btnCancel.DialogResult = DialogResult.Cancel;

                dlg.Controls.Add(lbl);
                dlg.Controls.Add(lb);
                dlg.Controls.Add(btnOk);
                dlg.Controls.Add(btnCancel);
                dlg.AcceptButton = btnOk;
                dlg.CancelButton = btnCancel;

                if (dlg.ShowDialog(this) == DialogResult.OK && lb.SelectedIndex >= 0)
                {
                    return backups[lb.SelectedIndex].FullName;
                }
            }

            return null;
        }

        private void OnCopyScriptClick(object sender, EventArgs e)
        {
            if (string.IsNullOrEmpty(_txtExampleCode.Text))
            {
                return;
            }
            Clipboard.SetText(_txtExampleCode.Text);
            MessageBox.Show("Example Task Script copied to clipboard.", "Copied", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }

        private void OnOpenHwdevClick(object sender, EventArgs e)
        {
            LibraryItem lib = GetSelectedLibrary();
            if (lib == null)
            {
                return;
            }

            string hwdevPath = HaiwellLibraryCatalog.ResolveResourcePath(lib.AssetHwdevRelativePath, lib.RepoHwdevRelativePath);
            if (string.IsNullOrEmpty(hwdevPath) || !File.Exists(hwdevPath))
            {
                MessageBox.Show("The .hwdev file was not found.", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            string developExe = _installer.GetDevelopExePath(_txtHaiwellPath.Text.Trim());
            if (File.Exists(developExe))
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = developExe,
                    Arguments = "\"" + hwdevPath + "\"",
                    UseShellExecute = true
                });
            }
            else
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = hwdevPath,
                    UseShellExecute = true
                });
            }
        }

        private void OnSaveHwdevCopyClick(object sender, EventArgs e)
        {
            LibraryItem lib = GetSelectedLibrary();
            if (lib == null)
            {
                return;
            }

            string hwdevPath = HaiwellLibraryCatalog.ResolveResourcePath(lib.AssetHwdevRelativePath, lib.RepoHwdevRelativePath);
            if (string.IsNullOrEmpty(hwdevPath) || !File.Exists(hwdevPath))
            {
                return;
            }

            using (var sfd = new SaveFileDialog())
            {
                sfd.Filter = "Haiwell Project (*.hwdev)|*.hwdev|All Files (*.*)|*.*";
                sfd.FileName = Path.GetFileName(hwdevPath);
                if (sfd.ShowDialog() == DialogResult.OK)
                {
                    File.Copy(hwdevPath, sfd.FileName, true);
                    MessageBox.Show("HMI project copy saved to:\n" + sfd.FileName, "Saved", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
            }
        }

        private void AppendLog(string message)
        {
            string line = "[" + DateTime.Now.ToString("HH:mm:ss") + "] " + message + Environment.NewLine;
            if (_txtLog.InvokeRequired)
            {
                _txtLog.Invoke(new Action(() => _txtLog.AppendText(line)));
            }
            else
            {
                _txtLog.AppendText(line);
            }
        }

        private void OnMainFormShown(object sender, EventArgs e)
        {
            Task.Run(() => CheckForUpdates(false));
        }

        private void OnAboutClick(object sender, EventArgs e)
        {
            string currentDisplay = GetCurrentVersionDisplay();
            MessageBox.Show(
                this,
                "Haiwell Custom Library Manager v" + currentDisplay + "\n" +
                "By Ismail Lowkey\n\n" +
                "Custom Node.js Library Manager for Haiwell Cloud SCADA / Haiwell HMI.\n\n" +
                "GitHub: https://github.com/ismaillowkey/Haiwell-Custom-Library",
                "About Haiwell Custom Library Manager",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information
            );
        }

        private void OnWhatsNewClick(object sender, EventArgs e)
        {
            string currentDisplay = GetCurrentVersionDisplay();
            MessageBox.Show(
                this,
                "What's New in v" + currentDisplay + ":\n\n" +
                "- Added automatic GitHub Releases update check on startup.\n" +
                "- Added menu bar with File, About (About & What's New), and Check for Update.\n" +
                "- Added full English README documentation.",
                "What's New",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information
            );
        }

        private void OnCheckForUpdateClick(object sender, EventArgs e)
        {
            _menuCheckUpdate.Enabled = false;
            AppendLog("[UPDATE] Checking for updates...");
            Task.Run(() => CheckForUpdates(true));
        }

        private void CheckForUpdates(bool isManual)
        {
            try
            {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;

                var request = (HttpWebRequest)WebRequest.Create(GitHubLatestReleaseApiUrl);
                request.Method = "GET";
                request.UserAgent = "HaiwellCustomLibraryManager";
                request.Accept = "application/vnd.github+json";
                request.Timeout = 5000;
                request.ReadWriteTimeout = 5000;

                string json;
                using (var response = (HttpWebResponse)request.GetResponse())
                using (Stream stream = response.GetResponseStream())
                {
                    if (stream == null)
                    {
                        if (isManual)
                        {
                            ShowManualUpdateMessage("Unable to read response from GitHub.", "Check for Update", MessageBoxIcon.Warning);
                        }
                        return;
                    }

                    using (var reader = new StreamReader(stream))
                    {
                        json = reader.ReadToEnd();
                    }
                }

                Match tagMatch = Regex.Match(json, "\"tag_name\"\\s*:\\s*\"([^\"]+)\"");
                if (!tagMatch.Success)
                {
                    if (isManual)
                    {
                        ShowManualUpdateMessage("No release version tag was found on GitHub.", "Check for Update", MessageBoxIcon.Information);
                    }
                    return;
                }

                string rawTag = tagMatch.Groups[1].Value.Trim();
                Version latestVersion = ParseNormalizedVersion(rawTag);
                if (latestVersion == null)
                {
                    if (isManual)
                    {
                        ShowManualUpdateMessage("Could not parse the latest release version (" + rawTag + ").", "Check for Update", MessageBoxIcon.Warning);
                    }
                    return;
                }

                Version currentRaw = Assembly.GetExecutingAssembly().GetName().Version;
                Version currentVersion = NormalizeVersion(currentRaw);
                string currentDisplay = GetCurrentVersionDisplay();

                if (latestVersion <= currentVersion)
                {
                    if (isManual)
                    {
                        ShowManualUpdateMessage(
                            "You are using the latest version (v" + currentDisplay + ").",
                            "No Update Available",
                            MessageBoxIcon.Information
                        );
                    }
                    return;
                }

                string releaseUrl = GitHubReleasesPageUrl;
                Match urlMatch = Regex.Match(json, "\"html_url\"\\s*:\\s*\"(https://github\\.com/[^\"]+/releases/tag/[^\"]+)\"");
                if (urlMatch.Success)
                {
                    releaseUrl = urlMatch.Groups[1].Value;
                }

                string latestDisplay = rawTag;

                if (IsDisposed || !IsHandleCreated)
                {
                    return;
                }

                BeginInvoke(new Action(() =>
                {
                    AppendLog("[UPDATE] New release available: " + latestDisplay + " (current: v" + currentDisplay + ")");

                    DialogResult choice = MessageBox.Show(
                        this,
                        "A new version of Haiwell Custom Library Manager is available!\n\n" +
                        "Current version: v" + currentDisplay + "\n" +
                        "Latest release: " + latestDisplay + "\n\n" +
                        "Would you like to open the GitHub Releases page to download the update?",
                        "Update Available",
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Information
                    );

                    if (choice == DialogResult.Yes)
                    {
                        Process.Start(new ProcessStartInfo
                        {
                            FileName = releaseUrl,
                            UseShellExecute = true
                        });
                    }
                }));
            }
            catch (WebException webEx)
            {
                if (isManual)
                {
                    var httpResp = webEx.Response as HttpWebResponse;
                    if (httpResp != null && httpResp.StatusCode == HttpStatusCode.NotFound)
                    {
                        ShowManualUpdateMessage(
                            "No published releases were found on GitHub yet.\nCurrent version: v" + GetCurrentVersionDisplay(),
                            "Check for Update",
                            MessageBoxIcon.Information
                        );
                    }
                    else
                    {
                        ShowManualUpdateMessage(
                            "Unable to check for updates.\n\nDetails: " + webEx.Message,
                            "Check for Update",
                            MessageBoxIcon.Warning
                        );
                    }
                }
            }
            catch (Exception ex)
            {
                if (isManual)
                {
                    ShowManualUpdateMessage(
                        "Unable to check for updates.\n\nDetails: " + ex.Message,
                        "Check for Update",
                        MessageBoxIcon.Warning
                    );
                }
            }
            finally
            {
                if (isManual && !IsDisposed && IsHandleCreated)
                {
                    BeginInvoke(new Action(() =>
                    {
                        _menuCheckUpdate.Enabled = true;
                    }));
                }
            }
        }

        private void ShowManualUpdateMessage(string message, string title, MessageBoxIcon icon)
        {
            if (IsDisposed || !IsHandleCreated)
            {
                return;
            }

            BeginInvoke(new Action(() =>
            {
                AppendLog("[UPDATE] " + message.Replace("\n", " "));
                MessageBox.Show(this, message, title, MessageBoxButtons.OK, icon);
            }));
        }

        private static string GetCurrentVersionDisplay()
        {
            Version currentRaw = Assembly.GetExecutingAssembly().GetName().Version;
            Version currentVersion = NormalizeVersion(currentRaw);
            return currentVersion.Major + "." + currentVersion.Minor + "." + currentVersion.Build;
        }

        private static Version ParseNormalizedVersion(string rawTag)
        {
            if (string.IsNullOrWhiteSpace(rawTag))
            {
                return null;
            }

            string cleaned = rawTag.Trim();
            if (cleaned.StartsWith("v", StringComparison.OrdinalIgnoreCase))
            {
                cleaned = cleaned.Substring(1);
            }

            int dashIndex = cleaned.IndexOf('-');
            if (dashIndex >= 0)
            {
                cleaned = cleaned.Substring(0, dashIndex);
            }

            Version parsed;
            if (!Version.TryParse(cleaned, out parsed))
            {
                return null;
            }

            return NormalizeVersion(parsed);
        }

        private static Version NormalizeVersion(Version version)
        {
            if (version == null)
            {
                return new Version(0, 0, 0, 0);
            }

            int build = version.Build;
            if (build < 0)
            {
                build = 0;
            }

            int revision = version.Revision;
            if (revision < 0)
            {
                revision = 0;
            }

            return new Version(version.Major, version.Minor, build, revision);
        }
    }
}
