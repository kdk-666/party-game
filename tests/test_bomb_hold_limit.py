import math
import pytest
from games.bomb_friend.game import BombWorld, HOLD_SECONDS
from games.bomb_friend.maps import CLASSIC, RICOCHET


def advance(w, seconds):
    for _ in range(round(seconds * 20)):
        w.step(.05)


def pickup(w, name='가'):
    p=w.players[name]
    w.bomb.update(mode='idle',x=p['x'],z=p['z'])
    w.step(.05)
    assert w.bomb['holder']==name


@pytest.mark.parametrize('map_name',[CLASSIC,RICOCHET])
def test_holder_explodes_after_five_seconds(map_name):
    w=BombWorld(['가','나'],map_name);pickup(w)
    assert w.snapshot()['bomb']['hold_remaining']==pytest.approx(HOLD_SECONDS)
    assert w.move_input('가',1,0)
    advance(w,4.0)
    assert w.bomb['mode']=='held' and w.snapshot()['bomb']['hold_remaining']==pytest.approx(1,abs=1e-6)
    advance(w,.95);assert w.bomb['mode']=='held'
    advance(w,.05);assert w.phase=='exploding' and '가' not in w.alive
    assert w.bomb['mode']!='air' and w.bomb['holder'] is None
    assert w.event==1 and w.snapshot()['bomb']['hold_remaining'] is None
    assert w.remaining==pytest.approx(10,abs=1e-6)


def test_manual_throw_then_new_holder_gets_fresh_limit():
    w=BombWorld(['가','나']);pickup(w);advance(w,3)
    assert w.throw('가') and w.hold_until is None
    pickup(w,'나');assert w.snapshot()['bomb']['hold_remaining']==pytest.approx(5)
    advance(w,4.95);assert w.bomb['holder']=='나'
    advance(w,.05);assert w.phase=='exploding' and '나' not in w.alive


def test_manual_throw_immediately_before_deadline_still_works():
    w=BombWorld(['가','나']);pickup(w);advance(w,4.95)
    assert w.throw('가');advance(w,.05)
    assert '가' in w.alive and w.phase=='playing' and w.bomb['mode']=='air'


def test_expiration_of_fuse_wins_over_hold_deadline():
    w=BombWorld(['가','나']);pickup(w);w.remaining=5
    advance(w,5)
    assert w.phase=='exploding' and '가' not in w.alive and w.hold_until is None


def test_short_fuse_is_not_extended_and_disconnection_resets_hold():
    w=BombWorld(['가','나','다']);pickup(w);w.remaining=.5
    advance(w,.5);assert w.phase=='exploding' and '가' not in w.alive
    w=BombWorld(['가','나','다']);pickup(w);advance(w,2);w.remove('가')
    assert w.hold_until is None and w.bomb['mode']=='chase'
    pickup(w,'나');assert w.snapshot()['bomb']['hold_remaining']==pytest.approx(5)
