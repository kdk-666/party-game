import asyncio
from types import SimpleNamespace
import server.remote_pairing as rp

class Phone:
    def __init__(self):self.messages=[]
    async def send_json(self,msg):self.messages.append(msg)

def test_per_player_changes_reconnect_and_end(monkeypatch):
    async def exercise():
        owner=object();other=object();phone=Phone();second=Phone()
        def session(name,owner,phone):return SimpleNamespace(active=True,owner=owner,owner_name=name,server_game='bomb_friend',controller=phone,phase_ready=True,color_delivery_ready=True,bomb_status=None,bomb_status_controller=None)
        a=session('가',owner,phone);b=session('나',other,second)
        monkeypatch.setattr(rp,'sessions',[a,b])
        state={'type':'bomb_state','data':{'phase':'playing','remaining':5,'players':{'가':{'alive':True,'connected':True},'나':{'alive':True,'connected':True}},'bomb':{'mode':'held','holder':'가'}}}
        await rp.broadcast_bomb_status(state,{owner,other})
        assert phone.messages[-1]['data']=={'alive':True,'carrying':True,'can_throw':True}
        assert second.messages[-1]['data']=={'alive':True,'carrying':False,'can_throw':False}
        await rp.broadcast_bomb_status(state,{owner,other});assert len(phone.messages)==1
        state['data']['bomb']['hold_remaining']=4.99;await rp.broadcast_bomb_status(state,{owner,other});assert phone.messages[-1]['data']['hold_seconds']==5
        state['data']['bomb']['hold_remaining']=4.2;await rp.broadcast_bomb_status(state,{owner,other});assert len(phone.messages)==2
        state['data']['bomb']['hold_remaining']=.9;await rp.broadcast_bomb_status(state,{owner,other});assert phone.messages[-1]['data']['hold_seconds']==1
        state['data']['remaining']=0;await rp.broadcast_bomb_status(state,{owner,other});assert phone.messages[-1]['data']['can_throw'] is False
        replacement=Phone();a.controller=replacement;await rp.broadcast_bomb_status(state,{owner,other});assert len(replacement.messages)==1
        state['data']['phase']='exploding';state['data']['players']['가']['alive']=False
        await rp.broadcast_bomb_status(state,{owner,other});assert replacement.messages[-1]['data']=={'alive':False,'carrying':False,'can_throw':False}
        b.server_game='monster_escape';old=len(second.messages);await rp.broadcast_bomb_status(state,{owner,other});assert len(second.messages)==old
    asyncio.run(exercise())
