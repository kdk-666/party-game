"""손가락 사격 (대회용 게임).
폰 후면 카메라로 손을 인식해서 검지가 가리키는 방향으로 총을 쏜다. 주먹을 쥐면 발사.
모든 플레이어에게 같은 위치·같은 순간에 표적이 나오지만, 화면(맵)은 각자 따로다.
내가 맞힌 표적은 내 화면에서만 사라지고, 가장 많이 맞힌 사람이 이긴다.
손 인식은 폰(브라우저)에서 하고, 서버는 조준 각도와 발사 이벤트만 받아 표적과 명중을 판정한다.

좌표: 가로 0~1, 세로 0~FIELD_H (위가 0). 총은 아래 가운데. 각도는 오른쪽 0도, 위쪽 90도.
"""
import asyncio
import math
import random
import time

RANK_POINTS = [1000, 700, 500, 300]
TIME_LIMIT = 45.0        # 경기 시간(초)
COUNT_FROM = 3           # 카운트다운 시작 숫자
TICK = 1 / 20            # 초당 20번 상태를 보낸다
FIELD_H = 1.3
GUN = (0.5, FIELD_H)
MAX_TARGETS = 5
SPAWN_EVERY = (0.35, 0.8)
LIFE = (5.5, 7.5)      # 표적이 사라지기까지의 시간(초)
RADIUS = (0.055, 0.085)
# 표적 종류: 보통(1점) / 황금(2점, 작고 빨리 사라짐) / 해골(-1점, 맞히면 감점)
KINDS = {"normal": 1, "gold": 2, "skull": -1}
KIND_WEIGHTS = [("normal", 0.62), ("gold", 0.16), ("skull", 0.22)]
MAX_SKULLS, MAX_GOLD = 2, 1             # 한꺼번에 화면에 나오는 개수 제한
GOLD_LIFE = (3.8, 5.0)
SHOT_COOLDOWN = 0.45
MIN_ANGLE, MAX_ANGLE = 5.0, 175.0
MIN_SPAWN_ANGLE = 40.0      # 표적은 총에서 본 각도가 40~140도 안에서만 나온다 (아래쪽 구석은 손가락으로 겨누기 어렵다)
MIN_SPAWN_ABOVE_GUN = 0.5   # 총보다 이만큼 이상 위에서만 나온다 (화면 맨 아래 띠 제외)


def clamp_angle(angle):
    return max(MIN_ANGLE, min(MAX_ANGLE, float(angle)))


def ray_hit_distance(angle, target):
    """총에서 angle 방향으로 쏜 선이 표적(원)에 맞으면 총에서 표적까지 거리, 아니면 None."""
    rad = math.radians(angle)
    dx, dy = math.cos(rad), -math.sin(rad)
    tx, ty = target["x"] - GUN[0], target["y"] - GUN[1]
    along = tx * dx + ty * dy
    if along <= 0:
        return None
    if abs(tx * dy - ty * dx) <= target["r"]:
        return along
    return None


class FingerShoot:
    def __init__(self, names, broadcast):
        self.names = list(names)
        self.connected = set(names)
        self.broadcast = broadcast
        self.hits = {n: 0 for n in self.names}
        self.misses = {n: 0 for n in self.names}      # 아무것도 못 맞힌 발사 횟수 (동점일 때 적은 사람이 위)
        self.reached_at = {}                      # 가장 최근에 맞힌 시각 (동점이면 먼저 도달한 사람이 위)
        self.aims = {n: 90.0 for n in self.names}
        self.aim_updated_at = {}  # Monotonic timestamps for the optional paired-phone trigger.
        self.last_shot = {n: -99.0 for n in self.names}
        self.targets = []
        self.events = []
        self.next_id = 1
        self.time = 0.0
        self.next_spawn = 0.3
        self.phase = "intro"
        self.running = False
        self.practice = False
        self.virtual_players = set()
        self.bot_next = {}

    # ----- 진행 -----
    async def run(self):
        self.running = True
        await self.broadcast({"type": "countdown", "data": {}})
        self.phase = "count"
        for n in range(COUNT_FROM, 0, -1):
            await self.broadcast({"type": "fs_count", "data": {
                "n": n, "names": self.names, "time_limit": TIME_LIMIT}})
            await asyncio.sleep(1)
        self.phase = "play"
        loop = asyncio.get_running_loop()
        prev = loop.time()
        while self.connected and self.time < TIME_LIMIT:
            await asyncio.sleep(TICK)
            now = loop.time()
            dt, prev = min(now - prev, 0.1), now
            self.step(dt)
            await self.broadcast({"type": "fs_state", "data": self.snapshot()})
            self.events = []
        self.phase = "over"
        self.running = False
        if not self.connected:
            await self.broadcast({"type": "game_cancelled", "data": {}})
            return None
        ranking = self.ranking()
        top = self.hits[ranking[0]] if ranking else 0
        result = {
            "winner": ranking[0] if top > 0 else None,
            "ranking": ranking,
            "scores": self.scores(),
            "results": {n: {"hits": self.hits[n], "misses": self.misses[n]} for n in self.names},      # hits = 사격 점수
        }
        await self.broadcast({"type": "fs_over", "data": result})
        return result

    async def run_practice(self, remaining):
        self.practice = True
        self.running = True
        self.phase = "play"
        loop = asyncio.get_running_loop()
        prev = loop.time()
        try:
            while self.connected and remaining() > 0:
                await asyncio.sleep(TICK)
                now = loop.time()
                dt, prev = min(now - prev, 0.1), now
                self.step(dt)
                data = self.snapshot()
                data.update(practice=True, left=max(0, remaining()))
                await self.broadcast({"type": "fs_state", "data": data})
                self.events = []
        finally:
            self.running = False
            self.phase = "over"

    def step(self, dt):
        self.time += dt
        self.targets = [t for t in self.targets if self.time - t["born"] < t["life"]]
        if self.time >= self.next_spawn and len(self.targets) < MAX_TARGETS:
            self.spawn_target()
            self.next_spawn = self.time + random.uniform(*SPAWN_EVERY)
        self.update_bots(dt)

    def pick_kind(self):
        alive = [t["kind"] for t in self.targets]
        choices = [(k, w) for k, w in KIND_WEIGHTS
                   if not (k == "skull" and alive.count("skull") >= MAX_SKULLS)
                   and not (k == "gold" and alive.count("gold") >= MAX_GOLD)]
        kinds, weights = zip(*choices)
        return random.choices(kinds, weights)[0]

    def spawn_target(self):
        kind = self.pick_kind()
        r = random.uniform(*RADIUS) * (0.85 if kind == "gold" else 1.0)
        # 손가락으로 겨누기 어려운 아래쪽 구석(총에서 거의 옆으로 보이는 자리)은 피한다:
        # 총에서 본 각도가 MIN_SPAWN_ANGLE~(180-MIN_SPAWN_ANGLE) 안이고, 화면 아래쪽 띠에는 나오지 않는다.
        for _ in range(60):
            x = random.uniform(r + 0.04, 1 - r - 0.04)
            y = random.uniform(r + 0.03, FIELD_H - MIN_SPAWN_ABOVE_GUN)
            dist = math.hypot(x - GUN[0], GUN[1] - y)
            ang = math.degrees(math.atan2(GUN[1] - y, x - GUN[0]))
            if not (MIN_SPAWN_ANGLE <= ang <= 180 - MIN_SPAWN_ANGLE) or dist < 0.35:
                continue
            if all(math.hypot(x - t["x"], y - t["y"]) > r + t["r"] + 0.04 for t in self.targets):
                break
        else:
            return
        self.targets.append({"id": self.next_id, "x": round(x, 3), "y": round(y, 3), "r": round(r, 3),
                             "born": self.time,
                             "life": random.uniform(*(GOLD_LIFE if kind == "gold" else LIFE)),
                             "kind": kind, "value": KINDS[kind], "taken": set()})          # 이 표적을 이미 맞힌 사람들
        self.next_id += 1

    def snapshot(self):
        return {
            "t": round(self.time, 2),
            "left": round(max(0.0, TIME_LIMIT - self.time), 1),
            "targets": [{"id": t["id"], "x": t["x"], "y": t["y"], "r": t["r"],
                         "age": round(self.time - t["born"], 2), "life": round(t["life"], 2),
                         "by": sorted(t["taken"]), "kind": t["kind"]} for t in self.targets],
            "aims": {n: round(a, 1) for n, a in self.aims.items()},
            "hits": dict(self.hits),
            "ranks": {n: i + 1 for i, n in enumerate(self.ranking())},     # 경기 중 순위도 최종 순위와 같은 규칙으로 보여 준다
            "events": self.events,
        }

    # ----- 발사 판정 -----
    def shoot(self, name, angle):
        """발사 한 번을 처리한다. 맞힌 표적 id를 돌려주고, 못 맞히면 None."""
        if self.phase != "play" or name not in self.connected:
            return None
        if self.time - self.last_shot.get(name, -99.0) < SHOT_COOLDOWN:
            return None
        self.last_shot[name] = self.time
        angle = clamp_angle(angle)
        self.aims[name] = angle
        best, best_d = None, None
        for t in self.targets:
            if name in t["taken"]:                     # 내가 이미 맞힌 표적은 내 화면에 없다
                continue
            d = ray_hit_distance(angle, t)
            if d is not None and (best_d is None or d < best_d):
                best, best_d = t, d
        if best is None:
            self.misses[name] += 1
            self.events.append({"type": "miss", "name": name, "angle": round(angle, 1)})
            return None
        best["taken"].add(name)                        # 다른 사람 화면에는 그대로 남는다
        self.hits[name] += best["value"]               # hits는 사격 점수 (해골을 맞히면 줄어든다)
        self.reached_at[name] = self.time
        self.events.append({"type": "hit", "name": name, "angle": round(angle, 1),
                            "id": best["id"], "x": best["x"], "y": best["y"],
                            "kind": best["kind"], "value": best["value"]})
        return best["id"]

    def update_bots(self, dt):
        """연습용 가상 참가자: 가끔 표적을 노려서 쏜다."""
        for name in sorted(self.virtual_players & self.connected):
            if self.time < self.bot_next.get(name, 0.0):
                continue
            options = [t for t in self.targets if name not in t["taken"] and t["kind"] != "skull"]   # 봇은 해골을 피한다
            if not options:
                continue
            self.bot_next[name] = self.time + random.uniform(1.4, 3.2)
            t = random.choice(options)
            ang = math.degrees(math.atan2(GUN[1] - t["y"], t["x"] - GUN[0]))
            if random.random() > 0.6:
                ang += random.choice([-1, 1]) * random.uniform(8, 20)
            self.shoot(name, ang)

    # ----- 순위 -----
    def ranking(self):
        """순위 규칙: 사격 점수 높은 순 -> 동점이면 빗나간 발사가 적은 순 -> 그래도 같으면 그 점수에 먼저 도달한 순."""
        return sorted(self.names, key=lambda n: (-self.hits[n], self.misses[n], self.reached_at.get(n, math.inf), n))

    def scores(self):
        out = {}
        for i, n in enumerate(self.ranking()):
            out[n] = RANK_POINTS[i] if i < len(RANK_POINTS) else 100
        return out

    # ----- 폰이 보낸 메시지 -----
    async def on_message(self, name, kind, data):
        data = data if isinstance(data, dict) else {}
        if name not in self.connected:
            return
        angle = data.get("angle")
        if isinstance(angle, bool) or not isinstance(angle, (int, float)) or not math.isfinite(angle):
            return
        if kind == "fs_aim":
            self.aims[name] = clamp_angle(angle)
            self.aim_updated_at[name] = time.monotonic()
        elif kind == "fs_shoot":
            self.shoot(name, angle)

    async def on_motion(self, name, value):
        pass

    async def remove_player(self, name):
        self.connected.discard(name)
