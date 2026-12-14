import http from "node:http";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createBackend } from "./backend.mjs";
const port = Number(process.env.PORT || 4173);
const test = Boolean(process.env.RADAR_TEST);
const backend = createBackend({
  db: new DatabaseSync(test ? "" : ".radar.sqlite"),
  apiKey: process.env.TINYFISH_API_KEY,
  test,
});
setInterval(() => backend.tick(), 900000).unref();
export { board } from "./backend.mjs";
const origins = "http://127.0.0.1:" + port;
const routes = {
  "/": "/index.html",
  "/discover": "/discover.html",
  "/tracker": "/tracker.html",
  "/insights": "/insights.html",
  "/sources": "/sources.html",
  "/profile": "/profile.html",
};
const allowed = new Set([
  "/matching.mjs",
  "/index.html",
  "/discover.html",
  "/tracker.html",
  "/insights.html",
  "/sources.html",
  "/profile.html",
  "/style.css",
  "/app.mjs",
  "/shell.mjs",
  "/preview.mjs",
  "/theme.mjs",
  "/sources.mjs",
]);
export const server = http.createServer(async (req, res) => {
  if (req.headers.host !== "127.0.0.1:" + port) return res.writeHead(403).end();
  const pathname = req.url.split("?")[0];
  const path = routes[pathname] || pathname;
  const icon = /^\/icons\/[a-z-]+\.svg$/.test(path);
  if (req.method !== "GET" || (!allowed.has(path) && !icon))
    return backend.handle(req, res, origins);
  try {
    const data = await readFile(
      icon ? "node_modules/lucide-static" + path : path.slice(1),
    );
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    );
    res.setHeader(
      "Content-Type",
      icon
        ? "image/svg+xml"
        : path.endsWith(".mjs")
          ? "text/javascript"
          : path.endsWith(".css")
            ? "text/css"
            : "text/html; charset=utf-8",
    );
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});
if (import.meta.main)
  server.listen(port, "127.0.0.1", () => console.log("InternRadar " + origins));
