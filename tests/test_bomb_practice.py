from games.bomb_friend.game import BombWorld, BombGame
import asyncio


def test_practice_respawns_same_position_and_protects():
    w = BombWorld(['a']); w.practice = True
    p = w.players['a']; pos = (p['x'], p['z'])
    w.eliminate('a')
    for _ in range(20): w.step(.05)
    assert w.phase == 'playing' and 'a' in w.alive
    assert (p['x'], p['z']) == pos
    assert w.snapshot()['players']['a']['practice_protected']
    for _ in range(59): w.step(.05)
    assert w.bomb['holder'] is None
    for _ in range(3): w.step(.05)
    assert not w.snapshot()['players']['a']['practice_protected']
    assert w.bomb['holder'] == 'a'


def test_practice_disconnect_does_not_end_survivor():
    w = BombWorld(['a','b']); w.practice = True
    w.remove('b'); assert w.phase == 'playing'
    w.remove('a'); assert w.phase == 'cancelled'


def test_practice_broadcast_separate_from_actual():
    async def run():
        events=[]
        async def broadcast(event): events.append(event)
        actual=BombGame(['a'],broadcast)
        practice=BombGame(['a'],broadcast,map_name=actual.world.map_name)
        await practice.run_practice(lambda: not events)
        assert [e['type'] for e in events] == ['practice_bomb_state']
        assert not actual.world.practice and actual.world.elapsed == 0
        assert not practice.running
    asyncio.run(run())
