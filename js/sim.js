/*
 * CPU 熱炒店：逐拍（cycle-level）處理器模擬器。
 * 這個檔案不碰畫面、不碰 DOM，瀏覽器和 Node 都能直接載入。
 *
 * 指令（一張單）：
 *   {op:'add', d, a, b, imm}   r[d] = r[a] + r[b] + imm      (sub: a - b + imm)
 *   {op:'mul', d, a, b, imm}   r[d] = r[a] * r[b] + imm      EX 佔 3 拍
 *   {op:'lw',  d, a, imm}      r[d] = mem[r[a] + imm]
 *   {op:'sw',  a, b, imm}      mem[r[a] + imm] = r[b]
 *   {op:'bne'|'beq', a, b, to} 條件跳躍，to 是 label
 *   {label:'x'}                標記，不是指令
 * r0 永遠是 0。程式跑到最後一張單之後就結束。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KitchenSim = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LAT = { l1: 1, l2: 6, mem: 30 };
  const EX_LAT = { mul: 3 };
  const STAGES = ['IF', 'ID', 'EX', 'MEM', 'WB'];
  const MAX_RUNNERS = 4; // 亂序核心最多同時幾個 load 在路上
  const MAX_CYCLES = 5000;
  const STORE = -1000; // store 走理想的 write buffer：只更新快取內容，不讓任何人等

  const DEFAULTS = {
    crew: [0, 1, 2, 3, 4], // 五個工作站各由哪位師傅負責；全 0 就是一人全包
    fwdEX: true,           // EX/MEM → EX 轉送
    fwdMEM: true,          // MEM/WB → EX 轉送
    cache: null,           // null = 料都在檯面上；{sets, ways, line}
    predictor: 'stall',    // stall | nt | taken | 1bit | 2bit | script
    script: null,          // {pc: [true, false, ...]} 給 predictor:'script'
    width: 1,              // 1 或 2
    ooo: false,
    rob: 8,
  };

  function assemble(src) {
    const labels = {}, prog = [];
    for (const s of src) {
      if (s.label) labels[s.label] = prog.length;
      else prog.push(Object.assign({}, s));
    }
    prog.forEach((p, i) => {
      p.pc = i;
      p.a = p.a || 0; p.b = p.b || 0; p.imm = p.imm || 0;
      if (p.to !== undefined) {
        if (!(p.to in labels)) throw new Error('unknown label ' + p.to);
        p.target = labels[p.to];
      }
    });
    return prog;
  }

  const isBranch = (i) => i.op === 'bne' || i.op === 'beq';
  const writes = (i) => (i.d && !isBranch(i) && i.op !== 'sw' ? i.d : 0);
  function sources(i) {
    const s = [];
    if (i.a) s.push(i.a);
    if (i.op !== 'lw' && i.b && i.b !== i.a) s.push(i.b);
    return s;
  }
  function alu(i, a, b) {
    if (i.op === 'add') return (a + b + i.imm) | 0;
    if (i.op === 'sub') return (a - b + i.imm) | 0;
    if (i.op === 'mul') return (Math.imul(a, b) + i.imm) | 0;
    throw new Error('bad op ' + i.op);
  }
  const taken = (i, a, b) => (i.op === 'bne' ? a !== b : a === b);

  /** 最笨但一定對的直譯器：一次一張單，拿來當標準答案。 */
  function golden(prog, initMem) {
    const r = new Array(32).fill(0), mem = Object.assign({}, initMem), commits = [];
    let pc = 0;
    while (pc < prog.length) {
      if (commits.length > 20000) throw new Error('golden: runaway program');
      const i = prog[pc], a = r[i.a], b = r[i.b];
      let val = null, next = pc + 1;
      if (isBranch(i)) { val = taken(i, a, b); if (val) next = i.target; }
      else if (i.op === 'lw') val = mem[a + i.imm] || 0;
      else if (i.op === 'sw') { val = b; mem[a + i.imm] = b; }
      else val = alu(i, a, b);
      if (writes(i)) r[i.d] = val;
      commits.push({ pc, val });
      pc = next;
    }
    return { regs: r, mem, commits };
  }

  /** 一層 set-associative、LRU 的快取，只記 tag。ways[0] 是最近用過的。 */
  class CacheLevel {
    constructor(sets, ways) {
      this.sets = sets; this.ways = ways;
      this.data = Array.from({ length: sets }, () => []);
    }
    setOf(line) { return ((line % this.sets) + this.sets) % this.sets; }
    /** 回傳有沒有 hit；沒有就放進去，必要時踢掉最久沒用的。 */
    access(line) {
      const s = this.data[this.setOf(line)];
      const at = s.indexOf(line);
      let evicted = null;
      if (at >= 0) s.splice(at, 1);
      else if (s.length >= this.ways) evicted = s.pop();
      s.unshift(line);
      return { hit: at >= 0, evicted };
    }
  }

  class Memory {
    constructor(cfg) {
      this.cfg = cfg;
      if (cfg) {
        this.l1 = new CacheLevel(cfg.sets, cfg.ways);
        this.l2 = new CacheLevel(4, 4); // 冰箱：16 條 line、4-way
      }
      this.pending = new Map(); // line → 哪一拍才真的送到
    }
    lineOf(addr) { return Math.floor(addr / this.cfg.line); }
    /** now = 開始存取的那一拍。lat = 佔用幾拍（含這一拍）。 */
    access(addr, now) {
      if (!this.cfg) return { lvl: 0, lat: 1, evicted: null };
      const line = this.lineOf(addr);
      const a = this.l1.access(line);
      const due = this.pending.get(line);
      if (a.hit) {
        if (due !== undefined && due > now) return { lvl: 1, merged: true, lat: due - now + 1, evicted: null };
        return { lvl: 1, lat: LAT.l1, evicted: null };
      }
      const b = this.l2.access(line);
      let lat = b.hit ? LAT.l2 : LAT.mem;
      // L1 那份被踢掉、但市場那趟還沒回來：跟著等同一趟
      if (b.hit && due !== undefined && due > now) lat = Math.max(lat, due - now + 1);
      this.pending.set(line, now + lat - 1);
      return { lvl: b.hit ? 2 : 3, lat, evicted: a.evicted };
    }
    view() {
      if (!this.cfg) return null;
      return this.l1.data.map((s) => s.slice());
    }
  }

  class Predictor {
    constructor(kind, script) { this.kind = kind; this.script = script || {}; this.t = {}; }
    /** nth = 這個 pc 的第幾次（只有 script 會用到） */
    guess(pc, nth) {
      const c = this.t[pc];
      switch (this.kind) {
        case 'nt': return false;
        case 'taken': return true;
        case '1bit': return c === undefined ? false : c;
        case 'script': {
          const s = this.script[pc];
          if (s && nth < s.length) return s[nth];
          return (c === undefined ? 1 : c) >= 2;
        }
        case '2bit': return (c === undefined ? 1 : c) >= 2; // 初始：弱不跳
        default: throw new Error('bad predictor ' + this.kind);
      }
    }
    update(pc, tk) {
      if (this.kind === '1bit') { this.t[pc] = tk; return; }
      const c = this.t[pc] === undefined ? 1 : this.t[pc];
      this.t[pc] = tk ? Math.min(3, c + 1) : Math.max(0, c - 1);
    }
  }

  function newStats() {
    return {
      commits: 0, flushed: 0, branches: 0, mispredicts: 0,
      l1: 0, l2: 0, mem: 0, fwdEX: 0, fwdMEM: 0, maxRunners: 0,
      cause: { work: 0, data: 0, mem: 0, branch: 0, crew: 0 },
    };
  }

  /** 兩種核心共用的前端：抓單、猜分支。 */
  class Core {
    constructor(prog, cfg, initMem) {
      this.prog = prog; this.cfg = cfg;
      this.regs = new Array(32).fill(0);
      this.mem = Object.assign({}, initMem);
      this.memory = new Memory(cfg.cache);
      this.pred = new Predictor(cfg.predictor === 'stall' ? 'nt' : cfg.predictor, cfg.script);
      this.pc = 0; this.nextId = 1; this.cycle = 0;
      this.waitBranch = null; // stall 模式：在等哪張分支
      this.snaps = []; this.commits = []; this.stats = newStats();
      this.resolved = {}; // pc → 已經確定結果的次數
      this.ev = [];
    }
    fetchOne(inflight) {
      if (this.pc >= this.prog.length || this.waitBranch) return null;
      const i = this.prog[this.pc];
      const inst = {
        id: this.nextId++, pc: this.pc, i, stage: 0, rem: 1, ifCycle: this.cycle + 1,
        val: null, wait: null, waitReg: 0, lvl: 0, lat: 1, el: 0, guess: null, resolved: false,
      };
      if (isBranch(i)) {
        if (this.cfg.predictor === 'stall') { this.waitBranch = inst; }
        else {
          const nth = (this.resolved[i.pc] || 0) + inflight.filter((x) => x.pc === i.pc && !x.resolved).length;
          inst.guess = this.pred.guess(i.pc, nth);
        }
      }
      this.pc = inst.guess ? i.target : this.pc + 1;
      return inst;
    }
    firstFetch(q) {
      while (q.length < this.cfg.width) {
        const f = this.fetchOne(q);
        if (!f) break;
        q.push(f);
        if (f.guess) break;
      }
    }
    /** 分支揭曉。回傳 true 代表猜錯、後面的要倒掉。 */
    resolve(inst, a, b) {
      const tk = taken(inst.i, a, b);
      inst.val = tk; inst.resolved = true;
      this.resolved[inst.pc] = (this.resolved[inst.pc] || 0) + 1;
      const correct = tk ? inst.i.target : inst.pc + 1;
      if (this.waitBranch === inst) {
        this.waitBranch = null; this.pc = correct;
        this.ev.push({ k: 'decide', id: inst.id, taken: tk });
        return false;
      }
      const bad = tk !== inst.guess;
      this.ev.push({ k: bad ? 'mispredict' : 'predicted', id: inst.id, taken: tk });
      if (bad) { this.pc = correct; this.waitBranch = null; }
      return bad;
    }
    noteFlush(list) {
      if (!list.length) return;
      this.ev.push({ k: 'flush', ids: list.map((x) => x.id) });
      this.stats.flushed += list.length;
      for (const x of list) {
        const s = this.snaps[x.ifCycle - 1];
        if (s && s.cause === 'work') s.cause = 'branch';
      }
    }
    commit(inst) {
      this.commits.push({ pc: inst.pc, val: inst.val, id: inst.id, cycle: this.cycle });
      this.stats.commits++;
      if (isBranch(inst.i)) {
        this.stats.branches++;
        if (inst.guess !== null && inst.guess !== inst.val) this.stats.mispredicts++;
      }
      const d = writes(inst.i);
      if (d) this.regs[d] = inst.val;
      this.ev.push({ k: 'commit', id: inst.id });
    }
    noteAccess(inst, r) {
      inst.lvl = r.lvl; inst.lat = r.lat; inst.rem = r.lat; inst.el = 0;
      if (!this.cfg.cache) return;
      if (r.lvl === 1) this.stats.l1++; else if (r.lvl === 2) this.stats.l2++; else if (r.lvl === 3) this.stats.mem++;
    }
    snapInst(x, st, extra) {
      return Object.assign({
        id: x.id, pc: x.pc, st, wait: x.wait, waitReg: x.waitReg, lvl: x.lvl,
        lat: x.lat, el: x.el, guess: x.guess, val: x.resolved || !isBranch(x.i) ? x.val : null,
      }, extra);
    }
    finish() {
      for (const s of this.snaps) this.stats.cause[s.cause]++;
      return {
        cycles: this.cycle, snaps: this.snaps, commits: this.commits, stats: this.stats,
        regs: this.regs, mem: this.mem, prog: this.prog, cfg: this.cfg,
        l1: this.memory.view(),
      };
    }
  }

  /** 循序五站管線。crew 可以讓一位師傅包好幾站。 */
  class InOrder extends Core {
    run() {
      let q = []; // 由舊到新
      this.firstFetch(q);
      while (q.length && this.cycle < MAX_CYCLES) {
        this.cycle++;
        // --- 這一拍的樣子 ---
        for (const x of q) x.el++;
        const memBusy = q.some((x) => x.stage === 3 && x.lat > 1 && x.el > 1);
        const data = q.some((x) => x.stage === 1 && x.wait === 'data');
        const crew = q.some((x) => x.wait === 'crew') || this.crewIdle;
        const br = this.waitBranch && !q.some((x) => x.ifCycle === this.cycle);
        const snap = {
          cycle: this.cycle, next: this.pc,
          insts: q.map((x) => this.snapInst(x, STAGES[x.stage])),
          l1: this.memory.view(), ev: (this.ev = []),
          cause: memBusy ? 'mem' : data ? 'data' : br ? 'branch' : crew ? 'crew' : 'work',
        };
        this.snaps.push(snap);
        // --- 拍尾：由舊到新決定誰能往前 ---
        q = this.step(q);
      }
      if (this.cycle >= MAX_CYCLES) throw new Error('runaway simulation');
      return this.finish();
    }
    step(q) {
      const W = this.cfg.width, crew = this.cfg.crew, out = [];
      let limit = 5; // 前一張（比較舊）的單下一拍在哪一站；後面的不能超過它
      const occ = [0, 0, 0, 0, 0];
      const heldBy = (c) => out.some((x) => crew[x.stage] === c);
      let flushFrom = -1;
      for (let n = 0; n < q.length; n++) {
        const x = q[n], s = x.stage;
        x.rem--;
        x.wait = null; x.waitReg = 0;
        if (x.rem <= 0) {
          x.rem = 0;
          if (s === 2 && isBranch(x.i) && !x.resolved) {
            if (this.resolve(x, x.opA, x.opB)) {
              flushFrom = n + 1;
              for (let c = x.ifCycle; c < this.cycle; c++) if (this.snaps[c].cause === 'work') this.snaps[c].cause = 'branch';
            }
            this.pred.update(x.pc, x.val);
          }
          if (s === 4) { this.commit(x); if (flushFrom >= 0) break; continue; }
          if (s + 1 > limit || occ[s + 1] >= W) x.wait = 'line';
          else if (W === 1 && crew[s + 1] !== crew[s] && heldBy(crew[s + 1])) x.wait = 'crew';
          else if (s === 2 && this.isMem(x) && out.some((y) => y.stage === 3 && this.isMem(y))) x.wait = 'port';
          else if (s !== 1 || this.readOperands(x, out)) this.enter(x, s + 1);
        }
        out.push(x); occ[x.stage]++; limit = x.stage;
        if (flushFrom >= 0) break;
      }
      if (flushFrom >= 0) this.noteFlush(q.slice(flushFrom));
      // 抓新單
      this.crewIdle = false;
      while (occ[0] < W) {
        if (heldBy(crew[0]) && W === 1) { this.crewIdle = occ[0] === 0 && this.pc < this.prog.length; break; }
        const f = this.fetchOne(out);
        if (!f) break;
        out.push(f); occ[0]++;
        if (f.guess) break; // 一拍最多跟著跳一次
      }
      return out;
    }
    isMem(x) { return x.i.op === 'lw' || x.i.op === 'sw'; }
    /** 站在備料台、下一拍想進 EX：料（暫存器）到齊了嗎？ */
    readOperands(x, older) {
      const got = {}, evs = [];
      for (const r of sources(x.i)) {
        let p = null;
        for (const y of older) if (writes(y.i) === r) p = y; // 最新的那個
        if (!p) { got[r] = this.regs[r]; continue; }
        if (p.stage === 4 && this.cfg.fwdMEM) { got[r] = p.val; evs.push({ k: 'fwd', path: 'MEM', from: p.id, to: x.id, reg: r }); }
        else if (p.stage === 3 && p.i.op !== 'lw' && this.cfg.fwdEX) { got[r] = p.val; evs.push({ k: 'fwd', path: 'EX', from: p.id, to: x.id, reg: r }); }
        else { x.wait = 'data'; x.waitReg = r; x.waitFor = p.id; return false; }
      }
      for (const e of evs) { this.ev.push(e); this.stats['fwd' + e.path]++; }
      x.opA = x.i.a ? got[x.i.a] : 0;
      x.opB = x.i.b ? (x.i.op === 'lw' ? 0 : got[x.i.b]) : 0;
      return true;
    }
    enter(x, s) {
      x.stage = s; x.rem = 1; x.el = 0; x.lat = 1;
      const i = x.i;
      if (s === 2) {
        x.rem = x.lat = EX_LAT[i.op] || 1;
        if (!isBranch(i) && !this.isMem(x)) x.val = alu(i, x.opA, x.opB);
      } else if (s === 3 && this.isMem(x)) {
        const addr = x.opA + i.imm;
        x.addr = addr;
        const r = this.memory.access(addr, i.op === 'lw' ? this.cycle + 1 : STORE);
        if (i.op === 'lw') { this.noteAccess(x, r); x.val = this.mem[addr] || 0; }
        else { x.val = x.opB; this.mem[addr] = x.opB; } // 理想的 write buffer：不等
        if (this.cfg.cache && i.op === 'lw') this.ev.push({ k: 'access', id: x.id, lvl: r.lvl, addr, evicted: r.evicted });
      }
    }
  }

  /** 亂序執行、循序交件（ROB）。改名靠 ROB 編號，算完直接旁路給等的人。 */
  class OutOfOrder extends Core {
    run() {
      this.front = []; // IF / ID
      this.rob = [];   // 由舊到新：st = wait | EX | MEM | WB | done | CM
      this.firstFetch(this.front);
      while ((this.front.length || this.rob.length) && this.cycle < MAX_CYCLES) {
        this.cycle++;
        for (const x of this.rob) x.el++;
        const head = this.rob[0];
        const committing = this.rob.some((x) => x.st === 'CM');
        let cause = 'work';
        if (!committing && head) {
          if (head.st === 'MEM' && head.lat > 1 && head.el > 1) cause = 'mem';
          else if (head.st === 'wait') cause = 'data';
        }
        if (cause === 'work' && !committing && this.waitBranch) cause = 'branch';
        const runners = this.rob.filter((x) => x.st === 'MEM').length;
        this.stats.maxRunners = Math.max(this.stats.maxRunners, runners);
        this.snaps.push({
          cycle: this.cycle, next: this.pc, cause,
          insts: this.rob.map((x, n) => this.snapInst(x, x.st === 'wait' ? 'RW' : x.st === 'done' ? 'RD' : x.st, { rob: n }))
            .concat(this.front.map((x) => this.snapInst(x, STAGES[x.stage]))),
          l1: this.memory.view(), ev: (this.ev = []),
        });
        this.step();
      }
      if (this.cycle >= MAX_CYCLES) throw new Error('runaway simulation');
      return this.finish();
    }
    step() {
      const W = this.cfg.width;
      // 1. 上菜（commit）完的離開
      while (this.rob.length && this.rob[0].st === 'CM') {
        const x = this.rob.shift();
        if (x.i.op === 'sw') { this.mem[x.addr] = x.val; this.memory.access(x.addr, STORE); }
        if (isBranch(x.i)) this.pred.update(x.pc, x.val);
        this.commit(x);
      }
      // 2. 正在炒／在路上的往前一拍
      for (let n = 0; n < this.rob.length; n++) {
        const x = this.rob[n];
        if (x.st === 'WB') { x.st = 'done'; continue; }
        if (x.st !== 'EX' && x.st !== 'MEM') continue;
        if (--x.rem > 0) continue;
        if (x.st === 'EX' && x.i.op === 'lw') {
          x.st = 'MEM';
          if (x.stfwd) { x.rem = x.lat = 1; x.el = 0; x.lvl = 0; }
          else {
            const r = this.memory.access(x.addr, this.cycle + 1);
            this.noteAccess(x, r);
            if (this.cfg.cache) this.ev.push({ k: 'access', id: x.id, lvl: r.lvl, addr: x.addr, evicted: r.evicted });
          }
          continue;
        }
        if (isBranch(x.i)) {
          x.st = 'WB'; x.ready = true;
          if (this.resolve(x, x.opA, x.opB)) {
            const dead = this.rob.splice(n + 1).concat(this.front);
            this.front = [];
            this.noteFlush(dead);
          }
          continue;
        }
        x.st = 'WB'; x.ready = true;
      }
      // 3. 最前面、已經做好的，照順序上菜
      for (let n = 0; n < W && n < this.rob.length; n++) {
        const x = this.rob[n];
        if (x.st !== 'done') break;
        x.st = 'CM'; x.el = 0;
      }
      // 4. 備料台 → 出菜台（dispatch + rename）
      const robFull = [];
      while (this.front.length && this.front[0].stage === 1) {
        const x = this.front[0];
        if (this.rob.length >= this.cfg.rob) { this.front.forEach((y) => { if (y.stage === 1) { y.wait = 'rob'; robFull.push(y); } }); break; }
        this.front.shift();
        x.wait = null; x.st = 'wait'; x.el = 0;
        x.src = sources(x.i).map((r) => {
          let p = null;
          for (const y of this.rob) if (writes(y.i) === r) p = y;
          return { r, p, v: p ? null : this.regs[r] };
        });
        this.rob.push(x);
      }
      // 5. 誰料齊了誰先炒，舊的優先
      let issued = 0;
      let busy = this.rob.filter((x) => x.st === 'EX').length;
      let loads = this.rob.filter((x) => x.i.op === 'lw' && (x.st === 'EX' || x.st === 'MEM')).length;
      let memPort = false;
      for (let n = 0; n < this.rob.length; n++) {
        const x = this.rob[n];
        if (x.st !== 'wait') continue;
        x.wait = null; x.waitReg = 0;
        const miss = x.src.find((s) => s.p && !s.p.ready);
        if (miss) { x.wait = 'data'; x.waitReg = miss.r; x.waitFor = miss.p.id; continue; }
        if (issued >= W || busy >= W) { x.wait = 'fu'; continue; }
        const val = (r) => { if (!r) return 0; const s = x.src.find((q) => q.r === r); return s.p ? s.p.val : s.v; };
        const a = val(x.i.a), b = x.i.op === 'lw' ? 0 : val(x.i.b);
        if (x.i.op === 'lw' || x.i.op === 'sw') {
          if (memPort) { x.wait = 'port'; continue; }
          x.addr = a + x.i.imm;
        }
        if (x.i.op === 'lw') {
          if (loads >= MAX_RUNNERS) { x.wait = 'port'; continue; }
          const olderStores = this.rob.slice(0, n).filter((y) => y.i.op === 'sw');
          if (olderStores.some((y) => !y.ready)) { x.wait = 'store'; continue; } // 保守：前面的 store 位址都要先知道
          const hit = olderStores.filter((y) => y.addr === x.addr).pop();
          x.stfwd = !!hit;
          x.val = hit ? hit.val : this.mem[x.addr] || 0;
          loads++;
        } else if (x.i.op === 'sw') x.val = b;
        else if (!isBranch(x.i)) x.val = alu(x.i, a, b);
        if (x.i.op === 'lw' || x.i.op === 'sw') memPort = true;
        x.opA = a; x.opB = b;
        x.st = 'EX'; x.rem = x.lat = EX_LAT[x.i.op] || 1; x.el = 0;
        this.ev.push({ k: 'issue', id: x.id, early: this.rob.slice(0, n).some((y) => y.st === 'wait' || y.st === 'MEM') });
        issued++; busy++;
      }
      // 6. 接單 → 備料、抓新單
      const inID = () => this.front.filter((x) => x.stage === 1).length;
      for (const x of this.front) if (x.stage === 0 && inID() < W) x.stage = 1;
      while (this.front.filter((x) => x.stage === 0).length < W) {
        const f = this.fetchOne(this.rob.concat(this.front));
        if (!f) break;
        this.front.push(f);
        if (f.guess) break;
      }
    }
  }

  function run(src, cfg, initMem) {
    const c = Object.assign({}, DEFAULTS, cfg);
    if (![1, 2].includes(c.width)) throw new Error('width must be 1 or 2');
    if (c.width === 2 || c.ooo) c.crew = DEFAULTS.crew;
    if (c.ooo && c.predictor === 'script') throw new Error('script predictor is in-order only');
    const prog = src.length && src[0].pc !== undefined ? src : assemble(src);
    const core = c.ooo ? new OutOfOrder(prog, c, initMem) : new InOrder(prog, c, initMem);
    return core.run();
  }

  return { run, golden, assemble, CacheLevel, Memory, Predictor, isBranch, writes, sources, LAT, EX_LAT, DEFAULTS, STAGES };
});
