"""검 쓸어베기 (대회용 게임, 게임 ID는 sword_parry 그대로). 넓은 3D 묘지 맵을 길 따라 걸어가며 몰려오는 적 무리를 3D 칼로 베어 쓰러뜨린다.

위 스포츠 리조트의 '검술 연속 대련'처럼, 맵 위 정해진 길을 따라 자동으로 걷다가 적 무리를 만나면 멈추고, 무리를 다 쓰러뜨리면 다시 걷는다.
모든 참가자가 같은 길과 같은 적 무리를 각자 따로 상대한다(진행 상태와 판정은 사람마다 따로).
 - 무리 안의 적은 앞쪽에서 다가온다. 베기 범위(REACH) 안에 들어온 적만 벨 수 있다.
 - 좌/우로 휘두르면 가운데와 그쪽 절반의 적을 한 번에 쓸어 벤다. 위/아래로 휘두르면 가운데의 적을 더 멀리서 벤다.
 - 한 번에 여럿을 베면 보너스 점수. 적이 몸에 닿으면 점수를 잃고 콤보가 끊긴다.
순위: 점수 -> 쓰러뜨린 수 -> 맞은 횟수가 적은 순.

폰은 휘두른 방향(sp_swing)과 칼끝 기울기(sp_pose)만 서버로 보내고, 서버가 자기 시계로 판정한다.
무리의 적은 '그 사람이 무리를 만난 시각(fs)'과 일정표(encounters)로 위치가 정해지므로, 화면은 일정표와 진행 상태(prog)만 받아 스스로 그린다.
"""
import asyncio
import logging
import math
import random
import time

RANK_POINTS = [1000, 700, 500, 300]
DIRS = ("up", "down", "left", "right")
COUNT_FROM = 8             # 카운트다운. 앞 4초는 폰을 쥐고 기준 자세를 잡는 시간
TICK = 1 / 20              # 초당 20번 상태를 보낸다
PLAY_SECONDS = 150         # 게임 시간 제한(모두 끝까지 가면 그 전에 끝난다)
WALK_SPEED = 3.2           # 자동 전진 속도(길 위 m/s). 나중에 직접 전진으로 더 빨라질 수 있다
RUN_BONUS = 2.8            # 제자리 달리기를 최대로 하면 걷는 속도에 이만큼 더한다 (최대 3.2 + 2.8 = 6.0 m/s)
RUN_STALE = 0.8            # 달리기 신호가 이 시간(초) 넘게 안 오면 멈춘 것으로 본다 (웹캠이 꺼지거나 사람이 안 보일 때)
ADV_MAX = 16.0             # 무리와 싸울 때 달려서 앞으로 나아갈 수 있는 최대 거리(m)
ADV_CLOSE = 3.5            # 싸울 때 달리면 가장 가까운 적이 이 거리(칼 길이 REACH 3.2 + 몸 반지름 정도) 안에 들어올 때까지만 다가간다. 너무 붙으면 칼 휘두르기 어려워 2.8에서 늘렸다
PATH_LEN = 170.0           # 맵의 길 전체 길이(m). 화면이 길 곡선을 이 길이에 맞춰 그린다
# 길을 지나는 점 (x, 높이, z). 화면이 부드러운 곡선으로 이어 그리고 PATH_LEN에 맞춰 크기를 조절한다
PATH_POINTS = [(0, 0, 0), (2, 0, -20), (12, 1, -40), (28, 2.5, -55), (34, 4, -78), (24, 5, -98), (6, 5, -108),
               (-14, 4, -120), (-30, 3, -140), (-28, 1.5, -165), (-10, 1, -182), (8, 1.5, -200), (10, 2, -225)]
ENCOUNTER_S = [26.0, 52.0, 80.0, 108.0, 138.0]      # 적 무리를 만나는 길 위 위치(m)
HIT_Z = 2.2                # 적이 이 거리까지 다가와 멈추고 공격 동작을 시작한다 (아직 베어 낼 수 있다). 너무 붙으면 칼을 휘두르기 어려워 1.0 -> 1.6 -> 2.2로 늘렸다
ATTACK_WINDUP = 0.8        # 적이 멈춘 뒤 이 시간이 지나야 실제로 맞는다. 그 안에 베면 맞지 않는다
FIGHT_TIMEOUT = 22.0       # 무리와 이 시간 넘게 싸우면 남은 적은 물러나고 다시 걷는다
CLEAR_DELAY = 1.2          # 무리를 다 처리하고 이 시간 뒤에 다시 걷는다
REACH = 3.2                # 좌/우 베기가 닿는 거리. 화면 칼(몸에서 칼끝까지)의 길이와 같다 (클라이언트가 이 값으로 칼 길이를 맞춘다)
REACH_VERTICAL = 3.3       # 위/아래 베기가 닿는 거리 (칼이 앞으로 완전히 뻗을 때의 길이)
SIDE_LIMIT = 1.4           # 옆으로 휘두를 때, 휘두른 반대쪽으로 이 가로 위치까지 벤다 (가운데를 지나치지 않게)
CENTER_WIDTH = 2.2         # 위/아래로 휘두를 때, 가로 위치가 이 범위 안인 적만 벤다
SWEEP_WIDTH = 4.0          # 옆으로 휘두를 때, 휘두른 쪽으로 이 가로 위치까지 벤다 (가장 바깥 줄까지)
DIR_VECTOR = {"left": (-1.0, 0.0), "right": (1.0, 0.0), "up": (0.0, 1.0), "down": (0.0, -1.0)}   # 방향 이름 -> (가로, 세로) 휘두른 방향
HIT_GAP = 0.05             # 칼날 적중 신호를 이 간격보다 촘촘하게 받으면 무시한다
HIT_SLACK = 1.2            # 화면과 서버의 시간 차이를 감안해, 칼날이 닿았다는 적이 사거리보다 이만큼 더 멀어도 인정한다
SWING_COOLDOWN = 0.2       # 한 번 휘두른 뒤 이 시간 동안은 다음 휘두름을 세지 않는다
KILL_POINTS = 10
MULTI_BONUS = 5            # (한 번에 벤 적 수 - 1) x 이 값을 더한다
HIT_PENALTY = 15
PRACTICE_AIM = 4.0         # 준비 화면 연습에서 앞 몇 초는 기준 자세를 잡는 시간이다 (적이 나오지 않는다)
PRACTICE_LOOP = 40.0       # 연습 판 길이. 끝나면 처음부터 다시 한다
KINDS = ("skeleton", "zombie")
# ----- 보스 (길 끝에서 만난다) -----
BOSS_S = 156.0             # 보스를 만나는 길 위 위치
BOSS_ID = 9999             # 화면이 보스를 벴다고 알릴 때 쓰는 id
BOSS_DIST = 3.4            # 보스가 나에게서 떨어져 서 있는 거리(m)
BOSS_HP = 8
BOSS_IDLE = 1.3            # 보스가 다음 공격을 준비하기 전 쉬는 시간
BOSS_WIND = 1.5            # 공격 예고(칼을 치켜들고 방향을 보여 줌) 시간. 체력이 줄수록 조금씩 빨라진다
BOSS_BLOCK_WINDOW = 1.0    # 공격이 닿기 직전 이 시간 안에 칼을 그 방향으로 세우거나 그 방향으로 휘두르면 막은 것이다
BOSS_STAGGER = 3.2         # 막혔을 때 보스가 휘청거리는 시간. 이때만 벨 수 있다
BOSS_RECOVER = 1.0         # 맞은 뒤 내가 정신 차리는 시간
BOSS_HIT_GAP = 0.3         # 휘청거릴 때 보스를 벨 수 있는 최소 간격
BOSS_HIT_POINTS = 20
BOSS_KILL_POINTS = 100
BOSS_HIT_PENALTY = 25
BOSS_TIMEOUT = 75.0        # 보스와 이 시간 넘게 싸우면 끝난다
BOSS_CHIP = 20             # 휘청거릴 때 한 번 베면 체력 BOSS_HP를 이 수로 나눈 만큼 달고, 공격 중에 베면 그 1/BOSS_CHIP 만큼 단다 (칩 피해)
BOSS_ANGLE_STEP = 15       # 보스 공격이 오는 방향(각도)은 이 간격의 값 중 하나다
BOSS_ANGLE_MAX = 180       # 공격은 위쪽 반원(0도 오른쪽 ~ 90도 위 ~ 180도 왼쪽)에서만 온다
# ----- 걸어가는 동안 보스가 던지는 뼈 (위에서 떨어져서 위쪽으로 막아야 한다) -----
BONE_FIRST_S = 12.0        # 길 위 이 위치를 지나면 첫 뼈가 날아온다
BONE_WIND = 2.0            # 뼈가 날아오는 시간
BONE_BLOCK_WINDOW = 1.0    # 뼈가 닿기 직전 이 시간 안에 위로 칼을 세우거나 휘두르면 막은 것이다
BONE_CLEAR = 13.0          # 다음 적 무리나 보스까지 이만큼은 남아 있어야 뼈를 던진다
BONE_PENALTY = 10
BONE_BLOCK_POINTS = 5
BLOCK_HOLD = 0.25          # 막기는 칼을 그 자세로 이만큼(초) 계속 들고 있어야 한다 (지나가다 스친 자세는 막기가 아니다)
BLOCK_QUIET = 0.15         # 휘두른 직후 이만큼은 막기로 세지 않는다
STEADY_SPEED = 2.0         # 칼 자세가 이 속도(1/초)보다 빨리 바뀌는 동안은 휘두르는 중이라 막기로 세지 않는다
STEADY_PAUSE = 0.12        # 빠르게 움직인 뒤 이 시간은 계속 움직이는 중으로 본다
GUARD_TOL = 40             # 칼날이 공격 방향과 수직(90도)에서 이만큼(도) 안쪽으로 어긋나 있으면 막은 것이다 (화면 client의 GUARD_TOL과 같아야 한다)
GUARD_TOL_UP = 55          # 위에서 오는 공격(60~120도)과 뼈는 칼을 가로로 눕혀야 해서 손목이 불편하다. 눕힌 정도(수평에서 이만큼 안쪽)를 더 넉넉히 봐준다
GUARD_MIN = 0.45           # 칼이 화면 쪽으로(앞으로) 뻗어 화면에서 거의 점으로 보일 때는 방향을 알 수 없어 막기로 세지 않는다 (칼끝의 좌우·위아래 성분 크기)
BONE_ANGLE = 90            # 뼈는 늘 위에서 온다


def unit(angle):
    return math.cos(math.radians(angle)), math.sin(math.radians(angle))


def blade_blocks(angle, pose):
    """화면에 보이는 칼날이 공격을 막고 있는가. 칼날이 공격 방향과 수직으로 놓여야 한다 (칼날의 위쪽·아래쪽 끝은 구분하지 않는다).
    angle은 공격이 오는 방향(도, 0 = 오른쪽, 90 = 위, 180 = 왼쪽). pose = [좌우, 앞뒤, 위아래]: 칼끝이 화면에서 가리키는 방향은 (좌우, 위아래)다.
    예) 좌우에서 오는 공격은 칼을 세우면 막고 눕히면 못 막는다. 위에서 오는 공격은 칼을 눕혀야 막는다. 대각선 공격은 반대 대각선으로 놓아야 한다."""
    x, up = pose[0], pose[2]
    if math.hypot(x, up) < GUARD_MIN:
        return False
    diff = (math.degrees(math.atan2(up, x)) - (angle + 90)) % 180
    return min(diff, 180 - diff) <= (GUARD_TOL_UP if 60 <= angle <= 120 else GUARD_TOL)


def swing_blocks(angle, h, v, need=0.7):
    """공격이 오는 쪽으로 칼을 휘둘러도 막은 것으로 본다 (휘두른 방향이 공격 방향과 45도 안쪽)."""
    sx, sy = unit(angle)
    n = math.hypot(h, v)
    return n > 1e-6 and (h * sx + v * sy) / n > need


def bone_gaps(seed):
    """뼈를 던지는 간격(걸은 길 m). 모두 같다."""
    rng = random.Random(seed * 13 + 5)
    return [round(rng.uniform(16, 26), 1) for _ in range(12)]


def boss_attacks(seed):
    """보스 공격이 오는 방향(도) 순서. 위쪽 반원 어느 쪽에서든 오고, 연달아 비슷한 방향이 나오지 않는다."""
    rng = random.Random(seed * 7 + 3)
    steps = BOSS_ANGLE_MAX // BOSS_ANGLE_STEP + 1
    out, last = [], None
    for _ in range(40):
        while True:
            a = rng.randrange(steps) * BOSS_ANGLE_STEP
            if last is None or min((a - last) % 360, (last - a) % 360) >= 60:
                break
        out.append(a); last = a
    return out


WEAK_ON = True                 # 약점 방향 규칙: 적 머리 위 화살표 방향으로 베야 쓰러진다. False로 바꾸면 끈다
WEAK_DIRS = ("left", "right", "down")   # 아래에서 위로 올려베기("up")는 잘 인식되지 않아 약점 방향에서 뺐다 (weak_matches는 up도 알고 있다)
WEAK_WEIGHTS = (3, 3, 2)       # 약점 방향이 나올 비율 (좌우는 휘두르기 쉬워 조금 더 자주)
SWING_MATCH = 0.6              # 칼날이 닿은 시각 이 시간(초) 안에 폰이 알린 휘두름 방향도 약점 방향 확인에 쓴다
WEAK_COS = 0.64                # 휘두른 방향이 약점 방향과 이 값(cos 50도) 넘게 맞아야 벤다. 대각선은 두 방향 모두에 걸린다
ARRIVE_GAP = (1.0, 1.5)        # 적들이 내 앞에 도착해 공격 동작을 시작하는 시각 사이의 최소 간격(초). 한꺼번에 오지 않고 한 마리씩 차례로 온다
LANES = [-2.4, -1.2, 0.0, 1.2, 2.4]      # 적이 서는 가로 줄. 정면 가까이 모아 휘두르기 쉽게 한다


def make_encounters(seed):
    """적 무리 일정표. [{s, mobs: [{id, x, d0, delay, speed, kind}, ...]}, ...]
    s: 무리를 만나는 길 위 위치. 적은 무리를 만난 시각(fs)부터 delay초 뒤에 앞쪽 d0 거리에서 나타나 speed로 다가온다. x는 가로 위치."""
    rng = random.Random(seed)
    out, eid = [], 0
    for k, s in enumerate(ENCOUNTER_S):
        progress = k / max(1, len(ENCOUNTER_S) - 1)
        count = 4 + k + (1 if k >= 3 else 0)
        mobs = []
        for i in range(count):
            row = i // len(LANES)
            mobs.append({"id": eid, "x": rng.choice([l for l in LANES if all(abs(l - m["x"]) > .1 or m["d0"] != round(11 + row * 3.5, 1) for m in mobs)]),
                         "d0": round(11 + row * 3.5, 1), "delay": round(rng.uniform(0, 1.2) + row * 1.4, 2),
                         "speed": round(rng.uniform(1.5, 2.1) + progress * 0.4, 2), "kind": rng.choice(KINDS)})
            eid += 1
        # 약점 방향과 도착 순서는 따로 만든 난수로 정한다 (적의 위치·속도는 예전과 같은 값을 유지한다)
        rng2 = random.Random(seed * 7919 + k)
        for m in mobs:
            w = rng2.choices(WEAK_DIRS, WEAK_WEIGHTS)[0]          # 켜든 끄든 같은 난수를 써서 적의 도착 순서가 바뀌지 않게 한다
            if WEAK_ON:
                m["weak"] = w
        prev = None
        for m in sorted(mobs, key=arrive_time):                        # 도착 시각이 너무 붙은 적은 늦춘다
            need = None if prev is None else prev + rng2.uniform(*ARRIVE_GAP)
            if need is not None and arrive_time(m) < need:
                m["delay"] = round(m["delay"] + need - arrive_time(m), 2)
            prev = arrive_time(m)
        out.append({"s": s, "mobs": mobs})
    return out


def practice_encounters(seed):
    """준비 화면 연습용: 길 시작 가까이에서 적 무리 하나를 느리게 만난다."""
    enc = make_encounters(seed)[0]
    return [{"s": 8.0, "mobs": [dict(m, speed=round(m["speed"] * .8, 2)) for m in enc["mobs"]]}]


def sweep_window(h, v):
    """휘두른 방향 (h: 오른쪽 +, v: 위쪽 +)으로 벨 수 있는 범위를 돌려준다: (부호 s, 하한 lo, 상한 hi, 닿는 거리).
    적의 가로 위치 x에 대해 lo <= s*x <= hi 이면 벤다. 옆으로 휘두를수록 넓게 쓸고, 위/아래로 휘두를수록 좁지만 멀리 닿는다."""
    n = math.hypot(h, v) or 1.0
    wh = abs(h) / n                                            # 얼마나 옆으로 휘둘렀나 (0 = 위/아래, 1 = 완전히 옆)
    s = (1 if h > 0 else -1) if wh > 1e-6 else 1
    lo = -(CENTER_WIDTH + (SIDE_LIMIT - CENTER_WIDTH) * wh)
    hi = CENTER_WIDTH + (SWEEP_WIDTH - CENTER_WIDTH) * wh
    reach = REACH + (REACH_VERTICAL - REACH) * (1 - wh)
    return s, lo, hi, reach


def enemy_z(mob, tf):
    """무리를 만난 지 tf초 뒤, 적이 나에게서 앞쪽으로 떨어진 거리. 나타나기 전(tf < delay)에도 시작 거리로 돌려주고, HIT_Z에서 멈춘다."""
    return max(HIT_Z, mob["d0"] - mob["speed"] * max(0.0, tf - mob["delay"]))


def weak_matches(weak, h, v):
    """휘두른 방향 (h, v)이 적의 약점 방향(left/right/up/down)과 맞는가. 약점이 없는 적(None)은 어느 방향으로든 벤다."""
    if weak not in DIR_VECTOR:
        return True
    n = math.hypot(h, v)
    if n < 1e-6:
        return False
    wx, wy = DIR_VECTOR[weak]
    return (h * wx + v * wy) / n >= WEAK_COS


def arrive_time(mob):
    """무리를 만난 뒤 이 시간(tf)이 지나면 적이 내 앞(HIT_Z)에 도착해 공격 동작을 시작한다."""
    return mob["delay"] + (mob["d0"] - HIT_Z) / mob["speed"]


def hit_time(mob):
    """무리를 만난 뒤 이 시간(tf)이 지나면 적의 공격이 맞는다 (도착하고 ATTACK_WINDUP 뒤)."""
    return arrive_time(mob) + ATTACK_WINDUP


class SwordParry:
    def __init__(self, names, broadcast, map_name=None, seed=None):
        self.names = list(names)
        self.connected = set(names)
        self.broadcast = broadcast
        self.seed = seed if seed is not None else random.randrange(1 << 30)
        self.encounters = make_encounters(self.seed)
        self.attacks = boss_attacks(self.seed)
        self.gaps = bone_gaps(self.seed)
        self.swung = {}                                  # 이름 -> (마지막 휘두름 시각, h, v)
        self.boss_on = True                              # 연습 판에서는 보스가 없다
        self.points = {n: 0 for n in self.names}
        self.kills = {n: 0 for n in self.names}
        self.hits = {n: 0 for n in self.names}          # 맞은 횟수
        self.combo = {n: 0 for n in self.names}
        self.best_combo = {n: 0 for n in self.names}
        self.gone = {n: set() for n in self.names}      # 이름 -> 이미 처리된(쓰러졌거나 몸에 닿은) 적 id
        self.last_swing = {n: -9.0 for n in self.names}
        self.moving_until = {n: -9.0 for n in self.names}      # 이 시각까지는 칼을 빠르게 움직이는 중
        self.pose_at = {}                                      # 이름 -> 마지막 자세를 받은 시각
        self.poses = {n: [0.0, 0.0, 1.0] for n in self.names}   # 폰을 기울인 정도 (좌우, 앞뒤, 위아래: -1~1). 칼의 움직임에 쓴다
        self.runs = {n: (0.0, -9.0) for n in self.names}          # 이름 -> (제자리 달리기 세기 0~1, 받은 시각). 웹캠이 알려 준다
        self.reset_progress()
        self.events = []
        self.clock = time.monotonic      # 시험에서 바꿔 끼울 수 있다
        self.t0 = None
        self.phase = "intro"             # intro -> count -> play -> over
        self.running = False
        self.practice = False
        self.virtual_players = set()

    def reset_progress(self, t=0.0):
        """모두 길의 시작점에서 걷기 시작한 상태로 되돌린다. mode: walk(걷는 중) / fight(무리와 싸우는 중) / clear(무리를 처리한 뒤 잠깐) / done(끝까지 감)."""
        self.prog = {n: {"s": 0.0, "mode": "walk", "enc": 0, "fs": None, "cleared_at": None, "done_at": None, "boss": None, "bone": None, "bone_i": 0, "next_bone": BONE_FIRST_S, "adv": 0.0, "spd": 0.0} for n in self.names}
        self.last_t = t

    def now(self):
        return self.clock() - self.t0

    @property
    def finished(self):
        return self.now() >= PLAY_SECONDS or (bool(self.prog) and all(p["mode"] == "done" for p in self.prog.values()))

    # ----- 진행 -----
    async def run(self):
        self.running = True
        await self.broadcast({"type": "countdown", "data": {}})
        self.phase = "count"
        for n in range(COUNT_FROM, 0, -1):
            await self.broadcast({"type": "sp_count", "data": {"n": n, "names": self.names}})
            for _ in range(max(1, round(1 / TICK))):         # 카운트다운 중에도 칼 움직임을 보여 준다
                await asyncio.sleep(TICK)
                await self.broadcast({"type": "sp_poses", "data": {"poses": {k: list(v) for k, v in self.poses.items()}}})
        self.phase = "play"
        self.t0 = self.clock()
        self.reset_progress()
        await self.broadcast({"type": "sp_play", "data": self.play_info()})
        while self.connected and not self.finished:
            await asyncio.sleep(TICK)
            self.step()
            await self.broadcast({"type": "sp_state", "data": self.snapshot()})
            self.events = []
        self.phase = "over"
        self.running = False
        if not self.connected:
            await self.broadcast({"type": "game_cancelled", "data": {}})
            return None
        ranking = self.ranking()
        result = {
            "winner": ranking[0] if ranking and self.points[ranking[0]] > 0 else None,
            "ranking": ranking,
            "scores": self.scores(),
            "results": {n: {"points": self.points[n], "kills": self.kills[n], "hits": self.hits[n], "best_combo": self.best_combo[n]} for n in self.names},
        }
        await self.broadcast({"type": "sp_over", "data": result})
        return result

    async def run_practice(self, remaining):
        """준비 화면에서 돌리는 연습 판. 앞 PRACTICE_AIM초는 기준 자세 시간이고, 그 뒤 길을 걷다 적 무리를 하나 만난다. 점수는 쓰지 않는다."""
        self.practice = True
        self.boss_on = False
        self.running = True
        self.phase = "play"
        self.encounters = practice_encounters(self.seed)
        info = self.play_info()
        info.update(practice=True, aim=PRACTICE_AIM, unified_preparation=True)

        async def restart():
            self.t0 = self.clock()
            self.gone = {n: set() for n in self.names}
            self.reset_progress(PRACTICE_AIM)
            await self.broadcast({"type": "sp_practice_intro", "data": info})

        try:
            await restart()
            idle_since = None
            while self.connected and remaining() > 0:
                await asyncio.sleep(TICK)
                t = self.now()
                if t > PRACTICE_LOOP or (idle_since is not None and t - idle_since > 2.0):     # 판이 끝나면 처음부터 다시
                    idle_since = None
                    await restart()
                    t = self.now()
                if t >= PRACTICE_AIM:
                    self.step()
                    if idle_since is None and all(p["mode"] == "done" or p["enc"] >= len(self.encounters) for p in self.prog.values()):
                        idle_since = t
                data = self.snapshot()
                data.update(practice=True, left=round(remaining(), 1), aim=t < PRACTICE_AIM)
                await self.broadcast({"type": "sp_practice_state", "data": data})
                self.events = []
        finally:
            self.running = False
            self.phase = "over"

    def play_info(self):
        return {"encounters": self.encounters, "path": [list(p) for p in PATH_POINTS], "path_len": PATH_LEN, "walk_speed": WALK_SPEED, "run_bonus": RUN_BONUS,
                "boss": {"s": BOSS_S, "dist": BOSS_DIST, "hp": BOSS_HP, "id": BOSS_ID} if self.boss_on else None, "duration": PLAY_SECONDS, "hit_z": HIT_Z, "reach": REACH, "reach_vertical": REACH_VERTICAL, "names": self.names}

    def run_of(self, name, t):
        """지금 제자리 달리기 세기(0~1). 신호가 끊긴 지 RUN_STALE초가 지났으면 0."""
        v, at = self.runs.get(name, (0.0, -9.0))
        return v if t - at <= RUN_STALE else 0.0

    def mobs_of(self, name):
        """지금 이 사람이 싸우는 무리의 적 목록과 무리를 만난 뒤 지난 시간. 싸우는 중이 아니면 ([], 0)."""
        pr = self.prog[name]
        if pr["mode"] != "fight" or pr["fs"] is None or pr["enc"] >= len(self.encounters):
            return [], 0.0
        return self.encounters[pr["enc"]]["mobs"], self.now() - pr["fs"]

    def step(self):
        """시간이 흐른 만큼 진행한다. 걷고, 무리를 만나 멈추고, 몸에 닿은 적을 처리하고, 무리를 다 처리하면 다시 걷는다. 매 틱마다 부른다."""
        t = self.now()
        dt = max(0.0, t - self.last_t)
        self.last_t = t
        for n in self.names:
            pr = self.prog[n]
            self.step_bone(n, pr, t)
            pr["spd"] = 0.0
            if pr["mode"] == "walk":
                end = BOSS_S if self.boss_on else PATH_LEN
                pr["spd"] = WALK_SPEED + RUN_BONUS * self.run_of(n, t)        # 기본 걷기 + 제자리 달리기만큼 빠르게
                pr["s"] = min(end, pr["s"] + pr["spd"] * dt)
                if pr["enc"] < len(self.encounters) and pr["s"] >= self.encounters[pr["enc"]]["s"]:
                    pr["s"] = self.encounters[pr["enc"]]["s"]
                    pr["adv"] = 0.0
                    pr["mode"], pr["fs"] = "fight", t                         # 무리를 만나 멈춘다
                    self.events.append({"type": "encounter", "name": n, "enc": pr["enc"], "fs": round(t, 2)})
                elif pr["enc"] >= len(self.encounters) and pr["s"] >= end:
                    if self.boss_on:
                        pr["mode"] = "boss"                                       # 길 끝에서 보스를 만난다
                        pr["boss"] = {"phase": "idle", "pt": t, "idx": 0, "hp": BOSS_HP, "ang": None, "u": BOSS_HP * BOSS_CHIP, "blocked": False, "paid": False, "last_dmg": -9.0, "start": t}
                        self.events.append({"type": "boss_start", "name": n})
                    else:
                        pr["mode"], pr["done_at"] = "done", t
            elif pr["mode"] == "boss":
                self.step_boss(n, pr, t)
            elif pr["mode"] == "fight":
                mobs, tf = self.mobs_of(n)
                self.step_advance(n, pr, mobs, tf, dt, t)
                for m in mobs:
                    if m["id"] in self.gone[n] or tf < hit_time(m):
                        continue
                    self.gone[n].add(m["id"])
                    self.hits[n] += 1
                    self.combo[n] = 0
                    self.points[n] -= HIT_PENALTY
                    self.events.append({"type": "hurt", "name": n, "id": m["id"], "points": self.points[n]})
                if tf > FIGHT_TIMEOUT:
                    self.gone[n].update(m["id"] for m in mobs)                 # 너무 오래 끌면 남은 적은 물러난다
                if all(m["id"] in self.gone[n] for m in mobs):
                    pr["mode"], pr["cleared_at"] = "clear", t
            elif pr["mode"] == "clear" and t - pr["cleared_at"] >= CLEAR_DELAY:
                pr["enc"] += 1
                pr["mode"] = "walk"
                if pr["enc"] >= len(self.encounters) and pr["s"] >= PATH_LEN and not self.boss_on:
                    pr["mode"], pr["done_at"] = "done", t

    def step_advance(self, n, pr, mobs, tf, dt, t):
        """싸우는 중에 제자리 달리기를 하면 가장 가까운 적이 칼 사거리(ADV_CLOSE) 안에 들어올 때까지 앞으로 나아간다(adv).
        달리는 속도는 걸을 때 달리는 속도와 같다. 멈춰도 뒤로 물러나지 않는다(나아간 자리 그대로).
        적의 위치는 무리를 만난 자리 기준이라 내 위치(s)가 그만큼 앞으로 간다. 적이 내 몸을 뚫지 않게 하는 일은 화면이 맡는다(적이 내 앞 0.9m를 지킨다)."""
        run = self.run_of(n, t)
        alive = [enemy_z(m, tf) for m in mobs if m["id"] not in self.gone[n] and tf >= m["delay"]]
        pr["spd"] = 0.0
        if run > 0.05 and alive:
            gap = min(alive) - pr["adv"] - ADV_CLOSE                  # 가장 가까운 적을 사거리 안에 넣으려면 더 가야 하는 거리
            if gap > 0 and pr["adv"] < ADV_MAX:
                spd = WALK_SPEED + RUN_BONUS * run
                step = min(gap, spd * dt, ADV_MAX - pr["adv"])
                pr["adv"] += step
                pr["spd"] = spd if step > 0 else 0.0
        pr["s"] = self.encounters[pr["enc"]]["s"] + pr["adv"]

    def step_bone(self, n, pr, t):
        """걸어가는 동안 보스가 던지는 뼈: 날아오는 동안(BONE_WIND) 위쪽으로 칼을 세우거나 휘둘러 막아야 한다."""
        bone = pr["bone"]
        if bone is None:
            if self.boss_on and pr["mode"] == "walk" and pr["s"] >= pr["next_bone"]:
                stop = self.encounters[pr["enc"]]["s"] if pr["enc"] < len(self.encounters) else BOSS_S
                if stop - pr["s"] >= BONE_CLEAR:
                    pr["bone"] = {"pt": t, "blocked": False, "hold": None}
                    pr["next_bone"] = pr["s"] + self.gaps[pr["bone_i"] % len(self.gaps)]
                    pr["bone_i"] += 1
                    self.events.append({"type": "bone_throw", "name": n, "wind": BONE_WIND})
            return
        el = t - bone["pt"]
        if self.guard_held(bone, blade_blocks(BONE_ANGLE, self.poses.get(n, [0, 0, 1])), n, t):       # 칼을 앞/위로 세워(또는 가로로 들어) 버티면 막는다. 휘두르는 것만으로는 막지 못한다
            bone["blocked"] = True
        if el >= BONE_WIND:
            pr["bone"] = None
            if bone["blocked"]:
                self.points[n] += BONE_BLOCK_POINTS
                self.events.append({"type": "bone_block", "name": n, "points": self.points[n]})
            else:
                self.hits[n] += 1
                self.combo[n] = 0
                self.points[n] -= BONE_PENALTY
                self.events.append({"type": "bone_hit", "name": n, "points": self.points[n]})

    def set_pose(self, name, x, y, z, t=None):
        """폰 자세를 저장하고, 칼을 빠르게 움직이는 중인지 표시한다 (휘두르는 동안은 막기로 세지 않으려고)."""
        if t is None and self.t0 is None:                              # 카운트다운 중에는 게임 시계가 아직 없다 (예전에 여기서 오류가 나 폰 연결이 끊겼다)
            self.poses[name] = [x, y, z]
            return
        t = self.now() if t is None else t
        prev, pt = self.poses.get(name), self.pose_at.get(name)
        if prev is not None and pt is not None and t > pt and math.dist((x, y, z), prev) / (t - pt) > STEADY_SPEED:
            self.moving_until[name] = t + STEADY_PAUSE
        self.poses[name] = [x, y, z]
        self.pose_at[name] = t

    def guard_held(self, holder, ok, name, t):
        """칼을 막는 자세로 BLOCK_HOLD초 넘게 들고 있었나. 휘두른 직후(BLOCK_QUIET)나 자세가 풀리면 처음부터 다시 센다.
        휘두름 자체로는 막지 못한다: 칼날(폰 자세)을 막는 방향으로 세우고 버텨야 한다."""
        sw = self.swung.get(name)
        if ok and t >= self.moving_until.get(name, -9.0) and not (sw and t - sw[0] < BLOCK_QUIET):
            if holder.get("hold") is None:
                holder["hold"] = t
            return t - holder["hold"] >= BLOCK_HOLD
        holder["hold"] = None
        return False

    def step_boss(self, n, pr, t):
        """보스 한 판의 진행: 쉬다가(idle) 공격을 예고하고(wind), 때마침 막으면 휘청(stagger), 못 막으면 맞는다."""
        b = pr["boss"]
        if t - b["start"] > BOSS_TIMEOUT:
            pr["mode"], pr["done_at"] = "done", t
            return
        el = t - b["pt"]
        if b["phase"] == "idle" and el >= BOSS_IDLE:
            b.update(phase="wind", pt=t, ang=self.attacks[b["idx"] % len(self.attacks)], blocked=False, hold=None)
            b["idx"] += 1
            self.events.append({"type": "boss_wind", "name": n, "ang": b["ang"], "wind": self.wind_time(b)})
        elif b["phase"] == "wind":
            wind = self.wind_time(b)
            held = self.guard_held(b, blade_blocks(b["ang"], self.poses.get(n, [0, 0, 1])), n, t)
            if el >= wind - BOSS_BLOCK_WINDOW and held:
                b["blocked"] = True
            if el >= wind:                                                          # 공격이 닿는 순간
                if b["blocked"]:
                    b.update(phase="stagger", pt=t, paid=False)
                    self.events.append({"type": "boss_block", "name": n})
                else:
                    b.update(phase="recover", pt=t)
                    self.hits[n] += 1
                    self.combo[n] = 0
                    self.points[n] -= BOSS_HIT_PENALTY
                    self.events.append({"type": "boss_hurt", "name": n, "points": self.points[n]})
        elif b["phase"] == "stagger" and el >= BOSS_STAGGER:
            b.update(phase="idle", pt=t)
            self.events.append({"type": "boss_recover", "name": n})
        elif b["phase"] == "recover" and el >= BOSS_RECOVER:
            b.update(phase="idle", pt=t)

    @staticmethod
    def wind_time(b):
        return max(0.95, BOSS_WIND - 0.1 * (BOSS_HP - b["u"] / BOSS_CHIP))

    def boss_blade_hit(self, name, pr):
        """칼날이 보스에 닿았다. 휘청거릴 때는 한 번에 크게(체력 1), 그 밖에는(공격 중이거나 쉴 때) 아주 조금(1/BOSS_CHIP) 단다."""
        b, t = pr["boss"], self.now()
        if t - b["last_dmg"] < BOSS_HIT_GAP:
            return []
        b["last_dmg"] = t
        full = b["phase"] == "stagger"
        b["u"] = max(0, b["u"] - (BOSS_CHIP if full else 1))
        if full:
            b.update(phase="idle", pt=t - BOSS_IDLE + 0.6)             # 휘청일 때 첫 한 방을 맞으면 보스가 바로 정신을 차린다
        gain = 0
        if full and not b["paid"]:                                   # 휘청거릴 때의 20점은 휘청 한 번에 처음 벨 때만 준다 (체력은 계속 깎인다)
            gain, b["paid"] = BOSS_HIT_POINTS, True
        elif not full:
            gain = max(1, BOSS_HIT_POINTS // BOSS_CHIP)
        self.points[name] += gain
        self.events.append({"type": "boss_dmg", "name": name, "hp": round(b["u"] / BOSS_CHIP, 2), "full": full, "gain": gain, "points": self.points[name]})
        if b["u"] <= 0:
            self.kills[name] += 1
            self.points[name] += BOSS_KILL_POINTS
            pr["mode"], pr["done_at"] = "done", t
            self.events.append({"type": "boss_dead", "name": name, "points": self.points[name]})
        return [BOSS_ID]

    def snapshot(self):
        return {"t": round(self.now(), 2), "points": dict(self.points), "kills": dict(self.kills), "hits": dict(self.hits),
                "combo": dict(self.combo), "poses": {k: list(v) for k, v in self.poses.items()}, "events": list(self.events),
                "prog": {n: {"s": round(p["s"], 2), "spd": round(p["spd"], 2), "mode": p["mode"], "enc": p["enc"], "fs": None if p["fs"] is None else round(p["fs"], 2),
                                "boss": None if not p["boss"] else {"phase": p["boss"]["phase"], "ang": p["boss"]["ang"], "hp": round(p["boss"]["u"] / BOSS_CHIP, 2), "since": round(self.now() - p["boss"]["pt"], 2)}} for n, p in self.prog.items()}}

    # ----- 베기 -----
    def swing(self, name, direction=None, t=None, h=None, v=None):
        """한 사람의 휘두름을 판정한다. 벤 적의 id 목록을 돌려준다.
        휘두른 방향은 (h, v) 벡터로 받는다(오른쪽 +, 위쪽 +). 벡터가 없으면 방향 이름(direction)으로 대신한다."""
        t = self.now() if t is None else t
        if name not in self.points:
            return []
        if h is None or v is None:
            if direction not in DIR_VECTOR:
                return []
            h, v = DIR_VECTOR[direction]
        n = math.hypot(h, v)
        if n < 1e-6:
            return []
        h, v = h / n, v / n
        if t - self.last_swing[name] < SWING_COOLDOWN:
            return []
        self.last_swing[name] = t
        cut = []
        s, lo, hi, reach = sweep_window(h, v)
        pr = self.prog[name]
        if pr["mode"] == "fight" and pr["fs"] is not None and pr["enc"] < len(self.encounters):
            tf = t - pr["fs"]
            for m in self.encounters[pr["enc"]]["mobs"]:
                if m["id"] in self.gone[name] or tf < m["delay"]:
                    continue
                z, x = enemy_z(m, tf) - pr["adv"], m["x"]          # 다가간 만큼 적이 가깝다
                if z > reach:
                    continue                                   # 멈춰서 공격 동작 중인 적(HIT_Z)도 베어 낼 수 있다
                if lo <= s * x <= hi:
                    cut.append(m["id"])
        h, v = round(h, 2), round(v, 2)
        self.events.append({"type": "swing", "name": name, "h": h, "v": v})
        return self.apply_cut(name, cut, h, v)

    def apply_cut(self, name, cut, h, v):
        """벤 적(id 목록)을 처리한다: 쓰러뜨림, 점수, 콤보, 보너스. 헛베기(빈 목록)는 점수도 콤보도 건드리지 않는다."""
        if not cut:
            return []
        self.gone[name].update(cut)
        self.kills[name] += len(cut)
        self.combo[name] += len(cut)
        self.best_combo[name] = max(self.best_combo[name], self.combo[name])
        gained = KILL_POINTS * len(cut) + MULTI_BONUS * (len(cut) - 1)
        self.points[name] += gained
        self.events.append({"type": "cut", "name": name, "h": h, "v": v, "ids": cut, "gain": gained,
                            "points": self.points[name], "combo": self.combo[name]})
        return cut

    # ----- 순위 -----
    def ranking(self):
        """점수 높은 순 -> 쓰러뜨린 수 많은 순 -> 맞은 횟수 적은 순."""
        return sorted(self.names, key=lambda n: (-self.points[n], -self.kills[n], self.hits[n], n))

    def scores(self):
        return {n: RANK_POINTS[i] if i < len(RANK_POINTS) else 100 for i, n in enumerate(self.ranking())}

    # ----- 폰이 보낸 메시지 (main.py가 모르는 메시지를 그대로 넘겨 준다) -----
    async def on_message(self, name, kind, data):
        """메시지 하나를 처리한다. 여기서 오류가 나도 폰·노트북 연결이 끊기지 않게, 오류는 기록만 하고 넘어간다."""
        try:
            await self.handle_message(name, kind, data)
        except Exception:
            logging.getLogger("uvicorn.error").exception("검 쓸어베기 메시지 처리 오류: %s", kind)

    async def handle_message(self, name, kind, data):
        data = data if isinstance(data, dict) else {}
        if name not in self.connected:
            return
        if kind == "sp_swing" and self.phase == "count":
            h, v = self.swing_vector(data)
            if h is not None:                          # 카운트다운 중 시험 휘두름: 본인 화면에서 소리를 내게 알려 준다
                await self.broadcast({"type": "sp_test_swing", "data": {"name": name, "h": h, "v": v}})
            return
        if kind == "sp_swing" and self.phase == "play":
            # 휘두름 소리·칼 움직임만 알린다. 누가 베였는지는 화면의 칼날이 실제로 적 몸에 닿았다고 보낸 sp_hit으로 정한다.
            h, v = self.swing_vector(data)
            if h is not None:
                self.swung[name] = (self.now(), h, v)
            if h is not None and (not self.practice or self.now() >= PRACTICE_AIM):
                self.events.append({"type": "swing", "name": name, "h": round(h, 2), "v": round(v, 2)})
        elif kind == "sp_hit" and self.phase == "play":
            if not self.practice or self.now() >= PRACTICE_AIM:
                self.blade_hit(name, data)
        elif kind == "sp_run" and self.phase == "play":            # 웹캠이 알아본 제자리 달리기 세기 (0~1). 값이 크면 빨리 걷고, 싸울 때는 적에게 다가간다
            v = data.get("v")
            if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v):
                self.runs[name] = (max(0.0, min(1.0, float(v))), self.now())
        elif kind == "sp_pose" and self.phase in ("count", "play"):
            x, y = data.get("x"), data.get("y")
            if all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in (x, y)):
                c = lambda v: round(max(-1.0, min(1.0, v)), 2)
                up = data.get("z")                                    # 칼끝의 위/아래 (1 = 위, -1 = 바닥을 향함). 없으면 (x, y)로 계산해 위쪽으로 본다
                if not (isinstance(up, (int, float)) and not isinstance(up, bool) and math.isfinite(up)):
                    up = math.sqrt(max(0.0, 1.0 - x * x - y * y))
                self.set_pose(name, c(x), c(y), c(up))

    def blade_hit(self, name, data):
        """화면이 '내 칼날이 이 적들의 몸에 닿았다'고 보낸 것(sp_hit {ids, h, v})을 확인하고 베어 낸 것으로 처리한다.
        화면이 보낸 값이라 그대로 믿지 않고, 지금 싸우는 무리의 적이고 아직 처리 안 됐고 이미 나타났고 너무 멀지 않은지만 본다."""
        ids = data.get("ids")
        pr = self.prog.get(name)
        if name not in self.points or not isinstance(ids, list) or not pr:
            return []
        if name in self.prog and self.prog[name]["mode"] == "boss" and BOSS_ID in ids:
            return self.boss_blade_hit(name, self.prog[name])
        if pr["mode"] != "fight" or pr["fs"] is None or pr["enc"] >= len(self.encounters):
            return []
        t = self.now()
        if t - self.last_swing[name] < HIT_GAP:
            return []
        tf = t - pr["fs"]
        touched = []
        for m in self.encounters[pr["enc"]]["mobs"]:
            if m["id"] in ids and m["id"] not in self.gone[name] and tf >= m["delay"] and enemy_z(m, tf) - pr["adv"] <= REACH_VERTICAL + HIT_SLACK and m["id"] not in touched:
                touched.append(m)
        if not touched:
            return []
        self.last_swing[name] = t
        h, v = data.get("h"), data.get("v")
        h = round(max(-1.0, min(1.0, h)), 2) if isinstance(h, (int, float)) and not isinstance(h, bool) and math.isfinite(h) else 0.0
        v = round(max(-1.0, min(1.0, v)), 2) if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) else 0.0
        sw = self.swung.get(name)                                      # 폰이 알아본 휘두름 방향도 함께 본다 (칼날이 닿는 순간의 방향은 가까이 붙으면 흔들리기 쉽다)
        dirs = [(h, v)] + ([(sw[1], sw[2])] if sw and t - sw[0] <= SWING_MATCH else [])
        cut = [m["id"] for m in touched if any(weak_matches(m.get("weak"), dh, dv) for dh, dv in dirs)]
        bounced = [m["id"] for m in touched if m["id"] not in cut]
        if bounced:                                                    # 약점이 아닌 방향으로 베면 그 적은 쓰러지지 않는다 (튕겨 나가지도, 콤보가 끊기지도 않는다. 안내만 한다)
            self.events.append({"type": "deflect", "name": name, "ids": bounced})
        return self.apply_cut(name, cut, h, v)

    @staticmethod
    def swing_vector(data):
        """폰이 보낸 휘두름에서 (가로 h, 세로 v) 벡터를 꺼낸다. h, v가 없으면 dir 이름으로 대신한다. 잘못된 값이면 (None, None)."""
        h, v = data.get("h"), data.get("v")
        if all(isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) for x in (h, v)) and math.hypot(h, v) > 1e-6:
            n = math.hypot(h, v)
            return round(h / n, 2), round(v / n, 2)
        direction = data.get("dir")
        if direction in DIR_VECTOR:
            return DIR_VECTOR[direction]
        return None, None

    async def on_remote_message(self, name, message):
        """원격 컨트롤러(휴대폰)가 보낸 sp_swing / sp_pose 메시지를 일반 메시지와 같게 처리한다."""
        if isinstance(message, dict):
            await self.on_message(name, message.get("type"), message)

    async def on_motion(self, name, value):
        pass                                           # 이 게임은 sp_swing 메시지만 쓴다

    async def remove_player(self, name):
        self.connected.discard(name)
