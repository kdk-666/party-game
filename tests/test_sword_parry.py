import asyncio

import pytest

from games.sword_parry import game as sp
from games.sword_parry.game import SwordParry, make_plan


def make(names=("가", "나"), seed=1):
    sent = []

    async def broadcast(msg):
        sent.append(msg)

    g = SwordParry(list(names), broadcast, seed=seed)
    g.phase = "play"
    g.t = 0.0
    g.clock = lambda: g.t
    g.t0 = 0.0
    return g, sent


def start_attack(g, direction="left", feint=False, kind="attack"):
    g.plan[g.next_index].update(dir=direction, feint=feint and kind == "attack", kind=kind)
    g.t = g.plan[g.next_index]["start"]
    g.step()
    return g.current


def test_plan_has_valid_attacks():
    import random
    plan = make_plan(random.Random(3))
    assert len(plan) == sp.ATTACKS
    assert all(a["dir"] in sp.DIRS for a in plan)
    assert {a["kind"] for a in plan} == {"attack", "opening"}
    assert all(not a["feint"] for a in plan if a["kind"] == "opening")
    assert not plan[0]["feint"] and not plan[1]["feint"]
    assert all(not (a["feint"] and b["feint"]) for a, b in zip(plan, plan[1:]))
    assert all(plan[i]["dir"] != plan[i + 1]["dir"] or plan[i + 1]["dir"] != plan[i + 2]["dir"] for i in range(len(plan) - 2))
    assert all(b["start"] > a["strike"] + sp.LATE for a, b in zip(plan, plan[1:]))   # 공격이 겹치지 않는다


def test_timing_grades():
    g, _ = make()
    a = start_attack(g, "left")
    assert g.swing("가", "left", a["strike"] + 0.05) == "perfect"
    assert g.swing("나", "left", a["strike"] - 0.25) == "good"
    assert g.points == {"가": 3, "나": 2}
    g2, _ = make()
    a = start_attack(g2, "left")
    assert g2.swing("가", "left", a["strike"] - 0.45) == "ok"


def test_wrong_direction_and_window():
    g, _ = make()
    a = start_attack(g, "left")
    assert g.swing("가", "right", a["strike"]) == "wrong"
    assert g.points["가"] == -1 and g.bad["가"] == 1
    assert g.swing("가", "left", a["strike"]) is None            # 공격마다 처음 한 번만 인정
    assert g.swing("나", "left", a["strike"] - 0.8) is None      # 너무 이르면 무시, 기회는 남는다
    assert g.swing("나", "left", a["strike"] + 0.5) is None      # 너무 늦으면 무시
    assert g.swing("나", "sideways", a["strike"]) is None


def test_no_swing_when_no_attack():
    g, _ = make()
    assert g.swing("가", "left", 0.2) is None


def test_feint_rewards_patience_and_punishes_swing():
    g, _ = make()
    a = start_attack(g, "up", feint=True)
    assert g.swing("가", "up", a["strike"]) == "feint_hit"
    g.t = a["strike"] + sp.LATE
    g.step()
    assert g.points == {"가": -1, "나": 2}                       # 나는 참았다
    assert g.current is None


def test_miss_gets_you_hit_for_minus_one():
    g, _ = make()
    a = start_attack(g, "down")
    g.t = a["strike"] + sp.LATE
    g.step()
    assert g.points == {"가": -1, "나": -1} and g.bad == {"가": 1, "나": 1}


def test_parry_opens_counter_and_counter_scores():
    g, _ = make()
    a = start_attack(g, "left")
    assert g.swing("가", "left", a["strike"]) == "perfect"
    c = g.counters["가"]
    assert "나" not in g.counters and c["until"] > a["strike"] + 0.3
    other = next(d for d in sp.DIRS if d != c["dir"])
    assert g.swing("가", other, a["strike"] + 0.1) is None          # 틀린 방향은 인정 안 됨, 찬스는 남는다
    assert g.swing("가", c["dir"], c["until"] - 0.05) == "counter"
    assert g.points["가"] == 3 + 3 and g.kills["가"] == 1 and "가" not in g.counters
    assert g.swing("가", c["dir"], c["until"]) is None        # 찬스는 한 번뿐


def test_counter_expires_and_failed_parry_gives_none():
    g, _ = make()
    a = start_attack(g, "left")
    g.swing("가", "right", a["strike"])                               # 틀림 -> 반격 찬스 없음
    assert "가" not in g.counters
    g.swing("나", "left", a["strike"])
    until = g.counters["나"]["until"]
    g.t = until + 0.01
    g.step()
    assert "나" in g.counters                                         # 끝난 직후 0.05초는 아직 인정한다
    g.t = until + 0.06
    g.step()
    assert "나" not in g.counters


def test_opening_kill_and_failures():
    g, _ = make(("가", "나", "다"))
    a = start_attack(g, "up", kind="opening")
    assert g.swing("가", "up", a["strike"] - 0.05) == "perfect"
    assert g.kills["가"] == 1 and "가" not in g.counters             # 빈틈 공격에는 반격 찬스가 없다
    assert g.swing("나", "down", a["strike"]) == "wrong"
    g.t = a["strike"] + sp.LATE
    g.step()
    assert g.points == {"가": 3, "나": -1, "다": -1}                  # 다는 놓쳐서 반격당함


def test_snapshot_has_kind_counters_and_swing_events():
    g, _ = make()
    a = start_attack(g, "left")
    g.swing("가", "left", a["strike"])
    snap = g.snapshot()
    assert snap["attack"]["kind"] == "attack" and "가" in snap["counters"]
    assert any(e["type"] == "swing" for e in snap["events"])
    assert any(e["type"] == "verdict" and e["kind"] == "attack" for e in snap["events"])


def test_ranking_tiebreakers_and_scores():
    g, _ = make(("가", "나", "다", "라"))
    g.points = {"가": 5, "나": 5, "다": 5, "라": 9}
    g.bad = {"가": 2, "나": 1, "다": 1, "라": 0}
    g.err_sum = {"가": 0.1, "나": 0.4, "다": 0.2, "라": 0.1}
    g.timed = {"가": 1, "나": 1, "다": 1, "라": 1}
    assert g.ranking() == ["라", "다", "나", "가"]
    assert g.scores() == {"라": 1000, "다": 700, "나": 500, "가": 300}


def test_on_message_uses_server_clock_and_phase():
    g, _ = make()
    a = start_attack(g, "right")
    g.t = a["strike"]
    asyncio.run(g.on_message("가", "sp_swing", {"dir": "right"}))
    assert g.points["가"] == 3
    g.phase = "count"
    g.t = a["strike"]
    asyncio.run(g.on_message("나", "sp_swing", {"dir": "right"}))
    assert g.points["나"] == 0
    asyncio.run(g.on_message("가", "sp_swing", "garbage"))        # 이상한 값도 죽지 않는다


def test_full_run_with_bots_gives_result(monkeypatch):
    monkeypatch.setattr(sp, "COUNT_FROM", 1)
    monkeypatch.setattr(sp, "TICK", 0.001)
    sent = []

    async def broadcast(msg):
        sent.append(msg)

    g = SwordParry(["가", "봇"], broadcast, seed=2)
    g.virtual_players = {"봇"}
    # 시간을 100배 빠르게 돌린다
    import time as _t
    base = _t.monotonic()
    g.clock = lambda: base + (_t.monotonic() - base) * 100
    monkeypatch.setattr(asyncio, "sleep", _fast_sleep(asyncio.sleep))
    result = asyncio.run(g.run())
    assert set(result["ranking"]) == {"가", "봇"}
    assert result["scores"][result["ranking"][0]] == 1000
    assert result["results"]["봇"]["points"] > 0
    assert sent[-1]["type"] == "sp_over"
    assert any(m["type"] == "sp_state" and m["data"]["attack"] for m in sent)


def _fast_sleep(real):
    async def fast(seconds):
        await real(min(seconds, 0.001))
    return fast


def test_registered_in_registry():
    from server.games.registry import GAME_REGISTRY
    assert "sword_parry" in GAME_REGISTRY


def test_remote_controller_swing_and_pose_reach_only_paired_player(monkeypatch):
    """원격 컨트롤러: 폰이 보낸 sp_swing/sp_pose가 짝지어진 참가자에게만 적용된다."""
    import time
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    import server.main as main
    from server import remote_pairing
    from server.remote_pairing import router

    monkeypatch.setenv('PARTY_REMOTE_EXPERIMENT', '1')
    monkeypatch.setattr(main, 'game', None)
    monkeypatch.setattr(main, 'preparation', None)
    app = FastAPI()
    app.include_router(router)
    app.add_api_websocket_route('/ws/player', main.ws_player)

    async def broadcast(_):
        pass

    def until(predicate):
        deadline = time.monotonic() + 2
        while not predicate() and time.monotonic() < deadline:
            time.sleep(0.01)
        assert predicate()

    with TestClient(app) as client, client.websocket_connect('/ws/player') as a, client.websocket_connect('/ws/player') as b:
        a.send_json({'type': 'join', 'data': {'name': '가람'}})
        ka = a.receive_json()['data']['remote_bind_key']
        b.send_json({'type': 'join', 'data': {'name': '나래'}})
        b.receive_json()
        game = SwordParry(['가람', '나래'], broadcast, seed=1)
        game.phase = 'play'
        game.running = True
        game.t = 0.0
        game.clock = lambda: game.t
        game.t0 = 0.0
        a_attack = start_attack(game, 'left')
        game.t = a_attack['strike']
        monkeypatch.setattr(main, 'game', game)
        with client.websocket_connect('/ws/remote-display') as da:
            code = da.receive_json()['data']['code']
            da.send_json({'type': 'bind', 'key': ka})
            assert da.receive_json()['type'] == 'direct_bound'
            with client.websocket_connect('/ws/remote-controller') as phone:
                phone.send_json({'type': 'pair', 'code': code})
                assert phone.receive_json()['type'] == 'pair_ok'
                assert da.receive_json()['type'] == 'controller_connected'
                for session in list(remote_pairing.sessions):
                    session.game = 'sword_parry'                         # 실제로는 게임 시작 때 서버가 지정한다
                phone.send_json({'type': 'sp_pose', 'x': 0.5, 'y': -0.25})
                until(lambda: game.poses['가람'] == [0.5, -0.25])
                phone.send_json({'type': 'sp_swing', 'dir': 'left'})
                until(lambda: game.points['가람'] == 3)
                assert game.points['나래'] == 0 and game.poses['나래'] == [0.0, 0.0]


def test_pose_message_validation_and_snapshot():
    g, _ = make()
    asyncio.run(g.on_message("가", "sp_pose", {"x": 5, "y": -9}))            # 범위를 벗어나면 -1~1로 자른다
    assert g.poses["가"] == [1.0, -1.0]
    asyncio.run(g.on_message("가", "sp_pose", {"x": "a", "y": 0}))           # 이상한 값은 무시
    asyncio.run(g.on_message("가", "sp_pose", {"x": float("nan"), "y": 0}))
    asyncio.run(g.on_message("가", "sp_pose", {"x": True, "y": 0}))
    assert g.poses["가"] == [1.0, -1.0]
    asyncio.run(g.on_message("없는사람", "sp_pose", {"x": 0.3, "y": 0.3}))
    assert "없는사람" not in g.poses
    assert g.snapshot()["poses"]["가"] == [1.0, -1.0]
    g.phase = "over"
    asyncio.run(g.on_message("나", "sp_pose", {"x": 0.3, "y": 0.3}))
    assert g.poses["나"] == [0.0, 0.0]


def test_remote_controller_page_supports_sword_parry():
    from pathlib import Path
    root = Path(__file__).resolve().parent.parent
    html = (root / "web" / "remote-controller.html").read_text(encoding="utf-8")
    assert "/game-assets/sword_parry/swing.js" in html and "sword-panel" in html
    assert "sword_parry" in (root / "web" / "remote-controller-ui.js").read_text(encoding="utf-8")


def test_swing_during_countdown_sends_test_swing_message():
    """카운트다운 중 휘두름은 점수에 영향이 없고, 본인 화면에서 소리를 낼 수 있게 sp_test_swing을 보낸다."""
    g, sent = make()
    g.phase = "count"
    asyncio.run(g.on_message("가", "sp_swing", {"dir": "left"}))
    asyncio.run(g.on_message("가", "sp_swing", {"dir": "nope"}))
    assert [m for m in sent if m["type"] == "sp_test_swing"] == [{"type": "sp_test_swing", "data": {"name": "가", "dir": "left"}}]
    assert g.points["가"] == 0


def test_diagonal_swing_accepts_second_direction():
    """대각선으로 휘두르면 두 방향 중 하나만 맞아도 인정한다 (막기와 반격 모두)."""
    g, _ = make()
    a = start_attack(g, "up")
    assert g.swing("가", "left", a["strike"], alt="up") in ("perfect", "good", "ok")
    assert g.swing("나", "left", a["strike"], alt="right") == "wrong"          # 둘 다 틀리면 틀림
    c = g.counters["가"]
    other = "left" if c["dir"] != "left" else "right"
    assert g.swing("가", other, a["strike"] + 0.2, alt=c["dir"]) == "counter"


def test_counter_direction_is_opposite_of_block():
    for d, opp in (("up", "down"), ("down", "up"), ("left", "right"), ("right", "left")):
        g, _ = make()
        a = start_attack(g, d)
        g.swing("가", d, a["strike"])
        assert g.counters["가"]["dir"] == opp


def test_counter_grade_follows_circle_timing():
    for off, want, pts in ((-0.05, "perfect", 3), (-0.4, "good", 2), (0.04, "perfect", 3)):
        g, sent = make()
        a = start_attack(g, "left")
        g.swing("가", "left", a["strike"])
        c = g.counters["가"]
        before = g.points["가"]
        assert g.swing("가", c["dir"], c["until"] + off) == "counter"
        assert g.points["가"] - before == pts
        ev = [e for e in g.events if e.get("kind") == "counter"][-1]
        assert ev["grade"] == want
