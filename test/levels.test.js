'use strict';
// 執行：node --test test/levels.test.js
// 關卡的目標拍數不是喊爽的：這裡逐一跑出每種選擇的真實拍數。
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/sim.js');
const L = require('../js/levels.js');

const go = (n, picks = [], extra, order) => {
  const l = L.levels[n - 1], p = L.program(l, order), r = S.run(p.src, L.setup(l, picks, extra), p.mem);
  assert.deepEqual(r.regs, S.golden(S.assemble(p.src), p.mem).regs);
  return [r.cycles, l.goal.filter((g) => r.cycles <= g).length];
};
const uncle = [...L.UNCLE].map((c) => c === 'Y');

test('每種選擇的 [拍數, 讚數]', () => {
  assert.deepEqual(go(1), [40, 0]);
  assert.deepEqual(go(1, [], { crew: [0, 0, 0, 1, 2] }), [26, 1]);
  assert.deepEqual(go(1, [], { crew: [0, 0, 1, 1, 2] }), [19, 3]);
  assert.deepEqual(go(2), [37, 0]);
  assert.deepEqual(go(2, ['mem']), [28, 2]);
  assert.deepEqual(go(2, ['ex']), [22, 3]);
  assert.deepEqual(go(3), [44, 0]);
  assert.deepEqual(go(3, [], {}, [0, 4, 1, 2, 5, 3, 6]), [32, 3]);
  assert.deepEqual(go(4), [300, 0]);
  assert.deepEqual(go(4, ['big']), [250, 1]);
  assert.deepEqual(go(4, ['crate']), [221, 2]);
  assert.deepEqual(go(4, ['free']), [200, 3]);
  assert.deepEqual(go(5), [129, 0]);
  assert.deepEqual(go(5, ['nt']), [99, 1]);
  assert.deepEqual(go(5, ['1bit']), [91, 1]);
  assert.deepEqual(go(5, ['2bit']), [87, 2]);
  assert.deepEqual(go(5, ['self'], { script: { [L.UNCLE_PC]: uncle } }), [79, 3]);
  assert.deepEqual(go(6), [112, 0]);
  assert.deepEqual(go(6, ['rob4']), [110, 0]);
  assert.deepEqual(go(6, ['wide', 'rob4']), [107, 0]);
  assert.deepEqual(go(6, ['wide']), [104, 1]);
  assert.deepEqual(go(6, ['rob12']), [73, 3]);
});

test('第三關：換錯順序會上錯菜，換對不會', () => {
  assert.equal(L.wrongDish(S, [0, 4, 1, 2, 5, 3, 6]), null);
  assert.equal(L.wrongDish(S, [0, 2, 1, 3, 4, 5, 6]), '炒蛤蜊');
});

test('阿伯的十二個答案和模擬器裡的分支結果一致', () => {
  const r = S.run(L.rush.regulars.src, {}, L.rush.regulars.mem);
  assert.deepEqual(r.commits.filter((c) => c.pc === L.UNCLE_PC).map((c) => c.val), uncle);
});
