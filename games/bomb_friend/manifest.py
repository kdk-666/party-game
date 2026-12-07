from games.bomb_friend.game import BombGame
from games.bomb_friend.maps import MAPS, previews

GAME_ID = 'bomb_friend'
GAME_INFO = {
    'name':'폭탄 친구',
    'instructions':['조이스틱으로 움직여 폭탄을 피하세요.','폭탄을 5초 들고 있으면 터져요. 그전에 직접 던지세요.','폭탄 자체의 폭발 시간이 먼저 끝나면 더 빨리 터져요.'],
    'guide':{'rules':[{'icon':'🕹️','title':'이동','text':'조이스틱으로 움직여요.'},{'icon':'💣','title':'던지기','text':'5초 안에 던지세요! 폭탄 자체의 시간이 먼저 끝나면 더 빨리 터져요.'},{'icon':'🏆','title':'생존','text':'마지막까지 살아남으세요!'}]},
    'game_class':BombGame,
    'test_maps':list(MAPS),
    'test_map_previews':previews,
    'ui':{'scripts':['state-adapter.js'],'host':{'script':'game.js','setup':'setupBombFriend'},'player':{'script':'game.js','setup':'setupBombFriend'},'styles':['game.css']},
}
