using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using HaiwellCustomLibraryManager.Models;

namespace HaiwellCustomLibraryManager.Services
{
    /// <summary>
    /// Operation result returned to the UI after install, uninstall, or restore actions.
    /// </summary>
    public class OperationResult
    {
        public bool IsSuccess { get; set; }
        public string Message { get; set; }
    }

    /// <summary>
    /// Handles Haiwell Cloud SCADA detection, installing/uninstalling custom libraries,
    /// copying node_modules dependencies, and backing up / restoring variable.js.
    /// </summary>
    public class HaiwellInstallerService
    {
        private const string AnchorRequire = "var requestUtil = require(\"../utils/requestUtil\");";

        public string DetectHaiwellRoot()
        {
            string[] candidates = new string[]
            {
                @"C:\Program Files (x86)\Haiwell\HaiwellScada3",
                @"C:\Program Files\Haiwell\HaiwellScada3"
            };

            foreach (string path in candidates)
            {
                if (IsValidHaiwellRoot(path))
                {
                    return path;
                }
            }

            return candidates[0];
        }

        public bool IsValidHaiwellRoot(string rootPath)
        {
            if (string.IsNullOrWhiteSpace(rootPath))
            {
                return false;
            }

            string utilsDir = GetUtilsDir(rootPath);
            string varFile = GetVariableJsPath(rootPath);
            return Directory.Exists(utilsDir) && File.Exists(varFile);
        }

        public string GetUtilsDir(string rootPath)
        {
            return Path.Combine(rootPath, "Resources", "app", "webserver", "utils");
        }

        public string GetBinDir(string rootPath)
        {
            return Path.Combine(rootPath, "Resources", "app", "webserver", "bin");
        }

        public string GetNodeModulesDir(string rootPath)
        {
            return Path.Combine(rootPath, "Resources", "app", "webserver", "node_modules");
        }

        public string GetVariableJsPath(string rootPath)
        {
            return Path.Combine(GetBinDir(rootPath), "variable.js");
        }

        public string GetDevelopExePath(string rootPath)
        {
            return Path.Combine(rootPath, "Scada.Develop.exe");
        }

        /// <summary>
        /// Checks whether the library JS file exists in utils and is registered in variable.js.
        /// </summary>
        public bool IsLibraryInstalled(string rootPath, LibraryItem item)
        {
            if (!IsValidHaiwellRoot(rootPath) || item == null)
            {
                return false;
            }

            string dstJs = Path.Combine(GetUtilsDir(rootPath), item.TargetJsFileName);
            if (!File.Exists(dstJs))
            {
                return false;
            }

            string content = File.ReadAllText(GetVariableJsPath(rootPath), Encoding.UTF8);
            string requireTarget = "utils/" + Path.GetFileNameWithoutExtension(item.TargetJsFileName);
            string exportTarget = item.CommonExportName + ":";

            return content.Contains(requireTarget) && content.Contains(exportTarget);
        }

        /// <summary>
        /// Creates a numbered backup of variable.js (variable.js_bak, variable.js_bak1, etc.).
        /// </summary>
        public string BackupVariableJs(string rootPath)
        {
            string varFile = GetVariableJsPath(rootPath);
            string binDir = GetBinDir(rootPath);
            string bakFile = Path.Combine(binDir, "variable.js_bak");

            if (File.Exists(bakFile))
            {
                int idx = 1;
                while (true)
                {
                    string candidate = Path.Combine(binDir, "variable.js_bak" + idx);
                    if (!File.Exists(candidate))
                    {
                        bakFile = candidate;
                        break;
                    }
                    idx++;
                }
            }

            File.Copy(varFile, bakFile, true);
            return bakFile;
        }

        /// <summary>
        /// Installs a library into Haiwell Cloud SCADA and registers it inside variable.js.
        /// </summary>
        public OperationResult InstallLibrary(string rootPath, LibraryItem item, Action<string> logCallback)
        {
            if (!IsValidHaiwellRoot(rootPath))
            {
                return new OperationResult
                {
                    IsSuccess = false,
                    Message = "Invalid Haiwell installation folder: " + rootPath
                };
            }

            string srcJs = HaiwellLibraryCatalog.ResolveResourcePath(item.AssetJsRelativePath, item.RepoJsRelativePath);
            if (string.IsNullOrEmpty(srcJs) || !File.Exists(srcJs))
            {
                return new OperationResult
                {
                    IsSuccess = false,
                    Message = "Source file not found for " + item.DisplayName
                };
            }

            try
            {
                // 1. Copy JS file to webserver\utils
                string dstJs = Path.Combine(GetUtilsDir(rootPath), item.TargetJsFileName);
                File.Copy(srcJs, dstJs, true);
                Log(logCallback, "[COPY] " + item.TargetJsFileName + " -> " + dstJs);

                // 2. Copy node_modules if the library requires npm dependencies
                if (!string.IsNullOrEmpty(item.AssetNodeModulesRelativePath) || !string.IsNullOrEmpty(item.RepoNodeModulesRelativePath))
                {
                    string srcNm = HaiwellLibraryCatalog.ResolveResourcePath(
                        item.AssetNodeModulesRelativePath,
                        item.RepoNodeModulesRelativePath
                    );

                    if (string.IsNullOrEmpty(srcNm) || !Directory.Exists(srcNm))
                    {
                        return new OperationResult
                        {
                            IsSuccess = false,
                            Message = "node_modules folder not found for " + item.DisplayName
                        };
                    }

                    string dstNm = GetNodeModulesDir(rootPath);
                    CopyDirectoryRecursive(srcNm, dstNm);
                    Log(logCallback, "[DEPS] Dependencies copied to " + dstNm);
                }

                // 3. Idempotently patch variable.js
                string varFile = GetVariableJsPath(rootPath);
                string content = File.ReadAllText(varFile, Encoding.UTF8);
                bool changed = false;

                string moduleNameNoExt = Path.GetFileNameWithoutExtension(item.TargetJsFileName);
                string requireMarker = "utils/" + moduleNameNoExt;
                string requireLine = "var " + item.CommonExportName + " = require(\"../utils/" + moduleNameNoExt + "\");";

                if (content.IndexOf(requireMarker, StringComparison.Ordinal) < 0)
                {
                    if (!content.Contains(AnchorRequire))
                    {
                        return new OperationResult
                        {
                            IsSuccess = false,
                            Message = "Anchor 'requestUtil' was not found in variable.js"
                        };
                    }

                    content = content.Replace(AnchorRequire, AnchorRequire + Environment.NewLine + requireLine);
                    changed = true;
                }

                string exportMarker = item.CommonExportName + ":";
                if (content.IndexOf(exportMarker, StringComparison.Ordinal) < 0)
                {
                    var execChangeRegex = new Regex(@"([ \t]*execChange\s*:\s*function)");
                    if (!execChangeRegex.IsMatch(content))
                    {
                        return new OperationResult
                        {
                            IsSuccess = false,
                            Message = "Anchor 'execChange' was not found in variable.js"
                        };
                    }

                    string exportLine = "  " + item.CommonExportName + ": " + item.CommonExportName + "," + Environment.NewLine + "$1";
                    content = execChangeRegex.Replace(content, exportLine, 1);
                    changed = true;
                }

                if (changed)
                {
                    var utf8NoBom = new UTF8Encoding(false);
                    File.WriteAllText(varFile, content, utf8NoBom);
                    Log(logCallback, "[PATCH] Registered " + item.CommonExportName + " in variable.js");
                }
                else
                {
                    Log(logCallback, "[SKIP] " + item.CommonExportName + " is already registered in variable.js");
                }

                return new OperationResult
                {
                    IsSuccess = true,
                    Message = item.CommonExportName + " installed successfully."
                };
            }
            catch (Exception ex)
            {
                return new OperationResult
                {
                    IsSuccess = false,
                    Message = "Failed to install " + item.CommonExportName + ": " + ex.Message
                };
            }
        }

        /// <summary>
        /// Removes the library JS file from utils and unregisters it from variable.js.
        /// </summary>
        public OperationResult UninstallLibrary(string rootPath, LibraryItem item, Action<string> logCallback)
        {
            if (!IsValidHaiwellRoot(rootPath))
            {
                return new OperationResult
                {
                    IsSuccess = false,
                    Message = "Invalid Haiwell installation folder: " + rootPath
                };
            }

            try
            {
                string dstJs = Path.Combine(GetUtilsDir(rootPath), item.TargetJsFileName);
                if (File.Exists(dstJs))
                {
                    File.Delete(dstJs);
                    Log(logCallback, "[DEL] Removed " + dstJs);
                }

                string varFile = GetVariableJsPath(rootPath);
                string content = File.ReadAllText(varFile, Encoding.UTF8);
                string moduleNameNoExt = Path.GetFileNameWithoutExtension(item.TargetJsFileName);

                var lines = new List<string>(content.Split(new[] { "\r\n", "\n" }, StringSplitOptions.None));
                var filtered = new List<string>();
                bool modified = false;

                string requireMatch = "utils/" + moduleNameNoExt;
                string exportMatch = item.CommonExportName + ": " + item.CommonExportName + ",";

                foreach (string line in lines)
                {
                    if (line.Contains(requireMatch) || line.Trim() == exportMatch)
                    {
                        modified = true;
                        continue;
                    }
                    filtered.Add(line);
                }

                if (modified)
                {
                    var utf8NoBom = new UTF8Encoding(false);
                    File.WriteAllText(varFile, string.Join(Environment.NewLine, filtered), utf8NoBom);
                    Log(logCallback, "[UNPATCH] Unregistered " + item.CommonExportName + " from variable.js");
                }

                return new OperationResult
                {
                    IsSuccess = true,
                    Message = item.CommonExportName + " uninstalled successfully."
                };
            }
            catch (Exception ex)
            {
                return new OperationResult
                {
                    IsSuccess = false,
                    Message = "Failed to uninstall " + item.CommonExportName + ": " + ex.Message
                };
            }
        }

        /// <summary>
        /// Returns all variable.js_bak* files ordered from oldest (original) to newest.
        /// </summary>
        public List<FileInfo> GetBackupFiles(string rootPath)
        {
            var result = new List<FileInfo>();
            if (!IsValidHaiwellRoot(rootPath))
            {
                return result;
            }

            string binDir = GetBinDir(rootPath);
            string[] backups = Directory.GetFiles(binDir, "variable.js_bak*");
            foreach (string path in backups)
            {
                result.Add(new FileInfo(path));
            }

            result.Sort((a, b) => a.LastWriteTimeUtc.CompareTo(b.LastWriteTimeUtc));
            return result;
        }

        /// <summary>
        /// Restores variable.js from a specific backup file path.
        /// </summary>
        public OperationResult RestoreBackupFile(string rootPath, string backupFilePath)
        {
            if (!IsValidHaiwellRoot(rootPath))
            {
                return new OperationResult
                {
                    IsSuccess = false,
                    Message = "Invalid Haiwell installation folder."
                };
            }

            if (string.IsNullOrEmpty(backupFilePath) || !File.Exists(backupFilePath))
            {
                return new OperationResult
                {
                    IsSuccess = false,
                    Message = "Backup file was not found."
                };
            }

            File.Copy(backupFilePath, GetVariableJsPath(rootPath), true);
            return new OperationResult
            {
                IsSuccess = true,
                Message = "Restored variable.js from " + Path.GetFileName(backupFilePath)
            };
        }

        /// <summary>
        /// Restores variable.js from the most recent backup file (variable.js_bak*).
        /// </summary>
        public OperationResult RestoreLatestBackup(string rootPath)
        {
            List<FileInfo> backups = GetBackupFiles(rootPath);
            if (backups.Count == 0)
            {
                return new OperationResult
                {
                    IsSuccess = false,
                    Message = "No variable.js_bak backup file found in " + GetBinDir(rootPath)
                };
            }

            FileInfo latest = backups[backups.Count - 1];
            return RestoreBackupFile(rootPath, latest.FullName);
        }

        private static void CopyDirectoryRecursive(string sourceDir, string targetDir)
        {
            Directory.CreateDirectory(targetDir);

            foreach (string file in Directory.GetFiles(sourceDir))
            {
                string destFile = Path.Combine(targetDir, Path.GetFileName(file));
                File.Copy(file, destFile, true);
            }

            foreach (string subDir in Directory.GetDirectories(sourceDir))
            {
                string destSubDir = Path.Combine(targetDir, Path.GetFileName(subDir));
                CopyDirectoryRecursive(subDir, destSubDir);
            }
        }

        private static void Log(Action<string> logCallback, string message)
        {
            if (logCallback != null)
            {
                logCallback(message);
            }
        }
    }
}
