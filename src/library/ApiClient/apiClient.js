/**
 * apiClient v0.3.1
 * HTTP/REST API Client ringan dalam sintaks JavaScript ES5.
 * Mendukung mode Synchronous (langsung return objek hasil tanpa .then)
 * maupun mode Callback opsional.
 *
 * Format respons standar:
 * {
 *   isSuccess: boolean,  // true jika StatusCode 200..299
 *   StatusCode: number,  // HTTP status code (atau 0 jika gagal koneksi/timeout)
 *   Data: any,           // hasil JSON.parse jika valid JSON, atau string mentah
 *   Message: string      // statusMessage atau pesan error
 * }
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.apiClient = factory();
  }
})(this, function () {
  var http = require("http");
  var https = require("https");
  var urlModule = require("url");
  var querystring = require("querystring");
  var os = require("os");
  var childProcess = require("child_process");

  /**
   * Membuat objek respons standar agar konsisten di semua kondisi (sukses maupun gagal).
   */
  function buildResponse(isSuccess, statusCode, data, message) {
    return {
      isSuccess: Boolean(isSuccess),
      StatusCode: statusCode,
      Data: data,
      Message: message
    };
  }

  /**
   * Menyalin header secara aman ke objek baru.
   */
  function cloneHeaders(sourceHeaders) {
    var result = {};
    if (!sourceHeaders || typeof sourceHeaders !== "object") {
      return result;
    }
    for (var key in sourceHeaders) {
      if (Object.prototype.hasOwnProperty.call(sourceHeaders, key)) {
        result[key] = sourceHeaders[key];
      }
    }
    return result;
  }

  /**
   * Mengecek apakah header sudah memiliki Content-Type (case-insensitive).
   */
  function hasContentTypeHeader(headers) {
    for (var key in headers) {
      if (Object.prototype.hasOwnProperty.call(headers, key)) {
        if (key.toLowerCase() === "content-type") {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Memilih transport HTTP/HTTPS sesuai platform untuk mode async.
   */
  function pickTransport(protocol, customTransport) {
    if (customTransport) {
      return customTransport;
    }

    if (os.platform() === "linux" && os.arch() === "arm" && process.version === "v0.10.41") {
      try {
        if (protocol === "https:") {
          return require("./goHttps");
        }
        return require("./goHttp");
      } catch (e) {
        // Fallback ke bawaan Node.js jika tidak berada di folder utils Haiwell
      }
    }

    if (protocol === "https:") {
      return https;
    }
    return http;
  }

  /**
   * Menyiapkan dan memvalidasi parameter request menjadi struktur siap kirim.
   */
  function prepareRequestParams(config) {
    var optsConfig = config || {};
    var targetUrl = optsConfig.url;

    if (!targetUrl || typeof targetUrl !== "string") {
      return { error: buildResponse(false, 0, null, "URL is required") };
    }

    var parsed = urlModule.parse(targetUrl);
    var protocol = parsed.protocol;
    if (!protocol) {
      if (optsConfig.protocol) {
        protocol = optsConfig.protocol;
      } else {
        protocol = "http:";
      }
    }

    if (protocol !== "http:" && protocol !== "https:") {
      return { error: buildResponse(false, 0, null, "Unsupported protocol: " + protocol) };
    }

    var method = "GET";
    if (typeof optsConfig.method === "string" && optsConfig.method.length > 0) {
      method = optsConfig.method.toUpperCase();
    }

    var hostname = parsed.hostname || optsConfig.hostname;
    if (!hostname) {
      return { error: buildResponse(false, 0, null, "Invalid hostname in URL") };
    }

    var port = parsed.port || optsConfig.port;
    if (!port) {
      if (protocol === "https:") {
        port = 443;
      } else {
        port = 80;
      }
    }

    var reqPath = parsed.path || "/";
    var headers = cloneHeaders(optsConfig.headers);

    if (optsConfig.params && typeof optsConfig.params === "object") {
      var qs = querystring.stringify(optsConfig.params);
      if (qs) {
        if (reqPath.indexOf("?") >= 0) {
          reqPath = reqPath + "&" + qs;
        } else {
          reqPath = reqPath + "?" + qs;
        }
      }
    }

    var rawBody = "";
    if (optsConfig.data !== undefined && optsConfig.data !== null) {
      if (method === "GET") {
        if (typeof optsConfig.data === "object") {
          var getQs = querystring.stringify(optsConfig.data);
          if (getQs) {
            if (reqPath.indexOf("?") >= 0) {
              reqPath = reqPath + "&" + getQs;
            } else {
              reqPath = reqPath + "?" + getQs;
            }
          }
        }
      } else {
        if (typeof optsConfig.data === "string") {
          rawBody = optsConfig.data;
        } else if (typeof optsConfig.data === "object") {
          rawBody = JSON.stringify(optsConfig.data);
          if (!hasContentTypeHeader(headers)) {
            headers["Content-Type"] = "application/json";
          }
        } else {
          rawBody = String(optsConfig.data);
        }

        if (rawBody.length > 0) {
          headers["Content-Length"] = Buffer.byteLength(rawBody, "utf8");
        }
      }
    }

    var reqOptions = {
      protocol: protocol,
      hostname: hostname,
      port: port,
      path: reqPath,
      method: method,
      headers: headers
    };

    if (optsConfig.rejectUnauthorized === false) {
      reqOptions.rejectUnauthorized = false;
    }

    var timeoutMs = 15000;
    if (typeof optsConfig.timeout === "number" && optsConfig.timeout > 0) {
      timeoutMs = optsConfig.timeout;
    }

    return {
      reqOptions: reqOptions,
      rawBody: rawBody,
      timeoutMs: timeoutMs,
      responseType: optsConfig.responseType || "json",
      customTransport: optsConfig.transport || null
    };
  }

  /**
   * Eksekusi HTTP request secara Asynchronous dengan callback(res).
   */
  function executeAsync(config, callback) {
    var prep = prepareRequestParams(config);
    if (prep.error) {
      callback(prep.error);
      return;
    }

    var transport = pickTransport(prep.reqOptions.protocol, prep.customTransport);
    var settled = false;
    var timeoutTimer = null;

    function finish(responseObj) {
      if (settled) {
        return;
      }
      settled = true;
      if (timeoutTimer) {
        clearTimeout(timeoutTimer);
      }
      callback(responseObj);
    }

    var req = transport.request(prep.reqOptions, function (res) {
      var chunks = [];

      res.on("data", function (chunk) {
        chunks.push(chunk);
      });

      res.on("end", function () {
        var statusCode = 0;
        if (typeof res.statusCode === "number") {
          statusCode = res.statusCode;
        }

        var statusMessage = "";
        if (res.statusMessage) {
          statusMessage = res.statusMessage;
        } else if (statusCode >= 200 && statusCode < 300) {
          statusMessage = "OK";
        } else {
          statusMessage = "HTTP Status " + statusCode;
        }

        var rawText = "";
        if (chunks.length > 0) {
          rawText = Buffer.concat(chunks).toString("utf8");
        }

        var parsedData = rawText;
        if (prep.responseType !== "text" && rawText.length > 0) {
          try {
            parsedData = JSON.parse(rawText);
          } catch (jsonErr) {
            parsedData = rawText;
          }
        }

        var isOk = statusCode >= 200 && statusCode < 300;
        finish(buildResponse(isOk, statusCode, parsedData, statusMessage));
      });

      res.on("error", function (err) {
        var msg = "Response error";
        if (err && err.message) {
          msg = err.message;
        }
        finish(buildResponse(false, 0, null, msg));
      });
    });

    timeoutTimer = setTimeout(function () {
      if (req && typeof req.abort === "function") {
        req.abort();
      }
      finish(buildResponse(false, 0, null, "Request timeout after " + prep.timeoutMs + "ms"));
    }, prep.timeoutMs);

    req.on("error", function (err) {
      var msg = "Request error";
      if (err && err.message) {
        msg = err.message;
      }
      finish(buildResponse(false, 0, null, msg));
    });

    if (prep.rawBody.length > 0) {
      req.write(prep.rawBody);
    }

    req.end();
  }

  /**
   * Eksekusi HTTP request secara Synchronous menggunakan child_process.spawnSync.
   * Menggunakan ELECTRON_RUN_AS_NODE=1 agar aman berjalan di dalam Electron (Scada.CloudRuntime.exe)
   * maupun Node.js CLI biasa.
   */
  function executeSync(config) {
    var prep = prepareRequestParams(config);
    if (prep.error) {
      return prep.error;
    }

    if (typeof childProcess.spawnSync !== "function") {
      return buildResponse(false, 0, null, "Synchronous mode requires Node spawnSync support");
    }

    var payload = JSON.stringify({
      reqOptions: prep.reqOptions,
      rawBody: prep.rawBody,
      timeoutMs: prep.timeoutMs,
      responseType: prep.responseType
    });

    // Worker script ES5 untuk mengeksekusi HTTP/HTTPS request dan mencetak JSON hasil ke stdout
    var workerCode = [
      "var http = require('http');",
      "var https = require('https');",
      "var input = JSON.parse(process.env.APICLIENT_PAYLOAD || '{}');",
      "var opts = input.reqOptions || {};",
      "var body = input.rawBody || '';",
      "var timeoutMs = input.timeoutMs || 15000;",
      "var respType = input.responseType || 'json';",
      "var transport = (opts.protocol === 'https:') ? https : http;",
      "var done = false;",
      "function out(ok, code, data, msg) {",
      "  if (done) return;",
      "  done = true;",
      "  process.stdout.write(JSON.stringify({ isSuccess: Boolean(ok), StatusCode: code, Data: data, Message: msg }));",
      "}",
      "var timer = setTimeout(function () {",
      "  try { req.abort(); } catch (e) {}",
      "  out(false, 0, null, 'Request timeout after ' + timeoutMs + 'ms');",
      "}, timeoutMs);",
      "var req = transport.request(opts, function (res) {",
      "  var chunks = [];",
      "  res.on('data', function (c) { chunks.push(c); });",
      "  res.on('end', function () {",
      "    clearTimeout(timer);",
      "    var code = typeof res.statusCode === 'number' ? res.statusCode : 0;",
      "    var msg = res.statusMessage || (code >= 200 && code < 300 ? 'OK' : 'HTTP Status ' + code);",
      "    var txt = chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : '';",
      "    var data = txt;",
      "    if (respType !== 'text' && txt.length > 0) {",
      "      try { data = JSON.parse(txt); } catch (e) { data = txt; }",
      "    }",
      "    out(code >= 200 && code < 300, code, data, msg);",
      "  });",
      "  res.on('error', function (err) {",
      "    clearTimeout(timer);",
      "    out(false, 0, null, err && err.message ? err.message : 'Response error');",
      "  });",
      "});",
      "req.on('error', function (err) {",
      "  clearTimeout(timer);",
      "  out(false, 0, null, err && err.message ? err.message : 'Request error');",
      "});",
      "if (body.length > 0) { req.write(body); }",
      "req.end();"
    ].join("\n");

    var envCopy = {};
    for (var k in process.env) {
      if (Object.prototype.hasOwnProperty.call(process.env, k)) {
        envCopy[k] = process.env[k];
      }
    }
    envCopy.ELECTRON_RUN_AS_NODE = "1";
    envCopy.APICLIENT_PAYLOAD = payload;

    var spawnRes = childProcess.spawnSync(process.execPath, ["-e", workerCode], {
      env: envCopy,
      encoding: "utf8",
      timeout: prep.timeoutMs + 2000,
      windowsHide: true
    });

    if (spawnRes.error) {
      return buildResponse(false, 0, null, spawnRes.error.message || "Worker execution error");
    }

    var stdoutText = "";
    if (spawnRes.stdout) {
      stdoutText = String(spawnRes.stdout).trim();
    }

    if (!stdoutText) {
      var errText = "Empty response from worker";
      if (spawnRes.stderr) {
        errText = String(spawnRes.stderr).trim();
      }
      return buildResponse(false, 0, null, errText);
    }

    try {
      return JSON.parse(stdoutText);
    } catch (parseErr) {
      return buildResponse(false, 0, stdoutText, "Invalid worker JSON output");
    }
  }

  /**
   * Menentukan apakah pemanggilan memakai callback atau synchronous.
   */
  function dispatchRequest(config, callback) {
    var cb = null;
    if (typeof callback === "function") {
      cb = callback;
    } else if (config && typeof config.success === "function") {
      cb = config.success;
    }

    if (cb) {
      executeAsync(config, cb);
      return;
    }

    return executeSync(config);
  }

  /**
   * Salin properti config secara aman agar objek pemanggil tidak termutasi.
   */
  function cloneConfig(config) {
    var cfg = {};
    if (config && typeof config === "object") {
      for (var k in config) {
        if (Object.prototype.hasOwnProperty.call(config, k)) {
          cfg[k] = config[k];
        }
      }
    }
    return cfg;
  }

  /**
   * Entry point utama: apiClient(config, [callback])
   */
  function apiClient(configOrUrl, maybeConfigOrCb, maybeCb) {
    var finalConfig = {};
    var cb = null;

    if (typeof configOrUrl === "string") {
      if (typeof maybeConfigOrCb === "function") {
        cb = maybeConfigOrCb;
      } else {
        finalConfig = cloneConfig(maybeConfigOrCb);
        if (typeof maybeCb === "function") {
          cb = maybeCb;
        }
      }
      finalConfig.url = configOrUrl;
    } else {
      finalConfig = cloneConfig(configOrUrl);
      if (typeof maybeConfigOrCb === "function") {
        cb = maybeConfigOrCb;
      }
    }

    return dispatchRequest(finalConfig, cb);
  }

  // Shorthand method: GET
  apiClient.get = function (url, config, callback) {
    var cfg = {};
    var cb = callback;
    if (typeof config === "function") {
      cb = config;
    } else {
      cfg = cloneConfig(config);
    }
    cfg.method = "GET";
    cfg.url = url;
    return dispatchRequest(cfg, cb);
  };

  // Shorthand method: POST
  apiClient.post = function (url, data, config, callback) {
    var cfg = {};
    var cb = callback;
    if (typeof config === "function") {
      cb = config;
    } else {
      cfg = cloneConfig(config);
    }
    cfg.method = "POST";
    cfg.url = url;
    cfg.data = data;
    return dispatchRequest(cfg, cb);
  };

  // Shorthand method: PUT
  apiClient.put = function (url, data, config, callback) {
    var cfg = {};
    var cb = callback;
    if (typeof config === "function") {
      cb = config;
    } else {
      cfg = cloneConfig(config);
    }
    cfg.method = "PUT";
    cfg.url = url;
    cfg.data = data;
    return dispatchRequest(cfg, cb);
  };

  // Shorthand method: DELETE
  apiClient["delete"] = function (url, config, callback) {
    var cfg = {};
    var cb = callback;
    if (typeof config === "function") {
      cb = config;
    } else {
      cfg = cloneConfig(config);
    }
    cfg.method = "DELETE";
    cfg.url = url;
    return dispatchRequest(cfg, cb);
  };

  apiClient.request = dispatchRequest;

  // ============================================================================
  // Multi-Table Webpage Viewer + Click-Row-to-PLC (Variable.BatchSetByFullNames)
  // ============================================================================
  var TABLE_DEFAULT_PORT = 18899;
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
      "      var cls = (i === activeIdx) ? 'active' : '';",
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

        var foundId = (typeof V.GetIdByFullName === "function") ? V.GetIdByFullName(targetName) : "skip";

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
        var errMsg = missingNames.length > 0 ? ("Not found: " + missingNames[0]) : "No variables written";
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

    tableServer = http.createServer(function (req, res) {
      var parsed = urlModule.parse(req.url, true);
      var pathname = parsed.pathname || "/";
      var qTable = (parsed.query && parsed.query.table) ? String(parsed.query.table) : "";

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
   * Menampilkan array JSON ke tabel Webpage multi-halaman & mengikat klik baris ke variabel PLC.
   * Bisa dipanggil:
   *   showTable("products", rowsOrPayload, plcMapping, options)
   * atau tanpa tableId:
   *   showTable(rowsOrPayload, plcMapping, options)
   */
  apiClient.showTable = function (tableIdOrData, rowsOrMapping, mappingOrOpts, maybeOpts) {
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
    var urlSuffix = (tbl.id === "default") ? "" : ("/" + tbl.id);
    return {
      isSuccess: true,
      tableId: tbl.id,
      url: "http://127.0.0.1:" + port + urlSuffix,
      rowCount: rows.length,
      columnCount: tbl.columns.length
    };
  };

  apiClient.getTablePort = function () {
    return tableActivePort;
  };

  apiClient.closeTableServer = function () {
    if (tableServer) {
      try {
        tableServer.close();
      } catch (e) {}
      tableServer = null;
    }
  };

  apiClient.version = "0.3.1";

  return apiClient;
});
