/* 第二章「一人宵夜攤」：一個師傅顧很多事。畫面照 stall-sim.js 的每一格播放。 */
(function () {
  'use strict';
  const A = window.KitchenArt, X = window.StallSim, { INK } = A;
  const ROW = ['#ff8a3c', '#4fb0e8', '#8ad15a', '#f29ac0'];
  const SPEED = [560, 240, 95], JUNK = '#8b93b8', BAD = '#e0261c';

  class StallScene {
    constructor(cv) {
      this.cv = cv; this.c = cv.getContext('2d'); this.speed = 1; this.playing = false; this.t = 0; this.x = null;
      this.mq = window.matchMedia('(prefers-reduced-motion: reduce)'); this.onEnd = this.onBeat = () => {};
      new ResizeObserver(() => this.size()).observe(cv.parentElement);
      requestAnimationFrame((n) => this.frame(n));
    }
    size() {
      const w = this.cv.parentElement.clientWidth || 360; this.phone = w < 600;
      this.W = this.phone ? w : 860; this.H = this.phone ? 440 : 500; const k = w / this.W, d = Math.min(2, window.devicePixelRatio || 1);
      this.cv.width = Math.round(w * d); this.cv.height = Math.round(this.H * k * d); this.cv.style.height = this.H * k + 'px'; this.px = k * d;
    }
    load(lv, res, play) { this.lv = lv; this.res = res; this.t = 0; this.beat = -1; this.playing = !!play; this.ended = false; this.x = null; this.size(); }
    step() { if (this.res && !this.ended) { this.playing = false; this.stepTo = Math.floor(this.t) + 1; } }
    skip() { if (this.res && !this.ended) this.t = this.res.frames.length; }
    get at() { return Math.min(this.res.frames.length - 1, Math.floor(this.t)); }
    frame(n) {
      requestAnimationFrame((m) => this.frame(m));
      const dt = Math.min(60, n - (this.last || n)); this.last = n; this.now = n;
      if (this.cv.hidden || !this.res) return;
      const F = this.res.frames, f = F[this.at], quick = f.kind === 'hang' ? 0.35 : 1;
      if (!this.ended && (this.playing || this.stepTo > this.t)) {
        this.t += dt / (SPEED[this.speed] * quick); if (!this.playing && this.t >= this.stepTo) this.t = this.stepTo;
      }
      if (this.at !== this.beat) { this.beat = this.at; this.onBeat(F[this.at]); }
      if (!this.ended && this.t >= F.length) { this.ended = true; this.playing = false; this.onEnd(); }
      this.draw(dt);
    }
    // 每關站在台上的東西：[x 比例, 畫法]
    spots() {
      const id = this.lv.id;
      if (id === 7) return [0.3, 0.74, 0.74];
      if (id === 8) return [0.15, 0.39, 0.63, 0.87];
      if (id === 9) return [0.19, 0.5, 0.81];
      if (id === 10) return [0.27, 0.73];
      return [0.36, 0.36, 0.36];
    }
    draw(dt) {
      const c = this.c, { W, H, phone: ph } = this, t = this.mq.matches ? 0 : this.now, L = this.lv, F = this.res.frames, f = F[this.at];
      const s = ph ? 1.05 : 1.5, floor = ph ? 232 : 272, top = ph ? 262 : 306;
      c.setTransform(this.px, 0, 0, this.px, 0, 0);
      // 夜市的天空、樓房、燈泡
      c.fillStyle = '#1b2350'; c.fillRect(0, 0, W, H);
      A.circ(c, W - (ph ? 34 : 70), ph ? 34 : 48, ph ? 14 : 22, '#ffe9a8', 0);
      for (let i = 0; i < 9; i++) {
        const x = (i * W) / 9, h = 60 + ((i * 47) % 70); c.fillStyle = i % 2 ? '#26306a' : '#222b60'; c.fillRect(x, floor - 60 - h, W / 9 + 1, h + 60);
        for (let k = 0; k < 6; k++) if ((i * 7 + k * 5) % 4 === 0) { c.fillStyle = '#ffcf5a'; c.fillRect(x + 10 + (k % 2) * (W / 22), floor - 50 - h + ((k / 2) | 0) * 24, 9, 12); }
      }
      c.fillStyle = '#39406f'; c.fillRect(0, floor - 14, W, top - floor + 14);
      c.beginPath(); for (let i = 0; i <= 40; i++) { const x = (i / 40) * W, y = 12 + Math.sin((i / 40) * Math.PI * 4) ** 2 * 14; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.strokeStyle = '#0d1230'; c.lineWidth = 2; c.stroke();
      for (let i = 1; i < 12; i++) { const x = (i / 12) * W, y = 12 + Math.sin((i / 12) * Math.PI * 4) ** 2 * 14; c.fillStyle = 'rgba(255,214,90,.22)'; c.beginPath(); c.arc(x, y + 6, 13, 0, 7); c.fill(); A.circ(c, x, y + 6, 4.5, ['#ffd85a', '#ff8a6a', '#9fe8c0'][i % 3], 1.5); }

      const sp = this.spots(), names = L.rows, cnt = L.id === 7 ? 2 : L.id === 11 ? 1 : sp.length;
      const tw = Math.min(W / (cnt + 0.35), ph ? 120 : 200);
      for (let i = 0; i < cnt; i++) this.station(i, sp[i] * W, floor, s, tw, f, t);
      // 火哥
      const row = f.row >= 0 ? f.row : null, goal = row != null ? sp[row] * W : this.x == null ? sp[0] * W : this.x;
      const nx = row == null && this.x != null ? this.x : Math.max(16 * s, goal - (L.id === 7 && row > 0 ? 40 : L.id === 8 ? 38 : 52) * s);
      if (this.x == null) this.x = nx; const d = nx - this.x; this.x += d * Math.min(1, dt / 70); const moving = Math.abs(d) > 5 && !this.mq.matches;
      const hang = f.kind === 'hang', stuck = f.kind === 'stuck';
      A.person(c, this.x, floor + (ph ? 6 : 10), { who: 'fire', s: s * 0.98, walk: moving ? (t / 260) % 1 : null, dir: d < -5 ? -1 : 1, arms: f.kind === 'work' && !moving ? 'cook' : stuck ? 'up' : null, mood: stuck ? 0.75 : 0, t: hang ? 0 : t });
      const say = f.say || (moving ? null : L.id === 9 && f.act && f.act[2].state === 'block' && row === 1 ? '大叔：然後我跟你說……' : null);
      if (say) A.bubble(c, say, stuck ? W / 2 : this.x, floor - (stuck ? 104 : 72) * s, { W, size: ph ? 13 : 16, bg: stuck || hang || f.kind === 'reset' ? '#ffd2c8' : '#fff' });
      this.chart(top, f);
    }
    station(i, x, y, s, tw, f, t) {
      const c = this.c, L = this.lv, ph = this.phone, id = L.id, a = f.act && f.act[i];
      // 小攤車
      const top = y - 24 * s, bw = tw * 0.5, px = x + (id === 7 && i === 1 ? 0 : 0);
      if (id === 8) {
        const waitT = f.t - X.ORDERS[i].at, here = waitT >= 0, done = a.done != null && a.done <= f.t;
        if (here) A.person(c, x + 22 * s, y - 6 * s, { who: X.ORDERS[i].who, s: s * 0.82, dir: -1, mood: done ? 0 : Math.min(1, waitT / 22), eat: done && Math.floor(t / 220) % 2 === 0, t, seed: i });
      } else if (id === 9 || id === 10) {
        const who = id === 9 ? X.VIP[i].who : ['chop', 'serve'][i], blk = a.state === 'block';
        if (a.state !== 'away') A.person(c, x + 24 * s, y - 6 * s, { who, s: s * 0.82, dir: -1, mood: blk ? 0.8 : 0, arms: blk ? 'bang' : null, t, seed: i });
        a.held.forEach((r, k) => A.bubble(c, '有' + r, x - 6 * s + k * 34 * s, y - 88 * s, { W: this.W, size: ph ? 13 : 16, bg: '#bfe9a6' }));
        if (blk) A.bubble(c, '等' + a.want, x + 28 * s, y - 64 * s, { W: this.W, size: ph ? 13 : 16, bg: '#ffb3a3' });
      } else if (id === 7 && i === 1) {
        const sh = f.ringing ? Math.sin(t / 25) * 3 : 0;
        A.rr(c, x - 24 * s, y - 26 * s, 48 * s, 28 * s, 5); A.fs(c, '#8a5a34');
        A.rr(c, x - 15 * s + sh, y - 44 * s, 30 * s, 18 * s, 6); A.fs(c, '#e0261c'); A.circ(c, x + sh, y - 35 * s, 5 * s, '#fff', 1.5);
        A.line(c, [[x - 17 * s + sh, y - 46 * s], [x + 17 * s + sh, y - 46 * s]], INK, 9 * s); A.line(c, [[x - 16 * s + sh, y - 46 * s], [x + 16 * s + sh, y - 46 * s]], '#e0261c', 6 * s);
        if (f.ringing) A.text(c, '鈴鈴鈴！', x, y - 64 * s, ph ? 18 : 25, '#ffe14d', { sign: 1, halo: INK });
        A.text(c, `接到 ${f.got}　漏接 ${f.missed}`, x, y + (ph ? 17 : 21), ph ? 13 : 16, f.missed ? '#ffb3a3' : '#fff');
        return;
      }
      if (id === 11) {
        const bx = this.W * 0.79, mad = f.limit ? Math.min(1, f.quiet / f.limit) : 0;
        A.person(c, bx, y, { who: 'boss', s, dir: -1, mood: f.kind === 'reset' ? 1 : mad * 0.6, arms: f.kind === 'reset' ? 'up' : null, t });
        A.circ(c, bx, y - 88 * s, 17 * s, '#fff', 2.5);
        if (f.limit) { c.beginPath(); c.moveTo(bx, y - 88 * s); c.arc(bx, y - 88 * s, 14 * s, -Math.PI / 2, -Math.PI / 2 + mad * 6.283); c.closePath(); c.fillStyle = mad > 0.7 ? BAD : '#ffb42e'; c.fill(); }
        A.text(c, f.limit ? `${f.quiet}/${f.limit}` : '沒在看', bx, y - 88 * s, (f.limit ? 11 : 9) * s, INK, { bold: 1 });
      }
      A.rr(c, px - bw / 2 - 14 * s, top, bw, 24 * s, 4); A.fs(c, ROW[i]);
      const k = px - 14 * s, active = f.row === i && (f.kind === 'work');
      if (active) A.flame(c, k, top - 1, t, s * 0.8);
      A.dish(c, { op: 'add', n: L.rows[i] + i }, k, top - 7 * s, { look: a && a.p >= 1 ? 'done' : active || (a ? a.p : f.p) > 0 ? 'cook' : 'raw', s: s * 0.95 });
      const p = a ? a.p : f.p;
      A.rr(c, px - bw / 2 - 14 * s, y + 5, bw, ph ? 7 : 9, 3); A.fs(c, '#10163a', 1.5); if (p > 0) { A.rr(c, px - bw / 2 - 14 * s, y + 5, Math.max(6, bw * Math.min(1, p)), ph ? 7 : 9, 3); A.fs(c, '#ffe14d', 1.5); }
      if (!ph && id !== 7) { const nx = px - 14 * s; A.text(c, id === 11 ? `第 ${Math.min(5, f.dish + 1)} 道` : L.rows[i], nx, top + 12 * s, 16, INK, { bold: 1 }); }
    }
    /** 下半部：師傅的時間花到哪去了 */
    chart(y0, f) {
      const c = this.c, { W, H, phone: ph } = this, F = this.res.frames, rows = this.lv.rows, lw = ph ? 72 : 112, R = W - 14;
      const max = Math.max(this.span || 0, F.length), x = (t) => lw + ((R - lw) * t) / max;
      c.fillStyle = '#fffdf3'; c.fillRect(0, y0, W, H - y0); c.fillStyle = INK; c.fillRect(0, y0, W, 2.5);
      const y1 = y0 + (ph ? 24 : 28), rh = Math.min((H - y1 - 24) / rows.length, ph ? 40 : 46);
      A.text(c, '火哥的時間花在哪', 10, y0 + (ph ? 14 : 16), ph ? 13 : 15, '#6b4a3c', { align: 'left' });
      A.text(c, '灰色＝換手、白忙', R, y0 + (ph ? 14 : 16), ph ? 12 : 14, '#6b4a3c', { align: 'right' });
      rows.forEach((r, i) => { c.fillStyle = i % 2 ? '#f4eddc' : '#fbf5e6'; c.fillRect(lw, y1 + i * rh, R - lw, rh); A.text(c, r, 10, y1 + (i + 0.5) * rh, ph ? 14 : 16, INK, { align: 'left', bold: 1 }); });
      const cw = (R - lw) / max;
      for (let k = 0; k <= this.at; k++) {
        const q = F[k], waste = q.kind === 'sw' || q.kind === 'poll' || q.kind === 'reset', X0 = x(q.t);
        if (q.kind === 'stuck' || q.kind === 'hang') { c.fillStyle = BAD; c.fillRect(X0, y1 + 3, cw + 0.3, rh * rows.length - 6); continue; }
        if (q.act) q.act.forEach((a, i) => { if (a.state === 'block') { c.fillStyle = '#f7a99a'; c.fillRect(X0, y1 + i * rh + rh * 0.38, cw + 0.3, rh * 0.24); } });
        if (waste && q.row < 0) { c.fillStyle = JUNK; c.fillRect(X0, y1 + 3, Math.max(1, cw - 0.5), rh * rows.length - 6); continue; }
        if (q.row < 0) continue;
        c.fillStyle = waste ? JUNK : ROW[q.row]; c.fillRect(X0, y1 + q.row * rh + 3, cw + 0.3, rh - 6);
      }
      if (this.res.calls) for (const q of this.res.calls) if (q.at <= f.t) A.text(c, '鈴', x(q.at) + 5, y1 + 1.12 * rh, ph ? 11 : 13, BAD, { bold: 1 });
      if (this.res.tasks) this.res.tasks.forEach((q, i) => { if (q.done != null && q.done <= f.t + 1) A.text(c, '好', Math.min(R - 8, x(q.done) + (ph ? 8 : 10)), y1 + (i + 0.5) * rh, ph ? 13 : 15, '#1f7a3a', { bold: 1 }); });
      A.line(c, [[x(f.t + 1), y1], [x(f.t + 1), y1 + rh * rows.length]], INK, 2);
      A.text(c, `第 ${f.t + 1} 拍`, Math.min(R - 26, Math.max(lw + 26, x(f.t + 1))), y1 + rh * rows.length + 11, ph ? 12 : 14, INK, { bold: 1 });
    }
  }

  window.KitchenStall = function (kit) {
    const { h, p, btn, show, head, boss, snd, saved, save, look, talk, setBar } = kit, scene = new StallScene(document.querySelector('#cv2'));
    const g = { l: null, pick: null, tries: {}, phase: '' };
    const no = () => `宵夜 ${g.l.id - 6}`, num = (v) => (Number.isInteger(v) ? v : v.toFixed(1));
    const tag = (r) => (r.fail ? '沒做完' : num(r.score) + ' ' + r.unit);
    scene.onBeat = (f) => { if (f.say) talk(f.say, f.kind === 'reset'); if (f.kind === 'work') { snd.play('sizzle'); talk(g.l.id === 11 ? `第 ${f.dish + 1} 道，炒炒炒。` : `火哥在忙：${g.l.rows[f.row]}`); } if (f.kind === 'reset' || f.kind === 'stuck') snd.play('market'); };
    function open(id) {
      g.l = X.LEVELS.find((x) => x.id === id); g.base = g.l.run(g.l.base); g.pick = null; g.tries = {}; g.phase = 'intro';
      scene.span = Math.max(...[g.l.base, ...g.l.options.map((o) => o.id)].map((o) => g.l.run(o).res.frames.length));
      scene.load(g.l, g.base.res, false); setBar(false); talk('夜深了，火哥一個人擺攤。', true); render();
    }
    function run(r, done) {
      setBar(true); document.querySelector('#bPlay').textContent = '暫停'; scene.load(g.l, r.res, true); look(document.querySelector('.stage'));
      scene.onEnd = () => { setBar(false); done(); };
    }
    function go() {
      const id = g.pick, r = (g.r = g.l.run(id)); g.phase = 'run'; render();
      run(r, () => { g.tries[id] = r; g.phase = 'result'; const st = g.l.stars[id] || 0; if (st > (saved[g.l.id] || 0)) { saved[g.l.id] = st; save(); } snd.play(st ? 'good' : 'bad'); talk(st ? '收攤！' : '還是不行……', true); kit.tabs(); render(); look(kit.sheet); });
    }
    function render() {
      const l = g.l, what = g.base.what || '全部花了';
      if (g.phase === 'intro') show(head(no(), l.title), p(l.intro, 'big'), btn('看他怎麼爛掉', () => { g.phase = 'base'; render(); run(g.base, () => { g.phase = 'shop'; talk('老闆娘打電話來了。', true); render(); look(kit.sheet); }); }), saved[l.id] && btn('看過了，直接改', () => { g.phase = 'shop'; render(); }, 'ghost'));
      else if (g.phase === 'base' || g.phase === 'run') show(head(no(), l.title), p(g.phase === 'base' ? '看下面那排格子，火哥的時間花到哪去了？' : '改好了，再擺一晚！', 'big'), p('嫌慢可以調速度，或直接看結果。', 'tiny'));
      else if (g.phase === 'shop') show(head(no(), l.title), boss(l.rant), p(l.shop), p(`現在${what} ${tag(g.base)}。${g.base.line}`, 'tiny'),
        h('div', { class: 'menu', role: 'group', 'aria-label': '選一個改法' }, l.options.map((o) => h('button', { type: 'button', class: 'strip', 'aria-pressed': String(g.pick === o.id), 'data-k': o.id, on: () => { g.pick = o.id; render(); } },
          h('span', { class: 'tick', 'aria-hidden': 'true' }), h('span', { class: 'nm' }, h('b', {}, o.name), h('small', {}, o.sub)), h('span', { class: 'pr' }, g.tries[o.id] ? tag(g.tries[o.id]) : '')))),
        h('div', { class: 'foot' }, btn(g.pick ? '擺攤！' : '先選一個', go, 'go', { disabled: !g.pick, 'data-k': 'go' })));
      else {
        const st = l.stars[g.pick] || 0, r = g.r, last = l.id === 11;
        show(head(no(), st ? '收攤！' : '還是不行'),
          h('div', { class: 'score' }, h('div', {}, p(what, 'tiny'), h('div', { class: 'nums' }, h('s', {}, g.base.fail ? '沒做完' : num(g.base.score)), h('span', { class: 'sr' }, '變成'), h('b', {}, r.fail ? '沒做完' : num(r.score)), !r.fail && h('span', {}, r.unit))),
            h('div', { class: 'likes', 'aria-label': `${st} 個讚` }, [0, 1, 2].map((i) => h('i', { class: i < st ? 'on' : '', 'aria-hidden': 'true' }, '讚')))),
          p(r.line, 'big'), l.id === 7 && r.res.missed > 0 && p(`炒完花 ${r.res.end} 拍，漏 ${r.res.missed} 通再罰 ${r.res.missed * 20} 拍。`),
          st > 0 && h('aside', { class: 'card' }, h('h3', {}, '其實這就是…'), h('strong', {}, l.term), p(l.card), p(l.more, 'tiny')),
          h('div', { class: 'foot' }, btn(st ? '試試別的' : '再改一次', () => { g.phase = 'shop'; render(); }, st ? 'ghost' : 'go'), st > 0 && btn(last ? '回熱炒店' : '下一攤', () => (last ? kit.home() : kit.openStall(l.id + 1)))));
      }
    }
    return { scene, open, g };
  };
})();
