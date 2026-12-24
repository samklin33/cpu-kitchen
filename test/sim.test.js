'use strict';
// 執行：node --test test/sim.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/sim.js');

const add = (d, a = 0, b = 0, imm = 0) => ({ op: 'add', d, a, b, imm });
const lw = (d, imm, a = 0) => ({ op: 'lw', d, a, imm });
const cyc = (p, c, m) => S.run(p, c, m).cycles;
const NOFWD = { fwdEX: false, fwdMEM: false };
const say = (t, ...x) => t.diagnostic(x.join(' '));

test('理想管線：n 張不相干的單 = n + 4 拍', (t) => {
  const p = Array.from({ length: 10 }, (_, i) => add(i + 1, 0, 0, i));
  assert.equal(cyc(p), 14);
  assert.equal(cyc(p, { ooo: true }), 14);
  assert.equal(cyc(p, { width: 2 }), 9); // 10/2 + 4
  say(t, '10 張：pipeline 14、OoO 14、2-wide 9');
});

test('一人全包 5n 拍；三人 2+2+1 由最慢那站決定', (t) => {
  const p = Array.from({ length: 8 }, (_, i) => add(i + 1, 0, 0, i));
  assert.equal(cyc(p, { crew: [0, 0, 0, 0, 0] }), 40);
  assert.equal(cyc(p, { crew: [0, 0, 1, 1, 2] }), 5 + 7 * 2);
  assert.equal(cyc(p, { crew: [0, 0, 0, 1, 2] }), 5 + 7 * 3);
  assert.equal(cyc(p), 12);
  say(t, '8 張：1 人 40、3 人(2+2+1) 19、3 人(3+1+1) 26、5 人 12');
});

test('ALU → ALU 的 hazard', (t) => {
  const d1 = [add(1, 0, 0, 5), add(2, 1)], d2 = [add(1, 0, 0, 5), add(3), add(2, 1)];
  assert.equal(cyc(d1, NOFWD), 8);                             // 6 + 2 stall
  assert.equal(cyc(d1, { fwdEX: true, fwdMEM: false }), 6);
  assert.equal(cyc(d1, { fwdEX: false, fwdMEM: true }), 7);
  assert.equal(cyc(d2, NOFWD), 8);                             // 7 + 1 stall
  assert.equal(cyc(d2, { fwdEX: true, fwdMEM: false }), 8);
  assert.equal(cyc(d2, { fwdEX: false, fwdMEM: true }), 7);
  say(t, '相鄰：無 8 / EX 6 / MEM 7；隔一張：無 8 / EX 8 / MEM 7');
});

test('load-use：沒有 forwarding 卡 2 拍，有也要卡 1 拍', (t) => {
  const p = [lw(1, 3), add(2, 1)];
  assert.equal(cyc(p, NOFWD, { 3: 9 }), 8);
  assert.equal(cyc(p, {}, { 3: 9 }), 7);
  assert.equal(S.run(p, {}, { 3: 9 }).regs[2], 9);
  const q = [lw(1, 3), add(4), add(2, 1)]; // 中間塞一張不相干的
  assert.equal(cyc(q, {}, { 3: 9 }), 7);
  say(t, '無 forwarding 8、有 7、中間塞一張 3 張也是 7');
});

test('mul 在 EX 佔 3 拍', () => {
  assert.equal(cyc([{ op: 'mul', d: 1, a: 0, b: 0 }, add(2)]), 8);
});

test('快取：direct-mapped 互踢 vs 2-way', (t) => {
  const p = [0, 4, 0, 4].map((a, i) => lw(i + 1, a));
  const dm = S.run(p, { cache: { sets: 4, ways: 1, line: 1 } });
  assert.deepEqual([dm.stats.l1, dm.stats.l2, dm.stats.mem], [0, 2, 2]);
  assert.equal(dm.cycles, 8 + 2 * 29 + 2 * 5);
  const w2 = S.run(p, { cache: { sets: 2, ways: 2, line: 1 } });
  assert.deepEqual([w2.stats.l1, w2.stats.l2, w2.stats.mem], [2, 0, 2]);
  assert.equal(w2.cycles, 8 + 2 * 29);
  say(t, `0,4,0,4：direct ${dm.cycles} 拍 (0/2/2)、2-way ${w2.cycles} 拍 (2/0/2)`);
});

test('LRU：A B A C A B，2 格', (t) => {
  const c = new S.CacheLevel(1, 2);
  const seen = ['0', '1', '0', '2', '0', '1'].map((x) => c.access(+x));
  assert.deepEqual(seen.map((x) => x.hit), [false, false, true, false, true, false]);
  assert.equal(seen[3].evicted, 1); // 踢掉 B，不是剛用過的 A
  assert.equal(seen[5].evicted, 2);
  say(t, 'miss miss hit miss(踢B) hit miss(踢C)');
});

test('spatial locality：一箱 4 個，連拿 8 個只跑 2 趟市場', (t) => {
  const p = Array.from({ length: 8 }, (_, i) => lw(i + 1, i));
  const r = S.run(p, { cache: { sets: 4, ways: 1, line: 4 } });
  assert.deepEqual([r.stats.l1, r.stats.l2, r.stats.mem], [6, 0, 2]);
  assert.equal(r.cycles, 12 + 58);
  say(t, `${r.cycles} 拍，hit 6 / 市場 2`);
});

test('分支：迴圈 T T N', (t) => {
  const p = [add(1, 0, 0, 3), { label: 'L' }, add(2, 2, 0, 1), { op: 'sub', d: 1, a: 1, imm: -1 },
    { op: 'bne', a: 1, to: 'L' }, add(3, 0, 0, 7)];
  const want = { stall: [21, 0], nt: [19, 2], '2bit': [19, 2], '1bit': [19, 2], taken: [17, 1] };
  for (const [k, [c, m]] of Object.entries(want)) {
    const r = S.run(p, { predictor: k });
    assert.equal(r.cycles, c, k); assert.equal(r.stats.mispredicts, m, k);
    assert.equal(r.commits.length, 11); assert.equal(r.regs[2], 3);
  }
  say(t, '11 張(理想 15)：stall 21、not-taken 19、2-bit 19(錯2)、taken 17(錯1)；每錯一次 +2');
});

test('2-bit vs 1-bit：TTTN 重複，偶爾反常不會連錯兩次', (t) => {
  const seq = [...'TTTNTTTNTTTN'].map((c) => c === 'T');
  const wrong = (k) => { const q = new S.Predictor(k); let w = 0; for (const x of seq) { if (q.guess(0) !== x) w++; q.update(0, x); } return w; };
  assert.equal(wrong('1bit'), 6);
  assert.equal(wrong('2bit'), 4);
  say(t, '1-bit 錯 6、2-bit 錯 4（12 次）');
});

test('OoO：兩趟市場重疊，循序核心得排隊', (t) => {
  const p = [lw(1, 0), add(2, 1), lw(3, 50), add(4, 3)];
  const cache = { sets: 4, ways: 1, line: 1 }, mem = { 0: 5, 50: 6 };
  const a = S.run(p, { cache }, mem), b = S.run(p, { cache, ooo: true, rob: 8 }, mem);
  assert.equal(a.cycles, 68); assert.equal(b.cycles, 38);
  assert.deepEqual(a.regs, b.regs);
  assert.equal(b.stats.maxRunners, 2);
  say(t, 'in-order 68、OoO 38，最後的暫存器一樣');
});

// ---- 隨機程式對答案 ----
function rng(seed) { return () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >>> 8) / 0x800000; }
function randomProgram(r) {
  const n = (k) => Math.floor(r() * k), src = [{ op: 'add', d: 9, imm: 2 + n(4) }, { label: 'top' }];
  const len = 6 + n(12);
  for (let i = 0; i < len; i++) {
    const d = 1 + n(6), a = n(7), b = n(7), k = r();
    if (k < 0.4) src.push({ op: r() < 0.5 ? 'add' : 'sub', d, a, b, imm: n(9) - 4 });
    else if (k < 0.5) src.push({ op: 'mul', d, a, b });
    else if (k < 0.7) src.push({ op: 'lw', d, a: r() < 0.3 ? a : 0, imm: n(24) });
    else if (k < 0.85) src.push({ op: 'sw', a: r() < 0.3 ? a : 0, b, imm: n(24) });
    else { const l = 'f' + i; src.push({ op: r() < 0.5 ? 'bne' : 'beq', a, b, to: l }, add(d, d, 0, 3), lw(1 + n(6), n(24)), { label: l }); }
  }
  src.push({ op: 'sub', d: 9, a: 9, imm: -1 }, { op: 'bne', a: 9, to: 'top' }, add(7, 1, 2));
  return src;
}
test('隨機程式 × 所有設定：結果和逐張直譯一模一樣，而且照順序 commit', (t) => {
  const r = rng(42);
  const cfgs = [];
  for (const predictor of ['stall', 'nt', 'taken', '1bit', '2bit'])
    for (const cache of [null, { sets: 4, ways: 1, line: 1 }, { sets: 2, ways: 2, line: 1 }, { sets: 4, ways: 1, line: 4 }]) {
      for (const width of [1, 2]) {
        for (const f of [NOFWD, {}, { fwdEX: false }, { fwdMEM: false }]) cfgs.push({ predictor, cache, width, ...f });
        for (const rob of [4, 12]) cfgs.push({ predictor, cache, width, ooo: true, rob });
      }
      cfgs.push({ predictor, cache, crew: [0, 0, 0, 0, 0] }, { predictor, cache, crew: [0, 0, 1, 1, 2] });
    }
  let runs = 0, early = 0, flushed = 0;
  for (let k = 0; k < 60; k++) {
    const prog = S.assemble(randomProgram(r)), mem = {};
    for (let i = 0; i < 24; i++) mem[i] = Math.floor(r() * 50);
    const g = S.golden(prog, mem);
    for (const c of cfgs) {
      const x = S.run(prog, c, mem);
      assert.deepEqual(x.regs, g.regs, JSON.stringify(c));
      assert.deepEqual(x.mem, g.mem, JSON.stringify(c));
      assert.deepEqual(x.commits.map((q) => [q.pc, q.val]), g.commits.map((q) => [q.pc, q.val]));
      for (let i = 1; i < x.commits.length; i++) assert.ok(x.commits[i].id > x.commits[i - 1].id);
      assert.equal(Object.values(x.stats.cause).reduce((a, b) => a + b), x.cycles);
      runs++; flushed += x.stats.flushed;
      if (c.ooo) for (const s of x.snaps) for (const e of s.ev) if (e.k === 'issue' && e.early) early++;
    }
  }
  assert.ok(early > 1000);
  say(t, `60 支程式 × ${cfgs.length} 種設定 = ${runs} 次；插隊先炒 ${early} 次、倒掉 ${flushed} 張，結果全對`);
});
