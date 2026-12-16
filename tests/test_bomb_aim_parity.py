import json,subprocess
from games.bomb_friend.game import BombWorld

def test_preview_matches_fixed_tick_server_without_mutating_game():
    rows=json.loads(subprocess.check_output(['node','tests/bomb_aim_cases.mjs'],text=True, encoding="utf-8"))
    assert len(rows)==200
    for row in rows:
        w=BombWorld(['가'],row['map']);p=row['p'];w.players['가'].update({k:p[k] for k in ('x','z','dx','dz')})
        w.bomb.update(mode='held',holder='가');assert w.throw('가')
        points=row['points'];assert abs(w.bomb['x']-points[0]['x'])<1e-8 and abs(w.bomb['z']-points[0]['z'])<1e-8
        for point in points[1:]:
            prev=w.bomb['bounce_id'];w.step(.05)
            assert abs(w.bomb['x']-point['x'])<1e-8 and abs(w.bomb['z']-point['z'])<1e-8
            assert point['hit']==(w.bomb['bounce_id']>prev)
        assert w.bomb['mode']=='chase'
