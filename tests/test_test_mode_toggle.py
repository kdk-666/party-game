"""호스트 화면의 '테스트 모드' 버튼: 서버가 켜져 있는 동안 테스트 모드를 켜고 끌 수 있다."""
from starlette.testclient import TestClient

from server import main


def lobby_mode(host):
    while True:
        msg = host.receive_json()
        if msg["type"] == "lobby":
            return msg["data"]["test_mode"]


def test_host_can_toggle_test_mode(monkeypatch):
    monkeypatch.delenv("PARTY_TEST_MODE", raising=False)
    monkeypatch.setattr(main, "test_mode_override", None)
    with TestClient(main.app) as client, client.websocket_connect("/ws/host") as host:
        assert lobby_mode(host) is False
        host.send_json({"type": "set_test_mode", "data": {"enabled": True}})
        assert lobby_mode(host) is True
        host.send_json({"type": "set_test_mode", "data": {"enabled": "yes"}})       # 잘못된 값은 무시
        host.send_json({"type": "set_test_mode", "data": {"enabled": False}})
        assert lobby_mode(host) is False


def test_env_still_sets_initial_value(monkeypatch):
    monkeypatch.setenv("PARTY_TEST_MODE", "1")
    monkeypatch.setattr(main, "test_mode_override", None)
    assert main.test_mode_enabled() is True
