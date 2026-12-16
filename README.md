# 릴레이 미니 (Relay Mini)

스마트폰을 게임 컨트롤러로 활용하는 실시간 멀티플레이 웹 파티 게임입니다.

PC 브라우저에서 게임 화면을 실행하고 스마트폰의 기울기 센서, 터치 입력, 카메라와 PC 웹캠 등을 활용하여 다양한 미니게임을 즐길 수 있습니다.

별도의 모바일 앱 설치 없이 웹 브라우저로 참가할 수 있습니다.

## 1. 주요 특징

- 최대 4인 멀티플레이
- 미니게임 7종 및 검 패링 1종(개발 중)
- 스마트폰 기반 게임 컨트롤러
- 카메라 및 움직임 인식
- WebSocket 기반 실시간 통신
- 랜덤 게임 선택 및 룰렛 연출
- 게임별 점수와 누적 점수 집계
- Docker 기반 실행 환경
- Cloudflare Tunnel을 이용한 HTTPS 접속

## 2. 미니게임

| 게임 | 게임 소개 | 주요 활용 기술 |
|---|---|---|
| 공굴리기 | 스마트폰을 기울여 공을 굴리고 미로를 통과합니다. | Pymunk |
| 링 플라이트 | 비행기를 조종하여 42개의 링을 최대한 많이 통과합니다. | Three.js, three.quarks, Howler.js |
| 폭탄 친구 | 폭탄을 던지고 피하면서 마지막까지 생존합니다. | Three.js, Howler.js |
| 무궁화 꽃이 피었습니다 | 움직임과 정지 신호에 맞춰 결승점까지 이동합니다. | MediaPipe, Three.js, Howler.js |
| 손가락 사격 | 검지로 조준하고 구부리는 동작으로 표적을 맞힙니다. | MediaPipe |
| 좀비 피하기 | 좀비를 피하고 벽 넘기 기능을 활용하여 생존합니다. | pathfinding, Howler.js |
| 컬러헌트 | 제시된 색상과 비슷한 물건을 찾아 촬영합니다. | Pillow |
| 검 패링 (개발 중) | 스마트폰을 검처럼 휘둘러 공격과 반격을 수행합니다. | 스마트폰 방향 센서 |

게임별 상세 규칙과 조작 방법은 게임 시작 전 준비 화면에서 확인할 수 있습니다.

## 3. 시스템 구조

```mermaid
flowchart TD
    H[PC 호스트 화면]
    P[PC 참가자 화면]
    M[스마트폰 컨트롤러]
    T[Cloudflare Tunnel]
    S[FastAPI / Uvicorn 서버]
    G[미니게임 및 점수 관리]

    H <-->|HTTPS / WebSocket| T
    P <-->|HTTPS / WebSocket| T
    M <-->|HTTPS / WebSocket| T
    T <-->|HTTP / WebSocket| S
    S <--> G
```

호스트는 참가자 관리와 게임 진행을 담당합니다.

참가자 화면은 게임 화면을 표시하며, 스마트폰 컨트롤러는 게임에 필요한 입력을 전달합니다.

서버는 참가자 상태, 게임 진행, 게임별 점수와 누적 점수를 관리합니다.

Cloudflare Tunnel은 외부 HTTPS 접속을 지원합니다.

## 4. 실행 환경

### 필수 준비물

- Docker Desktop 또는 Docker Engine 및 Docker Compose
- 인터넷 연결
- PC 웹 브라우저
- 스마트폰 웹 브라우저
- 카메라 인식 게임을 위한 웹캠

Docker 실행 시 Python이나 개별 Python 라이브러리를 PC에 직접 설치할 필요가 없습니다.

### 검증된 실행 환경

| 구성 요소 | 버전 |
|---|---|
| Python | 3.12.16 |
| FastAPI | 0.165.0 |
| Uvicorn | 0.54.0 |
| qrcode | 8.2 |
| Pillow | 13.0.0 |
| Pymunk | 7.3.1 |
| pathfinding | 1.0.23 |
| cloudflared | 2026.11.0 |

Python 패키지 버전은 requirements.txt 및 requirements-lock.txt로 관리합니다.

Docker 기반 이미지와 cloudflared 이미지는 Digest를 지정하여 관리합니다.

검증 플랫폼은 Linux amd64 기반 Docker 환경입니다.

## 5. 설치 및 실행

### 5.1 프로젝트 준비

제출용 ZIP 파일을 받은 경우 압축을 해제합니다.

Docker Desktop을 실행한 후 터미널에서 Dockerfile과 compose.yaml이 있는 프로젝트 폴더로 이동합니다.

Windows에서는 Git Bash 또는 PowerShell을 사용할 수 있습니다.

### 5.2 Docker 확인

```bash
docker --version
docker compose version
```

### 5.3 서버 실행

```bash
docker compose up --build
```

최초 실행 시 Docker 이미지 다운로드 및 Python 패키지 설치가 진행됩니다.

실행 로그에 표시되는 다음 형식의 주소를 확인합니다.

https://임시주소.trycloudflare.com

주소가 바로 확인되지 않으면 별도 터미널에서 다음 명령어를 실행합니다.

```bash
docker compose logs tunnel
```

## 6. 참가 및 게임 시작

1. 호스트 PC 브라우저에서 Cloudflare HTTPS 주소를 엽니다.
2. 참가자는 호스트 화면의 QR 코드 또는 참가자 접속 주소를 이용해 참가자 화면에 접속합니다.
3. 참가자 화면에서 닉네임을 등록합니다.
4. 스마트폰 컨트롤러 연결이 필요한 경우 참가자 화면에 표시되는 연결용 QR 코드를 스마트폰으로 스캔합니다.
5. 스마트폰과 PC 참가자 화면을 연결합니다.
6. 호스트가 참가자 목록을 확인하고 게임을 시작합니다.
7. 게임별 준비 화면의 안내에 따라 카메라 및 센서 권한을 허용합니다.

호스트 화면의 참가용 QR 코드와 참가자 화면의 스마트폰 연결용 QR 코드는 용도가 다릅니다.

게임별 조작 방식에 따라 필요한 기기와 권한이 달라질 수 있습니다.

## 7. 게임 진행

일반 대회는 등록된 게임 중 최대 8개를 중복 없이 무작위 순서로 진행합니다.

기본 진행 순서는 다음과 같습니다.

대기실 → 참가자 소개 → 게임 선택 룰렛 → 게임 준비 → 경기 → 결과 및 누적 점수 집계 → 다음 게임 → 최종 결과

모든 게임이 종료되면 누적 점수를 기준으로 최종 순위를 결정합니다.

## 8. 서버 종료

실행 중인 터미널에서 Ctrl+C를 누릅니다.

컨테이너와 관련 네트워크를 정리하려면 다음 명령어를 실행합니다.

```bash
docker compose down
```

## 9. 문제 해결

### Docker가 실행되지 않는 경우

Docker Desktop이 실행 중인지 확인합니다.

```bash
docker info
```

### HTTPS 주소가 생성되지 않는 경우

```bash
docker compose logs tunnel
```

Cloudflare 연결 실패, 네트워크 제한 또는 일시적인 요청 제한이 원인일 수 있습니다.

잠시 기다린 후 서버를 다시 실행합니다.

```bash
docker compose down
docker compose up
```

재실행하면 기존 HTTPS 주소가 변경될 수 있습니다.

### 스마트폰이 연결되지 않는 경우

- 현재 서버에서 생성된 HTTPS 주소인지 확인합니다.
- 참가자 화면의 스마트폰 연결용 QR 코드를 사용합니다.
- 스마트폰과 PC의 인터넷 연결을 확인합니다.
- 브라우저를 새로고침하고 다시 연결합니다.

### 카메라 또는 센서가 작동하지 않는 경우

- HTTPS 주소로 접속했는지 확인합니다.
- 브라우저의 카메라 및 센서 권한을 허용합니다.
- 게임 준비 화면에서 필요한 초기 설정과 영점 보정을 수행합니다.
- 카메라를 사용 중인 다른 프로그램을 종료합니다.
- 최신 버전의 브라우저를 사용합니다.
cat > README.md <<'EOF'
# 릴레이 미니 (Relay Mini)

스마트폰을 게임 컨트롤러로 활용하는 실시간 멀티플레이 웹 파티 게임입니다.

PC 브라우저에서 게임 화면을 실행하고 스마트폰의 기울기 센서, 터치 입력, 카메라와 PC 웹캠 등을 활용하여 다양한 미니게임을 즐길 수 있습니다.

별도의 모바일 앱 설치 없이 웹 브라우저로 참가할 수 있습니다.

## 1. 주요 특징

- 최대 4인 멀티플레이
- 미니게임 7종 및 검 패링 1종(개발 중)
- 스마트폰 기반 게임 컨트롤러
- 카메라 및 움직임 인식
- WebSocket 기반 실시간 통신
- 랜덤 게임 선택 및 룰렛 연출
- 게임별 점수와 누적 점수 집계
- Docker 기반 실행 환경
- Cloudflare Tunnel을 이용한 HTTPS 접속

## 2. 미니게임

| 게임 | 게임 소개 | 주요 활용 기술 |
|---|---|---|
| 공굴리기 | 스마트폰을 기울여 공을 굴리고 미로를 통과합니다. | Pymunk |
| 링 플라이트 | 비행기를 조종하여 42개의 링을 최대한 많이 통과합니다. | Three.js, three.quarks, Howler.js |
| 폭탄 친구 | 폭탄을 던지고 피하면서 마지막까지 생존합니다. | Three.js, Howler.js |
| 무궁화 꽃이 피었습니다 | 움직임과 정지 신호에 맞춰 결승점까지 이동합니다. | MediaPipe, Three.js, Howler.js |
| 손가락 사격 | 검지로 조준하고 구부리는 동작으로 표적을 맞힙니다. | MediaPipe |
| 좀비 피하기 | 좀비를 피하고 벽 넘기 기능을 활용하여 생존합니다. | pathfinding, Howler.js |
| 컬러헌트 | 제시된 색상과 비슷한 물건을 찾아 촬영합니다. | Pillow |
| 검 패링 (개발 중) | 스마트폰을 검처럼 휘둘러 공격과 반격을 수행합니다. | 스마트폰 방향 센서 |

게임별 상세 규칙과 조작 방법은 게임 시작 전 준비 화면에서 확인할 수 있습니다.

## 3. 시스템 구조

```mermaid
flowchart TD
    H[PC 호스트 화면]
    P[PC 참가자 화면]
    M[스마트폰 컨트롤러]
    T[Cloudflare Tunnel]
    S[FastAPI / Uvicorn 서버]
    G[미니게임 및 점수 관리]

    H <-->|HTTPS / WebSocket| T
    P <-->|HTTPS / WebSocket| T
    M <-->|HTTPS / WebSocket| T
    T <-->|HTTP / WebSocket| S
    S <--> G
```

호스트는 참가자 관리와 게임 진행을 담당합니다.

참가자 화면은 게임 화면을 표시하며, 스마트폰 컨트롤러는 게임에 필요한 입력을 전달합니다.

서버는 참가자 상태, 게임 진행, 게임별 점수와 누적 점수를 관리합니다.

Cloudflare Tunnel은 외부 HTTPS 접속을 지원합니다.

## 4. 실행 환경

### 필수 준비물

- Docker Desktop 또는 Docker Engine 및 Docker Compose
- 인터넷 연결
- PC 웹 브라우저
- 스마트폰 웹 브라우저
- 카메라 인식 게임을 위한 웹캠

Docker 실행 시 Python이나 개별 Python 라이브러리를 PC에 직접 설치할 필요가 없습니다.

### 검증된 실행 환경

| 구성 요소 | 버전 |
|---|---|
| Python | 3.12.16 |
| FastAPI | 0.165.0 |
| Uvicorn | 0.54.0 |
| qrcode | 8.2 |
| Pillow | 13.0.0 |
| Pymunk | 7.3.1 |
| pathfinding | 1.0.23 |
| cloudflared | 2026.11.0 |

Python 패키지 버전은 requirements.txt 및 requirements-lock.txt로 관리합니다.

Docker 기반 이미지와 cloudflared 이미지는 Digest를 지정하여 관리합니다.

검증 플랫폼은 Linux amd64 기반 Docker 환경입니다.

## 5. 설치 및 실행

### 5.1 프로젝트 준비

제출용 ZIP 파일을 받은 경우 압축을 해제합니다.

Docker Desktop을 실행한 후 터미널에서 Dockerfile과 compose.yaml이 있는 프로젝트 폴더로 이동합니다.

Windows에서는 Git Bash 또는 PowerShell을 사용할 수 있습니다.

### 5.2 Docker 확인

```bash
docker --version
docker compose version
```

### 5.3 서버 실행

```bash
docker compose up --build
```

최초 실행 시 Docker 이미지 다운로드 및 Python 패키지 설치가 진행됩니다.

실행 로그에 표시되는 다음 형식의 주소를 확인합니다.

https://임시주소.trycloudflare.com

주소가 바로 확인되지 않으면 별도 터미널에서 다음 명령어를 실행합니다.

```bash
docker compose logs tunnel
```

## 6. 참가 및 게임 시작

1. 호스트 PC 브라우저에서 Cloudflare HTTPS 주소를 엽니다.
2. 참가자는 호스트 화면의 QR 코드 또는 참가자 접속 주소를 이용해 참가자 화면에 접속합니다.
3. 참가자 화면에서 닉네임을 등록합니다.
4. 스마트폰 컨트롤러 연결이 필요한 경우 참가자 화면에 표시되는 연결용 QR 코드를 스마트폰으로 스캔합니다.
5. 스마트폰과 PC 참가자 화면을 연결합니다.
6. 호스트가 참가자 목록을 확인하고 게임을 시작합니다.
7. 게임별 준비 화면의 안내에 따라 카메라 및 센서 권한을 허용합니다.

호스트 화면의 참가용 QR 코드와 참가자 화면의 스마트폰 연결용 QR 코드는 용도가 다릅니다.

게임별 조작 방식에 따라 필요한 기기와 권한이 달라질 수 있습니다.

## 7. 게임 진행

일반 대회는 등록된 게임 중 최대 8개를 중복 없이 무작위 순서로 진행합니다.

기본 진행 순서는 다음과 같습니다.

대기실 → 참가자 소개 → 게임 선택 룰렛 → 게임 준비 → 경기 → 결과 및 누적 점수 집계 → 다음 게임 → 최종 결과

모든 게임이 종료되면 누적 점수를 기준으로 최종 순위를 결정합니다.

## 8. 서버 종료

실행 중인 터미널에서 Ctrl+C를 누릅니다.

컨테이너와 관련 네트워크를 정리하려면 다음 명령어를 실행합니다.

```bash
docker compose down
```

## 9. 문제 해결

### Docker가 실행되지 않는 경우

Docker Desktop이 실행 중인지 확인합니다.

```bash
docker info
```

### HTTPS 주소가 생성되지 않는 경우

```bash
docker compose logs tunnel
```

Cloudflare 연결 실패, 네트워크 제한 또는 일시적인 요청 제한이 원인일 수 있습니다.

잠시 기다린 후 서버를 다시 실행합니다.

```bash
docker compose down
docker compose up
```

재실행하면 기존 HTTPS 주소가 변경될 수 있습니다.

### 스마트폰이 연결되지 않는 경우

- 현재 서버에서 생성된 HTTPS 주소인지 확인합니다.
- 참가자 화면의 스마트폰 연결용 QR 코드를 사용합니다.
- 스마트폰과 PC의 인터넷 연결을 확인합니다.
- 브라우저를 새로고침하고 다시 연결합니다.

### 카메라 또는 센서가 작동하지 않는 경우

- HTTPS 주소로 접속했는지 확인합니다.
- 브라우저의 카메라 및 센서 권한을 허용합니다.
- 게임 준비 화면에서 필요한 초기 설정과 영점 보정을 수행합니다.
- 카메라를 사용 중인 다른 프로그램을 종료합니다.
- 최신 버전의 브라우저를 사용합니다.

일부 인식 모델은 실행 중 외부 서버에서 다운로드되므로 인터넷 연결이 필요할 수 있습니다.

### 공개 주소 사용 시 주의사항

Cloudflare Quick Tunnel 주소는 공개 인터넷을 통해 접근할 수 있는 임시 주소입니다.

접근 인증을 제공하는 서비스가 아니므로 신뢰할 수 있는 참가자에게만 공유하고 사용 후 종료합니다.

## 10. 사용 오픈소스

| 오픈소스 | 사용 버전 | 라이선스 |
|---|---|---|
| FastAPI | 0.165.0 | MIT |
| Uvicorn | 0.54.0 | BSD-3-Clause |
| cloudflared | 2026.11.0 | Apache-2.0 |
| qrcode | 8.2 | BSD-3-Clause |
| Pymunk | 7.3.1 | MIT |
| Three.js | r187 | MIT |
| three.quarks | 0.18.0 | MIT |
| MediaPipe Tasks Vision | 1.2.3 | Apache-2.0 |
| pathfinding | 1.0.23 | MIT |
| Howler.js | 2.2.4 | MIT |
| Pillow | 13.0.0 | MIT-CMU |

three.quarks의 구성 요소인 quarks.core 0.18.0도 사용합니다.

WebSocket, HTTPS 및 ASGI는 통신 프로토콜 또는 인터페이스 규격이며 별도 오픈소스 제품으로 집계하지 않습니다.

Cloudflare Tunnel 서비스와 오픈소스 클라이언트 cloudflared는 구분합니다.

세부 라이선스 및 추가 저작권 고지는 THIRD_PARTY_NOTICES.md와 각 구성 요소의 LICENSE 파일을 참조합니다.

## 11. 프로젝트 구조

```text
games/
  bomb_friend/       폭탄 친구
  color_hunt/        컬러헌트
  finger_shoot/      손가락 사격
  monster_escape/    좀비 피하기
  red_light/         무궁화 꽃이 피었습니다
  ring_flight/       링 플라이트
  sword_parry/       검 패링
  tilt_ball/         공굴리기

server/
  main.py            서버 및 WebSocket 처리
  match.py           게임 진행 및 점수 관리
  preparation.py     게임 준비 상태 관리
  games/registry.py  게임 등록

web/                 공통 화면 및 브라우저 코드
tests/               자동 테스트
docs/                프로젝트 관련 문서

Dockerfile           게임 서버 이미지 설정
compose.yaml         게임 서버 및 터널 실행 설정
requirements.txt     직접 의존성
requirements-lock.txt 전체 실행 의존성 버전 기록
requirements-dev.txt 개발 및 테스트 의존성
LICENSE              프로젝트 자체 코드 라이선스
THIRD_PARTY_NOTICES.md 외부 구성 요소 고지
```

## 12. 개발 및 테스트

### 개별 게임 테스트 모드

Windows Git Bash 기준:

```bash
PARTY_TEST_MODE=1 docker compose up --build
```

일반 대회 모드로 실행하려면 서버 종료 후 다음 명령어를 사용합니다.

```bash
docker compose up --build
```

### Python 자동 테스트

Windows Git Bash 기준:

```bash
python -m venv .venv
./.venv/Scripts/python.exe -m pip install -r requirements-dev.txt
./.venv/Scripts/python.exe -m pytest -q
```

JavaScript 테스트는 Node.js 설치가 필요할 수 있습니다.

자동 테스트와 실제 스마트폰 센서 및 카메라 테스트는 구분합니다.

### Docker 의존성 확인

```bash
docker compose run --rm --no-deps game python --version
docker compose run --rm --no-deps game python -m pip check
docker compose run --rm --no-deps game python -m pip freeze
```

기존 개발자용 참고 자료는 docs/DEVELOPMENT.md에 보존되어 있습니다.

해당 문서에는 초기 구현 기준 설명이 포함되어 있으므로 최신 소스코드를 우선합니다.

## 13. 프로젝트 제출 및 공유

제출 시 프로젝트 소스코드, 실행 설정, 라이선스 및 외부 구성 요소 고지 파일을 함께 포함합니다.

가상환경, 개인 인증서, 비밀 키, 임시 백업 파일은 제출하지 않습니다.

모든 필수 파일을 Git에 등록하고 커밋한 뒤 다음 명령어로 제출용 ZIP 파일을 생성할 수 있습니다.

```bash
git archive --format=zip --output=Relay-Mini-submit.zip HEAD
```

커밋하지 않은 파일은 위 명령어로 생성한 ZIP에 포함되지 않습니다.

## 14. 라이선스

Copyright (c) 2026 Relay Mini Contributors

프로젝트 기여자가 권리를 보유한 자체 작성 소프트웨어 코드 및 관련 자체 작성 문서는 MIT License에 따라 배포합니다.

외부 라이브러리, 모델, 이미지 및 음원은 각각의 원래 라이선스와 저작권 고지를 유지합니다.

AI 활용 제작 에셋은 별도 고지 대상으로 관리하며 프로젝트 MIT 라이선스를 일괄 적용하지 않습니다.

- [프로젝트 라이선스](LICENSE)
- [오픈소스 활용 내역](docs/OPEN_SOURCE.md)
- [외부 구성 요소 및 저작권 고지](THIRD_PARTY_NOTICES.md)
