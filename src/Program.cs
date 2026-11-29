using System;
using System.Windows.Forms;

namespace HaiwellCustomLibraryManager
{
    internal static class Program
    {
        /// <summary>
        /// Titik masuk utama aplikasi WinForms Haiwell Custom Library Manager.
        /// </summary>
        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }
}
