/* 二店「一人宵夜攤」的模擬：只有一個師傅（一顆 MCU），要同時顧很多事。
   只算時間，不碰畫面。每一拍吐一格 frame，畫面照著播。 */
(function (root) {
  'use strict';

  /** 多工：tasks [{id,name,who,at,pri,prog:[['work',n],['lock',r],['unlock',r]]}]
   *  o: {policy:'fifo'|'rr'|'pri', q 時間片, sw 換手成本, inherit, hold 拿著鎖就不換人} */
  function multitask(tasks, o) {
    const T = tasks.map((t, i) => ({ ...t, i, pc: 0, n: 0, state: 'away', held: [], done: null, total: t.prog.reduce((a, p) => a + (p[0] === 'work' ? p[1] : 0), 0), did: 0 }));
    const locks = {}, frames = [], sw = o.sw || 0, max = o.max || 400; let t = 0, cur = null, last = null, slice = 0, queue = [], swaps = 0;
    const eff = (x) => { let p = x.pri || 0; if (o.inherit) for (const y of T) if (y.state === 'block' && x.held.includes(y.want)) p = Math.max(p, eff(y)); return p; };
    const arrive = () => { for (const x of T) if (x.state === 'away' && x.at <= t) { x.state = 'wait'; queue.push(x); } };
    const emit = (kind, x, say) => {
      frames.push({ t, kind, row: x ? x.i : -1, say, act: T.map((y) => ({ state: y === x && kind === 'work' ? 'run' : y.state, p: y.did / y.total, held: y.held.slice(), want: y.want, done: y.done })) }); t++; arrive();
    };
    // 往前推不花時間的動作；拿不到就卡住
    const settle = (x) => {
      while (x.pc < x.prog.length) {
        const [op, v] = x.prog[x.pc];
        if (op === 'work') { if (x.n < v) return true; x.pc++; x.n = 0; continue; }
        if (op === 'lock') { if (locks[v] && locks[v] !== x) { x.state = 'block'; x.want = v; queue = queue.filter((y) => y !== x); return false; } locks[v] = x; x.held.push(v); x.pc++; continue; }
        locks[v] = null; x.held = x.held.filter((r) => r !== v); x.pc++;
        for (const y of T) if (y.state === 'block' && y.want === v) { y.state = 'wait'; y.want = null; queue.push(y); }
      }
      x.state = 'done'; x.done = t; queue = queue.filter((y) => y !== x); return false;
    };
    const choose = () => {
      if (!queue.length) return null;
      const on = cur && queue.includes(cur);
      if (o.policy === 'pri') { if (on && o.hold && cur.held.length) return cur; return queue.slice().sort((a, b) => eff(b) - eff(a) || (b === cur) - (a === cur) || a.at - b.at)[0]; }
      if (on && (o.policy === 'fifo' || slice < o.q)) return cur;
      if (on) { queue = queue.filter((y) => y !== cur); queue.push(cur); }
      slice = 0; return queue[0];
    };
    arrive();
    while (t < max && T.some((x) => x.state !== 'done')) {
      const x = choose();
      if (!x) { if (T.some((y) => y.state === 'away')) { emit('idle', null, '沒事做'); continue; } for (let k = 0; k < 8; k++) emit('stuck', null, '兩個都在等對方放手'); return finish(true); }
      if (x !== cur) slice = 0;
      cur = x;
      if (!settle(x)) continue;
      if (last && last !== x && sw) { swaps++; last = x; for (let k = 0; k < sw; k++) emit('sw', null, '洗鍋換手'); continue; }
      if (last !== x) { if (last) swaps++; last = x; }
      x.n++; x.did++; slice++; emit('work', x, null); settle(x);
    }
    return finish(t >= max);
    function finish(stuck) { return { frames, stuck, end: t, swaps, tasks: T.map((x) => ({ id: x.id, name: x.name, at: x.at, done: x.done, took: x.done == null ? null : x.done - x.at })) }; }
  }

  /** 電話：mode 'poll' 每 every 拍看一次（看一次 1 拍），或 'irq' 響了就放下鍋子（進出各 1 拍） */
  function phone(o) {
    const { work, rings, patience, talk } = o, calls = rings.map((at) => ({ at, state: 'away' })), frames = []; let t = 0, did = 0, since = 0, polls = 0;
    const emit = (kind, row, say) => {
      frames.push({ t, kind, row, say, ringing: calls.some((c) => c.state === 'ring'), p: did / work, missed: calls.filter((c) => c.state === 'lost').length, got: calls.filter((c) => c.state === 'got').length }); t++;
      for (const c of calls) { if (c.state === 'away' && c.at <= t) c.state = 'ring'; if (c.state === 'ring' && t - c.at >= patience) c.state = 'lost'; }
    };
    while ((did < work || calls.some((c) => c.state === 'away' || c.state === 'ring')) && t < 400) {
      const c = calls.find((x) => x.state === 'ring');
      if (o.mode === 'irq' && c) { emit('sw', 1, '放下鍋子'); c.state = 'got'; for (let k = 0; k < talk; k++) emit('isr', 2, '喂，宵夜攤！'); emit('sw', 1, '剛剛炒到哪？'); continue; }
      if (o.mode === 'poll' && since >= o.every) { since = 0; polls++; const hit = calls.find((x) => x.state === 'ring'); if (hit) hit.state = 'got'; emit('poll', 1, hit ? '有電話！' : '沒響，白看了'); if (hit) for (let k = 0; k < talk; k++) emit('isr', 2, '喂，宵夜攤！'); continue; }
      since++; if (did < work) { did++; emit('work', 0, null); } else emit('idle', -1, '炒完了，等電話');
    }
    return { frames, end: t, polls, missed: calls.filter((c) => c.state === 'lost').length, calls };
  }

  /** 看門狗：每道菜做完才報平安。limit 拍沒聽到就重開機，手上那道重做 */
  function watchdog(o) {
    const frames = []; let t = 0, i = 0, n = 0, quiet = 0, hung = false, used = false, resets = 0; const max = 60;
    const emit = (kind, row, say) => { frames.push({ t, kind, row, say, dish: i, p: (i + Math.min(1, n / (o.dishes[i] || 1))) / o.dishes.length, quiet, limit: o.limit }); t++; };
    while (i < o.dishes.length && t < max) {
      if (o.limit && quiet >= o.limit) { resets++; for (let k = 0; k < 3; k++) emit('reset', 2, '老闆娘：醒醒！重來！'); quiet = 0; n = 0; hung = false; continue; }
      if (!used && i === o.hangAt && n === 1) { hung = used = true; }
      quiet++;
      if (hung) { emit('hang', 1, '火哥當機了……'); continue; }
      n++; emit('work', 0, null);
      if (n >= o.dishes[i]) { i++; n = 0; quiet = 0; }
    }
    return { frames, end: t, resets, done: i >= o.dishes.length };
  }

  /* ---------- 五關 ---------- */
  const W = (n) => ['work', n], L = (r) => ['lock', r], U = (r) => ['unlock', r];
  const CALL = { work: 36, rings: [13, 21, 34, 43], patience: 4, talk: 2 };
  const ORDERS = [
    { id: 'a', name: '佛跳牆', who: 'uncle', at: 0, prog: [W(18)] }, { id: 'b', name: '燙青菜', who: 'c2', at: 1, prog: [W(2)] },
    { id: 'c', name: '蛋花湯', who: 'c3', at: 2, prog: [W(3)] }, { id: 'd', name: '炒飯', who: 'c4', at: 3, prog: [W(4)] }];
  const VIP = [
    { id: 'low', name: '擦桌子', who: 'kid', at: 0, pri: 1, prog: [W(1), L('鍋'), W(5), U('鍋'), W(2)] },
    { id: 'mid', name: '陪聊天', who: 'uncle', at: 4, pri: 2, prog: [W(22)] },
    { id: 'high', name: '里長的菜', who: 'c3', at: 3, pri: 3, prog: [L('鍋'), W(4), U('鍋')] }];
  const pair = (order, [px, py, at]) => [
    { id: 'x', name: '炒麵', who: 'chop', at: 0, prog: [W(px), L('鍋'), W(3), L('鏟'), W(3), U('鏟'), U('鍋')] },
    { id: 'y', name: '炒米粉', who: 'serve', at, prog: order ? [W(py), L('鍋'), W(3), L('鏟'), W(3), U('鏟'), U('鍋')] : [W(py), L('鏟'), W(3), L('鍋'), W(3), U('鍋'), U('鏟')] }];
  // 十個晚上：[炒麵備料, 炒米粉備料, 炒米粉幾拍後來]
  const NIGHTS = [[1, 1, 0], [2, 1, 1], [3, 2, 2], [4, 1, 0], [1, 3, 3], [2, 4, 5], [5, 2, 1], [3, 1, 4], [4, 3, 6], [6, 2, 2]];
  const DOG = { dishes: [3, 7, 2, 4, 3], hangAt: 2 };
  const avg = (r) => r.tasks.reduce((a, x) => a + x.took, 0) / r.tasks.length;
  const nights = (order, q) => NIGHTS.map((k) => multitask(pair(order, k), { policy: 'rr', q }).stuck);

  /** 每關的 run(選項) 回傳 {res, score, unit, line}；score 越小越好 */
  const LEVELS = [
    {
      id: 7, title: '電話一直響', stars: { irq: 3 }, term: '中斷 interrupt', rows: ['炒菜', '看電話', '講電話'],
      intro: '宵夜攤只有火哥一個人。他要炒完一大鍋，外送電話又不知道什麼時候會響，響四拍沒接就掛掉。', rant: '一直回頭看電話，菜要炒到什麼時候！',
      shop: '怎麼顧電話？漏一通罰 20 拍。', base: 'p2',
      options: [{ id: 'p8', name: '少看幾次', sub: '每炒 8 拍才看一眼' }, { id: 'p4', name: '折衷一點', sub: '每炒 4 拍看一眼' }, { id: 'irq', name: '裝一個鈴鐺', sub: '響了才放下鍋子去接' }],
      run(id) { const r = phone({ ...CALL, ...(id === 'irq' ? { mode: 'irq' } : { mode: 'poll', every: +id.slice(1) }) }); return { res: r, score: r.end + 20 * r.missed, unit: '拍', line: id === 'irq' ? `一通都沒漏，也沒有白看。放下鍋子和回來各花 1 拍。` : `回頭看了 ${r.polls} 次，漏接 ${r.missed} 通。` }; },
      card: '一直回頭看叫輪詢（polling）。有事才叫你叫中斷：先記住炒到哪，處理完再接著炒。微控制器（MCU）的按鈕、UART、計時器都這樣做。',
      more: '中斷也不是萬能。電話如果每拍都響，光放下鍋子就忙不完，這時整批輪詢反而划算，高速網卡就會這樣切換。',
    },
    {
      id: 8, title: '四桌同時來', stars: { q4: 3, q12: 1 }, term: '排程 scheduling 與時間片', rows: ORDERS.map((x) => x.name),
      intro: '佛跳牆先點，要 18 拍。後面三桌都是小菜，卻只能乾等。', rant: '燙青菜等了二十拍，菜都老了！',
      shop: '讓火哥輪流做，每桌做幾拍就換人？每換一次要洗鍋 1 拍。', base: 'fifo',
      options: [{ id: 'q1', name: '做 1 拍就換', sub: '最公平' }, { id: 'q4', name: '做 4 拍再換', sub: '小菜剛好做得完' }, { id: 'q12', name: '做 12 拍再換', sub: '少洗幾次鍋' }],
      run(id) { const r = multitask(ORDERS, id === 'fifo' ? { policy: 'fifo', sw: 1 } : { policy: 'rr', q: +id.slice(1), sw: 1 }); return { res: r, score: avg(r), unit: '拍', what: '平均每桌等', line: `洗鍋 ${r.swaps} 次，全部做完花 ${r.end} 拍。燙青菜等 ${r.tasks[1].took} 拍。` }; },
      card: '作業系統就是這樣讓一顆 CPU 看起來同時做很多事。每人做一小段叫時間片，洗鍋就是 context switch。',
      more: '時間片太長，小事要等大事；太短，時間都花在換手。注意總時間沒有變少，變少的是大家等的時間。',
    },
    {
      id: 9, title: '里長被晾在旁邊', stars: { inherit: 3, hold: 2 }, term: '優先權反轉 priority inversion', rows: VIP.map((x) => x.name),
      intro: '火哥會先做最重要的事：里長的菜 > 陪大叔聊天 > 擦桌子。鍋子只有一把，擦桌子那件事先拿走了。', rant: '里長明明最重要，怎麼是大叔先？！',
      shop: '里長在等鍋，鍋在擦桌子那邊，擦桌子又一直被大叔插隊。怎麼解？', base: 'none',
      options: [{ id: 'up', name: '里長再調高', sub: '變成超級無敵優先' }, { id: 'inherit', name: '借牌子', sub: '誰卡住里長，就先借用里長的優先權' }, { id: 'hold', name: '拿著鍋就不准插隊', sub: '不管多急都等他用完' }],
      run(id) { const r = multitask(VIP.map((x) => (id === 'up' && x.id === 'high' ? { ...x, pri: 99 } : x)), { policy: 'pri', inherit: id === 'inherit', hold: id === 'hold' }); const w = r.tasks[2].took; return { res: r, score: w, unit: '拍', what: '里長等了', line: id === 'up' ? '完全沒差。里長缺的是鍋子，不是優先權。' : id === 'inherit' ? '擦桌子的借到里長的牌子，趕快用完鍋就還，大叔插不了隊。' : id === 'hold' ? '這次也有效。可是真的失火時，火哥也得等鍋子用完。' : '大叔沒用到鍋子，卻把里長擋在後面。' }; },
      card: '借優先權叫 priority inheritance。1997 年火星拓荒者號在火星上一直重開機，就是這個問題，工程師從地球遠端打開這個選項才修好。',
      more: 'FreeRTOS 的 mutex 有這個功能，binary semaphore 沒有。要保護共用的東西，記得用對的那個。',
    },
    {
      id: 10, title: '你先放手', stars: { order: 3 }, term: '死結 deadlock', rows: ['炒麵', '炒米粉'],
      intro: '火哥輪流做兩道菜。炒麵先拿鍋再拿鏟，炒米粉先拿鏟再拿鍋。然後……就沒有然後了。', rant: '你們兩個是在等什麼？！',
      shop: '同樣兩道菜，連開十個晚上，備料快慢和客人來的時間每天不一樣。哪個改法最可靠？', base: 'q2',
      options: [{ id: 'q1', name: '換快一點', sub: '每 1 拍就換一道菜' }, { id: 'q5', name: '換慢一點', sub: '每 5 拍才換一道菜' }, { id: 'order', name: '規定順序', sub: '大家都先拿鍋、再拿鏟' }],
      run(id) { const order = id === 'order', q = order ? 2 : +id.slice(1), n = nights(order, q), bad = n.filter(Boolean).length, k = bad ? n.indexOf(true) : 1; const r = multitask(pair(order, NIGHTS[k]), { policy: 'rr', q }); return { res: r, score: bad, unit: '晚', what: '十個晚上卡死', line: order ? '都先拿鍋，沒鍋的人手上就不會有鏟子，永遠繞不成一圈。' : bad < 10 ? `有 ${10 - bad} 個晚上沒事，所以這種 bug 最難抓：測試時好好的，上線才出事。` : '每晚都卡死。' }; },
      card: '每個人都抓著一樣東西，又等對方手上那樣，就叫死結。固定拿東西的順序，圈圈就繞不起來。',
      more: '改快改慢只是換一種運氣。慢到一次做完一道當然不會卡，但那就不是輪流做了。',
    },
    {
      id: 11, title: '火哥睡著了', stars: { t9: 3, t30: 2 }, term: '看門狗 watchdog timer', rows: ['炒菜', '當機', '重開機'],
      intro: '太累了，火哥炒到第三道突然定格。沒有別人在，整攤就停在那裡。', rant: '我在家怎麼知道你有沒有在動！',
      shop: '火哥每做完一道菜就喊一聲。老闆娘多久沒聽到，就打電話叫他重來？最慢的一道正常要 7 拍。', base: 'none',
      options: [{ id: 't5', name: '5 拍就打', sub: '一點點安靜都不行' }, { id: 't9', name: '9 拍才打', sub: '比最慢的菜再多一點' }, { id: 't30', name: '30 拍才打', sub: '不要冤枉他' }],
      run(id) { const r = watchdog({ ...DOG, limit: id === 'none' ? 0 : +id.slice(1) }); return { res: r, score: r.end, unit: '拍', fail: !r.done, line: !r.done ? (r.resets ? `叫醒 ${r.resets} 次。7 拍的菜永遠做不完，因為每次都被打斷。` : '停在第三道，再也沒有動過。') : `叫醒 ${r.resets} 次，手上那道重做，後面照常出菜。` }; },
      card: '看門狗是一顆獨立的計時器，程式要定期去「餵」。太久沒餵，它就把晶片重開。放在野外的裝置沒人幫你按重開機。',
      more: '時限要比最慢的正常工作再長一點。也別在計時器中斷裡餵，那樣主程式死了，狗還是吃得很飽。',
    },
  ];

  const api = { multitask, phone, watchdog, LEVELS, VIP, ORDERS, pair, NIGHTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StallSim = api;
})(typeof self !== 'undefined' ? self : this);
