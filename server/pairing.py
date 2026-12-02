"""Short-lived, single-use pairing codes for the experimental controller flow.

This module does not itself authenticate or connect a WebSocket. Callers must
bind the returned display session to the controller and invalidate it on close.
"""
import secrets
import time


class PairingCodes:
    def __init__(self, ttl=120, clock=time.monotonic):
        if ttl <= 0:
            raise ValueError("ttl must be positive")
        self.ttl = ttl
        self.clock = clock
        self._codes = {}

    def issue(self, display_session):
        """Replace any previous code for this display and return a random code."""
        self.invalidate(display_session)
        self._purge()
        code = secrets.token_urlsafe(32)
        self._codes[code] = (display_session, self.clock() + self.ttl)
        return code

    def consume(self, code):
        """Return the associated session exactly once, or None for an invalid code."""
        if not isinstance(code, str):
            return None
        entry = self._codes.pop(code, None)
        if entry is None or self.clock() >= entry[1]:
            return None
        return entry[0]

    def invalidate(self, display_session):
        for code, (session, _) in list(self._codes.items()):
            if session is display_session:
                del self._codes[code]

    def _purge(self):
        now = self.clock()
        for code, (_, expiry) in list(self._codes.items()):
            if now >= expiry:
                del self._codes[code]
