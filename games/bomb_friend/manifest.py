from games.bomb_friend.game import BombGame
from games.bomb_friend.maps import MAPS, previews

GAME_ID = 'bomb_friend'
GAME_INFO = {
    'name':'폭탄 친구',
    'instructions':['조이스틱으로 움직여 폭탄을 피하세요.','발밑 원은 5초 보유 제한이에요. 원이 사라지기 전에 직접 던지세요.','폭탄 깜빡임과 경고음은 폭발 임박 신호예요. 발밑 원이 남아도 폭탄 자체 시간이 끝나면 터질 수 있어요.'],
    'guide':{'rules':[{'icon':'🕹️','title':'이동','text':'조이스틱으로 움직여요.'},{'icon':'⏳','title':'발밑 원 · 5초 보유 제한','text':'원이 사라지기 전에 직접 던지세요. 5초가 지나면 폭발해요.'},{'icon':'💣','title':'깜빡임·경고음 · 폭발 임박','text':'발밑 원이 남아도 폭탄 자체 시간이 끝나면 터질 수 있어요.'},{'icon':'🏆','title':'생존','text':'마지막까지 살아남으세요!'}]},
    'game_class':BombGame,
    'test_maps':list(MAPS),
    'test_map_previews':previews,
    'ui':{'scripts':['state-adapter.js'],'host':{'script':'game.js','setup':'setupBombFriend'},'player':{'script':'game.js','setup':'setupBombFriend'},'styles':['game.css']},
}
