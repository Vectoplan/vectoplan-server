FROM node:22-bookworm-slim AS node
FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OPENBLAS_NUM_THREADS=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=cad_source automatic_plan.js drafting.js ./cad/
COPY --from=cad_source js/studio_floor.js js/assembly-bindings.js ./cad/js/
COPY --from=cad_source vendor/polygon-clipping-0.15.7.* ./cad/vendor/
COPY . .
USER 65534:65534
HEALTHCHECK --interval=20s --timeout=5s --start-period=10s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5000/health/ready',timeout=3)"
CMD ["gunicorn","--no-control-socket","--bind","0.0.0.0:5000","--workers","2","--timeout","55","app:app"]
