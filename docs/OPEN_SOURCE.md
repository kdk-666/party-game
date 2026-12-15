# 오픈소스 활용 정리 (Motion Party)

## 1. 실행 의존성

| 라이브러리 | 요구 버전 | 일반적인 라이선스 | 용도 |
|---|---|---|---|
| FastAPI | 미고정 | MIT | 웹 서버, WebSocket |
| Uvicorn | 미고정 | BSD-3-Clause | ASGI 서버 |
| qrcode | 미고정 | BSD-3-Clause | 참가 QR 코드 |
| Pillow | 미고정 | MIT-CMU (및 구성 요소별 고지) | 이미지 처리 |
| Pymunk | 7.3.1 | MIT | 공 굴리기 물리 |
| pathfinding | 1.0.23 | MIT | 경로 탐색 |
| Howler.js | 2.2.4 | MIT | 브라우저 BGM 및 효과음 |
| MediaPipe Tasks Vision (`@mediapipe/tasks-vision`) | 1.2.3 | Apache-2.0 | 손가락 사격의 손 인식 (브라우저에서 실행) |

Python 패키지는 requirements.txt로 설치하며, 개발용 pytest와 httpx는 requirements-dev.txt에 기록합니다. 미고정 버전 및 전이 의존성의 정확한 라이선스는 실제 설치 환경에서 확인해야 합니다. Docker 이미지나 설치된 패키지 자체를 재배포할 때는 해당 구성 요소의 고지도 유지해야 합니다.

## 2. 저장소에 포함된 외부 파일

- Howler.js: [MIT 라이선스 전문](../web/vendor/howler/LICENSE.md)을 유지합니다.
- MediaPipe Tasks Vision 1.2.3과 Hand Landmarker 모델(`hand_landmarker.task`): `games/finger_shoot/client/vendor/`에 포함합니다. 모두 Google의 Apache-2.0 라이선스이며 [라이선스 전문](../games/finger_shoot/client/vendor/LICENSE-Apache-2.0.txt)과 [출처 안내](../games/finger_shoot/client/vendor/LICENSES.txt)를 함께 둡니다. 외부 CDN을 쓰지 않고 저장소에 포함해 오프라인에서도 동작합니다. 모델 파일의 라이선스는 Google 공식 모델 카드에서 한 번 더 확인해야 합니다.
- 검 패링(`games/sword_parry/`): 화면은 canvas, 움직임은 브라우저 센서(deviceorientation)로 직접 구현했습니다. 효과음 재생은 Howler.js(MIT, 공통 `PartyAudio`)를 쓰고, 효과음은 OpenGameArt 소리를 변환해 씁니다: qubodup(CC0), StarNinjas(CC0), artisticdude(CC0), will_leamon "Fleshy Fight Sounds"(OGA-BY 3.0, 출처 표기 필요), Pro Sensory(Alex McCulloch) "Intense Fight" BGM(CC0, 작가 크레딧 요청). 자세한 표기는 `games/sword_parry/client/audio/LICENSE.md`.
- 공 굴리기 배경 음악(`games/tilt_ball/client/audio/bgm.mp3`): OpenGameArt "Frets" by Pro Sensory (Alex McCulloch), CC0. 구르는 소리는 qubodup "Bowling Ball Rolling"(CC0), 도착 폭죽 소리는 rubberduck "25 CC0 bang / firework SFX"(CC0), 체크포인트 소리는 직접 합성. 재생은 Howler.js(MIT). 자세한 표기는 `games/tilt_ball/client/audio/LICENSE.md`.
- 좀비 게임 그래픽: [ASSET-CREDITS.md](../games/monster_escape/client/ASSET-CREDITS.md).
- 좀비 게임 음원: [LICENSE.md](../web/audio/zombie/LICENSE.md).
- 외부 이미지와 음원은 각 출처의 CC0 1.0 조건에 따라 이용하며 출처를 자발적으로 기록합니다. 프로젝트 자체 라이선스와 외부 파일의 라이선스는 구분합니다.

## 3. 개발 도구

pytest (MIT), httpx (BSD-3-Clause), Git (GPL-2.0), mkcert (BSD-3-Clause), cloudflared (Apache-2.0). 도구를 사용하는 것과 도구 바이너리를 재배포하는 것은 별개입니다.

## 4. 확인 방법

```bash
python -m pip list
python -m pip show pymunk pathfinding
python -m pytest -q
```

새 외부 에셋이나 라이브러리를 추가할 때 원본 출처, 라이선스와 실제 파일을 확인하고 관련 고지 문서를 갱신합니다.
