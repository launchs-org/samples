// 短縮 URL。作成はパスワードが必要 (誰でも作れると詐欺サイトへの誘導に使われる)。
import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { createServer } from "node:http";
import { createClient } from "redis";

const { REDIS_URL, CREATE_PASSWORD } = process.env;
const port = Number(process.env.PORT || 8080);
if (!REDIS_URL || !CREATE_PASSWORD) {
  console.error("環境変数 REDIS_URL と CREATE_PASSWORD が必要です");
  process.exit(1);
}

const redis = createClient({ url: REDIS_URL });
redis.on("error", (error) => console.error("Redis エラー:", error.message));
await redis.connect();

const digest = (value) => createHash("sha256").update(value).digest();

function authorized(request) {
  const expected = `Basic ${Buffer.from(`admin:${CREATE_PASSWORD}`).toString("base64")}`;
  return timingSafeEqual(digest(request.headers.authorization || ""), digest(expected));
}

const page = (message = "") => `<!doctype html>
<html lang="ja"><meta charset="utf-8"><title>短縮 URL</title>
<h1>短縮 URL</h1>
<form method="post" action="/">
  <input type="url" name="url" required maxlength="2000" size="50" placeholder="https://example.com/long/path">
  <button>短くする</button>
</form>
<p>${message}</p>`;

function send(response, status, body, headers = {}) {
  response.writeHead(status, { "content-type": "text/html; charset=utf-8", ...headers });
  response.end(body);
}

async function readBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 10_000) throw new Error("本文が大きすぎます");
  }
  return body;
}

async function createLink(request, response) {
  const input = new URLSearchParams(await readBody(request)).get("url") || "";
  const target = URL.canParse(input) ? new URL(input) : null;
  if (!target || !["http:", "https:"].includes(target.protocol)) {
    return send(response, 400, page("http か https の URL を入力してください"));
  }
  // 同じコードが既にあれば作り直す
  let code;
  do {
    code = randomBytes(4).toString("base64url");
  } while (!(await redis.set(`link:${code}`, target.href, { NX: true })));

  send(response, 201, page(`作成しました: <a href="/${code}">/${code}</a>`));
}

async function route(request, response) {
  const { pathname } = new URL(request.url, "http://localhost");

  if (pathname === "/healthz") {
    await redis.ping();
    return send(response, 200, "ok");
  }
  if (pathname === "/") {
    if (!authorized(request)) {
      return send(response, 401, "認証が必要です", { "www-authenticate": 'Basic realm="shortlink"' });
    }
    if (request.method === "POST") return createLink(request, response);
    return send(response, 200, page());
  }

  const code = pathname.slice(1);
  const target = /^[\w-]{6}$/.test(code) ? await redis.get(`link:${code}`) : null;
  if (!target) return send(response, 404, "見つかりません");
  await redis.incr(`hits:${code}`);
  send(response, 302, "", { location: target });
}

const server = createServer((request, response) => {
  route(request, response).catch((error) => {
    console.error(error.message);
    if (!response.headersSent) send(response, 500, "エラーが発生しました");
  });
});
server.listen(port, "0.0.0.0", () => console.log(`Listening on port ${port}`));

process.once("SIGTERM", () => {
  server.close(() => redis.quit().then(() => process.exit(0)));
  setTimeout(() => process.exit(0), 10_000).unref();
});
