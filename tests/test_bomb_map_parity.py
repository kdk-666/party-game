import json, subprocess
from games.bomb_friend.maps import MAPS

def test_renderer_rectangles_match_authoritative_server():
    script="import {MAP_OBSTACLES} from './games/bomb_friend/client/world.js';console.log(JSON.stringify(Object.fromEntries(Object.entries(MAP_OBSTACLES).map(([k,v])=>[k,v.map(o=>[o.x,o.z,o.w,o.d])]))))"
    client=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],text=True, encoding="utf-8"))
    assert client=={key:[list(rect) for rect in value] for key,value in MAPS.items()}
