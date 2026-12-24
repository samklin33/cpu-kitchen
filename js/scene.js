/* 把模擬器吐出來的每拍快照演成一間熱炒店。這裡只播放，不決定任何時間。 */
(function () {
  'use strict';
  const A = window.KitchenArt, { INK } = A;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
  const ST = { IF: 0, ID: 1, EX: 2, MEM: 3, WB: 4 };
  const NAMES = ['接單', '備料', '開炒', '拿料', '上菜'];
  const WHO = ['boss', 'chop', 'fire', 'run', 'serve'];
  const SPEED = [620, 300, 120];

  class Scene {
    constructor(canvas) {
      this.cv = canvas; this.c = canvas.getContext('2d');
      this.mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.speed = 1; this.playing = false; this.res = null; this.t = 0; this.fired = -1;
      this.fly = []; this.puffs = []; this.shake = 0; this.stamp = null; this.happy = {};
      this.trayFx = {}; this.par = 60; this.regulars = {}; this.last = 0; this.cooks = {};
      this.onBeat = this.onEnd = this.onEvent = () => {};
      this.resize();
      new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.bg = null; });
      requestAnimationFrame((n) => this.frame(n));
    }
    get calm() { return this.mq.matches; }

    // ---------- 版面 ----------
    resize() {
      const cw = this.cv.parentElement.clientWidth || 360, phone = cw < 600;
      if (cw === this.cw) return;
      this.cw = cw;
      this.phone = phone;
      this.W = phone ? cw : 860; this.H = phone ? 440 : 500;
      this.k = cw / this.W;
      const d = Math.min(2, window.devicePixelRatio || 1);
      this.cv.width = Math.round(cw * d); this.cv.height = Math.round(this.H * this.k * d);
      this.cv.style.height = this.H * this.k + 'px';
      this.px = this.k * d; this.bg = null;
      if (this.last) this.draw(this.now, 0);
    }
    layout() {
      const p = this.phone, W = this.W, cfg = this.res ? this.res.cfg : {};
      const two = cfg.width === 2;
      const L = {
        ys: p ? 60 : 78, yw: p ? 142 : 172, yd: p ? 348 : 402, s: p ? (two ? 0.8 : 1) : (two ? 1 : 1.36), ps: p ? 0.92 : 1.2,
        lanes: two ? (p ? [198, 256] : [234, 306]) : [p ? 226 : 280], shelf: p ? 328 : 380,
        x: (i) => (p ? 32 + (i * (W - 72)) / 4 : 92 + i * 166),
        rail: p ? [6, W * 0.4] : [24, 330], tray: p ? [W * 0.43, W * 0.27] : [398, 190],
        door: p ? [W * 0.73, W * 0.845] : [622, 712], fridge: p ? W * 0.925 : 786,
        market: p ? W * 0.72 : 700, bin: p ? [W - 24, 426] : [W - 44, 480], seer: p ? [26, 430] : [46, 484],
        tables: p ? [W * 0.36, W * 0.68] : [190, 400, 610],
      };
      return L;
    }
    slotX(n) {
      const N = this.res.cfg.rob, right = this.phone ? this.W - 22 : 800, step = Math.min(this.phone ? 30 : 56, (right - (this.phone ? 14 : 60)) / Math.max(1, N - 0.4));
      return right - n * step;
    }

    // ---------- 播放 ----------
    load(res, o) {
      this.res = res; this.t = 0; this.fired = -1; this.playing = true;
      this.fly = []; this.puffs = []; this.stamp = null; this.happy = {}; this.trayFx = {}; this.cooks = {};
      this.par = (o && o.par) || res.cycles; this.regulars = (o && o.regulars) || {}; this.loop = !!(o && o.loop);
      this.said = {}; this.bg = null; this.served = 0; this.ended = false;
      this.addrs = {};
      for (const s of res.snaps) for (const e of s.ev) if (e.k === 'access') this.addrs[e.id] = e.addr;
      this.byId = res.snaps.map((s) => { const m = {}; for (const x of s.insts) m[x.id] = x; return m; });
      this.dead = res.snaps.map((s, n) => {
        const b = this.byId[n + 1];
        return !!b && !s.ev.length && s.insts.length === Object.keys(b).length && s.insts.every((x) => b[x.id] && b[x.id].st === x.st && b[x.id].rob === x.rob);
      });
      this.onBeat(res.snaps[0], 0);
    }
    idle() { this.res = null; this.playing = false; this.bg = null; this.fly = []; this.puffs = []; }
    skip() { if (!this.res) return; this.playing = true; this.finish(); }
    finish() {
      const n = this.res.snaps.length;
      this.t = n; this.fired = n; this.served = this.res.stats.commits; this.playing = false; this.fly = [];
      this.onBeat(this.res.snaps[n - 1], n - 1);
      if (!this.ended) { this.ended = true; this.onEnd(); }
    }
    step() { if (this.res && !this.ended) { this.playing = false; this.stepTo = Math.floor(this.t) + 1; } }
    beatMs(k) { return SPEED[this.speed] * (this.dead[k] ? 0.22 : 1); }

    fire(n) {
      const s = this.res.snaps[n], L = this.layout(), dur = Math.max(240, SPEED[this.speed] * 1.1);
      const now = this.now;
      for (const e of s.ev) {
        const a = this.byId[n][e.id];
        if (e.k === 'commit') {
          const tb = this.served++ % L.tables.length, from = this.place(a, s, L);
          const i = this.res.prog[a.pc];
          this.fly.push({ x0: from.x, y0: from.y, x1: L.tables[tb], y1: L.yd + (this.phone ? 56 : 58), h: 50, t0: now, dur: dur * 1.4, rot: 6.28, draw: (x, y, r) => A.dish(this.c, i, x, y, { look: 'done', rot: r, s: L.s, addr: this.addrs[a.id], ans: a.val }), end: () => { this.happy[tb] = this.now + 900; this.puff(L.tables[tb], L.yd + 40, 3, '#fff6c8'); } });
        } else if (e.k === 'fwd') {
          const p = this.byId[n][e.from], q = this.byId[n][e.to];
          if (p && q) { const u = this.place(p, s, L), v = this.place(q, this.res.snaps[n + 1] || s, L, this.byId[n + 1] && this.byId[n + 1][e.to]); this.fly.push({ x0: u.x, y0: u.y - 12, x1: v.x, y1: v.y - 8, h: 34, t0: now, dur, trail: A.SAUCE[e.reg % 10], draw: (x, y) => A.saucer(this.c, e.reg, x, y, 1.5) }); }
        } else if (e.k === 'flush') {
          for (const id of e.ids) {
            const x = this.byId[n][id]; if (!x) continue;
            const u = this.place(x, s, L), i = this.res.prog[x.pc];
            this.fly.push({ x0: u.x, y0: u.y, x1: L.bin[0], y1: L.bin[1] - 26, h: 110, t0: now, dur: dur * 1.6, rot: -12, draw: (X, Y, r) => A.dish(this.c, i, X, Y, { look: 'cook', rot: r, s: L.s }), end: () => this.puff(L.bin[0], L.bin[1] - 30, 4, '#b7c66a') });
          }
          this.shake = 1;
        } else if (e.k === 'mispredict') this.stamp = { s: s.ev.some((q) => q.k === 'flush') ? '猜錯！倒掉！' : '猜錯！', t0: now };
        if (e.k === 'access') this.trayFx[e.addr] = { lvl: e.lvl, t0: now };
        if (['decide', 'mispredict', 'predicted'].includes(e.k) && a) {
          const i = this.res.prog[a.pc]; this.said[i.who] = { ans: e.taken, t0: now };
        }
        this.onEvent(e, a);
      }
    }
    puff(x, y, n, col) { if (this.calm) return; for (let i = 0; i < n; i++) this.puffs.push({ x: x + (Math.random() - 0.5) * 18, y, vx: (Math.random() - 0.5) * 16, vy: -18 - Math.random() * 20, r: 3 + Math.random() * 4, t0: this.now, life: 900, col: col || '#fff' }); }

    // ---------- 位置 ----------
    lane(x, s) {
      if (this.res.cfg.width === 1) return 0;
      const mates = s.insts.filter((y) => y.st === x.st);
      if (mates.length === 2 && (mates[0].id & 1) === (mates[1].id & 1)) return mates[0] === x || mates[0].id === x.id ? 0 : 1;
      return (x.id + 1) % 2;
    }
    place(x0, s, L, alt) {
      const x = alt || x0;
      if (!x) return { x: 0, y: 0 };
      if (['RW', 'RD', 'WB'].includes(x.st) && x.rob !== undefined) return { x: this.slotX(x.rob), y: L.shelf - 3 };
      const st = x.st === 'CM' ? 4 : ST[x.st], y = L.lanes[this.lane(x, s)] + 1;
      let dx = 0;
      if (this.res.cfg.ooo && st === 3) dx = (s.insts.filter((q) => q.st === 'MEM').findIndex((q) => q.id === x.id) - 0.5) * (this.phone ? 15 : 28);
      return { x: L.x(st) + dx, y };
    }
    route(lvl, L, x, y) {
      const out = [[x, y]];
      if (lvl === 2) out.push([L.fridge, L.yw + 12]);
      else if (lvl === 3) { const d = (L.door[0] + L.door[1]) / 2; out.push([d, L.yw + 12], [d, L.ys + 6], [L.market, L.ys - 8]); }
      else out.push([L.tray[0] + L.tray[1] * 0.7, L.yw + 14]);
      return out;
    }
    along(pts, p) {
      const seg = []; let tot = 0;
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); tot += d; }
      let d = Math.max(0, Math.min(1, p)) * tot;
      for (let i = 0; i < seg.length; i++) { if (d <= seg[i] || i === seg.length - 1) { const q = seg[i] ? d / seg[i] : 0; return [lerp(pts[i][0], pts[i + 1][0], q), lerp(pts[i][1], pts[i + 1][1], q)]; } d -= seg[i]; }
      return pts[0];
    }

    // ---------- 每一格 ----------
    frame(now) {
      requestAnimationFrame((n) => this.frame(n));
      const dt = Math.min(60, now - (this.last || now)); this.last = now; this.now = now;
      if (document.hidden) return;
      if (this.res && !this.ended && (this.playing || this.stepTo !== undefined)) {
        const n = this.res.snaps.length, k0 = Math.floor(this.t);
        this.t += dt / this.beatMs(Math.min(n - 1, k0));
        if (this.stepTo !== undefined && this.t >= this.stepTo) { this.t = this.stepTo; this.stepTo = undefined; }
        for (let k = this.fired + 1; k < n && this.t >= k + 0.45; k++) { this.fire(k); this.fired = k; }
        const k1 = Math.floor(this.t);
        if (k1 !== k0 && k1 < n) this.onBeat(this.res.snaps[k1], k1);
        if (this.t >= n) { if (this.loop) this.load(this.res, { par: this.par, regulars: this.regulars, loop: true }); else { this.playing = false; this.ended = true; this.t = n; this.onEnd(); } }
      }
      this.draw(now, dt);
    }

    draw(now, dt) {
      const c = this.c, L = this.layout();
      c.setTransform(this.px, 0, 0, this.px, 0, 0);
      if (this.shake > 0.02 && !this.calm) { c.translate(Math.sin(now / 17) * 5 * this.shake, Math.cos(now / 13) * 4 * this.shake); this.shake *= 0.9; }
      if (!this.bg) this.bake(L);
      c.drawImage(this.bg, 0, 0, this.W, this.H);
      const T = this.calm ? 0 : now;
      const n = this.res ? this.res.snaps.length : 0;
      const k = Math.min(n - 1, Math.floor(this.t)), f = this.t - Math.floor(this.t);
      const S = this.res && !this.ended ? this.res.snaps[k] : null, S2 = S ? this.res.snaps[k + 1] : null;
      const mv = ease((f - 0.45) / 0.55);
      const over = this.res ? this.t / this.par : 0;

      // 街上
      if (!this.calm) {
        const q = (now / 9000) % 1; if (q < 0.45) A.scooter(c, lerp(-60, this.W + 60, q / 0.45), L.ys - 14, 1, '#d7261e');
        else if (q > 0.55) A.scooter(c, lerp(this.W + 60, -60, (q - 0.55) / 0.45), L.ys - 24, -1, '#2f8f6b');
      }
      this.trays(L, S, now);
      this.railSlips(L, S);

      // 誰在哪
      const items = [], act = {}, runners = [];
      if (S) {
        for (const x of S.insts) {
          const a = this.place(x, S, L), y = this.byId[k + 1] && this.byId[k + 1][x.id];
          let p = a;
          if (y) { const b = this.place(y, S2, L); p = { x: lerp(a.x, b.x, mv), y: lerp(a.y, b.y, mv) - (this.calm || (a.x === b.x && a.y === b.y) ? 0 : Math.sin(mv * Math.PI) * 14) }; }
          else if (f >= 0.45 && this.playing) continue; // 上菜或倒掉，交給飛行動畫
          items.push({ x, p, i: this.res.prog[x.pc] });
          const st = x.st === 'CM' ? 4 : ST[x.st], ln = this.lane(x, S);
          if (st !== undefined && !(x.st === 'WB' && x.rob !== undefined)) (act[st + '.' + ln] = act[st + '.' + ln] || []).push(x);
          if (x.st === 'MEM' && this.res.prog[x.pc].op === 'lw') runners.push({ x, prog: (x.el - 1 + f) / x.lat, ln });
        }
      }
      this.drawCrew(L, S, act, runners, T, over, dt, k);

      // 出菜台
      if (this.res && this.res.cfg.ooo) this.shelf(L, S);
      const reads = [];
      for (const it of items) {
        const { x, p, i } = it;
        const onShelf = x.rob !== undefined && ['RW', 'RD', 'WB'].includes(x.st);
        const look = x.st === 'RD' || (x.st === 'WB' && onShelf) ? 'lid' : x.st === 'IF' || x.st === 'ID' || x.st === 'RW' || (i.op === 'lw' && (x.st === 'EX' || (x.st === 'MEM' && x.lvl > 1))) ? 'raw' : 'cook';
        if (x.st === 'EX' && i.op !== 'bne' && i.op !== 'lw') { A.flame(c, p.x, p.y + 9, T, L.s * (1.25 + (this.calm ? 0 : 0.9 * Math.max(0, Math.sin(now / 210))))); if (!this.calm && Math.random() < 0.3) this.puff(p.x, p.y - 20, 1); }
        A.dish(c, i, p.x, p.y - 2, { look, s: onShelf ? L.s * 0.82 : L.s, addr: this.addrs[x.id], ans: x.val === null || typeof x.val !== 'boolean' ? null : x.val, rot: x.st === 'EX' && !this.calm ? Math.sin(now / 60) * 0.1 : 0 });
        if (!onShelf) { if (x.st !== 'MEM' || !this.res.cfg.ooo || runners.length < 2) reads.push(it); }
        else if (i.d && x.st !== 'RW') A.saucer(c, i.d, p.x + 8, p.y + 5, 0.7);
      }
      for (const { x, p, i } of reads) this.tag(i.n.replace(/：.*/, ''), p.x, p.y + (this.phone ? 22 : 26), i.d);
      this.bubbles(L, S, items);
      this.dining(L, T, over, S);

      // 飛的東西
      this.fly = this.fly.filter((o) => {
        const q = (now - o.t0) / o.dur; if (q >= 1) { if (o.end) o.end(); return false; }
        const at = (z) => [lerp(o.x0, o.x1, z), lerp(o.y0, o.y1, z) - Math.sin(z * Math.PI) * (this.calm ? 0 : o.h)];
        const [x, y] = at(q);
        if (o.trail) { const pts = []; for (let z = Math.max(0, q - 0.35); z <= q; z += 0.05) pts.push(at(z)); if (pts.length > 1) { A.line(c, pts, INK, 8); A.line(c, pts, o.trail, 5); } }
        o.draw(x, y, this.calm ? 0 : (o.rot || 0) * q);
        return true;
      });
      this.puffs = this.puffs.filter((o) => {
        const q = (now - o.t0) / o.life; if (q >= 1) return false;
        c.globalAlpha = (1 - q) * 0.75; A.circ(c, o.x + o.vx * q, o.y + o.vy * q, o.r * (1 + q), o.col, 0); c.globalAlpha = 1; return true;
      });
      if (this.stamp) {
        const q = (now - this.stamp.t0) / 1000;
        if (q > 1) this.stamp = null; else { c.save(); c.translate(this.W / 2, this.H * 0.47); c.rotate(-0.12); const z = this.calm ? 1 : 1 + Math.max(0, 0.5 - q * 3); c.scale(z, z); c.globalAlpha = q > 0.75 ? (1 - q) * 4 : 1; A.text(c, this.stamp.s, 0, 0, this.phone ? 34 : 50, '#e0261c', { sign: 1, halo: '#fff', hw: 10 }); c.restore(); }
      }
      this.hud(L, k);
    }

    drawCrew(L, S, act, runners, T, over, dt, k) {
      const c = this.c, cfg = this.res ? this.res.cfg : { crew: [0, 1, 2, 3, 4], width: 1 }, now = this.now;
      const tired = Math.max(0, Math.min(0.6, (over - 0.8) * 0.7));
      L.lanes.forEach((yc, ln) => {
        const list = [];
        const ids = [...new Set(cfg.crew)];
        ids.forEach((who) => {
          const sts = [0, 1, 2, 3, 4].filter((s) => cfg.crew[s] === who);
          let at = sts.length > 1 ? sts.reduce((a, b) => a + b) / sts.length : sts[0], busy = null;
          for (const s of sts) if (act[s + '.' + ln]) { busy = act[s + '.' + ln][0]; at = s; }
          const run = runners.find((r) => sts.includes(3) && r.ln === ln && !cfg.ooo);
          const name = sts.length > 1 ? (sts.includes(2) ? 'fire' : sts.includes(0) ? 'boss' : sts.includes(4) ? 'serve' : 'run') : WHO[sts[0]];
          let x = L.x(at), y = yc + 3, walk = null, dir = 1, carry = null;
          const key = who + '.' + ln, me = (this.cooks[key] = this.cooks[key] || { x });
          if (run && run.x.lvl > 0) {
            const pts = this.route(run.x.lvl, L, L.x(3), yc + 3), p = run.prog, h = p < 0.5 ? p * 2 : (1 - p) * 2;
            [x, y] = this.along(pts, h); dir = (p < 0.5 ? pts[pts.length - 1][0] > pts[0][0] : pts[pts.length - 1][0] < pts[0][0]) ? 1 : -1;
            walk = this.calm ? 0 : now / 260; if (p > 0.5) carry = this.addrs[run.x.id]; me.x = x;
          } else {
            const d = x - me.x; if (Math.abs(d) > 1.5) { const v = this.calm ? 1 : Math.min(1, dt / 70); me.x += d * v; walk = this.calm ? null : now / 240; dir = d > 0 ? 1 : -1; }
            x = me.x;
          }
          list.push({ x, y, name, walk, dir, carry, busy, seed: who });
        });
        if (cfg.ooo && ln === 0) { // 跑腿的工讀生，一人一趟
          const at = list.findIndex((q) => q.name === 'run'); if (runners.length) list.splice(at, 1);
          runners.forEach((r, m) => {
            const pts = this.route(r.x.lvl || 1, L, L.x(3) + (m - 0.5) * 20, yc + 3), p = r.prog, h = p < 0.5 ? p * 2 : (1 - p) * 2, [x, y] = this.along(pts, h);
            list.push({ x: x + (m - 1) * 5, y, name: m % 2 ? 'kid' : 'run', walk: this.calm ? 0 : now / 260 + m * 0.3, dir: p < 0.5 ? 1 : -1, carry: p > 0.5 ? this.addrs[r.x.id] : null, seed: m + 5 });
          });
        }
        list.sort((a, b) => a.y - b.y);
        const paint = (q) => {
          const waiting = q.busy && q.busy.wait === 'data';
          A.person(c, q.x, q.y, { who: q.name, s: L.s, walk: q.walk, dir: q.dir, seed: q.seed, t: T, mood: waiting ? 0.7 : tired, arms: q.carry != null ? 'up' : q.busy && !waiting ? 'cook' : null, bob: this.calm ? 0 : Math.sin(now / 300 + q.seed) });
          if (q.carry != null) A.food(c, A.kindOf(q.carry), q.x, q.y - 60 * L.s, 1.2);
        };
        list.filter((q) => q.y <= yc + 3.5).forEach(paint);
        this.counter(L, yc, ln);
        list.filter((q) => q.y > yc + 3.5).forEach(paint);
      });
    }
    counter(L, y, ln) {
      const c = this.c, x0 = 4, w = this.W - 8;
      A.rr(c, x0, y - 5, w, 40, 4); A.fs(c, '#8b999c');
      A.rr(c, x0, y - 7, w, 18, 4); A.fs(c, '#e3eae9');
      c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(x0 + 8, y - 4, w - 16, 2);
      for (let i = 0; i < 5; i++) {
        const x = L.x(i); if (i === 2) { A.oval(c, x, y + 5, 20 * L.s, 5, '#3b3f42', 1.5); }
        if (ln === L.lanes.length - 1) { const sy = y + 43; A.rr(c, x - 17, sy - 8, 34, 16, 3); A.fs(c, '#d7261e', 1.5); A.text(c, NAMES[i], x, sy + 0.5, 12, '#fff', { bold: 1 }); }
      }
    }
    tag(s, x, y, d) {
      const c = this.c, size = this.phone ? 11 : 13; c.font = '700 ' + size + 'px ' + A.FONT;
      const w = c.measureText(s).width + 8 + (d ? 11 : 0); x = Math.max(w / 2 + 2, Math.min(this.W - w / 2 - 2, x));
      A.rr(c, x - w / 2, y - 8, w, 16, 2); A.fs(c, '#fff2a8', 1.4); A.text(c, s, x - (d ? 5 : 0), y + 0.5, size, INK, { bold: 1 });
      if (d) A.circ(c, x + w / 2 - 7, y, 3.8, A.SAUCE[d % 10], 1.2);
    }
    shelf(L, S) {
      const c = this.c, N = this.res.cfg.rob, r = this.slotX(0), l = this.slotX(N - 1), pad = this.phone ? 13 : 24;
      A.rr(c, l - pad, L.shelf - 4, r - l + pad * 2, 18, 4); A.fs(c, '#c98a4b');
      for (let i = 0; i < N; i++) { const x = this.slotX(i); A.oval(c, x, L.shelf + 3, this.phone ? 10 : 18, 4.5, i ? '#a86c33' : '#ffd21c', 1); }
      A.text(c, '出菜台', this.phone ? Math.max(24, l) : l - pad - 32, this.phone ? L.shelf + 21 : L.shelf + 5, this.phone ? 11 : 15, '#7a3b1e', { bold: 1, halo: '#eaf3e6', hw: 3 });
      void S;
    }
    bubbles(L, S, items) {
      if (!S) return;
      const c = this.c, W = this.W;
      let q = 0;
      for (const { x, p, i } of items) {
        if (x.rob !== undefined && x.st === 'RW') { if (x.wait === 'data' && q++ < 14) A.saucer(c, x.waitReg, p.x, p.y - 18, 0.8); continue; }
        const y = p.y - 62 * L.s;
        if (x.wait === 'data') A.bubble(c, '醬呢？', p.x, y, { W, reg: x.waitReg });
        else if (x.wait === 'rob' && x.st === 'ID') A.bubble(c, '沒位子放！', p.x, y, { W });
        else if (x.st === 'MEM' && x.lvl === 3 && x.el === 2 && !this.res.cfg.ooo) A.bubble(c, '我去市場！', p.x, y, { W });
        void i;
      }
    }

    trays(L, S, now) {
      const c = this.c, cfg = this.res && this.res.cfg.cache, [x0, w] = L.tray, y0 = L.ys + (this.phone ? 16 : 20);
      const n = cfg ? cfg.sets * cfg.ways : 4, cols = 4, rows = n / cols, cw = w / cols, ch = rows > 1 ? (this.phone ? 24 : 29) : (this.phone ? 34 : 42);
      const top = y0 + 8;
      A.rr(c, x0 - 4, y0 - 3, w + 8, rows * ch + 16, 5); A.fs(c, '#cfd9d9');
      A.text(c, cfg ? '檯面 ' + n + ' 格' + (cfg.line > 1 ? '（整箱）' : cfg.ways > 1 ? '（兩格隨便放）' : '') : '檯面：料都在', x0 + w / 2, y0 + 3, this.phone ? 10 : 12, INK, { bold: 1 });
      const last = S || (this.res && this.ended && this.res.snaps[this.res.snaps.length - 1]), live = last ? last.l1 : null;
      const coming = new Set(S && cfg ? S.insts.filter((q) => q.st === 'MEM' && q.lvl > 1).map((q) => Math.floor(this.addrs[q.id] / cfg.line)) : []);
      for (let k = 0; k < n; k++) {
        const set = cfg ? Math.floor(k / cfg.ways) : k, way = cfg ? k % cfg.ways : 0, col = k % cols, row = Math.floor(k / cols);
        const x = x0 + col * cw + 2, y = top + row * ch + 2;
        const tag = live && live[set] ? this.stable(live[set], set, way, cfg.ways) : undefined;
        let bg = cfg && cfg.ways > 1 ? (set ? '#ffe3c2' : '#d3ecff') : '#f7f4e8', dx = 0;
        const addr = tag === undefined ? null : tag * cfg.line;
        if (tag !== undefined) for (const a in this.trayFx) {
          const fx = this.trayFx[a];
          if (Math.floor(a / cfg.line) === tag && now - fx.t0 < 500) { bg = fx.lvl === 1 ? '#9be27a' : '#ff9a80'; if (fx.lvl > 1 && !this.calm) dx = Math.sin(now / 25) * 2; }
        }
        A.rr(c, x + dx, y, cw - 4, ch - 4, 3); A.fs(c, bg, 1.5);
        const s = Math.min((ch - 4) / 24, (cw - 4) / 24);
        if (coming.has(tag)) c.globalAlpha = 0.28; // 位子先留好，東西還在路上
        if (!cfg) A.food(c, ['scallion', 'garlic', 'chili', 'basil'][k], x + cw / 2 - 2, y + ch / 2 - 2, s);
        else if (addr !== null) {
          if (cfg.line > 1) { const known = [0, 1, 2, 3].map((d) => addr + d).filter((a) => a in this.namedSet()); A.rr(c, x + 2 + dx, y + ch * 0.45, cw - 8, ch * 0.42, 2); (known.length ? known : [addr, addr + 1]).slice(0, 2).forEach((a, m, l) => A.food(c, A.kindOf(a), x + dx + (cw - 4) * (l.length > 1 ? 0.3 + m * 0.4 : 0.5), y + ch * 0.38, s * 0.8)); A.rr(c, x + 2 + dx, y + ch * 0.5, cw - 8, ch * 0.34, 2); A.fs(c, '#c98a4b', 1.2); }
          else A.food(c, A.kindOf(addr), x + dx + cw / 2 - 2, y + ch / 2 - 2, s);
        }
        c.globalAlpha = 1;
      }
    }
    namedSet() { if (!this._ns || this._nsr !== this.res) { this._ns = {}; this._nsr = this.res; for (const a of Object.values(this.addrs)) this._ns[a] = 1; } return this._ns; }
    /** LRU 清單的順序會一直換，畫面上讓東西待在原本那格。 */
    stable(list, set, way, ways) {
      if (ways === 1) return list[0];
      const m = (this._slots = this._slots && this._slotsR === this.res ? this._slots : {}); this._slotsR = this.res;
      const cur = (m[set] = m[set] || new Array(ways).fill(undefined));
      for (let i = 0; i < ways; i++) if (cur[i] !== undefined && !list.includes(cur[i])) cur[i] = undefined;
      for (const t of list) if (!cur.includes(t)) cur[cur.indexOf(undefined)] = t;
      return cur[way];
    }

    railSlips(L, S) {
      const c = this.c, [x0, x1] = L.rail, y = L.ys + (this.phone ? 14 : 16), w = this.phone ? 20 : 25, size = this.phone ? 11 : 13.5;
      A.line(c, [[x0, y], [x1, y]], INK, 5); A.line(c, [[x0, y], [x1, y]], '#c4ccd0', 2.5);
      const prog = this.res ? this.res.prog : null; if (!prog) return;
      const max = Math.floor((x1 - x0 - 4) / (w + 3));
      for (let k = 0; k < max; k++) {
        const pc = (S ? S.next : prog.length) + k; if (pc >= prog.length) break;
        const i = prog[pc], x = x0 + 4 + k * (w + 3), name = [...i.n.replace(/^.*：/, '').replace('？', '')].slice(0, 5);
        c.save(); c.translate(x + w / 2, y); c.rotate(this.calm ? 0 : Math.sin(this.now / 700 + pc) * 0.03);
        A.rr(c, -w / 2, -3, w, name.length * size + 16, 1); A.fs(c, ['#fff', '#ffe36b', '#ffc2d1'][pc % 3], 1.4);
        name.forEach((ch, m) => A.text(c, ch, 0, 9 + m * size, size, k === 0 ? '#d7261e' : INK, { bold: 1 }));
        if (i.d) A.circ(c, 0, name.length * size + 8, 3, A.SAUCE[i.d % 10], 1);
        c.restore();
      }
    }

    dining(L, T, over, S) {
      const c = this.c, now = this.now, s = L.ps, cfg = this.res ? this.res.cfg : {};
      const reg = this.regulars, cust = ['c1', 'c2', 'c3', 'c4'];
      const mood0 = this.res ? Math.max(0, Math.min(1, (over - 0.55) * 1.6)) : 0;
      L.tables.forEach((x, n) => {
        const y = L.yd + (this.phone ? 62 : 66), glad = this.happy[n] > now;
        const mood = glad ? 0 : Math.max(0, mood0 - n * 0.06);
        [-1, 1].forEach((k, m) => {
          let who = cust[(n * 2 + m) % 4]; if (reg.on && n === 0) who = m ? 'uncle' : 'auntie';
          const px = x + k * (this.phone ? 25 : 36), rage = mood > 0.66 && !this.calm;
          A.person(c, px, y - 2, { who, s, sit: 1, dir: -k, mood, eat: glad && Math.floor(now / 120) % 2 === 0, t: T, seed: n * 2 + m + 3, arms: rage ? 'bang' : null, bob: this.calm ? 0 : rage ? Math.sin(now / 60) * 1.5 : 0 });
        });
        A.oval(c, x, y + 4, this.phone ? 44 : 66, this.phone ? 12 : 16, '#f08aa5'); A.oval(c, x, y + 2, this.phone ? 36 : 55, this.phone ? 8 : 11, '#f7b3c4', 0);
        const lots = this.res ? Math.min(3, Math.floor((this.served + L.tables.length - 1 - n) / L.tables.length)) : 0;
        for (let q = 0; q < lots; q++) { A.oval(c, x - 18 + q * 18, y + 1 - q * 0, 8, 3.4, '#fff', 1.3); A.oval(c, x - 18 + q * 18, y, 5, 2, ['#b9532c', '#7fae3b', '#e59a2e'][(q + n) % 3], 0); }
        A.food(c, 'bottle', x + (this.phone ? 34 : 52), y - 6, this.phone ? 0.9 : 1.2);
        if (mood > 0.75 && !glad && Math.floor(now / 1400 + n) % 3 === 0 && !(reg.on && n === 0)) A.bubble(c, ['還沒好？', '我的菜呢', '餓了啦'][n % 3], x, y - 58 * s, { W: this.W, bg: '#ffe0d6' });
      });
      // 熟客與算命仙
      if (reg.on && S) {
        const y = L.yd + (this.phone ? 2 : -12);
        const pend = S.insts.filter((x) => x.guess === null && this.res.prog[x.pc].who && x.val === null && ['IF', 'ID', 'EX', 'RW'].includes(x.st));
        const say = (who, x) => {
          const d = this.said[who], fresh = d && now - d.t0 < 900;
          if (fresh) A.bubble(c, d.ans ? '要！' : '不要！', x, y, { W: this.W, bg: d.ans ? '#ffe36b' : '#fff', size: 14 });
          else if (pend.some((q) => this.res.prog[q.pc].who === who)) A.bubble(c, '嗯…', x, y, { W: this.W });
        };
        const dx = this.phone ? 25 : 36; say('auntie', L.tables[0] - dx); say('uncle', L.tables[0] + dx + 6);
      }
      if (cfg.predictor && cfg.predictor !== 'stall') {
        const [sx, sy] = L.seer, who = cfg.predictor === '2bit' ? 'seer' : cfg.predictor === 'script' ? 'boss' : 'kid';
        A.person(c, sx, sy - 6, { who, s: L.ps * 0.95, t: T, seed: 9, sit: 1 });
        A.rr(c, sx - 20, sy - 18, 40, 22, 2); A.fs(c, '#d7261e'); A.text(c, who === 'seer' ? '神算' : who === 'boss' ? '你猜' : '亂猜', sx, sy - 7, 12, '#ffd21c', { bold: 1 });
        const g = S && S.insts.filter((x) => x.guess !== null && x.val === null).pop();
        if (g) { const by = { uncle: '阿伯', auntie: reg.on ? '阿姨' : '奧客', boss: '下桌' }[this.res.prog[g.pc].who] || ''; A.bubble(c, by + (g.guess ? '要' : '不要'), sx, sy - 62 * L.ps, { W: this.W, bg: '#ffe36b' }); }
      }
      // 廚餘桶
      const [bx, by] = L.bin; const fl = this.res ? this.res.snaps.slice(0, Math.max(0, this.fired + 1)) && this.flushed() : 0;
      c.beginPath(); c.moveTo(bx - 16, by - 28); c.lineTo(bx + 16, by - 28); c.lineTo(bx + 12, by + 4); c.lineTo(bx - 12, by + 4); c.closePath(); A.fs(c, '#2f6fb0');
      A.oval(c, bx, by - 28, 16, 4.5, '#1c4672'); A.text(c, '廚餘', bx, by - 12, 11, '#fff', { bold: 1 });
      if (fl) { for (let q = 0; q < Math.min(5, fl); q++) A.circ(c, bx - 9 + q * 4.5, by - 30 - (q % 2) * 3, 3.6, ['#7fae3b', '#e59a2e', '#b9532c'][q % 3], 1.2); A.circ(c, bx + 14, by - 34, 9, '#e0261c', 1.5); A.text(c, String(fl), bx + 14, by - 33.5, 11, '#fff', { bold: 1 }); }
      if (!this.calm) { const q = (now / 14000) % 2; const dir = q < 1 ? 1 : -1; A.cat(c, dir > 0 ? lerp(-30, this.W + 30, q) : lerp(this.W + 30, -30, q - 1), L.yd + 4, now, dir); }
    }
    flushed() {
      if (this._fr !== this.res) { this._fr = this.res; let a = 0; this._fl = this.res.snaps.map((s) => (a += s.ev.filter((e) => e.k === 'flush').reduce((p, e) => p + e.ids.length, 0))); }
      return this.fired < 0 ? 0 : this._fl[Math.min(this.fired, this._fl.length - 1)];
    }

    hud(L, k) {
      if (!this.phone) { A.rr(this.c, 268, 8, 250, 46, 5); A.fs(this.c, '#ffd21c', 3); A.text(this.c, '快炒 100 元', 393, 32, 31, '#d7261e', { sign: 1 }); }
      const c = this.c, x = this.phone ? 6 : 18, y = this.phone ? 6 : 8, w = this.phone ? 158 : 226, h = this.phone ? 44 : 56;
      A.rr(c, x, y, w, h, 5); A.fs(c, '#d7261e', 2.5); A.rr(c, x + 4, y + 4, w - 8, h - 8, 3); A.fs(c, '#fff3b0', 1);
      const beat = this.res ? Math.min(this.res.snaps.length, k + 1) : 0, big = this.phone ? 26 : 34;
      A.text(c, String(beat), x + w * 0.27, y + h / 2 + 1, big, '#d7261e', { sign: 1 }); A.text(c, '拍', x + w * 0.47, y + h / 2 + 3, this.phone ? 14 : 17, INK, { bold: 1 });
      A.text(c, '出菜', x + w * 0.75, y + h * 0.3, this.phone ? 11 : 13, INK, { bold: 1 });
      A.text(c, this.res ? this.served + ' / ' + this.res.stats.commits : '休息中', x + w * 0.75, y + h * 0.66, this.phone ? 14 : 18, INK, { bold: 1 });
    }

    // ---------- 不會動的背景，畫一次就好 ----------
    props(c, L) {
      const p = this.phone, cfg = this.res ? this.res.cfg : {}, z = p ? 0.72 : 1.05, y = L.yd - 6;
      if (cfg.width === 2 || (p && cfg.ooo)) return;
      const at = (x, f) => { c.save(); c.translate(x, y); c.scale(z, z); f(); c.restore(); };
      const gas = () => { A.rr(c, -13, -42, 26, 42, 7); A.fs(c, '#8d9aa0'); A.rr(c, -7, -51, 14, 10, 3); A.fs(c, '#6d7a80'); A.text(c, '瓦斯', 0, -22, 10, '#d7261e', { bold: 1 }); };
      const crate = (col, f) => () => { for (const k of [-14, 0, 14]) A.food(c, f, k, -25, 0.95); A.rr(c, -24, -21, 48, 21, 2); A.fs(c, col); for (const k of [-14, -5, 4, 13]) { c.fillStyle = 'rgba(43,21,16,.45)'; c.fillRect(k, -15, 5, 9); } };
      const tub = () => { for (const [a, b] of [[-10, -20], [8, -21], [-2, -27]]) { A.oval(c, a, b, 13, 5, '#fff', 1.6); } c.beginPath(); c.moveTo(-26, -20); c.lineTo(26, -20); c.lineTo(20, 0); c.lineTo(-20, 0); c.closePath(); A.fs(c, '#e0261c'); };
      const fan = () => { A.line(c, [[0, 0], [0, -26]], INK, 6); A.rr(c, -12, -5, 24, 5, 2); A.fs(c, '#3d4d63'); A.circ(c, 0, -38, 17, '#dce9ea'); for (const a of [0, 2.1, 4.2]) A.oval(c, Math.cos(a) * 7, -38 + Math.sin(a) * 7, 7.5, 4, '#2f8f6b', 1.4, a); A.circ(c, 0, -38, 3, '#d7261e', 1.4); };
      const W = this.W;
      c.fillStyle = 'rgba(60,110,120,.16)'; c.beginPath(); c.ellipse(W * 0.5, L.yd - 28, p ? 50 : 100, p ? 9 : 14, 0, 0, 7); c.fill();
      if (cfg.ooo) { at(34, gas); if (cfg.rob <= 8) { at(92, crate('#2363b5', 'cabbage')); at(190, tub); } return; }
      at(W * 0.06, gas); at(W * (p ? 0.14 : 0.1), gas); at(W * (p ? 0.31 : 0.21), crate('#2363b5', 'cabbage')); at(W * (p ? 0.5 : 0.34), tub);
      at(W * (p ? 0.68 : 0.62), crate('#e08a1e', 'chili')); if (!p) at(W * 0.72, crate('#2f8f4a', 'garlic')); at(W * (p ? 0.88 : 0.88), fan);
    }
    bake(L) {
      const b = document.createElement('canvas'); b.width = this.cv.width; b.height = this.cv.height;
      const c = b.getContext('2d'), W = this.W, H = this.H, p = this.phone; c.scale(this.px, this.px);
      // 夜晚的街
      c.fillStyle = '#26312f'; c.fillRect(0, 0, W, L.ys + 2);
      c.fillStyle = '#39443f'; c.fillRect(0, L.ys - 30, W, 32);
      for (let x = 10; x < W; x += 46) { c.fillStyle = '#d9d2a0'; c.fillRect(x, L.ys - 18, 22, 2.5); }
      // 對街市場
      const mx = L.market, mw = p ? 150 : 270, m0 = Math.min(W - mw - 4, mx - mw / 2), base = L.ys - 28;
      A.rr(c, m0, 14, mw, base - 12, 2); A.fs(c, '#f2c879');
      for (let i = 0; i < mw / 15; i++) { c.fillStyle = i % 3 === 0 ? '#d7261e' : i % 3 === 1 ? '#fff' : '#2363b5'; c.beginPath(); c.moveTo(m0 + i * 15, 4); c.lineTo(m0 + i * 15 + 15, 4); c.lineTo(m0 + i * 15 + 13, 17); c.lineTo(m0 + i * 15 - 2, 17); c.fill(); }
      A.rr(c, m0 + mw / 2 - (p ? 36 : 54), 2, p ? 72 : 108, p ? 18 : 24, 3); A.fs(c, '#0f6b43'); A.text(c, p ? '對街市場' : '對街市場 30 拍', m0 + mw / 2, p ? 11.5 : 14.5, p ? 14 : 17, '#fff', { sign: 1 });
      ['cabbage', 'fish', 'lobster', 'chili', 'crab', 'garlic', 'clam', 'egg'].slice(0, p ? 5 : 8).forEach((f, i, l) => A.food(c, f, m0 + 16 + (i * (mw - 32)) / (l.length - 1), base - 4, p ? 0.75 : 0.95));
      for (let i = 0; i < (p ? 3 : 5); i++) { const x = m0 + 14 + (i * (mw - 28)) / (p ? 2 : 4); const g = c.createRadialGradient(x, 22, 1, x, 22, 26); g.addColorStop(0, 'rgba(255,236,150,.8)'); g.addColorStop(1, 'rgba(255,236,150,0)'); c.fillStyle = g; c.fillRect(x - 26, 0, 52, 50); A.circ(c, x, 22, 3, '#fffbe0', 1); }
      // 牆：白磁磚
      c.fillStyle = '#f3f1e4'; c.fillRect(0, L.ys, W, L.yw - L.ys);
      c.strokeStyle = '#d5d8c8'; c.lineWidth = 1; for (let y = L.ys; y < L.yw; y += 12) { A.line(c, [[0, y], [W, y]], '#d9dccb', 1); } for (let x = 0; x < W; x += 12) A.line(c, [[x, L.ys], [x, L.yw]], '#d9dccb', 1);
      c.fillStyle = 'rgba(190,140,60,.16)'; c.fillRect(0, L.yw - 22, W, 22);
      A.line(c, [[0, L.ys], [W, L.ys]], INK, 3);
      // 門口
      const [d0, d1] = L.door; c.fillStyle = '#39443f'; c.fillRect(d0, L.ys - 2, d1 - d0, L.yw - L.ys + 2); c.fillStyle = '#6b6f62'; c.fillRect(d0, L.ys + 12, d1 - d0, L.yw - L.ys - 12);
      A.line(c, [[d0, L.ys], [d0, L.yw]], INK, 4); A.line(c, [[d1, L.ys], [d1, L.yw]], INK, 4);
      // 冰箱
      const fw = p ? 38 : 74, fh = L.yw - L.ys - (p ? 6 : 8), fx = L.fridge - fw / 2, fy = L.yw - fh; A.rr(c, fx, fy, fw, fh, 4); A.fs(c, '#6fb7cf', 2.5); A.line(c, [[fx, fy + fh * 0.36], [fx + fw, fy + fh * 0.36]], INK, 2); A.line(c, [[fx + 7, fy + fh * 0.48], [fx + 7, fy + fh * 0.7]], INK, 4);
      A.text(c, '冰箱', L.fridge + 2, fy + fh * 0.19, p ? 13 : 18, '#fff', { bold: 1, halo: INK, hw: 3 }); A.text(c, '6 拍', L.fridge + 3, fy + fh * 0.62, p ? 11 : 15, INK, { bold: 1 });
      // 廚房地磚
      const t = p ? 24 : 32; for (let y = L.yw, r = 0; y < L.yd; y += t, r++) for (let x = 0, q = 0; x < W; x += t, q++) { c.fillStyle = (r + q) % 2 ? '#a9d3bd' : '#c3e2cd'; c.fillRect(x, y, t, t); }
      A.line(c, [[0, L.yw], [W, L.yw]], INK, 3);
      this.props(c, L);
      // 用餐區
      for (let y = L.yd, r = 0; y < H; y += t, r++) for (let x = 0, q = 0; x < W; x += t, q++) { c.fillStyle = (r + q) % 2 ? '#b3492f' : '#c1573a'; c.fillRect(x, y, t, t); }
      A.line(c, [[0, L.yd], [W, L.yd]], INK, 3);
      for (const x of L.tables) for (const k of [-1, 1]) { const sx = x + k * (p ? 25 : 36), sy = L.yd + (p ? 66 : 70); A.rr(c, sx - 11, sy - 6, 22, 14, 3); A.fs(c, '#e0261c'); }
      if (!p) for (const [x, col] of [[295, '#2f8f4a'], [505, '#2f8f4a'], [718, '#c98a1b']]) { A.rr(c, x - 24, H - 30, 48, 24, 2); A.fs(c, col); A.text(c, '啤酒', x, H - 17, 14, '#fff', { bold: 1 }); }
      this.bg = b;
    }
  }
  window.KitchenScene = Scene;
})();
