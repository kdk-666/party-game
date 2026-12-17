"""검 쓸어베기(게임 ID sword_parry) 서버 규칙 시험."""
import asyncio
import math
from pathlib import Path

from fastapi.testclient import TestClient

from games.sword_parry import game as sp
from games.sword_parry.game import SwordParry, make_encounters, enemy_z, hit_time

ROOT = Path(__file__).resolve().parent.parent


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


def mob(i=0, x=0.0, d0=12.0, delay=0.0, speed=2.0, kind="zombie"):
    return {"id": i, "x": x, "d0": d0, "delay": delay, "speed": speed, "kind": kind}


def start_fight(g, mobs, names=None, fs=0.0):
    """모두가 같은 무리(mobs)를 만난 직후(시각 fs)로 만든다."""
    g.encounters = [{"s": 10.0, "mobs": mobs}]
    for n in names or g.names:
        g.prog[n].update(mode="fight", enc=0, fs=fs, s=10.0)


def at_reach(m, reach):
    """적이 reach 거리에 오는 시각(무리를 만난 시각 0 기준)."""
    return m["delay"] + (m["d0"] - reach) / m["speed"]


def test_encounters_are_deterministic_shared_and_valid():
    a, b = make_encounters(5), make_encounters(5)
    assert a == b and len(a) == len(sp.ENCOUNTER_S)
    assert [e["s"] for e in a] == sp.ENCOUNTER_S and all(e["s"] < sp.PATH_LEN for e in a)
    ids = [m["id"] for e in a for m in e["mobs"]]
    assert len(ids) == len(set(ids)) and len(ids) >= 25                    # 적 id는 겹치지 않는다
    assert all(m["kind"] in sp.KINDS and abs(m["x"]) <= 2.4 and m["d0"] >= 11 for e in a for m in e["mobs"])
    assert make_encounters(6) != a
    g, _ = make(("가", "나"), seed=5)
    assert g.encounters == a                                               # 모두 같은 무리를 만난다
    # 같은 줄에 두 마리가 겹치지 않는다
    for e in a:
        cells = [(m["d0"], m["x"]) for m in e["mobs"]]
        assert len(cells) == len(set(cells))


def test_player_walks_then_stops_at_encounter_and_resumes_after_clear():
    g, _ = make(("가",))
    g.encounters = [{"s": 6.4, "mobs": [mob(0, 0.0, d0=12, speed=3.0)]}]
    g.reset_progress()
    g.t = 1.0; g.step()
    assert g.prog["가"]["mode"] == "walk" and abs(g.prog["가"]["s"] - sp.WALK_SPEED) < 1e-6            # 걷는다
    g.t = 2.1; g.step()
    pr = g.prog["가"]
    assert pr["mode"] == "fight" and pr["s"] == 6.4 and pr["fs"] is not None                          # 무리를 만나 멈춘다
    assert any(e["type"] == "encounter" and e["name"] == "가" for e in g.events)
    s0 = pr["s"]; g.t += 0.5; g.step()
    assert g.prog["가"]["s"] == s0                                                                    # 싸우는 동안은 안 걷는다
    cut = g.swing("가", "left", at_reach(g.encounters[0]["mobs"][0], 3.0) + pr["fs"])
    assert cut == [0]
    g.t = pr["fs"] + 5.0; g.step()
    assert g.prog["가"]["mode"] == "clear"
    g.t += sp.CLEAR_DELAY + 0.01; g.step()
    assert g.prog["가"]["mode"] in ("walk", "done") and g.prog["가"]["enc"] == 1                      # 무리를 처리하면 다시 걷는다


def test_each_player_has_their_own_progress_and_judgement():
    g, _ = make(("가", "나"))
    g.encounters = [{"s": 6.4, "mobs": [mob(0, 0.0, d0=12, speed=3.0)]}]
    g.reset_progress()
    g.t = 2.1; g.step()
    assert g.prog["가"]["mode"] == "fight" and g.prog["나"]["mode"] == "fight"
    g.prog["나"].update(mode="walk", s=1.0, fs=None, enc=0)                   # 나는 아직 도착 전
    g.last_t = g.t
    t = g.prog["가"]["fs"] + at_reach(g.encounters[0]["mobs"][0], 3.0)
    assert g.swing("나", "right", t) == []                                    # 싸우는 중이 아니면 벨 적이 없다
    assert g.swing("가", "right", t) == [0]
    assert g.kills["가"] == 1 and g.kills["나"] == 0


def test_far_enemy_cannot_be_cut_but_near_enemy_can():
    g, _ = make()
    m = mob(0, 0.0)
    start_fight(g, [m])
    assert g.swing("가", "left", 1.0) == []                                   # 아직 멀다
    assert g.points["가"] == 0
    assert g.swing("나", "left", at_reach(m, sp.REACH - .2)) == [0]           # 범위 안
    assert g.kills["나"] == 1 and g.points["나"] == sp.KILL_POINTS


def test_enemy_appears_after_its_delay():
    g, _ = make(("가",))
    m = mob(0, 0.0, d0=5.0, delay=3.0)
    start_fight(g, [m])
    assert g.swing("가", "left", 1.0) == []                                   # 아직 나타나기 전이라 못 벤다
    assert hit_time(m) > 3.0
    g.t = 1.5; g.step()
    assert g.hits["가"] == 0


def test_left_right_sweep_hits_side_and_center_but_not_far_other_side():
    g, _ = make()
    mobs = [mob(i, x, d0=12) for i, x in enumerate([-3.2, 0.0, 3.2])]
    start_fight(g, mobs)
    t = at_reach(mobs[0], 3.0)
    assert sorted(g.swing("가", "left", t)) == [0, 1]                         # 왼쪽 + 가운데
    assert sorted(g.swing("나", "right", t)) == [1, 2]


def test_vertical_swing_only_center_but_reaches_farther():
    g, _ = make()
    mobs = [mob(0, 0.0), mob(1, 3.2)]
    start_fight(g, mobs)
    t = at_reach(mobs[0], (sp.REACH + sp.REACH_VERTICAL) / 2)                 # 좌우 범위 밖, 위아래 범위 안
    assert g.swing("가", "left", t) == []
    assert g.swing("가", "down", t + .3) == [0]                               # 가운데만 벤다 (옆줄 적은 남는다)


def test_multi_cut_bonus_and_combo():
    g, _ = make()
    mobs = [mob(i, x, d0=12) for i, x in enumerate([-1.7, 0.0, 1.7])]
    start_fight(g, mobs)
    cut = g.swing("가", "left", at_reach(mobs[0], 3.0))
    n = len(cut)
    assert n >= 2
    assert g.points["가"] == sp.KILL_POINTS * n + sp.MULTI_BONUS * (n - 1)
    assert g.combo["가"] == n and g.best_combo["가"] == n


def test_enemy_reaching_player_costs_points_and_breaks_combo():
    g, sent = make()
    m = mob(0, 0.0)
    start_fight(g, [m])
    g.combo["가"] = 3
    g.t = hit_time(m) + .01
    g.step()
    assert g.points["가"] == -sp.HIT_PENALTY and g.hits["가"] == 1 and g.combo["가"] == 0
    assert any(ev["type"] == "hurt" and ev["name"] == "가" for ev in g.events)
    g.events = []
    g.step()
    assert not any(ev["type"] == "hurt" for ev in g.events)                   # 한 번만 맞는다


def test_cut_enemy_does_not_hurt_later():
    g, _ = make(("가",))
    m = mob(0, 0.0)
    start_fight(g, [m])
    g.swing("가", "left", at_reach(m, 3.0))
    g.t = hit_time(m) + .1
    g.step()
    assert g.hits["가"] == 0


def test_fight_timeout_makes_remaining_enemies_leave():
    g, _ = make(("가",))
    m = mob(0, 0.0, d0=500.0, speed=0.1)                                       # 거의 안 다가오는 적
    start_fight(g, [m])
    g.t = sp.FIGHT_TIMEOUT + 1; g.step()
    assert g.prog["가"]["mode"] == "clear" and g.hits["가"] == 0 and g.kills["가"] == 0


def test_all_done_ends_the_game_early():
    g, _ = make(("가", "나"))
    assert not g.finished
    for n in g.names:
        g.prog[n]["mode"] = "done"
    assert g.finished


def test_swing_cooldown_and_whiff_is_free():
    g, _ = make()
    m = mob(0, 0.0)
    start_fight(g, [m])
    assert g.swing("가", "left", 1.0) == []                                    # 헛베기
    assert g.points["가"] == 0 and g.combo["가"] == 0
    t = at_reach(m, 3.0)
    g.swing("나", "up", t - .1)
    assert g.swing("나", "left", t - .05) == []                                # 너무 빨리 또 휘두름
    assert g.swing("가", "bad", t) == []                                       # 알 수 없는 방향


def test_ranking_tiebreakers_and_scores():
    g, _ = make(("가", "나", "다", "라"))
    g.points = {"가": 50, "나": 50, "다": 50, "라": 90}
    g.kills = {"가": 5, "나": 6, "다": 6, "라": 9}
    g.hits = {"가": 0, "나": 2, "다": 1, "라": 0}
    assert g.ranking() == ["라", "다", "나", "가"]
    assert g.scores() == {"라": 1000, "다": 700, "나": 500, "가": 300}


def test_on_message_uses_server_clock_and_phase():
    g, sent = make()
    m = mob(0, 0.0)
    start_fight(g, [m])
    g.t = at_reach(m, 3.0)
    asyncio.run(g.on_message("가", "sp_swing", {"dir": "left"}))
    assert g.kills["가"] == 0 and any(e["type"] == "swing" for e in g.events)       # 휘두름만으로는 베이지 않는다
    asyncio.run(g.on_message("가", "sp_hit", {"ids": [0], "h": 1, "v": 0}))
    assert g.kills["가"] == 1
    asyncio.run(g.on_message("가", "sp_pose", {"x": 5, "y": -.5}))
    assert g.poses["가"][:2] == [1.0, -0.5]
    asyncio.run(g.on_message("가", "sp_pose", {"x": float("nan"), "y": 0}))
    assert g.poses["가"][:2] == [1.0, -0.5]
    g.phase = "count"
    asyncio.run(g.on_message("나", "sp_swing", {"dir": "left"}))
    assert sent and sent[-1]["type"] == "sp_test_swing" and g.kills["나"] == 0     # 카운트다운 중에는 점수가 없다


def test_run_sends_play_info_progress_and_result(monkeypatch):
    import time
    g, sent = make(("가", "나"), seed=2)
    g.phase = "intro"
    monkeypatch.setattr(sp, "COUNT_FROM", 1)
    monkeypatch.setattr(sp, "PLAY_SECONDS", .3)
    monkeypatch.setattr(sp, "TICK", .01)
    g.clock = time.monotonic
    result = asyncio.run(g.run())
    types = [m["type"] for m in sent]
    assert types[0] == "countdown" and "sp_play" in types and types[-1] == "sp_over"
    play = next(m for m in sent if m["type"] == "sp_play")["data"]
    assert play["encounters"] == g.encounters and play["path_len"] == sp.PATH_LEN and play["walk_speed"] == sp.WALK_SPEED
    assert len(play["path"]) == len(sp.PATH_POINTS)
    state = next(m for m in sent if m["type"] == "sp_state")["data"]
    assert set(state["prog"]) == {"가", "나"} and state["prog"]["가"]["mode"] in ("walk", "fight")
    assert set(result["scores"].values()) == {1000, 700}


def test_practice_waits_for_aim_then_walks_and_loops(monkeypatch):
    import time
    g, sent = make(("가", "봇"), seed=3)
    g.virtual_players = {"봇"}
    base = time.monotonic()
    g.clock = lambda: base + (time.monotonic() - base) * 200
    end = time.monotonic() + 1.2
    monkeypatch.setattr(sp, "TICK", .005)
    asyncio.run(g.run_practice(lambda: end - time.monotonic()))
    assert sent[0]["type"] == "sp_practice_intro" and sent[0]["data"]["unified_preparation"] is True
    assert sent[0]["data"]["encounters"] and sent[0]["data"]["aim"] == sp.PRACTICE_AIM
    states = [m["data"] for m in sent if m["type"] == "sp_practice_state"]
    assert states and all(s["practice"] for s in states) and states[0]["aim"] is True
    assert any(not s["aim"] for s in states)
    assert any(s["prog"]["가"]["mode"] == "fight" for s in states)               # 걷다가 적 무리를 만난다
    assert sum(m["type"] == "sp_practice_intro" for m in sent) >= 2              # 판이 끝나면 처음부터 다시 시작한다
    assert g.practice and not g.running


def test_practice_is_started_by_server_and_roulette_art_exists(monkeypatch):
    main = (ROOT / "server" / "main.py").read_text(encoding="utf-8")
    assert 'game_id == "sword_parry" and isinstance(actual, SwordParry)' in main
    assert "game.running and (preparation is None or game.practice)" in main
    assert (ROOT / "web" / "roulette-art" / "sword_parry.svg").exists()


def test_preparation_runs_sword_practice_until_ready(monkeypatch):
    import server.main as main
    monkeypatch.setenv("PARTY_TEST_MODE", "1")
    monkeypatch.setattr(main, "test_mode_override", None)

    def until(ws, kind):
        while True:
            msg = ws.receive_json()
            if msg["type"] == kind:
                return msg.get("data", {})

    with TestClient(main.app) as client, client.websocket_connect("/ws/host") as host, client.websocket_connect("/ws/player") as player:
        player.send_json({"type": "join", "data": {"name": "우니"}})
        until(player, "join_ok")
        host.send_json({"type": "start", "data": {"game_id": "sword_parry"}})
        round_start = until(player, "round_start")
        assert round_start["game_id"] == "sword_parry" and round_start["practice"] is True
        assert round_start["guide"]["requires_hook"] is True
        intro = until(player, "sp_practice_intro")
        assert intro["encounters"] and intro["unified_preparation"] is True
        state = until(player, "sp_practice_state")
        assert state["practice"] is True and state["aim"] is True
        player.send_json({"type": "ready", "data": {"token": round_start["token"]}})
        until(player, "practice_end")


def test_assets_and_licenses_are_in_place():
    models = ROOT / "games" / "sword_parry" / "client" / "models"
    for name in ["character-skeleton", "character-zombie", "gravestone-cross", "pine", "crypt-large", "fire-basket", "iron-fence"]:
        data = (models / (name + ".glb")).read_bytes()
        assert data[:4] == b"glTF"
    assert (models / "LICENSE.md").exists() and (models / "Textures" / "colormap.png").read_bytes()[:4] == b"\x89PNG"
    assert (ROOT / "games" / "sword_parry" / "client" / "vendor" / "THREE-LICENSE.txt").exists()


def test_swing_follows_the_swing_vector_not_four_fixed_directions():
    """휘두른 방향 벡터(h 오른쪽 +, v 위쪽 +)대로 벤다. 비스듬히 휘두르면 옆 휘두름과 위아래 휘두름의 중간 범위를 벤다."""
    s, lo, hi, reach = sp.sweep_window(-1, 0)                       # 완전히 왼쪽
    assert s == -1 and lo == -sp.SIDE_LIMIT and hi == sp.SWEEP_WIDTH and reach == sp.REACH
    s, lo, hi, reach = sp.sweep_window(0, 1)                        # 완전히 위
    assert lo == -sp.CENTER_WIDTH and hi == sp.CENTER_WIDTH and reach == sp.REACH_VERTICAL
    s, lo, hi, reach = sp.sweep_window(1, 1)                        # 오른쪽 위 대각선: 중간
    assert s == 1 and sp.CENTER_WIDTH < hi < sp.SWEEP_WIDTH and sp.REACH < reach < sp.REACH_VERTICAL
    g, _ = make()
    mobs = [mob(i, x, d0=12) for i, x in enumerate([-3.2, 0.0, 1.6, 3.2])]
    start_fight(g, mobs)
    t = at_reach(mobs[0], 3.0)
    cut = g.swing("가", t=t, h=0.9, v=0.1)                           # 거의 수평으로 오른쪽
    assert sorted(cut) == [1, 2, 3]
    ev = [e for e in g.events if e["type"] == "cut"][0]
    assert ev["h"] > 0.9 and abs(ev["v"] - .11) < .02 and ev["ids"] == cut


def test_message_vector_is_validated_and_dir_is_fallback():
    assert SwordParry.swing_vector({"h": 3, "v": 4}) == (0.6, 0.8)
    assert SwordParry.swing_vector({"dir": "up"}) == (0.0, 1.0)
    assert SwordParry.swing_vector({"h": float("nan"), "v": 1, "dir": "left"}) == (-1.0, 0.0)
    assert SwordParry.swing_vector({"h": 0, "v": 0}) == (None, None)
    assert SwordParry.swing_vector({"h": "x", "v": 1}) == (None, None)
    g, _ = make(("가",))
    m = mob(0, 0.0)
    start_fight(g, [m])
    g.t = at_reach(m, 3.0)
    assert g.swing("가", h=0.0, v=-1.0, t=g.t) == [0]                 # 방향 벡터 판정 계산(시험용 경로)


def test_sp_hand_is_relayed_only_for_valid_hands_to_the_owners_phone():
    import server.remote_pairing as rp

    sent = []

    class Phone:
        async def send_json(self, m):
            sent.append(m)

    class S:
        active = True; owner = object(); controller = Phone(); game = "sword_parry"

    s = S()
    rp.sessions.add(s)
    try:
        asyncio.run(rp.send_sword_hand(s.owner, "left"))
        asyncio.run(rp.send_sword_hand(s.owner, "both"))
        asyncio.run(rp.send_sword_hand(object(), "right"))            # 다른 노트북의 폰에는 보내지 않는다
        assert sent == [{"type": "sp_hand", "data": {"hand": "left"}}]
    finally:
        rp.sessions.discard(s)


def test_pose_keeps_tip_up_or_down():
    """칼끝이 바닥을 향하는 자세(z = -1)도 서버를 거쳐 그대로 전해진다. z가 없으면 위쪽으로 계산한다."""
    g, _ = make(("가",))
    asyncio.run(g.on_message("가", "sp_pose", {"x": 0.0, "y": 0.0, "z": -1.0}))
    assert g.poses["가"] == [0.0, 0.0, -1.0]
    asyncio.run(g.on_message("가", "sp_pose", {"x": 0.6, "y": 0.0}))
    assert g.poses["가"] == [0.6, 0.0, 0.8]


def test_enemy_stops_in_front_and_can_still_be_cut_during_windup():
    """적은 내 앞(HIT_Z)에 멈춰 공격 동작을 시작하고, ATTACK_WINDUP 안에 베면 맞지 않는다. 지나면 맞는다."""
    m = mob(0, 0.0, d0=6.0, speed=2.0)
    assert enemy_z(m, 100.0) == sp.HIT_Z                                         # 더 다가오지 않고 멈춘다
    assert sp.hit_time(m) == sp.arrive_time(m) + sp.ATTACK_WINDUP
    g, _ = make(("가", "나"))
    start_fight(g, [m])
    g.t = sp.arrive_time(m) + sp.ATTACK_WINDUP * 0.6; g.step()
    assert g.hits["가"] == 0                                                     # 아직 안 맞는다
    assert g.swing("가", "left", g.t) == [0]                                     # 멈춘 적도 벨 수 있다
    g.t = sp.hit_time(m) + 0.01; g.step()
    assert g.hits["가"] == 0 and g.hits["나"] == 1                              # 벤 사람은 안 맞고, 못 벤 사람은 맞는다


def test_blade_hit_is_validated_but_not_geometry_checked():
    """칼날이 닿았다는 화면의 신호(sp_hit)를 받아 처리한다. 지금 싸우는 무리의 적, 나타난 적, 너무 멀지 않은 적만 인정한다."""
    g, _ = make(("가", "나"))
    near, far, late = mob(0, 2.4, d0=12), mob(1, 0.0, d0=30), mob(2, 0.0, d0=12, delay=5.0)
    start_fight(g, [near, far, late])
    g.t = at_reach(near, 3.0)
    assert g.blade_hit("가", {"ids": [0, 1, 2, 99, "x"], "h": 1, "v": 0}) == [0]       # 멀리 있는 적·아직 안 나온 적·없는 적은 무시
    assert g.kills["가"] == 1 and g.points["가"] == sp.KILL_POINTS and g.kills["나"] == 0
    g.t += .1
    assert g.blade_hit("가", {"ids": [0]}) == []                                       # 이미 벤 적을 또 베지 않는다
    assert g.blade_hit("가", {"ids": "bad"}) == [] and g.blade_hit("없는사람", {"ids": [0]}) == []
    g.prog["나"]["mode"] = "walk"
    assert g.blade_hit("나", {"ids": [0]}) == []                                       # 싸우는 중이 아니면 무시
    ev = [e for e in g.events if e["type"] == "cut"][0]
    assert ev["ids"] == [0] and ev["h"] == 1.0


def boss_ready(g, name="가"):
    """모든 무리를 지나 길 끝에서 보스를 만난 상태로 만든다."""
    g.encounters = []
    g.reset_progress()
    g.prog[name]["s"] = sp.BOSS_S - 0.01
    g.t = 1.0; g.step()
    return g.prog[name]


def test_boss_appears_at_the_end_and_attack_angles_are_shared():
    a = sp.boss_attacks(4)
    assert a == sp.boss_attacks(4) and all(0 <= x <= 180 and x % sp.BOSS_ANGLE_STEP == 0 for x in a)
    assert all(min((a[i] - a[i + 1]) % 360, (a[i + 1] - a[i]) % 360) >= 60 for i in range(len(a) - 1))     # 연달아 비슷한 방향이 아니다
    assert len({x for x in a}) > 8                                                                       # 3방향 고정이 아니라 위쪽 반원의 여러 방향이 나온다
    g, _ = make(("가",))
    pr = boss_ready(g)
    assert pr["mode"] == "boss" and pr["boss"]["u"] == sp.BOSS_HP * sp.BOSS_CHIP and g.play_info()["boss"]["id"] == sp.BOSS_ID
    assert any(e["type"] == "boss_start" for e in g.events)


def to_wind(g, name="가"):
    b = g.prog[name]["boss"]
    g.t = b["pt"] + sp.BOSS_IDLE + .01; g.step()
    assert b["phase"] == "wind"
    return b


def toward(angle):
    import math as m
    return m.cos(m.radians(angle)), m.sin(m.radians(angle))


def test_boss_takes_full_damage_when_staggered_and_chip_damage_otherwise():
    g, _ = make(("가",))
    pr = boss_ready(g)
    b = pr["boss"]
    g.t += .5
    assert g.blade_hit("가", {"ids": [sp.BOSS_ID]}) == [sp.BOSS_ID]            # 쉬는 중에도 조금은 들어간다
    assert b["u"] == sp.BOSS_HP * sp.BOSS_CHIP - 1 and g.points["가"] == 1
    g.t += .1
    assert g.blade_hit("가", {"ids": [sp.BOSS_ID]}) == []                      # 너무 빨리 또 치면 무시
    b["phase"], b["pt"] = "stagger", g.t
    g.t += .4
    before = b["u"]
    g.blade_hit("가", {"ids": [sp.BOSS_ID]})
    assert before - b["u"] == sp.BOSS_CHIP and g.points["가"] == 1 + sp.BOSS_HIT_POINTS      # 휘청거릴 때는 20배
    assert b["phase"] == "idle"                                                 # 휘청일 때 첫 한 방을 맞으면 바로 정신을 차린다
    ev = [e for e in g.events if e["type"] == "boss_dmg"]
    assert ev[0]["full"] is False and ev[1]["full"] is True and ev[1]["gain"] == sp.BOSS_HIT_POINTS


def test_boss_dies_when_hp_runs_out():
    g, _ = make(("가",))
    pr = boss_ready(g)
    b = pr["boss"]
    b["u"] = 1; g.t += .5
    assert g.blade_hit("가", {"ids": [sp.BOSS_ID]}) == [sp.BOSS_ID]
    assert pr["mode"] == "done" and g.kills["가"] == 1 and any(e["type"] == "boss_dead" for e in g.events)
    assert g.points["가"] == 1 + sp.BOSS_KILL_POINTS


def test_practice_has_no_boss_and_boss_timeout_ends():
    g, _ = make(("가",))
    g.boss_on = False
    g.encounters = []
    g.reset_progress(); g.prog["가"]["s"] = sp.PATH_LEN - .01; g.t = 1; g.step()
    assert g.prog["가"]["mode"] == "done"
    g, _ = make(("가",))
    pr = boss_ready(g)
    g.t = pr["boss"]["start"] + sp.BOSS_TIMEOUT + 1; g.step()
    assert pr["mode"] == "done"


def walking_player():
    g, _ = make(("가",))
    g.encounters = [{"s": 120.0, "mobs": [mob(0, 0.0)]}]
    g.reset_progress()
    g.prog["가"]["s"] = sp.BONE_FIRST_S + .1
    return g


def test_boss_throws_bone_while_walking_and_it_must_be_blocked_upward():
    assert sp.bone_gaps(3) == sp.bone_gaps(3) and all(16 <= x <= 26 for x in sp.bone_gaps(3))
    g = walking_player()
    g.t = .1; g.step()
    bone = g.prog["가"]["bone"]
    assert bone and any(e["type"] == "bone_throw" for e in g.events)
    g.t = bone["pt"] + sp.BONE_WIND + .01; g.step()                            # 아무것도 안 함
    assert g.prog["가"]["bone"] is None and g.hits["가"] == 1 and g.points["가"] == -sp.BONE_PENALTY
    assert any(e["type"] == "bone_hit" for e in g.events)
    g.events = []
    g.t += .1; g.step()
    assert g.prog["가"]["bone"] is None                                         # 곧바로 또 던지지 않는다 (다음 간격까지)


def test_no_bone_in_practice_or_right_before_a_fight():
    g = walking_player()
    g.boss_on = False
    g.t = .1; g.step()
    assert g.prog["가"]["bone"] is None
    g = walking_player()
    g.encounters[0]["s"] = g.prog["가"]["s"] + 5                                # 곧 적 무리를 만난다
    g.t = .1; g.step()
    assert g.prog["가"]["bone"] is None


# ----- 제자리 달리기 (웹캠이 알려 준 세기에 따라 빨리 걷고, 싸울 때 적에게 다가간다) -----
def run_msg(g, name, v):
    asyncio.run(g.on_message(name, "sp_run", {"v": v}))


def test_running_speeds_up_walk_and_stale_signal_stops_it():
    g, _ = make(("가", "나"))
    g.encounters = [{"s": 150.0, "mobs": [mob(0)]}]
    g.t = 0.9; run_msg(g, "가", 1.0)
    g.t = 1.0; g.step()
    assert abs(g.prog["가"]["spd"] - 6.0) < 1e-6 and g.prog["가"]["s"] > sp.WALK_SPEED * 1.0
    assert abs(g.prog["나"]["s"] - sp.WALK_SPEED) < 1e-6                      # 안 달리는 사람은 그대로
    g.t = 2.5; g.step()                                                      # 신호가 끊긴 지 RUN_STALE 넘음 -> 기본 걷기
    assert abs(g.prog["가"]["spd"] - sp.WALK_SPEED) < 1e-6
    g.t = 3.4; run_msg(g, "가", 0.5)
    g.t = 3.5; g.step()
    assert abs(g.prog["가"]["spd"] - (sp.WALK_SPEED + 0.5 * sp.RUN_BONUS)) < 1e-6


def test_run_message_is_clamped_and_bad_values_ignored():
    g, _ = make(("가",))
    run_msg(g, "가", 9); assert g.runs["가"][0] == 1.0
    run_msg(g, "가", -3); assert g.runs["가"][0] == 0.0
    run_msg(g, "가", 0.4)
    for bad in ("x", None, True, float("nan"), float("inf")):
        run_msg(g, "가", bad)
    assert g.runs["가"][0] == 0.4
    g.phase = "count"; run_msg(g, "가", 1.0); assert g.runs["가"][0] == 0.4      # 게임 중이 아니면 무시


def test_blade_reach_counts_the_steps_taken():
    g, _ = make(("가",))
    start_fight(g, [mob(0, 0.0, d0=6.0, speed=0.0001)])
    g.t = 1.0
    pr = g.prog["가"]
    assert g.blade_hit("가", {"ids": [0], "h": 1, "v": 0}) == []              # 6m 앞은 멀다 (3.3 + 1.2 = 4.5m까지)
    pr["adv"] = 1.5
    g.t = 2.0
    assert g.blade_hit("가", {"ids": [0], "h": 1, "v": 0}) == [0]             # 1.5m 다가가면 닿는다


def feed_pose(g, pose, secs, name="가"):
    """secs초 동안 같은 자세를 0.05초 간격으로 폰이 보낸다(sp_pose)."""
    for _ in range(int(round(secs / 0.05))):
        g.t += 0.05
        asyncio.run(g.on_message(name, "sp_pose", {"x": pose[0], "y": pose[1], "z": pose[2]}))
        g.step()




# ----- 막기: 화면 칼날이 공격 방향과 수직일 때만 막힌다 -----
UP, FLAT = [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]      # 칼끝이 위를 향함(칼을 세움) / 오른쪽을 향함(칼을 눕힘)


def test_blade_must_be_perpendicular_to_the_attack():
    assert sp.blade_blocks(0, UP) and sp.blade_blocks(180, UP)                  # 좌우 공격: 칼을 세우면 막는다
    assert not sp.blade_blocks(0, FLAT) and not sp.blade_blocks(180, [-1, 0, 0])      # 눕히면 못 막는다
    assert sp.blade_blocks(90, FLAT) and sp.blade_blocks(90, [-1, 0, 0])        # 위에서 오는 공격: 칼을 눕혀야 막는다 (칼끝이 왼쪽이든 오른쪽이든)
    assert not sp.blade_blocks(90, UP)                                           # 세우면 못 막는다 (뼈도 마찬가지)
    assert sp.blade_blocks(45, [-0.7, 0, 0.7]) and sp.blade_blocks(45, [0.7, 0, -0.7])   # 오른쪽 위 공격은 반대 대각선
    assert not sp.blade_blocks(45, [0.7, 0, 0.7])
    assert sp.blade_blocks(90, [0.9, 0, 0.35]) and sp.blade_blocks(90, [0.6, 0, 0.8]) and not sp.blade_blocks(90, [0.4, 0, 0.9])   # 위쪽 공격은 수평에서 55도까지 봐준다
    assert sp.blade_blocks(0, [0.5, 0, 0.8]) and not sp.blade_blocks(0, [0.9, 0, 0.4])   # 옆 공격은 수직에서 40도까지
    assert not sp.blade_blocks(90, [0.0, 1.0, 0.0]) and not sp.blade_blocks(0, [0.1, 0.9, 0.1])   # 칼끝이 화면 쪽을 향하면 방향을 몰라 막지 못한다


def feed_pose(g, pose, secs, name="가"):
    """secs초 동안 같은 자세를 0.05초 간격으로 폰이 보낸다(sp_pose)."""
    for _ in range(int(round(secs / 0.05))):
        g.t += 0.05
        asyncio.run(g.on_message(name, "sp_pose", {"x": pose[0], "y": pose[1], "z": pose[2]}))
        g.step()


def slide_pose(g, a, b, secs, name="가"):
    """자세를 a에서 b로 천천히(secs초) 옮긴다."""
    n = max(1, int(round(secs / 0.05)))
    for i in range(1, n + 1):
        k = i / n
        feed_pose(g, [a[j] + (b[j] - a[j]) * k for j in range(3)], .05, name)


def test_boss_blocked_by_holding_blade_across_and_hurts_when_idle():
    g, _ = make(("가",))
    boss_ready(g)
    g.t = 0.0; feed_pose(g, UP, 1.6)
    b = to_wind(g)
    b["ang"] = 90                                                               # 위에서 오는 공격
    slide_pose(g, UP, FLAT, .3)                                                  # 칼을 눕혀서
    feed_pose(g, FLAT, .5)                                                       # 버틴다
    g.t = b["pt"] + g.wind_time(b) + .01; g.step()
    assert b["phase"] == "stagger" and g.hits["가"] == 0 and any(e["type"] == "boss_block" for e in g.events)
    g.t = b["pt"] + sp.BOSS_STAGGER + .1; g.step()
    b = to_wind(g)
    b["ang"] = 90
    g.t = b["pt"] + g.wind_time(b) + .01; g.step()                               # 세운 채로 가만히 (위 공격은 세우면 못 막는다)
    assert b["phase"] == "recover" and g.hits["가"] == 1 and g.points["가"] == -sp.BOSS_HIT_PENALTY


def test_side_attack_is_blocked_by_upright_blade_not_by_flat_blade():
    for pose, blocked in ((UP, True), (FLAT, False)):
        g, _ = make(("가",))
        boss_ready(g)
        g.t = 0.0; feed_pose(g, pose, 1.6)
        b = to_wind(g)
        b["ang"] = 0
        feed_pose(g, pose, g.wind_time(b) + .1)
        assert (b["phase"] == "stagger") == blocked, pose


def test_swinging_or_brief_touch_is_not_a_block():
    g, _ = make(("가",))
    boss_ready(g)
    g.t = 0.0; feed_pose(g, FLAT, 1.6)
    b = to_wind(g)
    b["ang"] = 0                                                                 # 옆에서 오는 공격인데 칼은 눕혀 둠
    g.t = b["pt"] + g.wind_time(b) - .6
    feed_pose(g, FLAT, .1)
    feed_pose(g, UP, .05)                                                        # 번쩍 세웠다가 (빠른 움직임)
    feed_pose(g, UP, .1)                                                         # 0.1초 스침
    feed_pose(g, FLAT, .05)
    g.t = b["pt"] + g.wind_time(b) + .01; g.step()
    assert b["phase"] == "recover" and g.hits["가"] == 1
    g, _ = make(("가",))
    boss_ready(g)
    g.t = 0.0; feed_pose(g, FLAT, 1.6)
    b = to_wind(g)
    b["ang"] = 0
    g.t = b["pt"] + g.wind_time(b) - .7
    asyncio.run(g.on_message("가", "sp_swing", {"h": 1, "v": 0}))                # 그쪽으로 휘두르기만 해도 막히지 않는다
    feed_pose(g, FLAT, .6)
    assert not b["blocked"]


def test_bone_needs_a_flat_blade_and_idle_upright_blade_gets_hit():
    g = walking_player()
    g.prog["가"]["next_bone"] = 999.0
    g.t = 0.0; feed_pose(g, UP, 1.6)                                             # 칼을 세운 평소 자세 (아무것도 안 함)
    g.prog["가"]["next_bone"] = 0.0
    g.step()
    bone = g.prog["가"]["bone"]
    assert bone is not None
    feed_pose(g, UP, sp.BONE_WIND - (g.t - bone["pt"]) + .15)
    assert g.hits["가"] == 1 and g.points["가"] == -sp.BONE_PENALTY and not any(e["type"] == "bone_block" for e in g.events)
    g = walking_player()
    g.prog["가"]["next_bone"] = 999.0
    g.t = 0.0; feed_pose(g, UP, 1.6)
    g.prog["가"]["next_bone"] = 0.0
    g.step()
    bone = g.prog["가"]["bone"]
    slide_pose(g, UP, FLAT, .3)                                                  # 칼을 눕혀 위를 가로막는다
    feed_pose(g, FLAT, sp.BONE_WIND - (g.t - bone["pt"]) + .15)
    assert g.hits["가"] == 0 and g.points["가"] == sp.BONE_BLOCK_POINTS and any(e["type"] == "bone_block" for e in g.events)


# ----- 잡몹: 약점 방향과 차례로 오는 적 -----
def test_weak_direction_is_on_and_off_switch_lets_any_swing_cut(monkeypatch):
    assert sp.WEAK_ON is True and all("weak" in m for e in make_encounters(3) for m in e["mobs"])
    monkeypatch.setattr(sp, "WEAK_ON", False)
    assert all("weak" not in m for e in make_encounters(3) for m in e["mobs"])
    g, _ = make(("가",))
    start_fight(g, [mob(0, 0.0, d0=sp.HIT_Z, speed=1.0)])
    g.t = 5.0
    assert g.blade_hit("가", {"ids": [0], "h": -1, "v": 0}) == [0] and not any(e["type"] == "deflect" for e in g.events)


def test_every_mob_has_a_weak_direction_and_arrivals_are_spread_out():
    for seed in (1, 2, 3, 9):
        for e in make_encounters(seed):
            assert all(m["weak"] in sp.WEAK_DIRS for m in e["mobs"])
            a = sorted(sp.arrive_time(m) for m in e["mobs"])
            assert all(y - x >= sp.ARRIVE_GAP[0] - 0.02 for x, y in zip(a, a[1:])), (seed, a)      # 한 마리씩 차례로 온다
            assert a[-1] < sp.FIGHT_TIMEOUT - 5                                                    # 시간 안에 모두 도착한다
    assert "up" not in {m["weak"] for seed in (1, 2, 3, 4) for e in make_encounters(seed) for m in e["mobs"]}      # 올려베기는 약점 방향에 나오지 않는다
    assert len({m["weak"] for e in make_encounters(4) for m in e["mobs"]}) == 3                  # 방향이 골고루 섞인다


def test_weak_matches_by_direction_with_diagonals_counting_for_both():
    assert sp.weak_matches("right", 1, 0) and not sp.weak_matches("right", -1, 0) and not sp.weak_matches("right", 0, 1)
    assert sp.weak_matches("up", 0, 1) and sp.weak_matches("down", 0, -1) and not sp.weak_matches("down", 0, 1)
    assert sp.weak_matches("right", .7, .7) and sp.weak_matches("up", .7, .7)            # 대각선은 두 방향 모두에 맞는다
    assert not sp.weak_matches("left", 0, 0) and sp.weak_matches(None, 0, 0)               # 약점이 없는 적은 어느 방향이든


def fight_with_weak(g, weak):
    m = mob(0, 0.0, d0=sp.HIT_Z, speed=1.0); m["weak"] = weak                   # 이미 코앞에 선 적
    start_fight(g, [m])
    g.t = 5.0
    return m


def test_cutting_against_the_weak_direction_does_nothing_but_keeps_combo():
    g, _ = make(("가",))
    fight_with_weak(g, "right")
    g.combo["가"] = 3
    assert g.blade_hit("가", {"ids": [0], "h": -1, "v": 0}) == []                # 반대 방향: 튕겨 나간다
    assert g.combo["가"] == 3 and g.kills["가"] == 0 and 0 not in g.gone["가"] and g.points["가"] == 0      # 튕기지도, 콤보가 끊기지도, 감점도 없다
    ev = [e for e in g.events if e["type"] == "deflect"]
    assert ev and ev[-1]["ids"] == [0] and ev[-1]["name"] == "가"
    g.t += 0.5
    assert g.blade_hit("가", {"ids": [0], "h": 1, "v": 0.2}) == [0]              # 약점 방향으로는 벤다
    assert g.kills["가"] == 1 and g.points["가"] == sp.KILL_POINTS


def test_mixed_swing_cuts_matching_mobs_and_deflects_others_without_breaking_combo():
    g, _ = make(("가",))
    a, b = mob(0, -1.2, d0=sp.HIT_Z, speed=1.0), mob(1, 1.2, d0=sp.HIT_Z, speed=1.0)
    a["weak"], b["weak"] = "right", "up"
    start_fight(g, [a, b])
    g.t = 5.0
    g.combo["가"] = 2
    assert g.blade_hit("가", {"ids": [0, 1], "h": 1, "v": 0}) == [0]
    assert g.combo["가"] == 3 and any(e["type"] == "deflect" and e["ids"] == [1] for e in g.events)


def test_pose_message_during_countdown_does_not_crash_before_game_clock_exists():
    """카운트다운 중에는 게임 시계(t0)가 아직 없다. 여기서 오류가 나면 폰 연결이 끊긴다 (실제로 겪은 문제)."""
    sent = []

    async def broadcast(msg):
        sent.append(msg)

    g = SwordParry(["가"], broadcast, seed=1)
    g.phase = "count"
    assert g.t0 is None
    asyncio.run(g.on_message("가", "sp_pose", {"x": .1, "y": .2, "z": .9}))
    assert g.poses["가"] == [.1, .2, .9]
    asyncio.run(g.on_message("가", "sp_swing", {"h": 1, "v": 0}))
    asyncio.run(g.on_remote_message("가", {"type": "sp_pose", "x": .3, "y": 0, "z": .9}))
    assert g.poses["가"][0] == .3


def test_message_handler_errors_are_logged_not_raised(monkeypatch):
    g, _ = make(("가",))

    def boom(*a, **k):
        raise RuntimeError("시험용 오류")

    monkeypatch.setattr(g, "set_pose", boom)
    asyncio.run(g.on_message("가", "sp_pose", {"x": 0, "y": 0, "z": 1}))               # 오류가 밖으로 나가면 연결이 끊긴다


def run_fight(g, secs, run=1.0, step=0.05):
    for _ in range(int(round(secs / step))):
        g.t += step
        if run is not None:
            run_msg(g, "가", run)
        g.step()


def test_running_in_a_fight_closes_in_until_nearest_enemy_is_inside_sword_range(monkeypatch):
    monkeypatch.setattr(sp, "ATTACK_WINDUP", 99.0)                              # 적이 공격하지 않고 서 있는 동안
    g, _ = make(("가",))
    start_fight(g, [mob(0, 0.0, d0=12.0, speed=0.0001), mob(1, 1.2, d0=15.5, speed=0.0001)])   # 12m와 15.5m 앞에 서 있는 적
    g.last_t = 0.0
    run_fight(g, 4.0)
    pr = g.prog["가"]
    assert abs((12.0 - pr["adv"]) - sp.ADV_CLOSE) < 0.01                       # 가장 가까운 적이 사거리 안(2.8m)에 들어올 때까지만 나아간다
    assert abs(pr["s"] - (10.0 + pr["adv"])) < 1e-6 and pr["adv"] < sp.ADV_MAX
    assert sp.ADV_CLOSE < sp.REACH + 0.75 and sp.ADV_CLOSE <= sp.REACH_VERTICAL + sp.HIT_SLACK      # 칼날이 닿는 거리(칼 길이 + 적 몸 반지름) 안이다
    assert sp.HIT_Z < sp.ADV_CLOSE                                              # 적이 서는 거리보다 멀리서 멈춘다
    before = pr["adv"]
    run_fight(g, 1.0)
    assert g.prog["가"]["adv"] == before                                        # 계속 달려도 더 가까이 가지 않는다


def test_running_speed_in_a_fight_matches_walking_run_speed_and_stopping_does_not_retreat(monkeypatch):
    monkeypatch.setattr(sp, "ATTACK_WINDUP", 99.0)
    g, _ = make(("가",))
    start_fight(g, [mob(0, 0.0, d0=14.0, speed=0.0001)])
    g.last_t = 0.0
    run_fight(g, 1.0)
    assert abs(g.prog["가"]["adv"] - (sp.WALK_SPEED + sp.RUN_BONUS)) < 0.4 and g.prog["가"]["spd"] > sp.WALK_SPEED   # 1초에 약 6m
    got = g.prog["가"]["adv"]
    run_fight(g, 1.0, run=0.0)                                                      # 달리기를 멈춤
    assert g.prog["가"]["adv"] == got                                             # 물러나지 않는다


def test_not_running_does_not_move_and_enemy_already_in_range_needs_no_move(monkeypatch):
    monkeypatch.setattr(sp, "ATTACK_WINDUP", 99.0)
    g, _ = make(("가",))
    start_fight(g, [mob(0, 0.0, d0=12.0, speed=0.0001)])
    g.last_t = 0.0
    run_fight(g, 2.0, run=0.0)
    assert g.prog["가"]["adv"] == 0.0
    g, _ = make(("가",))
    start_fight(g, [mob(0, 0.0, d0=sp.HIT_Z, speed=1.0)])                        # 이미 사거리 안에 선 적
    g.last_t = 0.0
    run_fight(g, 2.0)
    assert g.prog["가"]["adv"] == 0.0


def test_recent_phone_swing_direction_also_counts_for_the_weak_direction():
    g, _ = make(("가",))
    fight_with_weak(g, "right")                                                  # g.t = 5.0
    assert g.blade_hit("가", {"ids": [0], "h": -1, "v": 0}) == []                # 칼날이 닿는 순간의 방향이 어긋남
    g.t += 0.2
    asyncio.run(g.on_message("가", "sp_swing", {"h": 1, "v": 0}))                # 폰은 오른쪽 휘두름으로 알아봄
    assert g.blade_hit("가", {"ids": [0], "h": -1, "v": 0}) == [0]              # 같이 본다
    g, _ = make(("가",))
    fight_with_weak(g, "right")
    asyncio.run(g.on_message("가", "sp_swing", {"h": 1, "v": 0}))
    g.t += sp.SWING_MATCH + 0.5                                                  # 오래된 휘두름은 쓰지 않는다
    assert g.blade_hit("가", {"ids": [0], "h": -1, "v": 0}) == []
