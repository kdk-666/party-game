from games.finger_shoot.game import FingerShoot

GAME_ID = "finger_shoot"

GAME_INFO = {
    "name": "손가락 사격",
    "instructions": [
        "폰 뒤 카메라에 손을 보이고, 검지로 표적을 가리켜 조준해요.",
        "검지를 방아쇠처럼 구부리면 총알이 발사돼요. 주먹을 쥐어도 돼요.",
        "모두에게 같은 위치에 표적이 나와요. 더 빨리, 더 많이 맞히면 이겨요! 노란 표적은 2점, 해골은 -1점이에요.",
    ],
    "guide": {
        "requires_hook": True,
        "rules": [
            {"icon": "☝️", "title": "조준", "text": "폰 뒤 카메라에 손을 보이고, 검지로 가리키는 방향으로 총이 돌아가요."},
            {"icon": "🔫", "title": "발사", "text": "검지를 방아쇠처럼 살짝 구부리면 총알이 나가요. 나머지 손가락은 접은 채로 두세요."},
            {"icon": "🎯", "title": "표적", "text": "표적은 앞쪽에서만 나와요. 모두 같은 위치에 나오고, 내가 맞힌 표적은 내 화면에서만 사라져요."},
            {"icon": "⭐", "title": "황금 표적", "text": "노란 표적은 2점! 작고 금방 사라져요."},
            {"icon": "☠️", "title": "해골 표적", "text": "해골을 맞히면 -1점! 쏘지 마세요."},
            {"icon": "🏆", "title": "순위", "text": "제한 시간 동안 점수가 가장 높은 사람이 우승!"},
        ],
        "tip": "폰을 세워 두고 뒤 카메라 앞에 손을 두세요. 밝은 곳에서 손바닥을 먼저 보여 주면 인식이 빨라요. 쏠 때는 검지만 까딱하면 돼요. 카메라 권한을 허용해 주세요.",
    },
    "game_class": FingerShoot,
    "ui": {
        "host": {"script": "finger_shoot.js", "setup": "setupFingerShoot"},
        "player": {"script": "finger_shoot.js", "setup": "setupFingerShoot"},
        "styles": ["finger_shoot.css"],
    },
}
