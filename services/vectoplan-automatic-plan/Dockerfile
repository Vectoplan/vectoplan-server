FROM python:3.12-slim
WORKDIR /opt/vectoplan/vectoplan-automatic-plan
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
USER 65534:65534
EXPOSE 5000
HEALTHCHECK --interval=20s --timeout=4s --start-period=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/health/ready',timeout=2)"
CMD ["gunicorn","--bind","0.0.0.0:5000","--workers","2","--threads","2","--timeout","35","wsgi:app"]
