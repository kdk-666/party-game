import shutil
import subprocess
from pathlib import Path

import pytest


def test_remote_laptop_shows_more_maze_without_changing_phone_scale():
    node = shutil.which('node')
    if not node:
        pytest.skip('Node.js가 없어 화면 배율 검사를 건너뜁니다.')
    script = Path(__file__).resolve().parents[1] / 'games/tilt_ball/client/tiltball.js'
    js = """const v=require(process.argv[1]);
      if(v.tbViewCells(false)!==7 || v.tbViewCells(true)!==14) process.exit(1);
      if(v.tbCameraOffset(1400,11,100,1.5,0.5)!==150) process.exit(2);
      if(v.tbCameraOffset(800,20,100,1,0.5)!==0) process.exit(3);
      if(v.tbCameraOffset(800,20,100,19,0.5)!==-1200) process.exit(4);
      if(v.tbCameraOffset(800,20,100,10,0.5)!==-600) process.exit(5);
    """
    subprocess.run([node, '-e', js, str(script)], check=True)
