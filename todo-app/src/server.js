import { createServer } from "node:http";
import { initDatabase, pool } from "./db.js";

const port = Number(process.env.PORT || 8080);
const maxBodyBytes = 10_000;

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function renderPage() {
  const todos = await pool.query(
    "SELECT id, title, done_at FROM todos ORDER BY done_at IS NOT NULL, id DESC LIMIT 100",
  );
  const reports = await pool.query(
    "SELECT to_char(report_date, 'YYYY-MM-DD') AS day, open_count, done_count FROM daily_reports ORDER BY report_date DESC LIMIT 7",
  );

  const todoItems = todos.rows
    .map((todo) => {
      const title = escapeHtml(todo.title);
      if (todo.done_at) return `<li><s>${title}</s></li>`;
      return `<li><form method="post" action="/todos/${todo.id}/done">${title} <button>完了</button></form></li>`;
    })
    .join("");

  const reportRows = reports.rows
    .map((r) => `<tr><td>${r.day}</td><td>${r.open_count}</td><td>${r.done_count}</td></tr>`)
    .join("");

  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Launchs TODO サンプル</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 32rem; margin: 2rem auto; padding: 0 1rem; }
  td, th { border: 1px solid #ccc; padding: .25rem .75rem; }
  table { border-collapse: collapse; }
  li { margin: .25rem 0; }
</style>
</head>
<body>
<h1>TODO</h1>
<form method="post" action="/todos">
  <input name="title" required maxlength="200" placeholder="やること">
  <button>追加</button>
</form>
<ul>${todoItems || "<li>まだありません</li>"}</ul>
<h2>日次レポート（ジョブが作成）</h2>
<table>
  <tr><th>日付</th><th>未完了</th><th>完了</th></tr>
  ${reportRows || '<tr><td colspan="3">まだありません</td></tr>'}
</table>
</body>
</html>`;
}

async function readForm(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      throw Object.assign(new Error("本文が大きすぎます"), { status: 413 });
    }
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

function send(response, status, body, contentType = "text/plain; charset=utf-8") {
  response.writeHead(status, { "content-type": contentType });
  response.end(body);
}

function redirectHome(response) {
  response.writeHead(303, { location: "/" });
  response.end();
}

async function route(request, response) {
  const { pathname } = new URL(request.url, "http://localhost");

  if (request.method === "GET" && pathname === "/healthz") {
    await pool.query("SELECT 1");
    return send(response, 200, "ok");
  }

  if (request.method === "GET" && pathname === "/") {
    return send(response, 200, await renderPage(), "text/html; charset=utf-8");
  }

  if (request.method === "POST" && pathname === "/todos") {
    const title = (await readForm(request)).get("title")?.trim().slice(0, 200);
    if (title) await pool.query("INSERT INTO todos (title) VALUES ($1)", [title]);
    return redirectHome(response);
  }

  const doneMatch = pathname.match(/^\/todos\/(\d{1,9})\/done$/);
  if (request.method === "POST" && doneMatch) {
    await pool.query("UPDATE todos SET done_at = now() WHERE id = $1 AND done_at IS NULL", [
      Number(doneMatch[1]),
    ]);
    return redirectHome(response);
  }

  send(response, 404, "Not Found");
}

await initDatabase();

const server = createServer((request, response) => {
  route(request, response).catch((error) => {
    console.error(`${request.method} ${request.url} で失敗:`, error.message);
    if (!response.headersSent) send(response, error.status || 500, "エラーが発生しました");
  });
});

server.listen(port, "0.0.0.0", () => console.log(`Listening on port ${port}`));

// 再デプロイや停止のときは SIGTERM が届く
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => {
    console.log(`${signal} を受け取りました。終了します`);
    server.close(() => pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
