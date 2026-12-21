"""Private SMTP endpoint behind the operator's inbound mail gateway. No relay."""
import asyncio

from aiosmtpd.controller import Controller
from services.mailbox import MAX_BYTES, incoming
from services.transport import lookup


class Receiver:
    def __init__(self, app):
        self.app = app

    def accepts(self, address):
        with self.app.app_context():
            return lookup(address) is not None

    async def handle_RCPT(self, server, session, envelope, address, rcpt_options):
        if not await asyncio.to_thread(self.accepts, address):
            return "550 5.1.1 Unknown project mailbox"
        envelope.rcpt_tos.append(address)
        return "250 OK"

    def receive(self, recipients, raw):
        with self.app.app_context():
            for address in set(recipients):
                box = lookup(address)
                if not box:
                    return "550 5.1.1 Unknown project mailbox"
                try:
                    incoming(box, raw)
                except ValueError:
                    return "550 5.6.0 Invalid message"
            return "250 OK"

    async def handle_DATA(self, server, session, envelope):
        return await asyncio.to_thread(self.receive, envelope.rcpt_tos, envelope.original_content)


def controller(app):
    return Controller(Receiver(app), hostname="0.0.0.0", port=8025, data_size_limit=MAX_BYTES)
