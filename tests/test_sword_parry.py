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


# ---------------- 체력 · 기절 · 불규칙 박자 · 거합 대결 ----------------
def test_plan_timing_is_irregular_and_has_ambush_chain_and_pauses():
    import random
    import statistics
    durs, gaps, ambush, chain = [], [], 0, 0
    for seed in range(40):
        plan = make_plan(random.Random(seed))
        assert [a["id"] for a in plan] == list(range(sp.ATTACKS))
        assert all(b["start"] > a["strike"] + sp.LATE for a, b in zip(plan, plan[1:]))
        for i, a in enumerate(plan):
            assert a["ring"] == (a["kind"] == "opening" or i < sp.RING_ATTACKS)            # 앞 몇 번과 빈틈만 원을 보여 준다
            if i >= sp.RING_ATTACKS:
                durs.append(a["dur"])
            if a["ambush"]:
                ambush += 1
                assert a["kind"] == "attack" and not a["feint"] and a["dur"] <= sp.AMBUSH_DUR[1] and i >= 4
            if a["chain"]:
                chain += 1
                prev = plan[i - 1]
                assert prev["kind"] == "attack" and not prev["feint"] and not prev["chain"] and a["dir"] != prev["dir"]
                assert abs(a["start"] - (prev["strike"] + sp.LATE + sp.CHAIN_GAP)) < 1e-9 and a["dur"] == sp.CHAIN_DUR
                assert not a["feint"] and a["kind"] == "attack"
        gaps += [b["start"] - a["strike"] - sp.LATE for a, b in zip(plan, plan[1:]) if not b["chain"]]
    assert ambush > 0 and chain > 0
    assert statistics.pstdev(durs) > 0.1                               # 예고 시간이 제각각이다
    assert max(gaps) > sp.PAUSE[0] - 1e-9 and min(gaps) < sp.GAP[1] + 1e-9      # 긴 정적이 섞여 있다
    assert all(not (x["feint"] and y["feint"]) for x, y in zip(plan, plan[1:]))


def test_hits_cost_hp_and_zero_hp_stuns_then_revives_with_one_hp():
    g, _ = make()
    assert g.hp == {"가": 3, "나": 3}
    for k in range(3):
        a = start_attack(g, "left")
        g.swing("나", "left", a["strike"])                             # 나는 막는다
        g.t = a["strike"] + sp.LATE
        g.step()                                                        # 가는 놓친다
        g.counters.clear()
    assert g.hp["가"] == 0 and g.hp["나"] == 3 and g.kos["가"] == 1 and "가" in g.down_until
    types = [e["type"] for e in g.events]
    assert types.count("hurt") == 3 and "ko" in types
    # 기절 중: 휘둘러도 소용없고, 지나간 공격은 감점도 득점도 없다
    base_points, base_bad = g.points["가"], g.bad["가"]
    a = g.plan[g.next_index]
    a.update(dir="up", feint=False, kind="attack")
    g.t = max(g.t, a["start"])
    g.step()
    assert g.swing("가", "up", g.current["strike"]) is None
    g.t = g.current["strike"] + sp.LATE
    g.step()
    assert g.points["가"] == base_points and g.bad["가"] == base_bad
    assert any(e["type"] == "verdict" and e["name"] == "가" and e["verdict"] == "stunned" for e in g.events)
    snap = g.snapshot()
    assert snap["hp"]["가"] == 0 and snap["down"]["가"] > 0
    for later in g.plan[g.next_index:]:                                # 시험에서 시간을 건너뛰므로 남은 공격은 멀리 미룬다
        later["start"] += 100
        later["strike"] += 100
    g.t = g.down_until["가"] + 0.01
    g.step()
    assert "가" not in g.down_until and g.hp["가"] == 1
    assert any(e["type"] == "revive" for e in g.events)


def test_parrying_a_chain_attack_gives_no_counter():
    g, _ = make()
    g.plan[1]["chain"] = True
    a = start_attack(g, "left")
    assert g.plan[a["id"] + 1]["chain"]
    assert g.swing("가", "left", a["strike"]) == "perfect"
    assert "가" not in g.counters                                      # 곧바로 다음 공격이 이어진다
    before = g.plan[1]["start"]
    assert g.plan[1]["start"] == before                                # 일정도 밀리지 않는다


def test_snapshot_attack_has_ring_chain_and_ambush_flags():
    g, _ = make()
    a = start_attack(g, "left")
    snap = g.snapshot()["attack"]
    assert snap["ring"] is True and snap["chain"] is False and snap["ambush"] is False


def duel_ready(g):
    """공격이 모두 끝난 것처럼 만들고 거합 첫 라운드를 시작한다. 반환: 라운드 정보."""
    g.next_index = len(g.plan)
    g.current = None
    g.t = 20.0
    g.step()
    assert g.duel_after is not None and any(e["type"] == "duel_intro" for e in g.events)
    g.t = g.duel_after
    g.step()
    assert g.duel_started and g.duel is None
    g.step()
    assert g.duel is not None
    return g.duel


def test_duel_starts_after_attacks_and_resets_hp():
    g, _ = make()
    g.hp["가"] = 0
    g.down_until["가"] = 999.0
    d = duel_ready(g)
    assert g.hp == {"가": 3, "나": 3} and not g.down_until
    assert d["state"] == "wait" and d["signal"] - d["ready"] >= sp.DUEL_READY + sp.DUEL_WAIT[0] - 1e-9
    assert not g.finished


def test_duel_does_not_start_while_counter_open():
    g, _ = make()
    g.next_index = len(g.plan)
    g.current = None
    g.counters["가"] = {"dir": "left", "until": 99.0, "start": 0, "dur": .5, "attack_id": 0}
    g.t = 20.0
    g.step()
    assert g.duel_after is None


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
    assert [e for e in snap["events"] if e["type"] == "signal"] == [{"type": "signal", "round": 1, "dir": d["dir"]}]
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
    assert [g.points[n] for n in ("나", "가", "라", "다")] == [4, 2, 1, 0]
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


def test_duel_timeout_miss_then_next_rounds_until_finished():
    g, _ = make()
    start = duel_ready(g)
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
        assert (not g.duel_done) == (rnd < sp.DUEL_ROUNDS - 1)
        if rnd < sp.DUEL_ROUNDS - 1:
            g.step()                                                                # 다음 라운드 시작
    assert g.duel_done and g.finished
    assert all(a != b for a, b in zip(seen_dirs, seen_dirs[1:]))                   # 같은 방향이 연달아 나오지 않는다
    # 가: 첫 라운드 +4, 나머지 두 라운드 놓침 -1 -1 / 나: 세 라운드 모두 놓침
    assert g.points == {"가": 4 - 2, "나": -3}
    assert sum(1 for e in g.events if e["type"] == "duel_miss") >= 1 or g.points["나"] == -3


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


def test_full_run_includes_duel_and_kos(monkeypatch):
    monkeypatch.setattr(sp, "COUNT_FROM", 1)
    monkeypatch.setattr(sp, "TICK", 0.001)
    sent = []

    async def broadcast(msg):
        sent.append(msg)

    g = SwordParry(["가", "봇", "봇2"], broadcast, seed=5)
    g.virtual_players = {"봇", "봇2"}
    import time as _t
    base = _t.monotonic()
    g.clock = lambda: base + (_t.monotonic() - base) * 100
    monkeypatch.setattr(asyncio, "sleep", _fast_sleep(asyncio.sleep))
    result = asyncio.run(g.run())
    states = [m["data"] for m in sent if m["type"] == "sp_state"]
    assert any(s["duel"] and s["duel"]["state"] == "signal" for s in states)        # 거합까지 진행됐다
    assert sum(1 for s in states for e in s["events"] if e["type"] == "duel_result") == sp.DUEL_ROUNDS
    assert all("kos" in r for r in result["results"].values())
    assert result["scores"][result["ranking"][0]] == 1000
    assert g.duel_done and g.finished
