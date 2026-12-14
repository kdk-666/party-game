import json
import subprocess
from games.bomb_friend.game import BombWorld

def test_survivor_moves_during_explosion_without_advancing_fuse():
    w=BombWorld(['가','나','다']);w.bomb.update(mode='held',holder='가');w.remaining=3
    w.eliminate('가');x=w.players['나']['x'];z=w.players['나']['z'];remaining=w.remaining
    assert w.move_input('나',-1,0)
    for _ in range(3):w.step(.1)
    assert w.phase=='exploding' and w.players['나']['x']<x and w.players['나']['z']==z
    assert w.snapshot()['bomb']['holder'] is None
    assert w.remaining==remaining and '가' not in w.alive and len(w.ashes)==1
    assert not w.throw('나')
    for _ in range(7):w.step(.1)
    assert w.phase=='playing' and w.remaining==15

def test_real_explosion_snapshot_is_accepted_by_client():
    w=BombWorld(['가','나']);w.bomb.update(mode='held',holder='가');before=w.snapshot();w.eliminate('가');after=w.snapshot()
    js="const {createBombStateAdapter}=(function(){const m={exports:{}};new Function('module',require('fs').readFileSync(require.resolve('./games/bomb_friend/client/state-adapter.js'),'utf8'))(m);return m.exports;})();const [a,b]=JSON.parse(require('fs').readFileSync(0,'utf8'));let s=createBombStateAdapter();s.accept(a,0);let e=s.accept(b,50);if(!e||e.length!==1||e[0].type!=='explosion')process.exit(1);"
    subprocess.run(['node','-e',js],input=json.dumps([before,after]),text=True,check=True)

def test_stale_input_stops_during_explosion():
    w=BombWorld(['가','나','다']);w.eliminate('가');w.move_input('나',-1,0)
    for _ in range(6):w.step(.1)
    x=w.players['나']['x'];w.step(.1)
    assert w.players['나']['x']==x
