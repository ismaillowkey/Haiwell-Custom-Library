using System.Collections.Generic;

namespace HaiwellCustomLibraryManager.Models
{
    /// <summary>
    /// Menyimpan satu contoh Task Script Haiwell beserta judul dan deskripsi singkatnya.
    /// </summary>
    public class TaskScriptExample
    {
        public string Title { get; set; }
        public string Description { get; set; }
        public string Code { get; set; }
    }

    /// <summary>
    /// Representasi metadata satu Custom Library Haiwell Cloud SCADA.
    /// </summary>
    public class LibraryItem
    {
        public string Id { get; set; }
        public string DisplayName { get; set; }
        public string Version { get; set; }
        public string Category { get; set; }
        public string Description { get; set; }

        /// <summary>
        /// Nama variabel saat didaftarkan di variable.js (contoh: apiClient, PGSqlClient).
        /// </summary>
        public string CommonExportName { get; set; }

        /// <summary>
        /// Nama file JS yang akan disalin ke Resources\app\webserver\utils\.
        /// </summary>
        public string TargetJsFileName { get; set; }

        /// <summary>
        /// Path relatif file JS sumber terhadap folder Assets atau CustomLibrary root.
        /// </summary>
        public string AssetJsRelativePath { get; set; }
        public string RepoJsRelativePath { get; set; }

        /// <summary>
        /// Path relatif folder node_modules jika library membutuhkan dependensi npm.
        /// </summary>
        public string AssetNodeModulesRelativePath { get; set; }
        public string RepoNodeModulesRelativePath { get; set; }

        /// <summary>
        /// Path relatif file contoh program HMI (.hwdev).
        /// </summary>
        public string AssetHwdevRelativePath { get; set; }
        public string RepoHwdevRelativePath { get; set; }

        public string HwdevNotes { get; set; }

        public List<TaskScriptExample> Examples { get; set; }

        public LibraryItem()
        {
            Examples = new List<TaskScriptExample>();
        }
    }
}
