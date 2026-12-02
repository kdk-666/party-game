"""원격 컬러헌트의 보조 상태 조회, 중복·오래된 이벤트 처리를 검사한다."""
import shutil
import subprocess
from pathlib import Path

import pytest


@pytest.mark.skipif(shutil.which('node') is None, reason='Node.js가 없습니다.')
def test_remote_color_sync():
    script = Path(__file__).resolve().parent / 'test_remote_color_sync.js'
    result = subprocess.run([shutil.which('node'), str(script)], capture_output=True, text=True, timeout=20)
    assert result.returncode == 0, result.stdout + result.stderr
