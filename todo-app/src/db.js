import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("環境変数 DATABASE_URL がありません");
  process.exit(1);
}

export const pool = new pg.Pool({
  connectionString: databaseUrl,
  connectionTimeoutMillis: 5000,
  max: 5,
});

// 待機中の接続が切れても、プロセスは落とさない
pool.on("error", (error) => console.error("DB 接続エラー:", error.message));

// DB がまだ起動中のことがあるので、つながるまで何回か試してからテーブルを作る
export async function initDatabase({ attempts = 30, waitMs = 2000 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS todos (
          id         SERIAL PRIMARY KEY,
          title      TEXT NOT NULL,
          done_at    TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS daily_reports (
          report_date DATE PRIMARY KEY,
          open_count  INTEGER NOT NULL,
          done_count  INTEGER NOT NULL,
          created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      return;
    } catch (error) {
      if (attempt >= attempts) throw error;
      console.log(`DB を待っています (${attempt}/${attempts}): ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}
