import { runJob } from "./run-job.js";

// 今日（日本時間）の件数を記録する。同じ日に何回動かしても上書きになる。
await runJob("report", async (pool) => {
  const { rows } = await pool.query(`
    INSERT INTO daily_reports (report_date, open_count, done_count)
    SELECT (now() AT TIME ZONE 'Asia/Tokyo')::date,
           count(*) FILTER (WHERE done_at IS NULL),
           count(*) FILTER (WHERE done_at IS NOT NULL)
    FROM todos
    ON CONFLICT (report_date) DO UPDATE
      SET open_count = EXCLUDED.open_count,
          done_count = EXCLUDED.done_count,
          created_at = now()
    RETURNING open_count, done_count
  `);
  console.log(`未完了 ${rows[0].open_count} 件 / 完了 ${rows[0].done_count} 件`);
});
