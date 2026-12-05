
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 3000;
const SEARCH_TIMEOUT_MS = 10000;
const MAX_QUERY_LENGTH = 180;
const MAX_RESULTS = 18;

// Public instances listed by the Invidious documentation.
// Public instances can change availability or block automated requests.
const INSTANCES = [
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://yt.chocolatemoo53.com",
  "https://invidious.tiekoetter.com"
];

const server = http.createServer(async (req, res) => {
  let url;

  try {
    url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  } catch {
    return sendJson(res, 400, { error: "Некорректный запрос" });
  }

  if (req.method === "GET" && url.pathname === "/health") {
    return sendJson(res, 200, { status: "ok", service: "VIDSPACE" });
  }

  if (req.method === "GET" && url.pathname === "/api/search") {
    const query = (url.searchParams.get("q") || "")
      .trim()
      .slice(0, MAX_QUERY_LENGTH);

    if (!query) {
      return sendJson(res, 400, { error: "Введите поисковый запрос" });
    }

    let lastError = "Все публичные поисковые серверы временно недоступны";

    for (const host of shuffled(INSTANCES)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);

      try {
        const endpoint =
          `${host}/api/v1/search?q=${encodeURIComponent(query)}&type=video`;

        const response = await fetch(endpoint, {
          method: "GET",
          signal: controller.signal,
          headers: {
            Accept: "application/json",
            "User-Agent": "VIDSPACE/1.1"
          }
        });

        if (!response.ok) {
          lastError = `Поисковый сервер ответил ${response.status}`;
          continue;
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
          lastError = "Поисковый сервер вернул некорректный ответ";
          continue;
        }

        const videos = data
          .filter(item =>
            item &&
            item.type !== "channel" &&
            (item.videoId || item.video_id || item.id)
          )
          .slice(0, MAX_RESULTS)
          .map(item => ({
            videoId: String(item.videoId || item.video_id || item.id),
            title: String(item.title || "Видео"),
            author: String(
              item.author || item.authorName || item.channel || "YouTube"
            )
          }));

        return sendJson(res, 200, videos, {
          "Cache-Control": "public, max-age=60"
        });
      } catch (error) {
        lastError = error && error.name === "AbortError"
          ? "Поисковый сервер не ответил вовремя"
          : "Не удалось подключиться к поисковому серверу";
      } finally {
        clearTimeout(timer);
      }
    }

    return sendJson(res, 503, {
      error: `${lastError}. Попробуйте ещё раз позже.`
    });
  }

  if (req.method === "GET" &&
      (url.pathname === "/" || url.pathname === "/index.html")) {
    try {
      const html = fs.readFileSync(path.join(__dirname, "index.html"));
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-cache"
      });
      return res.end(html);
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("VIDSPACE: index.html не найден");
    }
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    ...extraHeaders
  });
  res.end(JSON.stringify(data));
}

function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

server.listen(PORT, "0.0.0.0", () => {
  console.log(`VIDSPACE listening on port ${PORT}`);
});
