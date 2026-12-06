"""서버 권한 폭탄 게임의 맵별 충돌과 반사."""
import math

from .maps import MIN, MAX, MAPS, CLASSIC
OBSTACLES = MAPS[CLASSIC]

def blocked(x, z, radius, map_name=CLASSIC):
    return any(abs(x-ox)<w/2+radius and abs(z-oz)<d/2+radius for ox,oz,w,d in MAPS[map_name])

def move_circle(x, z, dx, dz, radius=.48, map_name=CLASSIC):
    steps = max(1, math.ceil(max(abs(dx), abs(dz))/.09))
    for _ in range(steps):
        nx = max(MIN, min(MAX, x+dx/steps))
        if not blocked(nx,z,radius,map_name): x=nx
        nz = max(MIN, min(MAX, z+dz/steps))
        if not blocked(x,nz,radius,map_name): z=nz
    return x,z

def bounce_circle(x, z, vx, vz, dt, radius=.40, map_name=CLASSIC):
    steps=max(1,math.ceil(max(abs(vx*dt),abs(vz*dt))/.08))
    hits=0
    for _ in range(steps):
        nx=x+vx*dt/steps
        if nx<MIN or nx>MAX or blocked(nx,z,radius,map_name):
            vx=-vx*.82; hits+=1
        else: x=nx
        nz=z+vz*dt/steps
        if nz<MIN or nz>MAX or blocked(x,nz,radius,map_name):
            vz=-vz*.82; hits+=1
        else: z=nz
    return x,z,vx,vz,hits
