from games.sword_parry.game import SwordParry

GAME_ID = "sword_parry"

GAME_INFO = {
    "name": "검 패링",
    "instructions": [
        "적이 검을 드는 방향(화살표)으로 폰을 휘둘러 막고, 비틀거리는 적에게 반격해요.",
        "적이 빈틈을 보이면(파란 화살표) 그 방향으로 먼저 베어 쓰러뜨려요.",
        "타이밍이 안 맞거나 방향이 틀리면 맞아서 -1점! 회색 페인트는 참으면 +2점이에요.",
    ],
    "guide": {
        "requires_hook": True,
        "rules": [
            {"icon": "⚔️", "title": "칼처럼 잡기", "text": "폰의 한 면(보통 윗면)이 칼끝이에요. 세로든 가로든 편하게 쥐고, 시작 전 카운트다운 앞 4초 동안 칼끝을 화면 가운데 점으로 향하게 가만히 들어요. 그 자세가 기준이에요."},
            {"icon": "🛡️", "title": "막기", "text": "적이 검을 드는 방향(빨간 화살표)으로 휘둘러요. 줄어드는 원이 가운데 선에 닿는 순간이 공격이에요. (PERFECT 3 / GOOD 2 / OK 1점)"},
            {"icon": "↔️", "title": "방향", "text": "칼끝을 움직이는 방향이 휘두르는 방향이에요. 왼쪽·오른쪽으로 휘두르고, 위로 번쩍 올리고, 아래로 내려쳐요. 화면의 내 칼도 똑같이 움직여요."},
            {"icon": "💥", "title": "반격·선제 공격", "text": "막으면 곧바로 막은 방향의 반대쪽으로(금색 화살표) 반격(원이 닫히는 순간에 맞추면 PERFECT +3 / 그 밖에는 GOOD +2점)! 적이 빈틈을 보이면(파란 화살표) 먼저 베요."},
            {"icon": "🩸", "title": "맞으면 -1", "text": "방향이 틀리거나 타이밍을 놓치면 맞아서 -1점이에요. 회색 페인트는 참으면 +2점!"},
            {"icon": "🏆", "title": "순위", "text": "점수가 가장 높은 사람이 우승! 동점이면 틀린 횟수, 타이밍 오차 순이에요."},
        ],
        "tip": "손목 끈을 꼭 걸고 휘두르세요! 준비 완료를 누르면 칼끝으로 쓸 폰의 면을 고른 뒤, 게임이 시작되기 전 8초 카운트다운 중 앞 4초 동안 칼끝을 정면으로 향하게 잡아요. 휘두른 뒤 칼을 제자리로 되돌리는 동작은 세지 않아요.",
    },
    "game_class": SwordParry,
    "ui": {
        "host": {"script": "swordparry.js", "setup": "setupSwordParry"},
        "player": {"script": "swordparry.js", "setup": "setupSwordParry"},
        "styles": ["swordparry.css"],
        "scripts": ["swing.js"],
    },
}
