import { runJob } from "./run-job.js";

// 完了してから RETENTION_DAYS 日より古い TODO を消す
await runJob("cleanup", async (pool) => {
  const retentionDays = Number(process.env.RETENTION_DAYS || 7);
  if (!Number.isInteger(retentionDays) || retentionDays < 0) {
    throw new Error("RETENTION_DAYS は 0 以上の整数にしてください");
  }
  const result = await pool.query(
    "DELETE FROM todos WHERE done_at < now() - make_interval(days => $1)",
    [retentionDays],
  );
  console.log(`${retentionDays} 日より前に完了した TODO を ${result.rowCount} 件削除しました`);
});
