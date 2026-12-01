import asyncio
import math
import uuid
from dataclasses import dataclass, asdict

DT = 1/60
RAIL = 340/3.6*2
START = -70-RAIL
GATES = [110*v for v in [*range(1,25), *(24.5+i/2 for i in range(8)),
                         *(29.8+i/2 for i in range(9)),34.8]]


def clamp(x, lo, hi):
    return min(hi,max(lo,x))


def center(s):
    return 24*math.sin(s/106)+11*math.sin(s/57)


def altitude(s):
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


def gate(s):
    tangent = (center(s+1)-center(s-1), altitude(s+1)-altitude(s-1), 2)
    size = math.hypot(*tangent)
    return (center(s),altitude(s),s), tuple(x/size for x in tangent)


RINGS = [gate(s) for s in GATES]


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

    def cross(self, old):
        if self.next == len(RINGS):
            return
        c,n = RINGS[self.next]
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
            t = clamp((self.roll-2.1)/6,0,1)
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
        kmh = clamp(min(680,340+8*self.hits)+self.slopeSpeed,220,800)
        speed = kmh/3.6
        old = self.x,self.y,self.s
        forward = speed*math.cos(self.pitch)*DT
        self.s += forward*math.cos(self.yaw)
        self.x = clamp(self.x+forward*math.sin(self.yaw),center(self.s)-35,center(self.s)+35)
        self.y = clamp(self.y+speed*math.sin(self.pitch)*DT,2.4 if self.s<0 else 5,450)
        self.cross(old)
        if self.s >= GATES[-1] and self.next == len(GATES):
            self.finish = round(elapsed,2)


class RingFlight:
    def __init__(self,names,broadcast):
        self.pilots = {name:Pilot() for name in names}
        self.broadcast = broadcast
        self.virtual_players = set()
        self.running = False
        self.token = uuid.uuid4().hex
        self.inputs = {}
        self.elapsed = 0

    def preparation_data(self):
        return {"rings": RINGS}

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
                inputs = (clamp(math.atan2(center(p.s+turn_lookahead)-p.x,turn_lookahead)/.83,-1,1),
                          clamp(math.atan2(altitude(p.s+climb_lookahead)-p.y,climb_lookahead)/1.08,-1,1))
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
