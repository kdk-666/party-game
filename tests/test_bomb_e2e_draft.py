from contextlib import ExitStack
import pytest
from games.bomb_friend.maps import MAPS
from fastapi.testclient import TestClient
import server.main as main
from games.bomb_friend import game as bomb
from games.bomb_friend.manifest import GAME_INFO

def until(ws,kind):
    while True:
        msg=ws.receive_json()
        if msg['type']==kind:return msg.get('data',{})

@pytest.mark.parametrize('map_name',list(MAPS))
def test_registered_game_four_players_server_winner_and_scores(monkeypatch,map_name):
    monkeypatch.setattr(main,'GAME_REGISTRY',{'bomb_friend':GAME_INFO})
    monkeypatch.setattr(main,'LAST_GAME_RESULT_SECONDS',0);monkeypatch.setattr(main,'INTERMISSION_SECONDS',0);monkeypatch.setattr(main,'FINAL_SECONDS',0)
    original_init=bomb.BombGame.__init__
    def init_map(self,names,broadcast,**kwargs):original_init(self,names,broadcast,map_name=map_name)
    monkeypatch.setattr(bomb.BombGame,'__init__',init_map)
    original=bomb.BombWorld.step
    def force_step(self,dt):
        original(self,dt)
        if self.phase=='playing' and self.elapsed>.2 and len(self.alive)>1 and (not self.dead or self.elapsed>max(self.dead.values())+.1):
            self.eliminate(next(n for n in self.names if n in self.alive))
    monkeypatch.setattr(bomb.BombWorld,'step',force_step)
    names=['가','나','다','라']
    with TestClient(main.app) as c, ExitStack() as stack:
        host=stack.enter_context(c.websocket_connect('/ws/host'))
        players=[stack.enter_context(c.websocket_connect('/ws/player')) for _ in names]
        for p,n in zip(players,names):p.send_json({'type':'join','data':{'name':n}});until(p,'join_ok')
        host.send_json({'type':'start','data':{}})
        tokens=[until(p,'round_start')['token'] for p in players]
        for p,t in zip(players,tokens):p.send_json({'type':'ready','data':{'token':t}})
        first=until(players[0],'bomb_state');assert set(first['players'])==set(names)
        assert first['phase']=='playing' and first['bomb']['mode']=='idle' and first['bomb']['x']==0 and first['bomb']['z']==0
        assert first['remaining']==15 and first['map_name']==map_name
        result=until(players[0],'bomb_over')
        assert result['winners']==['라'] and result['scores']=={'가':300,'나':500,'다':700,'라':1000}
        assert until(players[0],'match_over')['total_scores']==result['scores']
