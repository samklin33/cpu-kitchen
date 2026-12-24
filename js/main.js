/* 遊戲流程：關卡、點菜單、自由廚房。時間一律由 sim.js 算。 */
(function () {
  'use strict';
  const S = window.KitchenSim, L = window.KitchenLevels, A = window.KitchenArt, snd = window.KitchenSound;
  const $ = (q) => document.querySelector(q);
  const sheet = $('#sheet'), say = $('#say'), scene = new window.KitchenScene($('#cv'));
  const h = (tag, at, ...kids) => {
    const e = document.createElement(tag);
    for (const k in at || {}) {
      if (k === 'on') e.addEventListener('click', at.on);
      else if (k === 'style') e.style.cssText = at[k];
      else if (at[k] === true) e.setAttribute(k, '');
      else if (at[k] !== false && at[k] != null) e.setAttribute(k, at[k]);
    }
    for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c);
    return e;
  };
  const p = (s, cls) => h('p', { class: cls }, s);
  const btn = (s, on, cls, at) => h('button', Object.assign({ type: 'button', class: cls || 'go', on }, at), s);

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('cpu-kitchen') || '{}') || {}; } catch (e) { /* 沙盒裡沒得存 */ }
  const save = () => { try { localStorage.setItem('cpu-kitchen', JSON.stringify(saved)); } catch (e) { /* 同上 */ } };

  const WHERE = [
    ['work', '有在做事', '#4fa83d'], ['data', '等醬', '#e0261c'], ['mem', '等料', '#ff8a14'],
    ['branch', '等人點菜／猜錯', '#3a6fd8'], ['crew', '人手不夠', '#8a4b22'],
  ];

  const g = { lv: 0, phase: 'home', picks: [], cuts: [], order: [0, 1, 2, 3, 4, 5, 6], held: null, guesses: [], base: null, res: null };
  const lvl = () => L.levels[g.lv - 1];

  // ---------- 分頁（桌號牌） ----------
  function tabs() {
    const t = $('#tabs'), night = g.lv === 'stall'; t.replaceChildren(); document.body.classList.toggle('night', night); $('#cv').hidden = night; $('#cv2').hidden = !night;
    $('h1').replaceChildren(h('span', {}, night ? '一人' : 'CPU'), night ? '宵夜攤' : '熱炒店');
    (night ? window.StallSim.LEVELS : L.levels).forEach((l) => {
      const st = saved[l.id] || 0;
      t.append(h('button', { type: 'button', class: 'plate', 'aria-current': (night ? stall.g.l === l : g.lv === l.id) ? 'page' : false, 'aria-label': `第 ${night ? l.id - 6 : l.id} 關 ${l.title}${st ? `，${st} 個讚` : ''}`, on: () => (night ? openStall(l.id) : openLevel(l.id)) },
        h('b', {}, night ? l.id - 6 : l.id), h('i', { 'aria-hidden': 'true' }, '●'.repeat(st) + '○'.repeat(3 - st))));
    });
    t.append(h('button', { type: 'button', class: 'plate free moon', on: () => (night ? home() : openStall((window.StallSim.LEVELS.find((l) => !saved[l.id]) || { id: 7 }).id)) }, h('b', {}, night ? '回熱炒店' : '宵夜攤')));
    if (!night) t.append(h('button', { type: 'button', class: 'plate free', 'aria-current': g.lv === 9 ? 'page' : false, on: openFree }, h('b', {}, '自由廚房')));
  }

  function show(...kids) {
    const k = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.k;
    const inSheet = sheet.contains(document.activeElement);
    sheet.replaceChildren(...kids.flat(9).filter(Boolean));
    if (k) { const e = sheet.querySelector(`[data-k="${k}"]`); if (e) e.focus({ preventScroll: true }); }
    else if (inSheet) { const e = sheet.querySelector('h2'); if (e) { e.tabIndex = -1; e.focus({ preventScroll: true }); } }
  }
  function look(el) { const r = el.getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * 0.75) el.scrollIntoView({ block: 'start', behavior: scene.calm ? 'auto' : 'smooth' }); }
  const head = (no, title) => h('div', { class: 'head' }, h('span', { class: 'no' }, no), h('h2', {}, title));
  const boss = (s) => h('p', { class: 'boss' }, h('b', {}, '老闆娘'), s);

  // ---------- 開跑 ----------
  function play(res, par, done, regular) {
    setBar(true); lastSay = 0; talk('開火！');
    scene.onEnd = () => { setBar(false); done(); };
    scene.load(res, { par, regulars: { on: regular } });
    $('#bPlay').textContent = '暫停';
    look($('.stage'));
  }
  function setBar(on) { document.querySelectorAll('#bar button').forEach((b) => { if (b.id !== 'bSpeed') b.disabled = !on; }); }

  let lastSay = 0, lastTxt = '';
  function talk(s, force) {
    const now = performance.now(); if (s === lastTxt || (!force && now - lastSay < 1100)) return;
    say.textContent = lastTxt = s; lastSay = now;
  }
  const nm = (id, snap) => { const x = snap.insts.find((q) => q.id === id); return x ? scene.res.prog[x.pc].n : ''; };
  scene.onBeat = (snap) => {
    if (!scene.res || scene.loop) return;
    const pr = scene.res.prog, walk = snap.insts.find((x) => x.st === 'MEM' && x.lvl > 1 && x.el === 1);
    if (walk) { if (walk.lvl === 3) snd.play('market'); talk(walk.lvl === 3 ? `「${pr[walk.pc].n}」檯面沒有，冰箱也沒有，去市場！` : `「${pr[walk.pc].n}」檯面沒有，去冰箱拿。`); return; }
    if (snap.insts.some((x) => x.st === 'EX' && pr[x.pc].op === 'add')) snd.play('sizzle');
    const w = snap.insts.find((x) => x.wait === 'data' && x.st === 'ID');
    if (w) { talk(`「${pr[w.pc].n}」在等醬，後面全部塞住。`); return; }
    if (snap.insts.some((x) => x.wait === 'rob')) { talk('出菜台滿了，新單子放不進來。'); return; }
    if (snap.cause === 'branch' && scene.res.cfg.predictor === 'stall') { talk('客人還沒決定，全廚房看著他。'); return; }
    if (snap.cause === 'crew') { talk(scene.res.cfg.crew[4] === 0 ? '火哥一個人從頭跑到尾，下一張單沒人接。' : '有人手上兩件事，後面在等他。'); }
  };
  scene.onEvent = (e, x) => {
    if (e.k === 'commit') snd.play('commit');
    if (e.k === 'fwd') { snd.play('fwd'); if (!scene.loop) talk(e.path === 'EX' ? '剛起鍋的醬，直接遞給隔壁！' : '要上菜了，醬先丟回去給炒鍋！'); }
    if (e.k === 'flush') { snd.play('flush'); talk(`猜錯！做到一半的 ${e.ids.length} 份倒掉。`, true); }
    if (e.k === 'issue' && e.early && !scene.loop && x) talk(`「${scene.res.prog[x.pc].n}」料齊了，先炒！`);
  };

  // ---------- 關卡 ----------
  function openLevel(id) {
    Object.assign(g, { lv: id, phase: 'intro', picks: [], cuts: [], order: [0, 1, 2, 3, 4, 5, 6], held: null, guesses: [], res: null, tries: {} });
    const l = lvl(), pr = L.program(l);
    g.base = S.run(pr.src, L.setup(l, []), pr.mem);
    scene.idle(); scene.res = g.base; scene.t = 0; scene.load(g.base, {}); scene.playing = false; scene.ended = false; setBar(false);
    say.textContent = lastTxt = '今天的單子已經夾好了。';
    tabs(); render();
  }
  function crewFromCuts() { let k = 0; return [0, 1, 2, 3, 4].map((i) => { if (i && g.cuts.includes(i)) k++; return k; }); }
  function currentCfg() {
    const l = lvl();
    if (l.ui === 'crew') return L.setup(l, [], { crew: crewFromCuts() });
    if (l.ui === 'predict' && g.picks.includes('self')) return L.setup(l, g.picks, { script: { [L.UNCLE_PC]: g.guesses.slice() } });
    return L.setup(l, g.picks);
  }
  const starsOf = (l, c) => l.goal.filter((x) => c <= x).length;

  function cook() {
    const l = lvl();
    if (l.ui === 'order') { const bad = L.wrongDish(S, g.order); if (bad) { g.phase = 'wrong'; g.bad = bad; snd.play('bad'); render(); return; } }
    const pr = L.program(l, g.order);
    g.res = S.run(pr.src, currentCfg(), pr.mem);
    g.phase = 'run'; render();
    play(g.res, l.goal[0] * 1.25, () => {
      g.phase = 'result'; const st = starsOf(l, g.res.cycles);
      if (st > (saved[l.id] || 0)) { saved[l.id] = st; save(); tabs(); }
      snd.play(st ? 'good' : 'bad'); talk(st ? '收工！客人吃得很滿意。' : '客人還是在敲碗……', true); render(); look(sheet);
    }, l.id === 5);
  }

  function where(res) {
    const c = res.stats.cause;
    const parts = WHERE.filter(([k]) => c[k]);
    return h('div', { class: 'where' }, h('div', { class: 'stack', 'aria-hidden': 'true' }, parts.map(([k, , col]) => h('span', { style: `flex:${c[k]};background:${col}` }))),
      h('p', { class: 'legend' }, parts.map(([k, name, col]) => h('span', {}, h('i', { style: `background:${col}` }), `${name} ${c[k]} 拍`))));
  }
  const cpi = (r) => (r.cycles / r.stats.commits).toFixed(1);

  function render() {
    const l = lvl(), no = `第 ${l.id} 桌`;
    if (g.phase === 'intro') {
      show(head(no, l.title), p(l.intro), l.id === 4 && p('檯面上一種料固定放哪格，是用編號算的。蔥和蒜剛好算到同一格。', 'tiny'),
        btn('開店看看', () => { g.phase = 'base'; render(); play(g.base, l.goal[0], () => { g.phase = 'shop'; talk('老闆娘走進廚房了。', true); render(); look(sheet); }, l.id === 5); }),
        saved[l.id] && btn('看過了，直接改菜單', () => { g.phase = 'shop'; render(); }, 'ghost'));
    } else if (g.phase === 'base' || g.phase === 'run') {
      show(head(no, l.title), p(g.phase === 'base' ? '看看是誰拖住大家。' : '改好了，再來一次！', 'big'), p(`${g.base.stats.commits} 張單，${g.phase === 'base' ? '還沒改之前的樣子。' : `沒改之前要 ${g.base.cycles} 拍。`}`),
        p('嫌慢可以調速度，或直接看結果。', 'tiny'));
    } else if (g.phase === 'shop' || g.phase === 'wrong') shop(l, no);
    else result(l, no);
  }

  function shop(l, no) {
    const tgt = h('p', { class: 'goal' }, `目標：${l.goal[0]} 拍內`, h('small', {}, `三個讚：${l.goal[2]} 拍`));
    let ui, ready = true, go = '開火！';
    if (l.ui === 'crew') { ui = crewUI(); ready = g.cuts.length > 0; if (!ready) go = '先切一刀'; }
    else if (l.ui === 'order') ui = orderUI();
    else {
      const spent = l.options.filter((o) => g.picks.includes(o.id)).reduce((a, o) => a + o.price, 0);
      ui = [h('div', { class: 'menu', role: 'group', 'aria-label': '升級菜單' }, l.options.map((o) => {
        const on = g.picks.includes(o.id), t = g.tries[o.id];
        return h('button', { type: 'button', class: 'strip', 'aria-pressed': String(on), 'data-k': o.id, on: () => pick(l, o) },
          h('span', { class: 'tick', 'aria-hidden': 'true' }), h('span', { class: 'nm' }, h('b', {}, o.name), h('small', {}, o.sub)),
          h('span', { class: 'pr' }, o.price ? '$' + o.price : '免費', t && h('small', {}, t + ' 拍')));
      })), l.budget && p(g.note || `已花 $${spent}，還剩 $${l.budget - spent}`, 'tiny')];
      ready = g.picks.length > 0; if (!ready) go = '先勾一個';
      if (l.ui === 'predict' && g.picks.includes('self')) { ui.push(guessUI()); ready = g.guesses.length === 12; if (!ready) go = '先把十二次猜完'; }
    }
    show(head(no, l.title), g.phase === 'wrong' ? h('p', { class: 'oops' }, h('b', {}, '上錯菜！'), `照這個順序，「${g.bad}」會拿到別人的料。看清楚碟子顏色再換。`) : boss(l.rant),
      p(l.shop), ui, h('div', { class: 'foot' }, tgt, btn(go, cook, 'go', { disabled: !ready, 'data-k': 'go' })));
  }
  function pick(l, o) {
    g.note = null;
    if (g.picks.includes(o.id)) g.picks = g.picks.filter((x) => x !== o.id);
    else if (!l.budget) g.picks = [o.id];
    else {
      const next = g.picks.filter((x) => !o.group || l.options.find((q) => q.id === x).group !== o.group).concat(o.id);
      const cost = l.options.filter((q) => next.includes(q.id)).reduce((a, q) => a + q.price, 0);
      if (cost > l.budget) { g.note = `這樣要 $${cost}，錢不夠啦！先退掉別的。`; } else g.picks = next;
    }
    render();
  }

  const JOBS = ['接單', '備料', '開炒', '拿料', '上菜'], MAN = ['#d7261e', '#2363b5', '#2f8f4a'];
  function crewUI() {
    const crew = crewFromCuts(), n = Math.max(...crew) + 1;
    const cnt = [0, 1, 2].map((k) => crew.filter((x) => x === k).length).slice(0, n);
    return h('div', { class: 'crew' }, h('div', { class: 'jobs' }, JOBS.map((j, i) => [
      i > 0 && h('button', { type: 'button', class: 'cut', 'aria-pressed': String(g.cuts.includes(i)), 'aria-label': `在${JOBS[i - 1]}和${j}之間切開`, 'data-k': 'cut' + i, on: () => {
        g.note = null;
        if (g.cuts.includes(i)) g.cuts = g.cuts.filter((x) => x !== i); else if (g.cuts.length < 2) g.cuts = g.cuts.concat(i); else g.note = '三個人最多切兩刀，先收回一刀。'; render();
      } }),
      h('span', { class: 'job', style: `background:${MAN[crew[i]]}` }, j)])),
    p(g.note || (n === 1 ? '現在：一個人做五件事。' : `現在 ${n} 個人，各做 ${cnt.join('、')} 件事。`), 'tiny'));
  }
  function dot(r) { return h('i', { class: 'dot', style: `background:${A.SAUCE[r]}` }); }
  function orderUI() {
    const move = (i, d) => { const o = g.order, j = i + d; if (j < 0 || j > 6) return; [o[i], o[j]] = [o[j], o[i]]; g.phase = 'shop'; render(); };
    return h('div', {}, h('ol', { class: 'slips' }, g.order.map((k, i) => {
      const x = L.comboRound[k], prev = i ? L.comboRound[g.order[i - 1]] : L.comboRound[g.order[6]], bad = prev.op === 'lw' && S.sources(x).includes(prev.d);
      return h('li', { class: bad ? 'wait' : '' }, h('b', {}, x.n), h('span', { class: 'io' }, S.sources(x).length ? ['用', S.sources(x).map(dot)] : '搬料', '→', dot(x.d)),
        h('em', {}, bad ? '乾等' : ''),
        h('button', { type: 'button', 'aria-label': x.n + ' 往前', 'data-k': 'u' + k, disabled: i === 0, on: () => move(i, -1) }, '↑'),
        h('button', { type: 'button', 'aria-label': x.n + ' 往後', 'data-k': 'd' + k, disabled: i === 6, on: () => move(i, 1) }, '↓'));
    })), p('圓點是醬碟顏色。用到哪個碟子，就要排在裝那個碟子的單後面。', 'tiny'));
  }
  function guessUI() {
    const n = g.guesses.length, ans = [...L.UNCLE].map((c) => c === 'Y');
    const chips = ans.map((a, i) => h('span', { class: 'g ' + (i < n ? (g.guesses[i] === a ? 'ok' : 'no') : '') }, i < n ? (a ? '要' : '不要') : '？'));
    const go = (v) => { g.guesses = g.guesses.concat(v); render(); };
    const okN = g.guesses.filter((v, i) => v === ans[i]).length;
    return h('div', { class: 'guess' }, h('div', { class: 'chips' }, chips),
      n < 12 ? h('div', { class: 'ask' }, h('span', {}, `第 ${n + 1} 次：阿伯，再一杯？`), btn('要', () => go(true), 'small', { 'data-k': 'gy' }), btn('不要', () => go(false), 'small', { 'data-k': 'gn' }))
        : h('div', { class: 'ask' }, h('span', {}, `猜中 ${okN} / 12`), btn('重猜', () => { g.guesses = []; render(); }, 'small')));
  }

  function result(l, no) {
    const r = g.res, st = starsOf(l, r.cycles), order = (l.options || []).filter((o) => g.picks.includes(o.id)).map((o) => o.id), key = order.join('+');
    for (const id of order) if (order.length === 1) g.tries[id] = r.cycles;
    let msg = l.after && l.after[key];
    if (l.id === 1) { const m = Math.max(...[0, 1, 2].map((k) => crewFromCuts().filter((x) => x === k).length)); msg = m > 2 ? `有人一次包 ${m} 件事，大家都在等他。` : '沒有人超過兩件事，每兩拍出一盤。'; }
    if (l.id === 3) { const d = r.stats.cause.data; msg = d ? `四桌加起來還有 ${d} 拍在乾等。看看哪張單前面剛好是「搬料」。` : '一拍都沒浪費，鍋子沒停過。'; }
    if (key === 'self') { const m = g.guesses.filter((v, i) => v !== (L.UNCLE[i] === 'Y')).length; msg = m === 0 ? '全部猜中！你比算命仙還準。' : `阿伯那邊猜錯 ${m} 次。他是照規律來的喔。`; }
    const extra = l.id === 4 ? `檯面拿到 ${r.stats.l1} 次、冰箱 ${r.stats.l2} 次、市場 ${r.stats.mem} 次` : l.id === 5 ? `猜錯 ${r.stats.mispredicts} 次，倒掉 ${r.stats.flushed} 份` : l.id === 6 && r.cfg.ooo ? `最多同時 ${r.stats.maxRunners} 個人在跑腿` : '';
    const last = g.lv === L.levels.length;
    show(head(no, st ? '收工！' : '還是太慢'),
      h('div', { class: 'score' }, h('div', { class: 'nums' }, h('s', {}, g.base.cycles), h('span', { class: 'sr' }, '拍變成'), h('b', {}, r.cycles), h('span', {}, '拍')),
        h('div', { class: 'likes', 'aria-label': `${st} 個讚` }, [0, 1, 2].map((i) => h('i', { class: i < st ? 'on' : '', 'aria-hidden': 'true' }, '讚')))),
      p(msg || '', 'big'), extra && p(extra), where(r),
      st > 0 && h('aside', { class: 'card' }, h('h3', {}, '其實這就是…'), h('strong', {}, l.term), p(l.card), p(l.bridge, 'tiny')),
      h('div', { class: 'foot' }, btn(st ? (st < 3 ? '換個改法再拚' : '試試別的改法') : '再改一次', () => { g.phase = 'shop'; if (l.ui === 'predict') g.guesses = g.picks.includes('self') ? [] : g.guesses; render(); }, st ? 'ghost' : 'go'),
        st > 0 && btn(last ? '去宵夜攤' : '下一桌', () => (last ? openStall(7) : openLevel(g.lv + 1)))), last && st > 0 && btn('去自由廚房', openFree, 'ghost'));
  }

  // ---------- 自由廚房 ----------
  const F = { rush: 'banquet', sel: { crew: 2, fwd: 0, cache: 0, pred: 0, wide: 0, ooo: 0 }, board: {} };
  const GROUPS = {
    crew: ['人手', [['1 人', { crew: [0, 0, 0, 0, 0] }], ['3 人', { crew: [0, 0, 1, 1, 2] }], ['5 人', { crew: L.FULL }]]],
    fwd: ['遞醬', [['不遞', { fwdEX: false, fwdMEM: false }], ['隔壁遞', { fwdEX: true, fwdMEM: false }], ['兩招都會', { fwdEX: true, fwdMEM: true }]]],
    cache: ['檯面', [['4 格', { cache: L.BOX.small }], ['8 格', { cache: L.BOX.big }], ['4 格隨便放', { cache: L.BOX.free }], ['整箱搬', { cache: L.BOX.crate }]]],
    pred: ['猜單', [['乖乖等', { predictor: 'stall' }], ['猜不要', { predictor: 'nt' }], ['照上次', { predictor: '1bit' }], ['算命仙', { predictor: '2bit' }]]],
    wide: ['炒菜線', [['1 條', { width: 1 }], ['2 條', { width: 2 }]]],
    ooo: ['出菜台', [['照順序炒', { ooo: false }], ['插隊 4 格', { ooo: true, rob: 4 }], ['插隊 8 格', { ooo: true, rob: 8 }], ['插隊 12 格', { ooo: true, rob: 12 }]]],
  };
  const DEF = { crew: 2, fwd: 0, cache: 0, pred: 0, wide: 0, ooo: 0 };
  function locked(k) { return (k === 'crew' && (F.sel.wide || F.sel.ooo)) || (k === 'fwd' && F.sel.ooo); }
  function label(sel) {
    const s = [];
    for (const k in GROUPS) { if ((k === 'crew' && (sel.wide || sel.ooo)) || (k === 'fwd' && sel.ooo)) continue; if (sel[k] !== DEF[k]) s.push(GROUPS[k][1][sel[k]][0] + (k === 'wide' ? '線' : '')); }
    return s.join('＋') || '五個人，什麼都沒買';
  }
  function openFree() {
    g.lv = 9; tabs(); scene.idle(); setBar(false); say.textContent = lastTxt = '要怎麼改隨便你，錢老闆娘出。'; renderFree(false);
  }
  function runFree(sel) {
    const r = L.rush[F.rush], cfg = {};
    for (const k in GROUPS) Object.assign(cfg, GROUPS[k][1][sel[k]][1]);
    const res = S.run(r.src, cfg, r.mem), list = (F.board[F.rush] = F.board[F.rush] || []), name = label(sel);
    renderFree(true);
    play(res, Math.min(...list.map((x) => x.c), res.cycles) * 1.5, () => {
      if (!list.some((x) => x.name === name)) list.push({ name, c: res.cycles, sel: Object.assign({}, sel), cpi: cpi(res) });
      F.now = { rush: F.rush, name, res }; snd.play('good'); talk(`${res.cycles} 拍收工。`, true); if (g.lv === 9) { renderFree(false); look(sheet); }
    }, F.rush === 'regulars');
  }
  function renderFree(running) {
    const list = (F.board[F.rush] || []).slice().sort((a, b) => a.c - b.c), max = Math.max(1, ...list.map((x) => x.c));
    const now = F.now && F.now.rush === F.rush && !running ? F.now : null;
    show(head('包場', '自由廚房'),
      now && h('div', { class: 'score' }, h('div', { class: 'nums' }, h('b', {}, now.res.cycles), h('span', {}, `拍，平均 ${cpi(now.res)} 拍一盤`))), now && where(now.res),
      list.length > 0 && h('ol', { class: 'board' }, list.map((x) => h('li', { class: now && now.name === x.name ? 'me' : '' },
        h('button', { type: 'button', disabled: running, 'aria-label': `重播 ${x.name}，${x.c} 拍`, on: () => { F.sel = Object.assign({}, x.sel); runFree(F.sel); } }, h('span', { class: 'bn' }, x.name), h('span', { class: 'bb' }, h('i', { style: `width:${(x.c / max) * 100}%` })), h('b', {}, x.c))))),
      list.length > 0 && !running && p('點一列可以重播那次。', 'tiny'),
      running && p('嫌慢可以調速度，或直接看結果。', 'tiny'),
      running ? null : [      h('fieldset', { class: 'grp rush', disabled: running }, h('legend', {}, '今晚的客人'), Object.entries(L.rush).map(([k, r]) => h('button', { type: 'button', 'aria-pressed': String(F.rush === k), 'data-k': 'r' + k, on: () => { F.rush = k; scene.idle(); renderFree(false); } }, r.name))),
      p(L.rush[F.rush].hint, 'tiny'),
      Object.entries(GROUPS).map(([k, [name, opts]]) => h('fieldset', { class: 'grp', disabled: running || !!locked(k) }, h('legend', {}, name), opts.map((o, i) => h('button', { type: 'button', 'aria-pressed': String(F.sel[k] === i && !locked(k)), 'data-k': k + i, on: () => { F.sel[k] = i; renderFree(false); } }, o[0])),
        locked(k) && h('small', {}, k === 'crew' ? '這種廚房要滿編' : '插隊廚房本來就會遞')))],
      !running && h('div', { class: 'foot stick' }, btn(list.length ? '同一批客人，再來！' : '開火！', () => runFree(F.sel), 'go', { 'data-k': 'go' })));
  }

  // ---------- 首頁 ----------
  function home() {
    g.lv = 0; tabs(); setBar(false);
    const r = L.rush.banquet;
    scene.load(S.run(r.src, { ooo: true, rob: 8, predictor: '2bit', cache: L.BOX.small }, r.mem), { par: 400, loop: true });
    say.textContent = '歡迎光臨，內用裡面坐！';
    const next = L.levels.find((l) => !saved[l.id]);
    show(head('本店', '廚房快要炸了'), p('單子一直來，客人一直催。你是新來的店長，每一關找出是誰拖住大家，再決定錢花在哪。', 'big'),
      p('一共六桌。每桌先看它爛，再把它修好。打烊後還有五攤宵夜。'), p('（這間店的運作方式，跟你電腦裡某個東西一模一樣。）', 'tiny'),
      btn(next && next.id > 1 ? `從第 ${next.id} 桌繼續` : '開店', () => openLevel(next ? next.id : 1)), btn('去宵夜攤：一個人顧全部', () => openStall(7), 'ghost'), btn('直接去自由廚房', openFree, 'ghost'));
  }

  // ---------- 控制列 ----------
  const SPD = ['慢', '普通', '快'];
  $('#bPlay').onclick = () => { now().playing = !now().playing; $('#bPlay').textContent = now().playing ? '暫停' : '繼續'; };
  $('#bStep').onclick = () => { $('#bPlay').textContent = '繼續'; now().step(); };
  $('#bSpeed').onclick = () => { stall.scene.speed = scene.speed = (scene.speed + 1) % 3; $('#bSpeed').textContent = '速度：' + SPD[scene.speed]; };
  $('#bSkip').onclick = () => now().skip();
  $('#mute').onclick = () => { const on = snd.toggle(); $('#mute').textContent = '聲音：' + (on ? '開' : '關'); $('#mute').setAttribute('aria-pressed', String(on)); };

  const now = () => (g.lv === 'stall' ? stall.scene : scene);
  const stall = window.KitchenStall({ h, p, btn, show, head, boss, snd, saved, save, look, talk, setBar, tabs, sheet, home, openStall });
  function openStall(id) { g.lv = 'stall'; scene.idle(); stall.open(id); tabs(); }

  window.__kitchen = { g, scene, F, stall };
  home();
})();
