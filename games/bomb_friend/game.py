"""Relay Mini용 폭탄 생존전 서버 판정 초안. 아직 등록/연결하지 않음."""
import asyncio
import math
import random
from collections import deque
from .physics import MIN, MAX, blocked, move_circle, bounce_circle
from .maps import MAPS, CLASSIC, STARTS

FUSE = 15.0
HOLD_SECONDS = 5.0
IDLE_SECONDS = 3.0
TICK = .05
INPUT_TIMEOUT = .45

# 시안의 .4 간격 격자와 대각선 모서리 차단 규칙.
CELL = .4
ORIGIN = math.ceil(MIN/CELL)*CELL
COUNT = math.floor((MAX-ORIGIN)/CELL)+1
FREE_BY_MAP = {name:{(i,j) for i in range(COUNT) for j in range(COUNT)
        if not blocked(ORIGIN+i*CELL,ORIGIN+j*CELL,.41,name)} for name in MAPS}
FREE = FREE_BY_MAP[CLASSIC]
NEIGHBORS = ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,1),(1,-1),(-1,-1))

def nearest(x,z,map_name=CLASSIC):
    return min(FREE_BY_MAP[map_name], key=lambda p: ((ORIGIN+p[0]*CELL-x)**2+(ORIGIN+p[1]*CELL-z)**2,p[1],p[0]))

def direction(x,z,tx,tz,map_name=CLASSIC):
    free=FREE_BY_MAP[map_name]
    start,goal=nearest(x,z,map_name),nearest(tx,tz,map_name)
    queue=deque([start]); prev={start:None}
    while queue and goal not in prev:
        i,j=queue.popleft()
        for di,dj in NEIGHBORS:
            p=(i+di,j+dj)
            if p not in free or p in prev or (di and dj and ((i+di,j) not in free or (i,j+dj) not in free)): continue
            prev[p]=(i,j); queue.append(p)
    if goal not in prev: return 0.,0.
    path=[]; p=goal
    while p is not None: path.append(p); p=prev[p]
    path.reverse(); ax,az=tx,tz
    for i,j in path[1:]:
        px,pz=ORIGIN+i*CELL,ORIGIN+j*CELL
        if math.hypot(px-x,pz-z)>.48: ax,az=px,pz; break
    dx,dz=ax-x,az-z; n=math.hypot(dx,dz)
    return (dx/n,dz/n) if n>1e-5 else (0.,0.)

class BombWorld:
    def __init__(self,names,map_name=CLASSIC):
        if map_name not in MAPS: raise ValueError('선택할 수 없는 맵입니다.')
        self.map_name=map_name
        if not 1<=len(names)<=4 or len(set(names))!=len(names): raise ValueError('참가자는 1~4명이며 이름은 고유해야 합니다.')
        self.names=list(names); self.connected=set(names); self.alive=set(names)
        self.players={n:{'x':STARTS[i][0],'z':STARTS[i][1],'dx':0.,'dz':-1.,'input':(0.,0.,-1e9)} for i,n in enumerate(names)}
        self.elapsed=0.; self.dead={}; self.ashes=[]; self.phase='playing'; self.pause=0.; self.event=0
        self.practice=False; self.protected_until={}
        self.reset_bomb()

    def reset_bomb(self,x=0.,z=0.):
        self.remaining=FUSE; self.seek=(0.,0.); self.seek_at=0.; self.idle_remaining=IDLE_SECONDS; self.hold_until=None
        self.bomb={'x':x,'z':z,'y':.46,'vx':0.,'vz':0.,'vy':0.,'mode':'idle','holder':None,'immune':None,'until':0.,'dx':0.,'dz':1.,'bounce_id':0}

    def move_input(self,name,x,z):
        if self.phase not in ('playing','exploding') or name not in self.alive or name not in self.connected: return False
        if any(isinstance(v,bool) or not isinstance(v,(float,int)) for v in (x,z)): return False
        try:
            if not all(math.isfinite(v) for v in (x,z)): return False
            n=math.hypot(x,z)
        except OverflowError: return False
        if not math.isfinite(n): return False
        scale=max(1.,n); p=self.players[name]; p['input']=(x/scale,z/scale,self.elapsed)
        if n>=.15: p['dx'],p['dz']=x/n,z/n
        return True

    def throw(self,name):
        b=self.bomb
        if self.phase!='playing' or name not in self.alive or name not in self.connected or self.remaining<=0 or b['mode']!='held' or b['holder']!=name: return False
        p=self.players[name]; x,z=move_circle(p['x'],p['z'],p['dx']*.65,p['dz']*.65,.42,self.map_name)
        b.update(x=x,z=z,y=1.15,vx=p['dx']*7,vz=p['dz']*7,vy=4.1,mode='air',holder=None,immune=name,until=self.elapsed+1.2,dx=p['dx'],dz=p['dz'])
        self.hold_until=None
        return True

    def remove(self,name):
        self.connected.discard(name); self.alive.discard(name)
        if self.bomb['holder']==name:
            self.bomb.update(mode='chase',holder=None,y=.46,immune=None)
            self.hold_until=None
        if not self.connected: self.phase='cancelled'
        elif not self.practice and len(self.names)>1 and len(self.alive)<=1: self.phase='over'

    def eliminate(self,name):
        if name not in self.alive: return
        self.alive.remove(name); self.dead[name]=self.elapsed
        p=self.players[name]; self.ashes.append({'name':name,'x':p['x'],'z':p['z']})
        # 탈락자의 폭탄은 숨기되, 유효하지 않은 죽은 소유자를 스냅샷에 남기지 않는다.
        self.bomb.update(mode='chase',holder=None,x=p['x'],z=p['z'],y=.46)
        self.hold_until=None
        self.event+=1; self.phase='exploding'; self.pause=1.

    def move_players(self,dt):
        for name in self.names:
            if name not in self.alive or name not in self.connected: continue
            p=self.players[name]; dx,dz,t=p['input']
            if self.elapsed-t>INPUT_TIMEOUT: dx=dz=0.
            p['x'],p['z']=move_circle(p['x'],p['z'],dx*3.4*dt,dz*3.4*dt,.53,self.map_name)

    def step(self,dt):
        if not math.isfinite(dt) or dt<0: raise ValueError('invalid dt')
        dt=min(dt,.1)
        if self.phase=='exploding':
            self.elapsed+=dt
            self.move_players(dt)
            self.pause-=dt
            if self.pause<=1e-9:
                if self.practice:
                    ash=self.ashes[-1]
                    for name in self.connected-self.alive:
                        self.alive.add(name); self.dead.pop(name,None)
                        self.players[name]['input']=(0.,0.,-1e9)
                        self.protected_until[name]=self.elapsed+3.
                    self.ashes.clear(); self.reset_bomb(ash['x'],ash['z']); self.phase='playing'
                elif len(self.alive)<=1: self.phase='over'
                else:
                    # 새 폭탄은 마지막 폭발 위치에 나타난다. 첫 폭탄만 중앙에서 시작한다.
                    ash=self.ashes[-1]; self.reset_bomb(ash['x'],ash['z']); self.phase='playing'
            return
        if self.phase!='playing': return
        self.elapsed+=dt; b=self.bomb
        if b['mode']=='idle':
            self.move_players(dt)
            nearby=[n for n in self.names if n in self.alive and n in self.connected and self.elapsed>=self.protected_until.get(n,0) and math.hypot(self.players[n]['x']-b['x'],self.players[n]['z']-b['z'])<.7]
            if nearby:
                owner=min(nearby,key=lambda n:math.hypot(self.players[n]['x']-b['x'],self.players[n]['z']-b['z']))
                p=self.players[owner];b.update(mode='held',holder=owner,x=p['x'],z=p['z'],y=1.65,dx=p['dx'],dz=p['dz'])
                self.hold_until=self.elapsed+HOLD_SECONDS
            else:
                self.idle_remaining=max(0.,self.idle_remaining-dt)
                if self.idle_remaining<=1e-9:b['mode']='chase'
            return
        self.remaining=max(0.,self.remaining-dt)
        if self.remaining<=1e-9: self.remaining=0.
        if self.remaining<=0 and b['mode']=='held': self.eliminate(b['holder']); return
        self.move_players(dt)
        if b['mode']=='held':
            p=self.players[b['holder']]; b.update(x=p['x'],z=p['z'],y=1.65+math.sin(self.elapsed*7)*.07,dx=p['dx'],dz=p['dz'])
            if self.hold_until is None: self.hold_until=self.elapsed+HOLD_SECONDS
            if self.elapsed+1e-9>=self.hold_until:
                self.eliminate(b['holder']); return
        elif b['mode']=='air':
            x,z,vx,vz,hits=bounce_circle(b['x'],b['z'],b['vx'],b['vz'],dt,.42,self.map_name)
            speed=math.hypot(vx,vz)
            b.update(x=x,z=z,vx=vx,vz=vz,y=b['y']+b['vy']*dt,vy=b['vy']-9*dt)
            if hits:b['bounce_id']+=1
            if speed>1e-5:b.update(dx=vx/speed,dz=vz/speed)
            if b['y']<=.46: b.update(y=.46,mode='chase')
        else:
            possible=[n for n in self.names if n in self.alive and self.elapsed>=self.protected_until.get(n,0) and (n!=b['immune'] or self.elapsed>=b['until'])]
            if not possible: return
            target=min(possible,key=lambda n:math.hypot(self.players[n]['x']-b['x'],self.players[n]['z']-b['z']))
            p=self.players[target]; distance=math.hypot(p['x']-b['x'],p['z']-b['z'])
            if distance<.7:
                b.update(holder=target,mode='held')
                self.hold_until=self.elapsed+HOLD_SECONDS
                if self.remaining<=0: self.eliminate(target)
            else:
                if self.elapsed>=self.seek_at:
                    self.seek=direction(b['x'],b['z'],p['x'],p['z'],self.map_name); self.seek_at=self.elapsed+.075
                    if math.hypot(*self.seek)>1e-5:b.update(dx=self.seek[0],dz=self.seek[1])
                b['x'],b['z']=move_circle(b['x'],b['z'],self.seek[0]*4.1*dt,self.seek[1]*4.1*dt,.41,self.map_name)

    def snapshot(self):
        bomb=dict(self.bomb)
        bomb['hold_remaining']=max(0.,self.hold_until-self.elapsed) if bomb['mode']=='held' and self.hold_until is not None else (HOLD_SECONDS if bomb['mode']=='held' else None)
        # 화면 연출만을 위한 진행률. 시간 숫자를 화면에 표시하지 않는다.
        bomb['idle_progress']=max(0.,min(1.,1-self.idle_remaining/IDLE_SECONDS)) if bomb['mode']=='idle' else 0.
        return {'map_name':self.map_name,'phase':self.phase,'remaining':self.remaining,'players':{n:{'x':p['x'],'z':p['z'],'dx':p['dx'],'dz':p['dz'],'alive':n in self.alive,'connected':n in self.connected, **({'practice_protected':self.elapsed<self.protected_until.get(n,0)} if self.practice else {})} for n,p in self.players.items()},'bomb':bomb,'ashes':list(self.ashes),'event':self.event}

    def result(self):
        names=[n for n in self.names if n in self.connected]
        keys={n:(n in self.alive,self.dead.get(n,self.elapsed)) for n in names}
        ranking=sorted(names,key=lambda n:keys[n],reverse=True)
        points=(1000,700,500,300)
        scores={n:points[min(sum(keys[o]>keys[n] for o in names),3)] for n in names}
        winners=[n for n in ranking if n in self.alive]
        return {'winner':winners[0] if winners else None,'winners':winners,'ranking':ranking,'scores':scores,'reason':'last_survivor' if winners else 'all_eliminated'}

class BombGame:
    def __init__(self,names,broadcast,map_name=None):
        self.world=BombWorld(names,random.choice(tuple(MAPS)) if map_name is None else map_name); self.names=list(names); self.broadcast=broadcast; self.running=False; self.phase='waiting'
        self.virtual_players=set(); self.bot_next={}
    async def run(self):
        self.running=True; self.phase='countdown'
        try:
            await self.broadcast({'type':'countdown','data':{}})
            self.phase='playing'
            await self.broadcast({'type':'bomb_state','data':self.world.snapshot()})
            last=asyncio.get_running_loop().time()
            while self.world.phase not in ('over','cancelled'):
                await asyncio.sleep(TICK); now=asyncio.get_running_loop().time(); self.update_virtual_players(); self.world.step(min(.1,now-last)); last=now
                await self.broadcast({'type':'bomb_state','data':self.world.snapshot()})
            self.phase='over'
            if self.world.phase=='cancelled':
                await self.broadcast({'type':'game_cancelled','data':{}}); return None
            result=self.world.result(); await self.broadcast({'type':'bomb_over','data':result}); return result
        finally: self.running=False; self.phase='over'
    @property
    def connected(self): return self.world.connected

    async def run_practice(self, remaining):
        self.world.practice=True; self.running=True; self.phase='playing'
        loop=asyncio.get_running_loop(); last=loop.time()
        try:
            while self.connected and remaining()>0:
                now=loop.time(); self.update_virtual_players(); self.world.step(min(.1,now-last)); last=now
                await self.broadcast({'type':'practice_bomb_state','data':{**self.world.snapshot(),'practice':True}})
                await asyncio.sleep(TICK)
        finally: self.running=False; self.phase='over'

    def update_virtual_players(self):
        world=self.world
        if world.phase not in ('playing','exploding'): return
        for name in sorted(self.virtual_players & world.alive & world.connected):
            if world.elapsed>=self.bot_next.get(name,0):
                self.bot_next[name]=world.elapsed+random.uniform(.5,1.3)
                p=world.players[name]; choices=[]
                for dx,dz in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,1),(1,-1),(-1,-1)):
                    n=math.hypot(dx,dz); dx/=n; dz/=n
                    x,z=move_circle(p['x'],p['z'],dx*.8,dz*.8,.53,world.map_name)
                    if math.hypot(x-p['x'],z-p['z'])>.3:
                        b=world.bomb; danger=math.hypot(x-b['x'],z-b['z']) if b['holder']!=name else 0
                        choices.append((danger+random.random()*3,dx,dz))
                if choices:
                    _,dx,dz=max(choices); world.move_input(name,dx,dz)
            else:
                x,z,_=world.players[name]['input']; world.move_input(name,x,z)
            if world.bomb['holder']==name and random.random()<.12: world.throw(name)
    async def on_message(self,name,kind,data):
        if self.phase!='playing' or not isinstance(data,dict): return
        if kind=='bomb_move': self.world.move_input(name,data.get('x'),data.get('z'))
        elif kind=='bomb_throw': self.world.throw(name)
    async def on_motion(self,name,value): pass
    async def remove_player(self,name): self.world.remove(name)
