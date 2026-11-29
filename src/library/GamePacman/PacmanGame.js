/**
 * PacmanGame
 * Mini Web Server Game Pac-Man untuk kontrol Webpage di Haiwell Cloud SCADA.
 * Otomatis aktif di http://127.0.0.1:18900 saat dimuat oleh variable.js.
 * Mendukung keyboard (Arrow / WASD) dan tombol D-Pad layar sentuh (HMI 7 inch).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PacmanGame = factory();
  }
})(this, function () {
  var http = require("http");
  var DEFAULT_PORT = 18900;
  var server = null;
  var activePort = DEFAULT_PORT;

  function buildPacmanHtml() {
    return [
      "<!DOCTYPE html>",
      "<html>",
      "<head>",
      "<meta charset='utf-8'>",
      "<meta name='viewport' content='width=device-width, initial-scale=1, user-scalable=no'>",
      "<title>Haiwell Pac-Man</title>",
      "<style>",
      "  * { box-sizing: border-box; user-select: none; -webkit-user-select: none; font-family: Segoe UI, Arial, sans-serif; }",
      "  body { margin: 0; padding: 8px; background: #0b1020; color: #f8fafc; display: flex; justify-content: center; align-items: center; min-height: 100vh; overflow: hidden; }",
      "  .layout { display: flex; gap: 14px; align-items: center; justify-content: center; flex-wrap: wrap; }",
      "  .board-wrap { background: #050814; border: 2px solid #2563eb; border-radius: 10px; padding: 8px; box-shadow: 0 0 20px rgba(37,99,235,0.35); }",
      "  .hud { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; font-size: 13px; font-weight: 700; color: #fde047; }",
      "  canvas { display: block; background: #000; border-radius: 4px; }",
      "  .side { display: flex; flex-direction: column; align-items: center; gap: 12px; min-width: 150px; }",
      "  .dpad { display: grid; grid-template-columns: 48px 48px 48px; grid-template-rows: 48px 48px 48px; gap: 5px; }",
      "  .btn { border: 0; border-radius: 8px; background: #1e293b; color: #f8fafc; font-size: 18px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: inset 0 -2px 0 #0f172a; }",
      "  .btn:active { background: #3b82f6; transform: scale(0.96); }",
      "  .btn-up { grid-column: 2; grid-row: 1; }",
      "  .btn-left { grid-column: 1; grid-row: 2; }",
      "  .btn-right { grid-column: 3; grid-row: 2; }",
      "  .btn-down { grid-column: 2; grid-row: 3; }",
      "  .action-btn { width: 100%; padding: 9px 14px; border: 0; border-radius: 8px; background: #eab308; color: #0f172a; font-weight: 800; font-size: 13px; cursor: pointer; }",
      "  .action-btn:active { background: #ca8a04; }",
      "  .hint { font-size: 11px; color: #94a3b8; text-align: center; line-height: 1.4; }",
      "</style>",
      "</head>",
      "<body>",
      "<div class='layout'>",
      "  <div class='board-wrap'>",
      "    <div class='hud'>",
      "      <span id='scoreEl'>SCORE: 0</span>",
      "      <span id='statusEl'>READY</span>",
      "      <span id='livesEl'>LIVES: 3</span>",
      "    </div>",
      "    <canvas id='gameCanvas' width='360' height='280'></canvas>",
      "  </div>",
      "  <div class='side'>",
      "    <div class='dpad'>",
      "      <button class='btn btn-up' onclick='setDir(0,-1)'>▲</button>",
      "      <button class='btn btn-left' onclick='setDir(-1,0)'>◀</button>",
      "      <button class='btn btn-right' onclick='setDir(1,0)'>▶</button>",
      "      <button class='btn btn-down' onclick='setDir(0,1)'>▼</button>",
      "    </div>",
      "    <button class='action-btn' onclick='restartGame()'>NEW GAME</button>",
      "    <div class='hint'>Use Arrow/WASD<br>or touch buttons</div>",
      "  </div>",
      "</div>",
      "<script>",
      "var TILE = 20;",
      "var COLS = 18;",
      "var ROWS = 14;",
      "var BASE_MAP = [",
      "  '111111111111111111',",
      "  '130000001100000031',",
      "  '101110101101011101',",
      "  '100000100001000001',",
      "  '101101110011101101',",
      "  '100000002200000001',",
      "  '111011012210110111',",
      "  '100000002200000001',",
      "  '101101110011101101',",
      "  '100000100001000001',",
      "  '101110101101011101',",
      "  '130000000000000031',",
      "  '101111011110111101',",
      "  '111111111111111111'",
      "];",
      "var canvas = document.getElementById('gameCanvas');",
      "var ctx = canvas.getContext('2d');",
      "var map = [];",
      "var score = 0;",
      "var lives = 3;",
      "var pelletsLeft = 0;",
      "var frightenedTimer = 0;",
      "var gameState = 'PLAYING';",
      "var tickCount = 0;",
      "var pac = { x: 9, y: 11, dx: 0, dy: 0, nextDx: 0, nextDy: 0, mouth: 0 };",
      "var ghosts = [];",
      "function initMap() {",
      "  map = [];",
      "  pelletsLeft = 0;",
      "  for (var r = 0; r < ROWS; r++) {",
      "    var row = [];",
      "    for (var c = 0; c < COLS; c++) {",
      "      var ch = parseInt(BASE_MAP[r].charAt(c), 10);",
      "      row.push(ch);",
      "      if (ch === 0 || ch === 3) pelletsLeft++;",
      "    }",
      "    map.push(row);",
      "  }",
      "}",
      "function resetPositions() {",
      "  pac.x = 9; pac.y = 11; pac.dx = 0; pac.dy = 0; pac.nextDx = 0; pac.nextDy = 0;",
      "  ghosts = [",
      "    { x: 8, y: 6, dx: 1, dy: 0, color: '#ef4444' },",
      "    { x: 9, y: 6, dx: -1, dy: 0, color: '#ec4899' },",
      "    { x: 8, y: 7, dx: 0, dy: -1, color: '#06b6d4' },",
      "    { x: 9, y: 7, dx: 0, dy: 1, color: '#f97316' }",
      "  ];",
      "}",
      "function restartGame() {",
      "  score = 0;",
      "  lives = 3;",
      "  frightenedTimer = 0;",
      "  gameState = 'PLAYING';",
      "  initMap();",
      "  resetPositions();",
      "  updateHud();",
      "}",
      "function updateHud() {",
      "  document.getElementById('scoreEl').innerText = 'SCORE: ' + score;",
      "  document.getElementById('livesEl').innerText = 'LIVES: ' + lives;",
      "  document.getElementById('statusEl').innerText = gameState;",
      "}",
      "function canMove(x, y) {",
      "  if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return false;",
      "  return map[y][x] !== 1;",
      "}",
      "function setDir(dx, dy) {",
      "  pac.nextDx = dx;",
      "  pac.nextDy = dy;",
      "}",
      "document.addEventListener('keydown', function (e) {",
      "  var k = e.keyCode;",
      "  if (k === 37 || k === 65) setDir(-1, 0);",
      "  else if (k === 38 || k === 87) setDir(0, -1);",
      "  else if (k === 39 || k === 68) setDir(1, 0);",
      "  else if (k === 40 || k === 83) setDir(0, 1);",
      "});",
      "function stepGame() {",
      "  if (gameState !== 'PLAYING') return;",
      "  tickCount++;",
      "  if (frightenedTimer > 0) frightenedTimer--;",
      "  if (canMove(pac.x + pac.nextDx, pac.y + pac.nextDy)) {",
      "    pac.dx = pac.nextDx; pac.dy = pac.nextDy;",
      "  }",
      "  if (canMove(pac.x + pac.dx, pac.y + pac.dy)) {",
      "    pac.x += pac.dx; pac.y += pac.dy;",
      "  }",
      "  var cell = map[pac.y][pac.x];",
      "  if (cell === 0) {",
      "    map[pac.y][pac.x] = 2;",
      "    score += 10;",
      "    pelletsLeft--;",
      "  } else if (cell === 3) {",
      "    map[pac.y][pac.x] = 2;",
      "    score += 50;",
      "    pelletsLeft--;",
      "    frightenedTimer = 40;",
      "  }",
      "  if (pelletsLeft <= 0) {",
      "    gameState = 'YOU WIN!';",
      "    updateHud();",
      "    return;",
      "  }",
      "  for (var i = 0; i < ghosts.length; i++) {",
      "    var g = ghosts[i];",
      "    if (tickCount % 2 === 0 || frightenedTimer === 0) {",
      "      var dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}];",
      "      var valid = [];",
      "      for (var d = 0; d < dirs.length; d++) {",
      "        if (canMove(g.x + dirs[d].dx, g.y + dirs[d].dy)) valid.push(dirs[d]);",
      "      }",
      "      if (valid.length > 0) {",
      "        if (!canMove(g.x + g.dx, g.y + g.dy) || Math.random() < 0.35) {",
      "          var pick = valid[Math.floor(Math.random() * valid.length)];",
      "          g.dx = pick.dx; g.dy = pick.dy;",
      "        }",
      "        g.x += g.dx; g.y += g.dy;",
      "      }",
      "    }",
      "    if (g.x === pac.x && g.y === pac.y) {",
      "      if (frightenedTimer > 0) {",
      "        score += 200;",
      "        g.x = 8; g.y = 6;",
      "      } else {",
      "        lives--;",
      "        if (lives <= 0) {",
      "          gameState = 'GAME OVER';",
      "        } else {",
      "          resetPositions();",
      "        }",
      "        updateHud();",
      "        return;",
      "      }",
      "    }",
      "  }",
      "  updateHud();",
      "}",
      "function drawGame() {",
      "  ctx.fillStyle = '#000';",
      "  ctx.fillRect(0, 0, canvas.width, canvas.height);",
      "  for (var r = 0; r < ROWS; r++) {",
      "    for (var c = 0; c < COLS; c++) {",
      "      var v = map[r][c];",
      "      var px = c * TILE;",
      "      var py = r * TILE;",
      "      if (v === 1) {",
      "        ctx.fillStyle = '#1d4ed8';",
      "        ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);",
      "      } else if (v === 0) {",
      "        ctx.fillStyle = '#fde68a';",
      "        ctx.beginPath();",
      "        ctx.arc(px + TILE / 2, py + TILE / 2, 2.5, 0, Math.PI * 2);",
      "        ctx.fill();",
      "      } else if (v === 3) {",
      "        ctx.fillStyle = '#fef08a';",
      "        ctx.beginPath();",
      "        ctx.arc(px + TILE / 2, py + TILE / 2, 5.5, 0, Math.PI * 2);",
      "        ctx.fill();",
      "      }",
      "    }",
      "  }",
      "  pac.mouth = (pac.mouth + 1) % 6;",
      "  var angleOffset = (pac.mouth < 3) ? 0.25 * Math.PI : 0.05 * Math.PI;",
      "  var baseAngle = 0;",
      "  if (pac.dx === -1) baseAngle = Math.PI;",
      "  else if (pac.dy === -1) baseAngle = 1.5 * Math.PI;",
      "  else if (pac.dy === 1) baseAngle = 0.5 * Math.PI;",
      "  ctx.fillStyle = '#facc15';",
      "  ctx.beginPath();",
      "  ctx.moveTo(pac.x * TILE + TILE / 2, pac.y * TILE + TILE / 2);",
      "  ctx.arc(pac.x * TILE + TILE / 2, pac.y * TILE + TILE / 2, TILE / 2 - 2, baseAngle + angleOffset, baseAngle + Math.PI * 2 - angleOffset);",
      "  ctx.closePath();",
      "  ctx.fill();",
      "  for (var i = 0; i < ghosts.length; i++) {",
      "    var g = ghosts[i];",
      "    var gx = g.x * TILE + TILE / 2;",
      "    var gy = g.y * TILE + TILE / 2;",
      "    ctx.fillStyle = (frightenedTimer > 0) ? '#3b82f6' : g.color;",
      "    ctx.beginPath();",
      "    ctx.arc(gx, gy - 1, TILE / 2 - 2, Math.PI, 0);",
      "    ctx.lineTo(gx + TILE / 2 - 2, gy + TILE / 2 - 2);",
      "    ctx.lineTo(gx - TILE / 2 + 2, gy + TILE / 2 - 2);",
      "    ctx.closePath();",
      "    ctx.fill();",
      "    ctx.fillStyle = '#fff';",
      "    ctx.fillRect(gx - 4, gy - 4, 3, 3);",
      "    ctx.fillRect(gx + 1, gy - 4, 3, 3);",
      "  }",
      "}",
      "restartGame();",
      "setInterval(function () { stepGame(); drawGame(); }, 260);",
      "</script>",
      "</body>",
      "</html>"
    ].join("\n");
  }

  function startServer(port) {
    var targetPort = DEFAULT_PORT;
    if (typeof port === "number" && port >= 0) {
      targetPort = port;
    }

    if (server && activePort === targetPort) {
      return "http://127.0.0.1:" + activePort;
    }

    if (server) {
      try {
        server.close();
      } catch (e) { }
      server = null;
    }

    activePort = targetPort;

    server = http.createServer(function (req, res) {
      if (req.method === "GET") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(buildPacmanHtml());
        return;
      }
      res.writeHead(404);
      res.end("Not Found");
    });

    server.on("error", function () { });
    server.listen(targetPort, "127.0.0.1", function () {
      var addr = server.address();
      if (addr && typeof addr.port === "number") {
        activePort = addr.port;
      }
    });

    return "http://127.0.0.1:" + activePort;
  }

  return {
    start: startServer,
    getHtml: buildPacmanHtml,
    getPort: function () { return activePort; },
    close: function () {
      if (server) {
        try { server.close(); } catch (e) { }
        server = null;
      }
    }
  };
});
