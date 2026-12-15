import asyncio

import pytest

from games.sword_parry import game as sp
from games.sword_parry.game import SwordParry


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


def duel_ready(g):
    """첫 거합 라운드를 시작한다. 반환: 라운드 정보."""
    g.t = 20.0
    g.step()
    assert g.duel is not None
    return g.duel


def open_round(g, direction="left", kind="attack"):
    """거합 라운드를 열고 신호가 나온 상태로 만든다. 방향과 종류(막기 attack / 빈틈 베기 opening)는 정해 준 것으로 바꾼다."""
    d = duel_ready(g)
    d["dir"] = direction
    d["kind"] = kind
    g.t = d["signal"]
    g.step()
    assert d["state"] == "signal"
    return d


def cut(g, name, d, rt=0.3, direction=None):
    """신호 뒤 rt초에 휘두른다."""
    return g.swing(name, direction or d["dir"], d["signal"] + rt)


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
    d = open_round(g, "right")
    g.t = d["signal"] + 0.3
    asyncio.run(g.on_message("가", "sp_swing", {"dir": "right"}))
    assert g.points["가"] == sp.DUEL_POINTS[0]
    g.phase = "count"
    g.t = d["signal"] + 0.4
    asyncio.run(g.on_message("나", "sp_swing", {"dir": "right"}))
    assert g.points["나"] == 0
    asyncio.run(g.on_message("가", "sp_swing", "garbage"))        # 이상한 값도 죽지 않는다


def _fast_sleep(real):
    async def fast(seconds):
        await real(min(seconds, 0.001))
    return fast


def test_full_run_with_bots_gives_result(monkeypatch):
    monkeypatch.setattr(sp, "COUNT_FROM", 1)
    monkeypatch.setattr(sp, "TICK", 0.001)
    sent = []

    async def broadcast(msg):
        sent.append(msg)

    g = SwordParry(["가", "봇"], broadcast, seed=2)
    g.virtual_players = {"봇"}
    import time as _t
    base = _t.monotonic()
    g.clock = lambda: base + (_t.monotonic() - base) * 100         # 시간을 100배 빠르게 돌린다
    monkeypatch.setattr(asyncio, "sleep", _fast_sleep(asyncio.sleep))
    result = asyncio.run(g.run())
    assert set(result["ranking"]) == {"가", "봇"}
    assert result["scores"][result["ranking"][0]] == 1000
    assert result["results"]["봇"]["points"] > 0
    assert sent[-1]["type"] == "sp_over"
    states = [m["data"] for m in sent if m["type"] == "sp_state"]
    assert all(s["attack"] is None for s in states)                  # 적 공격(막기) 장면은 없다. 거합 한 가지다
    assert sum(1 for s in states for e in s["events"] if e["type"] == "duel_result") == sp.DUEL_ROUNDS
    assert any(s["counters"] for s in states)                         # 제대로 벤 사람에게 반격 찬스가 열렸다
    assert g.duel_done and g.finished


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
        rd = open_round(game, 'left')
        game.t = rd['signal'] + 0.3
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
                until(lambda: game.points['가람'] == sp.DUEL_POINTS[0])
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


def test_hit_opens_counter_opposite_and_counter_scores():
    g, _ = make()
    d = open_round(g, "left")
    assert cut(g, "가", d) == "duel_hit"
    c = g.counters["가"]
    assert c["dir"] == "right" and "나" not in g.counters             # 벤 방향의 반대쪽, 벤 사람에게만
    assert g.swing("가", "up", c["start"] + 0.1) is None              # 틀린 방향은 인정 안 되고 감점도 없다 (찬스는 남는다)
    before = g.points["가"]
    assert g.swing("가", "right", c["until"] - 0.05) == "counter"
    assert g.points["가"] - before == sp.COUNTER_POINTS["perfect"] and g.kills["가"] == 2 and "가" not in g.counters
    assert g.swing("가", "right", c["until"]) is None                 # 찬스는 한 번뿐


def test_counter_direction_is_opposite_for_every_direction():
    for dr, opp in (("up", "down"), ("down", "up"), ("left", "right"), ("right", "left")):
        g, _ = make()
        d = open_round(g, dr)
        cut(g, "가", d)
        assert g.counters["가"]["dir"] == opp


def test_counter_grade_follows_circle_timing():
    for off, want, pts in ((-0.05, "perfect", 3), (-0.4, "good", 2), (0.04, "perfect", 3)):
        g, _ = make()
        d = open_round(g, "left")
        cut(g, "가", d)
        c = g.counters["가"]
        before = g.points["가"]
        t = c["until"] + off
        assert g.swing("가", c["dir"], t) == "counter"
        assert g.points["가"] - before == pts
        ev = [e for e in g.events if e.get("kind") == "counter"][-1]
        assert ev["grade"] == want


def test_counter_expires_after_window_and_grace():
    g, _ = make()
    d = open_round(g, "left")
    cut(g, "가", d)
    until = g.counters["가"]["until"]
    g.t = until + 0.01
    g.step()
    assert "가" in g.counters                                         # 끝난 직후 0.05초는 아직 인정한다
    g.t = until + sp.COUNTER_GRACE + 0.01
    g.step()
    assert "가" not in g.counters
    assert g.swing("가", "right", until + 0.2) is None


def test_diagonal_swing_accepts_second_direction():
    """대각선으로 휘두르면 두 방향 중 하나만 맞아도 인정한다 (거합과 반격 모두)."""
    g, _ = make()
    d = open_round(g, "up")
    assert g.swing("가", "left", d["signal"] + 0.3, alt="up") == "duel_hit"
    assert g.swing("나", "left", d["signal"] + 0.35, alt="right") == "duel_wrong"          # 둘 다 틀리면 틀림
    c = g.counters["가"]
    other = "left" if c["dir"] != "left" else "right"
    assert g.swing("가", other, c["until"] - 0.1, alt=c["dir"]) == "counter"


def test_counter_does_not_block_next_round_and_game_waits_for_it():
    g, _ = make()
    g.duel_index = sp.DUEL_ROUNDS - 1
    d = open_round(g, "left")
    cut(g, "가", d)
    cut(g, "나", d, 0.4)
    g.t = d["timeout"]
    g.step()
    g.t = g.duel["result_until"]
    g.step()
    assert g.duel_done and not g.counters and g.finished


def test_snapshot_has_duel_and_no_attack():
    g, _ = make()
    open_round(g, "left")
    snap = g.snapshot()
    assert snap["attack"] is None and snap["duel"]["state"] == "signal" and snap["duel"]["dir"] == "left"
    assert "ring" not in snap["duel"]                                 # 거합에는 줄어드는 원이 없다


def test_duel_hides_direction_until_signal_and_flips_state_on_time():
    g, _ = make()
    d = duel_ready(g)
    assert g.snapshot()["duel"]["dir"] is None and g.snapshot()["duel"]["state"] == "wait"
    g.t = d["signal"] - 0.01
    g.step()
    assert g.snapshot()["duel"]["dir"] is None
    g.t = d["signal"]
    g.step()
    snap = g.snapshot()
    assert snap["duel"]["state"] == "signal" and snap["duel"]["dir"] == d["dir"]
    assert [e for e in snap["events"] if e["type"] == "signal"] == [{"type": "signal", "round": 1, "kind": d["kind"], "dir": d["dir"]}]
    g2, _ = make()
    d2 = duel_ready(g2)
    g2.t = d2["signal"] - 0.02
    assert 0 < g2.wake_delay() <= 0.02 + 1e-9                          # 신호 순간에 맞춰 깨어난다


def test_duel_foul_before_signal_and_grace_period():
    g, _ = make()
    d = duel_ready(g)
    assert g.swing("가", "left", d["ready"] + sp.DUEL_GRACE - 0.1) is None      # 시작 직후의 움직임은 반칙이 아니다
    assert g.points["가"] == 0
    assert g.swing("가", "left", d["ready"] + sp.DUEL_GRACE + 0.1) == "foul"
    assert g.points["가"] == -1 and g.bad["가"] == 1 and "가" in d["foul"]
    assert g.swing("가", "left", d["ready"] + sp.DUEL_GRACE + 0.3) is None      # 같은 라운드에 두 번 감점하지 않는다
    assert g.points["가"] == -1
    # 신호 뒤에도 반칙한 사람은 잠깐 못 휘두르고, 그 뒤에는 벨 수 있다
    assert g.swing("가", d["dir"], d["signal"] + 0.3) is None
    assert g.swing("가", d["dir"], d["signal"] + sp.DUEL_FOUL_LOCK + 0.05) == "duel_hit"
    assert any(e["type"] == "duel_foul" and e["name"] == "가" for e in g.events)


def test_duel_too_fast_after_signal_is_a_foul():
    g, _ = make()
    d = duel_ready(g)
    assert g.swing("가", d["dir"], d["signal"] + sp.DUEL_MIN_RT - 0.03) == "foul"
    assert g.swing("나", d["dir"], d["signal"] + sp.DUEL_MIN_RT + 0.03) == "duel_hit"


def test_duel_order_points_and_first_hit_shortens_timeout():
    g, _ = make(("가", "나", "다", "라"))
    d = duel_ready(g)
    g.t = d["signal"]
    g.step()
    assert g.swing("나", d["dir"], d["signal"] + 0.30) == "duel_hit"
    assert d["timeout"] <= d["signal"] + 0.30 + sp.DUEL_AFTER_FIRST + 1e-9         # 먼저 벤 뒤에는 서둘러야 한다
    assert g.swing("가", d["dir"], d["signal"] + 0.45) == "duel_hit"
    assert g.swing("라", d["dir"], d["signal"] + 0.60) == "duel_hit"
    assert g.swing("다", d["dir"], d["signal"] + 0.70) == "duel_hit"
    assert [g.points[n] for n in ("나", "가", "라", "다")] == [3, 2, 1, 0]
    assert d["order"] == ["나", "가", "라", "다"] and g.kills["나"] == 1 and g.kills["가"] == 0
    assert g.swing("나", d["dir"], d["signal"] + 0.8) is None                      # 한 라운드에 한 번만
    g.t = d["signal"] + 0.75
    g.step()
    assert g.duel["state"] == "result"                                             # 모두 베면 바로 끝난다
    ev = [e for e in g.events if e["type"] == "duel_result"][-1]
    assert ev["winner"] == "나" and ev["order"][0] == "나" and ev["rt"]["나"] == 0.3


def test_duel_wrong_direction_penalty_lock_and_second_wrong_ends_chances():
    g, _ = make()
    d = duel_ready(g)
    g.t = d["signal"]
    g.step()
    wrong = next(x for x in sp.DIRS if x != d["dir"])
    assert g.swing("가", wrong, d["signal"] + 0.3) == "duel_wrong"
    assert g.points["가"] == -1 and g.bad["가"] == 1
    assert g.swing("가", d["dir"], d["signal"] + 0.4) is None                      # 틀린 뒤 잠깐은 못 휘두른다
    assert g.swing("가", wrong, d["signal"] + 0.3 + sp.DUEL_WRONG_LOCK + 0.01) == "duel_wrong"
    assert g.points["가"] == -2
    assert g.swing("가", d["dir"], d["signal"] + 1.2) is None                      # 두 번 틀리면 이 라운드는 끝
    assert g.swing("나", wrong, d["signal"] + 0.5, alt=d["dir"]) == "duel_hit"     # 대각선은 한쪽만 맞아도 인정


def test_duel_rounds_run_until_finished():
    g, _ = make()
    duel_ready(g)
    seen_dirs = []
    for rnd in range(sp.DUEL_ROUNDS):
        d = g.duel
        assert d["id"] == rnd
        seen_dirs.append(d["dir"])
        g.t = d["signal"]
        g.step()
        if rnd == 0:
            assert g.swing("가", d["dir"], d["signal"] + 0.3) == "duel_hit"
        g.t = d["timeout"]
        g.step()
        assert g.duel["state"] == "result"
        g.t = g.duel["result_until"]
        g.step()
        assert g.duel is None
        assert g.duel_done == (rnd == sp.DUEL_ROUNDS - 1)
        if rnd < sp.DUEL_ROUNDS - 1:
            g.t = g.duel_next_at
            g.step()                                                  # 다음 라운드 시작
    assert g.points["가"] == 3 - (sp.DUEL_ROUNDS - 1) and g.points["나"] == -sp.DUEL_ROUNDS
    g.t += 5                                                          # 반격 찬스가 지나가면 끝난다
    g.step()
    assert g.finished
    assert all(a != b for a, b in zip(seen_dirs, seen_dirs[1:]))     # 같은 방향이 연달아 나오지 않는다


def test_duel_ignores_late_events_and_unknown_players():
    g, _ = make()
    d = duel_ready(g)
    assert g.swing("없는사람", "left", d["signal"] + 0.5) is None
    g.t = d["signal"]
    g.step()
    g.t = d["timeout"]
    g.step()
    assert g.duel["state"] == "result"
    assert g.swing("가", d["dir"], d["timeout"] + 0.1) is None                     # 결과를 보여 주는 동안은 무시


def test_opening_round_has_no_counter_and_kinds_are_random():
    g, _ = make()
    d = open_round(g, "left", "opening")
    assert g.snapshot()["duel"]["kind"] == "opening"
    assert cut(g, "가", d) == "duel_hit"
    assert not g.counters                                             # 빈틈 베기는 바로 쓰러뜨리므로 반격 찬스가 없다
    ev = [e for e in g.events if e["type"] == "duel_hit"][-1]
    assert ev["kind"] == "opening" and any(e["type"] == "signal" and e["kind"] == "opening" for e in g.events)
    kinds = set()
    for seed in range(30):
        h, _ = make(seed=seed)
        kinds.add(duel_ready(h)["kind"])
    assert kinds == {"attack", "opening"}
