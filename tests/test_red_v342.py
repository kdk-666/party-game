import asyncio
from games.red_light.game import RedLight

async def noop(event): pass

def test_fusion_cap_and_expiry():
    async def run():
        g=RedLight(['a'],noop);g.running=True
        await g.on_motion('a',7)
        now=asyncio.get_running_loop().time()
        assert g.fused_speed('a',now)==0
        await g.on_message('a','rl_pose',{'cap':.75,'running':True,'motion':.1,'threshold':.24})
        assert g.fused_speed('a',now)==.75
        await g.on_message('a','rl_pose',{'cap':4,'running':True,'motion':.1,'threshold':.24})
        assert g.fused_speed('a',now)==4
        assert g.fused_speed('a',now+1)==0
    asyncio.run(run())

def test_red_duration_and_grace():
    async def run():
        g=RedLight(['a'],noop);g.running=True;g.state='red';now=asyncio.get_running_loop().time();g.red_since=now
        await g.on_motion('a',5);assert not g.out
        g.red_since=now-2
        await g.on_motion('a',5);assert not g.out
        await asyncio.sleep(.16);await g.on_motion('a',5);await asyncio.sleep(.16);await g.on_motion('a',5);assert g.out==['a']
    asyncio.run(run())
