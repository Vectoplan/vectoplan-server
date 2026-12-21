FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --system --uid 10201 --create-home mailapp
COPY . .
USER mailapp
EXPOSE 5000 8025
CMD ["sh", "-ec", "python -m flask --app app init-db && exec gunicorn -c gunicorn.conf.py 'app:create_app()'"]
