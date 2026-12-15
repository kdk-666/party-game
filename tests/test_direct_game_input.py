import time
import asyncio
import base64
import io

from PIL import Image

from fastapi import FastAPI
from fastapi.testclient import TestClient

import server.main as main
from games.tilt_ball.game import TiltBall
from games.monster_escape.game import MonsterEscape, PARK_MAP
from games.ring_flight.game import RingFlight
from games.red_light.game import RedLight
from games.color_hunt.game import ColorHunt
from games.finger_shoot.game import FingerShoot
from server.remote_pairing import router


def test_controller_controls_only_paired_player_without_laptop_relay(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.setattr(main, 'game', None)
    app = FastAPI()
    app.include_router(router)
    app.add_api_websocket_route('/ws/player', main.ws_player)
    async def broadcast(_): pass
    with TestClient(app) as client:
        with client.websocket_connect('/ws/player') as player_a, client.websocket_connect('/ws/player') as player_b:
            player_a.send_json({'type': 'join', 'data': {'name': '가람'}})
            player_b.send_json({'type': 'join', 'data': {'name': '나래'}})
            key_a = player_a.receive_json()['data']['remote_bind_key']
            key_b = player_b.receive_json()['data']['remote_bind_key']
            game = TiltBall(['가람', '나래'], broadcast)
            game.running = True
            game.phase = 'race'
            monkeypatch.setattr(main, 'game', game)
            with client.websocket_connect('/ws/remote-display') as display_a, client.websocket_connect('/ws/remote-display') as display_b:
                code_a = display_a.receive_json()['data']['code']
                display_b.receive_json()
                display_a.send_json({'type': 'bind', 'key': key_a})
                display_b.send_json({'type': 'bind', 'key': key_b})
                assert display_a.receive_json()['type'] == 'direct_bound'
                assert display_b.receive_json()['type'] == 'direct_bound'
                with client.websocket_connect('/ws/remote-controller') as phone:
                    phone.send_json({'type': 'pair', 'code': code_a})
                    assert phone.receive_json()['type'] == 'pair_ok'
                    assert display_a.receive_json()['type'] == 'controller_connected'
                    phone.send_json({'type': 'tilt', 'x': 0.7, 'y': -0.4})
                    deadline = time.monotonic() + 2
                    while game.world.balls['가람'].tilt != (0.7, -0.4) and time.monotonic() < deadline:
                        time.sleep(0.01)
                    assert game.world.balls['가람'].tilt == (0.7, -0.4)
                    assert game.world.balls['나래'].tilt == (0.0, 0.0)
                assert display_a.receive_json()['type'] == 'controller_disconnected'
                assert game.world.balls['가람'].tilt == (0.0, 0.0)


def test_finger_phone_trigger_uses_only_fresh_paired_camera_aim(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.setattr(main, 'game', None)
    monkeypatch.setattr(main, 'preparation', None)
    app=FastAPI(); app.include_router(router); app.add_api_websocket_route('/ws/player',main.ws_player)
    async def broadcast(_): pass
    def until(predicate):
        deadline=time.monotonic()+2
        while not predicate() and time.monotonic()<deadline: time.sleep(.01)
        assert predicate()
    with TestClient(app) as client, client.websocket_connect('/ws/player') as a, client.websocket_connect('/ws/player') as b:
        a.send_json({'type':'join','data':{'name':'가람'}}); ka=a.receive_json()['data']['remote_bind_key']
        b.send_json({'type':'join','data':{'name':'나래'}}); kb=b.receive_json()['data']['remote_bind_key']
        game=FingerShoot(['가람','나래'],broadcast); game.running=True; game.phase='play'; game.time=1
        monkeypatch.setattr(main,'game',game)
        with client.websocket_connect('/ws/remote-display') as da, client.websocket_connect('/ws/remote-display') as db:
            ca=da.receive_json()['data']['code']; cb=db.receive_json()['data']['code']
            da.send_json({'type':'bind','key':ka}); assert da.receive_json()['type']=='direct_bound'
            db.send_json({'type':'bind','key':kb}); assert db.receive_json()['type']=='direct_bound'
            da.send_json({'type':'set_game','game':'finger_shoot'}); db.send_json({'type':'set_game','game':'finger_shoot'})
            with client.websocket_connect('/ws/remote-controller') as pa, client.websocket_connect('/ws/remote-controller') as pb:
                pa.send_json({'type':'pair','code':ca}); pb.send_json({'type':'pair','code':cb})
                assert pa.receive_json()['type']=='pair_ok'; assert pb.receive_json()['type']=='pair_ok'
                assert da.receive_json()['type']=='controller_connected'; assert db.receive_json()['type']=='controller_connected'
                assert pa.receive_json()['data']['game']=='finger_shoot'; assert pb.receive_json()['data']['game']=='finger_shoot'
                pa.send_json({'type':'fs_fire'}); time.sleep(.05)
                assert game.misses == {'가람':0,'나래':0}  # no camera aim
                a.send_json({'type':'fs_aim','data':{'angle':67}}); until(lambda: game.aims['가람']==67)
                pa.send_json({'type':'fs_fire'}); until(lambda: game.misses['가람']==1)
                assert game.events[-1]['angle']==67 and game.misses['나래']==0
                pa.send_json({'type':'fs_fire'}); time.sleep(.05); assert game.misses['가람']==1 # cooldown
                game.time+=1; game.aim_updated_at['가람']=time.monotonic()-2
                pa.send_json({'type':'fs_fire'}); time.sleep(.05); assert game.misses['가람']==1 # stale aim
                b.send_json({'type':'fs_aim','data':{'angle':120}}); until(lambda: game.aims['나래']==120)
                pb.send_json({'type':'fs_fire'}); until(lambda: game.misses['나래']==1)
                assert game.events[-1]['name']=='나래' and game.events[-1]['angle']==120
                da.send_json({'type':'set_game','game':'red_light'}); assert pa.receive_json()['data']['game']=='red_light'
                a.send_json({'type':'fs_aim','data':{'angle':80}}); until(lambda: game.aims['가람']==80)
                game.time+=1; pa.send_json({'type':'fs_fire'}); time.sleep(.05); assert game.misses['가람']==1


def test_color_round_does_not_wait_for_slow_laptop_broadcast(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.setattr(main, 'game', None)
    async def run():
        started=asyncio.Event(); release=asyncio.Event(); phone_received=asyncio.Event()
        async def slow_laptop(sockets, message):
            started.set(); await release.wait()
        async def send_phone(message, deadline=None):
            phone_received.set()
        monkeypatch.setattr(main, 'send_all', slow_laptop)
        monkeypatch.setattr(main, 'broadcast_color_event', send_phone)
        task=asyncio.create_task(main.to_everyone({'type':'ch_round','data':{}}))
        try:
            await asyncio.wait_for(started.wait(), 1)
            await asyncio.wait_for(phone_received.wait(), .25)
        finally:
            release.set(); await task
    asyncio.run(run())


def test_color_laptop_events_remain_ordered_when_phone_is_fast(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    async def run():
        first_started=asyncio.Event(); release=asyncio.Event(); phone_received=asyncio.Event(); order=[]
        game=ColorHunt(['가람'],None); game.round_deadline=time.monotonic()+25
        monkeypatch.setattr(main,'game',game)
        async def slow_laptop(sockets, msg):
            order.append(msg['type'])
            if msg['type']=='ch_round': first_started.set(); await release.wait()
        async def send_phone(msg, deadline=None):
            if msg['type']=='ch_submitted': phone_received.set()
        monkeypatch.setattr(main,'send_all',slow_laptop); monkeypatch.setattr(main,'broadcast_color_event',send_phone)
        first=asyncio.create_task(main.to_everyone({'type':'ch_round','data':{}}))
        await asyncio.wait_for(first_started.wait(),1)
        second=asyncio.create_task(main.to_everyone({'type':'ch_submitted','data':{}}))
        try:
            await asyncio.wait_for(phone_received.wait(),1)
            assert order == ['ch_round']
        finally:
            release.set(); await asyncio.gather(first,second)
        assert order == ['ch_round','ch_submitted']
    asyncio.run(run())


def test_color_mode_change_during_inflight_mode_send(monkeypatch):
    import server.remote_pairing as pairing
    async def run():
        owner=object(); started=asyncio.Event(); release=asyncio.Event(); sent=[]
        class Phone:
            async def send_json(self, msg):
                sent.append(msg['data']['game'])
                if len(sent)==1: started.set(); await release.wait()
        session=pairing.DisplaySession(socket=object(), owner=owner, controller=Phone(), owner_name='가람', game='red_light', color_delivery_ready=True)
        monkeypatch.setattr(pairing,'sessions',{session})
        task=asyncio.create_task(pairing.announce_current_game(session))
        await asyncio.wait_for(started.wait(),1)
        await pairing.prepare_color_mode('color_hunt',{owner})
        release.set(); await task
        assert sent == ['red_light','color_hunt']
    asyncio.run(run())


def test_color_mode_is_sent_by_server_without_laptop_iframe(monkeypatch):
    import server.remote_pairing as pairing
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.setattr(main, 'game', None)
    async def run():
        owner=object(); received=[]
        class Phone:
            async def send_json(self, message): received.append(message)
        async def photo(data): pass
        async def send_all(sockets, message): pass
        session=pairing.DisplaySession(socket=object(),owner=owner,controller=Phone(),photo_handler=photo,owner_name='가람',game='red_light',color_delivery_ready=True)
        monkeypatch.setattr(pairing,'sessions',{session})
        monkeypatch.setattr(main,'players',{owner:'가람'})
        monkeypatch.setattr(main,'send_all',send_all)
        await main.to_everyone({'type':'round_start','data':{'game_id':'color_hunt'}})
        assert session.game == 'color_hunt'
        assert received == [{'type':'game_mode','data':{'game':'color_hunt','name':'가람'}}]
    asyncio.run(run())


def test_color_photos_are_direct_scoped_and_round_validated(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.setattr(main, 'game', None)
    monkeypatch.setattr(main, 'preparation', None)
    app=FastAPI(); app.include_router(router); app.add_api_websocket_route('/ws/player', main.ws_player)
    def event(phone, kind):
        while True:
            msg=phone.receive_json()
            if msg['type']=='color_event' and msg['data']['type']==kind: return msg['data']['data']
    buf=io.BytesIO(); Image.new('RGB',(60,60),(210,47,47)).save(buf,'JPEG')
    image='data:image/jpeg;base64,'+base64.b64encode(buf.getvalue()).decode()
    with TestClient(app) as client, client.websocket_connect('/ws/player') as a, client.websocket_connect('/ws/player') as b:
        a.send_json({'type':'join','data':{'name':'가람'}}); ka=a.receive_json()['data']['remote_bind_key']
        b.send_json({'type':'join','data':{'name':'나래'}}); kb=b.receive_json()['data']['remote_bind_key']
        game=ColorHunt(['가람','나래'],main.to_everyone); game.running=True; game.accepting=True
        game.target=(211,47,47); game.round_token='current-token'; game.round_deadline=time.monotonic()+20
        monkeypatch.setattr(main, 'game', game)
        with client.websocket_connect('/ws/remote-display') as da, client.websocket_connect('/ws/remote-display') as db:
            ca=da.receive_json()['data']['code']; cb=db.receive_json()['data']['code']
            da.send_json({'type':'bind','key':ka}); assert da.receive_json()['type']=='direct_bound'
            db.send_json({'type':'bind','key':kb}); assert db.receive_json()['type']=='direct_bound'
            da.send_json({'type':'set_game','game':'color_hunt'}); db.send_json({'type':'set_game','game':'color_hunt'})
            with client.websocket_connect('/ws/remote-controller') as pa, client.websocket_connect('/ws/remote-controller') as pb:
                pa.send_json({'type':'pair','code':ca}); pb.send_json({'type':'pair','code':cb})
                assert pa.receive_json()['type']=='pair_ok'; assert pb.receive_json()['type']=='pair_ok'
                assert pa.receive_json()['data']=={'game':'color_hunt','name':'가람'}
                assert pb.receive_json()['data']=={'game':'color_hunt','name':'나래'}
                assert da.receive_json()['type']=='controller_connected'; assert db.receive_json()['type']=='controller_connected'
                client.portal.call(main.to_everyone, {'type':'ch_round','data':{'index':1,'total':3,'hex':'#d32f2f','color_name':'빨강','seconds':20,'round_token':'current-token'}})
                assert event(pa,'ch_round')['round_token']=='current-token'
                assert event(pb,'ch_round')['round_token']=='current-token'
                pa.send_json({'type':'photo','data':{'image':image,'round_token':'old-token','name':'나래'}})
                assert event(pa,'ch_photo_rejected')['name']=='가람'
                assert game.round_scores=={}
                pa.send_json({'type':'photo','data':{'image':image,'round_token':'current-token','name':'나래'}})
                assert event(pa,'ch_submitted')['names']==['가람']
                assert event(pb,'ch_submitted')['names']==['가람']
                assert '가람' in game.round_scores and '나래' not in game.round_scores
                pb.send_json({'type':'photo','data':{'image':'x'*670001,'round_token':'current-token'}})
                assert event(pb,'ch_photo_error')['name']=='나래'
                assert '나래' not in game.round_scores
                client.portal.call(main.to_everyone, {'type':'ch_round_result','data':{'results':{},'totals':{},'hex':'#d32f2f','color_name':'빨강'}})
                assert event(pa,'ch_round_result')['color_name']=='빨강'
                assert event(pb,'ch_round_result')['color_name']=='빨강'


def test_red_sensor_ready_is_queried_from_bound_session(monkeypatch):
    import server.remote_pairing as pairing
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.setattr(main, 'game', None)
    app = FastAPI(); app.include_router(router); app.add_api_websocket_route('/ws/player', main.ws_player)
    def query(player, ident):
        player.send_json({'type':'remote_motion_query', 'data':{'id':ident}})
        while True:
            reply=player.receive_json()
            if reply['type']=='remote_motion_status' and reply['data']['id']==ident: return reply['data']['ready']
    def update(player):
        while True:
            reply=player.receive_json()
            if reply['type']=='remote_motion_update': return reply['data']['ready']
    with TestClient(app) as client, client.websocket_connect('/ws/player') as player:
        player.send_json({'type':'join','data':{'name':'가람'}})
        key=player.receive_json()['data']['remote_bind_key']
        with client.websocket_connect('/ws/remote-display') as display:
            code=display.receive_json()['data']['code']
            display.send_json({'type':'bind','key':key}); assert display.receive_json()['type']=='direct_bound'
            with client.websocket_connect('/ws/remote-controller') as phone:
                phone.send_json({'type':'pair','code':code}); assert phone.receive_json()['type']=='pair_ok'
                assert display.receive_json()['type']=='controller_connected'
                display.send_json({'type':'set_game','game':'red_light'})
                assert phone.receive_json()['data']['game']=='red_light'
                assert query(player,1) is False
                phone.send_json({'type':'motion_status','ready':True})
                assert display.receive_json()['data']['ready'] is True
                assert update(player) is True
                assert query(player,2) is True
                session=next(s for s in pairing.sessions if s.game=='red_light' and s.controller is not None)
                session.motion_last_status -= 6
                assert query(player,3) is False
                phone.send_json({'type':'motion_status','ready':True})
                assert display.receive_json()['data']['ready'] is True
                assert query(player,4) is True
                phone.send_json({'type':'motion_status','ready':False})
                assert display.receive_json()['data']['ready'] is False
                assert update(player) is False
                assert query(player,5) is False
                phone.send_json({'type':'motion_status','ready':True})
                assert display.receive_json()['data']['ready'] is True
                assert update(player) is True
            assert display.receive_json()['type']=='controller_disconnected'
            assert query(player,6) is False


def test_red_light_direct_motion_is_isolated_and_respects_red_rule(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.setattr(main, 'game', None)
    monkeypatch.setattr(main, 'preparation', None)
    app = FastAPI()
    app.include_router(router)
    app.add_api_websocket_route('/ws/player', main.ws_player)
    async def broadcast(_): pass
    with TestClient(app) as client:
        with client.websocket_connect('/ws/player') as a, client.websocket_connect('/ws/player') as b:
            a.send_json({'type':'join', 'data':{'name':'가람'}})
            b.send_json({'type':'join', 'data':{'name':'나래'}})
            key = a.receive_json()['data']['remote_bind_key']; b.receive_json()
            game = RedLight(['가람','나래'], broadcast); game.running = True
            monkeypatch.setattr(main, 'game', game)
            with client.websocket_connect('/ws/remote-display') as display:
                code = display.receive_json()['data']['code']
                display.send_json({'type':'bind', 'key':key}); assert display.receive_json()['type'] == 'direct_bound'
                display.send_json({'type':'set_game', 'game':'red_light'})
                with client.websocket_connect('/ws/remote-controller') as phone:
                    phone.send_json({'type':'pair', 'code':code}); assert phone.receive_json()['type'] == 'pair_ok'
                    assert phone.receive_json()['data']['game'] == 'red_light'
                    assert display.receive_json()['type'] == 'controller_connected'
                    phone.send_json({'type':'motion_status', 'ready':True})
                    assert display.receive_json() == {'type':'motion_status', 'data':{'ready':True}}
                    phone.send_json({'type':'motion', 'value':3.0})
                    deadline = time.monotonic() + 2
                    while game.motion['가람'] != 3 and time.monotonic() < deadline: time.sleep(.01)
                    assert game.motion == {'가람':3, '나래':0}
                    phone.send_json({'type':'motion', 'value':-1})
                    phone.send_json({'type':'motion', 'value':True})
                    time.sleep(.05); assert game.motion['가람'] == 3
                    game.state = 'red'; game.red_since = time.monotonic() - 2
                    phone.send_json({'type':'motion', 'value':3.0})
                    time.sleep(.16)
                    phone.send_json({'type':'motion', 'value':3.0})
                    time.sleep(.16)
                    phone.send_json({'type':'motion', 'value':3.0})
                    deadline = time.monotonic() + 2
                    while '가람' not in game.out and time.monotonic() < deadline: time.sleep(.01)
                    assert game.out == ['가람'] and '나래' in game.alive
                assert display.receive_json()['type'] == 'controller_disconnected'


def test_ring_flight_direct_controls_use_current_game_token_and_stop(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.setattr(main, 'game', None)
    app = FastAPI()
    app.include_router(router)
    app.add_api_websocket_route('/ws/player', main.ws_player)
    async def broadcast(_): pass
    with TestClient(app) as client:
        with client.websocket_connect('/ws/player') as player_a, client.websocket_connect('/ws/player') as player_b:
            player_a.send_json({'type':'join', 'data':{'name':'가람'}})
            player_b.send_json({'type':'join', 'data':{'name':'나래'}})
            key = player_a.receive_json()['data']['remote_bind_key']
            player_b.receive_json()
            game = RingFlight(['가람','나래'], broadcast)
            game.running = True
            monkeypatch.setattr(main, 'game', game)
            with client.websocket_connect('/ws/remote-display') as display:
                code = display.receive_json()['data']['code']
                display.send_json({'type':'bind', 'key':key})
                assert display.receive_json()['type'] == 'direct_bound'
                with client.websocket_connect('/ws/remote-controller') as phone:
                    phone.send_json({'type':'pair', 'code':code})
                    assert phone.receive_json()['type'] == 'pair_ok'
                    assert display.receive_json()['type'] == 'controller_connected'
                    phone.send_json({'type':'move', 'x':0.6, 'y':-0.4})
                    deadline = time.monotonic() + 2
                    while game.inputs.get('가람', (None,None))[1] != (0.6,0.4) and time.monotonic() < deadline:
                        time.sleep(0.01)
                    assert game.inputs['가람'][1] == (0.6,0.4)
                    assert '나래' not in game.inputs
                    game.pilots['가람'].roll = None
                    initial = (game.pilots['가람'].x, game.pilots['가람'].y)
                    for _ in range(12): game.tick()
                    assert game.pilots['가람'].x > initial[0]
                    assert game.pilots['가람'].y > initial[1]
                assert display.receive_json()['type'] == 'controller_disconnected'
                assert game.inputs['가람'][1] == (0,0)


def test_monster_direct_move_and_jump_are_isolated(monkeypatch):
    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.setattr(main, 'game', None)
    app = FastAPI()
    app.include_router(router)
    app.add_api_websocket_route('/ws/player', main.ws_player)
    async def broadcast(_): pass
    with TestClient(app) as client:
        with client.websocket_connect('/ws/player') as player_a, client.websocket_connect('/ws/player') as player_b:
            player_a.send_json({'type': 'join', 'data': {'name': '가람'}})
            player_b.send_json({'type': 'join', 'data': {'name': '나래'}})
            key = player_a.receive_json()['data']['remote_bind_key']
            player_b.receive_json()
            game = MonsterEscape(['가람', '나래'], broadcast)
            game.running = True
            game.phase = 'playing'
            game.map = PARK_MAP
            game.positions['가람'] = [3.5, 2.5]
            monkeypatch.setattr(main, 'game', game)
            with client.websocket_connect('/ws/remote-display') as display:
                code = display.receive_json()['data']['code']
                display.send_json({'type': 'bind', 'key': key})
                assert display.receive_json()['type'] == 'direct_bound'
                with client.websocket_connect('/ws/remote-controller') as phone:
                    phone.send_json({'type': 'pair', 'code': code})
                    assert phone.receive_json()['type'] == 'pair_ok'
                    assert display.receive_json()['type'] == 'controller_connected'
                    phone.send_json({'type': 'move', 'x': 0.5, 'y': 0.5})
                    deadline = time.monotonic() + 2
                    while game.inputs['가람'][:2] != (0.5, 0.5) and time.monotonic() < deadline:
                        time.sleep(0.01)
                    assert game.inputs['가람'][:2] == (0.5, 0.5)
                    assert game.inputs['나래'][:2] == (0.0, 0.0)
                    phone.send_json({'type': 'move', 'x': 1, 'y': 0})
                    phone.send_json({'type': 'jump'})
                    deadline = time.monotonic() + 2
                    while '가람' not in game.jumping and time.monotonic() < deadline:
                        time.sleep(0.01)
                    assert game.jumps_left['가람'] == 4
                    assert game.jumps_left['나래'] == 5
                assert display.receive_json()['type'] == 'controller_disconnected'
                assert game.inputs['가람'][:2] == (0.0, 0.0)
