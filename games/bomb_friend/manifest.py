from games.bomb_friend.game import BombGame
from games.bomb_friend.maps import MAPS, previews

GAME_ID = 'bomb_friend'
GAME_INFO = {
    'name':'폭탄 친구',
    'instructions':['조이스틱으로 움직여 폭탄을 피하세요.','폭탄이 붙으면 바라보는 방향으로 던지세요.','마지막까지 살아남으면 우승해요.'],
    'guide':{'rules':[{'icon':'🕹️','title':'이동','text':'조이스틱으로 움직여요.'},{'icon':'💣','title':'던지기','text':'폭탄이 붙으면 던지기 버튼을 눌러요.'},{'icon':'🏆','title':'생존','text':'마지막까지 살아남으세요!'}]},
    'game_class':BombGame,
    'test_maps':list(MAPS),
    'test_map_previews':previews,
    'ui':{'scripts':['state-adapter.js'],'host':{'script':'game.js','setup':'setupBombFriend'},'player':{'script':'game.js','setup':'setupBombFriend'},'styles':['game.css']},
}
