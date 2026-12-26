import { initDatabase, pool } from "../src/db.js";

// ジョブ共通の枠。成功は終了コード 0、失敗は 1。
// Launchs のジョブは失敗してもやり直さないので、次の回に動けば追いつく処理にする。
export async function runJob(name, task) {
  const startedAt = Date.now();
  const timeoutMs = Number(process.env.JOB_TIMEOUT_MS || 5 * 60 * 1000);

  // 固まったまま上限（1時間）まで残ると次の回が飛ぶので、自分で打ち切る
  setTimeout(() => {
    console.error(`[${name}] ${timeoutMs}ms を超えたので打ち切ります`);
    process.exit(1);
  }, timeoutMs).unref();

  console.log(`[${name}] 開始`);
  try {
    await initDatabase({ attempts: 5 });
    await task(pool);
    console.log(`[${name}] 成功 (${Date.now() - startedAt}ms)`);
  } catch (error) {
    console.error(`[${name}] 失敗:`, error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
