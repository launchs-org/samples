"""注文の確認メールを送るワーカー。HTTP ポートを持たないワークロードとして動かす。"""

import os
import signal
import smtplib
import time
from email.message import EmailMessage

import psycopg
import redis

DATABASE_URL = os.environ["DATABASE_URL"]
REDIS_URL = os.environ["REDIS_URL"]
SMTP_HOST = os.environ["SMTP_HOST"]
SMTP_PORT = int(os.environ.get("SMTP_PORT", "1025"))
MAIL_FROM = os.environ.get("MAIL_FROM", "shop@example.com")

running = True


def stop(signum, frame):
    global running
    running = False


def send_confirmation(order_id, email, total):
    message = EmailMessage()
    message["From"] = MAIL_FROM
    message["To"] = email
    message["Subject"] = f"ご注文を受け付けました (注文番号 {order_id})"
    message.set_content(f"ご注文ありがとうございます。\n合計: {total}円\n")
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=10) as smtp:
        smtp.send_message(message)


def process_pending(connection):
    """未処理の注文を 1 件処理する。なければ False。

    行をロックしてから送るので、台数を増やしても同じ注文を同時に処理しない。
    送信後、確定前に落ちた場合はもう一度送る (取りこぼしより重複を選ぶ)。
    """
    with connection.transaction():
        row = connection.execute(
            "SELECT id, email, total FROM orders WHERE status = 'pending' "
            "ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED"
        ).fetchone()
        if row is None:
            return False
        order_id, email, total = row
        send_confirmation(order_id, email, total)
        connection.execute("UPDATE orders SET status = 'confirmed' WHERE id = %s", (order_id,))
    print(f"注文 {order_id} の確認メールを送りました", flush=True)
    return True


def main():
    signal.signal(signal.SIGTERM, stop)
    queue = redis.Redis.from_url(REDIS_URL, socket_timeout=10)
    print("ワーカーを開始しました", flush=True)

    while running:
        try:
            with psycopg.connect(DATABASE_URL, autocommit=True) as connection:
                while running:
                    while running and process_pending(connection):
                        pass
                    # キューは「すぐ起きる」ための合図。5 秒で時間切れになっても DB を見直す。
                    queue.brpop("orders", timeout=5)
        except Exception as error:  # DB、Redis、SMTP の一時的な失敗は待って再開する
            print(f"失敗したので 5 秒後に再開します: {error}", flush=True)
            time.sleep(5)

    print("ワーカーを終了します", flush=True)


if __name__ == "__main__":
    main()
