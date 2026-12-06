import asyncio
from games.bomb_friend.game import BombWorld, BombGame, FUSE

def test_wait_at_center_then_chase_without_consuming_fuse():
    w=BombWorld(['가','나']);b=w.bomb
    assert w.snapshot()['bomb']['idle_progress']==0
    for _ in range(20):w.step(.1)
    assert abs(w.snapshot()['bomb']['idle_progress']-2/3)<1e-8
    for _ in range(9):w.step(.1)
    assert b['mode']=='idle' and (b['x'],b['z'])==(0.,0.) and w.remaining==FUSE
    w.step(.1);assert b['mode']=='chase' and w.remaining==FUSE and w.snapshot()['bomb']['idle_progress']==0
    w.step(.1);assert w.remaining<FUSE and (b['x'],b['z'])!=(0.,0.)

def test_center_touch_claims_immediately_and_fuse_then_runs():
    w=BombWorld(['가','나']);w.players['가'].update(x=.2,z=.2)
    w.step(.05);assert w.bomb['mode']=='held' and w.bomb['holder']=='가' and w.remaining==FUSE
    w.step(.1);assert w.remaining<FUSE
    assert w.throw('가') and w.bomb['mode']=='air'

def test_respawn_at_explosion_position_with_fresh_wait():
    w=BombWorld(['가','나','다']);w.players['가'].update(x=-2.3,z=1.2);w.eliminate('가')
    for _ in range(10):w.step(.1)
    assert w.phase=='playing' and w.bomb['mode']=='idle' and (w.bomb['x'],w.bomb['z'])==(-2.3,1.2)
    assert w.remaining==FUSE and w.idle_remaining==3
    for _ in range(29):w.step(.1)
    assert w.bomb['mode']=='idle' and (w.bomb['x'],w.bomb['z'])==(-2.3,1.2)
    w.step(.1);assert w.bomb['mode']=='chase'

def test_survivor_can_take_respawned_bomb():
    w=BombWorld(['가','나','다']);w.players['가'].update(x=2.,z=1.);w.eliminate('가')
    w.players['나'].update(x=2.2,z=1.)
    for _ in range(10):w.step(.1)
    w.step(.05);assert w.bomb['mode']=='held' and w.bomb['holder']=='나' and w.remaining==FUSE

def test_immediate_initial_state_before_simulation():
    async def run():
        messages=[];started=asyncio.Event()
        async def broadcast(msg):
            messages.append(msg)
            if msg['type']=='bomb_state':started.set()
        g=BombGame(['가','나'],broadcast)
        task=asyncio.create_task(g.run())
        await asyncio.wait_for(started.wait(),timeout=.5)
        assert [m['type'] for m in messages[:2]]==['countdown','bomb_state']
        assert messages[1]['data']['phase']=='playing' and messages[1]['data']['bomb']['mode']=='idle'
        assert g.world.elapsed==0
        task.cancel()
        try:await task
        except asyncio.CancelledError:pass
    asyncio.run(run())
