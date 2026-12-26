FROM python:3.13-slim
WORKDIR /app

# 依存を入れてから、コードをコピーする
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py digest.py ./

USER 1000
EXPOSE 8080
CMD ["sh", "-c", "exec gunicorn --bind 0.0.0.0:${PORT:-8080} main:app"]
