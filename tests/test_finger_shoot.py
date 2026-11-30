import asyncio

import pytest

from games.finger_shoot import game as fs
from games.finger_shoot.game import FingerShoot, ray_hit_distance


def make(names=("가", "나")):
    sent = []

    async def broadcast(msg):
        sent.append(msg)

    g = FingerShoot(list(names), broadcast)
    g.phase = "play"
    return g, sent


def target(x, y, r=0.06, tid=1, kind="normal"):
    return {"id": tid, "x": x, "y": y, "r": r, "born": 0.0, "life": 10.0, "taken": set(),
            "kind": kind, "value": fs.KINDS[kind]}


def test_ray_hits_target_straight_ahead():
    t = target(0.5, 0.5)
    assert ray_hit_distance(90, t) is not None
    assert ray_hit_distance(60, t) is None          # 옆으로 빗나감
    assert ray_hit_distance(100, t) is None


def test_ray_ignores_target_behind_gun():
    assert ray_hit_distance(90, target(0.5, fs.FIELD_H + 0.2)) is None


def test_each_player_hits_same_target_independently():
    g, _ = make()
    g.targets = [target(0.5, 0.5)]
    assert g.shoot("가", 90) == 1
    assert g.hits["가"] == 1
    assert len(g.targets) == 1                        # 다른 사람 화면에는 그대로 남는다
    g.time += 1.0
    assert g.shoot("가", 90) is None                  # 내가 맞힌 표적은 더 못 맞힌다
    assert g.hits["가"] == 1
    assert g.shoot("나", 90) == 1                     # 다른 사람은 같은 표적을 맞힐 수 있다
    assert g.hits["나"] == 1


def test_shot_cooldown():
    g, _ = make()
    g.targets = [target(0.5, 0.5, tid=1), target(0.3, 0.5, tid=2)]
    assert g.shoot("가", 90) == 1
    g.time += 0.1
    assert g.shoot("가", 70) is None                  # 쿨타임 안
    assert g.hits["가"] == 1


def test_nearest_target_on_ray_is_hit():
    g, _ = make()
    g.targets = [target(0.5, 0.2, tid=1), target(0.5, 0.8, tid=2)]
    assert g.shoot("가", 90) == 2


def test_no_shot_outside_play_phase_or_after_leave():
    g, _ = make()
    g.targets = [target(0.5, 0.5)]
    g.phase = "count"
    assert g.shoot("가", 90) is None
    g.phase = "play"
    asyncio.run(g.remove_player("가"))
    assert g.shoot("가", 90) is None


def test_on_message_validates_angle():
    g, _ = make()
    g.targets = [target(0.5, 0.5)]
    for bad in (None, "90", True, float("nan"), float("inf")):
        asyncio.run(g.on_message("가", "fs_shoot", {"angle": bad}))
    asyncio.run(g.on_message("가", "fs_shoot", "garbage"))
    assert g.hits["가"] == 0
    asyncio.run(g.on_message("가", "fs_aim", {"angle": 1000}))
    assert g.aims["가"] == fs.MAX_ANGLE


def test_ranking_scores_and_tiebreak():
    g, _ = make(("가", "나", "다"))
    g.hits = {"가": 2, "나": 2, "다": 5}
    g.reached_at = {"가": 20.0, "나": 10.0, "다": 30.0}
    assert g.ranking() == ["다", "나", "가"]
    assert g.scores() == {"다": 1000, "나": 700, "가": 500}


def test_tie_broken_by_fewer_misses_then_time():
    g, _ = make(("가", "나", "다"))
    g.hits = {"가": 4, "나": 4, "다": 4}
    g.misses = {"가": 5, "나": 2, "다": 2}
    g.reached_at = {"가": 1.0, "나": 30.0, "다": 20.0}
    assert g.ranking() == ["다", "나", "가"]          # 빗나감 적은 순, 같으면 먼저 도달한 순


def test_misses_counted_and_ranks_in_snapshot():
    g, _ = make()
    g.targets = [target(0.5, 0.5)]
    g.shoot("가", 30)                                   # 빗나감
    g.time += 1.0
    g.shoot("가", 90)                                   # 명중
    g.shoot("나", 30)                                   # 빗나감
    assert g.misses == {"가": 1, "나": 1}
    assert g.snapshot()["ranks"] == {"가": 1, "나": 2}


def test_spawned_targets_stay_in_front_and_inside_field():
    g, _ = make()
    for _ in range(300):
        g.targets = []
        g.spawn_target()
        for t in g.targets:
            assert t["r"] <= t["x"] <= 1 - t["r"]
            assert 0 < t["y"] < fs.FIELD_H - 0.3


def test_full_game_returns_scores(monkeypatch):
    monkeypatch.setattr(fs, "TIME_LIMIT", 0.5)
    monkeypatch.setattr(fs, "COUNT_FROM", 1)
    monkeypatch.setattr(asyncio, "sleep", _fast_sleep())
    g, sent = make(("가", "나"))
    g.phase = "intro"
    g.virtual_players = {"나"}
    result = asyncio.run(g.run())
    assert set(result["scores"]) == {"가", "나"}
    assert sorted(result["scores"].values()) == [700, 1000]
    assert all("misses" in r for r in result["results"].values())
    types = [m["type"] for m in sent]
    assert types[0] == "countdown" and types[-1] == "fs_over"
    assert "fs_state" in types


def _fast_sleep():
    real = asyncio.sleep

    async def fast(delay, *a, **k):
        await real(0)
        # 시간이 실제로 흐르게 해서 TICK 반복이 끝나게 한다
        await real(min(delay, 0.01))
    return fast


def test_gold_gives_two_and_skull_takes_one():
    g, _ = make()
    g.targets = [target(0.5, 0.5, kind="gold", tid=1)]
    assert g.shoot("가", 90) == 1 and g.hits["가"] == 2
    g.targets = [target(0.5, 0.5, kind="skull", tid=2)]
    g.time += 1.0
    assert g.shoot("가", 90) == 2 and g.hits["가"] == 1
    assert g.events[-1]["kind"] == "skull" and g.events[-1]["value"] == -1


def test_score_can_go_negative_and_ranks_last():
    g, _ = make(("가", "나"))
    g.targets = [target(0.5, 0.5, kind="skull")]
    g.shoot("가", 90)
    assert g.hits["가"] == -1
    assert g.ranking() == ["나", "가"]


def test_spawn_kinds_are_valid_and_limited():
    g, _ = make()
    seen = set()
    for _ in range(400):
        g.targets = []
        for _ in range(fs.MAX_TARGETS):
            g.spawn_target()
        kinds = [t["kind"] for t in g.targets]
        assert set(kinds) <= set(fs.KINDS)
        assert kinds.count("skull") <= fs.MAX_SKULLS and kinds.count("gold") <= fs.MAX_GOLD
        seen.update(kinds)
    assert seen == set(fs.KINDS)


def test_bots_avoid_skulls():
    g, _ = make(("가", "나"))
    g.virtual_players = {"나"}
    g.targets = [target(0.5, 0.5, kind="skull")]
    for _ in range(50):
        g.time += 5
        g.update_bots(0.05)
    assert g.hits["나"] == 0


def test_targets_avoid_hard_to_reach_lower_corners():
    import math
    g, _ = make()
    for _ in range(500):
        g.targets = []
        for _ in range(fs.MAX_TARGETS):
            g.spawn_target()
        for t in g.targets:
            ang = math.degrees(math.atan2(fs.GUN[1] - t["y"], t["x"] - fs.GUN[0]))
            assert fs.MIN_SPAWN_ANGLE - 1e-6 <= ang <= 180 - fs.MIN_SPAWN_ANGLE + 1e-6
            assert t["y"] <= fs.FIELD_H - fs.MIN_SPAWN_ABOVE_GUN + 1e-6
            assert math.hypot(t["x"] - fs.GUN[0], fs.GUN[1] - t["y"]) >= 0.35 - 1e-6


def test_enough_targets_still_spawn():
    g, _ = make()
    counts = []
    for _ in range(100):
        g.targets = []
        for _ in range(fs.MAX_TARGETS):
            g.spawn_target()
        counts.append(len(g.targets))
    assert min(counts) >= fs.MAX_TARGETS - 1          # 빈 자리를 못 찾아 표적이 거의 안 나오는 일이 없어야 한다
