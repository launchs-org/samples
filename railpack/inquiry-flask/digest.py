"""直近 24 時間のお問い合わせ件数を担当者にメールする日次ジョブ。"""

import os
import smtplib
from email.message import EmailMessage

import psycopg


def main():
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=5) as connection:
        count = connection.execute(
            "SELECT count(*) FROM inquiries WHERE created_at > now() - interval '24 hours'"
        ).fetchone()[0]

    if count == 0:
        print("新しいお問い合わせはありません")
        return

    message = EmailMessage()
    message["From"] = os.environ.get("MAIL_FROM", "form@example.com")
    message["To"] = os.environ.get("MAIL_TO", "staff@example.com")
    message["Subject"] = f"お問い合わせが {count} 件あります"
    message.set_content("管理画面 (/admin) を確認してください。\n")
    with smtplib.SMTP(os.environ["SMTP_HOST"], int(os.environ.get("SMTP_PORT", "1025")), timeout=10) as smtp:
        smtp.send_message(message)
    print(f"{count} 件を通知しました")


if __name__ == "__main__":
    main()
