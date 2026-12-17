import shutil
import subprocess
from pathlib import Path

import pytest


def test_host_audio_is_silent():
    node = shutil.which("node")
    if not node:
        pytest.skip("Node.js가 없어 호스트 음소거 검사를 건너뜁니다.")
    script = Path(__file__).with_suffix(".cjs")
    result = subprocess.run(
        [node, str(script)], capture_output=True, text=True,
        encoding="utf-8", errors="replace", timeout=20,
    )
    assert result.returncode == 0, result.stdout + result.stderr
