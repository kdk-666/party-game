import asyncio, math, random
from collections import deque
import pytest
from games.bomb_friend.maps import MAPS, CLASSIC, RICOCHET, MIN, MAX, STARTS
from games.bomb_friend.physics import blocked, bounce_circle
from games.bomb_friend.game import BombGame, BombWorld, FREE_BY_MAP, NEIGHBORS, ORIGIN, CELL, COUNT

@pytest.mark.parametrize('name',list(MAPS))
def test_all_wall_faces_and_spawn_clear(name):
    for x,z in (*STARTS,(0.,0.)):
        assert MIN<=x<=MAX and MIN<=z<=MAX and not blocked(x,z,.53,name)
    for ox,oz,w,d in MAPS[name]:
        for x,z,vx,vz in ((ox-w/2-.42-.08,oz,7,0),(ox+w/2+.42+.08,oz,-7,0),(ox,oz-d/2-.42-.08,0,7),(ox,oz+d/2+.42+.08,0,-7)):
            assert not blocked(x,z,.42,name),(name,x,z)
            _,_,rx,rz,hits=bounce_circle(x,z,vx,vz,.05,.42,name)
            assert hits and (not vx or vx*rx<0) and (not vz or vz*rz<0),(name,x,z)
    for x,z,vx,vz in ((MAX-.05,0,7,0),(MIN+.05,0,-7,0),(0,MAX-.05,0,7),(0,MIN+.05,0,-7)):
        _,_,rx,rz,hits=bounce_circle(x,z,vx,vz,.05,.42,name)
        assert hits and (not vx or rx*vx<0) and (not vz or rz*vz<0)

@pytest.mark.parametrize('name',list(MAPS))
@pytest.mark.parametrize('radius',[.41,.53])
def test_every_pathfinding_cell_is_connected(name,radius):
    free=FREE_BY_MAP[name] if radius==.41 else {(i,j) for i in range(COUNT) for j in range(COUNT) if not blocked(ORIGIN+i*CELL,ORIGIN+j*CELL,radius,name)}
    start=next(iter(free)); seen={start};q=deque([start])
    while q:
        i,j=q.popleft()
        for di,dj in NEIGHBORS:
            p=(i+di,j+dj)
            if p in free and p not in seen and (not di or not dj or ((i+di,j) in free and (i,j+dj) in free)):
                seen.add(p);q.append(p)
    assert seen==free

@pytest.mark.parametrize('name',list(MAPS))
def test_snapshot_and_fixed_test_map(name):
    game=BombGame(['가','나'],lambda x:None,map_name=name)
    assert game.world.snapshot()['map_name']==name
    assert game.world.bomb['mode']=='idle'


def test_random_game_map_and_invalid_map(monkeypatch):
    calls=[]
    def choose(maps):calls.append(tuple(maps));return RICOCHET
    monkeypatch.setattr(random,'choice',choose)
    assert BombGame(['가'],lambda x:None).world.map_name==RICOCHET
    assert calls==[tuple(MAPS)]
    with pytest.raises(ValueError):BombGame(['가'],lambda x:None,map_name='없는 맵')
