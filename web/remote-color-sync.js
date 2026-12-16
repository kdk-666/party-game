// A per-pair, POST-only fallback checks color rounds independently of the WebSocket.
// The socket still carries photos, acknowledgements and results.
function createRemoteColorSync(options) {
  let token = null, epoch = 0, timer = null, activeRequest = null, modeRevision = 0;
  let lastPhase = null, run = null, lastIndex = 0, lastToken = null, runClosed = false;
  const closedTokens = new Set();

  function deliver(event, nextRun, eventToken, adjustment = 0, fromPoll = false) {
    if (!event || typeof event.type !== 'string' || !Number.isSafeInteger(nextRun) || nextRun < 1) return;
    if (run !== null && nextRun < run) return;
    if (nextRun !== run) {
      run = nextRun; lastIndex = 0; lastToken = null; runClosed = false; closedTokens.clear();
    }
    const d = event.data || {};
    if (event.type === 'ch_round' || event.type === 'ch_reveal') {
      const id = d.round_token, index = d.index;
      if (runClosed || typeof id !== 'string' || !id || !Number.isInteger(index) || index < 1 || closedTokens.has(id)) return;
      const seconds = Number.isFinite(d.seconds) ? Math.max(0, d.seconds - adjustment) : 0;
      if (id === lastToken && (event.type === lastPhase || lastPhase === 'ch_round')) {
        if (fromPoll && event.type === lastPhase) options.dispatch({type:'ch_clock', data:{round_token:id, seconds}});
        return;
      }
      if (index < lastIndex || (index === lastIndex && id !== lastToken) || seconds <= 0) return;
      lastIndex = index; lastToken = id; lastPhase = event.type;
      options.dispatch({type:event.type, data:{...d, seconds}});
      return;
    }
    if (event.type === 'ch_round_result' && eventToken) {
      closedTokens.add(eventToken);
      if (lastToken && eventToken !== lastToken) return;
    }
    if (event.type === 'ch_over' || event.type === 'practice_end') runClosed = true;
    options.dispatch(event);
  }

  function stop() {
    epoch++; token = null; clearTimeout(timer); timer = null;
    if (activeRequest) activeRequest.abort();
    activeRequest = null; run = null; lastIndex = 0; lastToken = null; runClosed = false;
    closedTokens.clear();
  }

  async function poll(currentEpoch) {
    if (currentEpoch !== epoch || !token || !options.isOpen()) return;
    if (document.hidden) { timer = setTimeout(() => poll(currentEpoch), 1500); return; }
    const requestToken = token, revision = modeRevision, start = performance.now();
    const controller = new AbortController(); activeRequest = controller;
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(options.base + '/remote-color-state', {
        method:'POST', cache:'no-store', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token:requestToken}), signal:controller.signal,
      });
      if (response.status === 401) { stop(); return; }
      if (!response.ok) return;
      const state = await response.json();
      if (currentEpoch !== epoch || requestToken !== token || revision !== modeRevision || !options.isOpen()) return;
      if (state.game !== 'color_hunt' || typeof state.name !== 'string') return;
      if (options.getMode() !== 'color_hunt') {
        lastIndex = 0; lastToken = null;
        options.setMode('color_hunt', state.name);
      }
      if (state.event) deliver(state.event, state.run, null, Math.max(0, (performance.now() - start) / 1000), true);
    } catch (_) {
      // Normal WebSocket delivery remains available if HTTP is unavailable.
    } finally {
      clearTimeout(timeout);
      if (activeRequest === controller) activeRequest = null;
      if (currentEpoch === epoch && token && options.isOpen()) {
        timer = setTimeout(() => poll(currentEpoch), options.getMode() === 'color_hunt' ? 700 : 1800);
      }
    }
  }

  return {
    start(nextToken) {
      stop();
      if (typeof nextToken !== 'string' || nextToken.length !== 43) return;
      token = nextToken; const currentEpoch = epoch;
      timer = setTimeout(() => poll(currentEpoch), 0);
    },
    stop,
    gameModeReceived(game) {
      modeRevision++;
      if (game !== 'color_hunt') { lastIndex = 0; lastToken = null; }
    },
    onEvent(event, nextRun, eventToken) { deliver(event, nextRun, eventToken); },
  };
}
