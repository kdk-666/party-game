import asyncio
from games.red_light.game import RedLight, START_DIST


def test_practice_elimination_and_respawn():
    async def scenario():
        events = []
        async def send(event):
            events.append(event)
        game = RedLight(['a'], send)
        game.practice = game.running = True
        game.state = 'red'
        game.red_since = asyncio.get_running_loop().time() - 2
        await game.on_motion('a', 5)
        assert not game.out
        await asyncio.sleep(.16)
        await game.on_motion('a', 5)
        await asyncio.sleep(.16)
        await game.on_motion('a', 5)
        assert 'a' in game.out and not game.end_event.is_set()
        assert events[-1]['type'] == 'practice_rl_eliminated'
        game.reset_practice_players(game.respawn_at['a'])
        assert game.alive == {'a'} and not game.out
        assert game.dist['a'] == START_DIST and game.motion['a'] == 0
    asyncio.run(scenario())


def test_practice_arrival_does_not_end_game():
    async def scenario():
        async def send(event):
            pass
        game = RedLight(['a'], send)
        game.practice = game.running = True
        game.dist['a'] = .01
        await game.on_motion('a', 5)
        await game.on_message('a', 'rl_pose', {'cap':4,'running':True,'motion':.1,'threshold':.24})
        task = asyncio.create_task(game.move_loop())
        try:
            await asyncio.sleep(.25)
            assert game.arrived == ['a'] and not game.end_event.is_set()
            game.reset_practice_players(game.respawn_at['a'])
            assert game.alive == {'a'} and not game.arrived
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
    asyncio.run(scenario())
