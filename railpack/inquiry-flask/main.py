"""お問い合わせフォーム。/admin で受付一覧を見る。"""

import hmac
import os

import psycopg
from flask import Flask, Response, redirect, render_template_string, request

DATABASE_URL = os.environ["DATABASE_URL"]
ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024


def connect():
    return psycopg.connect(DATABASE_URL, connect_timeout=5)


def init_database():
    with connect() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS inquiries (
              id         SERIAL PRIMARY KEY,
              name       TEXT NOT NULL,
              email      TEXT NOT NULL,
              body       TEXT NOT NULL,
              created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """
        )


FORM = """<!doctype html>
<html lang="ja"><meta charset="utf-8"><title>お問い合わせ</title>
<h1>お問い合わせ</h1>
{% if sent %}<p>受け付けました。</p>{% endif %}
<form method="post">
  <p><label>お名前 <input name="name" required maxlength="100"></label></p>
  <p><label>メール <input type="email" name="email" required maxlength="200"></label></p>
  <p><label>内容<br><textarea name="body" required maxlength="2000" rows="6" cols="40"></textarea></label></p>
  <button>送信</button>
</form>
"""

ADMIN = """<!doctype html>
<html lang="ja"><meta charset="utf-8"><title>受付一覧</title>
<h1>受付一覧</h1>
<table border="1">
  <tr><th>日時 (JST)</th><th>お名前</th><th>メール</th><th>内容</th></tr>
  {% for row in rows %}
  <tr>{% for value in row %}<td>{{ value }}</td>{% endfor %}</tr>
  {% endfor %}
</table>
"""


@app.get("/")
def form():
    return render_template_string(FORM, sent="sent" in request.args)


@app.post("/")
def submit():
    fields = [request.form.get(key, "").strip() for key in ("name", "email", "body")]
    limits = (100, 200, 2000)
    if not all(fields) or any(len(value) > limit for value, limit in zip(fields, limits)):
        return "入力内容を確かめてください", 400
    with connect() as connection:
        connection.execute("INSERT INTO inquiries (name, email, body) VALUES (%s, %s, %s)", fields)
    return redirect("/?sent=1", code=303)


@app.get("/admin")
def admin():
    auth = request.authorization
    if not (
        auth
        and auth.username == "admin"
        and hmac.compare_digest((auth.password or "").encode(), ADMIN_PASSWORD.encode())
    ):
        return Response("認証が必要です", 401, {"WWW-Authenticate": 'Basic realm="admin"'})
    with connect() as connection:
        rows = connection.execute(
            "SELECT to_char(created_at AT TIME ZONE 'Asia/Tokyo', 'MM/DD HH24:MI'), name, email, body "
            "FROM inquiries ORDER BY id DESC LIMIT 100"
        ).fetchall()
    return render_template_string(ADMIN, rows=rows)


@app.get("/healthz")
def healthz():
    with connect() as connection:
        connection.execute("SELECT 1")
    return "ok"


init_database()
