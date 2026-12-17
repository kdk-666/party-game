// The host only tracks server-confirmed tournament progress. No game renderer or audio.
function setupHostMonitor(ws) {
  const byId = id => document.getElementById(id);
  const round = byId('monitor-round'), phaseLabel = byId('monitor-phase');
  const title = byId('monitor-game-title'), detail = byId('monitor-detail');
  const preparation = byId('monitor-preparation'), readyCount = byId('monitor-ready-count');
  const time = byId('monitor-time'), progress = byId('monitor-ready-progress');
  const rows = byId('monitor-rows'), winnersEl = byId('monitor-winners');
  const scoreTitle = byId('monitor-score-title'), stateHeading = byId('monitor-state-heading');
  let phase = 'lobby', token = null, players = [], ready = new Set();
  let standings = [], lobbyNames = [], deadline = 0, timer = null;

  const names = list => Array.isArray(list) ? list.filter(name => typeof name === 'string') : [];
  function stopTimer() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }
  function setPhase(value, label, message) {
    phase = value;
    phaseLabel.textContent = label;
    detail.textContent = message;
    preparation.hidden = phase !== 'preparing';
    if (phase !== 'preparing') { stopTimer(); token = null; }
  }
  function setRound(data) {
    if (Number.isInteger(data.round) && Number.isInteger(data.total_rounds)) {
      round.textContent = data.round + ' / ' + data.total_rounds + ' 라운드';
    }
  }
  function renderRows() {
    const entries = standings.length ? standings : players.map(name => ({name, score: 0, rank: null, connected: true}));
    rows.replaceChildren();
    stateHeading.textContent = phase === 'preparing' ? '준비 상태' : '참가 상태';
    if (!entries.length) {
      const row = document.createElement('tr'), cell = document.createElement('td');
      cell.colSpan = 4; cell.textContent = '참가자 정보 확인 중';
      row.append(cell); rows.append(row); return;
    }
    for (const entry of entries) {
      const row = document.createElement('tr');
      const state = phase === 'preparing'
        ? (!players.includes(entry.name) ? '이탈' : ready.has(entry.name) ? '준비 완료' : '준비 중')
        : (entry.connected === false ? '이탈' : '참가 중');
      for (const value of [entry.rank == null ? '—' : entry.rank + '위', entry.name, state, String(entry.score) + '점']) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      rows.append(row);
    }
  }
  function tick() {
    const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    time.textContent = remaining ? '남은 준비 시간 ' + remaining + '초' : '시작 대기 중';
    if (!remaining) stopTimer();
  }
  function updatePreparation(data) {
    players = names(data.players);
    ready = new Set(names(data.ready).filter(name => players.includes(name)));
    readyCount.textContent = ready.size + ' / ' + players.length + '명 준비 완료';
    progress.max = Math.max(1, players.length);
    progress.value = ready.size;
    if (Number.isFinite(data.remaining)) {
      stopTimer();
      deadline = Date.now() + Math.max(0, data.remaining) * 1000;
      tick();
      if (deadline > Date.now()) timer = setInterval(tick, 250);
    }
    renderRows();
  }
  function updateStandings(data) {
    if (Array.isArray(data.standings)) standings = data.standings.slice();
    if (phase === 'final') {
      const winners = names(data.winners);
      winnersEl.textContent = winners.length ? (winners.length > 1 ? '공동 우승 · ' : '우승 · ') + winners.join(' · ') : '우승자 없음';
      winnersEl.hidden = false;
    }
    renderRows();
  }
  function reset() {
    setPhase('lobby', '대회 시작 중', '플레이어 화면에서 게임이 진행됩니다.');
    title.textContent = '게임 선택 중';
    round.textContent = '대회 진행';
    scoreTitle.textContent = '누적 점수';
    winnersEl.hidden = true;
    standings = []; players = []; ready = new Set();
    renderRows();
  }
  const gameResults = new Set(['bomb_over', 'ch_over', 'fs_over', 'me_over', 'game_over', 'flight_over', 'sp_over', 'tb_over']);
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data), d = message.data || {};
    switch (message.type) {
      case 'lobby':
        lobbyNames = names(d.players);
        return;
      case 'tournament_intro':
      case 'game_roulette':
        if (phase === 'lobby') players = names(d.players).length ? names(d.players) : lobbyNames.slice();
        setRound(d);
        title.textContent = '게임 선택 중';
        setPhase('selecting', '게임 추첨 중', '다음 게임이 선택되면 준비가 시작됩니다.');
        renderRows();
        return;
      case 'round_start':
        setRound(d);
        title.textContent = d.game_name || '게임';
        setPhase('preparing', '준비 중', '플레이어 화면에서 준비 완료를 기다리고 있습니다.');
        token = d.token;
        updatePreparation(d);
        return;
      case 'preparation_update':
        if (phase === 'preparing' && token === d.token) updatePreparation(d);
        return;
      case 'practice_end':
        if (phase === 'preparing') {
          setPhase('starting', '시작 대기 중', '연습이 끝났습니다.');
          renderRows();
        }
        return;
      case 'countdown':
        setPhase('playing', '게임 진행 중', '플레이어 화면에서 게임이 진행됩니다.');
        renderRows();
        return;
      case 'round_result':
        setRound(d);
        title.textContent = d.game_name || title.textContent;
        setPhase('result', '라운드 종료', '점수가 집계되었습니다.');
        updateStandings(d);
        return;
      case 'match_over':
        title.textContent = '대회 종료';
        setPhase('final', '최종 결과', '잠시 후 자동으로 대기실로 돌아갑니다.');
        scoreTitle.textContent = '최종 점수';
        updateStandings(d);
        return;
      case 'match_standings_update':
        if (phase !== 'lobby') updateStandings(d);
        return;
      case 'match_cancelled':
      case 'game_cancelled':
      case 'match_error':
        setPhase('error', '대회 중단', d.message || '대회가 중단되었습니다. 대기실로 돌아갈 수 있습니다.');
        renderRows();
        return;
      case 'return_lobby':
        reset();
        return;
      default:
        if (phase === 'playing' && gameResults.has(message.type)) {
          setPhase('result', '게임 종료', '서버의 점수 집계를 기다리고 있습니다.');
          renderRows();
        }
    }
  });
  ws.addEventListener('close', () => {
    if (phase !== 'lobby') setPhase('error', '서버 연결 끊김', '페이지를 새로고침해 주세요.');
  });
  byId('host-back').addEventListener('click', reset);
  reset();
}
