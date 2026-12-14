import { DurableObject } from "cloudflare:workers";
import { createHash, timingSafeEqual } from "node:crypto";
import { createBackend } from "./backend.mjs";

const security = {
  "Content-Security-Policy":
    "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const unlockPage = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fishyy</title><link rel="stylesheet" href="/style.css"><main class="wrap"><section class="hero"><h1>Fishyy</h1></section><form class="panel" method="post" action="/unlock"><label>TinyFish wallet access code<input name="code" type="password" required autofocus></label><button class="primary">Enable wallet features</button></form></main></html>`;
const digest = (value) => createHash("sha256").update(value).digest();

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    const token = digest("Fishyy cookie " + env.FISHYY_ACCESS_CODE).toString(
      "hex",
    );
    const cookie = request.headers
      .get("cookie")
      ?.match(/(?:^|; *)fishyy=([a-f0-9]{64})(?:;|$)/)?.[1];
    const authorized =
      env.FISHYY_ACCESS_CODE &&
      cookie &&
      timingSafeEqual(Buffer.from(cookie), Buffer.from(token));
    if (
      request.method === "GET" &&
      url.pathname === "/unlock" &&
      env.FISHYY_ACCESS_CODE
    )
      return new Response(unlockPage, {
        headers: { ...security, "Content-Type": "text/html; charset=utf-8" },
      });
    if (
      request.method === "POST" &&
      url.pathname === "/unlock" &&
      env.FISHYY_ACCESS_CODE
    ) {
      if (request.headers.get("origin") !== url.origin)
        return new Response(null, { status: 403 });
      const size = Number(request.headers.get("content-length"));
      if (!size || size > 1024) return new Response(null, { status: 413 });
      const code = new URLSearchParams(await request.text()).get("code") || "";
      if (!timingSafeEqual(digest(code), digest(env.FISHYY_ACCESS_CODE)))
        return new Response("Invalid workspace access code.", {
          status: 403,
          headers: security,
        });
      return new Response(null, {
        status: 303,
        headers: {
          ...security,
          Location: "/",
          "Set-Cookie":
            "fishyy=" + token + "; Secure; HttpOnly; SameSite=Strict; Path=/",
        },
      });
    }
    if (request.method === "GET" && url.pathname !== "/status") {
      const asset = await env.ASSETS.fetch(request);
      return new Response(asset.body, {
        status: asset.status,
        headers: { ...Object.fromEntries(asset.headers), ...security },
      });
    }
    if (
      env.RADAR_EXTERNAL_CALLS_PAUSED === "1" &&
      request.method === "POST" &&
      !(env.RADAR_SEARCH_ENABLED === "1" && url.pathname === "/search") &&
      ["/search", "/verify", "/read", "/watch", "/monitor"].includes(
        url.pathname,
      )
    )
      return Response.json(
        { error: "External calls are suspended." },
        { status: 503, headers: security },
      );
    const headers = new Headers(request.headers);
    headers.delete("x-fishyy-wallet");
    if (authorized) headers.set("x-fishyy-wallet", "1");
    return env.TRACKER.getByName("fishyy").fetch(
      new Request(request, { headers }),
    );
  },
};

function sqlAdapter(sql) {
  return {
    exec: (statement) => sql.exec(statement),
    prepare(statement) {
      return {
        get: (...parameters) => sql.exec(statement, ...parameters).toArray()[0],
        all: (...parameters) => sql.exec(statement, ...parameters).toArray(),
        run: (...parameters) => {
          sql.exec(statement, ...parameters);
          return sql.exec("SELECT changes() AS changes").one();
        },
      };
    },
  };
}

export class Tracker extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ready = ctx.blockConcurrencyWhile(async () => {
      this.watches = (await ctx.storage.get("watches")) || new Map();
      for (const watch of this.watches.values()) watch.running = false;
      this.backend = createBackend({
        db: sqlAdapter(ctx.storage.sql),
        secure: true,
        apiKey: env.TINYFISH_API_KEY,
        externalCallsPaused: env.RADAR_EXTERNAL_CALLS_PAUSED === "1",
        searchEnabled: env.RADAR_SEARCH_ENABLED === "1",
        watches: this.watches,
      });
    });
  }
  async saveWatches() {
    await this.ctx.storage.put("watches", this.watches);
    if (this.watches.size && !(await this.ctx.storage.getAlarm()))
      await this.ctx.storage.setAlarm(Date.now() + 900000);
  }
  async alarm() {
    await this.ready;
    if (this.env.RADAR_EXTERNAL_CALLS_PAUSED === "1") return;
    await this.backend.tick();
    await this.ctx.storage.put("watches", this.watches);
    if (this.watches.size) await this.ctx.storage.setAlarm(Date.now() + 900000);
  }
  async fetch(request) {
    await this.ready;
    const url = new URL(request.url);
    const headers = new Headers(security);
    const encoder = new TextEncoder();
    let status = 200;
    const stream = new TransformStream();
    const writer = stream.writable.getWriter();
    let writes = Promise.resolve();
    let respond;
    const response = new Promise((resolve) => {
      respond = resolve;
    });
    const flush = () =>
      respond(new Response(stream.readable, { headers, status }));
    const res = {
      headersSent: false,
      destroyed: false,
      setHeader: (name, value) => headers.set(name, value),
      writeHead(code, values) {
        status = code;
        for (const [key, value] of Object.entries(values || {}))
          headers.set(key, value);
        return this;
      },
      write(value) {
        if (!this.headersSent) {
          this.headersSent = true;
          flush();
        }
        writes = writes
          .then(() => writer.write(encoder.encode(value)))
          .catch(() => {
            this.destroyed = true;
          });
      },
      end(value) {
        if (value !== undefined) this.write(value);
        if (!this.headersSent) {
          this.headersSent = true;
          flush();
        }
        writes = writes.then(() => writer.close()).catch(() => {});
      },
    };
    const req = {
      url: url.pathname,
      method: request.method,
      headers: Object.fromEntries(request.headers),
      setEncoding() {},
      async *[Symbol.asyncIterator]() {
        if (request.body)
          yield* request.body.pipeThrough(new TextDecoderStream());
      },
    };
    this.ctx.waitUntil(
      this.backend.handle(req, res, url.origin).then(async () => {
        if (url.pathname === "/watch") await this.saveWatches();
        await writes;
      }),
    );
    return response;
  }
}
