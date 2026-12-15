"""검 패링 (대회용 게임). 1인칭으로 적과 검을 겨룬다.

적마다 두 가지 장면이 번갈아 나온다 (모든 참가자에게 같은 순서로, 판정은 사람마다 따로).
 - 적의 공격 (kind "attack"): 적이 검을 드는 방향(화살표)으로 폰을 휘둘러 막는다. 막으면 적이 비틀거려
   '반격 찬스'가 열린다: 표시된 방향으로 한 번 더 휘두르면 적을 쓰러뜨리고 보너스.
   회색 '페인트'는 가짜 공격이라 휘두르면 감점, 참으면 +1.
 - 적의 빈틈 (kind "opening"): 적이 빈틈을 보이는 방향으로 먼저 베어 쓰러뜨린다.
타이밍이 OK 범위에도 못 들면(놓침) 적에게 맞아서 -1점이다. 방향을 틀려도 -1점.
순위: 점수 -> 틀린 횟수(방향 틀림 + 페인트에 속음 + 놓침)가 적은 순 -> 타이밍 오차가 작은 순.

체력: 맞으면(놓침·방향 틀림·페인트에 속음) 체력이 1 깎인다. 체력이 0이 되면 KO_TIME초 동안 기절해서 아무것도 못 하고,
일어나면 체력 1로 돌아온다. 기절 중에 지나간 공격은 감점도 득점도 없다 ("stunned").
박자: 예고 시간과 간격이 무작위라 박자를 탈 수 없다. 앞 RING_ATTACKS번만 줄어드는 원이 보이고, 그 뒤에는 적의 동작을 보고
타이밍을 읽어야 한다. 가끔 예고가 아주 짧은 '기습'과, 두 방향이 붙어 오는 '연속' 공격이 나온다 (연속 공격 앞에는 반격 찬스가 없다).
거합: 공격이 모두 끝나면 거합 대결이 DUEL_ROUNDS번 이어진다. 적이 가만히 서 있다가 무작위 시간 뒤에 신호와 함께 방향이 나온다.
신호 전에(또는 너무 빨리) 휘두르면 반칙(-1). 신호 뒤 그 방향으로 먼저 벤 순서대로 점수를 받고, 못 벤 사람은 놓침(-1)이다.

폰은 휘두른 방향만 서버로 보내고, 서버가 자기 시계로 시간을 재서 판정한다.
"""
import asyncio
import math
import random
import time

RANK_POINTS = [1000, 700, 500, 300]
DIRS = ("up", "down", "left", "right")
OPPOSITE = {"up": "down", "down": "up", "left": "right", "right": "left"}   # 반격은 막은 방향의 반대로 휘두른다
COUNT_FROM = 8            # 카운트다운. 앞 4초는 칼끝을 정면으로 향하게 잡는 시간(기준 맞추기), 뒤 5초는 휘둘러 시험해 보는 시간
ATTACKS = 14              # 공격 횟수
TICK = 1 / 20             # 초당 20번 상태를 보낸다
FIRST_DELAY = 1.0         # 시작 뒤 첫 공격까지(초)
GAP = (0.3, 1.0)          # 공격 판정이 끝난 뒤 다음 예고까지(초)
PAUSE = (1.3, 2.2)        # 가끔(PAUSE_CHANCE) 이만큼 길게 쉰다: 박자를 읽지 못하게 한다
PAUSE_CHANCE = 0.2
DUR = (0.62, 1.15)        # 예고부터 공격까지의 시간 범위(초). 매번 무작위
AMBUSH_DUR = (0.42, 0.52) # 기습 공격의 예고 시간
AMBUSH_CHANCE = 0.22
CHAIN_DUR = 0.5           # 연속 공격(두 번째 방향)의 예고 시간
CHAIN_GAP = 0.06
CHAIN_CHANCE = 0.2
RING_ATTACKS = 3          # 앞 몇 번의 공격에만 줄어드는 원(연습용)을 보여 준다
MAX_HP = 3                # 체력
KO_TIME = 3.0             # 체력이 0이 되면 기절하는 시간(초)
EARLY = 0.5               # 공격 시각보다 이만큼 일찍 휘두른 것까지 인정(초)
LATE = 0.3                # 공격 시각보다 이만큼 늦은 것까지 인정(초)
PERFECT = 0.15            # 오차가 이 안이면 PERFECT
GOOD = 0.30               # 오차가 이 안이면 GOOD, 넘으면 OK
COUNTER_WINDOW = 0.5      # 막은 뒤 반격 찬스가 열려 있는 시간(초)
COUNTER_GRACE = 0.05      # 반격 시간이 끝난 뒤에도 이만큼(초) 더 인정한다 (폰 지연 보정)
COUNTER_PERFECT = 0.12             # 반격 원이 닫히는 순간에서 이만큼(초) 안에 휘두르면 PERFECT, 그 밖의 성공은 GOOD
COUNTER_POINTS = {"perfect": 3, "good": 2, "ok": 2}
# 거합 대결
DUEL_ROUNDS = 3
DUEL_INTRO = 2.2          # 공격이 끝난 뒤 거합 안내를 보여 주는 시간(초)
DUEL_GRACE = 0.8          # 라운드가 시작되고 이 시간 동안은 휘두르거나 칼을 되돌려도 반칙이 아니다
DUEL_READY = 1.2          # 화면에 "자세!" 안내를 보여 주는 시간
DUEL_WAIT = (1.6, 4.2)    # 안내가 끝난 뒤 신호까지의 정적(초). 무작위
DUEL_MIN_RT = 0.12        # 신호 뒤 이 시간보다 빨리 휘두르면 미리 짐작한 것이라 반칙이다
DUEL_TIMEOUT = 1.6        # 신호 뒤 이 시간 안에 못 베면 놓침
DUEL_AFTER_FIRST = 0.9    # 누가 먼저 베면, 나머지는 이 시간 안에 베어야 한다
DUEL_FOUL_LOCK = 0.7      # 반칙한 사람은 신호 뒤 이 시간 동안 휘두를 수 없다
DUEL_WRONG_LOCK = 0.5     # 방향을 틀리면 이 시간 동안 다시 휘두를 수 없다 (한 라운드에 2번 틀리면 그 라운드는 끝)
DUEL_POINTS = [4, 2, 1, 0]            # 먼저 벤 순서대로
DUEL_PENALTY = -1                      # 반칙, 방향 틀림, 놓침
DUEL_RESULT_HOLD = 1.8    # 라운드 결과를 보여 주는 시간
POINTS = {"stunned": 0, "perfect": 3, "good": 2, "ok": 1, "dodge": 2, "counter": 3, "miss": -1, "wrong": -1, "feint_hit": -1}
TIMED = ("perfect", "good", "ok")     # 타이밍 오차를 재는 판정
BAD = ("wrong", "feint_hit", "miss")  # 동점일 때 '틀린 횟수'로 세는 판정


def make_plan(rng):
    """공격 순서를 미리 만든다. 같은 방향 3연속은 피하고, 페인트는 연속으로 나오지 않는다.
    예고 시간과 간격은 무작위이고, 가끔 기습(예고가 짧음)·연속(바로 뒤이어 다른 방향)·긴 정적이 섞인다."""
    plan, cursor, history = [], FIRST_DELAY, []
    for i in range(ATTACKS):
        prev = plan[-1] if plan else None
        options = list(DIRS)
        if len(history) >= 2 and history[-1] == history[-2]:
            options.remove(history[-1])
        chain = bool(prev) and i >= 4 and prev["kind"] == "attack" and not prev["feint"] and not prev["chain"] and rng.random() < CHAIN_CHANCE
        if chain and prev["dir"] in options and len(options) > 1:
            options.remove(prev["dir"])                                   # 연속 공격은 앞과 다른 방향
        direction = rng.choice(options)
        kind = "attack" if chain else ("opening" if i >= 1 and rng.random() < 0.38 else "attack")
        feint = (not chain) and kind == "attack" and i >= 2 and not (prev and prev["feint"]) and rng.random() < 0.22
        ambush = (not chain) and (not feint) and kind == "attack" and i >= 4 and rng.random() < AMBUSH_CHANCE
        if chain:
            dur = CHAIN_DUR
        elif ambush:
            dur = rng.uniform(*AMBUSH_DUR)
        elif i < RING_ATTACKS:
            dur = rng.uniform(0.95, 1.1)                                  # 연습 구간: 박자가 일정하고 천천히
        else:
            dur = rng.uniform(*DUR)
        plan.append({"id": i, "kind": kind, "dir": direction, "feint": feint, "dur": dur, "chain": chain, "ambush": ambush,
                     "ring": kind == "opening" or i < RING_ATTACKS,
                     "start": cursor, "strike": cursor + dur})
        history.append(direction)
        gap = rng.uniform(*PAUSE) if rng.random() < PAUSE_CHANCE and i >= RING_ATTACKS else rng.uniform(*GAP)
        cursor += dur + LATE + gap
    # 연속 공격은 앞 공격 바로 뒤에 붙인다 (반격 찬스 없이 이어지도록 간격을 줄인다)
    for k in range(1, len(plan)):
        if plan[k]["chain"]:
            shift = plan[k]["start"] - (plan[k - 1]["strike"] + LATE + CHAIN_GAP)
            for later in plan[k:]:
                later["start"] -= shift
                later["strike"] -= shift
    return plan


class SwordParry:
    def __init__(self, names, broadcast, map_name=None, seed=None):
        self.names = list(names)
        self.connected = set(names)
        self.broadcast = broadcast
        self.rng = random.Random(seed)
        self.plan = make_plan(self.rng)
        self.points = {n: 0 for n in self.names}
        self.bad = {n: 0 for n in self.names}
        self.perfect = {n: 0 for n in self.names}
        self.kills = {n: 0 for n in self.names}      # 쓰러뜨린 적 (빈틈 공격 성공 + 반격 성공)
        self.poses = {n: [0.0, 0.0] for n in self.names}   # 폰을 기울인 정도 (좌우, 앞뒤: -1~1). 1인칭 칼과 다른 사람 화면에 쓴다
        self.counters = {}                           # 이름 -> {"dir", "until"} 열려 있는 반격 찬스
        self.bot_counter_plans = {}
        self.err_sum = {n: 0.0 for n in self.names}
        self.timed = {n: 0 for n in self.names}
        self.verdicts = {}            # (공격 번호, 이름) -> 판정
        self.current = None           # 지금 진행 중인 공격
        self.next_index = 0
        self.events = []
        self.clock = time.monotonic   # 시험에서 바꿔 끼울 수 있다
        self.t0 = None
        self.phase = "intro"          # intro -> count -> play -> over
        self.running = False
        self.virtual_players = set()
        self.bot_plans = {}
        self.hp = {n: MAX_HP for n in self.names}
        self.down_until = {}          # 이름 -> 기절에서 깨어나는 시각 (기절 중인 사람만)
        self.kos = {n: 0 for n in self.names}
        self.duel_after = None        # 공격이 끝나고 거합이 시작될 시각
        self.duel_started = False
        self.duel_done = False
        self.duel_index = 0
        self.duel_next_at = 0.0
        self.duel = None              # 진행 중인 거합 라운드
        self.last_duel_dir = None

    def now(self):
        return self.clock() - self.t0

    @property
    def attacks_done(self):
        return self.next_index >= len(self.plan) and self.current is None

    @property
    def finished(self):
        return self.attacks_done and self.duel_done

    # ----- 진행 -----
    async def run(self):
        self.running = True
        await self.broadcast({"type": "countdown", "data": {}})
        self.phase = "count"
        for n in range(COUNT_FROM, 0, -1):
            await self.broadcast({"type": "sp_count", "data": {
                "n": n, "names": self.names, "attacks": len(self.plan)}})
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
        """시간이 흐른 만큼 공격을 시작하고 끝낸다. 매 틱마다 부른다."""
        t = self.now()
        self.revive(t)
        if self.duel_started:
            self.duel_step(t)
            return
        if self.current is None and self.next_index < len(self.plan) and t >= self.plan[self.next_index]["start"]:
            self.current = self.plan[self.next_index]
            self.next_index += 1
            self.events.append({"type": "attack", "id": self.current["id"]})
            self.plan_bots(self.current)
        if self.current is not None:
            for name, (when, direction) in list(self.bot_plans.items()):
                if t >= when:
                    del self.bot_plans[name]
                    self.swing(name, direction, when)
        self.update_counters(t)
        if self.current is not None:
            if t >= self.current["strike"] + LATE:
                for name in self.names:
                    if name in self.connected and (self.current["id"], name) not in self.verdicts:
                        verdict = "stunned" if name in self.down_until else "dodge" if self.current["feint"] else "miss"
                        self.record(name, self.current, verdict, None)
                self.current = None
                self.bot_plans.clear()
        if self.attacks_done and not self.counters:                      # 공격이 끝나면 잠깐 쉬었다가 거합 대결로 넘어간다
            if self.duel_after is None:
                self.duel_after = t + DUEL_INTRO
                self.events.append({"type": "duel_intro", "rounds": DUEL_ROUNDS})
            elif t >= self.duel_after:
                self.start_duel(t)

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
        for name in sorted(self.virtual_players & set(self.counters) - set(self.down_until)):
            plan = self.bot_counter_plans.setdefault(
                name, t + self.rng.uniform(0.25, 0.6) if self.rng.random() < 0.7 else None)
            if plan is not None and t >= plan:
                self.swing(name, self.counters[name]["dir"], plan)
        for name in list(self.bot_counter_plans):
            if name not in self.counters:
                del self.bot_counter_plans[name]

    def snapshot(self):
        attack = None
        if self.current is not None:
            a = self.current
            attack = {"id": a["id"], "kind": a["kind"], "dir": a["dir"], "feint": a["feint"], "dur": a["dur"],
                      "ring": a["ring"], "chain": a["chain"], "ambush": a["ambush"],
                      "left": round(a["strike"] - self.now(), 3)}
        now = self.now()
        counters = {n: {"dir": c["dir"], "left": round(c["until"] - now, 3), "dur": round(c.get("dur", 0.5), 3)} for n, c in self.counters.items()}
        return {"t": round(now, 2), "index": self.next_index, "total": len(self.plan),
                "attack": attack, "counters": counters, "points": dict(self.points), "kills": dict(self.kills),
                "poses": {n: list(p) for n, p in self.poses.items()},
                "hp": dict(self.hp), "down": {n: round(max(0.0, u - now), 2) for n, u in self.down_until.items()},
                "duel": self.duel_snapshot(now),
                "events": list(self.events)}

    def duel_snapshot(self, now):
        d = self.duel
        if d is None:
            return None
        state = d["state"]
        return {"round": d["id"] + 1, "rounds": DUEL_ROUNDS, "state": state, "since": round(now - d["ready"], 2),
                "dir": d["dir"] if state != "wait" else None,                      # 신호 전에는 방향을 알려 주지 않는다
                "left": round(d["timeout"] - now, 2) if state == "signal" else None,
                "answered": sorted(d["answered"]), "order": list(d["order"]), "foul": sorted(d["foul"]),
                "rt": {n: round(v, 3) for n, v in d["rt"].items()}}

    # ----- 판정 -----
    def swing(self, name, direction, t=None, alt=None):
        """한 명이 휘둘렀다. 판정 이름을 돌려준다 (인정되지 않은 휘두름은 None).
        먼저 이번 공격의 타이밍 안인지 보고, 아니면 열려 있는 반격 찬스인지 본다."""
        if name not in self.connected or direction not in DIRS:
            return None
        t = self.now() if t is None else t
        if self.duel_started:
            return self.duel_swing(name, direction, t, alt)
        if name in self.down_until:                                  # 기절 중에는 휘둘러도 소용없다
            return None
        want = None                                                  # 대각선 휘두름이면 두 방향 중 맞는 쪽을 인정한다
        if alt in DIRS and alt != direction:
            a0, c0 = self.current, self.counters.get(name)
            if a0 is not None and (a0["id"], name) not in self.verdicts and not a0["feint"] and alt == a0["dir"]:
                want = alt
            elif c0 is not None and alt == c0["dir"] and direction != c0["dir"]:
                want = alt
        if want:
            direction = want
        self.events.append({"type": "swing", "name": name, "dir": direction})     # 화면에서 다른 사람의 검 동작을 보여 주는 용도
        a = self.current
        if a is not None and (a["id"], name) not in self.verdicts:
            dt = t - a["strike"]
            if -EARLY <= dt <= LATE:                   # 너무 이르거나 늦은 휘두름은 이 공격에서는 무시한다
                if a["feint"]:
                    verdict = "feint_hit"
                elif direction != a["dir"]:
                    verdict = "wrong"
                else:
                    verdict = "perfect" if abs(dt) <= PERFECT else "good" if abs(dt) <= GOOD else "ok"
                self.record(name, a, verdict, dt)
                return verdict
        c = self.counters.get(name)
        if c is not None and t <= c["until"] + COUNTER_GRACE and direction == c["dir"]:
            del self.counters[name]
            off = abs(t - c["until"])                                   # 원이 닫히는 순간(until)에서 얼마나 벗어났나
            grade = "perfect" if off <= COUNTER_PERFECT else "good"
            delta = COUNTER_POINTS[grade]
            self.points[name] += delta
            self.kills[name] += 1
            self.events.append({"type": "verdict", "id": c["attack_id"], "kind": "counter", "name": name,
                                "verdict": "counter", "grade": grade, "delta": delta, "dt": None})
            return "counter"
        return None

    def record(self, name, attack, verdict, dt):
        self.verdicts[(attack["id"], name)] = verdict
        self.points[name] += POINTS[verdict]
        hurt = verdict in BAD
        if hurt:
            self.bad[name] += 1
        if verdict == "perfect":
            self.perfect[name] += 1
        if verdict in TIMED and dt is not None:
            self.err_sum[name] += abs(dt)
            self.timed[name] += 1
            if attack["kind"] == "opening":
                self.kills[name] += 1                  # 빈틈을 베어 쓰러뜨렸다
            elif attack["id"] + 1 < len(self.plan) and self.plan[attack["id"] + 1]["chain"]:
                pass                                   # 바로 이어서 연속 공격이 오므로 반격 찬스는 없다
            else:                                      # 막았다 -> 적이 비틀거리고 반격 찬스가 열린다
                swung_at = attack["strike"] + dt
                nxt = self.plan[attack["id"] + 1]["start"] if attack["id"] + 1 < len(self.plan) else float("inf")
                need = swung_at + COUNTER_WINDOW + 0.5 - nxt              # 반격 시간이 끝난 뒤 0.5초 지나서 다음 공격이 오도록 뒤 일정을 미룬다
                if need > 0:
                    for later in self.plan[attack["id"] + 1:]:
                        later["start"] += need
                        later["strike"] += need
                    nxt += need
                until = min(swung_at + COUNTER_WINDOW, nxt - 0.05)
                if until > swung_at + 0.3:
                    self.counters[name] = {"dir": OPPOSITE[attack["dir"]], "start": swung_at, "until": until, "dur": until - swung_at, "attack_id": attack["id"]}
        self.events.append({"type": "verdict", "id": attack["id"], "kind": attack["kind"], "name": name,
                            "verdict": verdict, "delta": POINTS[verdict], "dt": None if dt is None else round(dt, 3)})
        if hurt:
            self.hurt(name, self.now())

    # ----- 체력 -----
    def hurt(self, name, t):
        if self.hp[name] <= 0:
            return
        self.hp[name] -= 1
        self.events.append({"type": "hurt", "name": name, "hp": self.hp[name]})
        if self.hp[name] <= 0:                                       # 체력이 0: 잠깐 기절한다
            self.down_until[name] = t + KO_TIME
            self.kos[name] += 1
            self.counters.pop(name, None)
            self.events.append({"type": "ko", "name": name, "time": KO_TIME})

    def revive(self, t):
        for name, until in list(self.down_until.items()):
            if t >= until:
                del self.down_until[name]
                self.hp[name] = 1
                self.events.append({"type": "revive", "name": name, "hp": 1})

    # ----- 거합 대결 -----
    def start_duel(self, t):
        self.duel_started = True
        self.duel_index = 0
        self.duel_next_at = t
        self.duel = None
        self.counters.clear()
        self.bot_plans.clear()
        self.bot_counter_plans.clear()
        for n in self.names:                                         # 거합은 새 마음으로: 체력과 기절을 되돌린다
            self.hp[n] = MAX_HP
        self.down_until.clear()

    def begin_round(self, t):
        direction = self.rng.choice([d for d in DIRS if d != self.last_duel_dir])
        self.last_duel_dir = direction
        signal = t + DUEL_READY + self.rng.uniform(*DUEL_WAIT)
        self.duel = {"id": self.duel_index, "dir": direction, "state": "wait", "ready": t, "signal": signal,
                     "timeout": signal + DUEL_TIMEOUT, "answered": set(), "order": [], "rt": {}, "foul": set(),
                     "lock": {}, "wrong": {}, "bots": {}, "result_until": None}
        self.events.append({"type": "duel_round", "round": self.duel_index + 1, "rounds": DUEL_ROUNDS})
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
        self.events.append({"type": "signal", "round": d["id"] + 1, "dir": d["dir"]})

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
            self.duel_next_at = t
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
            if rank == 0:
                self.kills[name] += 1
                d["timeout"] = min(d["timeout"], t + DUEL_AFTER_FIRST)  # 먼저 베어졌다: 나머지는 서둘러야 한다
            self.events.append({"type": "duel_hit", "name": name, "round": d["id"] + 1, "rank": rank, "rt": round(rt, 3), "delta": delta})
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

    # ----- 가상 참가자 (시험 모드) -----
    def plan_bots(self, attack):
        for name in sorted(self.virtual_players & self.connected):
            roll = self.rng.random()
            if name in self.down_until:
                continue                                          # 기절 중
            if attack["feint"]:
                if roll < 0.12:
                    self.bot_plans[name] = (attack["strike"] + self.rng.uniform(-0.2, 0.1), self.rng.choice(DIRS))
            elif roll < 0.10:
                continue                                          # 놓침
            elif roll < 0.20:
                self.bot_plans[name] = (attack["strike"] + self.rng.uniform(-0.2, 0.1), self.rng.choice(DIRS))
            else:
                when = attack["strike"] + max(-0.45, min(0.25, self.rng.gauss(0, 0.13)))
                self.bot_plans[name] = (when, attack["dir"])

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
