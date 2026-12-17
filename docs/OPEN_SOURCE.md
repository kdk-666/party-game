# 오픈소스 활용 정리 — 릴레이 미니 (Motion Party)

기준: 2026-12-17, 제출 검토용 소스 아카이브(커밋 `3fa1f5e`)와 2026-12-16 개발자 PC의 Docker 실행 환경 조사 결과. Python 직접 의존성 및 실행 의존성의 버전을 고정했으며, Docker 기반 이미지와 cloudflared 이미지도 Digest로 고정했다. 브라우저 라이브러리는 아카이브의 로컬 파일 및 기존 검증 결과를 기준으로 한다. 커밋 `c49bb51`의 변경 목록, 게임 명세 및 개발자 출처 기록과 원격 커밋 `b7f13c2`의 미사용 음원 삭제, 팀원의 AI 제작 에셋 확인 내용을 추가 반영했다. 상세 저작권·에셋·검증 범위는 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)를 참조한다.

## 1. 주요 오픈소스 (발표 기준 11종)

| 이름 | 실제 버전 | 라이선스 | 프로젝트 적용 |
|---|---|---|---|
| FastAPI | 0.165.0 | MIT | `server/main.py`: HTTP 및 WebSocket 엔드포인트 |
| Uvicorn | 0.54.0 | BSD-3-Clause | Dockerfile: ASGI 애플리케이션 실행 |
| cloudflared | 2026.11.0 | Apache-2.0 | `compose.yaml`: HTTPS 터널 연결 클라이언트 |
| qrcode | 8.2 | BSD-3-Clause, 기존 MIT 고지 포함 | `server/main.py`, `server/remote_pairing.py`: 참가 및 휴대폰 연결 QR 생성 |
| Pymunk | 7.3.1 | MIT | `games/tilt_ball/`: 물리 공간, 충돌, 기울기 입력 |
| Three.js | r187 | MIT | 링 플라이트, 폭탄 친구, 무궁화, 검 쓸어베기의 3D 렌더링 |
| three.quarks | 0.18.0 | MIT | 링 플라이트 파티클 효과; quarks.core 0.18.0 포함 |
| MediaPipe Tasks Vision | 1.2.3 | Apache-2.0 | 손가락 사격 손 인식, 무궁화 웹캠 자세 인식, 검 쓸어베기의 자세 인식 |
| pathfinding | 1.0.23 | MIT | 좀비 피하기 경로 탐색 |
| Howler.js | 2.2.4 | MIT | `web/audio-manager.js` 공통 PartyAudio, 게임별 음원 재생 |
| Pillow | 13.0.0 | MIT-CMU 및 구성 요소별 고지 | 컬러헌트 이미지 처리, QR 이미지 지원 |

quarks.core를 별도 패키지로 세면 주요 구성 요소는 12개다. WebSocket, HTTPS, ASGI는 프로토콜 또는 인터페이스 규격이며 별도 오픈소스 제품으로 세지 않는다. Cloudflare Tunnel 서비스와 오픈소스 클라이언트 cloudflared도 구분한다.

### 사전 학습 AI 모델 (별도 2종)

| 모델 | 라이선스 (공개 모델 카드 기준) | 프로젝트 적용 |
|---|---|---|
| Hand Landmarker (Full) | Apache-2.0 | 손가락 사격의 손 특징점 추출. 검 쓸어베기는 모델 파일을 포함하지만 현재 손 모양 분석에 사용하지 않는다. |
| Pose Landmarker (Lite) | Apache-2.0 | 무궁화와 검 쓸어베기의 신체 특징점 추출 |

모델은 MediaPipe Tasks Vision 라이브러리와 구분하여 집계한다. 모델 카드 출처와 파일 대조 범위는 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)를 참조한다.

## 2. 실행 및 개발 의존성

`requirements.txt`에는 직접 의존성 6개의 버전이 고정되어 있으며, `requirements-lock.txt`에는 실행 패키지 26개의 버전이 기록되어 있다. Dockerfile은 Python 3.12.16과 해당 버전 제약을 적용한다. Docker의 Python 설치 목록 27개는 별도 고지 문서에 기록한다. `requirements-dev.txt`는 pytest(MIT), httpx(BSD-3-Clause)를 추가한다. Git(GPL-2.0 계열), mkcert(BSD-3-Clause)는 개발 도구로 분류하며 실제 버전은 미조사다. 도구 사용과 바이너리 재배포는 구분한다.

## 3. 게임별 적용과 외부 파일

- 공굴리기: Pymunk 물리 연산은 서버에서 수행하고 화면에는 상태를 전달한다. `tiltball.js`의 공통 PartyAudio(Howler.js 기반)로 BGM, 구르는 소리, 체크포인트 및 골인 효과음을 재생하며 공의 속도에 따라 구르는 소리의 음량과 재생 속도를 조절한다. 외부 음원 3종은 [음원 출처 기록](../games/tilt_ball/client/audio/LICENSE.md) 및 고지 문서를 참조한다. 출처를 확인할 수 없던 미사용 `fanfare.mp3`는 원격 커밋 `b7f13c2`에서 삭제했다.
- 링 플라이트: Three.js와 three.quarks/quarks.core로 3D 및 파티클을 구현하고 Howler.js로 음원을 재생한다.
- 폭탄 친구: Three.js 렌더링과 공통 오디오. 폭발음은 외부 CC0 기록이 있다.
- 무궁화: Three.js, 휴대폰 흔들기 센서, MediaPipe PoseLandmarker 웹캠 모듈(`pose-client.mjs`), 공통 오디오. Pose Lite 모델은 외부 URL에서 로드한다. 공식 문서가 연결한 모델 카드에서 Apache-2.0을 확인했으며, 실제 로드 파일의 해시 대조는 남아 있다.
- 손가락 사격: MediaPipe Hand Landmarker. Random 모드의 노트북 카메라 사용과 기존 휴대폰 경로를 구분한다. 코드와 모델은 별도 라이선스 대상이며 Hand Full 모델 카드에서 Apache-2.0을 확인했다. 소리: 배경 음악은 OpenGameArt "NES Shooter Music (5 tracks, 3 jingles)"의 Mercury(SketchyLogic, CC0), 발사 효과음은 "512 Sound Effects (8-bit style)"의 sfx_wpn_laser7(SubspaceAudio, Juhani Junkala, CC0)이며 WAV를 MP3로 변환만 했다. 자세한 표기는 `games/finger_shoot/client/audio/LICENSE.md`.
- 좀비 피하기: pathfinding과 Howler.js; 외부 스프라이트 및 음원은 기존 크레딧 참조. 피격음은 다운로드용 CC0 원본과 파형 대조를 완료했다.
- 컬러헌트: Pillow(`color_utils.py`, `game.py`) 이미지 처리. 배경 음악은 OpenGameArt "Happy Clappy Loop"(OwlishMedia, CC0)이며 WAV를 MP3로 변환만 했다. 자세한 표기는 `games/color_hunt/client/audio/LICENSE.md`.
- 검 쓸어베기(`games/sword_parry/`, 게임 ID는 sword_parry): 3D 장면은 three.js(MIT)와 GLTFLoader(three.js 예제, MIT, `client/vendor/`)로 그리고, 해골·좀비·묘지 소품 3D 모델은 Kenney "Graveyard Kit"(CC0, https://kenney.nl/assets/graveyard-kit, `client/models/LICENSE.md`)를 씁니다. 1인칭 칼은 코드로 만든 도형입니다. 움직임은 브라우저 센서(deviceorientation)로 직접 구현했습니다. 폰 움직임 인식과 웹캠 손목 위치 계산은 팀원 Mj의 '검 조작 연습장 v20'(motion.mjs, limits.mjs, camera-math.mjs, wrist-camera.mjs)을 가져와 합쳤습니다. 웹캠 손목 추적은 MediaPipe Tasks Vision(Google, Apache-2.0, https://github.com/google-ai-edge/mediapipe)의 JS·WASM과 Pose Landmarker(lite) 모델을 `games/sword_parry/client/vendor/mediapipe/`에 로컬 파일로 포함해 로드합니다(라이선스 `LICENSE-Apache-2.0.txt`). 검 게임의 모델 로드에 외부 모델 다운로드가 필요하지 않지만, 전체 프로젝트의 Quick Tunnel 접속에는 인터넷이 필요합니다. 영상은 브라우저 안에서만 처리하고 서버로 보내지 않습니다. 제자리 달리기 인식은 팀원 Mj의 '무궁화 꽃이 피었습니다'(`games/red_light/client/motion.mjs`)의 달리기 계산을 일반 스크립트로 옮겨 씁니다. 손 모양 분석(Hand Landmarker 모델)은 정확도가 낮아 현재 사용하지 않으며 모델 파일만 남아 있습니다. 효과음 재생은 Howler.js(MIT, 공통 `PartyAudio`)를 쓰고, 효과음은 OpenGameArt 소리를 변환해 씁니다: qubodup(CC0), StarNinjas(CC0), artisticdude(CC0), will_leamon "Fleshy Fight Sounds"(OGA-BY 3.0, 출처 표기 필요), Pro Sensory(Alex McCulloch) "Intense Fight" BGM(CC0, 작가 크레딧 요청). 자세한 표기는 `games/sword_parry/client/audio/LICENSE.md`.
  - 위 내용은 기존 3fa1f5e 아카이브와 최신 c49bb51의 변경 목록, 팀원 출처 기록·게임 명세를 반영한다. 해당 검 게임의 Hand 모델, Pose Lite 모델 및 MediaPipe 번들/WASM 해시 대조 결과와 Kenney 출처는 고지 문서에 기록했다. 최신 파일의 전수 대조 및 실제 실행 확인은 별도 점검 대상이다.

외부 에셋은 CC0만 있는 것이 아니다. 준비 음악은 CC BY 4.0, 검 쓸어베기 slash.mp3는 OGA-BY 3.0이다. 개발자가 확인한 ChatGPT 활용 제작 에셋 24개와 팀원이 AI 제작으로 확인한 `web/roulette-art/sword_parry.svg` 1개(사용 도구 미확인), 총 25개는 외부 에셋과 구분한다. 개별 생성 기록은 독립 검증하지 않았으며 CC0 등 특정 라이선스를 임의 지정하지 않는다. 기존 14개 원본 게시 페이지의 라이선스 표기에 더해 공굴리기 구르는 소리와 폭죽 효과음, Kenney 모델 키트 및 컬러헌트·손가락 사격의 신규 음원 3개 원본 게시 페이지의 CC0 표기를 확인했다. 공굴리기 Frets는 프로젝트 출처 기록 기준이며 원본 페이지 직접 확인에 제한이 있었다. 기존 게임별 LICENSE 및 ASSET-CREDITS 파일을 유지하고, 피격음의 상세 대조 결과는 별도 고지 문서에 기록한다.

## 4. 유지관리 및 확인

```bash
docker compose exec game python -m pip list
docker compose exec game python -m pip show fastapi uvicorn qrcode pillow pymunk pathfinding
```

새 라이브러리·모델·에셋 추가 시 버전, 원본 URL, 라이선스 전문, 저작권자, 수정 사항을 기록한다. 배포 시 설치 패키지 내부 고지 및 컨테이너 기반 이미지의 구성 요소도 별도로 점검한다. 프로젝트 자체 소프트웨어 코드 및 관련 자체 작성 문서 중 프로젝트 기여자가 권리를 보유한 부분은 [MIT License](../LICENSE)에 따라 배포한다. 외부 라이브러리·모델·이미지·음원의 원래 라이선스는 유지하고 AI 활용 제작 에셋은 별도 관리한다. 저작권자: 2026 Relay Mini Contributors.
