import shutil
import subprocess
from pathlib import Path

import pytest


def test_scoreboard_sound():
    node = shutil.which('node')
    if not node:
        pytest.skip('Node.js가 없어 효과음 테스트를 건너뜁니다.')
    script = Path(__file__).with_suffix('.js')
    result = subprocess.run([node, str(script)], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=20)
    assert result.returncode == 0, result.stdout + result.stderr
