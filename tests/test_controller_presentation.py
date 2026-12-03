import asyncio
import subprocess
from pathlib import Path

from server import remote_pairing as pairing

ROOT = Path(__file__).resolve().parents[1]


def test_controller_presentation_javascript():
    subprocess.run(['node', 'tests/test_controller_presentation.js'], cwd=ROOT, check=True)


def test_server_phase_and_authoritative_game(monkeypatch):
    class Socket:
        def __init__(self): self.messages = []
        async def send_json(self, value): self.messages.append(value)

    async def run():
        owner, phone, display = object(), Socket(), Socket()
        session = pairing.DisplaySession(socket=display, owner=owner, owner_name='가람', controller=phone,
                                         phase_ready=True, color_delivery_ready=True)
        monkeypatch.setattr(pairing, 'sessions', {session})
        monkeypatch.setattr(pairing, 'controller_phase', {'phase':'waiting','game':None,'seq':0})
        await pairing.broadcast_controller_phase({'type':'round_start','data':{'game_id':'ring_flight'}}, {owner})
        await pairing.prepare_color_mode('ring_flight', {owner})
        assert session.server_game == session.game == 'ring_flight'
        assert phone.messages[-1]['data']['game'] == 'ring_flight'
        for kind in ('countdown', 'flight_state', 'flight_state', 'round_result', 'match_over', 'return_lobby'):
            await pairing.broadcast_controller_phase({'type':kind,'data':{}}, {owner})
        phases = [m['data'] for m in phone.messages if m['type'] == 'controller_phase']
        assert [p['phase'] for p in phases] == ['prepare', 'starting', 'playing', 'finished', 'waiting']
        assert [p['seq'] for p in phases] == [1,2,3,4,5]
        assert session.game is None and session.server_game == ''
        await pairing.prepare_color_mode('red_light', {owner})
        assert session.game == session.server_game == 'red_light'
        assert phone.messages[-1]['data']['game'] == 'red_light'

    asyncio.run(run())
