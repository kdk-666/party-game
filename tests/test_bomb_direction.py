import math
from games.bomb_friend.game import BombWorld

def test_chase_and_throw_heading_follows_server():
    w=BombWorld(['가','나']);w.players['가'].update(x=2.,z=0.);w.players['나'].update(x=-7.,z=-5.)
    w.bomb['mode']='chase';w.step(.1);b=w.snapshot()['bomb'];assert b['dx']>.5
    w.bomb.update(mode='held',holder='가');w.move_input('가',0,-1);w.step(.05)
    b=w.snapshot()['bomb'];assert b['dx']==0 and b['dz']==-1
    assert w.throw('가');b=w.snapshot()['bomb'];assert b['dx']==0 and b['dz']==-1

def test_bounce_reverses_direction():
    w=BombWorld(['가','나']);w.bomb.update(mode='air',x=6.5,z=0.,y=1.,vx=5.,vz=0.,vy=0.)
    w.step(.05);b=w.snapshot()['bomb'];assert b['vx']<0 and b['dx']<0 and math.isfinite(b['dz'])
