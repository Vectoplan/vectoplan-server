#!/bin/sh
set -eu
exec gunicorn --bind 0.0.0.0:5000 --workers 1 --threads 6 --timeout 120 wsgi:app
