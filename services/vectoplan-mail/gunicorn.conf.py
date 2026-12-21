bind = "0.0.0.0:5000"
workers = 1
threads = 6
timeout = 90


def post_worker_init(worker):
    # One SMTP listener per service instance, independent of HTTP requests.
    from services.inbound import controller
    worker.mail_receiver = controller(worker.wsgi)
    worker.mail_receiver.start()


def worker_exit(server, worker):
    if hasattr(worker, "mail_receiver"):
        worker.mail_receiver.stop()
