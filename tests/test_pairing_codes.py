import pytest

from server.pairing import PairingCodes


def test_code_is_random_and_single_use():
    codes = PairingCodes()
    display = object()
    token = codes.issue(display)
    assert len(token) >= 32
    assert codes.consume(token) is display
    assert codes.consume(token) is None


def test_code_expires_at_deadline():
    now = [0.0]
    codes = PairingCodes(ttl=2, clock=lambda: now[0])
    token = codes.issue(object())
    now[0] = 2.0
    assert codes.consume(token) is None


def test_reissue_and_disconnect_invalidate_only_own_codes():
    codes = PairingCodes()
    first, second = object(), object()
    old = codes.issue(first)
    other = codes.issue(second)
    new = codes.issue(first)
    assert codes.consume(old) is None
    codes.invalidate(first)
    assert codes.consume(new) is None
    assert codes.consume(other) is second


def test_reject_invalid_values():
    codes = PairingCodes()
    assert codes.consume(None) is None
    assert codes.consume('missing') is None
    with pytest.raises(ValueError):
        PairingCodes(ttl=0)
