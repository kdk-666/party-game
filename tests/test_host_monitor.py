import shutil
import subprocess
from pathlib import Path

import pytest


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js가 없어 호스트 UI 검사를 건너뜁니다.")
def test_host_monitor_progress():
    script = Path(__file__).resolve().parent / "test_host_monitor.cjs"
    result = subprocess.run([shutil.which("node"), str(script)], capture_output=True,
                            encoding="utf-8", errors="replace", timeout=20)
    assert result.returncode == 0, result.stdout + result.stderr
