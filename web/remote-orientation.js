// Fullscreen orientation lock is optional and initiated only by a phone tap.
function createRemoteOrientation({doc, screenObject, container, button, status}) {
  let target = null, locked = false, ownedFullscreen = false, pending = false;
  let revision = 0, leavingFullscreen = false;
  const orientation = () => screenObject && screenObject.orientation;
  const desired = game => (game === 'tilt_ball' || game === 'sword_parry') ? 'portrait-primary'
    : (game === 'monster_escape' || game === 'bomb_friend' || game === 'ring_flight') ? 'landscape' : null;
  const label = value => value === 'portrait-primary' ? '세로' : '가로';
  function render() {
    container.hidden = !target;
    button.disabled = pending;
    button.textContent = pending ? '화면 방향 확인 중…' : locked ? '🔓 방향 잠금 풀기' : '🔒 화면 방향 잠그기';
    button.setAttribute('aria-pressed', locked ? 'true' : 'false');
  }
  function hint(text) { status.textContent = text; status.setAttribute?.('data-hint', text.endsWith('화면을 권장해요.') ? 'default' : 'feedback'); }
  async function release() {
    const api = orientation();
    if (api && typeof api.unlock === 'function') {
      try { api.unlock(); } catch (_) {}
    }
    locked = false;
    const shouldExit = ownedFullscreen && doc.fullscreenElement === doc.documentElement;
    ownedFullscreen = false;
    if (shouldExit && typeof doc.exitFullscreen === 'function') {
      leavingFullscreen = true;
      try { await doc.exitFullscreen(); } catch (_) {}
      finally { leavingFullscreen = false; }
    }
  }
  async function toggle() {
    if (!target || pending) return;
    pending = true; const current = revision, requested = target; render();
    if (locked) {
      await release(); hint('방향 잠금을 풀었어요. 기기의 자동 회전 설정을 따릅니다.');
      pending = false; render(); return;
    }
    try {
      const api = orientation();
      if (!api || typeof api.lock !== 'function' || typeof api.unlock !== 'function') throw new Error('unsupported');
      if (!doc.fullscreenElement) {
        if (!doc.documentElement || typeof doc.documentElement.requestFullscreen !== 'function') throw new Error('unsupported');
        // Called directly in the click handler: browsers require a user gesture.
        await doc.documentElement.requestFullscreen();
        ownedFullscreen = true;
      }
      if (revision !== current || target !== requested || !doc.fullscreenElement) {
        await release();
        if (target) hint('게임이 바뀌어 잠금이 취소됐어요. 다시 눌러 주세요.');
        return;
      }
      await api.lock(requested);
      if (revision !== current || target !== requested || !doc.fullscreenElement) {
        await release();
        if (target) hint('게임이 바뀌어 잠금이 취소됐어요. 다시 눌러 주세요.');
        return;
      }
      locked = true; hint(label(requested) + ' 화면으로 잠갔어요.');
    } catch (_) {
      await release();
      if (target) hint('이 브라우저에서 잠그지 못했어요. 휴대폰을 ' + label(target) + '로 돌려 주세요.');
    } finally { pending = false; render(); }
  }
  async function adjust(current, requested) {
    try {
      await orientation().lock(requested);
      if (revision !== current || target !== requested || !doc.fullscreenElement) {
        await release();
        if (target) hint('게임이 바뀌어 잠금이 해제됐어요. 다시 눌러 주세요.');
      } else { locked = true; hint(label(requested) + ' 화면으로 잠갔어요.'); }
    } catch (_) {
      await release();
      if (target) hint('자동으로 방향을 바꾸지 못했어요. 휴대폰을 ' + label(target) + '로 돌려 주세요.');
    } finally { pending = false; render(); }
  }
  function setMode(game) {
    const next = desired(game);
    if (target === next) { render(); return; }
    target = next; revision++;
    if (pending) { render(); return; } // In-flight work observes revision and cleans up.
    if (locked && next) {
      pending = true; render(); adjust(revision, next); return;
    }
    if (!next && (locked || ownedFullscreen)) {
      pending = true; render();
      release().finally(() => { pending = false; render(); });
      return;
    }
    hint(next ? label(next) + ' 화면을 권장해요.' : '');
    render();
  }
  doc.addEventListener('fullscreenchange', () => {
    if (!doc.fullscreenElement && !leavingFullscreen && (locked || ownedFullscreen)) {
      revision++;
      const api = orientation();
      if (api && typeof api.unlock === 'function') { try { api.unlock(); } catch (_) {} }
      locked = false; ownedFullscreen = false;
      if (target) hint('전체 화면이 종료되어 방향 잠금이 풀렸어요.');
      render();
    }
  });
  button.addEventListener('click', toggle);
  render();
  return {setMode};
}
