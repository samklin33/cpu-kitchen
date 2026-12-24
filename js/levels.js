/* 關卡與菜單：純資料加一點組程式的小工具，不碰 DOM，測試也會載入。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KitchenLevels = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // n = 單子上的菜名。r1..r8 = 不同顏色的醬碟，記憶體位址 = 食材。
  const cook = (n, d, a, b, imm) => ({ op: 'add', n, d, a: a || 0, b: b || 0, imm: imm || 0 });
  const stew = (n, d, a, b) => ({ op: 'mul', n, d, a, b: b || a });
  const get = (n, d, addr, a) => ({ op: 'lw', n, d, a: a || 0, imm: addr });
  const minus = (n, d) => ({ op: 'sub', n, d, a: d, imm: -1 });
  const ask = (n, op, a, b, to, who) => ({ op, n, a, b: b || 0, to, who });
  const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();

  const BOX = {
    small: { sets: 4, ways: 1, line: 1 },
    big: { sets: 8, ways: 1, line: 1 },
    free: { sets: 2, ways: 2, line: 1 },
    crate: { sets: 4, ways: 1, line: 4 },
  };

  // ---- 各種尖峰 ----
  const simple = ['炒空心菜', '蔥爆牛肉', '客家小炒', '椒鹽魷魚', '三杯雞', '炒羊肉', '鳳梨蝦球', '蛋炒飯']
    .map((n, i) => cook(n, i + 1, 0, 0, 10 + i));

  const saucy = times(3, () => [
    cook('爆香蒜頭', 1, 0, 0, 3), cook('下牛肉', 2, 1, 0, 5), cook('嗆醬油', 3, 2, 0, 7),
    cook('淋芡汁', 4, 3, 0, 11), cook('蛋花湯', 5, 3, 0, 2),
  ]);

  const comboRound = [
    get('搬蛤蜊', 1, 2), cook('炒蛤蜊', 2, 1, 0, 10), get('搬牛肉', 1, 3), cook('爆牛肉', 3, 1, 0, 20),
    get('搬高麗菜', 4, 4), cook('炒高麗菜', 5, 4, 0, 30), cook('雙拼上桌', 6, 2, 3, 0),
  ];
  const ROUNDS = 4;
  const comboWith = (order) => times(ROUNDS, () => order.map((k) => Object.assign({ k }, comboRound[k])));

  const counter = times(6, (i) => [
    get('抓蔥', 1, 0), get('抓蒜', 2, 32), cook('爆香', 3, 1, 2, i),
    get('抓蛤蜊', 4, 5), get('抓九層塔', 5, 9), cook('炒蛤蜊', 6, 4, 5, i),
  ]).concat([get('抓辣椒', 7, 6), cook('加辣', 8, 7, 6, 0)]);

  // 阿姨永遠說不要；阿伯每一輪都是 要、要、要、不要
  const regulars = [
    cook('開三桌', 1, 0, 0, 3), { label: 'table' }, cook('擺四個杯子', 2, 0, 0, 4), { label: 'cup' },
    cook('倒啤酒', 3, 3, 0, 1), ask('阿姨：加辣？', 'bne', 0, 0, 'spicy', 'auntie'),
    cook('炒小菜', 4, 3, 0, 5), { label: 'spicy' }, minus('收空瓶', 2),
    ask('阿伯：再一杯？', 'bne', 2, 0, 'cup', 'uncle'),
    cook('結帳', 5, 3, 0, 100), minus('擦桌子', 1), ask('老闆娘：下一桌？', 'bne', 1, 0, 'table', 'boss'),
  ];

  const market = times(3, (i) => [
    get(['買龍蝦', '買處女蟳', '買石斑'][i], 1, 64 + i * 16),
    cook(['蒜蓉龍蝦', '紅蟳米糕', '清蒸石斑'][i], 2, 1, 0, 7),
    cook('炒青菜', 3, 0, 0, i), cook('煎蛋', 4, 3, 0, 1), cook('炸豆腐', 5, 0, 0, 9), cook('涼拌黃瓜', 6, 5, 0, 4),
  ]);

  // 自由廚房專用
  const restock = [cook('拿清單', 1, 0, 0, 0), cook('數幾箱', 2, 0, 0, 16), { label: 'n' },
    get('點貨', 3, 40, 1), cook('記帳', 4, 4, 3, 0), cook('下一項', 1, 1, 0, 1), minus('劃掉', 2),
    ask('老闆娘：還有？', 'bne', 2, 0, 'n', 'boss')];
  const moody = [cook('奧客入座', 1, 0, 0, 0), cook('點十二道', 2, 0, 0, 12), { label: 'n' },
    get('看奧客臉色', 3, 80, 1), ask('奧客：退菜？', 'bne', 3, 0, 'no', 'auntie'), cook('重炒一盤', 4, 4, 0, 1), cook('賠笑臉', 5, 4, 0, 2),
    { label: 'no' }, cook('下一道', 1, 1, 0, 1), minus('劃掉', 2), ask('奧客：還要？', 'bne', 2, 0, 'n', 'uncle')];
  const moodMem = {};
  [1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1].forEach((v, i) => { moodMem[80 + i] = v; });
  const banquet = [cook('開席', 1, 0, 0, 5), { label: 't' },
    get('買龍蝦', 2, 100, 1), stew('燉佛跳牆', 3, 2), get('抓蔥', 4, 0), get('抓蒜', 5, 32), cook('爆香', 6, 4, 5, 0),
    cook('炒米粉', 7, 6, 0, 1), cook('擺盤', 8, 7, 3, 0), minus('下一桌', 1), ask('主人：再上？', 'bne', 1, 0, 't', 'uncle')];

  const baseMem = Object.assign({ 0: 3, 32: 4, 5: 6, 9: 7, 6: 8, 2: 21, 3: 22, 4: 23, 64: 50, 80: 60, 96: 70 });
  const mem = (x) => Object.assign({}, baseMem, x);
  const rush = {
    simple: { name: '各點各的', src: simple, mem: mem(), hint: '八盤互不相干的菜' },
    saucy: { name: '醬接醬', src: saucy, mem: mem(), hint: '下一道都要等上一道的醬' },
    counter: { name: '搶檯面', src: counter, mem: mem(), hint: '蔥跟蒜、蛤蜊跟九層塔搶同一格' },
    restock: { name: '大盤點', src: restock, mem: mem(), hint: '一項接一項照順序拿' },
    regulars: { name: '熟客夜', src: regulars, mem: mem(), hint: '阿伯每輪都喝四杯' },
    moody: { name: '奧客來了', src: moody, mem: mem(moodMem), hint: '心情亂跳，神仙難猜' },
    market: { name: '海鮮大單', src: market, mem: mem(), hint: '一直要去對街市場買' },
    banquet: { name: '辦桌', src: banquet, mem: mem(), hint: '什麼狀況都來一點' },
  };

  const FULL = [0, 1, 2, 3, 4];
  const learnt = { crew: FULL, fwdEX: true, fwdMEM: true };

  const levels = [
    {
      id: 1, title: '一個人的廚房', rush: 'simple', ui: 'crew',
      base: { crew: [0, 0, 0, 0, 0] },
      intro: '八張單，火哥一個人全包：接單、備料、開炒、拿料、上菜。看他撐多久。',
      rant: '後面都空著沒人動，客人在敲碗了！',
      shop: '錢只夠請到三個人。五個工作怎麼分？點兩站中間的刀切開。',
      goal: [30, 24, 19],
      term: '管線 pipeline',
      card: '一盤菜還是要走完五站，但五站可以同時各忙一盤。速度由最忙的那個人決定，所以工作要切得平均。',
      bridge: '老闆娘看生意變好，把五個人都請齊了。',
    },
    {
      id: 2, title: '醬還在別人鍋裡', rush: 'saucy', ui: 'pick',
      base: { crew: FULL, fwdEX: false, fwdMEM: false },
      intro: '五個人都到齊了。可是下一道要用上一道的醬，得等醬上完菜、歸位才拿得到。',
      rant: '醬明明就好了，為什麼要等它端出去再拿回來？',
      shop: '只夠練一招。看看菜單，下一道通常用的是誰的醬？',
      options: [
        { id: 'ex', name: '隔壁直接遞', sub: '剛炒好，馬上遞給下一鍋', price: 200, cfg: { fwdEX: true } },
        { id: 'mem', name: '隔兩站丟過來', sub: '要上菜了，回頭丟給炒鍋', price: 200, cfg: { fwdMEM: true } },
      ],
      goal: [36, 28, 22],
      after: { ex: '醬一起鍋就遞過去，幾乎不用等。', mem: '有快，但醬還是得先多走一站。' },
      term: '轉送 forwarding（bypassing）',
      card: '這種「要等上一道結果」叫 data hazard。答案算好就直接接給下一個，不必等它寫回暫存器。',
      bridge: '兩招後來都學會了。真正的 CPU 通常也是兩條路都接。',
    },
    {
      id: 3, title: '料還在路上', rush: 'combo', ui: 'order',
      base: learnt,
      intro: '同一套合菜出四桌。會遞醬了，但「搬料」的下一張就要用那個料，還是得乾等一拍。',
      rant: '料都還沒到，你要遞什麼？遞空氣喔？',
      shop: '不花錢，動腦就好：重排這七張單，讓等料的空檔有別的事做。小心，紅碟子會重複用！',
      goal: [40, 36, 32],
      term: '指令排程 instruction scheduling',
      card: '這種等待叫 load-use hazard，轉送也救不了。編譯器會偷偷幫你換順序，塞一張不相干的單進空檔。',
      bridge: '重複用同一個碟子造成的麻煩，第六關會有人幫你解決。',
    },
    {
      id: 4, title: '檯面大戰', rush: 'counter', ui: 'pick',
      base: Object.assign({ cache: BOX.small }, learnt),
      intro: '料不會憑空出現：檯面 1 拍、冰箱 6 拍、對街市場 30 拍。檯面四格，每種料有固定的格子。',
      rant: '蔥跟蒜一直互踢！旁邊的格子明明空著！',
      shop: '只能改一樣。問題是不夠大，還是擺法太死？',
      options: [
        { id: 'big', name: '換大檯面', sub: '4 格變 8 格，位置照樣固定', price: 500, cfg: { cache: BOX.big } },
        { id: 'free', name: '兩格隨便放', sub: '一樣 4 格，每種料有 2 格可選', price: 500, cfg: { cache: BOX.free } },
        { id: 'crate', name: '整箱搬', sub: '一次搬相鄰 4 樣，一格放一箱', price: 500, cfg: { cache: BOX.crate } },
      ],
      goal: [0, 0, 0],
      after: {
        big: '蛤蜊和九層塔分開了，但蔥和蒜算出來還是同一格。',
        free: '總共還是四格，但蔥和蒜可以並排，誰也不用走。',
        crate: '辣椒跟著蛤蜊那箱一起到，賺到。但蔥那箱跟蒜那箱還在互踢。',
      },
      term: '快取 cache 與 2-way set associative',
      card: '檯面是 L1、冰箱是 L2、市場是主記憶體。蔥蒜互踢叫 conflict miss，不一定要變大，讓它有位置可選就好。',
      bridge: '「整箱搬」也是真的，叫 cache line，照順序拿東西時特別划算。去自由廚房的「大盤點」試試。',
    },
    {
      id: 5, title: '阿伯還要一杯嗎', rush: 'regulars', ui: 'predict',
      base: Object.assign({ predictor: 'stall' }, learnt),
      intro: '熟客還沒開口，後面就不知道要做哪張單，全廚房只能等他想好。',
      rant: '不會先猜嗎？猜錯頂多倒掉！',
      shop: '選一個人來猜。猜對不用等，猜錯做到一半的全部進廚餘桶。',
      options: [
        { id: 'nt', name: '一律猜「不要」', sub: '樂天派工讀生，免費', price: 0, cfg: { predictor: 'nt' } },
        { id: '1bit', name: '上次怎樣就怎樣', sub: '記性只有一次的阿弟', price: 200, cfg: { predictor: '1bit' } },
        { id: '2bit', name: '算命仙', sub: '連錯兩次才改口', price: 300, cfg: { predictor: '2bit' } },
        { id: 'self', name: '我自己猜阿伯', sub: '你來喊，喊完再開火', price: 0, cfg: { predictor: 'script' } },
      ],
      goal: [0, 0, 0],
      after: {
        nt: '阿姨是猜對了，阿伯可是很能喝的。',
        '1bit': '阿伯說一次「不要」，他就連錯兩次。',
        '2bit': '阿伯偶爾說不要，算命仙不會因此就動搖。',
      },
      term: '分支預測 branch prediction',
      card: '算命仙是 2-bit 飽和計數器：很有把握的時候，要連錯兩次才會改口。猜錯倒掉叫 pipeline flush。',
      bridge: '現代 CPU 的預測器記得更長的歷史，連「第四杯會說不要」都學得起來。',
    },
    {
      id: 6, title: '龍蝦還沒買回來', rush: 'market', ui: 'shop',
      base: Object.assign({ predictor: '2bit', cache: BOX.small }, learnt),
      intro: '海鮮要去對街市場買，來回 30 拍。後面的青菜、煎蛋明明不用龍蝦，卻全部跟著排隊。',
      rant: '青菜先炒會怎樣？！會怎樣？！',
      shop: '預算 $600，可以混搭。',
      budget: 600,
      options: [
        { id: 'wide', name: '開第二條線', sub: '每站兩個人，還是照順序', price: 300, cfg: { width: 2 } },
        { id: 'rob4', name: '小出菜台 4 格', sub: '料齊的先炒，照順序上菜', price: 300, cfg: { ooo: true, rob: 4 }, group: 'rob' },
        { id: 'rob12', name: '大出菜台 12 格', sub: '一次看更多張單', price: 600, cfg: { ooo: true, rob: 12 }, group: 'rob' },
      ],
      goal: [0, 0, 0],
      after: {
        wide: '炒菜是快了一點，但三趟市場照樣一趟一趟等，人多也沒用。',
        rob4: '有插隊先炒，但四格很快就被等龍蝦的單塞滿。',
        'wide+rob4': '兩條線一起上菜單，四格的出菜台一下就塞爆，比只開第二條線還慢。',
        rob12: '龍蝦還在路上，處女蟳那趟也出發了！青菜先炒好放著，等龍蝦上了再依序端出去。',
      },
      term: '亂序執行 out-of-order execution',
      card: '誰的料齊了誰先炒，但上菜照原本順序（in-order commit），客人看不出你插過隊。出菜台就是 reorder buffer。',
      bridge: '「第二條線」叫 superscalar，真正的 CPU 兩招一起用。去自由廚房全部打開看看。',
    },
  ];
  // 門檻由模擬器實際跑出來的數字訂（test/levels.test.js 會檢查）
  levels[3].goal = [250, 221, 200];
  levels[4].goal = [99, 87, 81];
  levels[5].goal = [105, 90, 73];

  function setup(level, picks, extra) {
    const cfg = Object.assign({}, level.base);
    for (const o of level.options || []) if (picks.includes(o.id)) Object.assign(cfg, o.cfg);
    return Object.assign(cfg, extra);
  }
  function program(level, order) {
    if (level.rush === 'combo') return { src: comboWith(order || [0, 1, 2, 3, 4, 5, 6]), mem: mem() };
    return rush[level.rush];
  }
  /** 重排後的每一道菜，味道跟原本一樣嗎？回傳第一張做壞的（或 null）。 */
  function wrongDish(sim, order) {
    const taste = (o) => {
      const p = sim.assemble(comboWith(o)), out = {};
      sim.golden(p, mem()).commits.forEach((c, i) => { out[Math.floor(i / 7) + ':' + p[c.pc].k] = c.val; });
      return out;
    };
    const a = taste([0, 1, 2, 3, 4, 5, 6]), b = taste(order);
    for (const key of Object.keys(a)) if (a[key] !== b[key]) return comboRound[+key.split(':')[1]].n;
    return null;
  }
  return { levels, rush, BOX, FULL, comboRound, setup, program, wrongDish, UNCLE_PC: 6, UNCLE: 'YYYNYYYNYYYN' };
});
