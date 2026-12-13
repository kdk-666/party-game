// Server chooses the winner; this module only presents the draw.
function setupGameRoulette(ws, role) {
  const art = {bomb_friend:['💣','#ff725d'],ring_flight:['✈','#62baff'],finger_shoot:['◎','#f5bd54'],red_light:['🚦','#f47b89'],color_hunt:['◈','#c18aff'],tilt_ball:['●','#5fe2bd'],monster_escape:['🧟','#a6d86c']};
  const overlay = document.createElement('section');
  overlay.className = 'roulette-overlay'; overlay.hidden = true;
  overlay.innerHTML = '<div class="roulette-shell"><div class="roulette-brand">RELAY <b>MINI</b> / GAME SHOW</div><p class="roulette-round"></p><h2>다음 게임 추첨</h2><div class="roulette-window"><div class="roulette-track"></div><div class="roulette-pointer"></div><div class="roulette-fx" aria-hidden="true"></div></div><p class="roulette-result" aria-live="polite">게임을 선택하고 있어요</p></div>';
  document.body.appendChild(overlay);
  const track = overlay.querySelector('.roulette-track'), result = overlay.querySelector('.roulette-result');
  const fx = overlay.querySelector('.roulette-fx');
  let frame = 0, generation = 0, audio;
  function revealEffect(id) {
    if (role !== 'host' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const types = {bomb_friend:'blast',ring_flight:'speed',monster_escape:'shadow',tilt_ball:'wave',color_hunt:'confetti',red_light:'signal',finger_shoot:'target'};
    const type = types[id]; if (!type) return;
    fx.className = 'roulette-fx fx-' + type;
    const count = type === 'confetti' ? 24 : type === 'speed' ? 14 : type === 'blast' ? 12 : 3;
    for (let i=0;i<count;i++) {
      const bit=document.createElement('i');
      bit.style.setProperty('--i',i); bit.style.setProperty('--angle',`${i*360/count}deg`);
      bit.style.setProperty('--hue',i*137.5%360); bit.style.setProperty('--offset',`${(i%7-3)*36}px`);
      fx.append(bit);
    }
  }
  function hide() { generation++; cancelAnimationFrame(frame); overlay.hidden = true; fx.replaceChildren(); fx.className = 'roulette-fx'; }
  function tick(final) {
    if (role !== 'host' || !audio || audio.state !== 'running') return;
    try { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.type = 'triangle'; o.frequency.setValueAtTime(final ? 880 : 420,t); g.gain.setValueAtTime(.045,t); g.gain.exponentialRampToValueAtTime(.001,t+.09); o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t+.1); if(final){ for(const [i,f] of [523.25,659.25,783.99,1046.5].entries()){const n=audio.createOscillator(),v=audio.createGain(),a=t+i*.065;n.type='triangle';n.frequency.value=f;v.gain.setValueAtTime(.0001,a);v.gain.exponentialRampToValueAtTime(.045,a+.015);v.gain.exponentialRampToValueAtTime(.0001,a+.24);n.connect(v);v.connect(audio.destination);n.start(a);n.stop(a+.25);} }
    } catch (_) {}
  }
  if (role === 'host') document.addEventListener('pointerdown', () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume().catch(()=>{}); } catch (_) {} }, {once:true});
  function show(d) {
    hide(); const run = generation;
    const list = Array.isArray(d.candidates) ? d.candidates : [], winner = list.find(c=>c.id===d.winner);
    if (!winner) return;
    const single = list.length === 1, duration = Math.max(500, Number(d.seconds)*1000 || 7500), spin = single ? 0 : Math.max(0,duration-1800);
    overlay.classList.remove('is-winner'); overlay.hidden = false;
    overlay.querySelector('.roulette-round').textContent = `ROUND ${d.round} / ${d.total_rounds}`;
    overlay.querySelector('h2').textContent = d.round === d.total_rounds ? 'FINAL GAME' : d.round === 1 ? 'FIRST GAME' : 'NEXT GAME';
    result.textContent = '다음 게임을 선택하고 있어요'; track.replaceChildren();
    const sequence = single ? [winner] : Array.from({length: list.length*5+3},(_,i)=>list[i%list.length]);
    const target = single ? 0 : sequence.length-3;
    if (!single) {
      const winnerIndex = list.indexOf(winner);
      for (let i = 0; i < sequence.length; i++) {
        sequence[i] = list[((i - target + winnerIndex) % list.length + list.length) % list.length];
      }
    }
    sequence.forEach(c=>{ const card=document.createElement('div'); card.className='roulette-card'; const [symbol,color]=art[c.id]||['✦','#a8baff']; card.style.setProperty('--accent',color); const icon=document.createElement('span'); icon.className='roulette-art'; icon.textContent=symbol; if (Object.prototype.hasOwnProperty.call(art,c.id)) { const img=document.createElement('img'); img.alt=''; img.src='/static/roulette-art/'+c.id+'.svg'; img.addEventListener('load',()=>{icon.textContent='';icon.append(img);}); } const name=document.createElement('strong'); name.textContent=c.name; card.append(icon,name); track.append(card); });
    const start=performance.now(); let previous=-1, revealed=false;
    function animate(now) {
      if (run!==generation) return;
      const elapsed=now-start, p=spin ? Math.min(1,elapsed/spin) : 1;
      const position=target*(1-Math.pow(1-p,3));
      const first=track.children[0], step=track.children[1] ? track.children[1].offsetLeft-first.offsetLeft : 0;
      track.style.transform=`translateX(${-first.offsetWidth/2-position*step}px)`;
      const index=Math.round(position); if(index!==previous){tick(false);previous=index;}
      if(p===1&&!revealed){revealed=true;track.children[target].classList.add('selected');overlay.classList.add('is-winner');overlay.style.setProperty('--winner-accent',art[winner.id]?.[1]||'#ffd37b');result.textContent=winner.name+' · 선택 완료!';tick(true);revealEffect(winner.id);}
      if(elapsed<duration) frame=requestAnimationFrame(animate);
    }
    frame=requestAnimationFrame(animate);
  }
  ws.addEventListener('message', e=>{const m=JSON.parse(e.data);if(m.type==='game_roulette')show(m.data||{});else if(['round_start','return_lobby','match_cancelled','match_error','game_cancelled','match_over'].includes(m.type))hide();});
  ws.addEventListener('close',hide);
}
