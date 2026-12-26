// URL が応答するか調べるジョブ。DB なし、依存パッケージなし。
// 1 件でも失敗したら終了コード 1。

const urls = (process.env.TARGET_URLS || "https://example.com")
  .split(",")
  .map((url) => url.trim())
  .filter(Boolean);
const timeoutMs = Number(process.env.TIMEOUT_MS || 10_000);
const webhookUrl = process.env.WEBHOOK_URL;

async function check(url) {
  const startedAt = Date.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    await response.body?.cancel();
    const detail = `HTTP ${response.status} (${Date.now() - startedAt}ms)`;
    return { url, ok: response.ok, detail };
  } catch (error) {
    return { url, ok: false, detail: error.cause?.message || error.message };
  }
}

// Slack は text、Discord は content を読む
async function notify(message) {
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: message, content: message }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

const results = await Promise.all(urls.map(check));
for (const result of results) {
  console.log(`${result.ok ? "OK" : "NG"} ${result.url} ${result.detail}`);
}

const failures = results.filter((result) => !result.ok);
if (failures.length > 0) {
  console.error(`${results.length} 件中 ${failures.length} 件が失敗しました`);
  process.exitCode = 1;

  if (webhookUrl) {
    const lines = failures.map((failure) => `${failure.url} ${failure.detail}`);
    await notify(`URL 監視で失敗:\n${lines.join("\n")}`).catch((error) =>
      console.error("通知の送信に失敗:", error.message),
    );
  }
}
