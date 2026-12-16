import asyncio
import json
import logging
import os
import time
from pathlib import Path

import qrcode
import qrcode.image.svg

from fastapi import HTTPException
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles

from games.red_light.game import RedLight
from games.tilt_ball.game import TiltBall
from games.monster_escape.game import MonsterEscape
from games.bomb_friend.game import BombGame
from games.ring_flight.game import RingFlight
from games.color_hunt.game import ColorHunt
from games.finger_shoot.game import FingerShoot
from games.sword_parry.game import SwordParry
from server.game_pages import render_game_page as build_game_page
from server.games.registry import GAME_REGISTRY
from server.match import Match
from server.preparation import GamePreparation
from server.standings import build_standings
from server.tilt_test import install_tilt_test
from server.remote_pairing import router as remote_pairing_router, issue_binding, remove_owner, remote_motion_ready, remote_controller_connected, broadcast_color_event, prepare_color_mode, broadcast_controller_phase, broadcast_bomb_status, send_sword_hand

class PublicStaticFiles(StaticFiles):
    async def get_response(self, path, scope):
        parts = path.replace("\\", "/").split("/")
        if any(part.startswith(".") for part in parts if part):
            raise HTTPException(status_code=404, detail="Not Found")
        response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "no-cache"
        return response



app = FastAPI()
if os.environ.get('PARTY_REMOTE_EXPERIMENT') == '1':
    app.include_router(remote_pairing_router)
install_tilt_test(app)
WEB = Path(__file__).resolve().parent.parent / "web"
GAMES = Path(__file__).resolve().parent.parent / "games"
MAX_PLAYERS = 4
hosts = []
players = {}   # {WebSocket: 닉네임}
game = None
total_scores = {}
match_task = None
active_match = None
preparation = None
GAME_RESULT_SECONDS = 4
LAST_GAME_RESULT_SECONDS = 3
INTERMISSION_SECONDS = 4
FINAL_SECONDS = 10
PREPARATION_SECONDS = 60

async def send_all(sockets, msg):
    text = json.dumps(msg)
    for s in list(sockets):
        try:
            await s.send_text(text)
        except Exception:
            pass


def roulette_active():
    return getattr(active_match, "roulette_active", False)


async def relay_remote_tilt(owner, x, y):
    if roulette_active():
        return
    if owner not in players or game is None or not game.running:
        return
    if isinstance(game, TiltBall):
        await game.on_message(players[owner], 'tilt', {'x': x, 'y': y})
    elif isinstance(game, MonsterEscape):
        await game.on_message(players[owner], 'me_move', {'x': x, 'y': y})
    elif isinstance(game, BombGame):
        await game.on_message(players[owner], 'bomb_move', {'x': x, 'z': y})
    elif isinstance(game, RingFlight):
        await game.on_message(players[owner], 'flight_input', {'turn': x, 'climb': -y, 'token': game.token})


async def relay_remote_jump(owner):
    if roulette_active():
        return
    if owner in players and isinstance(game, MonsterEscape) and game.running:
        await game.on_message(players[owner], 'me_jump', {})
    elif owner in players and isinstance(game, BombGame) and game.running:
        await game.on_message(players[owner], 'bomb_throw', {})


async def relay_remote_shoot(owner):
    if roulette_active():
        return
    current = game
    if owner not in players or not isinstance(current, FingerShoot) or not current.running or (preparation is not None and not current.practice):
        return
    name = players[owner]
    last = current.aim_updated_at.get(name)
    if last is not None and 0 <= time.monotonic() - last <= 1.5:
        current.shoot(name, current.aims[name])


async def relay_remote_sword(owner, message):
    if owner in players and isinstance(game, SwordParry) and game.running and (preparation is None or game.practice):
        await game.on_remote_message(players[owner], message)


async def relay_remote_motion(owner, value):
    if roulette_active():
        return
    if owner in players and isinstance(game, RedLight) and game.running and (preparation is None or game.practice):
        await game.on_motion(players[owner], value)


async def relay_remote_photo(owner, data):
    if roulette_active():
        return
    if owner in players and isinstance(game, ColorHunt) and game.running and (preparation is None or game.practice):
        await game.on_photo(players[owner], data)


async def to_hosts(msg):
    await send_all(hosts, msg)


async def to_everyone(msg):
    if msg.get("type") == "game_over":
        msg["ranking"] = msg.get("data", {}).get("rankings", [])

    if os.environ.get('PARTY_REMOTE_EXPERIMENT') == '1':
        current_game = game
        deadline = current_game.round_deadline if isinstance(current_game, ColorHunt) and msg.get('type') in {'ch_reveal', 'ch_round'} else None
        async def send_laptops():
            if isinstance(current_game, ColorHunt):
                if not hasattr(current_game, '_remote_broadcast_lock'):
                    current_game._remote_broadcast_lock = asyncio.Lock()
                # Keep laptop messages ordered even if a phone submits during a slow send.
                async with current_game._remote_broadcast_lock:
                    await send_all(hosts + list(players), msg)
            else:
                await send_all(hosts + list(players), msg)
        owners = set(players)
        if msg.get('type') == 'round_start':
            await asyncio.gather(send_laptops(), prepare_color_mode((msg.get('data') or {}).get('game_id'), owners), broadcast_controller_phase(msg, owners))
        else:
            # A slow host/laptop must not hold up delivery to the paired phone.
            await asyncio.gather(send_laptops(), broadcast_color_event(msg, deadline), broadcast_controller_phase(msg, owners), broadcast_bomb_status(msg, owners))
    else:
        await send_all(hosts + list(players), msg)


test_mode_override = None   # 호스트 화면의 버튼으로 바꾼 값. None이면 환경변수(PARTY_TEST_MODE)를 따른다


def test_mode_enabled():
    # 기본값은 환경변수(PARTY_TEST_MODE)이고, 호스트 화면의 '테스트 모드' 버튼으로 서버가 켜져 있는 동안 바꿀 수 있다.
    if test_mode_override is not None:
        return test_mode_override
    return os.environ.get('PARTY_TEST_MODE') == '1'


def controller_status_snapshot():
    # The host receives only names and booleans, never pairing credentials.
    return [{'name': name, 'connected': remote_controller_connected(owner)}
            for owner, name in list(players.items())]


async def send_lobby():
    enabled = test_mode_enabled()
    data = {
        "players": list(players.values()),
        "test_games": [{'id': game_id, 'name': info['name'], 'maps': info.get('test_maps', []), 'previews': info['test_map_previews'](len(players)) if 'test_map_previews' in info else [], 'previews_by_count': {n: info['test_map_previews'](n) for n in range(1, 5)} if game_id == 'monster_escape' else {}} for game_id, info in GAME_REGISTRY.items()] if enabled else [],
        "test_mode": enabled,
    }
    if os.environ.get('PARTY_REMOTE_EXPERIMENT') == '1':
        data['remote_controllers'] = True
        data['controller_status'] = controller_status_snapshot()
    await to_hosts({"type": "lobby", "data": data})
def virtual_names(real_names, count):
    if type(count) is not int or not 0 <= count <= MAX_PLAYERS - len(real_names):
        raise ValueError("가상 참가자 수가 올바르지 않아요.")
    names = []
    index = 1
    while len(names) < count:
        name = f"가상 참가자 {index}"
        if name not in real_names:
            names.append(name)
        index += 1
    return names


def make_match_game(match, info):
    global game

    connected = set(players.values())
    if not connected.intersection(match.players):
        return None
    connected.update(getattr(match, "virtual_players", ()))
    names = [name for name in match.players if name in connected]
    if not names:
        return None

    kwargs = {"map_name": match.selected_map_name} if match.selected_map_name is not None else {}
    game = info["game_class"](names, to_everyone, **kwargs)
    if hasattr(game, "virtual_players"):
        game.virtual_players = set(getattr(match, "virtual_players", ())) & set(names)
    if hasattr(game, "virtual_invincible"):
        game.virtual_invincible = test_mode_enabled() and getattr(match, "virtual_invincible", False)
    game.running = True
    return game
async def send_preparation_update(current):
    # 준비 상태를 수정한 쪽에서 current.lock을 잡고 호출합니다.
    if preparation is not current:
        return
    await to_everyone({"type": "preparation_update", "data": {
        "token": current.token,
        "players": sorted(current.players),
        "ready": sorted(current.ready),
        "remaining": current.remaining(),
    }})
async def handle_ready(ws, data):
    current = preparation
    if current is None or ws not in players or not isinstance(data, dict):
        return

    async with current.lock:
        if (
            preparation is current
            and ws in players
            and data.get("token") == current.token
            and current.remaining() > 0
        ):
            if current.mark_ready(players[ws]):
                await send_preparation_update(current)
async def prepare_match_round(match, game_id, info):
    global preparation, game

    connected = set(players.values())
    if not connected.intersection(match.players):
        return None
    connected.update(getattr(match, "virtual_players", ()))
    names = [name for name in match.players if name in connected]
    if not names:
        return False

    current = GamePreparation(names, PREPARATION_SECONDS)
    for name in getattr(match, "virtual_players", ()):
        current.mark_ready(name)
    preparation = current
    actual = game
    practice = None
    practice_task = None
    try:
        if game_id == "monster_escape" and isinstance(actual, MonsterEscape):
            practice = MonsterEscape(names, to_everyone, map_name=actual.map_name)
            practice.virtual_players = set(actual.virtual_players)
            practice.virtual_invincible = actual.virtual_invincible
            practice.running = True
            game = practice
        elif game_id == "bomb_friend" and isinstance(actual, BombGame):
            practice = BombGame(names, to_everyone, map_name=actual.world.map_name)
            practice.virtual_players = set(actual.virtual_players)
            practice.running = True
            game = practice
        elif game_id == "tilt_ball" and isinstance(actual, TiltBall):
            actual.preparation_data()
            practice = TiltBall(names, to_everyone, map_name=actual.maze.name)
            practice.virtual_players = set(actual.virtual_players)
            practice.running = True
            game = practice
        elif game_id == "red_light" and isinstance(actual, RedLight):
            practice = RedLight(names, to_everyone)
            practice.virtual_players = set(actual.virtual_players)
            practice.practice = True
            practice.running = True
            game = practice
        elif game_id == "color_hunt" and isinstance(actual, ColorHunt):
            practice = ColorHunt(names, to_everyone)
            practice.virtual_players = set(actual.virtual_players)
            practice.practice = True
            practice.running = True
            game = practice
        elif game_id == "finger_shoot" and isinstance(actual, FingerShoot):
            practice = FingerShoot(names, to_everyone)
            practice.virtual_players = set(actual.virtual_players)
            practice.practice = True
            practice.running = True
            game = practice
        elif game_id == "sword_parry" and isinstance(actual, SwordParry):
            practice = SwordParry(names, to_everyone)
            practice.virtual_players = set(actual.virtual_players)
            practice.running = True
            game = practice
        elif game_id == "ring_flight" and isinstance(actual, RingFlight):
            practice = RingFlight(names, to_everyone, map_name=actual.map_name)
            practice.virtual_players = set(actual.virtual_players)
            practice.running = True
            game = practice
        get_game_data = getattr(game, "preparation_data", None)
        game_data = get_game_data() if callable(get_game_data) else {}
        async with current.lock:
            await to_everyone({"type": "round_start", "data": {
                "game_id": game_id,
                "game_name": info["name"],
                "instructions": info.get("instructions", []),
                "guide": info.get("guide", {}),
                "round": match.completed_rounds + 1,
                "total_rounds": len(match.game_ids),
                "token": current.token,
                "players": sorted(current.players),
                "ready": sorted(current.ready),
                "remaining": current.remaining(),
                "game_data": game_data,
                "practice": practice is not None,
            }})

        if practice is not None:
            practice_task = asyncio.create_task(practice.run_practice(current.remaining))
        can_start = await current.wait()
        async with current.lock:
            return can_start and any(name in players.values() for name in current.players)
    finally:
        if practice is not None:
            try:
                if practice_task is not None:
                    practice_task.cancel()
                    await asyncio.gather(practice_task, return_exceptions=True)
                for name in set(actual.connected) - set(practice.connected):
                    await actual.remove_player(name)
            finally:
                game = actual
                if preparation is current:
                    preparation = None
            await to_everyone({"type": "practice_end", "data": {}})
        if preparation is current:
            preparation = None
async def send_match_start(match, game_id, info):
    if match.selected_game_id is None:
        remaining = [key for key in match.game_registry
                     if key not in match.game_ids[:match.completed_rounds]]
        duration = 2.5 if len(remaining) == 1 else 7.5
        match.roulette_active = True
        try:
            await to_everyone({"type": "game_roulette", "data": {
            "candidates": [{"id": key, "name": match.game_registry[key]["name"]} for key in remaining],
            "winner": game_id, "round": match.completed_rounds + 1,
            "total_rounds": len(match.game_ids), "seconds": duration,
            }})
            await asyncio.sleep(duration)
        finally:
            match.roulette_active = False
    return await prepare_match_round(match, game_id, info)


def standings_data(match):
    standings, winners = build_standings(match.total_scores, set(players.values()) | set(getattr(match, "virtual_players", ())))
    return {"standings": standings, "winners": winners}


async def notify_standings_change(name):
    current = active_match
    if current is None or name not in current.total_scores:
        return
    async with current.standings_lock:
        if active_match is current:
            await to_everyone({"type": "match_standings_update", "data": standings_data(current)})


async def send_match_result(match, game_id, result):
    # 마지막 게임은 자체 결과를 짧게 보고, 집계 후 최종 우승 화면으로 넘어간다.
    is_last = match.completed_rounds == len(match.game_ids)
    await asyncio.sleep(LAST_GAME_RESULT_SECONDS if is_last else GAME_RESULT_SECONDS)
    print("누적 점수:", match.total_scores, flush=True)
    async with match.standings_lock:
        await to_everyone({"type": "round_result", "data": {
            "game_id": game_id,
            "game_name": match.game_registry[game_id]["name"],
            "round": match.completed_rounds,
            "total_rounds": len(match.game_ids),
            "scores": result["scores"],
            "total_scores": dict(match.total_scores),
            "seconds": INTERMISSION_SECONDS,
            **standings_data(match),
        }})
    # 마지막 게임도 집계를 보여준 후에 최종 결과로 넘어간다.
    await asyncio.sleep(INTERMISSION_SECONDS)


async def send_match_over(match):
    print("대회 종료. 최종 점수:", match.total_scores, flush=True)
    async with match.standings_lock:
        await to_everyone({"type": "match_over", "data": {
            "total_scores": dict(match.total_scores),
            "seconds": FINAL_SECONDS,
            **standings_data(match),
        }})


async def run_match(match):
    global game, match_task, active_match
    return_to_lobby = False
    try:
        completed = await match.run_all(
            lambda game_id, info: make_match_game(match, info),
            lambda game_id, result: send_match_result(match, game_id, result),
            delay=0,
            on_start=lambda game_id, info: send_match_start(match, game_id, info),
        )
        if completed:
            await send_match_over(match)
            await asyncio.sleep(FINAL_SECONDS)
            return_to_lobby = True
        else:
            print('대회 취소됨', flush=True)
            await to_everyone({"type": "match_cancelled", "data": {}})
    except Exception:
        logging.exception("대회 진행 중 오류가 발생했습니다.")
        await to_everyone({"type": "match_error", "data": {"message": "대회 진행 중 오류가 발생했습니다."}})
    finally:
        game = None
        if active_match is match:
            active_match = None
        if return_to_lobby:
            # 폰 화면이 먼저 대기실로 돌아온 뒤에 호스트가 새 게임을 시작할 수 있게 한다.
            msg = {"type": "return_lobby", "data": {}}
            if os.environ.get('PARTY_REMOTE_EXPERIMENT') == '1':
                await asyncio.gather(send_all(list(players), msg), broadcast_controller_phase(msg, set(players)))
            else:
                await send_all(list(players), msg)
            if match_task is asyncio.current_task():
                match_task = None
            await to_hosts(msg)
            await send_lobby()



@app.websocket("/ws/host")
async def ws_host(ws: WebSocket):
    global game, match_task, active_match
    await ws.accept()
    hosts.append(ws)
    await send_lobby()
    try:
        while True:
            msg = json.loads(await ws.receive_text())
            if msg["type"] == "controller_status_query" and os.environ.get('PARTY_REMOTE_EXPERIMENT') == '1':
                await ws.send_json({'type': 'controller_status', 'data': controller_status_snapshot()})
            elif msg["type"] == "set_test_mode":
                global test_mode_override
                enabled = (msg.get("data") or {}).get("enabled")
                if type(enabled) is bool and not ((game is not None and game.running) or (match_task is not None and not match_task.done())):
                    test_mode_override = enabled
                    await send_lobby()
            elif msg["type"] == "start" and players and not (
                    (game is not None and game.running)
                    or (match_task is not None and not match_task.done())
            ):
                data = msg.get('data', {})
                if not isinstance(data, dict):
                    await ws.send_json({'type': 'start_error', 'data': {'message': '시작 요청이 올바르지 않아요.'}})
                    continue
                selected = data.get('game_id')
                selected_map = data.get("map_name")
                virtual_count = data.get("virtual_count", 0)
                if (selected is not None or selected_map is not None or "virtual_count" in data or "virtual_invincible" in data) and not test_mode_enabled():
                    await ws.send_json({'type': 'start_error', 'data': {'message': '게임 선택 테스트 모드가 꺼져 있어요.'}})
                    continue
                try:
                    real_names = list(players.values())
                    bots = virtual_names(real_names, virtual_count)
                    invincible = data.get("virtual_invincible", False)
                    if type(invincible) is not bool or (invincible and not bots):
                        raise ValueError("가상 참가자 무적 설정이 올바르지 않아요.")
                    match = Match(real_names + bots, GAME_REGISTRY, selected_game_id=selected, selected_map_name=selected_map)
                    match.virtual_players = tuple(bots)
                    match.virtual_invincible = invincible
                except ValueError as error:
                    print("대회를 시작할 수 없습니다:", error, flush=True)
                    await ws.send_json({"type": "start_error", "data": {"message": str(error)}})
                    continue
                active_match = match
                match_task = asyncio.create_task(run_match(match))
    except WebSocketDisconnect:
        hosts.remove(ws)


@app.websocket("/ws/player")
async def ws_player(ws: WebSocket):
    await ws.accept()
    try:
        while True:
            msg = json.loads(await ws.receive_text())
            if msg["type"] == "join":
                name = msg["data"]["name"].strip()[:12]
                if (
                    (game is not None and game.running)
                    or (match_task is not None and not match_task.done())
                    ):
                    await ws.send_json({
                        "type": "join_error",
                        "data": {"message": "대회가 끝난 뒤 참가해 주세요."}
                    })
                elif not name:


                    await ws.send_json({
                        "type": "join_error",
                        "data": {"message": "닉네임을 입력해 주세요."}
                    })
                elif name in players.values():
                    await ws.send_json({
                        "type": "join_error",
                        "data": {"message": "이미 사용 중인 닉네임입니다."}
                    })
                elif len(players) >= MAX_PLAYERS:
                    await ws.send_json({
                        "type": "join_error",
                        "data": {"message": "방이 가득 찼어요. 최대 4명까지 참가할 수 있어요."}
                    })
                else:
                    players[ws] = name
                    data = {"name": name}
                    if os.environ.get('PARTY_REMOTE_EXPERIMENT') == '1':
                        async def handle_remote_input(x, y):
                            await relay_remote_tilt(ws, x, y)
                        async def handle_remote_jump():
                            await relay_remote_jump(ws)
                        async def handle_remote_motion(value):
                            await relay_remote_motion(ws, value)
                        async def handle_remote_photo(data):
                            await relay_remote_photo(ws, data)
                        async def handle_remote_shoot():
                            await relay_remote_shoot(ws)
                        async def handle_remote_sword(message):
                            await relay_remote_sword(ws, message)
                        data['remote_bind_key'] = issue_binding(ws, handle_remote_input, handle_remote_jump, handle_remote_motion, handle_remote_photo, name, handle_remote_shoot, handle_remote_sword)
                    await ws.send_json({"type": "join_ok", "data": data})
                    await send_lobby()
            elif roulette_active():
                continue
            elif msg["type"] == "photo" and ws in players:
                if game is not None and hasattr(game, "on_photo"):
                    await game.on_photo(players[ws], msg.get("data"))
            elif msg["type"] == "ready":
                    await handle_ready(ws, msg.get("data"))
            elif msg["type"] == "remote_motion_query" and ws in players and os.environ.get('PARTY_REMOTE_EXPERIMENT') == '1':
                data = msg.get('data')
                ident = data.get('id') if isinstance(data, dict) else None
                if type(ident) is int and 0 <= ident <= 2147483647:
                    await ws.send_json({'type':'remote_motion_status', 'data':{'id':ident, 'ready':remote_motion_ready(ws)}})
            elif msg["type"] == "motion" and ws in players:
                if preparation is not None and not (isinstance(game, RedLight) and game.practice):
                    continue
                v = msg["data"]["value"]
                await to_hosts({"type": "motion", "data": {"name": players[ws], "value": v}})
                if game:
                    await game.on_motion(players[ws], v)
            elif msg["type"] == "sp_hand" and ws in players:
                data = msg.get("data")                       # 검 쓸어베기: 노트북 웹캠이 구분한 쥔 손을 폰에 전한다
                if isinstance(data, dict) and isinstance(game, SwordParry):
                    await send_sword_hand(ws, data.get("hand"))
            elif ws in players and game is not None and hasattr(game, "on_message"):
                # 위에서 처리하지 않은 메시지는 지금 진행 중인 게임이 직접 처리한다
                await game.on_message(players[ws], msg["type"], msg.get("data"))
    except WebSocketDisconnect:
        await remove_owner(ws)
        name = players.pop(ws, None)
        print('연결 끊김:', name, '| 남은 참가자:', list(players.values()), flush=True)

        if name is not None and game is not None and game.running:
            await game.remove_player(name)
            if not players and active_match is not None:
                for bot in active_match.virtual_players:
                    await game.remove_player(bot)

        current = preparation
        if name is not None and current is not None:
            async with current.lock:
                if preparation is current and name in current.players:
                    current.remove_player(name)
                    if not players and active_match is not None:
                        for bot in active_match.virtual_players:
                            current.remove_player(bot)
                    await send_preparation_update(current)

        if name is not None:
            await notify_standings_change(name)
        await send_lobby()



@app.get("/qr.svg")
def qr(url: str):
    img = qrcode.make(url, image_factory=qrcode.image.svg.SvgPathImage)
    return Response(img.to_string(), media_type="image/svg+xml")


@app.get("/")
def host_page():
    return build_game_page("host", GAME_REGISTRY, GAMES, WEB)


@app.get("/play")
def player_page():
    page = build_game_page("player", GAME_REGISTRY, GAMES, WEB)
    if os.environ.get('PARTY_REMOTE_EXPERIMENT') == '1':
        source = page.body.decode('utf-8')
        source = source.replace('<script src="/static/guide.js"></script>',
                                '<script>window.REMOTE_CONTROLLER_MODE = true;</script>\n<script src="/static/guide.js"></script>', 1)
        return HTMLResponse(source + '\n<script src="/static/remote-connection-ui.js?ui=20261206"></script>\n<script src="/static/remote-play.js?ui=20261206"></script>', headers={'Cache-Control':'no-store'})
    return page


app.mount("/static", PublicStaticFiles(directory=WEB), name="static")
for game_id in GAME_REGISTRY:
    client_dir = GAMES / game_id / "client"
    if client_dir.is_dir():
        app.mount(
            f"/game-assets/{game_id}",
            PublicStaticFiles(directory=client_dir),
            name=f"game-assets-{game_id}",
        )
