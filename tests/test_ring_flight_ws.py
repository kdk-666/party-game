"""Run through the real room WebSockets, registry, scoreboard and lobby."""
from fastapi.testclient import TestClient

import server.main as main
from games.ring_flight.game import RingFlight, GATES
from server.games.registry import GAME_REGISTRY


def until(socket, kind):
    while True:
        event = socket.receive_json()
        if event["type"] == kind:
            return event["data"]


def test_selected_flight_via_existing_room(monkeypatch):
    monkeypatch.setenv("PARTY_TEST_MODE","1")
    for name in ("LAST_GAME_RESULT_SECONDS","INTERMISSION_SECONDS","FINAL_SECONDS"):
        monkeypatch.setattr(main,name,0)
    # Start on final approach so this transport test takes less than a second.
    original = RingFlight.run
    async def final_approach(game):
        for pilot in game.pilots.values():
            pilot.s=GATES[-1]-3
            pilot.roll=None
            pilot.next=len(GATES)
        return await original(game)
    monkeypatch.setattr(RingFlight,"run",final_approach)
    with TestClient(main.app) as client, client.websocket_connect("/ws/host") as host, client.websocket_connect("/ws/player") as player:
        player.send_json({"type":"join","data":{"name":"pilot"}})
        until(player,"join_ok")
        host.send_json({"type":"start","data":{"game_id":"ring_flight","virtual_count":3}})
        info=until(player,"round_start")
        assert len(info["game_data"]["rings"])==42
        player.send_json({"type":"ready","data":{"token":info["token"]}})
        assert until(host,"flight_over")["scores"]==until(player,"round_result")["scores"]
        until(host,"match_over")
        until(player,"return_lobby")
    assert "ring_flight" in GAME_REGISTRY
