function setupColorHuntUI(ws, role, getName) {
  setupColorHunt(ws, role, getName);
}
// 컬러헌트 화면. 호스트(노트북)와 플레이어(폰)가 같은 파일을 쓴다.
// 사용법: setupColorHunt(ws, "host" 또는 "player", () => 내 닉네임)
function setupColorHunt(ws, role, getName) {
  const remotePlayer = role === 'player' && typeof window !== 'undefined' && !!window.REMOTE_CONTROLLER_MODE;
  // 밝은 모드 고정 (CSS와 이중으로 선언해서 브라우저별 강제 다크모드를 막는다)
  if (!document.querySelector('meta[name="color-scheme"]')) {
    const meta = document.createElement("meta");
    meta.name = "color-scheme"; meta.content = "light";
    document.head.appendChild(meta);
  }
  document.documentElement.style.colorScheme = "light";
  let root = document.getElementById("ch-screen");
  if (!root) {
    root = document.createElement("div");
    root.id = "ch-screen";
    root.className = "ch-screen";
    root.hidden = true;
    document.body.appendChild(root);
  }
  if (remotePlayer) root.className = 'ch-screen ch-remote';
  const phone = role === "player" && !remotePlayer;
  // 배경 음악 (공통 PartyAudio, Howler 기반). 플레이어 화면에서만 낸다.
  // BGM: "Happy Clappy Loop" (OwlishMedia, CC0).
  const audio = role === "player" && typeof PartyAudio === "function" ? PartyAudio("/game-assets/color_hunt/audio/", {
    bgm: {file: "bgm.mp3", group: "music", volume: .25, loop: true},
  }) : null;
  if (audio) for (const ev of ["touchend", "pointerup", "click"]) document.addEventListener(ev, () => audio.enable(), {capture: true});
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const rgbCss = (c) => c ? "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")" : "#eee";
  let timerId = null, deadline = 0, submitted = false, photoData = null, round = null, lastPhoneConnected = null;
  let pendingToken = null;

  // 색은 CSS 배경이 아니라 <canvas>(그림)로 그린다. 브라우저의 강제 다크모드는 그림의 색은 바꾸지 않는다.
  function paintColors() {
    root.querySelectorAll("canvas[data-color]").forEach(cv => {
      cv.width = 4; cv.height = 4;
      const g = cv.getContext("2d");
      g.fillStyle = cv.dataset.color; g.fillRect(0, 0, 4, 4);
    });
    root.querySelectorAll("canvas[data-ring]").forEach(cv => {
      cv.width = 200; cv.height = 200;
      const g = cv.getContext("2d");
      g.clearRect(0, 0, 200, 200);
      g.strokeStyle = cv.dataset.ring; g.lineWidth = 10;
      g.beginPath(); g.arc(100, 100, 94, 0, Math.PI * 2); g.stroke();
    });
  }

  function hide() {
    stopCamera(); if (audio) audio.stopAll(); clearInterval(timerId); round = null; pendingToken = null; photoData = null;
    root.classList?.remove?.("ch-practice", "ch-phone-round");
    root.hidden = true; root.innerHTML = ""; root.style.background = "";
  }
  function startTimer(seconds) {
    deadline = Date.now() + seconds * 1000;
    clearInterval(timerId);
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      const el = document.getElementById("ch-time");
      if (el) el.textContent = remaining;
      if (remotePlayer && !submitted && remaining > 0 && lastPhoneConnected !== !!window.remoteControllerConnected) {
        lastPhoneConnected = !!window.remoteControllerConnected;
        setMsg(lastPhoneConnected ? '휴대폰에서 촬영을 기다리고 있어요.' : '휴대폰 연결이 끊겼어요. 연결을 확인해 주세요.');
      }
      if (remaining > 0 && similarityTimer) similarityTimer();
      if (remaining === 0) {
        if (remotePlayer && !submitted) setMsg('촬영 시간이 끝났어요.');
        stopCamera();
        clearInterval(timerId);
        timerId = null;
      }
    };
    tick();
    if (Date.now() < deadline) timerId = setInterval(tick, 250);
  }

  // ---- 카메라: 페이지 안에서 바로 촬영 (앱 전환 없음 -> 연결이 안 끊긴다) ----
  let cameraGranted = false;
  let stream = null, useFile = false, cameraGeneration = 0, similarityTimer = null;

  function stopCamera() {
    similarityTimer = null;
    cameraGeneration += 1; // 대기 중인 카메라 요청도 무효화한다.
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  }
  function fileButton(label) {
    return '<label class="ch-btn" style="display:inline-block">' + label +
      '<input id="ch-file" type="file" accept="image/*" capture="environment" hidden></label>';
  }
  function bindFile() {
    const f = document.getElementById("ch-file");
    const token = round && round.round_token;
    if (f) f.onchange = e => onPick(e, token);
  }
  function setMsg(text) {
    const m = document.getElementById("ch-msg");
    if (m) m.textContent = text;
  }
  function isCurrentRound(token, area) {
    return typeof token === "string" && token.length > 0 && round && !round.reveal && round.round_token === token &&
      !root.hidden && !submitted && ws.readyState === WebSocket.OPEN && Date.now() < deadline &&
      area && document.getElementById("ch-area") === area;
  }
  // 촬영 시작: 기본은 앱 안 카메라, 안 되면 사진 앱 방식으로 바꾼다
  async function startCapture() {
    const area = document.getElementById("ch-area");
    const token = round && round.round_token;
    if (!isCurrentRound(token, area)) {
      if (round && !token) setMsg(window.COLOR_REMOTE_PHONE ? "게임 정보를 확인할 수 없어요. 호스트에게 알려 주세요." : "게임 정보를 확인할 수 없어요. 새로고침해 주세요.");
      return;
    }
    stopCamera();
    const requestGeneration = cameraGeneration;
    const isCurrent = () => requestGeneration === cameraGeneration && isCurrentRound(token, area);
    if (useFile || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      useFile = true;
      area.innerHTML = fileButton("📷 사진 찍기"); bindFile();
      return;
    }
    let requestedStream;
    try {
      requestedStream = await navigator.mediaDevices.getUserMedia(
        {video: {facingMode: {ideal: "environment"}}, audio: false});
    } catch (err) {
      if (!isCurrent()) return;
      useFile = true;
      setMsg("카메라를 직접 켤 수 없어요 (" + err.name + "). 사진 앱으로 찍어 주세요");
      area.innerHTML = fileButton("📷 사진 찍기"); bindFile();
      return;
    }
    if (!isCurrent()) {
      requestedStream.getTracks().forEach(track => track.stop());
      return;
    }
    stream = requestedStream;
    cameraGranted = true;
    area.innerHTML = '<div class="ch-cam"><video id="ch-video" playsinline autoplay muted></video>' +
      '<canvas class="ch-aim" data-ring="' + round.hex + '"></canvas></div><div id="ch-gauge" class="ch-gauge"><span id="ch-similarity">--%</span></div><p id="ch-light" class="ch-note"></p><button id="ch-shot" class="ch-btn">📸 촬영</button>';
    const video = document.getElementById("ch-video");
    video.srcObject = stream;
    const sample = document.createElement("canvas");
    let high = false;
    similarityTimer = () => {
      if (!isCurrent() || !video.videoWidth || !video.videoHeight) return;
      const k = Math.min(1, 240 / Math.max(video.videoWidth, video.videoHeight));
      sample.width = Math.max(1, Math.round(video.videoWidth * k));
      sample.height = Math.max(1, Math.round(video.videoHeight * k));
      const ctx = sample.getContext("2d", {willReadFrequently:true});
      ctx.drawImage(video, 0, 0, sample.width, sample.height);
      const d = Math.max(2, Math.min(Math.floor(sample.width * .28), sample.width, sample.height));
      const pixels = ctx.getImageData(Math.floor((sample.width-d)/2), Math.floor((sample.height-d)/2), d, d).data;
      const rgb = [0,0,0]; let count = 0;
      for (let y=0;y<d;y++) for (let x=0;x<d;x++) {
        if ((x+.5-d/2)**2+(y+.5-d/2)**2 > (d/2)**2) continue;
        for (let i=0;i<3;i++) rgb[i]+=pixels[(y*d+x)*4+i];
        count++;
      }
      const target = round.hex.slice(1).match(/../g).map(v=>parseInt(v,16));
      const lab = rgb => {
        const [r,g,b] = rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
        const f = v=>v>.008856?Math.cbrt(v):7.787*v+16/116;
        const x=f((.4124*r+.3576*g+.1805*b)/.95047), y=f(.2126*r+.7152*g+.0722*b), z=f((.0193*r+.1192*g+.9505*b)/1.08883);
        return [116*y-16,500*(x-y),200*(y-z)];
      };
      const a=lab(target), b=lab(rgb.map(v=>Math.round(v/count)));
      const weight=Math.hypot(a[1],a[2])<12?1:0.3;
      const score=Math.round(Math.max(0,100*(1-Math.hypot(Math.sqrt(weight)*(a[0]-b[0]),a[1]-b[1],a[2]-b[2])/70)));
      const el=document.getElementById("ch-similarity"); if(el) el.textContent=score+"%";
      const gauge=document.getElementById("ch-gauge"); if(gauge) gauge.style.setProperty("--progress",score+"%");
      const light=document.getElementById("ch-light"); if(light) light.textContent=b[0]<18?"조명이 너무 어두워요":"예상 유사도";
      if(score>=90 && !high) { high=true; if(typeof navigator!=="undefined" && navigator.vibrate) navigator.vibrate(60); }
      if(score<85) high=false;
    };
    setMsg("동그라미 안에 물건을 가득 담고 촬영하세요");
    paintColors();
    document.getElementById("ch-shot").onclick = () => {
      if (!isCurrent() || !video.videoWidth) return;
      photoData = canvasToJpeg(video, video.videoWidth, video.videoHeight);
      stopCamera();
      showPreview(token);
    };
  }

  function canvasToJpeg(source, w, h) {
    const k = Math.min(1, 240 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  }

  function showPreview(token) {
    const area = document.getElementById("ch-area");
    if (!isCurrentRound(token, area)) return;
    const image = photoData;
    area.innerHTML = '<img class="ch-preview" src="' + image + '"><br>' +
      '<button id="ch-send" class="ch-btn">보내기</button>' +
      '<button id="ch-retake" class="ch-btn sub">다시 찍기</button>';
    document.getElementById("ch-retake").onclick = () => {
      if (!isCurrentRound(token, area)) return;
      photoData = null; startCapture();
    };
    document.getElementById("ch-send").onclick = () => {
      if (!isCurrentRound(token, area)) {
        if (round && round.round_token === token && document.getElementById("ch-area") === area && Date.now() >= deadline) {
          setMsg("시간이 지나 사진을 보낼 수 없어요.");
        }
        return;
      }
      submitted = true; pendingToken = token;
      try {
        ws.send(JSON.stringify({type: "photo", data: {image, round_token: token}}));
      } catch (err) {
        submitted = false; pendingToken = null;
        setMsg("사진을 보내지 못했어요. 연결 상태를 확인해 주세요.");
        return;
      }
      area.innerHTML = '<p class="ch-big">전송 중...</p>';
      setMsg("서버에서 사진을 확인하고 있어요");
    };
    setMsg("이 사진으로 보낼까요?");
  }

  // 사진을 작게 줄여서(긴 변 240px) JPEG 문자열로 바꾼다
  function shrink(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try { resolve(canvasToJpeg(img, img.width, img.height)); }
        catch (err) { reject(err); }
        finally { URL.revokeObjectURL(img.src); }
      };
      img.onerror = () => { URL.revokeObjectURL(img.src); reject(new Error("이미지를 열 수 없어요")); };
      img.src = URL.createObjectURL(file);
    });
  }

  function showRound(d, reveal = false) {
    stopCamera();
    round = {...d, reveal};
    if (audio && !d.practice) audio.play("bgm"); submitted = false; pendingToken = null; photoData = null; lastPhoneConnected = null;
    root.hidden = false;
    root.classList?.toggle?.("ch-phone-round", phone && !reveal);
    root.classList?.toggle?.("ch-practice", !!d.practice && (remotePlayer || role === "host"));
    const head = '<p class="ch-note">' + (d.practice ? "연습 · 도전 " + d.index : "컬러헌트 " + d.index + " / " + d.total) + ' · 남은 시간 <b id="ch-time"></b>초</p>' +
      '<p class="ch-big">' + esc(d.color_name) + (reveal ? ' 색을 기억하세요!</p>' : ' 색을 찾아라!</p>') +
      (reveal ? '<canvas class="ch-swatch" data-color="' + d.hex + '"></canvas>' : '<div class="ch-swatch ch-hidden-color">기억한 색의 물건을 찾으세요</div><p id="ch-progress" class="ch-note" role="status">제출 0 / ' + (d.participants || []).length + '</p>');
    if (reveal) {
      root.innerHTML = head + '<p class="ch-note">색상 공개 중 · 촬영은 잠시 후 시작됩니다</p>';
      paintColors(); startTimer(d.seconds); return;
    }
    if (role === "host") {
      root.innerHTML = head + '<p class="ch-note">폰으로 이 색과 비슷한 물건을 찍어요</p><div id="ch-who"></div>';
    } else if (remotePlayer) {
      root.innerHTML = head + '<div id="ch-area"><p class="ch-note">휴대폰 카메라로 물건을 찍어 보내세요.</p></div>' +
        '<p id="ch-msg" class="ch-note" role="status">휴대폰에서 촬영을 기다리고 있어요.</p>';
    } else {
      root.innerHTML = head.replace(/<div class="ch-swatch ch-hidden-color">.*?<\/div>/, "") +
        '<div id="ch-area"><button id="ch-cam-btn" class="ch-btn">📷 카메라 켜기</button></div>' +
        '<p id="ch-msg" class="ch-note">물건을 화면 가운데에 크게 담아 주세요</p>';
      document.getElementById("ch-cam-btn").onclick = startCapture;
    }
    paintColors();
    startTimer(d.seconds);
    if (phone && window.COLOR_REMOTE_PHONE && cameraGranted && navigator.mediaDevices?.getUserMedia && !useFile) {
      // Keep the manual button available while permission is pending.
      startCapture();
    }
  }

  async function onPick(e, token) {
    const file = e.target.files[0];
    const area = document.getElementById("ch-area");
    if (!file || !isCurrentRound(token, area)) return;
    const requestGeneration = ++cameraGeneration; // 더 늦게 끝나는 이전 이미지 처리를 무효화한다.
    let image;
    try { image = await shrink(file); }
    catch (err) {
      if (requestGeneration === cameraGeneration && isCurrentRound(token, area)) setMsg(err.message);
      return;
    }
    if (requestGeneration !== cameraGeneration || !isCurrentRound(token, area)) return;
    photoData = image;
    showPreview(token);
  }

  function showResult(d) {
    stopCamera();
    clearInterval(timerId);
    round = null; pendingToken = null; photoData = null;
    const ordered = Object.keys(d.results).sort((a, b) => Number(!!d.results[b].rgb)-Number(!!d.results[a].rgb) || d.results[b].score - d.results[a].score);
    const rows = ordered.map(n => {
      const r = d.results[n];
      return '<div class="ch-row ch-ranked"><strong>' + (r.rgb ? ordered.findIndex(m => d.results[m].rgb && d.results[m].score === r.score)+1 : "–") + '</strong><canvas class="ch-chip" data-color="' + rgbCss(r.rgb) + '"></canvas>' +
        '<span>' + esc(n) + '</span><b>' + (r.rgb ? r.score + "점" : "미제출 0점") + '</b>' +
        (d.practice ? "" : '<span class="ch-note">(합계 ' + d.totals[n] + ')</span>') + '</div>';
    }).join("");
    root.hidden = false;
    root.classList?.remove?.("ch-phone-round");
    root.innerHTML = '<p class="ch-note">' + esc(d.color_name) + ' 결과</p>' +
      '<canvas class="ch-swatch" style="height:90px" data-color="' + d.hex + '"></canvas>' + rows;
    paintColors();
  }

  function showOver(d) {
    if (audio) audio.fadeOut("bgm", 1200);
    stopCamera();
    clearInterval(timerId);
    round = null; pendingToken = null; photoData = null;
    root.hidden = false;
    root.classList?.remove?.("ch-phone-round");
    root.style.background = '#f8f6ff';
    const noSubmissions = new Set(d.not_submitted || []);
    const me = role === "player" ? getName() : null;
    const rows = d.ranking.map((n, i) => {
      const missing = noSubmissions.has(n);
      return '<div class="ch-result-row' + (n === me ? ' is-me' : '') + '">' +
        '<b class="ch-result-rank' + (i === 0 && !missing ? ' is-first' : '') + '">' + (missing ? '미제출' : (i + 1) + '등') + '</b>' +
        '<span class="ch-result-person"><strong>' + esc(n) + (n === me ? ' <small>나</small>' : '') + '</strong>' +
        '<span>' + (missing ? '사진 미제출' : '색상 점수 ' + d.totals[n] + '점') + '</span></span>' +
        '<span class="ch-result-points"><small>대회 ' + d.scores[n] + '점</small><strong>' + d.totals[n] + '점</strong></span></div>';
    }).join("");
    const winner = d.winner === null ? '우승자 없음' : esc(d.winner);
    const message = d.winner === null ? '전원 미제출' : (me && d.winner === me ? '우승!' : '가장 비슷한 색을 찾았어요!');
    root.innerHTML = '<div class="ch-result"><div class="ch-result-card"><div class="ch-result-top"><span>GAME RESULT</span><div class="ch-result-dots"><i></i><i></i><i></i><i></i></div></div>' +
      '<h2>컬러헌트 결과</h2><p class="ch-result-subtitle">세 번의 색 찾기 결과를 확인해요.</p>' +
      '<div class="ch-result-winner"><span class="ch-result-icon">🎨</span><div><span>이번 게임 우승</span><strong>' + winner + '</strong><small>' + message + '</small></div></div>' +
      '<div class="ch-result-rows">' + rows + '</div><p class="ch-result-footer">잠시 후 대회 점수를 집계해요 →</p>' +
      '<button id="ch-close" class="ch-result-dismiss">결과 닫기</button></div></div>';
    document.getElementById("ch-close").onclick = () => {
      hide();
      root.hidden = false; root.style.background = '#f8f6ff';
      root.innerHTML = '<div class="ch-result"><p class="ch-result-subtitle" role="status">점수 집계를 기다리고 있어요.</p></div>';
    };
  }

  // ---- 연결이 끊기면 폰 화면에 이유를 보여준다 (원인 추적용) ----
  if (role === "player") {
    let hiddenAt = null;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        if (typeof window !== 'undefined' && window.COLOR_REMOTE_PHONE && stream) {
          stopCamera();
          const area = document.getElementById('ch-area'), token = round && round.round_token;
          if (isCurrentRound(token, area)) {
            area.innerHTML = '<button id="ch-cam-btn" class="ch-btn">📷 카메라 다시 켜기</button>';
            document.getElementById('ch-cam-btn').onclick = startCapture;
            setMsg('화면이 가려져 카메라를 껐어요. 다시 켜 주세요.');
          }
        }
      }
    });
    ws.addEventListener("close", (e) => {
      stopCamera();
      if (pendingToken) {
        const area = document.getElementById("ch-area");
        if (area) area.innerHTML = '<p class="ch-big">전송 확인 불가</p>';
        setMsg("연결이 끊겨 사진 제출 여부를 확인할 수 없어요.");
        pendingToken = null;
      }
      const bar = document.createElement("div");
      bar.className = "ch-banner";
      const ago = hiddenAt ? Math.round((Date.now() - hiddenAt) / 1000) + "초 전에 화면이 가려짐" : "화면 가려진 적 없음";
      bar.textContent = remotePlayer ? '서버 연결이 끊겼어요. 대회 중에는 호스트에게 알려 주세요.' : "서버 연결이 끊겼어요 (코드 " + e.code + ", " + ago + "). 새로고침해 주세요";
      document.body.appendChild(bar);
    });
  }

  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data), d = msg.data || {};
    if (msg.type === "ch_reveal") showRound(d, true);
    else if (msg.type === "ch_round") showRound(d);
    else if (msg.type === 'ch_clock' && round && d.round_token === round.round_token && Number.isFinite(d.seconds)) {
      // A poll carries a fresh server deadline; never lengthen a running timer.
      deadline = Math.min(deadline, Date.now() + Math.max(0, d.seconds) * 1000);
    }
    else if (msg.type === "ch_submitted" && round && d.round_token === round.round_token) {
      const progress = document.getElementById("ch-progress");
      if(progress) progress.textContent = "제출 " + d.names.length + " / " + (d.participants || round.participants || d.names).length + " · " + d.names.join(", ");
      if (role === "host") {
        const who = document.getElementById("ch-who");
        if (who) who.textContent = "제출: " + d.names.join(", ");
      } else if (remotePlayer && d.names.includes(getName())) {
        submitted = true;
        const area = document.getElementById('ch-area');
        if (area) area.innerHTML = '<p class="ch-big">제출 완료 ✓</p>';
        setMsg('다른 사람을 기다리고 있어요');
      } else if (pendingToken === d.round_token && d.names.includes(getName())) {
        pendingToken = null;
        const area = document.getElementById("ch-area");
        if (area) area.innerHTML = '<p class="ch-big">제출 완료 ✓</p>';
        setMsg("다른 사람을 기다리고 있어요");
      }
    } else if (remotePlayer && msg.type === 'ch_photo_error' && round && d.name === getName() && d.round_token === round.round_token) {
      setMsg('사진을 읽지 못했어요. 휴대폰에서 다시 찍어 주세요.');
    } else if (remotePlayer && msg.type === 'ch_photo_rejected' && round && d.name === getName() && d.round_token === round.round_token) {
      setMsg('시간이 지나 사진을 제출하지 못했어요.');
    } else if (msg.type === "ch_photo_error" && role === "player" && d.name === getName() &&
               round && d.round_token === round.round_token && pendingToken === d.round_token) {
      submitted = false; pendingToken = null; photoData = null;
      const area = document.getElementById("ch-area");
      if (isCurrentRound(d.round_token, area)) {
        setMsg("사진을 읽지 못했어요. 다시 찍어 주세요");
        startCapture();
      } else {
        if (area) area.innerHTML = '<p class="ch-big">제출 실패</p>';
        setMsg("사진을 읽지 못했고 시간이 지나 다시 보낼 수 없어요.");
      }
    } else if (msg.type === "ch_photo_rejected" && role === "player" && d.name === getName() &&
               round && d.round_token === round.round_token && pendingToken === d.round_token) {
      pendingToken = null; photoData = null;
      const area = document.getElementById("ch-area");
      if (area) area.innerHTML = '<p class="ch-big">제출 실패</p>';
      setMsg("시간이 지나 사진을 제출하지 못했어요.");
    }
    else if (msg.type === "ch_round_result") showResult(d);
    else if (msg.type === "ch_over") showOver(d);
    else if (["practice_end", "countdown", "round_start", "round_result", "return_lobby", "match_cancelled", "match_error", "game_cancelled"].includes(msg.type)) hide();
  });
}
