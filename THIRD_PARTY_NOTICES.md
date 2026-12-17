# THIRD PARTY NOTICES — 릴레이 미니 (Motion Party)

조사 기준일: 2026-12-17. 제출 검토용 소스 아카이브(커밋 `3fa1f5e`)와 2026-12-16 개발자가 실행한 Docker/Git Bash 명령 결과를 기준으로 작성한 고지 목록이다. 커밋 `c49bb51`의 변경 목록, 게임 명세 및 개발자 출처 기록에서 검 쓸어베기 최종 명칭·동작과 컬러헌트·손가락 사격 신규 음원 3개를 추가 반영했다. 원격 커밋 `b7f13c2`의 미사용 음원 삭제 및 팀원의 AI 활용 SVG 제작 확인 내용도 반영한다. 최신 전체 소스의 독립 전수 대조는 하지 않았다. 이 문서는 기존 라이선스 전문을 대체하지 않으며 배포 적합성에 대한 법적 보증이 아니다. 프로젝트 자체 소프트웨어 코드 및 관련 자체 작성 문서는 프로젝트 기여자가 권리를 보유한 범위에서 [MIT License](LICENSE)를 적용한다. 이 고지에 기록된 외부 구성 요소와 에셋의 기존 라이선스는 그대로 유지하고, AI 활용 제작 에셋은 일괄 MIT로 재라이선스하지 않는다.

## 1. 주요 구성 요소

| 구성 요소 | 사용 버전 | 라이선스 | 출처 / 고지 위치 |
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
- [games/color_hunt/client/audio/LICENSE.md](games/color_hunt/client/audio/LICENSE.md)
- [games/finger_shoot/client/audio/LICENSE.md](games/finger_shoot/client/audio/LICENSE.md)
- [games/finger_shoot/client/vendor/LICENSE-Apache-2.0.txt](games/finger_shoot/client/vendor/LICENSE-Apache-2.0.txt)
- [games/finger_shoot/client/vendor/LICENSES.txt](games/finger_shoot/client/vendor/LICENSES.txt)
- [games/monster_escape/client/ASSET-CREDITS.md](games/monster_escape/client/ASSET-CREDITS.md)
- [games/red_light/client/LICENSE-Apache-2.0.txt](games/red_light/client/LICENSE-Apache-2.0.txt)
- [games/red_light/client/THREE-LICENSE.txt](games/red_light/client/THREE-LICENSE.txt)
- [games/ring_flight/client/vendor/LICENSE](games/ring_flight/client/vendor/LICENSE)
- [games/ring_flight/client/vendor/quarks/LICENSE-quarks.core](games/ring_flight/client/vendor/quarks/LICENSE-quarks.core)
- [games/ring_flight/client/vendor/quarks/LICENSE-three.quarks](games/ring_flight/client/vendor/quarks/LICENSE-three.quarks)
- [games/sword_parry/client/audio/LICENSE.md](games/sword_parry/client/audio/LICENSE.md)
- [games/sword_parry/client/models/LICENSE.md](games/sword_parry/client/models/LICENSE.md)
- [games/sword_parry/client/vendor/THREE-LICENSE.txt](games/sword_parry/client/vendor/THREE-LICENSE.txt)
- [games/sword_parry/client/vendor/mediapipe/LICENSE-Apache-2.0.txt](games/sword_parry/client/vendor/mediapipe/LICENSE-Apache-2.0.txt)
- [games/tilt_ball/client/audio/LICENSE.md](games/tilt_ball/client/audio/LICENSE.md)
- [web/audio/PREPARATION-LICENSE.md](web/audio/PREPARATION-LICENSE.md)
- [web/audio/zombie/LICENSE.md](web/audio/zombie/LICENSE.md)
- [web/vendor/howler/LICENSE.md](web/vendor/howler/LICENSE.md)

## 3. MediaPipe 배포 파일 및 모델 검증

개발자가 공식 npm tarball `https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-1.2.3.tgz`와 로컬 파일을 비교한 결과:

| 파일 | SHA-256 | 결과 |
|---|---|---|
| vision_bundle.mjs (세 게임) | `fb0c02c296f44ce0cc324ba16bd646d8773eb4a7847db4019cc4d0430db7a9b5` | 기존 두 게임과 공식 파일 대조, 검 게임은 기존 파일과 CRLF 정규화 후 동일 |
| vision_bundle.js (손가락 사격) | `9c2d4373d0f50dfcc91b07b6a884a74c42e163e067757b40fcf24b0edf800f3d` | CRLF 정규화 후 공식 일치 |
| vision_wasm_internal.wasm (세 게임) | `225bc06c0f51a9cf31fea0e9e0b0243e9e01fb5ef332cc1a7fa6656dbdfdaabf` | 기존 두 게임과 공식 파일 대조, 검 게임도 동일 해시 |
| hand_landmarker.task (손가락 사격·검 게임) | `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1` | 손가락 사격 기존 공식 파일 대조, 검 게임도 동일 해시 |
| pose_landmarker_lite.task (검 게임) | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` | 로컬 SHA-256과 Pose Lite 모델 카드 기재값 일치 |

- 로컬 경로: `games/finger_shoot/client/vendor/`, `games/red_light/client/`, `games/sword_parry/client/vendor/mediapipe/`. 세 게임의 WASM 로더 JS는 CRLF 정규화 후 동일 SHA-256(`2aa5fd3fdd3d8208cd7587df0bb19fb6925c4ea16a76dd025aedc1f64d6a6309`)이지만 공식 npm 로더 원본과의 해시 대조는 미완료다. npm tarball의 라이선스 이름 검색에서는 package.json만 확인되었다.
- Hand 모델: https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task ; https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker . 공식 안내 페이지가 연결한 Hand Full 모델 카드(https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full)에서 Apache-2.0 표기와 동일한 /1/ 다운로드 원본 출처를 확인했다. 코드와 모델 라이선스를 구분한다. c49bb51 팀원 기록 기준 손가락 사격에서는 Hand 모델을 사용하며, 검 쓸어베기에서는 손 모양 분석을 사용하지 않고 모델 파일만 남아 있다. 미사용 모델 파일도 배포물에 포함하면 기존 라이선스 고지를 유지한다.
- Pose 모델: `games/red_light/client/pose-client.mjs`에서 https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task 를 실행 중 로드한다. 공식 안내 페이지(https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)가 연결한 Pose Lite 모델 카드(https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite)에서 Apache-2.0 표기 및 /1/ 다운로드 원본 출처를 확인했다. 카드에 기재된 SHA-256은 59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a이다. 무궁화의 실행 중 다운로드 파일과의 독립 해시 대조는 미완료다. 검 게임에 포함된 로컬 Pose Lite 모델의 SHA-256은 모델 카드 값과 일치한다(2026-12-17). 전체 오프라인 동작을 보장하지 않는다.

### 검 게임의 Three.js 애드온

`games/sword_parry/client/wave3d.js`는 폭탄 친구의 Three.js r187 파일을 재사용한다. `client/vendor/`에 포함된 GLTFLoader.js, BufferGeometryUtils.js, SkeletonUtils.js는 Three.js 애드온으로 분류하며 [MIT 라이선스 고지](games/sword_parry/client/vendor/THREE-LICENSE.txt)를 유지한다. 로컬 애드온의 공식 r187 원본 전수 비교는 하지 않았다.

## 4. Python 설치 패키지 27개

개발자 Docker 출력 기준. 현재 `requirements.txt`는 직접 요구 사항 6개의 버전을, `requirements-lock.txt`는 실행 패키지 26개의 버전을 고정한다. pip는 별도의 기본 설치 패키지다. Dockerfile은 Python 3.12.16 이미지 digest와 잠금 파일을 사용하고 `pip check`를 실행한다. `compose.yaml`의 cloudflared 이미지도 digest로 고정되어 있다. 아래는 설치 메타데이터이며 모두 라이선스 파일 경로가 보고되었다. 전문 전체를 읽거나 실제 파일 존재 여부를 독립 검증한 것은 아니다. 6개 직접 요구 패키지, pip 1개, 나머지 20개 설치 의존 패키지를 포함한다.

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

## 5. 외부 에셋 (기존 및 추가 크레딧)

2026-12-16 기준 아래 14개 원본 게시 페이지의 라이선스 표기를 대조했다. 12개는 CC0, 1개는 CC BY 4.0, 1개는 OGA-BY 3.0이다. 피격음은 다운로드 원본과 파형 대조를 완료했다. 나머지 에셋의 실제 배포 파일과 다운로드 원본 간 전수 대조는 미완료다.

| 로컬 파일 / 위치 | 원본 / 제작자 | 라이선스 | 출처 및 변경 |
|---|---|---|---|
| bomb_friend/client/bomb-explosion.mp3 | Explosions / EZduzziteh | CC0 | https://opengameart.org/content/explosions-4 ; explosion2.ogg 자르기, EQ, 페이드, MP3 변환 |
| monster_escape/client/cartoon-zombie-walk.png | FreeArt - Topdown Zombies / SpriteAttack | CC0 | https://opengameart.org/content/freeart-topdown-zombies ; GIF 8프레임 결합 |
| monster_escape/client/cartoon-soldier-walk.png | Topdown Soldier / SpriteAttack | CC0 | https://opengameart.org/content/topdown-soldier ; SVG 3프레임 추출 및 결합 |
| web/audio/zombie/void-estate.ogg | Void Estate / Zane Little Music | CC0 | https://opengameart.org/content/haunting-chiptune-loop-void-estate ; 원본 OGG |
| web/audio/zombie/groan1–6.mp3 | Zombies Sound Pack / artisticdude | CC0 | https://opengameart.org/content/zombies-sound-pack ; MP3 변환 |
| web/audio/zombie/foot1–6.mp3 | Footsteps / GboxMikeFozzy | CC0 | https://opengameart.org/content/footsteps-0 ; MP3 변환 |
| web/audio/zombie/heart.mp3 | Heartbeat sounds / bart | CC0 | https://opengameart.org/content/heartbeat-sounds ; MP3 변환 |
| web/audio/zombie/hit.mp3 | 7 Eating Crunches / Tito with StarNinjas | CC0 | https://opengameart.org/content/7-eating-crunches ; 다운로드 압축의 crunch.4.ogg 중 0.07~0.40초 구간과 기존 MP3의 파형 일치 확인. 기존 MP3 유지 |
| sword_parry/client/audio/swing.mp3 | Swish - bamboo stick weapon swooshes / qubodup | CC0 | https://opengameart.org/content/swish-bamboo-stick-weapon-swhoshes ; swosh-03.flac 변환 |
| sword_parry/client/audio/slash.mp3 | Fleshy Fight Sounds / will_leamon | OGA-BY 3.0 | https://opengameart.org/content/fleshy-fight-sounds ; sword-1b.wav MP3 변환 및 limiter |
| sword_parry/client/audio/bgm.mp3 | Intense Fight / Pro Sensory (Alex McCulloch) | CC0 | https://opengameart.org/content/intense-fight ; MP3 재인코딩, 작가 크레딧 요청 |
| sword_parry/client/audio/clash.mp3 | 20 Sword Sound Effects (Attacks and Clashes) / StarNinjas | CC0 | https://opengameart.org/content/20-sword-sound-effects-attacks-and-clashes ; sword_clash.2.ogg 혼합 |
| sword_parry/client/audio/clash.mp3 | RPG Sound Pack / artisticdude | CC0 | https://opengameart.org/content/rpg-sound-pack ; metal-ringing.wav 혼합 |
| web/audio/preparation.ogg | Carefree / Kevin MacLeod | CC BY 4.0 | https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400037 ; MP3→Ogg Vorbis, 재생 음량·페이드 |

게임 경로의 bomb_friend, monster_escape, sword_parry 앞에는 `games/`가 붙는다.

### 2026-12-17 추가 확인

| 로컬 파일 / 위치 | 원본 / 제작자 | 라이선스 | 출처 및 변경 |
|---|---|---|---|
| games/tilt_ball/client/audio/bgm.mp3 | Frets / Pro Sensory (Alex McCulloch) | CC0 1.0 (프로젝트 기록 기준) | https://opengameart.org/content/frets ; MP3 재인코딩 및 음량 조절. 원본 페이지 접근 제한으로 직접 재확인하지 못했다. |
| games/tilt_ball/client/audio/roll.mp3 | Bowling Ball Rolling / qubodup | CC0 1.0 | https://opengameart.org/content/bowling-ball-rolling ; 원본 OGG를 1.5배 속도로 변경, 2.7초 편집, MP3 변환 및 음량 조절 |
| games/tilt_ball/client/audio/firework.mp3 | 25 CC0 bang / firework SFX / rubberduck | CC0 1.0 | https://opengameart.org/content/25-cc0-bang-firework-sfx ; fw_01, fw_03, fw_06, fw_02, fw_04, bang_01을 시차를 두어 혼합하고 MP3 변환 |
| games/sword_parry/client/models/의 GLB 17개 및 Textures/colormap.png | Graveyard Kit / Kenney | CC0 1.0 | https://kenney.nl/assets/graveyard-kit ; 게임 내 [모델 출처 기록](games/sword_parry/client/models/LICENSE.md) 및 원본 키트 페이지의 CC0 표기 확인 |

구르는 소리·폭죽 효과음의 OpenGameArt 게시 기록과 Kenney 원본 키트의 라이선스 표기를 확인했다. Frets는 게임별 LICENSE.md 및 작가의 공개 도메인 음악 안내(https://opengameart.org/forumtopic/public-domain-music)에 근거한다. 네 출처의 개별 다운로드 파일과 로컬 변환본 전수 대조는 하지 않았다. 검 게임의 모델은 팀원 기록상 CC0 모음 저장소 `Touhid-HZ/shooter-asset-library`에서 내려받았으며, `character-zombie.glb`는 팀원이 Kenney 원본 미러와 대조한 기록이 있다. 이번 아카이브의 해당 파일 SHA-256은 `1a49bedce8647de542bfaaa796a3b533ab2a0d2567122bd08b16b2741fa62693`이다. 다른 모델 및 색 팔레트는 개별 원본과 대조하지 않았다.

### 2026-12-17 신규 음원 (c49bb51)

| 로컬 파일 / 위치 | 원본 / 제작자 | 라이선스 | 출처 및 변경 |
|---|---|---|---|
| games/color_hunt/client/audio/bgm.mp3 | HappyClappyLoop.wav (Happy Clappy Loop) / OwlishMedia | CC0 1.0 | https://opengameart.org/content/happy-clappy-loop ; WAV를 MP3(112kbps)로 재인코딩 |
| games/finger_shoot/client/audio/bgm.mp3 | Mercury.wav (NES Shooter Music (5 tracks, 3 jingles)) / SketchyLogic | CC0 1.0 | https://opengameart.org/content/nes-shooter-music-5-tracks-3-jingles ; WAV를 MP3(112kbps)로 재인코딩 |
| games/finger_shoot/client/audio/shoot.mp3 | sfx_wpn_laser7.wav (512 Sound Effects (8-bit style)) / SubspaceAudio (Juhani Junkala) | CC0 1.0 | https://opengameart.org/content/512-sound-effects-8-bit-style ; WAV를 MP3(96kbps 모노)로 재인코딩 |

세 원본 게시 페이지의 CC0 표기를 각각 확인했다. 원본 파일명과 변환 조건은 팀원이 추가한 게임별 LICENSE.md 기록에 따른다. 배포 MP3와 원본 파일의 개별 대조는 하지 않았다. 게임별 출처 파일을 보존한다.

공굴리기의 `chime.mp3`는 직접 합성으로 기록되어 있다(외부 음원 목록 제외). 출처를 확인할 수 없던 미사용 `games/tilt_ball/client/audio/fanfare.mp3`는 원격 커밋 `b7f13c2`에서 삭제되었음을 원격 Git 트리로 확인했다. `web/roulette-art/sword_parry.svg`는 팀원이 AI 활용 제작이라고 확인했으며 별도 제작 에셋으로 분류한다(아래 6절).

### 필수 출처 표기

- “Carefree” — Kevin MacLeod (incompetech.com), https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400037 ; [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). MP3를 Ogg Vorbis로 변환; 재생 음량 및 페이드 조절.
- Additional Sound FX by Will Leamon — “Fleshy Fight Sounds”, https://opengameart.org/content/fleshy-fight-sounds ; [OGA-BY 3.0](https://static.opengameart.org/OGA-BY-3.0.txt). MP3 변환 및 limiter 적용. 게시 페이지의 지정 크레딧을 반영했다.
- CC0 전문: https://creativecommons.org/publicdomain/zero/1.0/ . 자발적 크레딧 및 작가 요청을 유지한다.
- OpenGameArt FAQ(https://opengameart.org/node/5571)는 미리듣기 자체가 다운로드 에셋과 다른 조건일 수 있다고 설명한다. 피격음은 다운로드용 CC0 원본과 별도로 파형을 대조하여 동일 음원임을 확인했다. 미리듣기 전체에 대한 포괄적인 이용 허가를 추론하지 않는다.

### 피격음 다운로드 원본 대조 (2026-12-16)

- 개발자가 게시물에서 다운로드하여 제공한 crunch_-_tito.zip에는 crunch.1.ogg~crunch.7.ogg가 포함되어 있었다. 압축 SHA-256: 92017d0e4130d5b3fb4622ae9c17f4b4c099f5fdd08ea7c3322cea9e0b81f85f.
- 일치 원본 crunch.4.ogg SHA-256: 4fca620d0d71d60859370f8a71d9d2c3ddd02cd44c21d0c847dc886b7f0bf29a.
- 비교한 프로젝트 아카이브의 web/audio/zombie/hit.mp3 SHA-256: b1f6bf4bac6d971ec6b2a728f1f12f83677b74c552b86e7a2b2ef62dc0e5a755.
- FFmpeg로 44.1kHz PCM을 디코딩하고 전체 7개 원본을 비교했다. 가장 잘 일치한 원본은 crunch.4.ogg로, 0.070초에서 시작하는 약 0.330초 구간의 전체 파형 Pearson 상관계수는 좌 0.997803, 우 0.997936이었다. 강한 0.23초 모노 구간에서도 0.9986으로 일치했다. 나머지 후보의 절대 상관계수는 동일한 0.23초 검사에서 0.151 미만이었다.
- 서로 다른 압축 코덱과 자르기 때문에 바이너리 일치를 주장하지 않는다. 동일한 원본 음원 구간임을 확인했으며 파일을 변경하지 않았다. 현재 저장소 파일이 위 SHA-256과 다를 경우 재검사한다.

## 6. AI 활용 제작 및 자체 합성 에셋

2026-12-16 개발자가 아래 24개 파일을 모두 ChatGPT를 활용하여 제작했으며, 해당 목록의 파일은 외부 사이트에서 다운로드한 에셋이 아니라고 확인했다. 외부 에셋으로 분류하지 않는다. 개별 생성 기록, 입력 샘플 및 외부 참조 여부는 독립적으로 검증하지 않았다. 특정 오픈소스 라이선스나 독점적 권리를 부여하지 않는다.

| 경로 | 파일 |
|---|---|
| games/bomb_friend/client/ | bgm.mp3, attach.wav, bounce.wav, ready.wav, throw.wav, tick.wav |
| games/red_light/client/ | bgm.mp3, out.wav, red.wav, rival.wav, step.wav |
| games/ring_flight/client/art/ | cloud.png, deck-panels.jpg, left.png |
| games/ring_flight/client/audio/ | engine.wav, rail.wav, wind.wav |
| web/roulette-art/ | bomb_friend.svg, color_hunt.svg, finger_shoot.svg, monster_escape.svg, red_light.svg, ring_flight.svg, tilt_ball.svg |

2026-12-17 팀원은 `web/roulette-art/sword_parry.svg` 1개를 AI 활용 제작으로 확인했다. 제작 도구와 생성 기록은 별도 확인하지 않았다. 앞의 ChatGPT 활용 제작 24개와 구분하여 기록하며, AI 활용 제작 에셋 총 25개를 분류했다. 해당 SVG의 특정 라이선스나 독점적 권리를 임의 지정하지 않는다.

기존 zombie 고지의 start.mp3, rush.mp3, loss.mp3, win.mp3는 오실레이터 및 노이즈 자체 합성으로 기록되어 있다. 폭탄 친구의 최신 WAV는 위 개발자 확인 기준으로 ChatGPT 활용 제작에 분류한다. 외부 출처가 이미 확인된 폭발음, 공통 준비 음악 Carefree 및 검 쓸어베기 외부 음원은 위 목록에서 제외하고 각 출처 고지를 유지한다.

## 7. 배포 전 남은 점검

- MIT/BSD/PSF 등 해당 원문 및 저작권 고지를 배포물에 유지한다. Apache-2.0의 라이선스 전문, 기존 NOTICE(있는 경우), 수정 파일 고지를 유지한다. 링크만으로 모든 의무를 대체하지 않는다.
- Hand Full 및 Pose Lite의 모델 카드 라이선스 표기를 확인했다. 무궁화의 실행 중 다운로드 Pose 바이너리 해시, 공식 WASM 로더 원본 및 내장 구성 요소 고지를 별도로 확인한다. 검 게임의 로컬 Pose 모델은 모델 카드 해시와 일치하고 Hand 모델은 기존 손가락 사격 모델과 동일하다.
- 기존 14개 게시 페이지, 이전 추가 3개 출처 및 c49bb51 신규 음원 3개 게시 페이지의 라이선스 표기를 확인했다. Frets 원본 페이지 직접 확인, 피격음을 제외한 에셋의 다운로드 원본과 프로젝트 파일 대조 및 최신 게임 에셋의 고지 검토를 진행한다. 미사용 fanfare.mp3는 삭제되었고 sword_parry.svg는 팀원 확인에 따라 AI 활용 제작으로 분류했다.
- 개발자 및 팀원의 확인에 따라 AI 활용 제작 파일 총 25개(기존 ChatGPT 활용 제작 24개, 팀원 AI 활용 제작 1개)를 분류했다. 개별 생성 기록 및 입력 샘플·외부 참조에 대한 독립 검증은 미완료이며, 추후 이력을 보존한다.
- Docker 이미지 재배포 시 기반 OS, 네이티브 라이브러리, cloudflared 이미지 및 Python 패키지의 실제 고지 전문을 수집한다. Python 의존성 버전과 Python·cloudflared 이미지 digest 고정은 완료했다. 현재 제출용 소스 ZIP과 컨테이너 이미지 자체의 재배포는 구분한다. 이미지 자체를 배포할 경우 루트 LICENSE·고지 파일 및 설치된 전체 구성 요소 고지의 포함 여부를 별도로 확인한다.
- `games/finger_shoot/client/vendor/LICENSES.txt`에 Hand 모델 카드 출처와 일반 Random 모드의 노트북 카메라 사용을 반영했다. 기존 Apache-2.0 라이선스 전문과 고지는 유지한다.
- 프로젝트 자체 MIT 라이선스의 저작권자 표기는 2026 Relay Mini Contributors이다. 향후 기여·외부 파일 추가 시 권한과 개별 라이선스를 확인한다.
