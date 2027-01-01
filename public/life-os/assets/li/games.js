// Three short brain games: Echo, Clash, Last Stand. Each tracks skill at that game and nothing more.
(() => {
'use strict';
const CSS = `
.gx{position:relative;touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;font-variant-numeric:tabular-nums;scroll-margin:16px 0;outline:none;container-type:inline-size}
.gx *{box-sizing:border-box}.gx p,.gx h3{margin:0}.gx svg{display:block;overflow:visible}
.gx-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.gx .gx-b{min-height:52px;padding:6px 14px;border:1px solid var(--line,rgba(255,255,255,.16));border-top-color:rgba(255,255,255,.3);border-radius:18px;background:rgba(255,255,255,.08);color:#fff;font:inherit;font-size:18px;cursor:pointer;touch-action:manipulation;transition:background .15s,border-color .15s,transform .12s,opacity .15s}
@media(hover:hover){.gx .gx-b.gx-b:hover{background:rgba(255,255,255,.16)}}
@media(hover:none){.gx .gx-b.gx-b:hover{background:rgba(255,255,255,.08)}}
.gx .gx-b:active{transform:scale(.97)}.gx .gx-b:focus-visible{outline:2px solid var(--acc,#ffb26b);outline-offset:2px}
.gx .gx-go.gx-go.gx-go{background:#fff;border-color:#fff;color:#120c14;font-size:16px;font-weight:500;min-height:46px;padding:0 24px;border-radius:14px}
.gx .gx-b.gx-yes.gx-yes.gx-yes{border-color:var(--acc);background:rgba(var(--glow),.3)}.gx .gx-b.gx-no.gx-no.gx-no{border:1px dashed #fff;background:rgba(255,255,255,.04)}.gx .gx-off{opacity:.45}
.gx-in{display:grid;gap:12px;justify-items:start}.gx-in h3{font-size:27px;font-weight:300;letter-spacing:-.015em;line-height:1.2}.gx-in p{color:var(--soft);font-size:16px;line-height:1.5;max-width:52ch;text-wrap:pretty}.gx-in .gx-sm{font-size:14px}
.gx-art{width:100%;height:136px;display:flex;align-items:center;justify-content:center;gap:12px;border-radius:20px;border:1px solid rgba(255,255,255,.1);background:radial-gradient(60% 90% at 50% 100%,rgba(var(--glow),.2),transparent),rgba(0,0,0,.2);overflow:hidden}
.gx-row{display:flex;align-items:center;gap:14px}.gx-hud{display:flex;justify-content:space-between;align-items:baseline;gap:12px;min-height:28px;font-size:14px;color:var(--soft)}.gx-hud b{font-size:22px;font-weight:300;color:#fff;letter-spacing:-.01em}
.gx-say{min-height:22px;font-size:15px;line-height:22px;text-align:center;color:var(--soft)}
.gx-bar{height:5px;border-radius:9px;background:rgba(255,255,255,.17);overflow:hidden}.gx-bar i{display:block;height:100%;border-radius:9px;background:var(--acc);transform-origin:0 50%}
.gx kbd{font:inherit;font-size:12px;line-height:18px;min-width:20px;padding:0 5px;border:1px solid rgba(255,255,255,.26);border-radius:6px;color:var(--soft);display:inline-block;text-align:center}
@media(hover:none){.gx kbd,.gx .gx-keys{display:none}}
.gx-pause{position:absolute;inset:-4px;z-index:5;display:grid;place-content:center;justify-items:center;gap:14px;border-radius:20px;background:color-mix(in srgb,var(--bg,#120a13) 94%,#fff);font-size:27px;font-weight:300}
.gx-play{display:grid;gap:12px}
@media(max-width:1239px){.gx{scroll-margin-bottom:104px}}
/* echo */
.gx-grid{position:relative;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;width:min(100%,312px);margin:2px auto}
.gx-cell{position:relative;aspect-ratio:1;border-radius:20px;border:1px solid rgba(255,255,255,.12);border-top-color:rgba(255,255,255,.24);background:rgba(0,0,0,.2)}
.gx-cell::before,.gx-cell::after{content:"";position:absolute;inset:0;border-radius:inherit;opacity:0}
.gx-cell::before{background:radial-gradient(circle at 50% 42%,#fff,var(--acc) 46%,color-mix(in srgb,var(--acc) 70%,var(--bg)));box-shadow:0 0 34px rgba(var(--glow),.5);transition:opacity .22s}.gx-cell::after{border:1.5px solid var(--acc)}
.gx-cell.gx-on::before{opacity:1;transition:opacity .06s}.gx-cell.gx-on::after{animation:gx-ring .9s ease-out}
@keyframes gx-ring{0%{opacity:.85;transform:none}100%{opacity:0;transform:scale(1.42)}}
.gx-card{position:absolute;inset:-4px;z-index:2;display:grid;place-content:center;justify-items:center;text-align:center;gap:12px;padding:20px;border-radius:24px}.gx-grid:has(.gx-card) .gx-cell{opacity:.16}.gx-cell{transition:opacity .25s}.gx-card{text-shadow:0 1px 12px var(--bg)}.gx-card b{font-size:40px;font-weight:300;letter-spacing:-.02em;line-height:1.1}.gx-card span{color:var(--soft);font-size:16px;line-height:1.45;max-width:24ch}
.gx-dots{display:flex;gap:8px}.gx-dots i{width:16px;height:16px;border-radius:5px;border:1px solid rgba(255,255,255,.35)}.gx-dots i.gx-on{background:var(--acc);border-color:var(--acc)}
.gx .gx-tap{width:min(100%,312px);min-height:76px;margin:0 auto;font-size:21px;font-weight:300;display:flex;align-items:center;justify-content:center;gap:10px}
/* clash */
.gx-rule{display:flex;align-items:center;justify-content:center;gap:9px;font-size:19px;font-weight:300}.gx-rule b{font-weight:500;padding:3px 14px 4px;border-radius:12px;background:var(--acc);color:#120c14}
.gx-sig{position:relative;height:210px;display:grid;place-items:center;border-radius:22px;background:radial-gradient(50% 60% at 50% 50%,rgba(var(--glow),.17),transparent)}.gx-sig svg{width:194px;height:194px}.gx-sig strong{position:absolute;inset:0;display:grid;place-items:center;font-size:36px;font-weight:600;letter-spacing:.13em;text-indent:.13em;text-shadow:0 0 5px var(--bg),0 1px 14px var(--bg),0 0 22px var(--bg)}
.gx-shape{fill:color-mix(in srgb,var(--acc) 34%,transparent);stroke:var(--acc);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
.gx-three{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.gx .gx-three .gx-b{height:88px;display:grid;place-content:center;justify-items:center;gap:6px;padding:4px;font-size:21px;font-weight:300}.gx-three svg{width:38px;height:38px}.gx-three .gx-shape{fill:none;stroke:#fff;stroke-width:5}
.gx-pop{animation:gx-pop .16s ease-out}@keyframes gx-pop{from{transform:scale(.92);opacity:.3}}
/* last stand */
.gx-stage{position:relative;height:216px;border-radius:22px;overflow:hidden;border:1px solid rgba(255,255,255,.12);background:radial-gradient(46% 60% at 72% 62%,rgba(var(--glow),.26),transparent 72%),linear-gradient(rgba(0,0,0,.12),rgba(0,0,0,.46))}
.gx-land{position:absolute;left:0;bottom:0;width:100%;height:58px}.gx-land path{fill:color-mix(in srgb,var(--bg) 88%,#000)}.gx-land .gx-far{opacity:.5}
.gx-hero{position:absolute;left:5%;bottom:16px;width:102px;height:116px}.gx-foe{position:absolute;right:6%;bottom:18px;width:148px;height:148px}.gx-foe svg,.gx-hero svg{width:100%;height:100%}.gx-foe.gx-boss{width:172px;height:172px;bottom:14px;right:4%}
.gx-body{fill:url(#gx-gb);stroke:color-mix(in srgb,var(--acc) 62%,transparent);stroke-width:1.3;stroke-linejoin:round}.gx-dim{fill:color-mix(in srgb,var(--acc) 26%,var(--bg));stroke:color-mix(in srgb,var(--acc) 48%,transparent);stroke-width:1.1;stroke-linejoin:round}.gx-lite{fill:var(--acc)}.gx-hot{fill:#fff;filter:drop-shadow(0 0 5px rgba(var(--glow),1)) drop-shadow(0 0 2px var(--acc))}.gx-thin{fill:none;stroke:var(--acc);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;opacity:.75}.gx-ink{fill:var(--bg)}
.gx-idle{animation:gx-idle 3.4s ease-in-out infinite;transform-origin:50% 100%}@keyframes gx-idle{50%{transform:translateY(-5px)}}
.gx-scarf{animation:gx-scarf 2.6s ease-in-out infinite;transform-origin:52px 44px}@keyframes gx-scarf{50%{transform:rotate(-5deg)}}
.gx-foe.gx-enter{animation:gx-enter .6s ease-out both}@keyframes gx-enter{from{opacity:0;transform:translateX(34px)}}
.gx-foe.gx-struck{animation:gx-struck .32s ease-out}@keyframes gx-struck{25%{transform:translateX(12px) rotate(2deg);filter:brightness(1.7)}60%{transform:translateX(-4px)}}
.gx-foe.gx-strike{animation:gx-strike .42s ease-in}@keyframes gx-strike{45%{transform:translateX(-46px) scale(1.07)}}
.gx-foe.gx-dead{animation:gx-dead .75s ease-in both}@keyframes gx-dead{to{opacity:0;transform:translateY(-14px) scale(1.05);filter:blur(7px) brightness(1.5)}}
.gx-hero.gx-lunge{animation:gx-lunge .36s ease-out}@keyframes gx-lunge{35%{transform:translateX(64px) rotate(5deg)}}
.gx-hero.gx-hurt{animation:gx-hurt .45s ease-out}@keyframes gx-hurt{30%{transform:translateX(-14px) rotate(-6deg);opacity:.55}}.gx-hero.gx-fall{transform:rotate(-78deg) translate(-34px,14px);opacity:.55;transition:transform .7s ease-in,opacity .7s}
.gx-cut{position:absolute;right:3%;bottom:18px;width:176px;height:150px;opacity:0;pointer-events:none}.gx-cut path{fill:#fff;filter:drop-shadow(0 0 8px var(--acc))}.gx-cut.gx-go1{animation:gx-cut .34s ease-out}@keyframes gx-cut{0%{opacity:0;clip-path:inset(0 0 100% 0)}35%{opacity:.95;clip-path:inset(0)}100%{opacity:0;clip-path:inset(60% 0 0 0)}}
.gx-num{position:absolute;right:23%;top:58px;font-size:30px;font-weight:500;opacity:0;pointer-events:none;text-shadow:0 2px 12px var(--bg);white-space:nowrap}.gx-num small{font-size:15px;color:#fff;margin-left:6px}.gx-num.gx-go1{animation:gx-num .8s ease-out}@keyframes gx-num{0%{opacity:0;transform:translateY(12px)}18%,60%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-16px)}}
.gx-dust i{position:absolute;right:calc(6% + 74px);bottom:80px;width:5px;height:5px;border-radius:9px;background:var(--acc);animation:gx-dust 1s ease-out both}@keyframes gx-dust{to{opacity:0;transform:translate(var(--gx),var(--gy)) scale(.3)}}
.gx-top{position:absolute;inset:12px 14px auto;display:flex;justify-content:space-between;gap:16px;font-size:14px;color:#fff;text-shadow:0 1px 8px var(--bg)}.gx-top>div{display:grid;gap:6px;align-content:start}.gx-top>div+div{width:132px;text-align:right}.gx-pips{display:flex;gap:5px}.gx-pips i{width:13px;height:13px;rotate:45deg;scale:.8;border-radius:3px;border:1.5px solid rgba(255,255,255,.5)}.gx-pips i.gx-on{background:#fff;border-color:#fff}.gx-pips i.gx-ward{background:none;border-color:var(--acc);box-shadow:0 0 8px rgba(var(--glow),.9)}
.gx-hp i{transition:transform .25s}.gx-chg{position:absolute;left:14px;bottom:11px;display:flex;gap:4px}.gx-chg i{width:14px;height:4px;border-radius:9px;background:rgba(255,255,255,.22)}.gx-chg i.gx-on{background:var(--acc)}
.gx-wave{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;text-align:center;gap:2px;font-size:32px;font-weight:300;letter-spacing:-.02em;background:color-mix(in srgb,var(--bg) 58%,transparent);text-shadow:0 2px 18px var(--bg)}
.gx-q{height:62px;display:grid;place-items:center;font-size:44px;font-weight:300;letter-spacing:-.02em;white-space:nowrap}
.gx-four{display:grid;grid-template-columns:1fr 1fr;gap:10px}.gx .gx-four .gx-b{position:relative;height:64px;font-size:26px;font-weight:300}.gx-four kbd{position:absolute;left:12px;top:50%;translate:0 -50%}.gx-four em{position:absolute;right:16px;font-style:normal;font-size:18px;top:50%;translate:0 -50%}
.gx-area{display:grid;gap:10px;height:210px;align-content:start}.gx-boons{display:grid;gap:10px;height:210px;align-content:start}.gx-boons p{height:28px;font-size:17px;text-align:center}.gx .gx-boons .gx-b{display:flex;align-items:center;gap:14px;height:81px;text-align:left;font-size:17px}.gx-boons span{flex:1}.gx-boons small{display:block;font-size:14px;color:var(--soft)}.gx-boons svg{width:30px;height:30px;flex:none}
.gx-calm *,.gx-calm *::before,.gx-calm *::after,.gx-calm{animation:none!important;transition:none!important}.gx-calm .gx-num.gx-go1{opacity:1}.gx-calm .gx-b:active{transform:none}.gx-calm .gx-foe.gx-dead{opacity:0}
@container (max-width:350px){.gx-q{font-size:38px}.gx-foe{width:128px;height:128px}.gx-hero{width:86px;height:98px}.gx-foe.gx-boss{width:150px;height:150px}}
`;
const css = () => { if (document.querySelector('style[data-gx]')) return; const s = document.createElement('style'); s.setAttribute('data-gx', ''); s.textContent = CSS; document.head.append(s); };
const R = (a, b) => a + Math.floor(Math.random() * (b - a + 1)), pick = a => a[R(0, a.length - 1)];
const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = R(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const med = a => { a = [...a].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const secs = ms => (ms / 1000).toFixed(1) + ' s', many = (n, w, p) => `${n} ${n === 1 ? w : p || w + 's'}`;

// One run of a game. Owns every timer, frame and listener, so stop() can end them all at once.
function run(root, api, G) {
  css();
  let dead = false, paused = false, playing = false, down = -1e9, keys = null, resume = null;
  const timers = new Set(), frames = new Set(), offs = [];
  const box = document.createElement('div'); box.className = 'gx' + (api.reduced ? ' gx-calm' : ''); box.tabIndex = -1; box.setAttribute('role', 'group'); box.setAttribute('aria-label', G.name);
  root.replaceChildren(box);
  const on = (t, e, f, o) => { t.addEventListener(e, f, o); offs.push(() => t.removeEventListener(e, f, o)); };
  const clear = () => { timers.forEach(clearTimeout); timers.clear(); frames.forEach(cancelAnimationFrame); frames.clear(); };
  const stop = () => { if (dead) return; dead = true; clear(); offs.splice(0).forEach(f => f()); };
  const g = {
    box, reduced: !!api.reduced, best: Number.isFinite(api.best) ? api.best : null, $: s => box.querySelector(s), $$: s => [...box.querySelectorAll(s)],
    after(ms, f) { if (dead || paused) return; const t = setTimeout(() => { timers.delete(t); f(); }, ms); timers.add(t); return t; },
    cancel(t) { clearTimeout(t); timers.delete(t); },
    // calls f every frame until it returns false
    loop(f) { const step = () => { let id; id = requestAnimationFrame(() => { frames.delete(id); if (f(performance.now()) !== false && !dead && !paused) step(); }); frames.add(id); }; if (!dead && !paused) step(); },
    pulse(el, c, ms) { if (!el) return; el.classList.remove(c); void el.getBoundingClientRect(); el.classList.add(c); this.after(ms, () => el.classList.remove(c)); },
    keys(f) { keys = f; }, resume(f) { resume = f; }, say(t) { const s = this.$('.gx-say'); if (s) s.textContent = t; },
    press: null,
    end(r) { if (dead) return; stop(); api.done({ score: Math.max(0, Math.round(r.score)), detail: r.detail }); }
  };
  const act = b => { if (dead) return; if (b.dataset.gx === 'start') return begin(); if (b.dataset.gx === 'on') return unpause(); if (!paused && g.press) g.press(b); };
  on(box, 'pointerdown', e => { if (!e.isPrimary || e.button > 0) return; const b = e.target.closest('.gx-b'); if (!b) return; e.preventDefault(); down = performance.now(); act(b); });
  // keyboard and screen reader presses arrive as a click with no pointer before it
  on(box, 'click', e => { const b = e.target.closest('.gx-b'); if (b && performance.now() - down > 900) act(b); });
  const mine = e => { const t = e.target; if (e.ctrlKey || e.metaKey || e.altKey || t.closest?.('input,textarea,select,[contenteditable]')) return false; return !((e.key === ' ' || e.key === 'Enter') && !box.contains(t) && t.closest?.('button,a,summary')); };
  on(document, 'keydown', e => {
    if (!mine(e)) return; down = -1e9; if (!playing) return;
    const b = e.target.closest?.('.gx-b'), press = e.key === ' ' || e.key === 'Enter';
    if (!paused && keys && keys(e.key, e.repeat, b)) return e.preventDefault();
    if (e.key.startsWith('Arrow') || (e.key === ' ' && !b) || (b && press && e.repeat)) e.preventDefault();
  });
  on(document, 'visibilitychange', () => { if (document.hidden && playing && !paused && !dead) pause(); });
  const pause = () => { paused = true; clear(); const p = document.createElement('div'); p.className = 'gx-pause'; p.innerHTML = 'Paused<button class="gx-b gx-go" data-gx="on">Keep going</button>'; box.append(p); g.$('.gx-play')?.setAttribute('inert', ''); p.querySelector('button').focus({ preventScroll: true }); };
  const unpause = () => { g.$('.gx-pause')?.remove(); g.$('.gx-play')?.removeAttribute('inert'); paused = false; box.focus({ preventScroll: true }); resume?.(); };
  const begin = () => { if (playing) return; playing = true; box.innerHTML = '<div class="gx-play"></div>'; G.play(g); box.focus({ preventScroll: true }); box.scrollIntoView?.({ block: 'nearest' }); };
  box.innerHTML = `<div class="gx-in"><div class="gx-art" aria-hidden="true">${G.art()}</div><h3>${G.name}</h3><p>${G.how}</p><div class="gx-row"><button class="gx-b gx-go" data-gx="start">Start</button>${g.best != null ? `<p class="gx-sm">Best: ${g.best} ${G.unit}</p>` : ''}</div><p class="gx-sm gx-keys">${G.keys}</p></div>`;
  g.$('.gx-go').focus({ preventScroll: true });
  return stop;
}

// ---------- Echo ----------
const dots = n => `<div class="gx-dots" aria-hidden="true">${[...Array(n + 1)].map((_, i) => `<i class="${i % n ? '' : 'gx-on'}"></i>`).join('')}</div>`;
const BACK = [, 'Tap when the same spot lights twice in a row.', 'Tap when it matches the spot from two ago.', 'Tap when it matches the spot from three ago.', 'Tap when it matches the spot from four ago.'];
const Echo = {
  id: 'echo', name: 'Echo', unit: 'points', secs: 85, line: 'Lights move around a grid. Catch the moment one repeats, further and further back.',
  how: 'Watch the lights. Tap when one lands where it was a set number of steps ago.', keys: 'Space or Enter works too.',
  art: () => `<div class="gx-grid" style="width:104px;gap:6px">${[...Array(9)].map((_, i) => `<i class="gx-cell${i === 5 ? ' gx-on' : ''}" style="border-radius:9px${i === 0 ? ';border-color:var(--acc)' : ''}"></i>`).join('')}</div>`,
  play(g) {
    const ROUNDS = 4, SCORED = 8, TARGETS = 3, STEP = 1800, LIT = 650;
    let round = 0, n = 1, pts = 0, caught = 0, wrong = 0, top = 0, seq, i, tapped, r;
    g.$('.gx-play').innerHTML = `<div class="gx-hud"><span class="gx-lv"></span><span><b class="gx-pt">0</b> points</span></div><div class="gx-grid" role="img" aria-label="Three by three grid of lights">${'<i class="gx-cell"></i>'.repeat(9)}</div><p class="gx-say" role="status"></p><button class="gx-b gx-tap">Same spot <kbd>Space</kbd></button>`;
    const C = g.$$('.gx-cell'), T = g.$('.gx-tap');
    const same = () => i >= n && seq[i] === seq[i - n], mark = c => { T.classList.remove('gx-yes', 'gx-no'); if (c) T.classList.add(c); };
    const show = () => g.$('.gx-pt').textContent = Math.max(0, pts + r.p);
    const intro = () => {
      C.forEach(c => c.classList.remove('gx-on')); r = { p: 0, hit: 0, bad: 0 }; i = -1; mark(); T.classList.add('gx-off'); g.$('.gx-card')?.remove(); g.say(''); show();
      const hits = new Set(mix([...Array(SCORED).keys()]).slice(0, TARGETS).map(x => x + n)); seq = [];
      for (let k = 0; k < SCORED + n; k++) seq.push(hits.has(k) ? seq[k - n] : pick([...Array(9).keys()].filter(x => k < n ? !seq.includes(x) : x !== seq[k - n])));
      g.$('.gx-lv').textContent = `Round ${round + 1} of ${ROUNDS}`;
      const c = document.createElement('div'); c.className = 'gx-card'; c.setAttribute('role', 'status'); c.innerHTML = `<b>${n} back</b>${dots(n)}<span>${BACK[n]}</span>`; g.$('.gx-grid').append(c);
      g.after(round ? 2300 : 2700, () => { c.remove(); g.$('.gx-lv').textContent = `Round ${round + 1} of ${ROUNDS}, ${n} back`; step(); });
    };
    const step = () => {
      if (i >= 0 && !tapped && same()) { r.bad++; g.say('Missed one.'); } else if (i >= 0 && !tapped) g.say('');
      if (++i >= seq.length) return close();
      tapped = false; mark(); T.classList.toggle('gx-off', i < n); if (i < n) g.say('Just watch.');
      const c = C[seq[i]]; c.classList.add('gx-on'); g.after(LIT, () => c.classList.remove('gx-on')); g.after(STEP, step);
    };
    const close = () => {
      pts = Math.max(0, pts + r.p); caught += r.hit; wrong += r.bad - (TARGETS - r.hit);
      const ok = r.bad <= 1; if (ok) top = Math.max(top, n);
      mark(); T.classList.add('gx-off'); g.say(ok ? `${n} back cleared.` : r.bad > 2 ? 'Easing off a little.' : 'Same again.');
      if (ok) n = Math.min(4, n + 1); else if (r.bad > 2) n = Math.max(1, n - 1);
      r = { p: 0, hit: 0, bad: 0 }; round++; g.after(900, next);
    };
    const next = () => round < ROUNDS ? intro() : g.end({ score: pts, detail: `${top ? `Cleared ${top} back` : 'No level cleared yet'}. Caught ${caught} of ${ROUNDS * TARGETS} echoes with ${wrong ? many(wrong, 'false alarm') : 'no false alarms'}.` });
    const tap = () => { if (i < n || i >= seq.length || tapped) return; tapped = true; if (same()) { r.p += 10 * n; r.hit++; mark('gx-yes'); g.say(`Caught it. +${10 * n}`); } else { r.p -= 10 * n; r.bad++; mark('gx-no'); g.say('Not that one.'); } show(); };
    g.press = tap; g.keys((k, rep) => { if (k !== ' ' && k !== 'Enter') return; if (!rep) tap(); return true; });
    g.resume(next); intro();
  }
};

// ---------- Clash ----------
const rays = [...Array(12)].map((_, i) => { const a = i * Math.PI / 6, c = Math.cos(a), s = Math.sin(a); return `M${(50 + 35 * c).toFixed(1)} ${(50 + 35 * s).toFixed(1)}L${(50 + 45 * c).toFixed(1)} ${(50 + 45 * s).toFixed(1)}`; }).join('');
const star = [...Array(10)].map((_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 20 : 47; return `${(50 + r * Math.cos(a)).toFixed(1)} ${(53 + r * Math.sin(a)).toFixed(1)}`; }).join('L');
const SHAPE = { Sun: `<circle cx="50" cy="50" r="27"/><path d="${rays}"/>`, Moon: '<path d="M62 8A43 43 0 1 0 92 66A35 35 0 0 1 62 8Z"/>', Star: `<path d="M${star}Z"/>` }, NAMES = Object.keys(SHAPE);
const sig = n => `<svg viewBox="0 0 100 100" class="gx-shape" aria-hidden="true">${SHAPE[n]}</svg>`;
const Clash = {
  id: 'clash', name: 'Clash', unit: 'points', secs: 45, line: 'The picture says one thing, the word says another. Answer the right one, fast.',
  how: 'Tap what the picture shows and ignore the word on it. Halfway through, the rule flips.', keys: '1, 2, 3 or the left, down and right arrows work too.',
  art: () => ['Moon', 'Sun', 'Star'].map((s, i) => `<div class="gx-sig" style="height:104px;width:98px;background:none"><span style="width:84px">${sig(s).replace('<svg', '<svg style="width:84px;height:84px"')}</span><strong style="font-size:17px">${['STAR', 'MOON', 'SUN'][i]}</strong></div>`).join(''),
  play(g) {
    const TOTAL = 45000, LATE = 2600;
    let left = TOTAL, rule = 0, right = 0, wrong = 0, run = 0, best = 0, item, t0, open = false, last = null, flipped = false, gen = 0; const T = { same: [], clash: [] };
    g.$('.gx-play').innerHTML = `<div class="gx-hud"><span class="gx-st">45 seconds</span><span><b class="gx-pt">0</b> points</span></div><div class="gx-bar"><i></i></div><p class="gx-rule" role="status"></p><div class="gx-sig"></div><div class="gx-three">${NAMES.map((n, i) => `<button class="gx-b" data-i="${i}"></button>`).join('')}</div><p class="gx-say" role="status"></p>`;
    const S = g.$('.gx-sig'), B = g.$$('.gx-three .gx-b'), bar = g.$('.gx-bar i');
    // buttons carry the other kind of label, so neither rule can be solved by simple matching
    const setRule = () => { g.$('.gx-rule').innerHTML = rule ? 'Tap the <b>word</b>' : 'Tap the <b>picture</b>'; B.forEach((b, i) => { b.innerHTML = (rule ? sig(NAMES[i]) : NAMES[i]) + `<kbd>${i + 1}</kbd>`; b.setAttribute('aria-label', NAMES[i]); }); };
    const hud = () => { g.$('.gx-pt').textContent = Math.max(0, right - wrong); g.$('.gx-st').textContent = run > 2 ? `${run} in a row` : `${Math.ceil(left / 1000)} seconds`; };
    const clock = () => { const me = ++gen; let at = performance.now(); g.loop(now => { if (me !== gen) return false; left = Math.max(0, left - (now - at)); at = now; bar.style.transform = `scaleX(${left / TOTAL})`; if (run < 3) g.$('.gx-st').textContent = `${Math.ceil(left / 1000)} seconds`; if (left <= 0) { finish(); return false; } if (!flipped && left <= TOTAL / 2 && !open) { flip(); return false; } }); };
    const flip = () => { g.cancel(pend); flipped = true; gen++; rule = 1; open = false; S.innerHTML = '<div class="gx-card"><b>Flip</b><span>Now tap the word you read. The clock is waiting.</span></div>'; B.forEach(b => { b.classList.remove('gx-yes', 'gx-no'); b.classList.add('gx-off'); }); setRule(); g.say(''); g.after(2300, () => { clock(); ask(); }); };
    let late = 0, pend = 0;
    const ask = () => { let p, w; do { p = R(0, 2); w = Math.random() < .3 ? p : (p + R(1, 2)) % 3; } while (last === p * 3 + w); last = p * 3 + w; item = { a: rule ? w : p, same: p === w };
      S.innerHTML = `${sig(NAMES[p])}<strong>${NAMES[w].toUpperCase()}</strong>`; S.setAttribute('aria-label', `Picture of a ${NAMES[p]}, word ${NAMES[w]}`); S.setAttribute('role', 'img'); g.pulse(S.firstChild, 'gx-pop', 170); B.forEach(b => b.classList.remove('gx-yes', 'gx-no', 'gx-off')); g.say(''); open = true; t0 = performance.now(); late = g.after(LATE, () => answer(-1)); };
    const answer = v => { if (!open || (v >= 0 && performance.now() - t0 < 180)) return; open = false; g.cancel(late); const ok = v === item.a, ms = performance.now() - t0;
      if (ok) { right++; run++; best = Math.max(best, run); T[item.same ? 'same' : 'clash'].push(ms); B[v].classList.add('gx-yes'); } else { wrong++; run = 0; if (v >= 0) B[v].classList.add('gx-no'); B[item.a].classList.add('gx-yes'); g.say(v < 0 ? `Too slow. It was ${NAMES[item.a]}.` : `It was ${NAMES[item.a]}.`); }
      hud(); pend = g.after(ok ? 170 : 700, ask); };
    const finish = () => { open = false; gen++; const all = [...T.same, ...T.clash], gap = right > 3 * wrong && T.same.length > 3 && T.clash.length > 3 ? Math.round(med(T.clash) - med(T.same)) : null;
      g.end({ score: right - wrong, detail: `${right} right, ${wrong} wrong${all.length ? `, usually in ${Math.round(med(all))} ms` : ''}.${gap == null ? '' : gap > 15 ? ` Clashing words cost you ${gap} ms.` : ' Clashing words barely slowed you.'}` }); };
    g.press = b => answer(+b.dataset.i);
    g.keys((k, rep) => { const v = { 1: 0, 2: 1, 3: 2, ArrowLeft: 0, ArrowDown: 1, ArrowRight: 2 }[k]; if (v == null) return; if (!rep) answer(v); return true; });
    g.resume(() => { gen++; open = false; if (left <= 0) return finish(); if (!flipped && left <= TOTAL / 2) return flip(); setRule(); clock(); ask(); });
    setRule(); hud(); clock(); ask();
  }
};

// ---------- Last Stand ----------
const both = s => s + `<g transform="matrix(-1 0 0 1 160 0)">${s}</g>`;
const DEFS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="gx-gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,var(--acc) 46%,var(--bg))"/><stop offset=".55" style="stop-color:color-mix(in srgb,var(--acc) 16%,var(--bg))"/><stop offset="1" style="stop-color:var(--bg)"/></linearGradient></defs></svg>';
const FOES = [
  ['Ember Wisp', `<path class="gx-dim" d="M112 60C126 50 124 36 134 26C136 46 146 60 138 80Z"/><path class="gx-body" d="M84 10C90 38 128 56 128 98C128 130 108 150 80 150C52 150 32 130 32 98C32 72 50 62 50 40C60 46 66 54 68 62C76 48 74 28 84 10Z"/><path class="gx-thin" d="M80 68C84 82 104 92 104 112M62 78C54 88 50 98 52 110"/><path class="gx-hot" d="M54 98L74 106C70 114 56 112 54 98ZM106 98L86 106C90 114 104 112 106 98Z"/><path class="gx-ink" d="M66 126L73 122L80 127L87 122L94 126C90 136 70 136 66 126Z"/>`],
  ['Old Cairn', `<path class="gx-dim" d="M8 84L24 70L40 78L38 104L20 112L6 102ZM152 84L136 70L120 78L122 104L140 112L154 102ZM10 122L26 116L36 128L28 144L10 142ZM150 122L134 116L124 128L132 144L150 142Z"/><path class="gx-body" d="M44 118L62 110H100L118 120L124 148H36Z"/><path class="gx-body" d="M40 78L58 62H104L122 80L112 112H50Z"/><path class="gx-body" d="M54 32L70 18H94L108 34L104 60H58Z"/><path class="gx-thin" d="M80 64L74 78L86 88L78 108M62 114L70 126L64 146M100 24L94 34"/><path class="gx-hot" d="M62 40L76 44V48L62 47ZM98 40L84 44V48L98 47Z"/>`],
  ['Night Moth', both(`<path class="gx-dim" d="M76 88C50 92 26 108 22 130C40 146 66 136 78 104Z"/><path class="gx-body" d="M76 78C64 44 34 22 6 26C6 56 22 92 76 94Z"/><path class="gx-thin" d="M74 82C56 62 38 50 18 42M72 88C54 78 36 74 24 68M74 98C58 104 44 114 36 126M77 44C70 30 62 22 50 18"/><circle class="gx-lite" cx="42" cy="54" r="9"/><circle class="gx-ink" cx="42" cy="54" r="4.6"/><circle class="gx-lite" cx="48" cy="118" r="4.5"/>`) + `<path class="gx-body" d="M80 40C92 40 94 54 90 64C96 84 92 118 80 136C68 118 64 84 70 64C66 54 68 40 80 40Z"/><path class="gx-thin" d="M71 84H89M71 98H89M74 112H86"/><path class="gx-hot" d="M71 52L78 56C76 61 71 59 71 52ZM89 52L82 56C84 61 89 59 89 52Z"/>`],
  ['Lantern Eye', `<path class="gx-thin" d="M80 4V22M80 132V146M72 134V152M88 134V152"/><path class="gx-dim" d="M58 22H102L108 34H52ZM58 134H102L106 122H54Z"/><path class="gx-body" d="M54 34H106C132 50 132 106 106 122H54C28 106 28 50 54 34Z"/><path class="gx-thin" d="M37 58H123M34 98H126M42 112H118M46 44H114" style="opacity:.4"/><path class="gx-hot" d="M46 78C58 60 102 60 114 78C102 96 58 96 46 78Z"/><ellipse class="gx-lite" cx="80" cy="78" rx="14" ry="14"/><ellipse class="gx-ink" cx="80" cy="78" rx="4" ry="12"/><path class="gx-dim" d="M34 74C18 76 14 90 4 88C8 104 26 104 36 92ZM126 74C142 76 146 90 156 88C152 104 134 104 124 92Z"/>`],
  ['The Long Shadow', both(`<path class="gx-thin" style="stroke-width:4;opacity:.9" d="M70 40C58 34 50 22 50 4M55 24C46 22 38 14 36 6M62 34C48 38 34 32 26 20"/><path class="gx-dim" d="M58 72C38 78 24 96 20 126L10 130L18 134L12 144L24 138L28 148L34 134C40 116 50 104 62 98Z"/>`) + `<path class="gx-body" d="M80 30C96 30 102 44 100 60C124 74 128 112 138 154L122 146L112 156L98 147L80 158L62 147L48 156L38 146L22 154C32 112 36 74 60 60C58 44 64 30 80 30Z"/><path class="gx-ink" d="M80 38C91 38 94 50 92 60C90 72 84 80 80 84C76 80 70 72 68 60C66 50 69 38 80 38Z"/><path class="gx-hot" d="M70 54L79 60V64L71 61ZM90 54L81 60V64L89 61Z"/><path class="gx-thin" d="M80 92V146M66 88C60 106 54 126 52 144M94 88C100 106 106 126 108 144" style="opacity:.4"/><path class="gx-lite" d="M80 90L86 100L80 110L74 100Z"/>`]
];
const HERO = `<svg viewBox="0 0 110 124" aria-hidden="true"><g class="gx-scarf"><path class="gx-lite" d="M50 42C36 36 22 44 4 36C10 48 20 50 26 51C18 56 12 56 6 60C22 66 40 60 52 50Z"/></g><path class="gx-body" d="M46 44C60 38 70 42 74 50C80 72 84 96 88 120H28C32 92 34 62 46 44Z"/><path class="gx-dim" d="M60 56C64 78 62 100 64 120H50C52 98 52 76 60 56Z"/><path class="gx-body" d="M46 28C46 14 60 8 70 14C78 18 78 32 72 40C64 46 50 44 46 28Z"/><path class="gx-body" d="M44 32C38 22 42 8 54 6C52 2 60 0 66 6C76 4 82 14 78 24C70 16 62 20 56 24C54 30 50 34 44 32Z"/><path class="gx-body" d="M66 62L82 74L88 70L84 82L64 76Z"/><path d="M84 78L108 14L110 26L90 80Z" fill="#fff" opacity=".94"/><path class="gx-lite" d="M78 74L96 82L94 86L76 78Z"/></svg>`;
const LAND = '<svg class="gx-land" viewBox="0 0 400 58" preserveAspectRatio="none" aria-hidden="true"><path class="gx-far" d="M0 26C60 10 110 30 170 20S300 6 400 24V58H0Z"/><path d="M0 40L8 24L13 39L22 30L27 40C90 36 130 40 188 38L194 26L199 38L206 30L211 39C270 42 330 34 372 38L379 22L384 37L392 28L400 40V58H0Z"/></svg>';
const Q = {
  add1: [5, () => { const a = R(3, 9), b = R(2, 9); return [`${a} + ${b}`, a + b]; }], sub1: [5, () => { const b = R(2, 9), c = R(2, 9); return [`${b + c} − ${b}`, c]; }],
  add2: [6.5, () => { const a = R(12, 58), b = R(4, 9); return [`${a} + ${b}`, a + b]; }], sub2: [7, () => { const a = R(21, 60), b = R(4, 9); return [`${a} − ${b}`, a - b]; }],
  mulS: [6, () => { const a = R(2, 5), b = R(3, 9); return [`${a} × ${b}`, a * b, a]; }], mulL: [7, () => { const a = R(4, 9), b = R(6, 9); return [`${a} × ${b}`, a * b, a]; }],
  add22: [8.5, () => { const a = R(14, 58), b = R(13, 39); return [`${a} + ${b}`, a + b]; }], sub22: [9.5, () => { const a = R(41, 95), b = R(13, 34); return [`${a} − ${b}`, a - b]; }],
  div: [7.5, () => { const a = R(3, 9), b = R(4, 9); return [`${a * b} ÷ ${a}`, b]; }], mul12: [10, () => { const a = R(12, 16), b = R(3, 7); return [`${a} × ${b}`, a * b, b]; }],
  two: [10, () => { const a = R(3, 8), b = R(4, 9), c = R(3, 9), s = Math.random() < .5; return [`${a} × ${b} ${s ? '+' : '−'} ${c}`, a * b + (s ? c : -c), a]; }]
};
const LEVELS = [['add1'], ['add1', 'sub1'], ['mulS', 'add2'], ['mulS', 'add2', 'sub2'], ['mulL', 'add2', 'sub2'], ['mulL', 'add22', 'div'], ['div', 'add22', 'mulL'], ['div', 'sub22', 'mulL'], ['two', 'sub22', 'add22'], ['two', 'mul12', 'sub22']];
function question(w) {
  const kind = pick(LEVELS[Math.min(w, LEVELS.length) - 1]), [base, make] = Q[kind], [t, a, m] = make();
  const near = mix(m ? [a + m, a - m, a + 1, a - 1] : [a + 1, a - 1, a + 2, a - 2]), far = a > 20 ? mix([a + 10, a - 10]) : [a + 3, a - 3];
  const o = [a]; for (const x of [far[0], ...near, far[1], a + 4, a + 5]) if (o.length < 4 && x >= 0 && !o.includes(x)) o.push(x);
  return { t, a, o: mix(o), ms: base * 920 * Math.max(.05, .89 ** (w - 1)) };
}
const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="var(--acc)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`;
const BOONS = {
  mend: ['Mend', 'Get two health back', ic('M12 3L20 12L12 21L4 12ZM12 9V15M9 12H15')], edge: ['Sharper edge', 'Every hit does 1 more damage', ic('M4 20L8 16M6 14L10 18M9 15L19 3L21 5L9 17')],
  calm: ['Steady breath', '15% more time on every question', ic('M3 9H14A3 3 0 1 0 11 6M3 13H18A3 3 0 1 1 15 17M3 17H10')], ward: ['Ward', 'Blocks the next hit you take', ic('M12 3L20 6V12C20 17 16 20 12 21.5C8 20 4 17 4 12V6Z')]
};
const Last = {
  id: 'laststand', name: 'Last Stand', unit: 'points', secs: 135, line: 'Hold the hill with quick sums. Every right answer is a sword swing.',
  how: 'Answer before the foe strikes. Fast answers hit twice as hard, and five in a row lands a full strike.', keys: '1 to 4 picks an answer.',
  art: () => DEFS + [2, 4, 0].map(i => `<svg viewBox="0 0 160 160" style="width:${i === 4 ? 122 : 84}px;height:${i === 4 ? 122 : 84}px;flex:none">${FOES[i][1]}</svg>`).join(''),
  play(g) {
    const MAX = 5, FULL = 5;
    let hearts = MAX, wave = 0, foe = null, pts = 0, right = 0, asked = 0, run = 0, best = 0, edge = 0, calm = 1, ward = false, owed = false, q, t0, open = false, gen = 0, order = [], said = false; const T = [];
    g.$('.gx-play').innerHTML = `${DEFS}<div class="gx-hud"><span class="gx-lv">Wave 1</span><span><b class="gx-pt">0</b> <span class="gx-un">points</span></span></div>
<div class="gx-stage">${LAND}<div class="gx-hero"><div class="gx-idle" style="height:100%;animation-duration:4.2s">${HERO}</div></div><div class="gx-foe"></div><div class="gx-cut" aria-hidden="true"><svg viewBox="0 0 176 150"><path d="M160 6C132 70 78 122 10 142C66 108 118 62 160 6Z"/></svg></div><div class="gx-dust" aria-hidden="true"></div><div class="gx-num" aria-hidden="true"></div>
<div class="gx-top"><div><span>You</span><div class="gx-pips" role="img"></div></div><div><span class="gx-fn"></span><div class="gx-bar gx-hp" role="img"><i></i></div></div></div><div class="gx-chg" role="img"></div></div>
<div class="gx-bar gx-tm" aria-hidden="true"><i></i></div><div class="gx-area"><p class="gx-q" aria-live="polite"></p><div class="gx-four">${[1, 2, 3, 4].map(i => `<button class="gx-b" data-i="${i - 1}"><kbd aria-hidden="true">${i}</kbd><span></span><em aria-hidden="true"></em></button>`).join('')}</div></div><p class="gx-say" role="status"></p>`;
    const F = g.$('.gx-foe'), H = g.$('.gx-hero'), area = g.$('.gx-area'), qel = g.$('.gx-q'), B = g.$$('.gx-four .gx-b'), tm = g.$('.gx-tm i'), stage = g.$('.gx-stage');
    const hud = () => {
      g.$('.gx-lv').textContent = `Wave ${Math.max(1, wave)}`; g.$('.gx-pt').textContent = pts; if (g.best && pts > g.best) g.$('.gx-un').textContent = 'points, new best';
      const P = g.$('.gx-pips'); P.innerHTML = [...Array(MAX)].map((_, i) => `<i class="${i < hearts ? 'gx-on' : ''}"></i>`).join('') + (ward ? '<i class="gx-ward"></i>' : ''); P.setAttribute('aria-label', `Health ${hearts} of ${MAX}${ward ? ', ward ready' : ''}`);
      const c = g.$('.gx-chg'); c.innerHTML = [...Array(FULL)].map((_, i) => `<i class="${i < run % FULL ? 'gx-on' : ''}"></i>`).join(''); c.setAttribute('aria-label', `${run % FULL} of ${FULL} toward a full strike`);
      if (foe) { g.$('.gx-fn').textContent = foe.name; g.$('.gx-hp i').style.transform = `scaleX(${Math.max(0, foe.hp) / foe.max})`; g.$('.gx-hp').setAttribute('aria-label', `${foe.name}, ${Math.max(0, foe.hp)} of ${foe.max}`); }
    };
    const blank = () => { qel.textContent = ''; B.forEach(b => { b.className = 'gx-b gx-off'; b.children[1].textContent = ''; b.children[2].textContent = ''; }); tm.style.transform = 'scaleX(1)'; };
    // looks at where things stand and does what comes next, so a pause can always pick up from here
    const next = () => { if (hearts <= 0) return fall(); if (foe && foe.hp > 0) return ask(); if (owed) return choose(); spawn(); };
    const spawn = () => {
      wave++; owed = wave % 2 === 0; const boss = wave % 5 === 0; if (!order.length) order = mix([0, 1, 2, 3]); const k = boss ? 4 : wave === 1 ? (order = order.filter(x => x), 0) : order.pop(), hp = Math.round((4 + wave * 1.1) * (boss ? 1.5 : 1));
      foe = { name: FOES[k][0], hp, max: hp }; F.className = 'gx-foe' + (boss ? ' gx-boss' : ''); F.innerHTML = `<div class="gx-idle" style="height:100%"><svg viewBox="0 0 160 160" aria-hidden="true">${FOES[k][1]}</svg></div>`; g.pulse(F, 'gx-enter', 620);
      g.$('.gx-dust').innerHTML = ''; blank(); hud(); g.$('.gx-wave')?.remove(); const w = document.createElement('div'); w.className = 'gx-wave'; w.innerHTML = `Wave ${wave}`; stage.append(w); g.say(`Wave ${wave}. ${foe.name}.`);
      g.after(1000, () => { g.say(''); next(); });
    };
    const ask = () => {
      g.$('.gx-wave')?.remove(); let n; do n = question(wave); while (q && n.t === q.t); q = n; q.ms *= calm; asked++; qel.textContent = q.t;
      B.forEach((b, i) => { b.className = 'gx-b'; b.children[1].textContent = q.o[i]; b.children[2].textContent = ''; }); open = true; t0 = performance.now(); const me = ++gen;
      g.loop(now => { if (me !== gen) return false; const p = Math.min(1, (now - t0) / q.ms); tm.style.transform = `scaleX(${1 - p})`; if (p >= 1) { answer(-1); return false; } });
    };
    const answer = v => {
      if (!open) return; const ms = performance.now() - t0; if (v >= 0 && ms < 180) return; open = false; gen++; const ok = q.o[v] === q.a, N = g.$('.gx-num');
      B.forEach((b, i) => { if (q.o[i] === q.a) { b.classList.add('gx-yes'); b.children[2].textContent = '✓'; } else if (i === v) { b.classList.add('gx-no'); b.children[2].textContent = '✕'; } else b.classList.add('gx-off'); });
      if (ok) {
        right++; run++; best = Math.max(best, run); T.push(ms); const quick = ms < q.ms * .4, full = run % FULL === 0, dmg = (quick ? 2 : 1) + edge + (full ? 3 : 0);
        foe.hp -= dmg; pts += 10 + Math.round(10 * Math.max(0, 1 - ms / q.ms)); N.innerHTML = `${dmg}<small>${full ? 'Full strike' : quick ? 'Quick' : ''}</small>`; g.pulse(N, 'gx-go1', 800);
        g.pulse(H, 'gx-lunge', 360); g.pulse(g.$('.gx-cut'), 'gx-go1', 340);
        if (foe.hp <= 0) { pts += 10 * wave; F.classList.add('gx-dead'); if (!g.reduced) g.$('.gx-dust').innerHTML = [...Array(14)].map(() => `<i style="--gx:${R(-70, 70)}px;--gy:${R(-110, 20)}px;animation-delay:${R(60, 300)}ms"></i>`).join(''); g.say(`${foe.name} is down.`); }
        else { g.pulse(F, 'gx-struck', 320); g.say(full ? 'Full strike.' : quick ? 'Quick hit.' : 'Hit.'); }
        if (g.best && pts > g.best && !said) { said = true; g.say('New best. Keep going.'); }
        hud(); g.after(foe.hp <= 0 ? 950 : 520, next);
      } else {
        run = 0; const blocked = ward; if (ward) ward = false; else hearts--; g.pulse(F, 'gx-strike', 420); if (!blocked) g.pulse(H, 'gx-hurt', 450);
        g.say(`${v < 0 ? 'Too slow' : 'Missed'}. ${q.t} = ${q.a}.${blocked ? ' Your ward took it.' : ''}`); hud(); g.after(1300, next);
      }
    };
    const choose = () => {
      const o = mix(Object.keys(BOONS).filter(k => (k !== 'mend' || hearts < MAX) && (k !== 'ward' || !ward) && (k !== 'edge' || edge < 2) && (k !== 'calm' || calm < 1.5))).slice(0, 2); if (!o.length) { owed = false; return next(); } g.say(''); g.$('.gx-tm').style.visibility = 'hidden'; area.hidden = true; g.$('.gx-boons')?.remove();
      const d = document.createElement('div'); d.className = 'gx-boons'; d.innerHTML = `<p>Catch your breath. Take one.</p>${o.map((k, i) => `<button class="gx-b" data-boon="${k}">${BOONS[k][2]}<span>${BOONS[k][0]}<small>${BOONS[k][1]}</small></span><kbd aria-hidden="true">${i + 1}</kbd></button>`).join('')}`; area.after(d); area.style.display = 'none';
      if (!g.box.contains(document.activeElement)) g.box.focus({ preventScroll: true });
    };
    const take = k => { if (k === 'mend') hearts = Math.min(MAX, hearts + 2); if (k === 'edge') edge++; if (k === 'calm') calm *= 1.15; if (k === 'ward') ward = true; owed = false; g.$('.gx-tm').style.visibility = ''; g.$('.gx-boons').remove(); area.hidden = false; area.style.display = ''; g.box.focus({ preventScroll: true }); hud(); next(); };
    const fall = () => { H.classList.add('gx-fall'); blank(); qel.textContent = 'You fell'; g.say(`You held for ${many(wave, 'wave')}.`); g.after(1300, () => g.end({ score: pts, detail: `Reached wave ${wave}. ${right} of ${asked} right${T.length ? `, usually in ${secs(med(T))}` : ''}. Longest streak ${best}.` })); };
    g.press = b => b.dataset.boon ? take(b.dataset.boon) : answer(+b.dataset.i);
    g.keys((k, rep) => { if (!/^[1-4]$/.test(k)) return; if (!rep) { const c = g.$$('.gx-boons .gx-b'); if (c.length) { if (c[k - 1]) take(c[k - 1].dataset.boon); } else answer(k - 1); } return true; });
    g.resume(() => { if (open) asked--; open = false; gen++; if (g.$('.gx-boons')) return; next(); });
    next();
  }
};
window.GAMES = [Echo, Clash, Last].map(G => ({ id: G.id, name: G.name, line: G.line, secs: G.secs, unit: G.unit, better: 'high', start: (root, api) => run(root, api || {}, G) }));
})();
