import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { domain } from "./sources.mjs";
const derive = promisify(scrypt);
export function createAccounts(db, secure = false) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, salt TEXT, hash BLOB, data TEXT, version INTEGER DEFAULT 0);CREATE TABLE IF NOT EXISTS inbox(id INTEGER PRIMARY KEY, recipient TEXT, sender TEXT, item TEXT);",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, name TEXT NOT NULL, until INTEGER NOT NULL)",
  );
  const attempts = [];
  function user(req) {
    const key = req.headers.cookie?.match(/(?:^|; )radar=([a-f0-9]+)/)?.[1];
    const session = key
      ? db.prepare("SELECT name,until FROM sessions WHERE token=?").get(key)
      : null;
    return session?.until > Date.now() ? session.name : null;
  }
  async function account(path, p, req, res) {
    const send = (o, status = 200) =>
      res
        .writeHead(status, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        })
        .end(JSON.stringify(o));
    const fail = (error) => send({ error }, 400);
    const name = String(p.name || "")
      .trim()
      .toLowerCase();
    const current = user(req);
    if (path === "/login" || path === "/register") {
      while (attempts.length && attempts[0] < Date.now() - 60000)
        attempts.shift();
      if (attempts.length >= 12)
        return fail("Too many attempts. Wait a minute.");
      attempts.push(Date.now());
      if (
        !/^[a-z0-9_-]{3,28}$/.test(name) ||
        typeof p.password !== "string" ||
        p.password.length < 10 ||
        p.password.length > 128
      )
        return fail(
          "Use 3–28 letters, digits, underscores or hyphens and a password of 10–128 characters.",
        );
      const row = db.prepare("SELECT * FROM users WHERE name=?").get(name);
      const salt = row?.salt || randomBytes(16).toString("hex");
      const hash = await derive(p.password, salt, 64);
      if (path === "/register") {
        if (
          row ||
          !db
            .prepare(
              "INSERT OR IGNORE INTO users(name,salt,hash) VALUES (?,?,?)",
            )
            .run(name, salt, hash).changes
        )
          return fail("Name unavailable");
      } else if (!row || !timingSafeEqual(hash, row.hash))
        return fail("Incorrect username or password");
      const token = randomBytes(32).toString("hex");
      db.prepare("DELETE FROM sessions WHERE until <= ?").run(Date.now());
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
        token,
        name,
        Date.now() + 86400000,
      );
      res.setHeader(
        "Set-Cookie",
        "radar=" +
          token +
          "; HttpOnly; SameSite=Strict; Path=/" +
          (secure ? "; Secure" : ""),
      );
      return send({ name });
    }
    if (path === "/logout") {
      const token = req.headers.cookie?.match(/(?:^|; )radar=([a-f0-9]+)/)?.[1];
      if (token) db.prepare("DELETE FROM sessions WHERE token=?").run(token);
      res.setHeader(
        "Set-Cookie",
        "radar=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
      );
      return send({});
    }
    if (!current) return fail("Sign in again");
    if (p.owner !== current) return fail("Account changed. Reload this tab.");
    if (path === "/load") {
      const row = db
        .prepare("SELECT data,version FROM users WHERE name=?")
        .get(current);
      return send({ data: JSON.parse(row.data), version: row.version });
    }
    if (path === "/save") {
      if (!Array.isArray(p.data?.saved) || !p.data?.p)
        return fail("Invalid workspace");
      if (
        !db
          .prepare(
            "UPDATE users SET data=?,version=version+1 WHERE name=? AND version=?",
          )
          .run(JSON.stringify(p.data), current, p.version).changes
      )
        return fail("A newer version exists. Export your work and reload.");
      return send({ version: p.version + 1 });
    }
    if (path === "/share") {
      if (
        !domain(p.url) ||
        p.url.length > 2500 ||
        !p.title ||
        name === current ||
        !db.prepare("SELECT name FROM users WHERE name=?").get(name)
      )
        return fail("Enter another local account and a valid listing.");
      const item = {
        url: p.url,
        title: String(p.title).slice(0, 220),
        company: String(p.company || "").slice(0, 180),
        note: String(p.note || "").slice(0, 400),
      };
      db.prepare("INSERT INTO inbox(recipient,sender,item) VALUES(?,?,?)").run(
        name,
        current,
        JSON.stringify(item),
      );
      return send({});
    }
    if (path === "/dismiss")
      db.prepare("DELETE FROM inbox WHERE recipient=? AND id=?").run(
        current,
        p.id,
      );
    return send({
      items: db
        .prepare(
          "SELECT * FROM inbox WHERE recipient=? ORDER BY id DESC LIMIT 100",
        )
        .all(current)
        .map((r) => ({ ...JSON.parse(r.item), sender: r.sender, id: r.id })),
    });
  }

  return { account, user };
}
