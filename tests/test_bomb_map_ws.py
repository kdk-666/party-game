import pytest
from fastapi.testclient import TestClient
import server.main as main
from games.bomb_friend.game import BombGame
from games.bomb_friend.maps import MAPS
from games.bomb_friend.manifest import GAME_INFO

def until(ws,kind):
    while True:
        m=ws.receive_json()
        if m['type']==kind:return m.get('data',{})

@pytest.mark.parametrize('map_name',list(MAPS))
def test_test_mode_host_selects_map_for_every_player(monkeypatch,map_name):
    monkeypatch.setenv('PARTY_TEST_MODE','1');monkeypatch.setattr(main,'GAME_REGISTRY',{'bomb_friend':GAME_INFO})
    for n in ('LAST_GAME_RESULT_SECONDS','INTERMISSION_SECONDS','FINAL_SECONDS'):monkeypatch.setattr(main,n,0)
    async def quick_run(game):
        await game.broadcast({'type':'bomb_state','data':game.world.snapshot()})
        return {'scores':{n:1000 for n in game.names},'winners':list(game.names)}
    monkeypatch.setattr(BombGame,'run',quick_run)
    with TestClient(main.app) as c, c.websocket_connect('/ws/host') as host, c.websocket_connect('/ws/player') as a, c.websocket_connect('/ws/player') as b:
        for ws,n in ((a,'가'),(b,'나')):ws.send_json({'type':'join','data':{'name':n}});until(ws,'join_ok')
        host.send_json({'type':'start','data':{'game_id':'bomb_friend','map_name':map_name}})
        info_a=until(a,'round_start');info_b=until(b,'round_start')
        for ws,info in ((a,info_a),(b,info_b)):ws.send_json({'type':'ready','data':{'token':info['token']}})
        assert until(a,'bomb_state')['map_name']==map_name
        assert until(b,'bomb_state')['map_name']==map_name
        until(host,'match_over')

def test_map_selection_rejected_outside_test_mode(monkeypatch):
    monkeypatch.delenv('PARTY_TEST_MODE',raising=False);monkeypatch.setattr(main,'GAME_REGISTRY',{'bomb_friend':GAME_INFO})
    with TestClient(main.app) as c, c.websocket_connect('/ws/host') as host, c.websocket_connect('/ws/player') as a:
        a.send_json({'type':'join','data':{'name':'가'}});until(a,'join_ok')
        host.send_json({'type':'start','data':{'game_id':'bomb_friend','map_name':next(iter(MAPS))}})
        assert '테스트 모드' in until(host,'start_error')['message']
