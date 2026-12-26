# コーヒーショップ (複数言語のサンプルシステム)

注文を受け、確認メールを送り、在庫と売上を定時ジョブで見る小さな EC です。

```
ブラウザ ─ ルート ─┬─ /       web      (HTML + JavaScript / nginx)
                   ├─ /api    api      (Go) ──→ shipping (Rust, 内部のみ)
                   └─ /admin  admin    (PHP) ←─ 共有ボリューム
                                                     ↑
api ─→ Redis ─→ worker (Python) ─→ Mailpit     report-job (Java, 毎日)
                                       ↑
                                  stock-job (Ruby, 1時間ごと)
api / worker / admin / 各ジョブ ─→ PostgreSQL
```

## 使っている Launchs の機能

| 機能 | 使っている場所 |
|---|---|
| パスで振り分けるルート | web、api、admin |
| サービス (内部通信) | api → shipping、DB、Redis、SMTP |
| HTTP ポートのないワークロード | worker |
| 共有ボリューム | report-job が書き、admin が読む |
| 定時ジョブ | report-job、stock-job |
| テンプレート | PostgreSQL、Redis、Mailpit |

## Launchs へのデプロイ

同じプロジェクトに、上から順に作ります。`〈…〉` は各ワークロードの「内部の接続先」に置き換えます。

1. テンプレートで PostgreSQL、Redis、Mailpit を追加します。Mailpit は SMTP (1025) をサービスで呼べるようにします。
2. 共有ボリューム (「複数で一緒に使う」) を作ります。
3. GitHub から次のワークロードを追加します。フォルダは `shop/〈名前〉`、組み立て方は Dockerfile です。

| 名前 | HTTP ポート | 環境変数 | マウント |
|---|---|---|---|
| shipping | 8080 (公開しない) | なし | |
| api | 8080 | `DATABASE_URL`、`REDIS_URL`、`SHIPPING_URL=http://〈shipping〉:8080` | |
| web | 8080 | なし | |
| admin | 8080 | `DATABASE_URL`、`ADMIN_PASSWORD` | 共有ボリュームを `/data` |
| worker | なし | `DATABASE_URL`、`REDIS_URL`、`SMTP_HOST=〈mailpit〉` | |

4. ルートを 1 つ作り、`/` を web、`/api` を api、`/admin` を admin に向けます。
5. ジョブを作ります。

| フォルダ | コマンド | 予定 | 環境変数 | マウント |
|---|---|---|---|---|
| report-job | `job-sales-report` | 毎日 | `DATABASE_URL` | 共有ボリュームを `/data` |
| stock-job | `job-stock-alert` | 1時間ごと | `DATABASE_URL`、`SMTP_HOST=〈mailpit〉` | |

テーブルは api が起動時に作るので、ジョブは api の後に動かします。
`DATABASE_URL` は `postgres://ユーザー:パスワード@〈postgres〉:5432/DB名` の形です。

任意の環境変数: `MAIL_FROM`、`ALERT_MAIL_TO`、`STOCK_THRESHOLD` (既定 10)、`REPORT_DATE` (作り直す日)、`SMTP_PORT` (既定 1025)。

## 手元で動かす

Docker Desktop を起動して、`shop` フォルダで実行します。

```powershell
docker compose up --build
```

- ショップ: http://localhost:8080
- 管理画面: http://localhost:8080/admin (ユーザー `admin`、パスワードは `compose.yaml` の値)
- 届いたメール: http://localhost:8025

ジョブの実行:

```powershell
docker compose run --rm stock-job
```

```powershell
docker compose run --rm report-job
```

`report-job` は前日分を作ります。当日の注文で試すときは `-e REPORT_DATE=YYYY-MM-DD` を付けます。

## サンプルとして省いていること

- 決済、会員登録はありません。
- 注文 API に回数制限がありません。実際のメール送信サービスにつなぐと、第三者のアドレスに送らせることができるので、Mailpit で使ってください。
- テーブル定義の変更 (マイグレーション) の仕組みはありません。
