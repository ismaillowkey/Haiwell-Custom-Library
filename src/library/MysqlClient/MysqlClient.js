/**
 * MysqlClient v0.2.1
 * Custom MySQL Client untuk Haiwell Cloud SCADA (JavaScript ES5).
 *
 * Fitur utama:
 * - Mendukung pemanggilan Synchronous (var res = Common.MysqlClient.insert(...)) tanpa .then().
 * - Menggunakan Persistent Pool Worker terpisah agar koneksi MySQL tetap terbuka di Connection Pool
 *   (tidak open -> execute -> close setiap kali query dipanggil).
 * - Mendukung queryAsync / insertAsync untuk eksekusi non-blocking (fire-and-forget).
 *
 * Format respons standar:
 * {
 *   isSuccess: boolean,
 *   affectedRows: number,
 *   insertId: number,
 *   Data: any,
 *   Message: string
 * }
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MysqlClient = factory();
  }
})(this, function () {
  var childProcess = require("child_process");
  var path = require("path");
  var fs = require("fs");
  var http = require("http");
  var urlModule = require("url");

  var WORKER_PORT = 0;
  var WORKER_PROC = null;
  var WORKER_PORT_FILE = path.join(require("os").tmpdir(), "haiwell_mysql_pool_" + process.pid + ".port");

  /**
   * Membuat objek respons standar agar konsisten di semua kondisi.
   */
  function buildResponse(isSuccess, affectedRows, insertId, data, message) {
    return {
      isSuccess: Boolean(isSuccess),
      affectedRows: affectedRows,
      insertId: insertId,
      Data: data,
      Message: message
    };
  }

  /**
   * Validasi konfigurasi dasar koneksi MySQL.
   */
  function normalizeDbConfig(dbConfig) {
    if (!dbConfig || typeof dbConfig !== "object") {
      return { error: "dbConfig object is required" };
    }
    if (!dbConfig.host) {
      return { error: "dbConfig.host is required" };
    }
    if (!dbConfig.user) {
      return { error: "dbConfig.user is required" };
    }
    if (!dbConfig.database) {
      return { error: "dbConfig.database is required" };
    }

    var password = "";
    if (dbConfig.password !== undefined && dbConfig.password !== null) {
      password = String(dbConfig.password);
    }

    var port = 3306;
    if (typeof dbConfig.port === "number" && dbConfig.port > 0) {
      port = dbConfig.port;
    }

    var connectionLimit = 5;
    if (typeof dbConfig.connectionLimit === "number" && dbConfig.connectionLimit > 0) {
      connectionLimit = dbConfig.connectionLimit;
    }

    return {
      config: {
        host: String(dbConfig.host),
        port: port,
        user: String(dbConfig.user),
        password: password,
        database: String(dbConfig.database),
        connectionLimit: connectionLimit
      }
    };
  }

  /**
   * Validasi identifier nama tabel / kolom sederhana agar aman dari karakter liar.
   */
  function escapeIdentifier(name) {
    return "`" + String(name).replace(/`/g, "``") + "`";
  }

  /**
   * Membangun SQL INSERT dan parameter array dari object key-value.
   */
  function buildInsertSql(tableName, dataObj) {
    if (!tableName || typeof tableName !== "string") {
      return { error: "tableName must be a non-empty string" };
    }
    if (!dataObj || typeof dataObj !== "object") {
      return { error: "dataObj must be a non-empty object" };
    }

    var cols = [];
    var placeholders = [];
    var values = [];

    for (var key in dataObj) {
      if (Object.prototype.hasOwnProperty.call(dataObj, key)) {
        cols.push(escapeIdentifier(key));
        placeholders.push("?");
        values.push(dataObj[key]);
      }
    }

    if (cols.length === 0) {
      return { error: "dataObj must contain at least one column" };
    }

    var sql = "INSERT INTO " + escapeIdentifier(tableName) +
      " (" + cols.join(", ") + ") VALUES (" + placeholders.join(", ") + ")";

    return {
      sql: sql,
      values: values
    };
  }

  /**
   * Membangun SQL UPDATE dan parameter array dari object data + kondisi WHERE.
   */
  function buildUpdateSql(tableName, dataObj, whereClause, whereParams) {
    if (!tableName || typeof tableName !== "string") {
      return { error: "tableName must be a non-empty string" };
    }
    if (!dataObj || typeof dataObj !== "object") {
      return { error: "dataObj must be a non-empty object" };
    }
    if (!whereClause || typeof whereClause !== "string") {
      return { error: "whereClause is required for safety" };
    }

    var setParts = [];
    var values = [];

    for (var key in dataObj) {
      if (Object.prototype.hasOwnProperty.call(dataObj, key)) {
        setParts.push(escapeIdentifier(key) + " = ?");
        values.push(dataObj[key]);
      }
    }

    if (setParts.length === 0) {
      return { error: "dataObj must contain at least one column" };
    }

    if (whereParams && Array.isArray(whereParams)) {
      for (var i = 0; i < whereParams.length; i++) {
        values.push(whereParams[i]);
      }
    }

    var sql = "UPDATE " + escapeIdentifier(tableName) +
      " SET " + setParts.join(", ") + " WHERE " + whereClause;

    return {
      sql: sql,
      values: values
    };
  }

  /**
   * Menentukan path direktori node_modules tempat mysql2 berada.
   */
  function resolveMysql2Path() {
    var localPath = path.join(__dirname, "node_modules", "mysql2");
    if (fs.existsSync(localPath)) {
      return localPath;
    }
    var parentPath = path.join(__dirname, "..", "node_modules", "mysql2");
    if (fs.existsSync(parentPath)) {
      return parentPath;
    }
    return "mysql2";
  }

  /**
   * Menjalankan Persistent Pool Worker di proses terpisah jika belum aktif.
   * Worker ini menjaga Connection Pool MySQL tetap terbuka selama runtime aktif.
   */
  function ensurePoolWorker(customMysql2Path) {
    if (WORKER_PROC && WORKER_PORT > 0) {
      return WORKER_PORT;
    }

    try {
      if (fs.existsSync(WORKER_PORT_FILE)) {
        fs.unlinkSync(WORKER_PORT_FILE);
      }
    } catch (e) {}

    var mysql2ModPath = customMysql2Path || resolveMysql2Path();

    var workerCode = [
      "var http = require('http');",
      "var fs = require('fs');",
      "var mysql = require(process.env.HAIWELL_MYSQL2_PATH || 'mysql2');",
      "var portFile = process.env.HAIWELL_MYSQL_PORT_FILE;",
      "var pools = {};",
      "function getPool(cfg) {",
      "  var key = [cfg.host, cfg.port, cfg.user, cfg.database].join(':');",
      "  if (!pools[key]) {",
      "    pools[key] = mysql.createPool({",
      "      host: cfg.host,",
      "      port: cfg.port,",
      "      user: cfg.user,",
      "      password: cfg.password,",
      "      database: cfg.database,",
      "      waitForConnections: true,",
      "      connectionLimit: cfg.connectionLimit || 5,",
      "      queueLimit: 0,",
      "      connectTimeout: 5000",
      "    });",
      "  }",
      "  return pools[key];",
      "}",
      "var server = http.createServer(function (req, res) {",
      "  if (req.method !== 'POST' || req.url !== '/exec') {",
      "    res.writeHead(404); res.end('Not Found'); return;",
      "  }",
      "  var chunks = [];",
      "  req.on('data', function (c) { chunks.push(c); });",
      "  req.on('end', function () {",
      "    try {",
      "      var body = JSON.parse(Buffer.concat(chunks).toString('utf8'));",
      "      var pool = getPool(body.dbConfig);",
      "      pool.query(body.sql, body.params || [], function (err, results) {",
      "        res.writeHead(200, { 'Content-Type': 'application/json' });",
      "        if (err) {",
      "          res.end(JSON.stringify({",
      "            isSuccess: false,",
      "            affectedRows: 0,",
      "            insertId: 0,",
      "            Data: null,",
      "            Message: err.message || 'MySQL query error'",
      "          }));",
      "          return;",
      "        }",
      "        if (Array.isArray(results)) {",
      "          res.end(JSON.stringify({",
      "            isSuccess: true,",
      "            affectedRows: results.length,",
      "            insertId: 0,",
      "            Data: results,",
      "            Message: 'OK'",
      "          }));",
      "        } else {",
      "          res.end(JSON.stringify({",
      "            isSuccess: true,",
      "            affectedRows: results && typeof results.affectedRows === 'number' ? results.affectedRows : 0,",
      "            insertId: results && typeof results.insertId === 'number' ? results.insertId : 0,",
      "            Data: results,",
      "            Message: 'OK'",
      "          }));",
      "        }",
      "      });",
      "    } catch (ex) {",
      "      res.writeHead(200, { 'Content-Type': 'application/json' });",
      "      res.end(JSON.stringify({ isSuccess: false, affectedRows: 0, insertId: 0, Data: null, Message: ex.message || 'Worker error' }));",
      "    }",
      "  });",
      "});",
      "server.listen(0, '127.0.0.1', function () {",
      "  var p = server.address().port;",
      "  fs.writeFileSync(portFile, String(p), 'utf8');",
      "});",
      // Tutup worker otomatis saat parent process mengirim EOF di stdin
      "process.stdin.resume();",
      "process.stdin.on('end', function () {",
      "  try { server.close(); } catch (e) {}",
      "  process.exit(0);",
      "});"
    ].join("\n");

    var envCopy = {};
    for (var k in process.env) {
      if (Object.prototype.hasOwnProperty.call(process.env, k)) {
        envCopy[k] = process.env[k];
      }
    }
    envCopy.ELECTRON_RUN_AS_NODE = "1";
    envCopy.HAIWELL_MYSQL2_PATH = mysql2ModPath;
    envCopy.HAIWELL_MYSQL_PORT_FILE = WORKER_PORT_FILE;

    WORKER_PROC = childProcess.spawn(process.execPath, ["-e", workerCode], {
      env: envCopy,
      stdio: ["pipe", "ignore", "ignore"],
      windowsHide: true
    });

    WORKER_PROC.on("exit", function () {
      WORKER_PROC = null;
      WORKER_PORT = 0;
    });

    if (typeof WORKER_PROC.unref === "function") {
      WORKER_PROC.unref();
    }

    // Tunggu sinkron singkat sampai worker selesai bind port lokal (maks ~3 detik)
    var startWait = Date.now();
    while (Date.now() - startWait < 3000) {
      if (fs.existsSync(WORKER_PORT_FILE)) {
        var content = fs.readFileSync(WORKER_PORT_FILE, "utf8").trim();
        var parsedPort = parseInt(content, 10);
        if (parsedPort > 0) {
          WORKER_PORT = parsedPort;
          break;
        }
      }
      // Busy-wait singkat 15ms menggunakan spawnSync kecil tidak diperlukan; baca ulang langsung
    }

    return WORKER_PORT;
  }

  /**
   * Mengirim perintah query secara sinkron ke Persistent Pool Worker lokal.
   */
  function executeSyncViaPoolWorker(dbConfig, sql, params, options) {
    var norm = normalizeDbConfig(dbConfig);
    if (norm.error) {
      return buildResponse(false, 0, 0, null, norm.error);
    }
    if (!sql || typeof sql !== "string") {
      return buildResponse(false, 0, 0, null, "SQL string is required");
    }

    var opts = options || {};
    var timeoutMs = 10000;
    if (typeof opts.timeout === "number" && opts.timeout > 0) {
      timeoutMs = opts.timeout;
    }

    var port = ensurePoolWorker(opts.mysql2Path);
    if (!port || port <= 0) {
      return buildResponse(false, 0, 0, null, "Failed to start MySQL pool worker");
    }

    var reqPayload = JSON.stringify({
      dbConfig: norm.config,
      sql: sql,
      params: params || []
    });

    var callerCode = [
      "var http = require('http');",
      "var payload = process.env.HAIWELL_SQL_PAYLOAD || '{}';",
      "var port = parseInt(process.env.HAIWELL_SQL_PORT, 10);",
      "var req = http.request({",
      "  hostname: '127.0.0.1',",
      "  port: port,",
      "  path: '/exec',",
      "  method: 'POST',",
      "  headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload, 'utf8') }",
      "}, function (res) {",
      "  var chunks = [];",
      "  res.on('data', function (c) { chunks.push(c); });",
      "  res.on('end', function () { process.stdout.write(Buffer.concat(chunks).toString('utf8')); });",
      "});",
      "req.on('error', function (err) {",
      "  process.stdout.write(JSON.stringify({ isSuccess: false, affectedRows: 0, insertId: 0, Data: null, Message: err.message }));",
      "});",
      "req.write(payload);",
      "req.end();"
    ].join("\n");

    var envCopy = {};
    for (var k in process.env) {
      if (Object.prototype.hasOwnProperty.call(process.env, k)) {
        envCopy[k] = process.env[k];
      }
    }
    envCopy.ELECTRON_RUN_AS_NODE = "1";
    envCopy.HAIWELL_SQL_PORT = String(port);
    envCopy.HAIWELL_SQL_PAYLOAD = reqPayload;

    var res = childProcess.spawnSync(process.execPath, ["-e", callerCode], {
      env: envCopy,
      encoding: "utf8",
      timeout: timeoutMs,
      windowsHide: true
    });

    if (res.error) {
      return buildResponse(false, 0, 0, null, res.error.message || "Pool bridge call failed");
    }

    var out = "";
    if (res.stdout) {
      out = String(res.stdout).trim();
    }
    if (!out) {
      return buildResponse(false, 0, 0, null, "Empty response from MySQL pool worker");
    }

    try {
      return JSON.parse(out);
    } catch (ex) {
      return buildResponse(false, 0, 0, out, "Invalid response JSON from worker");
    }
  }

  /**
   * Eksekusi non-blocking (fire-and-forget atau dengan callback opsional) via Persistent Pool Worker.
   */
  function executeAsyncViaPoolWorker(dbConfig, sql, params, callback, options) {
    var norm = normalizeDbConfig(dbConfig);
    if (norm.error) {
      if (typeof callback === "function") {
        callback(buildResponse(false, 0, 0, null, norm.error));
      }
      return;
    }
    if (!sql || typeof sql !== "string") {
      if (typeof callback === "function") {
        callback(buildResponse(false, 0, 0, null, "SQL string is required"));
      }
      return;
    }

    var opts = options || {};
    var port = ensurePoolWorker(opts.mysql2Path);
    if (!port || port <= 0) {
      if (typeof callback === "function") {
        callback(buildResponse(false, 0, 0, null, "Failed to start MySQL pool worker"));
      }
      return;
    }

    var http = require("http");
    var payload = JSON.stringify({
      dbConfig: norm.config,
      sql: sql,
      params: params || []
    });

    var req = http.request({
      hostname: "127.0.0.1",
      port: port,
      path: "/exec",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(payload, "utf8")
      }
    }, function (res) {
      var chunks = [];
      res.on("data", function (c) { chunks.push(c); });
      res.on("end", function () {
        if (typeof callback !== "function") {
          return;
        }
        try {
          var parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          callback(parsed);
        } catch (ex) {
          callback(buildResponse(false, 0, 0, null, ex.message || "Parse error"));
        }
      });
    });

    req.on("error", function (err) {
      if (typeof callback === "function") {
        callback(buildResponse(false, 0, 0, null, err.message || "Async pool error"));
      }
    });

    req.write(payload);
    req.end();
  }

  /**
   * Menutup Persistent Pool Worker secara bersih (opsional).
   */
  function closePoolWorker() {
    if (WORKER_PROC) {
      try {
        WORKER_PROC.kill();
      } catch (e) {}
      WORKER_PROC = null;
      WORKER_PORT = 0;
    }
    try {
      if (fs.existsSync(WORKER_PORT_FILE)) {
        fs.unlinkSync(WORKER_PORT_FILE);
      }
    } catch (e) {}
  }

  // ============================================================================
  // Multi-Table Webpage Viewer + Click-Row-to-PLC (Variable.SetById / SetByFullName)
  // ============================================================================
  var TABLE_DEFAULT_PORT = 18903;
  var tableServer = null;
  var tableActivePort = TABLE_DEFAULT_PORT;
  var tablesStore = {};

  function getOrCreateTableState(tableId) {
    var id = String(tableId || "default").replace(/^\/+|\/+$/g, "");
    if (!id) {
      id = "default";
    }
    if (!tablesStore[id]) {
      tablesStore[id] = {
        id: id,
        version: 1,
        pageSize: 5,
        rows: [],
        columns: [],
        mapping: {}
      };
    }
    return tablesStore[id];
  }

  function extractTableColumns(rows) {
    var cols = [];
    var seen = {};
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!row || typeof row !== "object") {
        continue;
      }
      for (var key in row) {
        if (Object.prototype.hasOwnProperty.call(row, key)) {
          if (!seen[key]) {
            seen[key] = true;
            cols.push(key);
          }
        }
      }
    }
    return cols;
  }

  function buildTableHtml(tableId) {
    var safeId = String(tableId || "default").replace(/[^a-zA-Z0-9_\-]/g, "");
    if (!safeId) {
      safeId = "default";
    }
    return [
      "<!DOCTYPE html>",
      "<html>",
      "<head>",
      "<meta charset='utf-8'>",
      "<meta name='viewport' content='width=device-width, initial-scale=1'>",
      "<title>Haiwell Dynamic Table - " + safeId + "</title>",
      "<style>",
      "  * { box-sizing: border-box; font-family: Segoe UI, Arial, sans-serif; }",
      "  body { margin: 0; padding: 8px; background: #f5f7fa; color: #1f2937; }",
      "  button { padding: 7px 14px; border: 0; border-radius: 5px; background: #2563eb; color: #fff; cursor: pointer; font-size: 13px; }",
      "  button:hover { background: #1d4ed8; }",
      "  .wrap { overflow: auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; max-height: calc(100vh - 56px); }",
      "  table { width: 100%; border-collapse: collapse; font-size: 13px; }",
      "  th { padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: left; white-space: nowrap; background: #f8fafc; position: sticky; top: 0; font-weight: 600; color: #334155; }",
      "  td { padding: 13px 10px; height: 46px; border-bottom: 1px solid #e2e8f0; text-align: left; white-space: nowrap; }",
      "  tbody tr { cursor: pointer; }",
      "  tbody tr:hover { background: #eff6ff; }",
      "  tbody tr.active { background: #dbeafe; }",
      "  .empty { padding: 24px; text-align: center; color: #64748b; }",
      "  .footer { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; gap: 6px; }",
      "  .nav-btns { display: flex; gap: 6px; align-items: center; }",
      "  .nav-btns button:disabled { background: #94a3b8; cursor: not-allowed; }",
      "  .page-info { font-size: 12px; color: #475569; font-weight: 600; }",
      "</style>",
      "</head>",
      "<body>",
      "  <div class='wrap'>",
      "    <table>",
      "      <thead id='thead'></thead>",
      "      <tbody id='tbody'></tbody>",
      "    </table>",
      "  </div>",
      "  <div class='footer'>",
      "    <div class='nav-btns'>",
      "      <button id='btnPrev' onclick='prevPage()'>Prev</button>",
      "      <button id='btnNext' onclick='nextPage()'>Next</button>",
      "    </div>",
      "    <div class='page-info' id='pageInfo'>Page 1 / 1 (0 data)</div>",
      "  </div>",
      "<script>",
      "var TABLE_ID = '" + safeId + "';",
      "var currentVersion = 0;",
      "var allRows = [];",
      "var allCols = [];",
      "var activeIdx = -1;",
      "var currentPage = 1;",
      "var pageSize = 5;",
      "function escapeHtml(s) {",
      "  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;');",
      "}",
      "function renderTable() {",
      "  var thead = document.getElementById('thead');",
      "  var tbody = document.getElementById('tbody');",
      "  var pageInfo = document.getElementById('pageInfo');",
      "  var btnPrev = document.getElementById('btnPrev');",
      "  var btnNext = document.getElementById('btnNext');",
      "  if (allCols.length === 0) {",
      "    thead.innerHTML = '';",
      "    tbody.innerHTML = '<tr><td class=\"empty\">No data available for table [' + TABLE_ID + '].</td></tr>';",
      "    pageInfo.innerText = 'Page 1 / 1 (0 data)';",
      "    btnPrev.disabled = true;",
      "    btnNext.disabled = true;",
      "    return;",
      "  }",
      "  var totalItems = allRows.length;",
      "  var totalPages = Math.ceil(totalItems / pageSize);",
      "  if (totalPages < 1) totalPages = 1;",
      "  if (currentPage > totalPages) currentPage = totalPages;",
      "  if (currentPage < 1) currentPage = 1;",
      "  var h = '<tr><th>#</th>';",
      "  for (var c = 0; c < allCols.length; c++) { h += '<th>' + escapeHtml(allCols[c]) + '</th>'; }",
      "  h += '</tr>';",
      "  thead.innerHTML = h;",
      "  var b = '';",
      "  if (totalItems === 0) {",
      "    b = '<tr><td colspan=\"' + (allCols.length + 1) + '\" class=\"empty\">No data available.</td></tr>';",
      "  } else {",
      "    var start = (currentPage - 1) * pageSize;",
      "    var end = start + pageSize;",
      "    if (end > totalItems) end = totalItems;",
      "    for (var i = start; i < end; i++) {",
      "      var row = allRows[i];",
      "      var cls = '';",
      "      if (i === activeIdx) { cls = 'active'; }",
      "      b += '<tr class=\"' + cls + '\" onclick=\"selectRow(' + i + ')\"><td>' + (i + 1) + '</td>';",
      "      for (var j = 0; j < allCols.length; j++) {",
      "        var val = row[allCols[j]];",
      "        if (val === undefined || val === null) val = '';",
      "        b += '<td>' + escapeHtml(String(val)) + '</td>';",
      "      }",
      "      b += '</tr>';",
      "    }",
      "  }",
      "  tbody.innerHTML = b;",
      "  pageInfo.innerText = 'Page ' + currentPage + ' / ' + totalPages + ' (' + totalItems + ' data)';",
      "  btnPrev.disabled = (currentPage <= 1);",
      "  btnNext.disabled = (currentPage >= totalPages);",
      "}",
      "function prevPage() { if (currentPage > 1) { currentPage--; renderTable(); } }",
      "function nextPage() { currentPage++; renderTable(); }",
      "function loadData(force) {",
      "  var xhr = new XMLHttpRequest();",
      "  xhr.open('GET', '/api/data?table=' + encodeURIComponent(TABLE_ID), true);",
      "  xhr.onload = function () {",
      "    if (xhr.status === 200) {",
      "      var res = JSON.parse(xhr.responseText);",
      "      if (force || res.version !== currentVersion) {",
      "        currentVersion = res.version;",
      "        allRows = res.rows || [];",
      "        allCols = res.columns || [];",
      "        if (typeof res.pageSize === 'number' && res.pageSize > 0) pageSize = res.pageSize;",
      "        renderTable();",
      "      }",
      "    }",
      "  };",
      "  xhr.send();",
      "}",
      "function selectRow(idx) {",
      "  activeIdx = idx;",
      "  renderTable();",
      "  var xhr = new XMLHttpRequest();",
      "  xhr.open('POST', '/api/select?table=' + encodeURIComponent(TABLE_ID), true);",
      "  xhr.setRequestHeader('Content-Type', 'application/json');",
      "  xhr.onload = function () {",
      "    if (xhr.status === 200) {",
      "      var res = JSON.parse(xhr.responseText);",
      "      var pi = document.getElementById('pageInfo');",
      "      if (res.isSuccess) {",
      "        pi.innerText = pi.innerText.split(' | ')[0] + ' | Sent (' + res.written + ')';",
      "      } else {",
      "        pi.innerText = pi.innerText.split(' | ')[0] + ' | Err: ' + res.Message;",
      "      }",
      "    }",
      "  };",
      "  xhr.send(JSON.stringify({ index: idx }));",
      "}",
      "loadData(true);",
      "setInterval(function () { loadData(false); }, 1500);",
      "</script>",
      "</body>",
      "</html>"
    ].join("\n");
  }

  function writeSelectedRowToPlc(tableId, rowIndex, customBatchSetter) {
    var tbl = getOrCreateTableState(tableId);
    if (typeof rowIndex !== "number" || rowIndex < 0 || rowIndex >= tbl.rows.length) {
      return { isSuccess: false, written: 0, Message: "Invalid row index" };
    }

    var row = tbl.rows[rowIndex];
    var batchList = [];

    for (var colName in tbl.mapping) {
      if (Object.prototype.hasOwnProperty.call(tbl.mapping, colName)) {
        var fullName = tbl.mapping[colName];
        if (fullName && Object.prototype.hasOwnProperty.call(row, colName)) {
          batchList.push({ fullName: fullName, value: row[colName] });
        }
      }
    }

    if (batchList.length === 0) {
      return { isSuccess: false, written: 0, Message: "No matching columns in mapping" };
    }

    try {
      if (typeof customBatchSetter === "function") {
        customBatchSetter(batchList, true);
        return { isSuccess: true, written: batchList.length, Message: "OK" };
      }

      var variableMod = null;
      if (require && require.cache) {
        for (var cacheKey in require.cache) {
          if (Object.prototype.hasOwnProperty.call(require.cache, cacheKey)) {
            if (cacheKey.replace(/\\/g, "/").slice(-16) === "/bin/variable.js") {
              var cached = require.cache[cacheKey];
              if (cached && cached.exports && cached.exports.Variable) {
                variableMod = cached.exports;
                break;
              }
            }
          }
        }
      }
      if (!variableMod) {
        variableMod = require("../bin/variable");
      }

      if (!variableMod || !variableMod.Variable) {
        return { isSuccess: false, written: 0, Message: "Variable module unavailable" };
      }

      var V = variableMod.Variable;
      var writtenCount = 0;
      var missingNames = [];

      for (var k = 0; k < batchList.length; k++) {
        var item = batchList[k];
        var targetName = String(item.fullName || "").trim();

        // Jika compiler Task Script Haiwell mengubah "$Var" di dalam string menjadi "Variable.GetById(169)"
        var idMatch = targetName.match(/^Variable\.GetById\((\d+)\)$/);
        if (idMatch && typeof V.SetById === "function") {
          V.SetById(Number(idMatch[1]), item.value);
          writtenCount += 1;
          continue;
        }

        // Jika angka ID langsung
        if (/^\d+$/.test(targetName) && typeof V.SetById === "function") {
          V.SetById(Number(targetName), item.value);
          writtenCount += 1;
          continue;
        }

        var foundId = "skip";
        if (typeof V.GetIdByFullName === "function") {
          foundId = V.GetIdByFullName(targetName);
        }

        if (foundId === null && targetName.charAt(0) === "$") {
          var stripped = targetName.substring(1);
          if (V.GetIdByFullName(stripped) !== null) {
            targetName = stripped;
            foundId = "ok";
          }
        }

        if (foundId === null) {
          missingNames.push(item.fullName);
          continue;
        }

        if (typeof V.SetByFullName === "function") {
          V.SetByFullName(targetName, item.value);
          writtenCount += 1;
        }
      }

      if (writtenCount === 0) {
        var errMsg = "No variables written";
        if (missingNames.length > 0) {
          errMsg = "Not found: " + missingNames[0];
        }
        return { isSuccess: false, written: 0, Message: errMsg };
      }

      return { isSuccess: true, written: writtenCount, Message: "OK" };
    } catch (ex) {
      return { isSuccess: false, written: 0, Message: ex.message || "Failed to write PLC variable" };
    }
  }

  function ensureTableServer(port, customBatchSetter) {
    if (tableServer) {
      return tableActivePort;
    }

    var targetPort = TABLE_DEFAULT_PORT;
    if (typeof port === "number" && port >= 0) {
      targetPort = port;
    }
    tableActivePort = targetPort;

    tableServer = http.createServer(function (req, res) {
      var parsed = urlModule.parse(req.url, true);
      var pathname = parsed.pathname || "/";
      var qTable = "";
      if (parsed.query && parsed.query.table) {
        qTable = String(parsed.query.table);
      }

      if (req.method === "GET" && pathname === "/api/data") {
        var tblData = getOrCreateTableState(qTable || "default");
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({
          version: tblData.version,
          pageSize: tblData.pageSize || 5,
          columns: tblData.columns,
          rows: tblData.rows
        }));
        return;
      }

      if (req.method === "POST" && pathname === "/api/select") {
        var chunks = [];
        req.on("data", function (c) { chunks.push(c); });
        req.on("end", function () {
          try {
            var body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            var result = writeSelectedRowToPlc(qTable || "default", body.index, customBatchSetter);
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify(result));
          } catch (ex) {
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ isSuccess: false, written: 0, Message: ex.message || "Invalid request" }));
          }
        });
        return;
      }

      if (req.method === "GET") {
        var idFromPath = pathname.replace(/^\/+|\/+$/g, "");
        var pageTableId = qTable || idFromPath || "default";
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(buildTableHtml(pageTableId));
        return;
      }

      res.writeHead(404);
      res.end("Not Found");
    });

    tableServer.on("error", function () {
      // Abaikan jika port sudah dipakai
    });

    tableServer.listen(targetPort, "127.0.0.1", function () {
      var addr = tableServer.address();
      if (addr && typeof addr.port === "number") {
        tableActivePort = addr.port;
      }
    });

    return tableActivePort;
  }

  /**
   * Menampilkan array JSON hasil SELECT ke tabel Webpage multi-halaman & mengikat klik baris ke variabel PLC.
   * Bisa dipanggil:
   *   showTable("products", res.Data, plcMapping, options)
   * atau tanpa tableId:
   *   showTable(res.Data, plcMapping, options)
   */
  function showTable(tableIdOrData, rowsOrMapping, mappingOrOpts, maybeOpts) {
    var tableId = "default";
    var rowsOrPayload = tableIdOrData;
    var plcMapping = rowsOrMapping;
    var opts = mappingOrOpts;

    if (typeof tableIdOrData === "string") {
      tableId = tableIdOrData;
      rowsOrPayload = rowsOrMapping;
      plcMapping = mappingOrOpts;
      opts = maybeOpts;
    }

    opts = opts || {};
    var rows = [];
    if (Array.isArray(rowsOrPayload)) {
      rows = rowsOrPayload;
    } else if (rowsOrPayload && typeof rowsOrPayload === "object") {
      if (Array.isArray(rowsOrPayload.data)) {
        rows = rowsOrPayload.data;
      } else if (Array.isArray(rowsOrPayload.rows)) {
        rows = rowsOrPayload.rows;
      } else if (Array.isArray(rowsOrPayload.Data)) {
        rows = rowsOrPayload.Data;
      }
    }

    var tbl = getOrCreateTableState(tableId);
    tbl.rows = rows;
    tbl.columns = extractTableColumns(rows);
    tbl.mapping = plcMapping || {};
    if (typeof opts.pageSize === "number" && opts.pageSize > 0) {
      tbl.pageSize = opts.pageSize;
    }
    tbl.version += 1;

    var port = ensureTableServer(opts.port, opts.batchSetter);
    var urlSuffix = "";
    if (tbl.id !== "default") {
      urlSuffix = "/" + tbl.id;
    }

    return {
      isSuccess: true,
      tableId: tbl.id,
      url: "http://127.0.0.1:" + port + urlSuffix,
      rowCount: rows.length,
      columnCount: tbl.columns.length
    };
  }

  function getTablePort() {
    return tableActivePort;
  }

  function closeTableServer() {
    if (tableServer) {
      try {
        tableServer.close();
      } catch (e) {}
      tableServer = null;
    }
  }

  var MysqlClient = {
    version: "0.2.1",
    // Synchronous query (INSERT, UPDATE, DELETE, SELECT) menggunakan Connection Pool
    query: function (dbConfig, sql, params, options) {
      return executeSyncViaPoolWorker(dbConfig, sql, params, options);
    },

    // Alias untuk SELECT (Synchronous)
    select: function (dbConfig, sql, params, options) {
      return executeSyncViaPoolWorker(dbConfig, sql, params, options);
    },

    // Helper INSERT object secara Synchronous: MysqlClient.insert(dbConfig, "table_name", { col: val })
    insert: function (dbConfig, tableName, dataObj, options) {
      var built = buildInsertSql(tableName, dataObj);
      if (built.error) {
        return buildResponse(false, 0, 0, null, built.error);
      }
      return executeSyncViaPoolWorker(dbConfig, built.sql, built.values, options);
    },

    // Helper UPDATE object secara Synchronous
    update: function (dbConfig, tableName, dataObj, whereClause, whereParams, options) {
      var built = buildUpdateSql(tableName, dataObj, whereClause, whereParams);
      if (built.error) {
        return buildResponse(false, 0, 0, null, built.error);
      }
      return executeSyncViaPoolWorker(dbConfig, built.sql, built.values, options);
    },

    // Non-blocking INSERT (fire-and-forget / callback opsional)
    insertAsync: function (dbConfig, tableName, dataObj, callback, options) {
      var built = buildInsertSql(tableName, dataObj);
      if (built.error) {
        if (typeof callback === "function") {
          callback(buildResponse(false, 0, 0, null, built.error));
        }
        return;
      }
      executeAsyncViaPoolWorker(dbConfig, built.sql, built.values, callback, options);
    },

    // Non-blocking query
    queryAsync: function (dbConfig, sql, params, callback, options) {
      executeAsyncViaPoolWorker(dbConfig, sql, params, callback, options);
    },

    showTable: showTable,
    getTablePort: getTablePort,
    closeTableServer: closeTableServer,

    // Helper internal untuk testing & penutupan worker
    _buildInsertSql: buildInsertSql,
    _buildUpdateSql: buildUpdateSql,
    close: closePoolWorker
  };

  return MysqlClient;
});
