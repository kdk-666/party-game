import shutil

import pytest
import server.main as main


def test_registered_player_ui_assets_and_lightweight_host():
    host = main.host_page().body.decode("utf-8")
    player = main.player_page().body.decode("utf-8")
    assert '/game-assets/' not in host
    assert '/static/host-monitor.js' in host
    assert '/static/host-lobby.js' in host
    assert 'setupGameRouter(' not in host
    assert '/static/audio-manager.js' not in host
    assert '/static/game-roulette.js' not in host
    assert '/game-assets/red_light/player.js' in player
    assert player.index('/game-assets/red_light/result.js') < player.index('/game-assets/red_light/player.js')
    assert '/game-assets/red_light/result.css' in player
    assert '/game-assets/red_light/arena.css' in player
    assert player.index('/game-assets/red_light/arena.js') < player.index('/game-assets/red_light/player.js')
    assert '/game-assets/color_hunt/colorhunt.js' in player
    assert '<!-- GAME_ASSETS -->' not in host
    assert '<!-- GAME_ASSETS -->' not in player


def test_host_monitor_keeps_lobby_and_progress():
    host = main.host_page().body.decode("utf-8")
    for id_ in ('host-waiting', 'qr', 'start', 'test-toggle', 'host-game',
                'monitor-game-title', 'monitor-ready-count', 'monitor-rows', 'host-back'):
        assert f'id="{id_}"' in host
    assert 'id="game-guide"' not in host


def test_new_registered_game_ui_is_added_without_html_edits(tmp_path, monkeypatch):
    games = tmp_path / 'games'
    shutil.copytree(main.GAMES, games)
    client = games / 'example' / 'client'
    client.mkdir(parents=True)
    (client / 'player.js').write_text('function setupExample() {}', encoding='utf-8')
    example = {'ui': {'player': {'script': 'player.js', 'setup': 'setupExample'}}}
    monkeypatch.setattr(main, 'GAMES', games)
    monkeypatch.setattr(main, 'GAME_REGISTRY', {**main.GAME_REGISTRY, 'example': example})
    html = main.player_page().body.decode('utf-8')
    assert '/game-assets/example/player.js' in html
    assert 'data-game-ui="example"' in html
    assert '/game-assets/example/' not in main.host_page().body.decode('utf-8')


def test_client_mount_does_not_expose_server_file():
    route = next(r for r in main.app.routes if r.path == '/game-assets/color_hunt')
    assert route.app.lookup_path('colorhunt.js')[0]
    assert route.app.lookup_path('../game.py')[0] == ''


def test_rejects_unsafe_game_id(monkeypatch):
    monkeypatch.setattr(main, 'GAME_REGISTRY', {'../bad': {}})
    with pytest.raises(ValueError):
        main.host_page()


def test_rejects_unsafe_shared_script(monkeypatch):
    bad = {'ui': {'scripts': ['../secret.js'], 'host': {'script': 'host.js', 'setup': 'setupBad'}}}
    monkeypatch.setattr(main, 'GAME_REGISTRY', {'red_light': bad})
    with pytest.raises(ValueError):
        main.host_page()


def test_rejects_unsafe_client_script(monkeypatch):
    bad = {'ui': {'host': {'script': '../game.py', 'setup': 'setupBad'}}}
    monkeypatch.setattr(main, 'GAME_REGISTRY', {'bad': bad})
    with pytest.raises(ValueError):
        main.host_page()
