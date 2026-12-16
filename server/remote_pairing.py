"""Experimental pairing and input preview, independent of the game lobby."""
import asyncio
from dataclasses import dataclass, field
from io import BytesIO
import math
import secrets
import time
from pathlib import Path
from urllib.parse import urlsplit

import qrcode
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, Response, JSONResponse

from server.pairing import PairingCodes


@dataclass(eq=False)
class DisplaySession:
    socket: WebSocket
    active: bool = True
    controller: WebSocket | None = None
    owner: WebSocket | None = None
    input_handler: object = None
    jump_handler: object = None
    shoot_handler: object = None
    sword_handler: object = None
    motion_handler: object = None
    photo_handler: object = None
    owner_name: str | None = None
    game: str | None = None
    server_game: str | None = None
    last_input: float | None = None
    motion_ready: bool = False
    motion_last_status: float | None = None
    color_delivery_ready: bool = False
    phase_ready: bool = False
    color_forced: bool = False
    last_color_token: tuple[str, str] | None = None
    color_poll_token: str | None = None
    color_last_poll: float | None = None
    resume_token: str | None = None
    resume_deadline: float = 0
    controller_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    bomb_status: tuple | None = None
    bomb_status_controller: WebSocket | None = None


HEARTBEAT_TIMEOUT = 8  # Opt-in: older controllers do not send heartbeats.
RESUME_TTL = 600  # Refreshed while connected; expires after 10 minutes idle.
router = APIRouter()
codes = PairingCodes()
binding_keys = {}
sessions = set()
color_round = None
color_round_deadline = None
color_run_id = 0
controller_phase = {'phase':'waiting', 'game':None, 'seq':0}
COLOR_EVENTS = {'practice_end', 'ch_reveal', 'ch_round', 'ch_submitted', 'ch_photo_error', 'ch_photo_rejected', 'ch_round_result', 'ch_over', 'round_result', 'game_cancelled', 'match_cancelled', 'match_error'}


async def send_color_event(session, event, run_id=None, round_token=None):
    if (not session.active or not session.color_delivery_ready or session.controller is None
            or session.game != 'color_hunt' or session.photo_handler is None or session.owner_name is None):
        return
    if event.get('type') in {'ch_reveal', 'ch_round'}:
        token = (event.get('type'), event.get('data', {}).get('round_token'))
        if token == session.last_color_token:
            return
        session.last_color_token = token
    try:
        await session.controller.send_json({'type':'color_event', 'data':event, 'run':color_run_id if run_id is None else run_id, 'round_token':round_token})
    except (RuntimeError, WebSocketDisconnect):
        pass


async def send_current_color_round(session):
    if color_round is None or color_round_deadline is None:
        return
    remaining = max(0.0, color_round_deadline - time.monotonic())
    if remaining <= 0:
        return
    event = {'type':color_round['type'], 'data':{**color_round['data'], 'seconds':remaining}}
    await send_color_event(session, event)


async def announce_current_game(session):
    # Serialize game-mode changes with pairing and catch any change that arrived
    # while the previous mode was being sent to the phone.
    if not session.color_delivery_ready or session.controller is None:
        return
    session.color_delivery_ready = False
    try:
        while session.active and session.controller is not None and session.game is not None:
            game = session.game
            data = {'game': game}
            if game == 'color_hunt' and session.owner_name is not None:
                data['name'] = session.owner_name
            await session.controller.send_json({'type':'game_mode', 'data':data})
            if session.game == game:
                break
        session.color_delivery_ready = True
        if session.game == 'color_hunt':
            await send_current_color_round(session)
    except (RuntimeError, WebSocketDisconnect):
        pass


async def prepare_color_mode(game_id, owners):
    global color_round, color_round_deadline, color_run_id
    if game_id == 'color_hunt':
        color_round = color_round_deadline = None
        color_run_id += 1
    targets = [s for s in list(sessions) if s.active and s.owner in owners and s.owner is not None]
    async def prepare(session):
        session.server_game = game_id
        session.bomb_status = None; session.bomb_status_controller = None
        session.color_forced = game_id == 'color_hunt'
        if session.game == game_id:
            return
        session.game = game_id
        session.last_color_token = None
        was_ready = session.motion_ready
        session.motion_ready = False
        session.motion_last_status = None
        if was_ready:
            await asyncio.gather(announce_current_game(session), notify_motion_ready(session, False))
        else:
            await announce_current_game(session)
    await asyncio.gather(*(prepare(s) for s in targets))


async def broadcast_color_event(event, deadline=None):
    global color_round, color_round_deadline, color_run_id
    kind = event.get('type')
    if kind not in COLOR_EVENTS or (kind == 'practice_end' and color_round is None and not any(s.game == 'color_hunt' for s in sessions)):
        return
    old_token = color_round['data'].get('round_token') if color_round else None
    if kind in {'ch_reveal', 'ch_round'}:
        if color_run_id == 0:
            color_run_id = 1
        color_round = {'type':kind, 'data':dict(event['data'])}
        color_round_deadline = deadline if deadline is not None else time.monotonic() + event['data']['seconds']
    elif kind in {'practice_end', 'ch_round_result', 'ch_over', 'round_result', 'game_cancelled', 'match_cancelled', 'match_error'}:
        color_round = None
        color_round_deadline = None
    targets = [s for s in list(sessions) if s.game == 'color_hunt']
    if kind in {'ch_reveal', 'ch_round'}:
        await asyncio.gather(*(send_current_color_round(s) for s in targets))
    else:
        run_id = color_run_id
        await asyncio.gather(*(send_color_event(s, event, run_id, old_token) for s in targets))
        if kind == 'practice_end':
            color_run_id += 1
            for session in targets:
                session.last_color_token = None


async def broadcast_controller_phase(event, owners):
    global controller_phase
    kind = event.get('type')
    data = event.get('data') or {}
    old = controller_phase
    game = old['game']
    if kind == 'game_roulette':
        phase, game = 'roulette', None
    elif kind == 'round_start':
        phase, game = 'prepare', data.get('game_id')
    elif kind == 'countdown':
        phase = 'starting'
    elif kind in {'tb_state', 'me_state', 'bomb_state', 'flight_state', 'fs_state', 'sp_state', 'ch_reveal', 'ch_round'} or (kind == 'state' and game == 'red_light'):
        if data.get('practice') or old['phase'] not in {'prepare', 'starting'}:
            return
        phase = 'playing'
    elif kind in {'round_result', 'match_over'}:
        phase = 'finished'
    elif kind in {'return_lobby', 'game_cancelled', 'match_cancelled', 'match_error'}:
        phase, game = 'waiting', None
    else:
        return
    if phase == old['phase'] and game == old['game'] and kind != 'round_start':
        return
    controller_phase = {'phase':phase, 'game':game, 'seq':old['seq'] + 1}
    snapshot = dict(controller_phase)
    targets = [s for s in list(sessions) if s.active and s.owner is not None and s.owner in owners]
    if phase == 'waiting':
        for session in targets:
            session.game = None; session.server_game = ''; session.color_forced = False; session.last_color_token = None
    async def deliver(session):
        if session.controller is not None and session.phase_ready:
            try:
                await session.controller.send_json({'type':'controller_phase','data':snapshot})
            except (RuntimeError, WebSocketDisconnect):
                pass
    await asyncio.gather(*(deliver(s) for s in targets))


async def broadcast_bomb_status(event, owners):
    if event.get('type') not in {'bomb_state', 'practice_bomb_state'}:
        return
    data=event.get('data') or {}; players=data.get('players') or {}; bomb=data.get('bomb') or {}
    targets=[s for s in list(sessions) if s.active and s.owner in owners and s.owner is not None and s.server_game=='bomb_friend' and s.controller is not None and s.phase_ready and s.color_delivery_ready and s.owner_name in players]
    async def deliver(s):
        player=players[s.owner_name]; alive=bool(player.get('alive') and player.get('connected'))
        carrying=alive and data.get('phase')=='playing' and bomb.get('mode')=='held' and bomb.get('holder')==s.owner_name
        can_throw=carrying and data.get('remaining',0)>0
        hold=bomb.get('hold_remaining')
        hold_seconds=max(1,math.ceil(hold-1e-9)) if carrying and isinstance(hold,(int,float)) and not isinstance(hold,bool) and math.isfinite(hold) else None
        status=(alive,carrying,can_throw,hold_seconds); phone=s.controller
        if status==s.bomb_status and phone is s.bomb_status_controller:return
        try:
            payload={'alive':alive,'carrying':carrying,'can_throw':can_throw}
            if hold_seconds is not None: payload['hold_seconds']=hold_seconds
            await phone.send_json({'type':'bomb_status','data':payload})
            s.bomb_status=status; s.bomb_status_controller=phone
        except (RuntimeError, WebSocketDisconnect):
            pass
    await asyncio.gather(*(deliver(s) for s in targets))


def issue_binding(owner, handler, jump_handler=None, motion_handler=None, photo_handler=None, owner_name=None, shoot_handler=None, sword_handler=None):
    now = time.monotonic()
    for key, entry in list(binding_keys.items()):
        if entry[0] is owner or entry[6] <= now:
            del binding_keys[key]
    key = secrets.token_urlsafe(32)
    binding_keys[key] = (owner, handler, jump_handler, motion_handler, photo_handler, owner_name, now + 120, shoot_handler, sword_handler)
    return key


def remote_controller_connected(owner):
    # Only a live, bound display owned by this laptop counts as connected.
    return any(s.active and s.owner is owner and s.controller is not None for s in sessions)


def remote_motion_ready(owner):
    # A report is valid only for this owner's connected red-light controller,
    # and only while its periodic real-sensor status is fresh.
    return any(s.active and s.owner is owner and s.controller is not None
               and s.game == 'red_light' and s.motion_ready and s.motion_last_status is not None
               and time.monotonic() - s.motion_last_status <= 5 for s in sessions)


async def notify_motion_ready(session, ready):
    sender = getattr(session.owner, 'send_json', None)
    if sender is not None:
        try:
            await sender({'type':'remote_motion_update', 'data':{'ready':ready, 'game':'red_light'}})
        except (RuntimeError, WebSocketDisconnect):
            pass


async def send_sword_hand(owner, hand):
    # 노트북 웹캠이 구분한 '검을 쥔 손'을 이 노트북에 연결된 폰 컨트롤러에 알려 준다 (다음 기준 맞추기부터 적용).
    if hand not in ('left', 'right'):
        return
    for session in list(sessions):
        if session.active and session.owner is owner and session.controller is not None and session.game == 'sword_parry':
            try:
                await session.controller.send_json({'type':'sp_hand', 'data':{'hand':hand}})
            except (RuntimeError, WebSocketDisconnect):
                pass


async def remove_owner(owner):
    for key, entry in list(binding_keys.items()):
        if entry[0] is owner:
            del binding_keys[key]
    for session in list(sessions):
        if session.owner is owner:
            # A pending, unused QR must not survive its laptop player session.
            codes.invalidate(session)
            session.resume_token = None
            session.resume_deadline = 0
            session.input_handler = None
            session.jump_handler = None
            session.shoot_handler = None
            session.sword_handler = None
            session.motion_handler = None
            session.photo_handler = None
            session.color_poll_token = None
            session.owner_name = None
            session.owner = None
            if session.controller is not None:
                try:
                    await session.controller.close(code=1000, reason='player disconnected')
                except (RuntimeError, WebSocketDisconnect):
                    pass


async def input_watchdog(session, controller):
    while session.active and session.controller is controller:
        await asyncio.sleep(0.2)
        if session.controller is not controller:
            break
        if session.input_handler and session.last_input is not None and time.monotonic() - session.last_input > 1:
            session.last_input = None
            await session.input_handler(0, 0)
        if session.motion_ready and session.motion_last_status is not None and time.monotonic() - session.motion_last_status > 5:
            session.motion_ready = False
            session.motion_last_status = None
            await notify_motion_ready(session, False)
async def _release_controller_locked(session, controller, invalidate_resume=False):
    if session.controller is not controller:
        return False
    session.controller = None
    if invalidate_resume:
        session.resume_token = None
        session.resume_deadline = 0
    session.last_input = None
    was_ready = session.motion_ready
    session.motion_ready = False
    session.motion_last_status = None
    session.phase_ready = False
    session.color_poll_token = None
    session.color_last_poll = None
    session.color_delivery_ready = False
    session.last_color_token = None
    if session.input_handler:
        await session.input_handler(0, 0)
    if session.motion_handler:
        await session.motion_handler(0)
    if session.active:
        try:
            await session.socket.send_json({'type': 'controller_disconnected', 'data': {}})
        except (RuntimeError, WebSocketDisconnect):
            pass
    if was_ready:
        await notify_motion_ready(session, False)
    return True


async def release_controller(session, controller, invalidate_resume=False):
    # Atomically retire the old socket; delayed packets cannot affect a new one.
    async with session.controller_lock:
        return await _release_controller_locked(session, controller, invalidate_resume)


async def close_retired_controller(controller, reason):
    try:
        await asyncio.wait_for(controller.close(code=1000, reason=reason), timeout=1)
    except (RuntimeError, WebSocketDisconnect, asyncio.TimeoutError, OSError):
        pass


WEB = Path(__file__).resolve().parent.parent / 'web'


@router.get('/remote-display')
def display_page():
    return FileResponse(WEB / 'remote-display.html', headers={'Cache-Control': 'no-store'})


@router.get('/remote-controller')
def controller_page():
    return FileResponse(WEB / 'remote-controller.html', headers={'Cache-Control': 'no-store'})


@router.post('/remote-pair-qr')
def pair_qr(body: dict):
    # The pairing URL is in the POST body, not in an access-loggable query string.
    url = body.get('url')
    if not isinstance(url, str) or len(url) > 2048:
        raise HTTPException(status_code=400, detail='Invalid URL')
    try:
        parsed = urlsplit(url)
    except ValueError:
        raise HTTPException(status_code=400, detail='Invalid URL')
    if parsed.scheme not in ('http', 'https') or not parsed.netloc:
        raise HTTPException(status_code=400, detail='Invalid URL')
    image = qrcode.make(url)
    data = BytesIO()
    image.save(data, format='PNG')
    return Response(data.getvalue(), media_type='image/png', headers={'Cache-Control': 'no-store'})


@router.post('/remote-color-state')
async def remote_color_state(body: dict):
    # The per-pair secret is sent in the POST body, not in the URL.
    token = body.get('token')
    if (not isinstance(token, str) or len(token) != 43 or not token.isascii()
            or any(c not in 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-' for c in token)):
        raise HTTPException(status_code=401, detail='Invalid session')
    session = next((s for s in list(sessions) if s.active and s.controller is not None
                    and s.color_poll_token is not None and secrets.compare_digest(s.color_poll_token, token)), None)
    if session is None:
        raise HTTPException(status_code=401, detail='Invalid session')
    data = {'game': None}
    if session.game == 'color_hunt':
        session.color_last_poll = time.monotonic()
        if session.resume_token is not None:
            session.resume_deadline = session.color_last_poll + RESUME_TTL
    if session.game == 'color_hunt' and session.owner is not None and session.photo_handler is not None:
        data = {'game':'color_hunt', 'name':session.owner_name, 'run':color_run_id, 'event':None}
        if color_round is not None and color_round_deadline is not None:
            remaining = max(0.0, color_round_deadline - time.monotonic())
            if remaining > 0:
                data['event'] = {'type':color_round['type'], 'data':{**color_round['data'], 'seconds':remaining}}
    return JSONResponse(data, headers={'Cache-Control':'no-store'})


@router.websocket('/ws/remote-display')
async def remote_display(ws: WebSocket):
    await ws.accept()
    session = DisplaySession(ws)
    sessions.add(session)
    try:
        await ws.send_json({'type': 'pairing_code', 'data': {'code': codes.issue(session), 'expires_in': codes.ttl}})
        while True:
            message = await ws.receive_json()
            if isinstance(message, dict) and message.get('type') == 'bind' and session.owner is None:
                key = message.get('key')
                entry = binding_keys.pop(key, None) if isinstance(key, str) else None
                if entry is not None and time.monotonic() < entry[6]:
                    (session.owner, session.input_handler, session.jump_handler,
                     session.motion_handler, session.photo_handler, session.owner_name) = entry[:6]
                    session.shoot_handler = entry[7]
                    session.sword_handler = entry[8] if len(entry) > 8 else None
                    await ws.send_json({'type': 'direct_bound', 'data': {}})
                    # The initial QR can be scanned just before laptop binding completes.
                    async with session.controller_lock:
                        if session.active and session.owner is not None and session.controller is not None and session.resume_token is None:
                            session.resume_token = secrets.token_urlsafe(32)
                            session.resume_deadline = time.monotonic() + RESUME_TTL
                            try:
                                await session.controller.send_json({'type':'resume_token', 'data':{'token':session.resume_token}})
                            except (RuntimeError, WebSocketDisconnect):
                                pass
                else:
                    await ws.send_json({'type': 'bind_error', 'data': {}})
            elif isinstance(message, dict) and message.get('type') == 'refresh_pairing':
                # Only the existing bound display may issue a replacement, never
                # while a controller is connected. The owner session stays intact.
                request_id = message.get('request_id')
                valid = type(request_id) is int and 0 <= request_id < 2**31 and session.owner is not None
                if valid and session.controller is not None and message.get('force') is True:
                    old_controller = session.controller
                    if await release_controller(session, old_controller, invalidate_resume=True):
                        asyncio.create_task(close_retired_controller(old_controller, 'controller replaced'))
                async with session.controller_lock:
                    code = None
                    if valid and session.active and session.owner is not None and session.controller is None:
                        # A newly requested QR revokes the previous phone's resume secret.
                        session.resume_token = None
                        session.resume_deadline = 0
                        code = codes.issue(session)
                if code is not None:
                    await ws.send_json({'type': 'pairing_code', 'data': {'code': code, 'expires_in': codes.ttl, 'request_id': request_id}})
                else:
                    await ws.send_json({'type': 'pairing_refresh_error', 'data': {'message': '현재 새 코드를 만들 수 없어요. 연결 상태를 확인해 주세요.', 'request_id': request_id}})
            elif isinstance(message, dict) and message.get('type') == 'set_game' and session.owner is not None:
                game = message.get('game')
                if isinstance(game, str) and len(game) <= 80:
                    if session.server_game is not None and game != session.server_game:
                        continue  # Ignore a delayed iframe message from a previous game.
                    if session.server_game is not None and game == session.game:
                        continue
                    if session.game != game:
                        session.last_color_token = None
                        was_ready = session.motion_ready
                        session.motion_ready = False
                        session.motion_last_status = None
                        if was_ready:
                            await notify_motion_ready(session, False)
                    session.game = game
                    await announce_current_game(session)
    except WebSocketDisconnect:
        pass
    finally:
        session.active = False
        session.resume_token = None
        session.resume_deadline = 0
        codes.invalidate(session)
        sessions.discard(session)
        if session.input_handler:
            await session.input_handler(0, 0)
        if session.motion_handler:
            await session.motion_handler(0)
        if session.controller is not None:
            try:
                await session.controller.close(code=1000, reason='display disconnected')
            except (RuntimeError, WebSocketDisconnect):
                pass


@router.websocket('/ws/remote-controller')
async def remote_controller(ws: WebSocket):
    await ws.accept()
    session = None
    watchdog = None
    try:
        message = await ws.receive_json()
        if not isinstance(message, dict) or message.get('type') not in ('pair', 'resume'):
            await ws.send_json({'type': 'pair_error', 'data': {'message': '잘못된 연결 요청입니다.'}})
            await ws.close(code=1008)
            return
        heartbeat_enabled = message.get('heartbeat') is True
        is_resume = message['type'] == 'resume'
        token = message.get('token') if is_resume else None
        valid_token = (isinstance(token, str) and len(token) == 43 and token.isascii()
                       and all(c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-' for c in token))
        if is_resume:
            session = next((s for s in list(sessions) if valid_token and s.resume_token is not None
                            and secrets.compare_digest(s.resume_token, token)), None)
        else:
            session = codes.consume(message.get('code'))
        old_controller = None
        accepted = False
        if session is not None:
            async with session.controller_lock:
                allowed = session.active and (not is_resume or (session.owner is not None and valid_token
                          and session.resume_token is not None and secrets.compare_digest(session.resume_token, token)
                          and time.monotonic() < session.resume_deadline))
                if allowed and is_resume and session.controller is not None:
                    old_controller = session.controller
                    await _release_controller_locked(session, old_controller)
                    allowed = (session.active and session.owner is not None and session.resume_token is not None
                               and secrets.compare_digest(session.resume_token, token) and time.monotonic() < session.resume_deadline)
                if allowed and session.controller is None:
                    session.controller = ws
                    # Rotate on each successful pair/resume. Only bound players can resume.
                    session.resume_token = secrets.token_urlsafe(32) if session.owner is not None else None
                    session.resume_deadline = time.monotonic() + RESUME_TTL if session.resume_token else 0
                    session.color_poll_token = secrets.token_urlsafe(32)
                    session.color_delivery_ready = False
                    session.last_color_token = None
                    accepted = True
        if old_controller is not None:
            asyncio.create_task(close_retired_controller(old_controller, 'controller resumed'))
        if not accepted:
            session = None
            error = '자동 재연결 정보가 유효하지 않거나 만료됐어요.' if is_resume else '연결 코드가 유효하지 않거나 만료됐어요.'
            await ws.send_json({'type': 'pair_error', 'data': {'message': error}})
            await ws.close(code=1008)
            return
        watchdog = asyncio.create_task(input_watchdog(session, ws))
        await session.socket.send_json({'type': 'controller_connected', 'data': {}})
        if session.controller is not ws: return
        phase_snapshot = dict(controller_phase)
        await ws.send_json({'type': 'pair_ok', 'data': {'color_poll_token': session.color_poll_token, 'resume_token': session.resume_token, 'name':session.owner_name, 'phase':phase_snapshot}})
        if session.controller is not ws: return
        session.phase_ready = True
        if phase_snapshot['seq'] != controller_phase['seq']:
            await ws.send_json({'type':'controller_phase','data':dict(controller_phase)})
        if session.controller is not ws: return
        # A game change during pairing is sent after pair_ok, before game events.
        while session.game is not None:
            current_game = session.game
            data = {'game': current_game}
            if current_game == 'color_hunt' and session.owner_name is not None:
                data['name'] = session.owner_name
            await ws.send_json({'type': 'game_mode', 'data': data})
            if session.controller is not ws: return
            if session.game == current_game:
                break
        session.color_delivery_ready = True
        if session.game == 'color_hunt':
            await send_current_color_round(session)
        while True:
            try:
                message = await asyncio.wait_for(ws.receive_json(), timeout=HEARTBEAT_TIMEOUT) if heartbeat_enabled else await ws.receive_json()
            except asyncio.TimeoutError:
                # Color Hunt deliberately uses HTTP as a fallback for delayed WS.
                if (session.controller is ws and session.game == 'color_hunt' and session.color_last_poll is not None
                        and time.monotonic() - session.color_last_poll < HEARTBEAT_TIMEOUT):
                    continue
                raise
            if session.controller is not ws:
                break
            if session.resume_token is not None:
                session.resume_deadline = time.monotonic() + RESUME_TTL
            if (isinstance(message, dict) and message.get('type') == 'control'
                    and message.get('direction') in ('up', 'down', 'left', 'right', 'stop')):
                direction = message['direction']
                session.last_input = time.monotonic() if direction != 'stop' else None
                if session.input_handler:
                    x, y = {'up': (0, -1), 'down': (0, 1), 'left': (-1, 0), 'right': (1, 0), 'stop': (0, 0)}[direction]
                    await session.input_handler(x, y)
                else:
                    await session.socket.send_json({'type': 'control', 'data': {'direction': direction}})
            elif isinstance(message, dict) and message.get('type') == 'jump':
                if session.jump_handler:
                    await session.jump_handler()
            elif (isinstance(message, dict) and message.get('type') == 'fs_fire'
                  and session.game == 'finger_shoot' and session.active and session.shoot_handler):
                await session.shoot_handler()
            elif (isinstance(message, dict) and message.get('type') in ('sp_swing', 'sp_pose')
                  and session.game == 'sword_parry' and session.active and session.sword_handler):
                await session.sword_handler(message)      # 검 패링: 폰의 휘두름/기울기를 게임으로 넘긴다
            elif isinstance(message, dict) and message.get('type') == 'photo' and session.game == 'color_hunt' and session.photo_handler:
                data = message.get('data')
                image = data.get('image') if isinstance(data, dict) else None
                token = data.get('round_token') if isinstance(data, dict) else None
                if isinstance(image, str) and len(image) <= 670000 and isinstance(token, str) and 0 < len(token) <= 128:
                    await session.photo_handler({'image': image, 'round_token': token})
                elif isinstance(token, str) and 0 < len(token) <= 128:
                    await ws.send_json({'type':'color_event', 'data':{'type':'ch_photo_error', 'data':{'name':session.owner_name, 'round_token':token}}, 'run':color_run_id, 'round_token':token})
            elif isinstance(message, dict) and message.get('type') == 'motion':
                value = message.get('value')
                if (type(value) in (int, float) and value >= 0
                        and (type(value) is int or math.isfinite(value)) and session.motion_handler):
                    await session.motion_handler(min(value, 100.0))
            elif isinstance(message, dict) and message.get('type') == 'motion_status':
                ready = message.get('ready')
                if type(ready) is bool and session.game == 'red_light' and session.active:
                    changed = session.motion_ready != ready
                    session.motion_ready = ready
                    session.motion_last_status = time.monotonic() if ready else None
                    if changed:
                        await notify_motion_ready(session, ready)
                    try:
                        await session.socket.send_json({'type': 'motion_status', 'data': {'ready': ready}})
                    except (RuntimeError, WebSocketDisconnect):
                        pass
            elif isinstance(message, dict) and message.get('type') in ('tilt', 'move'):
                x, y = message.get('x'), message.get('y')
                if (type(x) in (int, float) and type(y) in (int, float)
                        and -1 <= x <= 1 and -1 <= y <= 1
                        and math.isfinite(x) and math.isfinite(y)):
                    session.last_input = time.monotonic()
                    if session.input_handler:
                        await session.input_handler(x, y)
                    else:
                        await session.socket.send_json({'type': message['type'], 'data': {'x': x, 'y': y}})
    except (WebSocketDisconnect, asyncio.TimeoutError):
        pass
    finally:
        if watchdog is not None:
            watchdog.cancel()
        if session is not None and await release_controller(session, ws):
            asyncio.create_task(close_retired_controller(ws, 'controller disconnected'))
