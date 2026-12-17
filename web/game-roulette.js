// Server chooses the winner; this module only presents the draw.
function setupGameRoulette(ws, role) {

  const art = {sword_parry:['⚔','#ffb45e'],bomb_friend:['💣','#ff725d'],ring_flight:['✈','#62baff'],finger_shoot:['◎','#f5bd54'],red_light:['🚦','#f47b89'],color_hunt:['◈','#c18aff'],tilt_ball:['●','#5fe2bd'],monster_escape:['🧟','#a6d86c']};
  const overlay = document.createElement('section');
  overlay.className = 'roulette-overlay'; overlay.hidden = true;
  overlay.innerHTML = '<div class="roulette-shell"><div class="roulette-brand">RELAY <b>MINI</b></div><p class="roulette-round"></p><h2>다음 게임 추첨</h2><div class="roulette-window"><div class="roulette-track"></div><div class="roulette-pointer"></div><div class="roulette-fx" aria-hidden="true"></div></div><p class="roulette-result" aria-live="polite">게임을 선택하고 있어요</p></div>';
  document.body.appendChild(overlay);
  const stage = setupTournamentIntro(ws, role, overlay);
  const track = overlay.querySelector('.roulette-track'), result = overlay.querySelector('.roulette-result');
  const fx = overlay.querySelector('.roulette-fx');
  let frame = 0, generation = 0, audio;
  function revealEffect(id) {
    if (role !== 'host' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const types = {bomb_friend:'blast',ring_flight:'speed',monster_escape:'shadow',tilt_ball:'wave',color_hunt:'confetti',red_light:'signal',finger_shoot:'target',sword_parry:'signal'};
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
  function hide() { generation++; cancelAnimationFrame(frame); overlay.hidden = true; stage.hide(); fx.replaceChildren(); fx.className = 'roulette-fx'; }
  function tick(final) {
    if (role !== 'player' || !audio || audio.state !== 'running') return;
    try { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.type = 'triangle'; o.frequency.setValueAtTime(final ? 880 : 420,t); g.gain.setValueAtTime(.045,t); g.gain.exponentialRampToValueAtTime(.001,t+.09); o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t+.1); if(final){ for(const [i,f] of [523.25,659.25,783.99,1046.5].entries()){const n=audio.createOscillator(),v=audio.createGain(),a=t+i*.065;n.type='triangle';n.frequency.value=f;v.gain.setValueAtTime(.0001,a);v.gain.exponentialRampToValueAtTime(.045,a+.015);v.gain.exponentialRampToValueAtTime(.0001,a+.24);n.connect(v);v.connect(audio.destination);n.start(a);n.stop(a+.25);} }
    } catch (_) {}
  }
  if (role === 'player') document.addEventListener('pointerdown', () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume().catch(()=>{}); } catch (_) {} }, {once:true});
  function show(d) {
    generation++; cancelAnimationFrame(frame); fx.replaceChildren(); fx.className = "roulette-fx"; const run = generation;
    const list = Array.isArray(d.candidates) ? d.candidates : [], winner = list.find(c=>c.id===d.winner);
    if (!winner) return;
    const single = list.length === 1, duration = Math.max(500, Number(d.seconds)*1000 || 7500), spin = single ? 0 : Math.max(0,duration-1800);
    overlay.classList.remove('is-winner'); overlay.style.removeProperty('--winner-accent'); overlay.hidden = false; 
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
    sequence.forEach(c=>{ const card=document.createElement('div'); card.className='roulette-card'; const [symbol,color]=art[c.id]||['✦','#a8baff']; card.style.setProperty('--accent',color); const icon=document.createElement('span'); icon.className='roulette-art'; icon.textContent=symbol; if (c.id !== 'sword_parry' && Object.prototype.hasOwnProperty.call(art,c.id)) { const img=document.createElement('img'); img.alt=''; img.src='/static/roulette-art/'+c.id+'.svg'; img.addEventListener('load',()=>{icon.textContent='';icon.append(img);}); } const name=document.createElement('strong'); name.textContent=c.name; card.append(icon,name); card.style.setProperty('--arrival', `${Math.min(track.children.length,6)*35}ms`); track.append(card); });
    const openingDelay = stage.reveal(Math.min(1100, duration * .30));
    const start=performance.now(); let previous=-1, revealed=false;
    function animate(now) {
      if (run!==generation) return;
      const elapsed=now-start, p=elapsed < openingDelay ? 0 : spin ? Math.min(1,(elapsed-openingDelay)/Math.max(1,spin-openingDelay)) : 1;
      const position=target*(1-Math.pow(1-p,3));
      const first=track.children[0], step=track.children[1] ? track.children[1].offsetLeft-first.offsetLeft : 0;
      track.style.transform=`translateX(${-first.offsetWidth/2-position*step}px)`;
      const index=Math.round(position); if(elapsed>=openingDelay&&index!==previous){tick(false);previous=index;}
      if(elapsed>=openingDelay&&p===1&&!revealed){revealed=true;track.children[target].classList.add('selected');overlay.classList.add('is-winner');overlay.style.setProperty('--winner-accent',art[winner.id]?.[1]||'#ffd37b');result.textContent=winner.name+' · 선택 완료!';tick(true);revealEffect(winner.id);}
      if(elapsed<duration) frame=requestAnimationFrame(animate);
    }
    frame=requestAnimationFrame(animate);
  }
  ws.addEventListener('message', e=>{const m=JSON.parse(e.data);if(m.type==='game_roulette')show(m.data||{});else if(['round_start','return_lobby','match_cancelled','match_error','game_cancelled','match_over'].includes(m.type))hide();});
  ws.addEventListener('close',hide);
  return {hide};
}

// Tournament-only motion graphics; server controls draw.
function setupTournamentIntro(ws, role, overlay) {
  overlay.classList.add('relay-v9');
  const style=document.createElement('style');
  style.textContent = `
.roulette-overlay.relay-v9{background:#f8f3e7;color:#172b59;font-family:system-ui,sans-serif;isolation:isolate}
.relay-v9:before,.relay-v9:after{content:'';position:absolute;z-index:-1;pointer-events:none;width:35vw;height:35vw;transform:rotate(-18deg);border-radius:18%;background:#f9ce50;left:-20vw;top:-19vw}.relay-v9:after{background:#ff796b;left:auto;top:auto;right:-20vw;bottom:-20vw}
.relay-v9 .roulette-shell{width:min(1200px,100vw);padding:24px 0;background:none;border:0;box-shadow:none;border-radius:0}
.relay-v9 .roulette-brand{font-size:clamp(20px,3vw,42px);font-weight:950;letter-spacing:-.065em;color:#254bc7;line-height:1}.relay-v9 .roulette-brand b{color:#ed6657}
.relay-v9 .roulette-round{display:inline-block;background:#254bc7;color:white;padding:6px 18px;border-radius:30px;font-size:clamp(10px,1.3vw,16px);margin:18px 0 0;letter-spacing:.12em}
.relay-v9 .roulette-shell h2{color:#172b59;font-weight:950;letter-spacing:-.05em;margin:5px 0 18px;font-size:clamp(32px,6vw,76px)}
.relay-v9 .roulette-window{height:clamp(140px,29vw,290px);background:#e7eaf5;border-block:3px solid #254bc7;box-shadow:none}
.relay-v9 .roulette-card{background:color-mix(in srgb,var(--accent) 22%,white);border:2px solid #172b59;border-radius:18px;box-shadow:0 5px 0 #172b59;color:#172b59;gap:4px}
.relay-v9 .roulette-card strong,.relay-v9 .roulette-card span{text-shadow:none}.relay-v9 .roulette-art img{filter:drop-shadow(0 4px 2px #172b5920)}
.relay-v9 .roulette-pointer{background:linear-gradient(90deg,#e7eaf5,transparent 25%,transparent 75%,#e7eaf5)}.relay-v9 .roulette-pointer:before{border-top-color:#254bc7}.relay-v9 .roulette-pointer:after{border-bottom-color:#254bc7}
.relay-v9 .roulette-result{color:#254bc7;font-weight:900}.relay-v9.is-winner .roulette-card.selected{border-color:#254bc7;box-shadow:0 0 0 4px #f9ce50,0 6px 0 #254bc7}.relay-v9.is-winner .roulette-shell{box-shadow:none}.relay-v9.is-winner .roulette-result{color:#254bc7}
.relay-v9 .v9-intro[hidden]{display:none!important}.relay-v9 .v9-intro{position:absolute;inset:0;z-index:10;display:grid;place-items:center;overflow:hidden;background:#f8f3e7;pointer-events:none;transition:background .65s,opacity .65s}
.v9-intro .v9-band{position:absolute;inset:-25% -15%;background:#254bc7;transform:skewY(-12deg) translateY(110%);animation:v9-band var(--intro-duration,4s) both}.v9-intro .v9-shape{position:absolute;width:25vw;height:25vw;background:#f9ce50;border-radius:50%;left:-6vw;top:-8vw;animation:v9-pop .65s .35s both}.v9-intro .v9-shape.second{background:#ff796b;left:auto;top:auto;right:-5vw;bottom:-9vw;border-radius:22%;animation-delay:.6s}
.v9-intro .v9-mark{position:relative;display:grid;justify-items:center;line-height:.82;font-weight:1000;letter-spacing:-.085em;font-size:clamp(65px,16vw,220px);color:#fff;transform:rotate(-7deg);text-shadow:5px 6px 0 #172b59;animation:v9-title .65s .55s cubic-bezier(.2,.8,.2,1) both}.v9-mark b{color:#f9ce50}.v9-mark small{margin-top:28px;font-size:clamp(12px,2vw,25px);letter-spacing:.18em;text-shadow:none;color:white}
.relay-v9.v9-wait .roulette-shell{visibility:hidden}.v9-intro.v9-out{background:transparent;opacity:0}.v9-out .v9-band{animation:none;transform:skewY(-12deg) translateY(-120%);transition:transform .65s}.v9-out .v9-mark{animation:none;transform:translateY(-36vh) scale(.25);transition:transform .65s}.v9-out .v9-shape{opacity:0;transition:opacity .3s}
@keyframes v9-band{0%{transform:skewY(-12deg) translateY(110%)}18%,100%{transform:skewY(-12deg) translateY(0)}}@keyframes v9-pop{from{opacity:0;scale:.2}to{opacity:1;scale:1}}@keyframes v9-title{from{opacity:0;transform:rotate(-12deg) scale(.65) translateY(30px)}to{opacity:1;transform:rotate(-7deg) scale(1)}}
@media(prefers-reduced-motion:reduce){.v9-intro *{animation:none!important;transition:none!important}.v9-intro .v9-band{transform:skewY(-12deg)}.relay-v9 .v9-intro{transition:none}}
/* V11: bright opening, navy draw, continuous graphic wipe. */
.roulette-overlay.relay-v9{background:radial-gradient(ellipse at 50% 40%,#30477c,#17254d 65%,#101a36);color:#fff;transition:background .35s}
.relay-v9:before,.relay-v9:after{opacity:.18}
.relay-v9 .roulette-brand{color:#fff}.relay-v9 .roulette-brand b{color:#ffcf60}
.relay-v9 .roulette-round{background:#ffcf60;color:#17254d}
.relay-v9 .roulette-shell h2{color:#fff}.relay-v9 .roulette-window{background:#101a36;border-block-color:#f9ce50}
.relay-v9 .roulette-card{background:color-mix(in srgb,var(--accent) 30%,#fff9ec);border-color:#fff9ec;box-shadow:0 5px 0 #080f24;transition:scale .28s,filter .28s,box-shadow .28s}
.relay-v9 .roulette-pointer{background:linear-gradient(90deg,#101a36,transparent 24%,transparent 76%,#101a36)}.relay-v9 .roulette-pointer:before{border-top-color:#ffcf60}.relay-v9 .roulette-pointer:after{border-bottom-color:#ffcf60}
.relay-v9 .roulette-result,.relay-v9.is-winner .roulette-result{color:#ffdf85}
.relay-v9.is-winner{background:radial-gradient(ellipse at center,color-mix(in srgb,var(--winner-accent,#ffd37b) 30%,#17254d),#101a36 75%)}
.relay-v9.is-winner .roulette-card:not(.selected){filter:brightness(.55) saturate(.65)}
.relay-v9.is-winner .roulette-card.selected{scale:1.06;border-color:#ffcf60;box-shadow:0 0 0 4px #ffcf60,0 0 30px var(--winner-accent)}

/* V11: shared logo movement, no intermediate wipe. */
.relay-v9 .v9-intro.v11-morph{background:transparent;transition:background var(--morph-time) ease;overflow:visible}
.v11-morph .v9-band{animation:none;transform:skewY(-12deg);opacity:0;transition:opacity var(--morph-time) ease}
.v11-morph .v9-shape{animation:none;opacity:0;transition:opacity var(--morph-time) ease}
.v11-morph .v9-mark{animation:none;transform-origin:center;z-index:2}
.v11-morph .v9-mark small{opacity:0;transition:opacity .2s}
.v11-arrive .roulette-brand{animation:v11-brand var(--morph-time) both}
.v11-arrive .roulette-round,.v11-arrive .roulette-shell h2,.v11-arrive .roulette-window,.v11-arrive .roulette-result{animation:v11-rise var(--morph-time) cubic-bezier(.2,.7,.2,1) both}
@keyframes v11-brand{0%,70%{opacity:0}100%{opacity:1}}
@keyframes v11-rise{0%,20%{opacity:0;translate:0 24px}100%{opacity:1;translate:0 0}}

`;
  document.head.appendChild(style);
  const panel=document.createElement('section');
  panel.className='v9-intro';panel.hidden=true;panel.setAttribute('aria-hidden','true');
  panel.innerHTML='<div class="v9-band"></div><div class="v9-shape"></div><div class="v9-shape second"></div><div class="v9-mark">RELAY<b>MINI</b><small>LET THE GAMES BEGIN</small></div>';
  overlay.appendChild(panel);
  let timer, motion, audio, voices = [];
  if (role === 'player') document.addEventListener('pointerdown', () => {
    try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume().catch(()=>{}); } catch (_) {}
  }, {once:true});
  function hide(){clearTimeout(timer);motion?.cancel();motion=null;for(const voice of voices){try{voice.stop();}catch(_){}}voices=[];panel.hidden=true;panel.classList.remove('v9-out','v11-morph');overlay.classList.remove('v9-wait','v10-arrive','v11-arrive');}
  function begin(seconds){hide();overlay.classList.remove('is-winner');overlay.hidden=false;overlay.classList.add('v9-wait');panel.style.setProperty('--intro-duration',`${seconds}s`);panel.hidden=false;sound();}
  function reveal(ms){
    if(panel.hidden)return 0;
    const mark=panel.querySelector('.v9-mark'), brand=overlay.querySelector('.roulette-brand');
    const from=mark.getBoundingClientRect();
    overlay.classList.remove('v9-wait');
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){hide();return 0;}
    const to=brand.getBoundingClientRect();
    ms=Math.min(1100,ms);
    panel.style.setProperty('--morph-time',`${ms}ms`);
    overlay.style.setProperty('--morph-time',`${ms}ms`);
    panel.classList.add('v11-morph');overlay.classList.add('v11-arrive');
    const dx=to.left+to.width/2-from.left-from.width/2,dy=to.top+to.height/2-from.top-from.height/2;
    motion=mark.animate([{transform:'rotate(-7deg) scale(1)',opacity:1},{transform:`translate(${dx}px,${dy}px) rotate(0deg) scale(${Math.min(.35,to.height/from.height)})`,opacity:1,offset:.78},{transform:`translate(${dx}px,${dy}px) rotate(0deg) scale(${Math.min(.35,to.height/from.height)})`,opacity:0}],{duration:ms,easing:'cubic-bezier(.4,0,.2,1)',fill:'both'});
    timer=setTimeout(hide,ms);return ms;
  }
  function sound(){
    if(role !== 'player' || !audio || audio.state !== 'running')return;
    try{const start=audio.currentTime;for(const [offset,freq,length] of [[0,65,.65],[.35,98,.65],[.85,196,.45],[1.12,293.66,.45],[1.4,392,.8],[1.4,493.88,.8],[1.4,587.33,.8],[2.85,98,.8],[3.15,196,.55]]){const o=audio.createOscillator(),g=audio.createGain(),t=start+offset;o.type='triangle';o.frequency.setValueAtTime(freq,t);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.055,t+.04);g.gain.exponentialRampToValueAtTime(.0001,t+length);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+length+.02);voices.push(o);}}catch(_){}
  }
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.type==='tournament_intro')begin(Math.max(1,Number(m.data?.seconds)||4));else if(['round_start','return_lobby','match_cancelled','match_error','game_cancelled','match_over'].includes(m.type))hide();});
  ws.addEventListener('close',hide);
  return {hide,reveal};
}
