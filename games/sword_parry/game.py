"""검 패링 (대회용 게임). 1인칭으로 적과 검을 겨룬다. 거합 대결 한 가지로만 진행한다.

거합 라운드가 DUEL_ROUNDS번 이어진다 (모든 참가자에게 같은 신호, 판정은 사람마다 따로).
 - 적이 가만히 서 있다가 무작위 시간 뒤에 신호와 함께 방향(화살표)이 나온다. 줄어드는 원은 없다.
 - 신호 뒤 그 방향으로 먼저 벤 순서대로 점수를 받는다 (DUEL_POINTS). 못 벤 사람은 놓침(-1), 방향을 틀리면 -1.
 - 신호 전에(또는 너무 빨리) 휘두르면 반칙(-1).
 - 제대로 벤 사람에게는 '반격 찬스'가 열린다: 벤 방향의 반대쪽으로 줄어드는 원이 닫히는 순간에 맞춰 한 번 더 휘두르면
   적을 쓰러뜨리고 보너스 (원이 닫히는 순간에 가까우면 PERFECT).
순위: 점수 -> 틀린 횟수(반칙 + 방향 틀림 + 놓침)가 적은 순 -> 평균 반응 시간이 짧은 순.

폰은 휘두른 방향만 서버로 보내고, 서버가 자기 시계로 시간을 재서 판정한다.
"""
import asyncio
import math
import random
import time

RANK_POINTS = [1000, 700, 500, 300]
DIRS = ("up", "down", "left", "right")
OPPOSITE = {"up": "down", "down": "up", "left": "right", "right": "left"}   # 반격은 벤 방향의 반대로 휘두른다
COUNT_FROM = 8            # 카운트다운. 앞 4초는 칼끝을 정면으로 향하게 잡는 시간(기준 맞추기), 뒤 4초는 휘둘러 시험해 보는 시간
TICK = 1 / 20             # 초당 20번 상태를 보낸다
FIRST_DELAY = 1.0         # 시작 뒤 첫 라운드까지(초)
COUNTER_WINDOW = 0.5      # 벤 뒤 반격 찬스가 열려 있는 시간(초)
COUNTER_GRACE = 0.05      # 반격 시간이 끝난 뒤에도 이만큼(초) 더 인정한다 (폰 지연 보정)
COUNTER_PERFECT = 0.12    # 반격 원이 닫히는 순간에서 이만큼(초) 안에 휘두르면 PERFECT, 그 밖의 성공은 GOOD
COUNTER_POINTS = {"perfect": 3, "good": 2}
# 거합 대결
DUEL_ROUNDS = 10
DUEL_GRACE = 0.8          # 라운드가 시작되고 이 시간 동안은 휘두르거나 칼을 되돌려도 반칙이 아니다
DUEL_READY = 1.0          # 화면에 "자세!" 안내를 보여 주는 시간
DUEL_WAIT = (1.2, 3.2)    # 안내가 끝난 뒤 신호까지의 정적(초). 무작위
DUEL_MIN_RT = 0.12        # 신호 뒤 이 시간보다 빨리 휘두르면 미리 짐작한 것이라 반칙이다
DUEL_TIMEOUT = 1.6        # 신호 뒤 이 시간 안에 못 베면 놓침
DUEL_AFTER_FIRST = 0.9    # 누가 먼저 베면, 나머지는 이 시간 안에 베어야 한다
DUEL_FOUL_LOCK = 0.7      # 반칙한 사람은 신호 뒤 이 시간 동안 휘두를 수 없다
DUEL_WRONG_LOCK = 0.5     # 방향을 틀리면 이 시간 동안 다시 휘두를 수 없다 (한 라운드에 2번 틀리면 그 라운드는 끝)
DUEL_POINTS = [3, 2, 1, 0]            # 먼저 벤 순서대로
DUEL_PENALTY = -1                      # 반칙, 방향 틀림, 놓침
DUEL_RESULT_HOLD = 1.5    # 라운드 결과를 보여 주는 시간
OPENING_CHANCE = 0.4       # 거합 라운드가 '빈틈 베기'일 확률. 나머지는 '막기'(적이 공격해 오는 방향을 막는다)
DUEL_BREAK = 0.3          # 라운드 결과를 보여 준 뒤 다음 라운드까지(초)


class SwordParry:
    def __init__(self, names, broadcast, map_name=None, seed=None):
        self.names = list(names)
        self.connected = set(names)
        self.broadcast = broadcast
        self.rng = random.Random(seed)
        self.points = {n: 0 for n in self.names}
        self.bad = {n: 0 for n in self.names}        # 틀린 횟수 (반칙 + 방향 틀림 + 놓침)
        self.perfect = {n: 0 for n in self.names}    # 가장 먼저 벤 횟수 + PERFECT 반격 횟수
        self.kills = {n: 0 for n in self.names}      # 쓰러뜨린 적 (가장 먼저 벤 횟수 + 반격 성공)
        self.kos = {n: 0 for n in self.names}
        self.poses = {n: [0.0, 0.0] for n in self.names}   # 폰을 기울인 정도 (좌우, 앞뒤: -1~1). 1인칭 칼과 다른 사람 화면에 쓴다
        self.counters = {}                           # 이름 -> {"dir", "start", "until", "dur", "attack_id"} 열려 있는 반격 찬스
        self.bot_counter_plans = {}
        self.err_sum = {n: 0.0 for n in self.names}  # 베기 반응 시간 합 (동점일 때 순위용)
        self.timed = {n: 0 for n in self.names}
        self.events = []
        self.clock = time.monotonic   # 시험에서 바꿔 끼울 수 있다
        self.t0 = None
        self.phase = "intro"          # intro -> count -> play -> over
        self.running = False
        self.virtual_players = set()
        self.duel_done = False
        self.duel_index = 0
        self.duel_next_at = FIRST_DELAY
        self.duel = None              # 진행 중인 거합 라운드
        self.last_duel_dir = None

    def now(self):
        return self.clock() - self.t0

    @property
    def finished(self):
        return self.duel_done and not self.counters

    # ----- 진행 -----
    async def run(self):
        self.running = True
        await self.broadcast({"type": "countdown", "data": {}})
        self.phase = "count"
        for n in range(COUNT_FROM, 0, -1):
            await self.broadcast({"type": "sp_count", "data": {"n": n, "names": self.names, "attacks": DUEL_ROUNDS}})
            for _ in range(max(1, round(1 / TICK))):         # 카운트다운 중에도 칼 움직임을 보여 준다
                await asyncio.sleep(TICK)
                await self.broadcast({"type": "sp_poses", "data": {"poses": {k: list(v) for k, v in self.poses.items()}}})
        self.phase = "play"
        self.t0 = self.clock()
        while self.connected and not self.finished:
            await asyncio.sleep(self.wake_delay())
            self.step()
            await self.broadcast({"type": "sp_state", "data": self.snapshot()})
            self.events = []
        self.phase = "over"
        self.running = False
        if not self.connected:
            await self.broadcast({"type": "game_cancelled", "data": {}})
            return None
        ranking = self.ranking()
        top = self.points[ranking[0]] if ranking else 0
        result = {
            "winner": ranking[0] if top > 0 else None,
            "ranking": ranking,
            "scores": self.scores(),
            "results": {n: {"points": self.points[n], "bad": self.bad[n], "perfect": self.perfect[n], "kills": self.kills[n], "kos": self.kos[n],
                            "avg_error_ms": self.avg_error_ms(n)} for n in self.names},
        }
        await self.broadcast({"type": "sp_over", "data": result})
        return result

    def step(self):
        """시간이 흐른 만큼 라운드를 진행한다. 매 틱마다 부른다."""
        t = self.now()
        self.update_counters(t)
        self.duel_step(t)

    def wake_delay(self):
        """다음 상태를 보낼 때까지 기다릴 시간. 거합 신호 시각이 가까우면 그 순간에 맞춰 깨어난다."""
        d = self.duel
        if d is not None and d["state"] == "wait":
            remaining = d["signal"] - self.now()
            if 0 < remaining < TICK:
                return max(remaining, 0.001)
        return TICK

    def update_counters(self, t):
        for name in list(self.counters):
            if t > self.counters[name]["until"] + COUNTER_GRACE:
                del self.counters[name]
        for name in sorted(self.virtual_players & set(self.counters)):
            plan = self.bot_counter_plans.setdefault(
                name, t + self.rng.uniform(0.25, 0.6) if self.rng.random() < 0.7 else None)
            if plan is not None and t >= plan:
                self.swing(name, self.counters[name]["dir"], plan)
        for name in list(self.bot_counter_plans):
            if name not in self.counters:
                del self.bot_counter_plans[name]

    def snapshot(self):
        now = self.now()
        counters = {n: {"dir": c["dir"], "left": round(c["until"] - now, 3), "dur": round(c.get("dur", COUNTER_WINDOW), 3)} for n, c in self.counters.items()}
        return {"t": round(now, 2), "segment": "duel", "index": self.duel_index, "total": DUEL_ROUNDS,
                "attack": None, "counters": counters, "points": dict(self.points), "kills": dict(self.kills),
                "poses": {n: list(p) for n, p in self.poses.items()},
                "duel": self.duel_snapshot(now),
                "events": list(self.events)}

    def duel_snapshot(self, now):
        d = self.duel
        if d is None:
            return None
        state = d["state"]
        return {"round": d["id"] + 1, "rounds": DUEL_ROUNDS, "kind": d["kind"], "state": state, "since": round(now - d["ready"], 2),
                "dir": d["dir"] if state != "wait" else None,                      # 신호 전에는 방향을 알려 주지 않는다
                "left": round(d["timeout"] - now, 2) if state == "signal" else None,
                "answered": sorted(d["answered"]), "order": list(d["order"]), "foul": sorted(d["foul"]),
                "rt": {n: round(v, 3) for n, v in d["rt"].items()}}

    # ----- 판정 -----
    def swing(self, name, direction, t=None, alt=None):
        """한 명이 휘둘렀다. 판정 이름을 돌려준다 (인정되지 않은 휘두름은 None).
        열려 있는 반격 찬스를 먼저 보고, 아니면 거합 라운드 판정으로 넘긴다."""
        if name not in self.connected or direction not in DIRS:
            return None
        t = self.now() if t is None else t
        c = self.counters.get(name)
        if c is not None and t <= c["until"] + COUNTER_GRACE and (direction == c["dir"] or alt == c["dir"]):
            del self.counters[name]
            self.events.append({"type": "swing", "name": name, "dir": c["dir"]})
            off = abs(t - c["until"])                                   # 원이 닫히는 순간(until)에서 얼마나 벗어났나
            grade = "perfect" if off <= COUNTER_PERFECT else "good"
            delta = COUNTER_POINTS[grade]
            self.points[name] += delta
            self.kills[name] += 1
            if grade == "perfect":
                self.perfect[name] += 1
            self.events.append({"type": "verdict", "id": c["attack_id"], "kind": "counter", "name": name,
                                "verdict": "counter", "grade": grade, "delta": delta, "dt": None})
            return "counter"
        return self.duel_swing(name, direction, t, alt)

    def open_counter(self, name, direction, t, round_id):
        """제대로 벤 사람에게 반격 찬스를 연다: 벤 방향의 반대쪽."""
        self.counters[name] = {"dir": OPPOSITE[direction], "start": t, "until": t + COUNTER_WINDOW,
                               "dur": COUNTER_WINDOW, "attack_id": round_id}

    # ----- 거합 대결 -----
    def begin_round(self, t):
        direction = self.rng.choice([d for d in DIRS if d != self.last_duel_dir])
        self.last_duel_dir = direction
        signal = t + DUEL_READY + self.rng.uniform(*DUEL_WAIT)
        kind = "opening" if self.rng.random() < OPENING_CHANCE else "attack"
        self.duel = {"id": self.duel_index, "dir": direction, "kind": kind, "state": "wait", "ready": t, "signal": signal,
                     "timeout": signal + DUEL_TIMEOUT, "answered": set(), "order": [], "rt": {}, "foul": set(),
                     "lock": {}, "wrong": {}, "bots": {}, "result_until": None}
        self.events.append({"type": "duel_round", "round": self.duel_index + 1, "rounds": DUEL_ROUNDS, "kind": kind})
        for name in sorted(self.virtual_players & self.connected):    # 가상 참가자
            roll = self.rng.random()
            if roll < 0.07:                                           # 성급해서 반칙
                self.duel["bots"][name] = (t + DUEL_GRACE + self.rng.uniform(0.1, 0.8), direction)
            elif roll < 0.15:
                continue                                              # 놓침
            else:
                wrong = self.rng.random() < 0.08
                self.duel["bots"][name] = (signal + max(0.22, self.rng.gauss(0.40, 0.10)),
                                           self.rng.choice([d for d in DIRS if d != direction]) if wrong else direction)


    def fire_signal(self, d):
        d["state"] = "signal"
        self.events.append({"type": "signal", "round": d["id"] + 1, "dir": d["dir"], "kind": d["kind"]})

    def duel_step(self, t):
        d = self.duel
        if d is None:
            if self.duel_index >= DUEL_ROUNDS:
                self.duel_done = True
            elif t >= self.duel_next_at:
                self.begin_round(t)
            return
        if d["state"] == "wait" and t >= d["signal"]:
            self.fire_signal(d)
        if d["state"] in ("wait", "signal"):
            for name, (when, direction) in sorted(d["bots"].items(), key=lambda kv: kv[1][0]):
                if t >= when:
                    del d["bots"][name]
                    self.swing(name, direction, when)
        d = self.duel
        if d["state"] == "signal" and (t >= d["timeout"] or self.connected <= d["answered"]):
            self.end_round(t)
        elif d["state"] == "result" and t >= d["result_until"]:
            self.duel = None
            self.duel_index += 1
            self.duel_next_at = t + DUEL_BREAK
            if self.duel_index >= DUEL_ROUNDS:
                self.duel_done = True

    def duel_swing(self, name, direction, t, alt=None):
        d = self.duel
        if d is None or d["state"] == "result":
            return None
        if d["state"] == "wait" and t >= d["signal"]:
            self.fire_signal(d)
        self.events.append({"type": "swing", "name": name, "dir": direction})
        if name in d["answered"] or t < d["ready"] + DUEL_GRACE:
            return None                                              # 이미 베었거나, 라운드 시작 직후의 움직임은 무시
        if t < d["signal"] + DUEL_MIN_RT:                            # 신호 전(또는 사람이 반응할 수 없는 속도): 반칙
            if name in d["foul"]:
                return None
            d["foul"].add(name)
            d["lock"][name] = d["signal"] + DUEL_FOUL_LOCK
            self.points[name] += DUEL_PENALTY
            self.bad[name] += 1
            self.events.append({"type": "duel_foul", "name": name, "round": d["id"] + 1, "delta": DUEL_PENALTY})
            return "foul"
        if t < d["lock"].get(name, -1e9):
            return None
        if direction == d["dir"] or alt == d["dir"]:
            rt = t - d["signal"]
            d["answered"].add(name)
            d["order"].append(name)
            d["rt"][name] = rt
            rank = len(d["order"]) - 1
            delta = DUEL_POINTS[min(rank, len(DUEL_POINTS) - 1)]
            self.points[name] += delta
            self.err_sum[name] += rt
            self.timed[name] += 1
            if rank == 0:
                self.kills[name] += 1
                self.perfect[name] += 1
                d["timeout"] = min(d["timeout"], t + DUEL_AFTER_FIRST)  # 먼저 베어졌다: 나머지는 서둘러야 한다
            self.events.append({"type": "duel_hit", "name": name, "round": d["id"] + 1, "rank": rank, "rt": round(rt, 3), "delta": delta, "kind": d["kind"]})
            if d["kind"] == "attack":                                    # 막기에 성공하면 반격 찬스를 얻는다. 빈틈 베기는 바로 쓰러뜨리므로 반격이 없다
                self.open_counter(name, d["dir"], t, d["id"])
            return "duel_hit"
        n = d["wrong"][name] = d["wrong"].get(name, 0) + 1
        d["lock"][name] = t + (DUEL_WRONG_LOCK if n < 2 else 99)
        self.points[name] += DUEL_PENALTY
        self.bad[name] += 1
        self.events.append({"type": "duel_wrong", "name": name, "round": d["id"] + 1, "delta": DUEL_PENALTY})
        return "duel_wrong"

    def end_round(self, t):
        d = self.duel
        for name in sorted(self.connected - d["answered"]):
            self.points[name] += DUEL_PENALTY
            self.bad[name] += 1
            self.events.append({"type": "duel_miss", "name": name, "round": d["id"] + 1, "delta": DUEL_PENALTY})
        d["state"] = "result"
        d["result_until"] = t + DUEL_RESULT_HOLD
        self.events.append({"type": "duel_result", "round": d["id"] + 1, "order": list(d["order"]),
                            "rt": {n: round(v, 3) for n, v in d["rt"].items()}, "winner": d["order"][0] if d["order"] else None})

    # ----- 순위 -----
    def avg_error_ms(self, name):
        return round(self.err_sum[name] / self.timed[name] * 1000) if self.timed[name] else None

    def ranking(self):
        """점수 높은 순 -> 틀린 횟수 적은 순 -> 타이밍 오차 작은 순."""
        def key(n):
            err = self.err_sum[n] / self.timed[n] if self.timed[n] else float("inf")
            return (-self.points[n], self.bad[n], err, n)
        return sorted(self.names, key=key)

    def scores(self):
        return {n: RANK_POINTS[i] if i < len(RANK_POINTS) else 100 for i, n in enumerate(self.ranking())}

    # ----- 폰이 보낸 메시지 (main.py가 모르는 메시지를 그대로 넘겨 준다) -----
    async def on_message(self, name, kind, data):
        data = data if isinstance(data, dict) else {}
        if name not in self.connected:
            return
        if kind == "sp_swing" and self.phase == "count":
            direction = data.get("dir")
            if direction in DIRS:                      # 카운트다운 중 시험 휘두름: 본인 화면에서 소리를 내게 알려 준다
                await self.broadcast({"type": "sp_test_swing", "data": {"name": name, "dir": direction}})
            return
        if kind == "sp_swing" and self.phase == "play":
            direction = data.get("dir")
            if isinstance(direction, str):
                alt = data.get("alt")
                self.swing(name, direction, alt=alt if isinstance(alt, str) else None)
        elif kind == "sp_pose" and self.phase in ("count", "play"):
            x, y = data.get("x"), data.get("y")
            if all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in (x, y)):
                self.poses[name] = [round(max(-1.0, min(1.0, x)), 2), round(max(-1.0, min(1.0, y)), 2)]

    async def on_remote_message(self, name, message):
        """원격 컨트롤러(휴대폰)가 보낸 sp_swing / sp_pose 메시지를 일반 메시지와 같게 처리한다."""
        if isinstance(message, dict):
            await self.on_message(name, message.get("type"), message)

    async def on_motion(self, name, value):
        pass                                           # 이 게임은 sp_swing 메시지만 쓴다

    async def remove_player(self, name):
        self.connected.discard(name)
