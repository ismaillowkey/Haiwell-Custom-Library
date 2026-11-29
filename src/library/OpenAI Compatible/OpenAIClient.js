/**
 * OpenAIClient
 * Custom OpenAI-Compatible API Client untuk Haiwell Cloud SCADA (JavaScript ES5).
 *
 * Kompatibel dengan:
 * - OpenAI (https://api.openai.com/v1)
 * - Ollama lokal (http://127.0.0.1:11434/v1)
 * - LM Studio (http://127.0.0.1:1234/v1)
 * - vLLM, OpenRouter, Groq, DeepSeek, dan endpoint /v1/chat/completions lainnya.
 *
 * Format respons standar:
 * {
 *   isSuccess: boolean,
 *   StatusCode: number,
 *   Text: string,        // isi jawaban AI (choices[0].message.content)
 *   Model: string,
 *   Usage: object|null,
 *   Data: any,           // raw JSON response penuh
 *   Message: string
 * }
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.OpenAIClient = factory();
  }
})(this, function () {
  var http = require("http");
  var https = require("https");
  var urlModule = require("url");
  var childProcess = require("child_process");

  /**
   * Membuat objek respons standar agar konsisten di semua kondisi.
   */
  function buildResponse(isSuccess, statusCode, text, model, usage, data, message) {
    return {
      isSuccess: Boolean(isSuccess),
      StatusCode: statusCode,
      Text: text,
      Model: model,
      Usage: usage,
      Data: data,
      Message: message
    };
  }

  /**
   * Menggabungkan baseUrl dan path endpoint dengan rapi tanpa double slash.
   */
  function joinEndpointUrl(baseUrl, endpointPath) {
    var cleanBase = String(baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    var cleanPath = String(endpointPath || "").replace(/^\/+/, "");
    return cleanBase + "/" + cleanPath;
  }

  /**
   * Mengekstrak jawaban teks, model, dan usage dari berbagai variasi payload OpenAI-compatible.
   */
  function extractAiFields(parsedData) {
    var text = "";
    var model = "";
    var usage = null;

    if (typeof parsedData === "string") {
      return { text: parsedData, model: model, usage: usage };
    }

    if (parsedData && typeof parsedData === "object") {
      if (parsedData.model) {
        model = String(parsedData.model);
      }
      if (parsedData.usage && typeof parsedData.usage === "object") {
        usage = parsedData.usage;
      }

      if (Array.isArray(parsedData.choices) && parsedData.choices.length > 0) {
        var first = parsedData.choices[0];
        if (first && first.message) {
          if (typeof first.message.content === "string" && first.message.content.length > 0) {
            text = first.message.content;
          } else if (Array.isArray(first.message.content)) {
            var parts = [];
            for (var i = 0; i < first.message.content.length; i++) {
              var part = first.message.content[i];
              if (part && typeof part.text === "string") {
                parts.push(part.text);
              }
            }
            text = parts.join("");
          } else if (typeof first.message.reasoning_content === "string") {
            text = first.message.reasoning_content;
          }
        } else if (first && typeof first.text === "string") {
          text = first.text;
        }
      }

      // Fallback untuk format OpenAI Responses API atau router lain
      if (!text && typeof parsedData.output_text === "string") {
        text = parsedData.output_text;
      }
      if (!text && Array.isArray(parsedData.content) && parsedData.content.length > 0) {
        if (parsedData.content[0] && typeof parsedData.content[0].text === "string") {
          text = parsedData.content[0].text;
        }
      }
    }

    return {
      text: text,
      model: model,
      usage: usage
    };
  }

  /**
   * Menyiapkan opsi HTTP/HTTPS request dari config OpenAIClient.
   */
  function prepareRequest(config, method, endpointPath, bodyObj) {
    var cfg = config || {};
    var fullUrl = joinEndpointUrl(cfg.baseUrl, endpointPath);
    var parsed = urlModule.parse(fullUrl);

    var protocol = parsed.protocol || "https:";
    if (protocol !== "http:" && protocol !== "https:") {
      return { error: buildResponse(false, 0, "", "", null, null, "Unsupported protocol: " + protocol) };
    }

    var hostname = parsed.hostname;
    if (!hostname) {
      return { error: buildResponse(false, 0, "", "", null, null, "Invalid baseUrl hostname") };
    }

    var port = parsed.port;
    if (!port) {
      if (protocol === "https:") {
        port = 443;
      } else {
        port = 80;
      }
    }

    var headers = {
      "Content-Type": "application/json"
    };

    if (cfg.apiKey) {
      headers["Authorization"] = "Bearer " + String(cfg.apiKey);
    }

    if (cfg.headers && typeof cfg.headers === "object") {
      for (var k in cfg.headers) {
        if (Object.prototype.hasOwnProperty.call(cfg.headers, k)) {
          headers[k] = cfg.headers[k];
        }
      }
    }

    var rawBody = "";
    if (bodyObj !== undefined && bodyObj !== null && method !== "GET") {
      rawBody = JSON.stringify(bodyObj);
      headers["Content-Length"] = Buffer.byteLength(rawBody, "utf8");
    }

    var timeoutMs = 30000;
    if (typeof cfg.timeout === "number" && cfg.timeout > 0) {
      timeoutMs = cfg.timeout;
    }

    var reqOptions = {
      protocol: protocol,
      hostname: hostname,
      port: port,
      path: parsed.path || "/",
      method: method,
      headers: headers
    };

    if (cfg.rejectUnauthorized === false) {
      reqOptions.rejectUnauthorized = false;
    }

    return {
      reqOptions: reqOptions,
      rawBody: rawBody,
      timeoutMs: timeoutMs
    };
  }

  /**
   * Eksekusi HTTP/HTTPS request secara Synchronous via child_process.spawnSync.
   */
  function executeSync(config, method, endpointPath, bodyObj) {
    var prep = prepareRequest(config, method, endpointPath, bodyObj);
    if (prep.error) {
      return prep.error;
    }

    if (typeof childProcess.spawnSync !== "function") {
      return buildResponse(false, 0, "", "", null, null, "Synchronous mode requires Node spawnSync support");
    }

    var payload = JSON.stringify({
      reqOptions: prep.reqOptions,
      rawBody: prep.rawBody,
      timeoutMs: prep.timeoutMs
    });

    var workerCode = [
      "var http = require('http');",
      "var https = require('https');",
      "var input = JSON.parse(process.env.HAIWELL_OAI_PAYLOAD || '{}');",
      "var opts = input.reqOptions || {};",
      "var body = input.rawBody || '';",
      "var timeoutMs = input.timeoutMs || 30000;",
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
      "    if (txt.length > 0) {",
      "      try { data = JSON.parse(txt); } catch (e) { data = txt; }",
      "    }",
      "    if (data && typeof data === 'object' && data.error && data.error.message) {",
      "      msg = data.error.message;",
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
    envCopy.HAIWELL_OAI_PAYLOAD = payload;

    var res = childProcess.spawnSync(process.execPath, ["-e", workerCode], {
      env: envCopy,
      encoding: "utf8",
      timeout: prep.timeoutMs + 2000,
      windowsHide: true
    });

    if (res.error) {
      return buildResponse(false, 0, "", "", null, null, res.error.message || "Worker execution error");
    }

    var out = "";
    if (res.stdout) {
      out = String(res.stdout).trim();
    }
    if (!out) {
      return buildResponse(false, 0, "", "", null, null, "Empty response from worker");
    }

    try {
      var rawRes = JSON.parse(out);
      var extracted = extractAiFields(rawRes.Data);
      return buildResponse(
        rawRes.isSuccess,
        rawRes.StatusCode,
        extracted.text,
        extracted.model,
        extracted.usage,
        rawRes.Data,
        rawRes.Message
      );
    } catch (ex) {
      return buildResponse(false, 0, "", "", null, out, "Invalid worker JSON output");
    }
  }

  /**
   * Eksekusi HTTP/HTTPS request secara Asynchronous dengan callback(res).
   */
  function executeAsync(config, method, endpointPath, bodyObj, callback) {
    var prep = prepareRequest(config, method, endpointPath, bodyObj);
    if (prep.error) {
      if (typeof callback === "function") {
        callback(prep.error);
      }
      return;
    }

    var transport = http;
    if (prep.reqOptions.protocol === "https:") {
      transport = https;
    }

    var settled = false;
    var timer = null;

    function finish(respObj) {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      if (typeof callback === "function") {
        callback(respObj);
      }
    }

    var req = transport.request(prep.reqOptions, function (res) {
      var chunks = [];
      res.on("data", function (c) { chunks.push(c); });
      res.on("end", function () {
        var code = typeof res.statusCode === "number" ? res.statusCode : 0;
        var msg = res.statusMessage || "HTTP Status " + code;
        if (code >= 200 && code < 300 && !res.statusMessage) {
          msg = "OK";
        }
        var txt = "";
        if (chunks.length > 0) {
          txt = Buffer.concat(chunks).toString("utf8");
        }
        var data = txt;
        if (txt.length > 0) {
          try {
            data = JSON.parse(txt);
          } catch (e) {
            data = txt;
          }
        }
        if (data && typeof data === "object" && data.error && data.error.message) {
          msg = data.error.message;
        }
        var extracted = extractAiFields(data);
        finish(buildResponse(code >= 200 && code < 300, code, extracted.text, extracted.model, extracted.usage, data, msg));
      });
      res.on("error", function (err) {
        var msg = err && err.message ? err.message : "Response error";
        finish(buildResponse(false, 0, "", "", null, null, msg));
      });
    });

    timer = setTimeout(function () {
      if (req && typeof req.abort === "function") {
        req.abort();
      }
      finish(buildResponse(false, 0, "", "", null, null, "Request timeout after " + prep.timeoutMs + "ms"));
    }, prep.timeoutMs);

    req.on("error", function (err) {
      var msg = err && err.message ? err.message : "Request error";
      finish(buildResponse(false, 0, "", "", null, null, msg));
    });

    if (prep.rawBody.length > 0) {
      req.write(prep.rawBody);
    }
    req.end();
  }

  /**
   * Membangun payload body untuk /chat/completions.
   */
  function buildChatPayload(config, messages, extraOpts) {
    var cfg = config || {};
    var opts = extraOpts || {};
    var modelName = opts.model || cfg.model || "gpt-4o-mini";

    var body = {
      model: modelName,
      messages: messages || [],
      stream: false
    };

    if (typeof opts.temperature === "number") {
      body.temperature = opts.temperature;
    } else if (typeof cfg.temperature === "number") {
      body.temperature = cfg.temperature;
    }

    if (typeof opts.max_tokens === "number") {
      body.max_tokens = opts.max_tokens;
    } else if (typeof cfg.max_tokens === "number") {
      body.max_tokens = cfg.max_tokens;
    }

    return body;
  }

  var OpenAIClient = {
    /**
     * Tanya AI secara cepat dengan 1 string prompt (Synchronous).
     */
    ask: function (config, promptText, systemPrompt, extraOpts) {
      var messages = [];
      if (systemPrompt && typeof systemPrompt === "string") {
        messages.push({ role: "system", content: systemPrompt });
      }
      messages.push({ role: "user", content: String(promptText || "") });
      var body = buildChatPayload(config, messages, extraOpts);
      return executeSync(config, "POST", "/chat/completions", body);
    },

    /**
     * Chat dengan array messages lengkap (Synchronous).
     */
    chat: function (config, messages, extraOpts) {
      var body = buildChatPayload(config, messages, extraOpts);
      return executeSync(config, "POST", "/chat/completions", body);
    },

    /**
     * Ambil daftar model yang tersedia di server (GET /models).
     */
    models: function (config) {
      return executeSync(config, "GET", "/models", null);
    },

    /**
     * Mode Non-Blocking (Asynchronous) untuk ask.
     */
    askAsync: function (config, promptText, systemPrompt, callback, extraOpts) {
      var messages = [];
      var cb = callback;
      var sys = systemPrompt;
      if (typeof systemPrompt === "function") {
        cb = systemPrompt;
        sys = null;
      }
      if (sys && typeof sys === "string") {
        messages.push({ role: "system", content: sys });
      }
      messages.push({ role: "user", content: String(promptText || "") });
      var body = buildChatPayload(config, messages, extraOpts);
      executeAsync(config, "POST", "/chat/completions", body, cb);
    },

    /**
     * Mode Non-Blocking (Asynchronous) untuk chat.
     */
    chatAsync: function (config, messages, callback, extraOpts) {
      var body = buildChatPayload(config, messages, extraOpts);
      executeAsync(config, "POST", "/chat/completions", body, callback);
    }
  };

  return OpenAIClient;
});
