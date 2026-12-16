# THIRD PARTY NOTICES — 릴레이 미니 (Motion Party)

조사 기준일: 2026-12-16. 제공된 소스 아카이브와 개발자가 실행한 Docker/Git Bash 명령 결과를 기준으로 작성한 고지 목록이다. 이 문서는 기존 라이선스 전문을 대체하지 않으며 배포 적합성에 대한 법적 보증이 아니다. 프로젝트 자체 라이선스를 부여하지 않는다.

## 1. 주요 구성 요소

| 구성 요소 | 관측 버전 | 라이선스 | 출처 / 고지 위치 |
|---|---|---|---|
| FastAPI | 0.165.0 | MIT | https://github.com/fastapi/fastapi ; 설치 dist-info/licenses/LICENSE |
| Uvicorn | 0.54.0 | BSD-3-Clause | https://github.com/encode/uvicorn ; 설치 LICENSE.md |
| cloudflared | 2026.11.0 | Apache-2.0 | https://github.com/cloudflare/cloudflared/blob/master/LICENSE ; 공식 기본 브랜치 확인, 해당 버전 및 이미지 고지 미대조 |
| qrcode | 8.2 | BSD-3-Clause + 기존 MIT 고지 | https://github.com/lincolnloop/python-qrcode/blob/main/pyproject.toml ; 설치 LICENSE 전문 확인: Copyright (c) 2011, Lincoln Loop; Copyright (c) 2009 Kazuhiko Arase |
| Pymunk | 7.3.1 | MIT | https://github.com/viblo/pymunk ; 설치 LICENSE.txt |
| Pillow | 13.0.0 | MIT-CMU | https://github.com/python-pillow/Pillow ; 설치 LICENSE, 내장 구성 요소 별도 확인 |
| pathfinding | 1.0.23 | MIT | https://github.com/brean/python-pathfinding ; 설치 LICENSE |
| Three.js | r187 | MIT | https://github.com/mrdoob/three.js ; Copyright © 2010-2026 three.js authors (로컬 고지) |
| three.quarks | 0.18.0 | MIT | https://github.com/Alchemist0823/three.quarks ; 로컬 LICENSE-three.quarks |
| quarks.core | 0.18.0 | MIT | 같은 저장소; 로컬 LICENSE-quarks.core |
| Howler.js | 2.2.4 | MIT | https://github.com/goldfire/howler.js ; Copyright (c) 2013-2020 James Simpson and GoldFire Studios, Inc. |
| MediaPipe Tasks Vision | 1.2.3 | Apache-2.0 | https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE ; https://www.npmjs.com/package/@mediapipe/tasks-vision ; 로컬 고지 Google LLC |

Three.js, Howler.js 및 quarks 버전은 로컬 코드 헤더/REVISION 기준. quarks 두 LICENSE에는 Copyright (c) 2019 Forrest Sun, 번들 헤더에는 2026 Alchemist0823가 기록되어 있으므로 양쪽 고지를 보존한다. MediaPipe 및 cloudflared의 공식 기본 브랜치 Apache-2.0은 웹에서 대조했다. qrcode 공식 프로젝트 메타데이터의 8.2/BSD-3-Clause도 대조했다. 나머지 링크는 원문 추적용이며 버전별 원문을 모두 독립 검증했다는 의미는 아니다. 별도 명시된 변환 외에 라이브러리 수정 여부는 전체 비교하지 않았다.

## 2. 기존 고지 파일 (보존)

- [games/bomb_friend/client/SOUND-LICENSE.txt](games/bomb_friend/client/SOUND-LICENSE.txt)
- [games/bomb_friend/client/THREE-LICENSE.txt](games/bomb_friend/client/THREE-LICENSE.txt)
- [games/finger_shoot/client/vendor/LICENSE-Apache-2.0.txt](games/finger_shoot/client/vendor/LICENSE-Apache-2.0.txt)
- [games/finger_shoot/client/vendor/LICENSES.txt](games/finger_shoot/client/vendor/LICENSES.txt)
- [games/monster_escape/client/ASSET-CREDITS.md](games/monster_escape/client/ASSET-CREDITS.md)
- [games/red_light/client/LICENSE-Apache-2.0.txt](games/red_light/client/LICENSE-Apache-2.0.txt)
- [games/red_light/client/THREE-LICENSE.txt](games/red_light/client/THREE-LICENSE.txt)
- [games/ring_flight/client/vendor/LICENSE](games/ring_flight/client/vendor/LICENSE)
- [games/ring_flight/client/vendor/quarks/LICENSE-quarks.core](games/ring_flight/client/vendor/quarks/LICENSE-quarks.core)
- [games/ring_flight/client/vendor/quarks/LICENSE-three.quarks](games/ring_flight/client/vendor/quarks/LICENSE-three.quarks)
- [games/sword_parry/client/audio/LICENSE.md](games/sword_parry/client/audio/LICENSE.md)
- [web/audio/PREPARATION-LICENSE.md](web/audio/PREPARATION-LICENSE.md)
- [web/audio/zombie/LICENSE.md](web/audio/zombie/LICENSE.md)
- [web/vendor/howler/LICENSE.md](web/vendor/howler/LICENSE.md)

## 3. MediaPipe 배포 파일 및 모델 검증

개발자가 공식 npm tarball `https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.2.3.tgz`와 로컬 파일을 비교한 결과:

| 파일 | SHA-256 | 결과 |
|---|---|---|
| vision_bundle.mjs (두 게임) | `fb0c02c296f44ce0cc324ba16bd646d8773eb4a7847db4019cc4d0430db7a9b5` | CRLF 정규화 후 공식 일치 |
| vision_bundle.js (손가락 사격) | `9c2d4373d0f50dfcc91b07b6a884a74c42e163e067757b40fcf24b0edf800f3d` | CRLF 정규화 후 공식 일치 |
| vision_wasm_internal.wasm (두 게임) | `225bc06c0f51a9cf31fea0e9e0b0243e9e01fb5ef332cc1a7fa6656dbdfdaabf` | 바이너리 일치 |
| hand_landmarker.task | `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` | 공식 모델 바이너리 일치 |

- 로컬 경로: `games/finger_shoot/client/vendor/`, `games/red_light/client/`. WASM 로더 JS는 별도 해시 검증 미완료. npm tarball의 라이선스 이름 검색에서는 package.json만 확인되었다.
- Hand 모델: https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task ; https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker . 기존 고지는 Apache-2.0으로 추정하나 모델별 공식 조건 미확정. 코드 라이선스와 모델 라이선스를 구분한다.
- Pose 모델: `games/red_light/client/pose-client.mjs`에서 https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task 를 실행 중 로드한다. 모델별 라이선스 및 해시 미검증. 전체 오프라인 동작을 보장하지 않는다.

## 4. Python 설치 패키지 27개

개발자 Docker 출력 기준. 아래는 설치 메타데이터이며 모두 라이선스 파일 경로가 보고되었다. 전문 전체를 읽거나 실제 파일 존재 여부를 독립 검증한 것은 아니다. 6개 직접 요구 패키지, pip 1개, 나머지 20개 설치 의존 패키지를 포함한다.

| 패키지 | 버전 | 메타데이터 라이선스 |
|---|---|---|
| PyYAML | 6.0.4 | MIT |
| annotated-doc | 0.0.7 | MIT |
| annotated-types | 0.8.0 | MIT |
| anyio | 4.16.0 | MIT |
| cffi | 2.1.1 | MIT-0 |
| click | 8.5.1 | BSD-3-Clause |
| fastapi | 0.165.0 | MIT |
| h11 | 0.16.0 | MIT |
| httptools | 0.9.0 | MIT |
| idna | 3.20 | BSD-3-Clause |
| opentelemetry-api | 1.45.2 | Apache-2.0 |
| pathfinding | 1.0.23 | MIT |
| pillow | 13.0.0 | MIT-CMU |
| pip | 25.0.1 | MIT |
| pycparser | 3.12 | BSD-3-Clause |
| pydantic | 2.14.4 | MIT |
| pydantic_core | 2.50.5 | MIT |
| pymunk | 7.3.1 | MIT |
| python-dotenv | 1.2.4 | BSD-3-Clause |
| qrcode | 8.2 | BSD (전문 확인: BSD-3-Clause 및 기존 MIT 고지) |
| starlette | 1.10.0 | BSD-3-Clause |
| typing-inspection | 0.4.5 | MIT |
| typing_extensions | 4.16.0 | PSF-2.0 |
| uvicorn | 0.54.0 | BSD-3-Clause |
| uvloop | 0.23.0 | MIT License |
| watchfiles | 1.3.0 | MIT |
| websockets | 17.4 | BSD-3-Clause |

추가 고지: httptools의 vendor/http-parser/LICENSE-MIT 및 vendor/llhttp/LICENSE; uvloop의 LICENSE-APACHE 및 LICENSE-MIT; Pillow 내장 라이브러리와 pip vendored 구성 요소는 별도 검토 대상이다. Docker 기반 OS 및 cloudflared 이미지 전체의 SBOM은 조사하지 않았다.

## 5. 외부 에셋 (기존 크레딧 기준)

아래 14개 원본 출처 중 12개는 CC0, 1개는 CC BY 4.0, 1개는 OGA-BY 3.0으로 기록되어 있다. 원본 파일 해시까지 대조한 것은 아니다. Carefree 및 Fleshy Fight Sounds의 게시 페이지 라이선스는 추가 웹 대조 완료; 나머지는 기존 프로젝트 기록 기준이다.

| 로컬 파일 / 위치 | 원본 / 제작자 | 라이선스 | 출처 및 변경 |
|---|---|---|---|
| bomb_friend/client/bomb-explosion.mp3 | Explosions / EZduzziteh | CC0 | https://opengameart.org/content/explosions-4 ; explosion2.ogg 자르기, EQ, 페이드, MP3 변환 |
| monster_escape/client/cartoon-zombie-walk.png | FreeArt - Topdown Zombies / SpriteAttack | CC0 | https://opengameart.org/content/freeart-topdown-zombies ; GIF 8프레임 결합 |
| monster_escape/client/cartoon-soldier-walk.png | Topdown Soldier / SpriteAttack | CC0 | https://opengameart.org/content/topdown-soldier ; SVG 3프레임 추출 및 결합 |
| web/audio/zombie/void-estate.ogg | Void Estate / Zane Little Music | CC0 | https://opengameart.org/content/haunting-chiptune-loop-void-estate ; 원본 OGG |
| web/audio/zombie/groan1–6.mp3 | Zombies Sound Pack / artisticdude | CC0 | https://opengameart.org/content/zombies-sound-pack ; MP3 변환 |
| web/audio/zombie/foot1–6.mp3 | Footsteps / GboxMikeFozzy | CC0 | https://opengameart.org/content/footsteps-0 ; MP3 변환 |
| web/audio/zombie/heart.mp3 | Heartbeat sounds / bart | CC0 | https://opengameart.org/content/heartbeat-sounds ; MP3 변환 |
| web/audio/zombie/hit.mp3 | 7 Eating Crunches / Tito with StarNinjas | CC0 (기존 기록) | https://opengameart.org/content/7-eating-crunches ; 네 번째 미리듣기 단축, MP3. 미리듣기 자체의 허가 별도 확인 필요 |
| sword_parry/client/audio/swing.mp3 | Swish - bamboo stick weapon swooshes / qubodup | CC0 | https://opengameart.org/content/swish-bamboo-stick-weapon-swhoshes ; swosh-03.flac 변환 |
| sword_parry/client/audio/slash.mp3 | Fleshy Fight Sounds / will_leamon | OGA-BY 3.0 | https://opengameart.org/content/fleshy-fight-sounds ; sword-1b.wav MP3 변환 및 limiter |
| sword_parry/client/audio/bgm.mp3 | Intense Fight / Pro Sensory (Alex McCulloch) | CC0 | https://opengameart.org/content/intense-fight ; MP3 재인코딩, 작가 크레딧 요청 |
| sword_parry/client/audio/clash.mp3 | 20 Sword Sound Effects (Attacks and Clashes) / StarNinjas | CC0 | https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes ; sword_clash.2.ogg 혼합 |
| sword_parry/client/audio/clash.mp3 | RPG Sound Pack / artisticdude | CC0 | https://opengameart.org/content/rpg-sound-pack ; metal-ringing.wav 혼합 |
| web/audio/preparation.ogg | Carefree / Kevin MacLeod | CC BY 4.0 | https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400037 ; MP3→Ogg Vorbis, 재생 음량·페이드 |

게임 경로의 bomb_friend, monster_escape, sword_parry 앞에는 `games/`가 붙는다.

### 필수 출처 표기

- “Carefree” — Kevin MacLeod (incompetech.com), https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400037 ; [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). MP3를 Ogg Vorbis로 변환; 재생 음량 및 페이드 조절.
- Additional Sound FX by Will Leamon — “Fleshy Fight Sounds”, https://opengameart.org/content/fleshy-fight-sounds ; [OGA-BY 3.0](https://static.opengameart.org/OGA-BY-3.0.txt). MP3 변환 및 limiter 적용. 게시 페이지의 지정 크레딧을 반영했다.
- CC0 전문: https://creativecommons.org/publicdomain/zero/1.0/ . 자발적 크레딧 및 작가 요청을 유지한다.
- OpenGameArt FAQ(https://opengameart.org/content/faq)는 미리듣기가 다운로드 에셋과 동일한 라이선스가 아닐 수 있다고 설명한다. hit.mp3는 다운로드 원본에 동일한 음원이 포함되는지 또는 별도 허가가 있는지 확인 전 재배포 적합성 미확정이다.

## 6. AI 활용 제작 및 자체 합성 에셋

개발자 기억 기준으로 아래 24개 파일은 ChatGPT 활용 제작으로 잠정 분류한다. 생성 기록·입력 샘플·외부 참조 여부 미검증. 특정 오픈소스 라이선스나 독점적 권리를 부여하지 않는다.

| 경로 | 파일 |
|---|---|
| games/bomb_friend/client/ | bgm.mp3, attach.wav, bounce.wav, ready.wav, throw.wav, tick.wav |
| games/red_light/client/ | bgm.mp3, out.wav, red.wav, rival.wav, step.wav |
| games/ring_flight/client/art/ | cloud.png, deck-panels.jpg, left.png |
| games/ring_flight/client/audio/ | engine.wav, rail.wav, wind.wav |
| web/roulette-art/ | bomb_friend.svg, color_hunt.svg, finger_shoot.svg, monster_escape.svg, red_light.svg, ring_flight.svg, tilt_ball.svg |

기존 zombie 고지의 start.mp3, rush.mp3, loss.mp3, win.mp3는 오실레이터 및 노이즈 자체 합성으로 기록되어 있다. 폭탄 친구 기존 SOUND-LICENSE의 다른 효과음 합성 설명은 최근 WAV 추가와 대조가 필요하다. 외부 출처가 이미 확인된 폭발음 등은 AI 분류에서 제외했다.

## 7. 배포 전 남은 점검

- MIT/BSD/PSF 등 해당 원문 및 저작권 고지를 배포물에 유지한다. Apache-2.0의 라이선스 전문, 기존 NOTICE(있는 경우), 수정 파일 고지를 유지한다. 링크만으로 모든 의무를 대체하지 않는다.
- Hand/Pose 모델의 모델별 라이선스 및 재배포 조건, WASM 로더 및 내장 구성 요소 고지를 확인한다.
- CC0 기록 12개 원본 페이지와 실제 다운로드 파일을 대조한다. 특히 hit.mp3 미리듣기 권리를 확인하거나 확인된 다운로드 에셋으로 교체한다.
- AI 제작 파일의 생성 기록과 외부 샘플 사용 여부를 확인한다.
- Docker 이미지 재배포 시 기반 OS, 네이티브 라이브러리, cloudflared 이미지 및 Python 패키지의 실제 고지 전문을 수집한다. 버전 고정 또는 이미지 digest 기록은 별도 변경으로 검토한다.
- 기존 `games/finger_shoot/client/vendor/LICENSES.txt`의 모델 라이선스 단정 및 휴대폰 전용 설명은 향후 별도 정정 필요. 이번 변경은 기존 고지 파일 보존을 위해 해당 파일을 수정하지 않는다.
- 프로젝트 자체 LICENSE 부여는 권리자 합의 후 별도 진행한다.
