"""검 패링의 휘두름 감지를 Node로 시험한다. Node가 없으면 건너뛴다."""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js가 없어 건너뜀")
def test_sword_parry_swing_detector():
    result = subprocess.run(["node", str(ROOT / "tests" / "sword_parry_swing_check.js")],
                            capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js가 없어 건너뜀")
def test_sword_parry_client_draws_every_scene_without_errors():
    """가짜 화면으로 공격·페인트·베기·기절·거합 같은 모든 장면을 그려 보고, 정의되지 않은 함수 같은 오류가 없는지 본다."""
    result = subprocess.run(["node", str(ROOT / "tests" / "sword_parry_client_smoke.js")],
                            capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js가 없어 건너뜀")
def test_sword_parry_wrist_and_hand_detection():
    result = subprocess.run(["node", str(ROOT / "tests" / "sword_parry_wrist_check.js")],
                            capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js가 없어 건너뜀")
def test_sword_parry_run_in_place_detection():
    result = subprocess.run(["node", str(ROOT / "tests" / "sword_parry_run_check.js")],
                            capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stdout + result.stderr
