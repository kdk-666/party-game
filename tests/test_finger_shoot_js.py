"""손가락 사격의 화면 쪽 계산(조준·발사 판단)을 Node로 시험한다. Node가 없으면 건너뛴다."""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js가 없어 건너뜀")
def test_finger_shoot_shooter_logic():
    result = subprocess.run(["node", str(ROOT / "tests" / "finger_shoot_shooter_check.js")],
                            capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert result.returncode == 0, result.stdout + result.stderr
