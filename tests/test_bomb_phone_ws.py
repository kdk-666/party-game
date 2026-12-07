import time
from fastapi import FastAPI
from fastapi.testclient import TestClient
import server.main as main
from server.remote_pairing import router
from games.bomb_friend.game import BombGame

def wait(fn):
    end=time.monotonic()+2
    while time.monotonic()<end:
        if fn():return
        time.sleep(.01)
    assert fn()

def test_pair_move_throw_disconnect_stops(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT','1');app=FastAPI();app.include_router(router);app.add_api_websocket_route('/ws/player',main.ws_player)
    async def broadcast(_):pass
    with TestClient(app) as c,c.websocket_connect('/ws/player') as player:
        player.send_json({'type':'join','data':{'name':'가람'}});key=player.receive_json()['data']['remote_bind_key']
        g=BombGame(['가람','나래'],broadcast);g.running=True;g.phase='playing';monkeypatch.setattr(main,'game',g)
        with c.websocket_connect('/ws/remote-display') as display:
            code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
            display.send_json({'type':'set_game','game':'bomb_friend'})
            with c.websocket_connect('/ws/remote-controller') as phone:
                phone.send_json({'type':'pair','code':code});assert phone.receive_json()['type']=='pair_ok';assert display.receive_json()['type']=='controller_connected';assert phone.receive_json()['data']['game']=='bomb_friend'
                c.portal.call(main.to_everyone,{'type':'round_start','data':{'game_id':'bomb_friend'}})
                c.portal.call(main.to_everyone,{'type':'bomb_state','data':g.world.snapshot()})
                def next_status():
                    while True:
                        msg=phone.receive_json()
                        if msg['type']=='bomb_status':return msg['data']
                assert next_status()=={'alive':True,'carrying':False,'can_throw':False}
                phone.send_json({'type':'move','x':.7,'y':-.2});wait(lambda:g.world.players['가람']['input'][:2]==(.7,-.2))
                assert g.world.players['나래']['input'][:2]==(0,0)
                g.world.bomb.update(mode='held',holder='가람')
                c.portal.call(main.to_everyone,{'type':'bomb_state','data':g.world.snapshot()})
                assert next_status()=={'alive':True,'carrying':True,'can_throw':True,'hold_seconds':5}
                phone.send_json({'type':'jump'});wait(lambda:g.world.bomb['mode']=='air')
                c.portal.call(main.to_everyone,{'type':'bomb_state','data':g.world.snapshot()})
                assert next_status()['can_throw'] is False
            assert display.receive_json()['type']=='controller_disconnected';wait(lambda:g.world.players['가람']['input'][:2]==(0,0))
