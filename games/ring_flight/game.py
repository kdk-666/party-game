import asyncio
import math
import random
import uuid
from dataclasses import dataclass, asdict

DT = 1/60
SPEED_SCALE = 0.9
LAUNCH_DURATION = 6/SPEED_SCALE
RAIL = 340/3.6*2
START = -70-RAIL
GATES = [110*v for v in [*range(1,25), *(24.5+i/2 for i in range(8)),
                         *(29.8+i/2 for i in range(9)),34.8]]
DEFAULT_MAP = '바람 협곡'
MAPS = {DEFAULT_MAP:'sunny', '눈꽃 산맥':'snow', '비구름 계곡':'rain'}
GATES_BY_MAP = {DEFAULT_MAP:GATES, '눈꽃 산맥':[s*.96 for s in GATES], '비구름 계곡':[s*1.04 for s in GATES]}


def clamp(x, lo, hi):
    return min(hi,max(lo,x))


def center(s, map_name=DEFAULT_MAP):
    base = 24*math.sin(s/106)+11*math.sin(s/57)
    if map_name == '눈꽃 산맥':
        return base*.75+9*math.sin(s/180)
    if map_name == '비구름 계곡':
        return -base*.8+5*math.sin(s/220)
    return base


def _base_altitude(s):
    i = s/110
    if i < 16:
        t = math.pi*clamp(i/16,0,1)
        return 37+math.sin(t)**2*(48+18*math.sin(4*t))
    i -= 16
    if i < 8:
        t = math.pi*clamp(i/8,0,1)
        return 37+20*math.sin(t)**2*math.sin(2*t)
    rising = i <= 12.5
    t = clamp((i-8 if rising else i-13.3)/4.5,0,1)
    arc = t**3*(10+t*(-15+6*t))
    return 37+370*arc if rising else 407-377*arc


def altitude(s, map_name=DEFAULT_MAP):
    base = _base_altitude(s)
    if map_name == '눈꽃 산맥':
        return 37+(base-37)*.85+8*math.sin(s/210)
    if map_name == '비구름 계곡':
        return 37+(base-37)*.72+10*math.sin(s/150)
    return base


def gate(s, map_name=DEFAULT_MAP):
    tangent = (center(s+1,map_name)-center(s-1,map_name), altitude(s+1,map_name)-altitude(s-1,map_name), 2)
    size = math.hypot(*tangent)
    return (center(s,map_name),altitude(s,map_name),s), tuple(x/size for x in tangent)


RINGS_BY_MAP = {name:[gate(s,name) for s in gates] for name,gates in GATES_BY_MAP.items()}
RINGS = RINGS_BY_MAP[DEFAULT_MAP]


@dataclass
class Pilot:
    x: float = 0
    y: float = 10.4
    s: float = START
    pitch: float = 0
    bank: float = 0
    yaw: float = 0
    roll: float | None = 0
    hits: int = 0
    next: int = 0
    slopeSpeed: float = 0
    finish: float | None = None
    left: bool = False

    def __post_init__(self):
        # Kept outside dataclass fields so it is not sent in each 20 Hz snapshot.
        self.map_name = DEFAULT_MAP

    def cross(self, old):
        rings = RINGS_BY_MAP[self.map_name]
        if self.next == len(rings):
            return
        c,n = rings[self.next]
        a = tuple(x-y for x,y in zip(old,c))
        b = tuple(x-y for x,y in zip((self.x,self.y,self.s),c))
        start,end = (sum(x*y for x,y in zip(point,n)) for point in (a,b))
        hit = False
        if start <= 0 < end:
            t = -start/(end-start)
            hit = math.hypot(*(v+(w-v)*t for v,w in zip(a,b))) < 9.35
        self.hits += int(hit)
        if hit or self.s >= c[2]+9.35*math.hypot(*n[:2]):
            self.next += 1

    def step(self, controls, elapsed):
        if self.left or self.finish is not None:
            return
        if self.roll is not None:
            self.roll += DT
            t = clamp((self.roll-2.1)/LAUNCH_DURATION,0,1)
            u = t**3
            d = max(0,u-.62)
            grade = 20/(RAIL*.32)
            self.s = START+RAIL*u
            self.y = 10.4+grade*RAIL*(d*d/.24 if d<.12 else d-.06)
            self.pitch = math.atan(grade*clamp(d/.12,0,1))
            if t >= 1:
                self.roll = None
            return
        turn,climb = controls
        self.pitch += (climb*1.08-self.pitch)*(-math.expm1(-4*DT))
        self.bank += (-turn*.56-self.bank)*(-math.expm1(-7*DT))
        self.yaw += (-self.bank*.83/.56-self.yaw)*(-math.expm1(-4.5*DT))
        slope = -math.sin(self.pitch)
        target = slope*(135 if slope>0 else 32)
        self.slopeSpeed += (target-self.slopeSpeed)*(-math.expm1(-DT/(1.6 if abs(slope)<.12 else .55)))
        kmh = SPEED_SCALE*clamp(min(680,340+8*self.hits)+self.slopeSpeed,220,800)
        speed = kmh/3.6
        old = self.x,self.y,self.s
        forward = speed*math.cos(self.pitch)*DT
        self.s += forward*math.cos(self.yaw)
        self.x = clamp(self.x+forward*math.sin(self.yaw),center(self.s,self.map_name)-35,center(self.s,self.map_name)+35)
        self.y = clamp(self.y+speed*math.sin(self.pitch)*DT,2.4 if self.s<0 else 5,450)
        self.cross(old)
        if self.s >= GATES_BY_MAP[self.map_name][-1] and self.next == len(RINGS_BY_MAP[self.map_name]):
            self.finish = round(elapsed,2)


class RingFlight:
    def __init__(self,names,broadcast,map_name=None):
        self.map_name = random.choice(list(MAPS)) if map_name is None else map_name
        if self.map_name not in MAPS:
            raise ValueError('선택할 수 없는 비행 코스입니다.')
        self.pilots = {name:Pilot() for name in names}
        for pilot in self.pilots.values():
            pilot.map_name = self.map_name
        self.broadcast = broadcast
        self.virtual_players = set()
        self.running = False
        self.token = uuid.uuid4().hex
        self.inputs = {}
        self.elapsed = 0

    @property
    def connected(self):
        return {name for name, pilot in self.pilots.items() if not pilot.left}

    def reset_practice_pilot(self, name):
        pilot = Pilot(s=-70, y=37, roll=None)
        pilot.map_name = self.map_name
        self.pilots[name] = pilot

    async def run_practice(self, remaining):
        self.running = True
        try:
            for name in self.connected:
                self.reset_practice_pilot(name)
            await self.broadcast({"type":"flight_practice_start","data":{"token":self.token}})
            while self.connected and remaining() > 0:
                await asyncio.sleep(.05)
                for _ in range(3):
                    self.tick()
                for name in self.connected:
                    if self.pilots[name].finish is not None:
                        self.reset_practice_pilot(name)
                await self.broadcast({"type":"flight_state","data":{"players":self.snapshot()}})
        finally:
            self.running = False

    def preparation_data(self):
        return {"rings": RINGS_BY_MAP[self.map_name], "map_name":self.map_name, "theme":MAPS[self.map_name]}

    async def on_motion(self,name,value):
        pass

    async def on_message(self,name,kind,data):
        if kind != "flight_input" or not isinstance(data,dict) or data.get("token") != self.token:
            return
        axes = data.get("turn"),data.get("climb")
        if name not in self.pilots or not all(type(v) in (int,float) and -1<=v<=1 for v in axes):
            return
        self.inputs[name] = self.elapsed, axes

    async def remove_player(self,name):
        if name in self.pilots:
            self.pilots[name].left = True

    def tick(self):
        self.elapsed += DT
        for name,p in self.pilots.items():
            stamp,inputs = self.inputs.get(name,(-1,(0,0)))
            if self.elapsed-stamp > .4:
                inputs = (0,0)
            if name in self.virtual_players:
                turn_lookahead, climb_lookahead = 80, 28
                inputs = (clamp(math.atan2(center(p.s+turn_lookahead,self.map_name)-p.x,turn_lookahead)/.83,-1,1),
                          clamp(math.atan2(altitude(p.s+climb_lookahead,self.map_name)-p.y,climb_lookahead)/1.08,-1,1))
            p.step(inputs,self.elapsed)

    def snapshot(self):
        return {name:asdict(p) for name,p in self.pilots.items()}

    def result(self):
        def order(name):
            p = self.pilots[name]
            return (p.left,-p.hits)
        ranking = sorted(self.pilots,key=order)
        scores,ranks = {},{}
        for i,name in enumerate(ranking):
            if i==0 or order(name)!=order(ranking[i-1]):
                rank = i+1
            ranks[name] = None if self.pilots[name].left else rank
            scores[name] = 0 if self.pilots[name].left else (1000,700,500,300)[rank-1]
        return dict(ranking=ranking,scores=scores,ranks=ranks,players=self.snapshot())

    async def run(self):
        self.running = True
        try:
            await self.broadcast({"type":"countdown","data":{}})
            await self.broadcast({"type":"flight_start","data":{"token":self.token}})
            clock = asyncio.get_running_loop().time
            start = clock()
            ticks = 0
            while any(not p.left and p.finish is None for p in self.pilots.values()):
                await asyncio.sleep(.05)
                target = int((clock()-start)*60)
                while ticks < target:
                    self.tick()
                    ticks += 1
                await self.broadcast({"type":"flight_state","data":{"players":self.snapshot()}})
            if all(p.left for p in self.pilots.values()):
                return None
            result = self.result()
            await self.broadcast({"type":"flight_over","data":result})
            return result
        finally:
            self.running = False
