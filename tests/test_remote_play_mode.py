from fastapi.testclient import TestClient

from server.main import app


def test_remote_play_only_enabled_by_flag(monkeypatch):
    with TestClient(app) as client:
        monkeypatch.delenv('PARTY_REMOTE_EXPERIMENT', raising=False)
        normal = client.get('/play').text
        assert 'window.REMOTE_CONTROLLER_MODE = true' not in normal
        assert '/static/remote-play.js' not in normal
        assert '/static/remote-connection-ui.js' not in normal
        monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
        remote = client.get('/play').text
        assert 'window.REMOTE_CONTROLLER_MODE = true' in remote
        assert '/static/remote-play.js' in remote
        assert remote.index('/static/remote-connection-ui.js') < remote.index('/static/remote-play.js')
