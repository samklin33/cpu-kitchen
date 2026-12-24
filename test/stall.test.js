const test = require('node:test'), assert = require('node:assert');
const S = require('../js/stall-sim.js');
const lv = (id) => S.LEVELS.find((l) => l.id === id);

test('每一關：有讚的選項一定比原本好，三讚的分數最好', () => {
  for (const l of S.LEVELS) {
    const base = l.run(l.base), best = Math.min(...l.options.map((o) => l.run(o.id).score));
    for (const o of l.options) {
      const r = l.run(o.id), st = l.stars[o.id] || 0;
      if (st) assert.ok(r.score < base.score && !r.fail, l.id + o.id); else assert.ok(r.score >= best);
      if (st === 3) assert.equal(r.score, best, l.id + o.id);
    }
  }
});
test('格子不會憑空多做或少做事', () => {
  for (const q of [1, 4, 12]) {
    const r = S.multitask(S.ORDERS, { policy: 'rr', q, sw: 1 });
    assert.equal(r.frames.filter((f) => f.kind === 'work').length, 27);
    assert.equal(r.end, 27 + r.swaps); assert.equal(r.stuck, false);
  }
});
test('隨機來電：中斷平均比各種輪詢都快，而且不漏', () => {
  let s = 7; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648), sum = { irq: 0, 2: 0, 4: 0, 8: 0 };
  for (let n = 0; n < 1000; n++) {
    let t = 2; const rings = [0, 1, 2, 3].map(() => (t += 4 + Math.floor(rnd() * 11)));
    for (const k in sum) { const r = S.phone({ work: 36, patience: 4, talk: 2, rings, ...(k === 'irq' ? { mode: 'irq' } : { mode: 'poll', every: +k }) }); sum[k] += r.end + 20 * r.missed; if (k === 'irq') assert.equal(r.missed, 0); }
  }
  for (const k of [2, 4, 8]) assert.ok(sum.irq < sum[k]);
});
test('優先權反轉：調高優先權沒用，等待時間跟大叔聊多久有關；借牌子就無關', () => {
  const wait = (chat, o) => { const t = S.VIP.map((x) => (x.id === 'mid' ? { ...x, prog: [['work', chat]] } : x)); return S.multitask(t, { policy: 'pri', ...o }).tasks[2].took; };
  assert.equal(wait(40) - wait(20), 20);
  assert.equal(wait(40, { inherit: true }), wait(20, { inherit: true }));
  assert.equal(lv(9).run('up').score, lv(9).run('none').score);
});
test('死結：照順序拿，任何時間點都不會卡；不照順序就會', () => {
  let bad = 0;
  for (let px = 1; px < 7; px++) for (let py = 1; py < 7; py++) for (let at = 0; at < 9; at++) for (const q of [1, 2, 3, 5]) {
    assert.equal(S.multitask(S.pair(true, [px, py, at]), { policy: 'rr', q }).stuck, false);
    if (S.multitask(S.pair(false, [px, py, at]), { policy: 'rr', q }).stuck) bad++;
  }
  assert.ok(bad > 100);
});
test('看門狗：太急永遠做不完，沒有狗就停住', () => {
  assert.ok(lv(11).run('t5').fail && lv(11).run('none').fail);
  assert.equal(lv(11).run('t9').res.resets, 1);
});
