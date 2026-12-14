import asyncio
from games.ring_flight.game import RingFlight


def test_practice_restarts_without_results():
    async def scenario():
        events = []
        actual = RingFlight(['p'], None, map_name='눈꽃 산맥')
        async def broadcast(event):
            events.append(event)
            if event['type'] == 'flight_practice_start':
                practice.pilots['p'].finish = 1
                practice.pilots['p'].hits = 42
        practice = RingFlight(['p'], broadcast, map_name=actual.map_name)
        await practice.run_practice(lambda: 1 if len(events) < 2 else 0)
        assert [e['type'] for e in events] == ['flight_practice_start', 'flight_state']
        assert practice.pilots['p'].hits == 0
        assert practice.pilots['p'].roll is None
        assert actual.pilots['p'].roll == 0
        assert actual.token != practice.token
        assert not practice.running
    asyncio.run(scenario())
