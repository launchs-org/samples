# Launchs サンプル

[Launchs](https://launchs-org.github.io/docs/) で動かすサンプルです。

| フォルダ | 内容 | 必要なもの |
|---|---|---|
| [url-check-job](url-check-job/) | URL が応答するか調べるジョブ。まず試すならこれ | なし |
| [todo-app](todo-app/) | TODO の Web アプリと、定時ジョブ 2 つ | PostgreSQL（テンプレート） |
| [shop](shop/) | 複数言語の EC システム（Go、Rust、JavaScript、Python、PHP、Java、Ruby） | PostgreSQL、Redis、Mailpit、共有ボリューム |
| [railpack](railpack/) | 小さな 3 つ（Go、Node.js、Python）。Railpack でも Dockerfile でも動かせる | なし〜PostgreSQL、Redis |

GitHub から追加する場合、選べるのは**書き込み権限のある公開リポジトリ**だけです。このフォルダを公開リポジトリに push して、ウィザードの「アプリのフォルダ」で各フォルダを選びます。秘密の値はリポジトリに入れないでください。

## url-check-job

1. 「GitHub につなぐ」から追加し、フォルダは `url-check-job`、組み立て方は Dockerfile を選びます。
2. 環境変数を入れます。
3. 起動の方法で「ジョブ」を選び、コマンドは `job-url-check`、予定は「1時間ごと」などにします。
4. 「今すぐ動かす」で実行し、ログを確認します。

| 環境変数 | 既定値 | 意味 |
|---|---|---|
| `TARGET_URLS` | `https://example.com` | 調べる URL（カンマ区切り） |
| `TIMEOUT_MS` | `10000` | 1 件あたりの待ち時間 |
| `WEBHOOK_URL` | なし | 失敗したときの通知先（Slack / Discord の Incoming Webhook） |

## todo-app

### 1. DB を作る

テンプレートから PostgreSQL を追加し、生成されたパスワードと「内部の接続先」を控えます。

### 2. Web アプリを追加する

フォルダは `todo-app`、組み立て方は Dockerfile、HTTP ポートは `8080` です。

| 環境変数 | 必須 | 意味 |
|---|---|---|
| `DATABASE_URL` | はい | `postgres://ユーザー:パスワード@内部の接続先:5432/DB名`（記号を含むパスワードは URL エンコードする） |
| `PORT` | いいえ | 待ち受けポート（既定 `8080`） |
| `RETENTION_DAYS` | いいえ | `job-cleanup` が残す日数（既定 `7`） |
| `JOB_TIMEOUT_MS` | いいえ | ジョブを自分で打ち切る時間（既定 5 分） |

公開 URL は、知っている人なら誰でも開けて書き込めます。このサンプルに認証はありません。

### 3. ジョブを作る

Web アプリと同じ spec を使い、コマンドだけ変えます。

| 名前 | コマンド | 予定の例 | 内容 |
|---|---|---|---|
| report | `job-report` | 毎日 | 今日の未完了・完了の件数を記録する（画面に出る） |
| cleanup | `job-cleanup` | 毎週 | 古い完了済み TODO を消す |

### 手元で動かす

Docker Desktop を起動して、`todo-app` フォルダで実行します。

```powershell
docker compose up --build
```

http://localhost:8080 を開きます。ジョブは別の端末から実行します。

```powershell
docker compose run --rm web job-report
```

## ジョブを書くときの注意

- 失敗してもやり直されません。次の回で追いつける処理にします。
- 1 回は 1 時間で打ち切られます。
- 前回がまだ動いていると、その回は飛ばされます。
- 何回動かしても結果が壊れないようにします（「今すぐ動かす」で重ねて実行できるため）。
- 予定の時刻は日本時間ですが、コンテナ内の時刻は UTC のことがあります。日付は `Asia/Tokyo` を指定して扱います。
- 専用ボリュームは使えません（共有ボリュームは使えます）。

## 実機で未確認のこと

ドキュメントに書かれていないため、次の 2 点は Launchs 上で確かめてください。

- ジョブが spec の環境変数（`DATABASE_URL` など）を引き継ぐか
- ジョブのコマンド欄の書き方（このサンプルは引数なしの 1 語にしています）
