FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 VISUALIZATION_STORAGE=/data
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home --system --uid 10501 render && mkdir /data && chown render /data
COPY . .
USER render
ENTRYPOINT ["sh","entrypoint.sh"]
