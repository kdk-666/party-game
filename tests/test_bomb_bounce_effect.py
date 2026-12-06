from games.bomb_friend.game import BombWorld

def test_wall_bounce_signals_once_without_changing_physics():
    w=BombWorld(['가','나']);w.bomb.update(mode='air',x=6.5,z=0.,y=1.,vx=5.,vz=0.,vy=0.)
    w.step(.05);b=w.snapshot()['bomb']
    assert b['bounce_id']==1 and b['vx']<0 and b['x']<=6.55
    w.step(.05);assert w.snapshot()['bomb']['bounce_id']==1

def test_structure_bounce_and_new_bomb_reset():
    w=BombWorld(['가','나','다']);w.bomb.update(mode='air',x=-2.2,z=-2.625,y=1.,vx=-5.,vz=0.,vy=0.)
    w.step(.05);assert w.bomb['bounce_id']==1 and w.bomb['vx']>0
    w.eliminate('가')
    for _ in range(10):w.step(.1)
    assert w.bomb['bounce_id']==0
