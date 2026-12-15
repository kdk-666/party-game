from games.red_light.manifest import GAME_ID as RED_LIGHT_ID, GAME_INFO as RED_LIGHT_INFO
from games.color_hunt.manifest import GAME_ID as COLOR_HUNT_ID, GAME_INFO as COLOR_HUNT_INFO
from games.tilt_ball.manifest import GAME_ID as TILT_BALL_ID, GAME_INFO as TILT_BALL_INFO
from games.monster_escape.manifest import GAME_ID as MONSTER_ESCAPE_ID, GAME_INFO as MONSTER_ESCAPE_INFO

from games.finger_shoot.manifest import GAME_ID as FINGER_SHOOT_ID, GAME_INFO as FINGER_SHOOT_INFO

from games.ring_flight.manifest import GAME_ID as FLIGHT_ID, GAME_INFO as FLIGHT_INFO
from games.bomb_friend.manifest import GAME_ID as BOMB_ID, GAME_INFO as BOMB_INFO

GAME_REGISTRY = {
    BOMB_ID: BOMB_INFO,
    FLIGHT_ID: FLIGHT_INFO,
    FINGER_SHOOT_ID: FINGER_SHOOT_INFO,
    RED_LIGHT_ID: RED_LIGHT_INFO,
    COLOR_HUNT_ID: COLOR_HUNT_INFO,
    TILT_BALL_ID: TILT_BALL_INFO,
    MONSTER_ESCAPE_ID: MONSTER_ESCAPE_INFO,
}

# 검 패링: 다른 게임 등록 줄과 겹치지 않게 맨 아래에 따로 등록한다
from games.sword_parry.manifest import GAME_ID as SWORD_PARRY_ID, GAME_INFO as SWORD_PARRY_INFO
GAME_REGISTRY[SWORD_PARRY_ID] = SWORD_PARRY_INFO
