"""Run through the real room WebSockets, registry, scoreboard and lobby."""
import pytest
from fastapi.testclient import TestClient

import server.main as main
from games.ring_flight.game import RingFlight, GATES_BY_MAP, MAPS
from server.games.registry import GAME_REGISTRY


def until(socket, kind):
    while True:
        event = socket.receive_json()
        if event["type"] == kind:
            return event["data"]


@pytest.mark.parametrize('map_name', list(MAPS))
def test_selected_flight_via_existing_room(monkeypatch, map_name):
    monkeypatch.setenv("PARTY_TEST_MODE","1")
    for name in ("LAST_GAME_RESULT_SECONDS","INTERMISSION_SECONDS","FINAL_SECONDS"):
        monkeypatch.setattr(main,name,0)
    # Start on final approach so this transport test takes less than a second.
    original = RingFlight.run
    async def final_approach(game):
        for pilot in game.pilots.values():
            pilot.s=GATES_BY_MAP[game.map_name][-1]-3
            pilot.roll=None
            pilot.next=len(GATES_BY_MAP[game.map_name])
        return await original(game)
    monkeypatch.setattr(RingFlight,"run",final_approach)
    with TestClient(main.app) as client, client.websocket_connect("/ws/host") as host, client.websocket_connect("/ws/player") as player:
        player.send_json({"type":"join","data":{"name":"pilot"}})
        until(player,"join_ok")
        host.send_json({"type":"start","data":{"game_id":"ring_flight","map_name":map_name,"virtual_count":3}})
        info=until(player,"round_start")
        assert len(info["game_data"]["rings"])==42
        assert info['game_data']['map_name']==map_name and info['game_data']['theme']==MAPS[map_name]
        player.send_json({"type":"ready","data":{"token":info["token"]}})
        assert until(host,"flight_over")["scores"]==until(player,"round_result")["scores"]
        until(host,"match_over")
        until(player,"return_lobby")
    assert "ring_flight" in GAME_REGISTRY


@pytest.mark.parametrize('map_name', ['눈꽃 산맥','비구름 계곡'])
def test_two_players_receive_identical_selected_course(monkeypatch, map_name):
    monkeypatch.setenv('PARTY_TEST_MODE','1')
    for name in ('LAST_GAME_RESULT_SECONDS','INTERMISSION_SECONDS','FINAL_SECONDS'):
        monkeypatch.setattr(main,name,0)
    original=RingFlight.run
    async def final_approach(game):
        for pilot in game.pilots.values():
            pilot.s=GATES_BY_MAP[game.map_name][-1]-3
            pilot.roll=None;pilot.next=len(GATES_BY_MAP[game.map_name])
        return await original(game)
    monkeypatch.setattr(RingFlight,'run',final_approach)
    with TestClient(main.app) as client, client.websocket_connect('/ws/host') as host, client.websocket_connect('/ws/player') as a, client.websocket_connect('/ws/player') as b:
        a.send_json({'type':'join','data':{'name':'가람'}});until(a,'join_ok')
        b.send_json({'type':'join','data':{'name':'나래'}});until(b,'join_ok')
        host.send_json({'type':'start','data':{'game_id':'ring_flight','map_name':map_name}})
        first,second=until(a,'round_start'),until(b,'round_start')
        assert first['game_data']==second['game_data']
        assert first['game_data']['map_name']==map_name and first['game_data']['theme']==MAPS[map_name]
        for player,info in [(a,first),(b,second)]: player.send_json({'type':'ready','data':{'token':info['token']}})
        assert until(a,'round_result')['scores']==until(b,'round_result')['scores']
        until(a,'return_lobby');until(b,'return_lobby')
