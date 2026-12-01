import asyncio
import unittest
from unittest.mock import patch

from games.ring_flight.game import RingFlight, Pilot, RINGS, GATES
from server.match import Match


class FlightTests(unittest.TestCase):
    def test_gate_and_duplicate(self):
        p = Pilot()
        c,n = RINGS[0]
        old = tuple(v-w for v,w in zip(c,n))
        p.x,p.y,p.s = (v+w for v,w in zip(c,n))
        p.cross(old)
        p.cross(old)
        self.assertEqual((p.hits,p.next),(1,1))
        p = Pilot(x=c[0]+20,y=c[1],s=c[2]+20)
        p.cross((c[0]+20,c[1],c[2]-20))
        self.assertEqual((p.hits,p.next),(0,1))

    def test_ring_priority_ties_and_leaves(self):
        g = RingFlight(list("abcd"),None)
        for p in g.pilots.values():
            p.hits=40
        g.pilots["a"].finish=47
        g.pilots["b"].finish=56
        g.pilots["c"].hits=41
        g.pilots["d"].left=True
        self.assertEqual(g.result()["scores"],dict(c=1000,a=700,b=700,d=0))
        g.pilots["c"].hits=40
        self.assertEqual(g.result()["ranks"],dict(a=1,b=1,c=1,d=None))

    def test_each_scored_ring_increases_level_speed(self):
        for hits in range(43):
            p=Pilot(roll=None,s=0,hits=hits)
            p.step((0,0),0)
            self.assertAlmostEqual(p.s*60*3.6,340+8*hits)

    def test_controls_and_speed(self):
        g=RingFlight(["human"],None)
        p=g.pilots["human"]
        p.roll=None
        p.s=0
        p.y=100
        for axis,direction in [(1,1),(-1,-1)]:
            start=p.y
            for _ in range(60):
                asyncio.run(g.on_message("human","flight_input",dict(token=g.token,turn=0,climb=axis)))
                g.tick()
            self.assertGreater((p.y-start)*direction,0)
        asyncio.run(g.on_message("human","flight_input",dict(token="old",turn=1,climb=1)))
        self.assertEqual(g.inputs["human"][1][1],-1)

    def test_slow_flight_continues_after_75_seconds(self):
        # A continuous climb cannot carry the pilot to the finish within 75 seconds.
        p=Pilot(roll=None,hits=0)
        for tick in range(75*60):
            before=p.s
            p.step((0,1),tick/60)
            self.assertLessEqual((p.s-before)*60*3.6,800.01)
        self.assertIsNone(p.finish)
        self.assertLess(p.s,GATES[-1])
        for tick in range(75*60,180*60):
            p.step((0,1),tick/60)
            if p.finish is not None:
                break
        self.assertGreater(p.finish,75)
        # Full dive after banking a ring streak accelerates beyond level cruise.
        p=Pilot(roll=None,hits=42,pitch=-1.08)
        for tick in range(180):
            p.step((0,-1),tick/60)
        self.assertGreater(p.slopeSpeed,105)
        self.assertLess(p.slopeSpeed,135)

    def test_flight_between_other_rounds(self):
        async def simulate():
            messages=[]
            async def broadcast(msg):
                messages.append(msg["type"])
            class Other:
                async def run(self):
                    return {"scores":{"pilot":10}}
            bots=["bot1","bot2","bot3"]
            names=["pilot",*bots]
            m=Match(names,{key:{} for key in ["before","flight","after"]})
            m.game_ids=["before","flight","after"]
            flight=RingFlight(names,broadcast)
            flight.virtual_players=set(bots)
            def factory(key,info):
                return flight if key=="flight" else Other()
            rounds=[]
            async def result(key,data):
                rounds.append(key)
            # Advance a test clock with the same 60 Hz server simulation.
            now=0
            async def sleep(seconds):
                nonlocal now
                now+=seconds
            class Clock:
                def time(self):
                    return now
            with patch("games.ring_flight.game.asyncio.get_running_loop",return_value=Clock()),patch("games.ring_flight.game.asyncio.sleep",sleep):
                self.assertTrue(await m.run_all(factory,result,delay=0))
            self.assertEqual(rounds,m.game_ids)
            self.assertEqual(messages[0:2],["countdown","flight_start"])
            self.assertEqual(messages[-1],"flight_over")
            self.assertIsNotNone(flight.pilots["pilot"].finish)
            self.assertEqual(flight.pilots["bot1"].hits,len(GATES))
            self.assertEqual(m.total_scores["pilot"],320)
        asyncio.run(simulate())
