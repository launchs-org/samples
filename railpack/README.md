# 小さなサンプル 3 つ (Railpack でも Dockerfile でも動かせる)

「アプリのフォルダ」で各フォルダを指定し、追加ウィザードの「組み立て方」を選びます。

- **おまかせ (Railpack)**: Dockerfile は使わず、言語を自動で判定してビルドします。
- **Dockerfile を使う**: 各フォルダの `Dockerfile` でビルドします。

| フォルダ | 内容 | 言語の判定 | 起動コマンドの指定 | 環境変数 |
|---|---|---|---|---|
| [status-go](status-go/) | ステータスページ | `go.mod` | `railpack.json` | `TARGET_URLS` (任意、カンマ区切り) |
| [shortlink-node](shortlink-node/) | 短縮 URL | `package.json` | `package.json` の `start` | `REDIS_URL`、`CREATE_PASSWORD` (ユーザー名は `admin`) |
| [inquiry-flask](inquiry-flask/) | お問い合わせフォームと日次通知 | `requirements.txt` | `railpack.json` | `DATABASE_URL`、`ADMIN_PASSWORD` |

HTTP ポートはどれも `8080` を指定します。`PORT` を設定する場合は、同じ番号にしてください。

まず試すなら、追加のサービスが要らない `status-go` が手軽です。

## バージョンの指定

| 言語 | このサンプルの指定場所 |
|---|---|
| Go | `go.mod` の `go` 行 |
| Node.js | `package.json` の `engines.node` |
| Python | `.python-version` |

## inquiry-flask の通知ジョブ

Web アプリと同じ spec を使い、コマンドを `python digest.py`、予定を「毎日」にします。
`SMTP_HOST` (Mailpit など) が必要で、任意で `SMTP_PORT`、`MAIL_FROM`、`MAIL_TO` を設定できます。

Railpack で作ったイメージでは、ジョブから `python` が見つかるか、作業フォルダがアプリの場所になるかを確認していません。失敗する場合は、ログを見てコマンドを直してください。

## 確認の状況

Launchs は Railpack 0.45.0 でビルドします。このサンプルは、手元でも Launchs 上でもビルドしていません。起動コマンドと判定条件は [Railpack の公式ドキュメント](https://railpack.com/) に合わせています。
