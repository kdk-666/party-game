import asyncio
import time
import random
import math
GAME_TIME = 600.0  # 기존 게임 설정값. 실제 제한 시간은 GAME_TIME / 10초.
THRESHOLD = 2.8      # 빨간불에 이 값보다 크게 움직이면 탈락
GRACE = 0.9          # 빨간불 직후 봐주는 시간(초)
START_DIST = 60.0   # 술래까지 거리(m)
MAX_SPEED = 4.0      # 최대 속도(m/초)
SPEED_RATE = 1.0     # 움직임 값 1당 속도(m/초). 올리면 더 빨리 감
TICK = 0.1           # 거리 갱신 간격(초)
MOTION_TIMEOUT = 0.5  # 0.5초 동안 새 센서 값이 없으면 움직임을 0으로 처리


class RedLight:
    def __init__(self, names, broadcast):


        self.dist = {n: START_DIST for n in names}   # 남은 거리
        self.motion = {n: 0.0 for n in names}        # 최근 움직임 값
        self.motion_time = {n: 0.0 for n in names}

        self.alive = set(names)
        self.connected = set(names)  # 게임에 연결되어 있는 참가자
        self.out = []
        self.arrived = []
        self.state = "green"
        self.red_since = 0.0
        self.running = False
        self.end_event = asyncio.Event()
        self.end_time = None
        self.broadcast = broadcast
        self.virtual_players = set()
        self.bot_profiles = {}
        self.bot_green_since = None
        self.practice = False
        self.respawn_at = {}
        self.pose = {}
        self.violation_since = {}
        self.violation_last = {}
        self.phone_history = {n: [] for n in names}
        self.fusion_enabled = True

    async def run(self):
        self.running = True



        await self.broadcast({"type": "countdown", "data": {"seconds": 3}})
        await self.wait_or_end(3)

        if not self.end_event.is_set():
            end_time = asyncio.get_running_loop().time() + GAME_TIME / 10
            self.end_time = end_time
            self.loop_task = asyncio.create_task(self.move_loop())

            while not self.end_event.is_set():
                await self.set_state("green")
                remaining = end_time - asyncio.get_running_loop().time()
                await self.wait_or_end(min(random.uniform(3, 6), remaining))

                if self.end_event.is_set() or asyncio.get_running_loop().time() >= end_time:
                    break

                self.red_since = asyncio.get_running_loop().time()
                await self.set_state("red")
                remaining = end_time - asyncio.get_running_loop().time()
                await self.wait_or_end(min(random.uniform(2, 4), remaining))

                if asyncio.get_running_loop().time() >= end_time:
                    break

            self.loop_task.cancel()
            try:
                await self.loop_task
            except asyncio.CancelledError:
                pass

        self.running = False

        if not self.connected:
            await self.broadcast({"type": "game_cancelled", "data": {}})
            return

        arrived = [name for name in self.arrived if name in self.connected]

        survivors = sorted(
            (name for name in self.dist
             if name in self.connected and name not in self.out),
            key=self.dist.get,
        )

        if arrived and arrived[0] in survivors:
            survivors.remove(arrived[0])
            survivors.insert(0, arrived[0])

        eliminated = sorted(
            (name for name in self.dist
             if name in self.connected and name in self.out),
            key=self.dist.get,
        )

        ranking = survivors + eliminated
        winner = survivors[0] if survivors else None



        print("게임 순위:", ranking, flush=True)

        rank_points = [1000, 700, 500, 300]
        scores = {}

        for index, name in enumerate(ranking):
            if name in self.out:
                scores[name] = 100
            elif index < len(rank_points):
                scores[name] = rank_points[index]
            else:
                scores[name] = None

        print("게임 점수:", scores, flush=True)



        result = {
            "winner": winner,
            "ranking": ranking,
            "eliminated": eliminated,
            "scores": scores,
            "arrived": arrived,
            "dist": self.dist,
        }

        await self.broadcast({"type": "game_over", "data": result})
        return result

    async def run_practice(self, remaining):
        self.practice = True
        self.running = True
        self.end_time = asyncio.get_running_loop().time() + remaining()
        task = asyncio.create_task(self.move_loop())
        try:
            while remaining() > 0 and self.connected:
                await self.set_state("green")
                await asyncio.sleep(min(random.uniform(3, 6), max(0, remaining())))
                if remaining() <= 0:
                    break
                self.red_since = asyncio.get_running_loop().time()
                await self.set_state("red")
                await asyncio.sleep(min(random.uniform(2, 4), max(0, remaining())))
        finally:
            self.running = False
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    def reset_practice_players(self, now):
        for name, deadline in list(self.respawn_at.items()):
            if now < deadline:
                continue
            del self.respawn_at[name]
            if name not in self.connected:
                continue
            self.pose.pop(name, None)
            self.violation_since.pop(name, None)
            self.phone_history[name].clear()
            self.dist[name] = START_DIST
            self.motion[name] = 0.0
            self.motion_time[name] = 0.0
            self.alive.add(name)
            if name in self.out:
                self.out.remove(name)
            if name in self.arrived:
                self.arrived.remove(name)

    async def move_loop(self):
        # 0.1초마다 초록불인 동안 거리를 줄이고 화면에 알린다
        while True:
            await asyncio.sleep(TICK)
            now = asyncio.get_running_loop().time()
            if self.practice:
                self.reset_practice_players(now)
            await self.update_virtual_players(now)
            if self.state == "green":

                for n in list(self.alive):
                    elapsed = now - self.motion_time[n]
                    motion = self.motion[n] if elapsed <= MOTION_TIMEOUT else 0.0
                    speed = self.fused_speed(n, now) if self.fusion_enabled and n not in self.virtual_players else min(motion * SPEED_RATE, MAX_SPEED)
                    self.dist[n] = max(0.0, self.dist[n] - speed * TICK)
                    if self.dist[n] <= 0:
                        self.alive.discard(n)
                        self.arrived.append(n)
                        if self.practice:
                            self.respawn_at[n] = now + 1.0
                if self.arrived and not self.practice:
                    self.end_event.set()  # 도착자가 생기면 종료 신호
            if self.state == "red":
                for n in list(self.alive):
                    await self.judge(n, now)
            await self.broadcast({"type": "practice_rl_dist" if self.practice else "dist", "data": self.screen_state()})

    async def update_virtual_players(self, now):
        if not self.running or self.end_event.is_set():
            return
        for name in sorted(self.virtual_players & self.alive & self.connected):
            if name not in self.bot_profiles:
                self.bot_profiles[name] = (random.uniform(2.2, 4.0),
                                           random.uniform(.15, .45),
                                           random.uniform(.15, 1.35))
            speed, start_delay, stop_delay = self.bot_profiles[name]
            if self.state == "green":
                elapsed = now - self.bot_green_since if self.bot_green_since is not None else 0
                value = speed if elapsed >= start_delay else 0.0
            else:
                value = self.motion[name] if now - self.red_since < stop_delay else 0.0
            await self.on_motion(name, value)

    def screen_state(self):
        """클라이언트가 실제 경기 상태와 서버 기준 남은 시간을 그릴 수 있게 한다."""
        remaining = None if self.end_time is None else max(0.0, self.end_time - asyncio.get_running_loop().time())
        return {"dist": dict(self.dist), "alive": sorted(self.alive),
                "connected": sorted(self.connected), "eliminated": list(self.out),
                "arrived": list(self.arrived), "start_distance": START_DIST,
                "remaining": remaining}

    async def set_state(self, state):
        self.state = state
        self.violation_since.clear()
        self.violation_last.clear()
        if state == "green":
            self.bot_green_since = asyncio.get_running_loop().time()
        await self.broadcast({"type": "practice_rl_state" if self.practice else "state", "data": {"state": state, **self.screen_state()}})

    @staticmethod
    def number(value, maximum):
        if type(value) not in (int, float) or not 0 <= value <= maximum:
            return None
        return float(value)

    def fused_speed(self, name, now):
        pose = self.pose.get(name)
        if not pose or now - pose[0] > .5 or now - self.motion_time[name] > .5 or not pose[2]:
            return 0.0
        samples = [v for t, v in self.phone_history[name] if now-t <= .35]
        rms = math.sqrt(sum(v*v for v in samples)/len(samples)) if samples else 0
        return min(pose[1], 4 * min(1, max(0, (rms-.15)/6.85))**.88)

    async def on_message(self, name, kind, data):
        if kind != 'rl_pose' or not self.running or name not in self.alive or not isinstance(data, dict):
            return
        cap = self.number(data.get('cap'), 4)
        any_motion = self.number(data.get('motion'), 100)
        threshold = self.number(data.get('threshold'), 10)
        if cap is None or threshold is None or threshold < .15 or type(data.get('running')) is not bool:
            return
        now = asyncio.get_running_loop().time()
        self.pose[name] = (now, cap, data['running'], any_motion, threshold)
        await self.judge(name, now)

    async def on_motion(self, name, value):
        value = self.number(value, 100)
        if value is None or not self.running or name not in self.alive:
            return
        now = asyncio.get_running_loop().time()
        self.motion[name] = value
        self.motion_time[name] = now
        self.phone_history[name] = [(t,v) for t,v in self.phone_history[name] if now-t <= .35] + [(now,value)]
        await self.judge(name, now)

    async def judge(self, name, now):
        elapsed = now-self.red_since
        if name not in self.alive or self.state != 'red' or elapsed < GRACE:
            self.violation_since.pop(name, None)
            self.violation_last.pop(name, None)
            return
        relaxed = elapsed < 1.2
        pose = self.pose.get(name)
        violation = (now-self.motion_time[name] <= .25 and self.motion[name] > (THRESHOLD * 1.3 if relaxed else THRESHOLD)) or (pose is not None and now-pose[0] <= .25 and pose[3] is not None and pose[3] > pose[4]*1.5*(1.3 if relaxed else 1))
        if not violation:
            self.violation_since.pop(name, None)
            self.violation_last.pop(name, None)
            return
        if now - self.violation_last.get(name, now) > .25:
            self.violation_since.pop(name, None)
        self.violation_last[name] = now
        if now-self.violation_since.setdefault(name, now) < .3:
            return
        self.alive.discard(name)
        if self.practice:
            self.respawn_at[name] = now + 1.0
        elif not self.alive:
            self.end_event.set()
        self.out.append(name)
        await self.broadcast({"type": "practice_rl_eliminated" if self.practice else "eliminated", "data": {"name": name, "alive": sorted(self.alive)}})

    async def remove_player(self, name):
        self.connected.discard(name)
        self.alive.discard(name)

        if not self.alive:
            self.end_event.set()

        await self.broadcast({
            "type": "player_left",
            "data": {"name": name}
        })

    async def wait_or_end(self, seconds):
        try:
            await asyncio.wait_for(self.end_event.wait(), timeout=seconds)
        except asyncio.TimeoutError:
            pass
