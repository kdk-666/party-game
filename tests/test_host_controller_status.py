from fastapi import FastAPI
from fastapi.testclient import TestClient

from server import main
from server.remote_pairing import router


def make_app():
    app = FastAPI()
    app.include_router(router)
    app.add_api_websocket_route('/ws/host', main.ws_host)
    app.add_api_websocket_route('/ws/player', main.ws_player)
    return app


def query(host):
    host.send_json({'type': 'controller_status_query'})
    result = host.receive_json()
    assert result['type'] == 'controller_status'
    return result['data']


def test_host_status_pair_disconnect_resume_and_privacy(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.delenv('PARTY_TEST_MODE', raising=False)
    with TestClient(make_app()) as client, client.websocket_connect('/ws/host') as host:
        lobby = host.receive_json()['data']
        assert lobby['remote_controllers'] is True and lobby['controller_status'] == []
        with client.websocket_connect('/ws/player') as alice, client.websocket_connect('/ws/player') as bob:
            alice.send_json({'type': 'join', 'data': {'name': '민지'}})
            alice_key = alice.receive_json()['data']['remote_bind_key']
            host.receive_json()
            bob.send_json({'type': 'join', 'data': {'name': '나래'}})
            bob_key = bob.receive_json()['data']['remote_bind_key']
            lobby = host.receive_json()['data']
            assert lobby['controller_status'] == [{'name': '민지', 'connected': False}, {'name': '나래', 'connected': False}]
            assert alice_key not in str(lobby) and bob_key not in str(lobby)
            with client.websocket_connect('/ws/remote-display') as display:
                code = display.receive_json()['data']['code']
                display.send_json({'type': 'bind', 'key': alice_key})
                assert display.receive_json()['type'] == 'direct_bound'
                assert query(host) == [{'name': '민지', 'connected': False}, {'name': '나래', 'connected': False}]
                with client.websocket_connect('/ws/remote-controller') as phone:
                    phone.send_json({'type': 'pair', 'code': code})
                    token = phone.receive_json()['data']['resume_token']
                    assert display.receive_json()['type'] == 'controller_connected'
                    status = query(host)
                    assert status == [{'name': '민지', 'connected': True}, {'name': '나래', 'connected': False}]
                    assert code not in str(status) and token not in str(status)
                assert display.receive_json()['type'] == 'controller_disconnected'
                assert query(host)[0]['connected'] is False
                with client.websocket_connect('/ws/remote-controller') as resumed:
                    resumed.send_json({'type': 'resume', 'token': token})
                    assert resumed.receive_json()['type'] == 'pair_ok'
                    assert display.receive_json()['type'] == 'controller_connected'
                    assert query(host)[0]['connected'] is True
                assert display.receive_json()['type'] == 'controller_disconnected'
                assert query(host)[0]['connected'] is False


def test_phone_paired_before_laptop_binding_is_counted_after_binding(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    with TestClient(make_app()) as client, client.websocket_connect('/ws/host') as host:
        host.receive_json()
        with client.websocket_connect('/ws/player') as player:
            player.send_json({'type': 'join', 'data': {'name': '지우'}})
            key = player.receive_json()['data']['remote_bind_key']
            host.receive_json()
            with client.websocket_connect('/ws/remote-display') as display:
                code = display.receive_json()['data']['code']
                with client.websocket_connect('/ws/remote-controller') as phone:
                    phone.send_json({'type': 'pair', 'code': code})
                    assert phone.receive_json()['type'] == 'pair_ok'
                    assert display.receive_json()['type'] == 'controller_connected'
                    assert query(host) == [{'name': '지우', 'connected': False}]
                    display.send_json({'type': 'bind', 'key': key})
                    assert display.receive_json()['type'] == 'direct_bound'
                    assert phone.receive_json()['type'] == 'resume_token'
                    assert query(host) == [{'name': '지우', 'connected': True}]


def test_feature_flag_off_preserves_lobby_payload(monkeypatch):
    monkeypatch.delenv('PARTY_REMOTE_EXPERIMENT', raising=False)
    with TestClient(make_app()) as client, client.websocket_connect('/ws/host') as host:
        lobby = host.receive_json()['data']
        assert 'remote_controllers' not in lobby and 'controller_status' not in lobby
