import asyncio
from games.tilt_ball.game import TiltBall


def test_practice_goal_restarts_without_ending():
    game = TiltBall(['a'], None)
    world = game.world
    world.practice = True
    ball = world.balls['a']
    ball.place(world.maze.goal[0]+.5, world.maze.goal[1]+.5)
    world.step(.03)
    assert ball.state == 'finished' and not world.finished
    for _ in range(40):
        world.step(.03)
    assert ball.state == 'rolling' and ball.finish_time is None
    assert (ball.x, ball.y) == (world.maze.start[0]+.5, world.maze.start[1]+.5)


def test_practice_messages_and_actual_isolation():
    async def run():
        events = []
        async def send(event):
            events.append(event)
        actual = TiltBall(['a'], send)
        practice = TiltBall(['a'], send, map_name=actual.maze.name)
        await practice.run_practice(lambda: 60 if len(events) < 2 else 0)
        assert [e['type'] for e in events] == ['practice_tb_intro', 'practice_tb_state']
        assert actual.world.time == 0 and not actual.world.practice
        assert not practice.running
    asyncio.run(run())
