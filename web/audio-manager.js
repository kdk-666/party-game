// Shared local audio; each game owns a scope and stops it on exit.
window.PartyAudio = function (base, tracks) {
  const sounds = new Map();
  const active = new Map();
  const paused = new Set();
  let enabled = false;
  // The host is a silent management/display page. Never change player mute preferences.
  const hostSilent = typeof document !== 'undefined' && document.body?.classList?.contains('host-page');
  const muted = {music: false, effects: false};
  try { for (const k of Object.keys(muted)) muted[k] = localStorage.getItem('party-audio-' + k) === '1'; } catch (_) {}
  function get(name) {
    if (hostSilent || !tracks[name] || typeof Howl !== 'function') return null;
    if (!sounds.has(name)) {
      const t = tracks[name];
      sounds.set(name, new Howl({src: [base + t.file], html5: !!t.html5, loop: !!t.loop, volume: t.volume ?? 0.5, mute: muted[t.group]}));
    }
    return sounds.get(name);
  }
  function play(name, volume) {
    if (hostSilent || !enabled || !tracks[name] || muted[tracks[name].group]) return;
    const sound = get(name); if (!sound) return;
    if (tracks[name].loop && active.has(name)) {
      const id = active.get(name);
      if (paused.delete(name)) sound.play(id);
      if (volume !== undefined) sound.volume(volume, id);
      return;
    }
    const id = sound.play();
    if (id == null) return;
    if (volume !== undefined) sound.volume(volume, id);
    if (tracks[name].loop) active.set(name, id);
  }
  // Keep the loop position across short interruptions such as a red signal.
  function pause(name) {
    if (!active.has(name) || paused.has(name)) return;
    sounds.get(name).pause(active.get(name));
    paused.add(name);
  }
  function stop(name) { paused.delete(name); const s = sounds.get(name); if (s) s.stop(); active.delete(name); }
  function fadeOut(name, ms) {
    const s = sounds.get(name), id = active.get(name);
    if (!s || id === undefined) return;
    s.once('fade', () => { if (active.get(name) === id) { s.stop(id); active.delete(name); } }, id);
    s.fade(s.volume(id), 0, ms, id);
  }
  function setMuted(group, value, persist = true) {
    if (hostSilent) return;
    muted[group] = value;
    if (persist) try { localStorage.setItem('party-audio-' + group, value ? '1' : '0'); } catch (_) {}
    for (const [name, s] of sounds) if (tracks[name].group === group) s.mute(value);
  }
  return {enable() { if (hostSilent) return; enabled = true; if (typeof Howler !== 'undefined' && Howler.ctx?.state === 'suspended') Howler.ctx.resume().catch(() => {}); }, preload(name) { get(name); }, play, pause, stop, fadeOut, rate(name, value) { const s = sounds.get(name); if (s && active.has(name)) s.rate(value, active.get(name)); }, stopAll() { for (const name of sounds.keys()) stop(name); }, setMuted, isMuted: group => !!hostSilent || muted[group]};
};
