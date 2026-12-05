const http = require("http");
const fs = require("fs");
const path = require("path");
const PORT = process.env.PORT || 3000;

// Several public Invidious instances are tried from the server, avoiding browser CORS.
// These community instances may occasionally be offline; the app rotates through them.
const INSTANCES = [
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://invidious.privacyredirect.com",
  "https://iv.melmac.space",
  "https://invidious.nerdvpn.de"
];
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname === "/api/search") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 180);
    if (!q) return sendJson(res, 400, {error:"Введите поисковый запрос"});
    let last = "Все бесплатные поисковые серверы временно недоступны";
    for (const host of [...INSTANCES].sort(() => Math.random() - 0.5)) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        const response = await fetch(`${host}/api/v1/search?q=${encodeURIComponent(q)}&type=video`, {
          signal: controller.signal, headers: {"Accept":"application/json","User-Agent":"VIDSPACE/1.0"}
        });
        clearTimeout(timer);
        if (!response.ok) { last = `Поисковый сервер ответил ${response.status}`; continue; }
        const data = await response.json();
        if (!Array.isArray(data)) { last = "Некорректный ответ поискового сервера"; continue; }
        const videos = data.filter(v => v && (v.videoId || v.video_id || v.id) && v.type !== "channel")
          .slice(0, 18).map(v => ({
            videoId: v.videoId || v.video_id || v.id,
            title: v.title || "Видео YouTube",
            author: v.author || v.authorName || v.channel || "YouTube"
          }));
        res.setHeader("Cache-Control", "no-store");
        return sendJson(res, 200, videos);
      } catch (e) { last = "Сервер не ответил вовремя"; }
    }
    return sendJson(res, 503, {error:last});
  }
  if (url.pathname === "/" || url.pathname === "/index.html") {
    res.writeHead(200, {"Content-Type":"text/html; charset=utf-8"});
    return res.end(fs.readFileSync(path.join(__dirname,"index.html")));
  }
  res.writeHead(404, {"Content-Type":"text/plain; charset=utf-8"}); res.end("Not found");
});
function sendJson(res,status,data){res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Access-Control-Allow-Origin":"*"});res.end(JSON.stringify(data));}
server.listen(PORT,"0.0.0.0",()=>console.log(`VIDSPACE listening on ${PORT}`));
