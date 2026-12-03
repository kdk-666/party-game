import subprocess
from pathlib import Path


def test_remote_connection_ui_javascript():
    subprocess.run(['node', 'tests/test_remote_connection_ui.js'], cwd=Path(__file__).resolve().parents[1], check=True)
