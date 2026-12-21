"""Minimal formatting for the editor. Only structural tags, no client attributes."""
from email import policy
from email.parser import BytesParser
from html import escape
from html.parser import HTMLParser


class Formatting(HTMLParser):
    allowed = {"b", "strong", "i", "em", "u", "s", "p", "div", "ul", "ol", "li", "br"}

    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in self.allowed:
            self.parts.append(f"<{tag}>")

    def handle_endtag(self, tag):
        if tag in self.allowed and tag != "br":
            self.parts.append(f"</{tag}>")

    def handle_data(self, data):
        self.parts.append(escape(data))


def formatted(value):
    if not isinstance(value, str) or len(value) > 400000 or "\x00" in value:
        raise ValueError("Formatierte Nachricht zu groß oder ungültig.")
    parser = Formatting()
    parser.feed(value)
    parser.close()
    return "".join(parser.parts)


def details(entry):
    """Visible headers are display data only. Project routing uses envelope recipients."""
    result = dict(to=entry.recipient, cc="", html="", important=False, attachments=[])
    try:
        msg = BytesParser(policy=policy.default).parsebytes(entry.raw)
        result["to"] = str(msg.get("To") or entry.recipient)
        result["cc"] = str(msg.get("Cc") or "")
        result["important"] = str(msg.get("Importance", "")).lower() == "high"
        result["attachments"] = [part.get_filename() or "Anhang" for part in msg.iter_attachments()]
        if entry.direction == "out":
            part = msg.get_body(preferencelist=("html",))
            if part:
                result["html"] = formatted(part.get_content())
    except (ValueError, TypeError, RecursionError, IndexError, AttributeError, LookupError):
        # A malformed header must not prevent access to the saved plain text.
        pass
    return result
