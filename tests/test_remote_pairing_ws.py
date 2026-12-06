import asyncio
import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from server.remote_pairing import issue_binding, remove_owner, router


app = FastAPI()
app.include_router(router)


def wait_until(predicate, timeout=2):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate(): return
        time.sleep(0.01)
    assert predicate()


def test_controller_pages_are_not_cached_and_qr_uses_fresh_address():
    with TestClient(app) as client:
        for path in ('/remote-controller', '/remote-controller?ui=20261206', '/remote-display'):
            response=client.get(path)
            assert response.status_code==200 and response.headers['cache-control']=='no-store'
        display=client.get('/remote-display?ui=20261206').text
        assert '/remote-controller?ui=20261206#' in display
        assert 'href="remote-controller?ui=20261206"' in display
        assert "'/remote-controller?ui=20261206'" in display
        assert 'bomb-layout-toggle' in client.get('/remote-controller?ui=20261206').text


def test_pair_once_and_notify_disconnect():
    with TestClient(app) as client:
        with client.websocket_connect('/ws/remote-display') as display:
            code = display.receive_json()['data']['code']
            with client.websocket_connect('/ws/remote-controller') as controller:
                controller.send_json({'type': 'pair', 'code': code})
                assert controller.receive_json()['type'] == 'pair_ok'
                assert display.receive_json()['type'] == 'controller_connected'
                controller.send_json({'type': 'control', 'direction': 'left'})
                assert display.receive_json() == {'type': 'control', 'data': {'direction': 'left'}}
                controller.send_json({'type': 'control', 'direction': 'stop'})
                assert display.receive_json()['data']['direction'] == 'stop'
                controller.send_json({'type': 'tilt', 'x': True, 'y': 0})
                controller.send_json({'type': 'tilt', 'x': 5, 'y': 0})
                controller.send_json({'type': 'tilt', 'x': None, 'y': 0})
                controller.send_json({'type': 'tilt', 'x': 0.5, 'y': -0.5})
                assert display.receive_json() == {'type': 'tilt', 'data': {'x': 0.5, 'y': -0.5}}
                with client.websocket_connect('/ws/remote-controller') as duplicate:
                    duplicate.send_json({'type': 'pair', 'code': code})
                    assert duplicate.receive_json()['type'] == 'pair_error'
            assert display.receive_json()['type'] == 'controller_disconnected'


def test_reissue_and_repair_without_replacing_laptop_session():
    import server.remote_pairing as pairing
    owner=object();received=[]
    async def handler(x,y): received.append((x,y))
    key=issue_binding(owner,handler,owner_name='가람')
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        first=display.receive_json()['data']['code']
        display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        display.send_json({'type':'set_game','game':'tilt_ball'})
        session=next(s for s in pairing.sessions if s.owner is owner)
        wait_until(lambda:session.game=='tilt_ball')
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':first});assert phone.receive_json()['type']=='pair_ok'
            assert phone.receive_json()['data']['game']=='tilt_ball'
            assert display.receive_json()['type']=='controller_connected'
            phone.send_json({'type':'tilt','x':.6,'y':-.4});wait_until(lambda:received and received[-1]==(.6,-.4))
            display.send_json({'type':'refresh_pairing','request_id':1})
            assert display.receive_json()['type']=='pairing_refresh_error'
        assert display.receive_json()['type']=='controller_disconnected'
        assert received[-1]==(0,0) and session.owner is owner
        display.send_json({'type':'refresh_pairing','request_id':2});second=display.receive_json()['data']
        assert second['request_id']==2 and second['expires_in']==120 and second['code']!=first
        display.send_json({'type':'refresh_pairing','request_id':3});third=display.receive_json()['data']
        assert third['request_id']==3 and third['code']!=second['code']
        for invalid in (first,second['code']):
            with client.websocket_connect('/ws/remote-controller') as rejected:
                rejected.send_json({'type':'pair','code':invalid});assert rejected.receive_json()['type']=='pair_error'
        with client.websocket_connect('/ws/remote-controller') as replacement:
            replacement.send_json({'type':'pair','code':third['code']})
            result=replacement.receive_json();assert result['type']=='pair_ok' and result['data']['name']=='가람'
            assert replacement.receive_json()['data']['game']=='tilt_ball'
            assert display.receive_json()['type']=='controller_connected'
            replacement.send_json({'type':'tilt','x':-.2,'y':.8});wait_until(lambda:received[-1]==(-.2,.8))
            assert session.owner is owner
        assert display.receive_json()['type']=='controller_disconnected'


@pytest.mark.parametrize('game',['tilt_ball','monster_escape','ring_flight','red_light','color_hunt','finger_shoot'])
def test_reconnect_restores_same_game_for_each_controller(game):
    import server.remote_pairing as pairing
    owner=object()
    async def handler(x,y): pass
    key=issue_binding(owner,handler,owner_name='나래')
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        display.send_json({'type':'set_game','game':game})
        session=next(s for s in pairing.sessions if s.owner is owner);wait_until(lambda:session.game==game)
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':code});assert phone.receive_json()['type']=='pair_ok'
            assert phone.receive_json()['data']['game']==game;assert display.receive_json()['type']=='controller_connected'
        assert display.receive_json()['type']=='controller_disconnected'
        display.send_json({'type':'refresh_pairing','request_id':7});fresh=display.receive_json()['data']['code']
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':fresh});assert phone.receive_json()['type']=='pair_ok'
            mode=phone.receive_json()['data'];assert mode['game']==game
            if game=='color_hunt':assert mode['name']=='나래'
            assert display.receive_json()['type']=='controller_connected'
            assert session.owner is owner and session.game==game
        assert display.receive_json()['type']=='controller_disconnected'


def test_manual_reconnect_replaces_stale_socket_without_waiting():
    import server.remote_pairing as pairing
    owner=object();received=[]
    async def handler(x,y):received.append((x,y))
    key=issue_binding(owner,handler,owner_name='가람')
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        display.send_json({'type':'set_game','game':'tilt_ball'});session=next(s for s in pairing.sessions if s.owner is owner);wait_until(lambda:session.game=='tilt_ball')
        with client.websocket_connect('/ws/remote-controller') as old:
            old.send_json({'type':'pair','code':code,'heartbeat':True});assert old.receive_json()['type']=='pair_ok';assert old.receive_json()['type']=='game_mode';assert display.receive_json()['type']=='controller_connected'
            old.send_json({'type':'tilt','x':.7,'y':.3});wait_until(lambda:received and received[-1]==(.7,.3))
            display.send_json({'type':'refresh_pairing','request_id':4,'force':True})
            assert display.receive_json()['type']=='controller_disconnected'
            fresh=display.receive_json()['data']['code'];assert received[-1]==(0,0) and session.controller is None
            with client.websocket_connect('/ws/remote-controller') as new:
                new.send_json({'type':'pair','code':fresh,'heartbeat':True});assert new.receive_json()['type']=='pair_ok';assert new.receive_json()['data']['game']=='tilt_ball';assert display.receive_json()['type']=='controller_connected'
                new.send_json({'type':'tilt','x':-.4,'y':.2});wait_until(lambda:received[-1]==(-.4,.2))
                assert session.owner is owner and session.controller is not None
            assert display.receive_json()['type']=='controller_disconnected'


def test_heartbeat_timeout_and_legacy_idle_compatibility(monkeypatch):
    import server.remote_pairing as pairing
    monkeypatch.setattr(pairing,'HEARTBEAT_TIMEOUT',.5)
    owner=object()
    async def handler(x,y):pass
    key=issue_binding(owner,handler)
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        session=next(s for s in pairing.sessions if s.owner is owner)
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':code,'heartbeat':True});assert phone.receive_json()['type']=='pair_ok';assert display.receive_json()['type']=='controller_connected'
            for _ in range(3):time.sleep(.2);phone.send_json({'type':'heartbeat'})
            assert session.controller is not None
            assert display.receive_json()['type']=='controller_disconnected'
            assert session.controller is None
        display.send_json({'type':'refresh_pairing','request_id':9});fresh=display.receive_json()['data']['code']
        with client.websocket_connect('/ws/remote-controller') as old:
            old.send_json({'type':'pair','code':fresh});assert old.receive_json()['type']=='pair_ok';assert display.receive_json()['type']=='controller_connected'
            time.sleep(.7);assert session.controller is not None
        assert display.receive_json()['type']=='controller_disconnected'


def test_color_http_fallback_keeps_session_during_websocket_delay(monkeypatch):
    import server.remote_pairing as pairing
    monkeypatch.setattr(pairing,'HEARTBEAT_TIMEOUT',.5)
    owner=object()
    async def handler(x,y):pass
    key=issue_binding(owner,handler,owner_name='가람')
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        display.send_json({'type':'set_game','game':'color_hunt'});session=next(s for s in pairing.sessions if s.owner is owner);wait_until(lambda:session.game=='color_hunt')
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':code,'heartbeat':True});token=phone.receive_json()['data']['color_poll_token'];assert phone.receive_json()['type']=='game_mode';assert display.receive_json()['type']=='controller_connected'
            for _ in range(5):
                time.sleep(.2);assert client.post('/remote-color-state',json={'token':token}).status_code==200
            assert session.controller is not None
            assert display.receive_json()['type']=='controller_disconnected'
            assert client.post('/remote-color-state',json={'token':token}).status_code==401


def test_resume_replaces_old_socket_rotates_secret_and_qr_revokes():
    import server.remote_pairing as pairing
    owner=object();received=[]
    async def handler(x,y):received.append((x,y))
    key=issue_binding(owner,handler,owner_name='가람')
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        display.send_json({'type':'set_game','game':'tilt_ball'});session=next(s for s in pairing.sessions if s.owner is owner);wait_until(lambda:session.game=='tilt_ball')
        with client.websocket_connect('/ws/remote-controller') as old:
            old.send_json({'type':'pair','code':code});first=old.receive_json()['data']['resume_token'];assert len(first)==43
            assert old.receive_json()['type']=='game_mode';assert display.receive_json()['type']=='controller_connected'
            old.send_json({'type':'tilt','x':.8,'y':.2});wait_until(lambda:received and received[-1]==(.8,.2))
            with client.websocket_connect('/ws/remote-controller') as resumed:
                resumed.send_json({'type':'resume','token':first,'heartbeat':True})
                assert display.receive_json()['type']=='controller_disconnected';assert display.receive_json()['type']=='controller_connected'
                second=resumed.receive_json()['data']['resume_token'];assert second!=first and len(second)==43
                assert resumed.receive_json()['data']['game']=='tilt_ball';assert received[-1]==(0,0)
                with client.websocket_connect('/ws/remote-controller') as replay:
                    replay.send_json({'type':'resume','token':first});assert replay.receive_json()['type']=='pair_error'
                resumed.send_json({'type':'tilt','x':-.4,'y':.1});wait_until(lambda:received[-1]==(-.4,.1))
                display.send_json({'type':'refresh_pairing','request_id':44,'force':True})
                assert display.receive_json()['type']=='controller_disconnected';newcode=display.receive_json()['data']['code']
                with client.websocket_connect('/ws/remote-controller') as revoked:
                    revoked.send_json({'type':'resume','token':second});assert revoked.receive_json()['type']=='pair_error'
                with client.websocket_connect('/ws/remote-controller') as new:
                    new.send_json({'type':'pair','code':newcode});third=new.receive_json()['data']['resume_token'];assert third not in (first,second)
                    assert new.receive_json()['type']=='game_mode';assert display.receive_json()['type']=='controller_connected'
                assert display.receive_json()['type']=='controller_disconnected'


@pytest.mark.parametrize('game',['tilt_ball','monster_escape','ring_flight','red_light','color_hunt','finger_shoot'])
def test_resume_restores_game_and_same_owner(game):
    import server.remote_pairing as pairing
    owner=object()
    async def handler(x,y):pass
    key=issue_binding(owner,handler,owner_name='나래')
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        display.send_json({'type':'set_game','game':game});session=next(s for s in pairing.sessions if s.owner is owner);wait_until(lambda:session.game==game)
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':code});initial=phone.receive_json()['data'];assert phone.receive_json()['data']['game']==game;assert display.receive_json()['type']=='controller_connected'
        assert display.receive_json()['type']=='controller_disconnected'
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'resume','token':initial['resume_token']});assert display.receive_json()['type']=='controller_connected'
            restored=phone.receive_json()['data'];mode=phone.receive_json()['data']
            assert mode['game']==game and restored['name']=='나래' and session.owner is owner
            assert restored['resume_token']!=initial['resume_token'] and restored['color_poll_token']!=initial['color_poll_token']
            if game=='red_light':assert session.motion_ready is False
        assert display.receive_json()['type']=='controller_disconnected'


def test_issuing_new_qr_revokes_disconnected_phone_token():
    owner=object()
    async def handler(x,y):pass
    key=issue_binding(owner,handler)
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':code});token=phone.receive_json()['data']['resume_token'];assert display.receive_json()['type']=='controller_connected'
        assert display.receive_json()['type']=='controller_disconnected'
        display.send_json({'type':'refresh_pairing','request_id':81});fresh=display.receive_json()['data']['code']
        with client.websocket_connect('/ws/remote-controller') as stale:
            stale.send_json({'type':'resume','token':token});assert stale.receive_json()['type']=='pair_error'
        with client.websocket_connect('/ws/remote-controller') as replacement:
            replacement.send_json({'type':'pair','code':fresh});assert replacement.receive_json()['type']=='pair_ok';assert display.receive_json()['type']=='controller_connected'
        assert display.receive_json()['type']=='controller_disconnected'


def test_simultaneous_resume_only_one_claims_token():
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    import server.remote_pairing as pairing
    owner=object()
    async def handler(x,y):pass
    key=issue_binding(owner,handler)
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        session=next(s for s in pairing.sessions if s.owner is owner)
        with client.websocket_connect('/ws/remote-controller') as original:
            original.send_json({'type':'pair','code':code});token=original.receive_json()['data']['resume_token'];assert display.receive_json()['type']=='controller_connected'
            with client.websocket_connect('/ws/remote-controller') as first, client.websocket_connect('/ws/remote-controller') as second:
                barrier=Barrier(2)
                def attempt(socket):
                    barrier.wait();socket.send_json({'type':'resume','token':token});return socket.receive_json()['type']
                with ThreadPoolExecutor(max_workers=2) as pool:
                    outcomes=list(pool.map(attempt,[first,second]))
                assert sorted(outcomes)==['pair_error','pair_ok']
                assert display.receive_json()['type']=='controller_disconnected';assert display.receive_json()['type']=='controller_connected'
                assert session.controller is not None and session.resume_token!=token
            assert display.receive_json()['type']=='controller_disconnected'


def test_phone_paired_before_laptop_binding_receives_resume_secret():
    owner=object()
    async def handler(x,y):pass
    key=issue_binding(owner,handler,owner_name='가람')
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code']
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':code});assert phone.receive_json()['data']['resume_token'] is None
            assert display.receive_json()['type']=='controller_connected'
            display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
            issued=phone.receive_json();assert issued['type']=='resume_token' and len(issued['data']['token'])==43
        assert display.receive_json()['type']=='controller_disconnected'
        with client.websocket_connect('/ws/remote-controller') as resumed:
            resumed.send_json({'type':'resume','token':issued['data']['token']});assert resumed.receive_json()['type']=='pair_ok';assert display.receive_json()['type']=='controller_connected'
        assert display.receive_json()['type']=='controller_disconnected'


def test_resume_expiration_and_owner_revocation():
    import server.remote_pairing as pairing
    owner=object()
    async def handler(x,y):pass
    key=issue_binding(owner,handler)
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        session=next(s for s in pairing.sessions if s.owner is owner)
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':code});token=phone.receive_json()['data']['resume_token'];assert display.receive_json()['type']=='controller_connected'
            session.resume_deadline=time.monotonic()-1
            with client.websocket_connect('/ws/remote-controller') as expired:
                expired.send_json({'type':'resume','token':token});assert expired.receive_json()['type']=='pair_error'
            assert session.controller is not None
            client.portal.call(remove_owner,owner);assert session.resume_token is None
            with client.websocket_connect('/ws/remote-controller') as revoked:
                revoked.send_json({'type':'resume','token':token});assert revoked.receive_json()['type']=='pair_error'


def test_owner_disconnect_invalidates_unused_qr_and_cannot_refresh():
    owner=object()
    async def handler(x,y): pass
    key=issue_binding(owner,handler)
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code'];display.send_json({'type':'bind','key':key});assert display.receive_json()['type']=='direct_bound'
        client.portal.call(remove_owner,owner)
        display.send_json({'type':'refresh_pairing','request_id':5});assert display.receive_json()['type']=='pairing_refresh_error'
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':code});assert phone.receive_json()['type']=='pair_error'


def test_direct_binding_routes_only_to_owner_and_stops_stale_sensor():
    received_a, received_b = [], []
    owner_a, owner_b = object(), object()
    async def handler_a(x, y): received_a.append((x, y))
    async def handler_b(x, y): received_b.append((x, y))
    key_a = issue_binding(owner_a, handler_a)
    key_b = issue_binding(owner_b, handler_b)
    with TestClient(app) as client:
        with client.websocket_connect('/ws/remote-display') as a, client.websocket_connect('/ws/remote-display') as b:
            code_a = a.receive_json()['data']['code']
            code_b = b.receive_json()['data']['code']
            a.send_json({'type': 'bind', 'key': 'incorrect'})
            assert a.receive_json()['type'] == 'bind_error'
            a.send_json({'type': 'bind', 'key': key_a})
            assert a.receive_json()['type'] == 'direct_bound'
            b.send_json({'type': 'bind', 'key': key_a})
            assert b.receive_json()['type'] == 'bind_error'
            b.send_json({'type': 'bind', 'key': key_b})
            assert b.receive_json()['type'] == 'direct_bound'
            with client.websocket_connect('/ws/remote-controller') as phone_a, client.websocket_connect('/ws/remote-controller') as phone_b:
                phone_a.send_json({'type': 'pair', 'code': code_a})
                assert phone_a.receive_json()['type'] == 'pair_ok'
                assert a.receive_json()['type'] == 'controller_connected'
                phone_b.send_json({'type': 'pair', 'code': code_b})
                assert phone_b.receive_json()['type'] == 'pair_ok'
                assert b.receive_json()['type'] == 'controller_connected'
                phone_a.send_json({'type': 'tilt', 'x': 0.5, 'y': -0.5})
                wait_until(lambda: received_a and received_a[-1] == (0.5, -0.5))
                assert received_b == []
                phone_b.send_json({'type': 'control', 'direction': 'left'})
                wait_until(lambda: received_b and received_b[-1] == (-1, 0))
                time.sleep(1.4)
                assert received_a[-1] == (0, 0)
                assert received_b[-1] == (0, 0)
            assert received_b[-1] == (0, 0)


def test_color_poll_is_pair_bound_fresh_and_expires_on_disconnect():
    import server.remote_pairing as pairing
    async def input_handler(x,y): pass
    async def photo_handler(data): pass
    owner=object()
    key=pairing.issue_binding(owner,input_handler,photo_handler=photo_handler,owner_name='가람')
    app=FastAPI(); app.include_router(router)
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code']
        display.send_json({'type':'bind','key':key}); assert display.receive_json()['type']=='direct_bound'
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':code}); paired=phone.receive_json(); token=paired['data']['color_poll_token']
            assert len(token)==43 and display.receive_json()['type']=='controller_connected'
            assert client.post('/remote-color-state',json={'token':'x'*43}).status_code==401
            assert client.post('/remote-color-state',json={'token':'가'*43}).status_code==401
            assert client.post('/remote-color-state',json={'token':token}).json()=={'game':None}
            client.portal.call(pairing.prepare_color_mode,'color_hunt',{owner})
            assert phone.receive_json()['data']['name']=='가람'
            event={'type':'ch_round','data':{'index':1,'total':3,'color_name':'빨강','hex':'#d32f2f','seconds':25,'round_token':'poll-token'}}
            client.portal.call(pairing.broadcast_color_event,event,time.monotonic()+6)
            pushed=phone.receive_json(); assert pushed['data']['data']['round_token']=='poll-token'
            response=client.post('/remote-color-state',json={'token':token})
            assert response.headers['cache-control']=='no-store'
            state=response.json(); assert state['name']=='가람' and state['run']==pushed['run']
            assert state['event']['data']['round_token']=='poll-token'
            assert 0 < state['event']['data']['seconds'] <= 6
            client.portal.call(pairing.broadcast_color_event,{'type':'ch_round_result','data':{}})
            assert phone.receive_json()['round_token']=='poll-token'
            assert client.post('/remote-color-state',json={'token':token}).json()['event'] is None
            client.portal.call(pairing.prepare_color_mode,'red_light',{owner})
            assert client.post('/remote-color-state',json={'token':token}).json()=={'game':None}
        assert display.receive_json()['type']=='controller_disconnected'
        assert client.post('/remote-color-state',json={'token':token}).status_code==401


def test_color_late_pair_receives_current_round_with_remaining_time():
    import server.remote_pairing as pairing
    async def input_handler(x, y): pass
    async def photo_handler(data): pass
    owner=object()
    key = pairing.issue_binding(owner, input_handler, photo_handler=photo_handler, owner_name='가람')
    app=FastAPI(); app.include_router(router)
    with TestClient(app) as client, client.websocket_connect('/ws/remote-display') as display:
        code=display.receive_json()['data']['code']
        display.send_json({'type':'bind','key':key}); assert display.receive_json()['type']=='direct_bound'
        display.send_json({'type':'set_game','game':'color_hunt'})
        session=next(s for s in pairing.sessions if s.owner is owner)
        deadline=time.monotonic()+2
        while session.game != 'color_hunt' and time.monotonic() < deadline: time.sleep(.01)
        assert session.game == 'color_hunt'
        event={'type':'ch_round','data':{'index':1,'total':3,'color_name':'파랑','hex':'#1565c0','seconds':25,'round_token':'late-token'}}
        client.portal.call(pairing.broadcast_color_event,event,time.monotonic()+8)
        with client.websocket_connect('/ws/remote-controller') as phone:
            phone.send_json({'type':'pair','code':code}); assert phone.receive_json()['type']=='pair_ok'
            assert phone.receive_json()['data']=={'game':'color_hunt','name':'가람'}
            restored=phone.receive_json()
            assert restored['type']=='color_event' and restored['data']['data']['round_token']=='late-token'
            assert 0 < restored['data']['data']['seconds'] <= 8
            client.portal.call(pairing.broadcast_color_event,{'type':'ch_round_result','data':{}})
            assert phone.receive_json()['data']['type']=='ch_round_result'


def test_motion_readiness_is_scoped_to_its_owner():
    from server.remote_pairing import DisplaySession, sessions, remote_motion_ready
    a, b = object(), object()
    session = DisplaySession(socket=object(), owner=a, controller=object(), game='red_light', motion_ready=True, motion_last_status=time.monotonic())
    sessions.add(session)
    try:
        assert remote_motion_ready(a) is True
        assert remote_motion_ready(b) is False
        session.motion_last_status -= 6
        assert remote_motion_ready(a) is False
        session.motion_last_status = time.monotonic(); session.active = False
        assert remote_motion_ready(a) is False
    finally:
        sessions.discard(session)


def test_motion_validation_status_and_disconnect_neutral():
    received = []
    owner = object()
    async def handler(x, y): pass
    async def motion(value): received.append(value)
    key = issue_binding(owner, handler, motion_handler=motion)
    with TestClient(app) as client:
        with client.websocket_connect('/ws/remote-display') as display:
            code = display.receive_json()['data']['code']
            display.send_json({'type':'bind', 'key':key}); assert display.receive_json()['type'] == 'direct_bound'
            display.send_json({'type':'set_game', 'game':'red_light'})
            with client.websocket_connect('/ws/remote-controller') as phone:
                phone.send_json({'type':'pair', 'code':code}); assert phone.receive_json()['type'] == 'pair_ok'
                assert phone.receive_json()['data']['game'] == 'red_light'
                assert display.receive_json()['type'] == 'controller_connected'
                for invalid in (True, -1, None, '4'):
                    phone.send_json({'type':'motion', 'value':invalid})
                phone.send_json({'type':'motion', 'value':200})
                wait_until(lambda: received == [100.0])
                phone.send_json({'type':'motion_status', 'ready':True})
                assert display.receive_json() == {'type':'motion_status', 'data':{'ready':True}}
            assert display.receive_json()['type'] == 'controller_disconnected'
            assert received[-1] == 0


def test_game_mode_is_sent_to_phone_before_and_after_pairing():
    owner = object()
    async def handler(x, y): pass
    key = issue_binding(owner, handler)
    with TestClient(app) as client:
        with client.websocket_connect('/ws/remote-display') as display:
            code = display.receive_json()['data']['code']
            display.send_json({'type': 'bind', 'key': key})
            assert display.receive_json()['type'] == 'direct_bound'
            display.send_json({'type': 'set_game', 'game': 'monster_escape'})
            with client.websocket_connect('/ws/remote-controller') as phone:
                phone.send_json({'type': 'pair', 'code': code})
                assert phone.receive_json()['type'] == 'pair_ok'
                assert phone.receive_json() == {'type': 'game_mode', 'data': {'game': 'monster_escape'}}
                assert display.receive_json()['type'] == 'controller_connected'
                display.send_json({'type': 'set_game', 'game': 'tilt_ball'})
                assert phone.receive_json() == {'type': 'game_mode', 'data': {'game': 'tilt_ball'}}


def test_disconnected_owner_binding_cannot_be_used():
    owner = object()
    async def handler(x, y): pass
    key = issue_binding(owner, handler)
    asyncio.run(remove_owner(owner))
    with TestClient(app) as client:
        with client.websocket_connect('/ws/remote-display') as display:
            display.receive_json()
            display.send_json({'type': 'bind', 'key': key})
            assert display.receive_json()['type'] == 'bind_error'


def test_display_disconnect_invalidates_code():
    with TestClient(app) as client:
        with client.websocket_connect('/ws/remote-display') as display:
            code = display.receive_json()['data']['code']
        with client.websocket_connect('/ws/remote-controller') as controller:
            controller.send_json({'type': 'pair', 'code': code})
            assert controller.receive_json()['type'] == 'pair_error'


def test_pages_available():
    with TestClient(app) as client:
        assert '<h1>휴대폰 연결</h1>' in client.get('/remote-display').text
        assert 'Relay Mini 컨트롤러' in client.get('/remote-controller').text


def test_qr_is_png_and_rejects_invalid_urls():
    with TestClient(app) as client:
        response = client.post('/remote-pair-qr', json={'url': 'https://example.com/remote-controller#abc'})
        assert response.status_code == 200
        assert response.headers['content-type'] == 'image/png'
        assert response.headers['cache-control'] == 'no-store'
        assert response.content.startswith(b'\x89PNG\r\n\x1a\n')
        assert client.post('/remote-pair-qr', json={'url': 'javascript:alert(1)'}).status_code == 400
        assert client.post('/remote-pair-qr', json={'url': 'http://[broken'}).status_code == 400


def test_reject_invalid_pair_request():
    with TestClient(app) as client:
        with client.websocket_connect('/ws/remote-controller') as controller:
            controller.send_json({'type': 'not_pair'})
            assert controller.receive_json()['type'] == 'pair_error'
