"""휴대폰 화면 방향 잠금·실패·게임 전환을 검사한다."""
import shutil
import subprocess
from pathlib import Path

import pytest


@pytest.mark.skipif(shutil.which('node') is None, reason='Node.js가 없습니다.')
def test_remote_orientation():
    script = Path(__file__).with_suffix('.js')
    result = subprocess.run([shutil.which('node'), str(script)], capture_output=True, text=True, timeout=20)
    assert result.returncode == 0, result.stdout + result.stderr
