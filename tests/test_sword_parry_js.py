"""검 패링의 휘두름 감지를 Node로 시험한다. Node가 없으면 건너뛴다."""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js가 없어 건너뜀")
def test_sword_parry_swing_detector():
    result = subprocess.run(["node", str(ROOT / "tests" / "sword_parry_swing_check.js")],
                            capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stdout + result.stderr
