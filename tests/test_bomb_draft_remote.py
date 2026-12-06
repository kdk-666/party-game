import asyncio
import unittest
from games.bomb_friend.game import BombGame
from server import main

class RemoteBombTest(unittest.TestCase):
    def test_bound_player_move_throw_and_other_player_rejected(self):
        async def run():
            async def broadcast(_): pass
            owner=object(); stranger=object(); old_game=main.game
            main.players[owner]='가'
            g=BombGame(['가','나'],broadcast); g.running=True; g.phase='playing'; main.game=g
            try:
                await main.relay_remote_tilt(owner,1,0)
                self.assertEqual(g.world.players['가']['input'][:2],(1,0))
                g.world.bomb.update(mode='held',holder='가')
                await main.relay_remote_jump(stranger)
                self.assertEqual(g.world.bomb['mode'],'held')
                await main.relay_remote_jump(owner)
                self.assertEqual(g.world.bomb['mode'],'air')
            finally:
                main.game=old_game; main.players.pop(owner,None)
        asyncio.run(run())
