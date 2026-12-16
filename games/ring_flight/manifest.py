from .game import MAPS, RingFlight

GAME_ID = "ring_flight"
GAME_INFO = {
    "name": "링 플라이트",
    "instructions": ["가로로 잡고 42개 링을 최대한 많이 통과하세요.", "통과한 링 수가 같으면 공동 순위로 같은 점수를 받아요."],
    "guide": {"requires_hook": True, "rules": [{"icon": "◎", "title": "링 통과", "text": "42개 링을 최대한 많이 통과하세요."}, {"icon": "↕", "title": "상승 · 하강", "text": "휴대폰을 당기면 상승, 밀면 하강해요."}, {"icon": "⊙", "title": "영점 보정", "text": "편한 자세에서 휴대폰의 영점 보정 버튼을 누르세요."}, {"icon": "=", "title": "동점 허용", "text": "통과한 링 수가 같으면 공동 순위예요."}], "tip": "편한 자세로 준비 완료를 누르세요. 터치 조종도 가능해요."},
    "game_class": RingFlight,
    "test_maps": list(MAPS),
    "ui": {"styles": ["result.css"], **{role: {"script": "party.js", "setup": "setupRingFlight"} for role in ("player", "host")}},
}
