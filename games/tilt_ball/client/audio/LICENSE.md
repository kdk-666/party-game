# 공 굴리기 배경 음악 (확인일 2026-12-15)

| 파일 | 원본 | 작가 / 출처 | 라이선스 |
|---|---|---|---|
| bgm.mp3 | Frets.mp3 | Pro Sensory (Alex McCulloch), "Frets" https://opengameart.org/content/frets | CC0 1.0 (이름을 넣어 주면 고맙다고 했으나 의무는 아님) |
| roll.mp3 | qubodup-bowling_roll-nofadeout.ogg | qubodup, "Bowling Ball Rolling" https://opengameart.org/content/bowling-ball-rolling | CC0 1.0 |
| firework.mp3 | fw_01, fw_03, fw_06, fw_02, fw_04, bang_01 (6개를 시간차로 겹침) | rubberduck, "25 CC0 bang / firework SFX" https://opengameart.org/content/25-cc0-bang-firework-sfx | CC0 1.0 |
| chime.mp3 | (직접 합성) | 파이썬(numpy)으로 종소리 배음을 겹쳐 만든 4음 아르페지오 (E6 G6 C7 E7) | 직접 만든 소리 |

firework.mp3는 폭죽 소리 6개를 0.4~0.6초 간격으로 겹쳐 5초로 만들었습니다. roll.mp3는 원본을 1.5배 빠르게(높은 음으로) 바꾸고 2.7초로 잘랐습니다. MP3 재인코딩(BGM 112kbps, 나머지 96kbps)와 음량 조절을 했습니다.
재생에는 Howler.js(MIT, `web/vendor/howler/LICENSE.md`)를 `web/audio-manager.js`의 `PartyAudio`로 사용합니다.
