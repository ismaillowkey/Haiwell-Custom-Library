using System;
using System.Collections.Generic;
using System.IO;
using HaiwellCustomLibraryManager.Models;

namespace HaiwellCustomLibraryManager.Services
{
    /// <summary>
    /// Provides the catalog of all Haiwell Custom Libraries, Task Script examples, and sample .hwdev projects.
    /// </summary>
    public static class HaiwellLibraryCatalog
    {
        public static List<LibraryItem> GetAllLibraries()
        {
            var list = new List<LibraryItem>();

            list.Add(BuildApiClient());
            list.Add(BuildMysqlClient());
            list.Add(BuildPgSqlClient());
            list.Add(BuildMssqlClient());
            list.Add(BuildOpenAiClient());
            list.Add(BuildPacmanGame());

            return list;
        }

        /// <summary>
        /// Resolves a resource path: prioritizes the bundled Assets folder next to the executable,
        /// then falls back to the parent CustomLibrary repository during development.
        /// </summary>
        public static string ResolveResourcePath(string assetRelativePath, string repoRelativePath)
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;

            if (!string.IsNullOrEmpty(assetRelativePath))
            {
                string assetPath = Path.Combine(baseDir, "library", assetRelativePath);
                if (File.Exists(assetPath) || Directory.Exists(assetPath))
                {
                    return assetPath;
                }
            }

            if (!string.IsNullOrEmpty(repoRelativePath))
            {
                DirectoryInfo dir = new DirectoryInfo(baseDir);
                for (int i = 0; i < 6 && dir != null; i++)
                {
                    string candidate = Path.Combine(dir.FullName, repoRelativePath);
                    if (File.Exists(candidate) || Directory.Exists(candidate))
                    {
                        return candidate;
                    }
                    dir = dir.Parent;
                }
            }

            return null;
        }

        private static LibraryItem BuildApiClient()
        {
            var item = new LibraryItem
            {
                Id = "apiClient",
                DisplayName = "apiClient (HTTP / REST + Dynamic Table)",
                Version = "0.3.1",
                Category = "HTTP / REST API",
                Description = "Synchronous & asynchronous HTTP/REST API client (axios-style) with built-in showTable for dynamic Webpage tables mapped to PLC tags.",
                CommonExportName = "apiClient",
                TargetJsFileName = "apiClient.js",
                AssetJsRelativePath = Path.Combine("ApiClient", "apiClient.js"),
                RepoJsRelativePath = Path.Combine("ApiClient", "library haiwell", "apiClient.js"),
                AssetHwdevRelativePath = Path.Combine("ApiClient", "apiclient.hwdev"),
                RepoHwdevRelativePath = Path.Combine("ApiClient", "example program", "apiclient.hwdev"),
                HwdevNotes = "Sample HMI project demonstrating GET, POST, PUT, DELETE requests and the showTable dynamic Webpage viewer."
            };

            item.Examples.Add(new TaskScriptExample
            {
                Title = "GET Request (Synchronous)",
                Description = "Fetches products from testapi.ismaillowkey.my.id synchronously and maps the first record to Haiwell internal variables.",
                Code =
@"// JSON response from GET https://testapi.ismaillowkey.my.id/api/products:
// {
//   ""success"": true,
//   ""data"": [
//     {
//       ""id"": 14,
//       ""productname"": ""Mechanical Gaming Keyboard TKL"",
//       ""price"": 650000,
//       ""stok"": 20,
//       ""isavailable"": 1,
//       ""created_at"": ""2026-09-15 14:28:00"",
//       ""updated_at"": ""2026-09-15 14:28:00""
//     },
//     {
//       ""id"": 12,
//       ""productname"": ""Laptop Stand Aluminum"",
//       ""price"": 175000,
//       ""stok"": 22,
//       ""isavailable"": 1,
//       ""created_at"": ""2026-09-15 14:10:27"",
//       ""updated_at"": ""2026-09-15 14:10:27""
//     }
//   ],
//   ""total"": 13
// }

var res = Common.apiClient.get(""https://testapi.ismaillowkey.my.id/api/products"", {
  timeout: 10000
});

if (res.isSuccess) {
  $InternalVariable_1.API_Status = ""Success"";
  $InternalVariable_1.API_StatusCode = res.StatusCode;

  if (res.Data && res.Data.data && res.Data.data.length > 0) {
    var row = res.Data.data[0];
    $InternalVariable_1.ProductId = row.id;
    $InternalVariable_1.NamaProduk = row.productname;
    $InternalVariable_1.Harga = row.price;
    $InternalVariable_1.Stock = row.stok;
    $InternalVariable_1.IsAvailable = row.isavailable;
  }
} else {
  $InternalVariable_1.API_Status = ""Failed: "" + res.Message;
  $InternalVariable_1.API_StatusCode = res.StatusCode;
}"
            });

            item.Examples.Add(new TaskScriptExample
            {
                Title = "POST JSON Body (Synchronous)",
                Description = "Creates a new product record on https://testapi.ismaillowkey.my.id/api/products synchronously.",
                Code =
@"var res = Common.apiClient.post(
  ""https://testapi.ismaillowkey.my.id/api/products"",
  {
    productname: ""Sensor Proximity Omron"",
    price: 250000,
    stok: 15,
    isavailable: 1
  },
  {
    timeout: 10000
  }
);

if (res.isSuccess) {
  $InternalVariable_1.API_Status = ""Success"";
  $InternalVariable_1.API_StatusCode = res.StatusCode;
} else {
  $InternalVariable_1.API_Status = ""Failed: "" + res.Message;
  $InternalVariable_1.API_StatusCode = res.StatusCode;
}"
            });

            item.Examples.Add(new TaskScriptExample
            {
                Title = "PUT Request (Update Data)",
                Description = "Updates an existing product by ID on https://testapi.ismaillowkey.my.id/api/products/1 synchronously.",
                Code =
@"var res = Common.apiClient.put(
  ""https://testapi.ismaillowkey.my.id/api/products/1"",
  {
    productname: ""Mechanical Keyboard RGB Pro"",
    price: 900000,
    stok: 30,
    isavailable: 1
  },
  {
    timeout: 10000
  }
);

if (res.isSuccess) {
  $InternalVariable_1.API_Status = ""Success"";
  $InternalVariable_1.API_StatusCode = res.StatusCode;
} else {
  $InternalVariable_1.API_Status = ""Failed: "" + res.Message;
  $InternalVariable_1.API_StatusCode = res.StatusCode;
}"
            });

            item.Examples.Add(new TaskScriptExample
            {
                Title = "DELETE Request (Delete Data)",
                Description = "Deletes a product by ID on https://testapi.ismaillowkey.my.id/api/products/1 synchronously.",
                Code =
@"var res = Common.apiClient[""delete""](
  ""https://testapi.ismaillowkey.my.id/api/products/1"",
  {
    timeout: 10000
  }
);

if (res.isSuccess) {
  $InternalVariable_1.API_Status = ""Success"";
  $InternalVariable_1.API_StatusCode = res.StatusCode;
} else {
  $InternalVariable_1.API_Status = ""Failed: "" + res.Message;
  $InternalVariable_1.API_StatusCode = res.StatusCode;
}"
            });

            item.Examples.Add(new TaskScriptExample
            {
                Title = "GET + showTable (Webpage to PLC)",
                Description = "Displays GET /api/products results in a Webpage control (http://127.0.0.1:18899/products) and writes clicked row values to PLC variables.",
                Code =
@"// 1. Call the API and display results in the local Webpage table
// 2. Add a Webpage control on your HMI screen and set URL: http://127.0.0.1:18899/products
// 3. Clicking any row automatically writes mapped columns to PLC variables

var res = Common.apiClient.get(""https://testapi.ismaillowkey.my.id/api/products"", {
  timeout: 10000
});

if (res.isSuccess) {
  $InternalVariable_1.API_Status = ""Success"";
  $InternalVariable_1.API_StatusCode = res.StatusCode;

  var tableRes = Common.apiClient.showTable(
    ""products"",
    res.Data,
    {
      id: ""$InternalVariable_1.ProductId"",
      productname: ""$InternalVariable_1.NamaProduk"",
      price: ""$InternalVariable_1.Harga"",
      stok: ""$InternalVariable_1.Stock"",
      isavailable: ""$InternalVariable_1.IsAvailable""
    },
    {
      pageSize: 10,
      port: 18899
    }
  );

  // tableRes.url -> ""http://127.0.0.1:18899/products""
  // tableRes.rowCount -> total row count
  $InternalVariable_1.TableUrl = tableRes.url;
} else {
  $InternalVariable_1.API_Status = ""Failed: "" + res.Message;
  $InternalVariable_1.API_StatusCode = res.StatusCode;
}"
            });

            return item;
        }

        private static LibraryItem BuildMysqlClient()
        {
            var item = new LibraryItem
            {
                Id = "MysqlClient",
                DisplayName = "MysqlClient (MySQL Pool + showTable)",
                Version = "0.2.1",
                Category = "Database",
                Description = "MySQL client powered by mysql2 with a Persistent Connection Pool Worker (sync/async queries and showTable Webpage viewer).",
                CommonExportName = "MysqlClient",
                TargetJsFileName = "MysqlClient.js",
                AssetJsRelativePath = Path.Combine("MysqlClient", "MysqlClient.js"),
                RepoJsRelativePath = Path.Combine("MysqlClient", "library haiwell", "MysqlClient.js"),
                AssetNodeModulesRelativePath = Path.Combine("MysqlClient", "node_modules"),
                RepoNodeModulesRelativePath = Path.Combine("MysqlClient", "library haiwell", "node_modules"),
                AssetHwdevRelativePath = Path.Combine("MysqlClient", "example_Custom_mysqlClient.hwdev"),
                RepoHwdevRelativePath = Path.Combine("MysqlClient", "example program", "example_Custom_mysqlClient.hwdev"),
                HwdevNotes = "Sample HMI project for testing MySQL INSERT, SELECT, and UPDATE operations using MysqlClient."
            };

            item.Examples.Add(new TaskScriptExample
            {
                Title = "INSERT Data to MySQL (Sync)",
                Description = "Inserts a new record into MySQL and retrieves the generated insertId.",
                Code =
@"var db = {
  host: ""127.0.0.1"",
  port: 3306,
  user: ""root"",
  password: ""your_password"",
  database: ""test_haiwell"",
  connectionLimit: 5
};

var res = Common.MysqlClient.insert(db, ""test_table"", {
  namaBarang: ""PLC Haiwell T16S0T"",
  harga: 1250000,
  stock: 10,
  isAvailable: 1
});

if (res.isSuccess) {
  $InternalVariable_1.DB_Status = ""Success"";
  $InternalVariable_1.LastInsertId = res.insertId;
} else {
  $InternalVariable_1.DB_Status = ""Failed: "" + res.Message;
}"
            });

            item.Examples.Add(new TaskScriptExample
            {
                Title = "SELECT Data from MySQL (Sync)",
                Description = "Fetches a single row from MySQL using a parameterized query.",
                Code =
@"var db = {
  host: ""127.0.0.1"",
  port: 3306,
  user: ""root"",
  password: ""your_password"",
  database: ""test_haiwell""
};

var res = Common.MysqlClient.select(
  db,
  ""SELECT id, namaBarang, harga, stock FROM test_table WHERE id = ? LIMIT 1"",
  [1]
);

if (res.isSuccess && res.Data.length > 0) {
  var row = res.Data[0];
  $InternalVariable_1.DB_Status = ""Found"";
  $InternalVariable_1.NamaBarang = row.namaBarang;
  $InternalVariable_1.Harga = row.harga;
  $InternalVariable_1.Stock = row.stock;
} else if (res.isSuccess) {
  $InternalVariable_1.DB_Status = ""Empty (0 rows)"";
} else {
  $InternalVariable_1.DB_Status = ""Failed: "" + res.Message;
}"
            });

            item.Examples.Add(new TaskScriptExample
            {
                Title = "SELECT + showTable (Webpage to PLC)",
                Description = "Displays MySQL SELECT results in a Webpage control (http://127.0.0.1:18903) and writes clicked row values to PLC variables.",
                Code =
@"var db = {
  host: ""127.0.0.1"",
  port: 3306,
  user: ""root"",
  password: ""your_password"",
  database: ""test_haiwell""
};

var res = Common.MysqlClient.select(db, ""SELECT kode, nama FROM products ORDER BY id ASC"");

if (res.isSuccess) {
  Common.MysqlClient.showTable(
    res.Data,
    {
      kode: ""$InternalVariable_1.Kode"",
      nama: ""$InternalVariable_1.Nama""
    },
    {
      pageSize: 10,
      port: 18903
    }
  );
}"
            });

            return item;
        }

        private static LibraryItem BuildPgSqlClient()
        {
            var item = new LibraryItem
            {
                Id = "PGSqlClient",
                DisplayName = "PGSqlClient (PostgreSQL + showTable)",
                Version = "0.2.1",
                Category = "Database",
                Description = "PostgreSQL client with a Persistent Pool Worker (pg), supporting sync/async queries and showTable Webpage-to-PLC mapping.",
                CommonExportName = "PGSqlClient",
                TargetJsFileName = "PGSqlClient.js",
                AssetJsRelativePath = Path.Combine("PGSqlClient", "PGSqlClient.js"),
                RepoJsRelativePath = Path.Combine("PGSqlClient", "PGSqlClient.js"),
                AssetNodeModulesRelativePath = Path.Combine("PGSqlClient", "node_modules"),
                RepoNodeModulesRelativePath = Path.Combine("PGSqlClient", "node_modules"),
                AssetHwdevRelativePath = Path.Combine("PGSqlClient", "example_Custom_PostgreSQLClient.hwdev"),
                RepoHwdevRelativePath = Path.Combine("PGSqlClient", "example program", "example_Custom_PostgreSQLClient.hwdev"),
                HwdevNotes = "Sample HMI project for testing PostgreSQL INSERT, SELECT, and UPDATE operations."
            };

            item.Examples.Add(new TaskScriptExample
            {
                Title = "SELECT + showTable (Webpage to PLC)",
                Description = "Displays PostgreSQL SELECT results in a Webpage control (http://127.0.0.1:18901) and writes clicked row values to PLC variables.",
                Code =
@"var db = {
  host: ""127.0.0.1"",
  port: 5432,
  user: ""postgres"",
  password: ""your_password"",
  database: ""test_haiwell"",
  connectionLimit: 5
};

var res = Common.PGSqlClient.select(db, ""SELECT kode, nama FROM products ORDER BY id ASC"");

if (res.isSuccess) {
  Common.PGSqlClient.showTable(
    res.Data,
    {
      kode: ""$InternalVariable_1.Kode"",
      nama: ""$InternalVariable_1.Nama""
    },
    {
      pageSize: 10,
      port: 18901
    }
  );
}"
            });

            item.Examples.Add(new TaskScriptExample
            {
                Title = "INSERT Data to PostgreSQL (Sync)",
                Description = "Inserts a row into PostgreSQL with automatic RETURNING *.",
                Code =
@"var db = {
  host: ""127.0.0.1"",
  port: 5432,
  user: ""postgres"",
  password: ""your_password"",
  database: ""test_haiwell""
};

var res = Common.PGSqlClient.insert(db, ""test_table"", {
  namaBarang: ""PLC Haiwell T16S0T"",
  harga: 1250000.50,
  stock: 10,
  isAvailable: true
});

if (res.isSuccess) {
  $InternalVariable_1.DB_Status = ""Success"";
  $InternalVariable_1.LastInsertId = res.insertId;
} else {
  $InternalVariable_1.DB_Status = ""Failed: "" + res.Message;
}"
            });

            return item;
        }

        private static LibraryItem BuildMssqlClient()
        {
            var item = new LibraryItem
            {
                Id = "MssqlClient",
                DisplayName = "MssqlClient (SQL Server + showTable)",
                Version = "1.0.0",
                Category = "Database",
                Description = "Microsoft SQL Server client with a Persistent Pool Worker (mssql), ? placeholder conversion, OUTPUT INSERTED.*, and showTable.",
                CommonExportName = "MssqlClient",
                TargetJsFileName = "MssqlClient.js",
                AssetJsRelativePath = Path.Combine("SQL Server", "MssqlClient.js"),
                RepoJsRelativePath = Path.Combine("SQL Server", "MssqlClient.js"),
                AssetNodeModulesRelativePath = Path.Combine("SQL Server", "node_modules"),
                RepoNodeModulesRelativePath = Path.Combine("SQL Server", "node_modules"),
                AssetHwdevRelativePath = null,
                RepoHwdevRelativePath = null,
                HwdevNotes = "No sample .hwdev project is included for SQL Server yet; use the Task Script examples in the previous tab."
            };

            item.Examples.Add(new TaskScriptExample
            {
                Title = "SELECT + showTable (Webpage to PLC)",
                Description = "Displays SQL Server SELECT results in a Webpage control (http://127.0.0.1:18902) and writes clicked row values to PLC variables.",
                Code =
@"var db = {
  host: ""127.0.0.1"",
  port: 1433,
  user: ""sa"",
  password: ""your_password"",
  database: ""test_haiwell"",
  encrypt: false,
  trustServerCertificate: true
};

var res = Common.MssqlClient.select(db, ""SELECT [kode], [nama] FROM [products] ORDER BY [id] ASC"");

if (res.isSuccess) {
  Common.MssqlClient.showTable(
    res.Data,
    {
      kode: ""$InternalVariable_1.Kode"",
      nama: ""$InternalVariable_1.Nama""
    },
    {
      pageSize: 10,
      port: 18902
    }
  );
}"
            });

            item.Examples.Add(new TaskScriptExample
            {
                Title = "INSERT Data to SQL Server (Sync)",
                Description = "Inserts a row into SQL Server synchronously.",
                Code =
@"var db = {
  host: ""127.0.0.1"",
  port: 1433,
  user: ""sa"",
  password: ""your_password"",
  database: ""test_haiwell"",
  encrypt: false,
  trustServerCertificate: true
};

var res = Common.MssqlClient.insert(db, ""test_table"", {
  namaBarang: ""PLC Haiwell T16S0T"",
  hargaRp: 1250000.50,
  stock: 10,
  isAvailable: 1
});

if (res.isSuccess) {
  $InternalVariable_1.DB_Status = ""Success"";
  $InternalVariable_1.LastInsertId = res.insertId;
} else {
  $InternalVariable_1.DB_Status = ""Failed: "" + res.Message;
}"
            });

            return item;
        }

        private static LibraryItem BuildOpenAiClient()
        {
            var item = new LibraryItem
            {
                Id = "OpenAIClient",
                DisplayName = "OpenAIClient (OpenAI / Ollama / LLM)",
                Version = "1.0.0",
                Category = "AI / LLM",
                Description = "OpenAI-compatible client for /v1/chat/completions and /models (OpenAI, local Ollama, LM Studio, vLLM, Groq, OpenRouter).",
                CommonExportName = "OpenAIClient",
                TargetJsFileName = "OpenAIClient.js",
                AssetJsRelativePath = Path.Combine("OpenAI Compatible", "OpenAIClient.js"),
                RepoJsRelativePath = Path.Combine("OpenAI Compatible", "OpenAIClient.js"),
                AssetHwdevRelativePath = Path.Combine("OpenAI Compatible", "example_Custom_OpenAICompatible.hwdev"),
                RepoHwdevRelativePath = Path.Combine("OpenAI Compatible", "example program", "example_Custom_OpenAICompatible.hwdev"),
                HwdevNotes = "Sample HMI project for sending prompts to an AI / LLM endpoint and displaying the response on screen."
            };

            item.Examples.Add(new TaskScriptExample
            {
                Title = "Ask AI (Synchronous)",
                Description = "Sends a prompt to an OpenAI-compatible endpoint (or local Ollama) and reads the reply from res.Text.",
                Code =
@"var aiCfg = {
  baseUrl: ""http://127.0.0.1:11434/v1"", // or https://api.openai.com/v1
  apiKey: ""ollama"",                      // replace with your real API Key for cloud
  model: ""llama3.1"",
  temperature: 0.3,
  timeout: 30000
};

var res = Common.OpenAIClient.ask(
  aiCfg,
  ""Motor temperature is currently 92 degrees Celsius. Provide a brief analysis."",
  ""You are an industrial automation technician assistant.""
);

if (res.isSuccess) {
  $InternalVariable_1.AI_Status = ""OK"";
  $InternalVariable_1.AI_Response = res.Text;
} else {
  $InternalVariable_1.AI_Status = ""Error: "" + res.Message;
}"
            });

            return item;
        }

        private static LibraryItem BuildPacmanGame()
        {
            var item = new LibraryItem
            {
                Id = "PacmanGame",
                DisplayName = "PacmanGame (Mini Game HMI Webpage)",
                Version = "1.0.0",
                Category = "HMI Utility / Game",
                Description = "Built-in HTML5 Canvas Pac-Man mini web server at http://127.0.0.1:18900 with keyboard and touchscreen D-Pad controls.",
                CommonExportName = "PacmanGame",
                TargetJsFileName = "PacmanGame.js",
                AssetJsRelativePath = Path.Combine("GamePacman", "PacmanGame.js"),
                RepoJsRelativePath = Path.Combine("GamePacman", "PacmanGame.js"),
                AssetHwdevRelativePath = Path.Combine("GamePacman", "game.hwdev"),
                RepoHwdevRelativePath = Path.Combine("GamePacman", "example program", "game.hwdev"),
                HwdevNotes = "Sample HMI project with a Webpage control pointing to http://127.0.0.1:18900 to play Pac-Man on the HMI."
            };

            item.Examples.Add(new TaskScriptExample
            {
                Title = "HMI Webpage URL (Auto-Start)",
                Description = "PacmanGame starts automatically on port 18900 when Haiwell runtime loads. Point a Webpage control to this URL:",
                Code =
@"// No Task Script call is required because the server starts automatically when variable.js loads.
// Add a Webpage control on your HMI screen and set its URL to:
//
//   http://127.0.0.1:18900
//
// Optional log check from script:
var url = ""http://127.0.0.1:18900"";
Common.Log(""PacmanGame is running at "" + url);"
            });

            return item;
        }
    }
}
