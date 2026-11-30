> [!TIP]
> **Download Latest Version**
>
> Get the latest installer and portable release here: **[Download Latest Release](https://github.com/ismaillowkey/Haiwell-Custom-Library/releases/latest)**

# Haiwell Custom Library Manager

**Haiwell Custom Library Manager** (`v0.3.1`) is a Windows desktop utility (.NET Framework 4.7.2) designed to install, manage, and document custom Node.js libraries for **Haiwell Cloud SCADA PC Runtime** (`HaiwellScada3`).

It automates copying custom JavaScript modules and their `node_modules` dependencies into the Haiwell PC webserver runtime, registers them in `variable.js` under the `Common` namespace, provides ready-to-copy **Task Script** examples, and bundles sample `.hwdev` projects.

> [!CAUTION]
> ## Haiwell Cloud SCADA PC Runtime (`HaiwellScada3`) Only
>
> **Not Supported on Physical HMI Hardware.**
>
> These custom libraries are built exclusively for **Haiwell Cloud SCADA PC Runtime / Windows IPC** (`HaiwellScada3`). Physical Haiwell HMI hardware units lock their internal OS/SSH and `webserver` directory, and downloading a `.hwdev` project from `Scada.Develop.exe` does not deploy `utils\`, `node_modules\`, or `variable.js` changes to the hardware unit.

---

## Haiwell Cloud SCADA PC & Node.js Support

Haiwell Cloud SCADA PC software (`HaiwellScada3`, developed with `Scada.Develop.exe`) embeds a **Node.js / Electron** webserver runtime located inside its installation directory:

```text
<HaiwellScada3_Root>\
├── Scada.Develop.exe
└── Resources\
    └── app\
        └── webserver\
            ├── bin\
            │   └── variable.js
            ├── node_modules\
            └── utils\
```

### How Haiwell Task Scripts Use Node.js

- **Task Scripts** inside Haiwell Cloud SCADA PC execute JavaScript (ES5) within this Node.js webserver environment.
- Shared helper modules are loaded in `Resources\app\webserver\bin\variable.js` and exposed globally to Task Scripts via the `Common` object (for example, `Common.apiClient`, `Common.MysqlClient`, `Common.PGSqlClient`).
- Because Haiwell Task Scripts are designed for procedural, synchronous execution (reading and writing `$InternalVariable_1.*` or PLC tags directly), standard asynchronous Node.js callbacks or `Promise`/`.then()` chains can be inconvenient or unsupported in simple Task Script flows.
- The libraries in this repository bridge that gap by exposing **synchronous-style APIs** (as well as optional async/callback modes) so Task Scripts can call external REST APIs, query SQL databases, or talk to LLMs and immediately assign the returned data to HMI/PLC variables.

---

## How This Library & Manager Work

### 1. Automated Installation & Registration

When you install a library through **Haiwell Custom Library Manager**, `HaiwellInstallerService` performs the following steps:

1. **Detect Haiwell Installation**: Automatically checks standard paths (`C:\Program Files (x86)\Haiwell\HaiwellScada3` and `C:\Program Files\Haiwell\HaiwellScada3`) or lets you browse manually, verifying that `Resources\app\webserver\utils\` and `Resources\app\webserver\bin\variable.js` exist.
2. **Copy Library Module**: Copies the library `.js` file into `Resources\app\webserver\utils\`.
3. **Copy npm Dependencies**: If the library requires external npm packages (`mysql2`, `pg`, `mssql`), copies its `node_modules` folder into `Resources\app\webserver\node_modules\`.
4. **Patch `variable.js` Idempotently**:
   - Adds `var <ExportName> = require("../utils/<module>");` right after `var requestUtil = require("../utils/requestUtil");`.
   - Registers `<ExportName>: <ExportName>,` inside the exported `Common` object right before `execChange: function`.
5. **Backup & Restore**: Supports creating numbered backups (`variable.js_bak`, `variable.js_bak1`, etc.) in `Resources\app\webserver\bin\` and restoring `variable.js` from any backup.
6. **Clean Uninstallation**: Removes the `.js` file from `webserver\utils\` and strips its `require` and export entries from `variable.js`.

### 2. Runtime Execution Architecture

- **Synchronous Execution via Child / Worker Processes**:
  - Network and database libraries (`apiClient`, `MysqlClient`, `PGSqlClient`, `MssqlClient`, `OpenAIClient`) use Node.js `child_process` and persistent background worker processes so that `Common.<LibraryName>.<method>(...)` blocks briefly and returns a structured result object (`{ isSuccess, Data, Message, ... }`) directly to the Haiwell Task Script.
  - Database clients (`MysqlClient`, `PGSqlClient`, `MssqlClient`) maintain a **Persistent Connection Pool Worker** so connections stay pooled in memory instead of opening and closing a TCP connection on every Task Script trigger.
- **`showTable` Dynamic Webpage-to-PLC Viewer**:
  - `apiClient`, `MysqlClient`, `PGSqlClient`, and `MssqlClient` include a built-in `showTable` helper that serves an interactive HTML table on a local HTTP port (e.g., `18899`, `18901`, `18902`, `18903`).
  - Point a Haiwell **Webpage** control to that local URL; clicking a row in the table writes the selected record's values back to mapped PLC/internal variables.

---

## Included Custom Libraries

| Library | Version | Category | `Common` Export | Dependencies | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **apiClient** | `0.3.1` | HTTP / REST API | `Common.apiClient` | Built-in Node.js modules | Sync & async HTTP/REST client (axios-style) + `showTable` Webpage viewer |
| **MysqlClient** | `0.2.1` | Database | `Common.MysqlClient` | `mysql2` | MySQL client with Persistent Connection Pool Worker + `showTable` |
| **PGSqlClient** | `0.2.1` | Database | `Common.PGSqlClient` | `pg` | PostgreSQL client with Persistent Pool Worker + `showTable` |
| **MssqlClient** | `1.0.0` | Database | `Common.MssqlClient` | `mssql` | Microsoft SQL Server client with Persistent Pool Worker, `?` placeholder conversion, `OUTPUT INSERTED.*`, + `showTable` |
| **OpenAIClient** | `1.0.0` | AI / LLM | `Common.OpenAIClient` | Built-in Node.js modules | OpenAI-compatible client for `/v1/chat/completions` and `/models` (OpenAI, Ollama, LM Studio, vLLM, Groq, OpenRouter) |
| **PacmanGame** | `1.0.0` | HMI Utility / Game | `Common.PacmanGame` | Built-in Node.js modules | Built-in HTML5 Canvas Pac-Man web server on `http://127.0.0.1:18900` with keyboard & touchscreen D-Pad controls |

---

## Quick Usage in Haiwell HMI

1. Launch **Haiwell Custom Library Manager** (`HaiwellCustomLibraryManager.exe`).
2. Confirm the **Haiwell Cloud SCADA Installation Folder** path is valid.
3. Select the libraries you want and click **Install Selected** (or **Install All**).
4. Open your project in **Haiwell Cloud SCADA** (`Scada.Develop.exe`).
5. Create a **Task Script** and call any installed library via `Common.<ExportName>`:

```javascript
// Example: Synchronous GET request using Common.apiClient
var res = Common.apiClient.get("https://testapi.ismaillowkey.my.id/api/products", {
  timeout: 10000
});

if (res.isSuccess) {
  $InternalVariable_1.API_Status = "Success";
  $InternalVariable_1.API_StatusCode = res.StatusCode;
} else {
  $InternalVariable_1.API_Status = "Failed: " + res.Message;
  $InternalVariable_1.API_StatusCode = res.StatusCode;
}
```

6. Use the **Task Script Examples** and **Sample `.hwdev` Project** buttons inside the manager to copy ready-made scripts or open sample HMI projects.

---

## Building from Source

### Prerequisites

- Windows with **.NET Framework 4.7.2** Developer Pack / MSBuild (Visual Studio 2022+ or .NET SDK)
- **Node.js & npm** (used during build to install `--omit=dev` dependencies for `MysqlClient`, `PGSqlClient`, and `SQL Server`)
- **NSIS (`makensis.exe`)** *(optional, only needed to build the Windows installer)*

### Using `run_or_build.bat`

Run [`run_or_build.bat`](run_or_build.bat) from the repository root to access the interactive menu:

1. **Run Application** — Compiles Release and launches `HaiwellCustomLibraryManager.exe`.
2. **Build Portable Version** — Outputs a self-contained portable folder to `.\publish\publish_output`.
3. **Create NSIS Installer** — Builds `.\publish\setupHaiwellCustomLibraryv0.3.1.exe` using `src\installer.nsi`.
4. **Exit**

---

## Repository Structure

```text
├── HaiwellCustomLibraryManager.sln
├── README.md
├── run_or_build.bat
└── src\
    ├── HaiwellCustomLibraryManager.csproj
    ├── MainForm.cs
    ├── Program.cs
    ├── installer.nsi
    ├── Models\
    │   └── LibraryItem.cs
    ├── Services\
    │   ├── HaiwellInstallerService.cs
    │   └── HaiwellLibraryCatalog.cs
    └── library\
        ├── ApiClient\
        ├── GamePacman\
        ├── MysqlClient\
        ├── OpenAI Compatible\
        ├── PGSqlClient\
        └── SQL Server\
```
