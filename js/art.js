/* 熱炒店的所有圖都在這裡用程式畫出來：師傅、客人、鍋子、食材。只管畫，不知道遊戲規則。 */
(function () {
  'use strict';
  const INK = '#2b1510';
  const SAUCE = ['#ffffff', '#e0261c', '#ff8a14', '#ffd21c', '#4fa83d', '#1fa6a0', '#3a6fd8', '#f07ba6', '#8a4b22', '#f4efe2'];
  const FONT = '"Huninn","PingFang TC","Microsoft JhengHei","Noto Sans TC","WenQuanYi Zen Hei",sans-serif';
  const SIGN = '"WDXL Lubrifont TC","PingFang TC","Microsoft JhengHei","Noto Sans TC","WenQuanYi Zen Hei",sans-serif';

  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
  function fs(c, fill, lw) { c.fillStyle = fill; c.fill(); if (lw !== 0) { c.lineWidth = lw || 2; c.strokeStyle = INK; c.stroke(); } }
  function circ(c, x, y, r, fill, lw) { c.beginPath(); c.arc(x, y, r, 0, 7); fs(c, fill, lw); }
  function oval(c, x, y, a, b, fill, lw, rot) { c.beginPath(); c.ellipse(x, y, a, b, rot || 0, 0, 7); fs(c, fill, lw); }
  function line(c, pts, col, w) { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); }
  function text(c, s, x, y, size, col, o) {
    o = o || {};
    c.font = (o.bold ? '700 ' : '') + size + 'px ' + (o.sign ? SIGN : FONT);
    c.textAlign = o.align || 'center'; c.textBaseline = 'middle';
    if (o.halo) { c.lineWidth = o.hw || 4; c.lineJoin = 'round'; c.strokeStyle = o.halo; c.strokeText(s, x, y); }
    c.fillStyle = col; c.fillText(s, x, y);
  }

  const CAST = {
    boss:   { skin: '#f3bd90', shirt: '#e8407a', apron: '#ffd9e5', hair: 'perm', hc: '#4b2413', lips: true },   // 老闆娘
    chop:   { skin: '#e9ab78', shirt: '#ffffff', apron: '#2f8f6b', hair: 'band', hc: '#1f1512' },              // 備料
    fire:   { skin: '#d98d5a', shirt: '#f7f3e8', apron: '#c81e1a', hair: 'bandana', hc: '#c81e1a', beard: true, big: true }, // 火哥
    run:    { skin: '#efb98a', shirt: '#ffcb1f', apron: null, hair: 'cap', hc: '#1565b8' },                     // 跑腿
    serve:  { skin: '#f0b98c', shirt: '#6bbf59', apron: '#fff4c9', hair: 'bun', hc: '#2b1a14', lips: true },   // 上菜
    seer:   { skin: '#ecc199', shirt: '#7a3b1e', apron: '#e9b93a', hair: 'seer', hc: '#dcd6c8', glasses: true },
    kid:    { skin: '#efb98a', shirt: '#ff7a3c', apron: null, hair: 'cap', hc: '#c81e1a' },
    uncle:  { skin: '#e2a06d', shirt: '#eef2f2', apron: null, hair: 'bald', hc: '#8f8a83' },
    auntie: { skin: '#f3c39b', shirt: '#a7479b', apron: null, hair: 'perm', hc: '#7c2f1c', lips: true },
    c1:     { skin: '#f0b98c', shirt: '#2d86c9', apron: null, hair: 'short', hc: '#1c1210' },
    c2:     { skin: '#d9935f', shirt: '#f2b21b', apron: null, hair: 'bun', hc: '#3a1c10', lips: true },
    c3:     { skin: '#f3c39b', shirt: '#3fae9b', apron: null, hair: 'short', hc: '#6b3a1c' },
    c4:     { skin: '#e6a877', shirt: '#d6452b', apron: null, hair: 'cap', hc: '#2a8f58' },
  };

  /** 腳站在 (x,y)。o: {who, walk 0..1 相位或 null, mood 0開心..1爆氣, s 縮放, dir, sit, arms:'up'|'cook'|null, t} */
  function person(c, x, y, o) {
    const p = CAST[o.who], s = (o.s || 1) * (p.big ? 1.12 : 1), mood = o.mood || 0;
    const w = o.walk == null ? 0 : Math.sin(o.walk * Math.PI * 2);
    const bob = o.walk == null ? (o.bob || 0) : -Math.abs(w) * 3;
    c.save(); c.translate(x, y); c.scale(s * (o.dir === -1 ? -1 : 1), s);
    if (!o.sit) {
      c.fillStyle = 'rgba(43,21,16,.22)'; c.beginPath(); c.ellipse(0, 1, 13, 4, 0, 0, 7); c.fill();
      // 腿和藍白拖
      for (const k of [-1, 1]) {
        const fx = k * 4.5 + w * k * 6, fy = -Math.max(0, w * k) * 4;
        line(c, [[k * 4, -13 + bob], [fx, fy - 2]], INK, 7); line(c, [[k * 4, -13 + bob], [fx, fy - 2]], '#3d4d63', 4);
        c.beginPath(); c.ellipse(fx + 1.5, fy - 1, 5, 2.6, 0, 0, 7); fs(c, '#fff', 1.5);
        line(c, [[fx - 0.5, fy - 3], [fx + 3, fy - 2]], '#1b5fc4', 2);
      }
    }
    c.translate(0, bob);
    // 身體
    c.beginPath(); c.moveTo(-10, -11); c.quadraticCurveTo(-13, -30, -7, -32); c.lineTo(7, -32); c.quadraticCurveTo(13, -30, 10, -11); c.closePath(); fs(c, p.shirt);
    if (p.apron) { c.beginPath(); c.moveTo(-5, -28); c.lineTo(5, -28); c.lineTo(8, -10); c.lineTo(-8, -10); c.closePath(); fs(c, p.apron, 1.5); }
    // 手
    const t = o.t || 0;
    const arm = (sx, hx, hy) => { line(c, [[sx, -28], [hx, hy]], INK, 7.5); line(c, [[sx, -28], [hx, hy]], p.skin, 4.5); };
    if (o.arms === 'up') { arm(-9, -13, -44); arm(9, 13, -44); }
    else if (o.arms === 'cook') { const q = Math.sin(t / 70) * 3; arm(9, 14, -19 + q); arm(-9, -5, -17 - q); }
    else if (o.arms === 'bang') { const q = Math.abs(Math.sin(t / 90)) * 10; arm(-9, -14, -14 - q); arm(9, 14, -14 - (10 - q)); }
    else { arm(-9, -12 - w * 3, -17); arm(9, 12 - w * 3, -17); }
    // 頭
    const face = mood > 0.66 ? '#e8553a' : mood > 0.4 ? '#ee9468' : p.skin;
    if (p.hair === 'perm') { for (const [a, b, r] of [[-10, -42, 6], [10, -42, 6], [-8, -51, 7], [8, -51, 7], [0, -55, 7], [-11, -36, 5], [11, -36, 5]]) circ(c, a, b, r, p.hc); }
    if (p.hair === 'bun') circ(c, 0, -57, 6, p.hc);
    circ(c, 0, -42, 11.5, face);
    c.fillStyle = p.hc;
    if (p.hair === 'perm') { c.beginPath(); c.arc(0, -45, 10.5, Math.PI, 0); c.fill(); }
    if (p.hair === 'short' || p.hair === 'bun') { c.beginPath(); c.arc(0, -43, 11.5, Math.PI * 1.02, -0.05); c.quadraticCurveTo(4, -49, -3, -47); c.closePath(); fs(c, p.hc); }
    if (p.hair === 'band') { c.beginPath(); c.arc(0, -43, 11.5, Math.PI, 0); c.closePath(); fs(c, p.hc); c.fillStyle = '#fff'; c.fillRect(-11, -48, 22, 4); circ(c, 0, -46, 1.7, '#d7261e', 0); }
    if (p.hair === 'bandana') { c.beginPath(); c.arc(0, -44, 12, Math.PI, 0); c.closePath(); fs(c, p.hc); line(c, [[11, -45], [17, -42], [15, -38]], p.hc, 3.5); for (const a of [-6, 0, 6]) circ(c, a, -50, 1.2, '#fff', 0); }
    if (p.hair === 'cap') { c.beginPath(); c.arc(0, -45, 11.5, Math.PI, 0); c.closePath(); fs(c, p.hc); c.beginPath(); c.ellipse(9, -45, 8, 2.6, 0, 0, 7); fs(c, p.hc, 1.5); }
    if (p.hair === 'bald') { line(c, [[-11, -44], [-11, -39]], p.hc, 3); line(c, [[11, -44], [11, -39]], p.hc, 3); line(c, [[-4, -53], [3, -55]], p.hc, 1.5); }
    if (p.hair === 'seer') { c.beginPath(); c.moveTo(-14, -48); c.lineTo(14, -48); c.lineTo(8, -60); c.lineTo(-8, -60); c.closePath(); fs(c, '#33261f'); c.beginPath(); c.moveTo(-6, -35); c.lineTo(6, -35); c.lineTo(0, -20); c.closePath(); fs(c, p.hc, 1.5); }
    // 臉
    if (p.glasses) { circ(c, -4.5, -42, 4, '#1b1b1b', 1); circ(c, 4.5, -42, 4, '#1b1b1b', 1); line(c, [[-1, -42], [1, -42]], '#1b1b1b', 1.5); }
    else {
      c.fillStyle = INK;
      const blink = (Math.floor(t / 130) + (o.seed || 0) * 7) % 29 === 0;
      for (const k of [-1, 1]) { c.beginPath(); c.ellipse(k * 4.2 + 0.6, -42, 1.7, blink ? 0.5 : 2.2, 0, 0, 7); c.fill(); }
      if (mood > 0.4) { line(c, [[-7.5, -47.5], [-2, -45.5]], INK, 2); line(c, [[8.5, -47.5], [3, -45.5]], INK, 2); }
    }
    if (p.beard) { c.beginPath(); c.ellipse(0.5, -36.5, 6, 2.2, 0, 0, 7); c.fillStyle = INK; c.fill(); }
    c.beginPath(); c.lineWidth = 1.8; c.strokeStyle = p.lips ? '#c3123c' : INK;
    if (o.eat) { c.ellipse(0.5, -36, 3.5, 3, 0, 0, 7); c.fillStyle = '#7d1712'; c.fill(); }
    else if (mood > 0.66) { c.ellipse(0.5, -35, 4.5, 3.2, 0, 0, 7); c.fillStyle = '#5a0d0a'; c.fill(); }
    else if (mood > 0.4) c.arc(0.5, -33, 3.5, Math.PI * 1.15, -0.5);
    else if (!p.beard) c.arc(0.5, -38, 3.5, 0.3, Math.PI - 0.3);
    c.stroke();
    if (mood > 0.8) { const q = (t / 400) % 1; for (const k of [-1, 1]) { c.globalAlpha = 1 - q; circ(c, k * (13 + q * 7), -48 - q * 6, 3 + q * 3, '#fff', 1); } c.globalAlpha = 1; }
    c.restore();
  }

  // ---- 食材 ----
  const NAMED = { 0: 'scallion', 32: 'garlic', 5: 'clam', 9: 'basil', 6: 'chili', 2: 'clam', 3: 'beef', 4: 'cabbage', 64: 'lobster', 80: 'crab', 96: 'fish' };
  const kindOf = (addr) => NAMED[addr] || ['bottle', 'can', 'egg', 'tofu'][((addr % 4) + 4) % 4];
  function food(c, kind, x, y, s) {
    c.save(); c.translate(x, y); c.scale(s, s);
    switch (kind) {
      case 'scallion': for (const k of [-4, 0, 4]) { line(c, [[k * 0.4, 9], [k * 1.4, -9]], INK, 5); line(c, [[k * 0.4, 9], [k * 0.6, 3]], '#fff', 3); line(c, [[k * 0.6, 3], [k * 1.4, -9]], '#46a332', 3); } break;
      case 'garlic': c.beginPath(); c.moveTo(0, -10); c.bezierCurveTo(2, -4, 10, -3, 8, 4); c.bezierCurveTo(6, 10, -6, 10, -8, 4); c.bezierCurveTo(-10, -3, -2, -4, 0, -10); fs(c, '#fbf3ea', 1.8); line(c, [[0, -5], [0, 7]], '#c9a6b4', 1.2); break;
      case 'clam': c.beginPath(); c.moveTo(0, 8); c.bezierCurveTo(-14, 2, -9, -9, 0, -8); c.bezierCurveTo(9, -9, 14, 2, 0, 8); fs(c, '#d9c29b', 1.8); for (const k of [-5, 0, 5]) line(c, [[0, 7], [k, -5]], '#8c6a3e', 1); break;
      case 'basil': for (const [a, b, r] of [[-4, 1, -0.6], [5, 0, 0.6], [0, -5, 0]]) oval(c, a, b, 4, 6.5, '#2f8a3a', 1.6, r); line(c, [[0, 9], [0, 0]], '#6c3a72', 2); break;
      case 'chili': c.beginPath(); c.moveTo(-7, -6); c.quadraticCurveTo(9, -7, 9, 8); c.quadraticCurveTo(-1, 6, -7, -6); fs(c, '#e0261c', 1.8); line(c, [[-7, -6], [-10, -9]], '#3b8a2d', 3); break;
      case 'beef': rr(c, -10, -7, 20, 14, 6); fs(c, '#cf3d3f', 1.8); line(c, [[-5, -3], [0, 2], [5, -2]], '#ffd7cf', 2); break;
      case 'cabbage': circ(c, 0, 0, 9, '#a9d16a', 1.8); line(c, [[0, 8], [0, -5]], '#f1f7d6', 2); line(c, [[0, 2], [5, -4]], '#f1f7d6', 1.5); line(c, [[0, 2], [-5, -4]], '#f1f7d6', 1.5); break;
      case 'lobster': oval(c, 0, 1, 5, 8, '#e53b1f', 1.8); for (const k of [-1, 1]) { line(c, [[k * 3, -4], [k * 8, -9]], INK, 4); circ(c, k * 8, -9, 3.2, '#e53b1f', 1.5); } c.beginPath(); c.moveTo(-4, 8); c.lineTo(4, 8); c.lineTo(0, 12); c.closePath(); fs(c, '#c22c14', 1.2); break;
      case 'crab': for (const k of [-1, 1]) { line(c, [[k * 6, 2], [k * 11, 6]], INK, 2); circ(c, k * 9, -6, 3.2, '#f0672a', 1.5); } oval(c, 0, 1, 9, 6, '#f0672a', 1.8); circ(c, -3, -3, 1.2, INK, 0); circ(c, 3, -3, 1.2, INK, 0); break;
      case 'fish': c.beginPath(); c.moveTo(-10, 0); c.quadraticCurveTo(0, -9, 6, 0); c.lineTo(11, -5); c.lineTo(11, 5); c.lineTo(6, 0); c.quadraticCurveTo(0, 9, -10, 0); fs(c, '#5aa4b8', 1.8); circ(c, -5, -1, 1.3, INK, 0); break;
      case 'bottle': rr(c, -4, -3, 8, 12, 2); fs(c, '#2f8f4a', 1.6); rr(c, -2, -10, 4, 7, 1); fs(c, '#2f8f4a', 1.6); c.fillStyle = '#fff'; c.fillRect(-3, 1, 6, 4); break;
      case 'can': rr(c, -6, -8, 12, 16, 2); fs(c, '#e9b93a', 1.6); c.fillStyle = '#d7261e'; c.fillRect(-5, -3, 10, 6); break;
      case 'egg': oval(c, 0, 1, 6.5, 8.5, '#f6dcc0', 1.8); break;
      default: rr(c, -8, -7, 16, 14, 2); fs(c, '#fffbe9', 1.8);
    }
    c.restore();
  }

  const FOODCOL = ['#7fae3b', '#b9532c', '#e59a2e', '#f3dcae', '#8c4a22', '#d9563c', '#f6c945'];
  const hash = (s) => [...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);

  /** 一張單現在長什麼樣。look: raw | cook | done | lid */
  function dish(c, i, x, y, o) {
    o = o || {};
    const s = o.s || 1, h = hash(i.n || '?');
    c.save(); c.translate(x, y); c.rotate(o.rot || 0); c.scale(s, s);
    if (o.look === 'lid') {
      oval(c, 0, 4, 14, 5, '#fff'); c.beginPath(); c.arc(0, 3, 11, Math.PI, 0); c.closePath(); fs(c, '#d5dee0'); circ(c, 0, -10, 2.4, '#8d9a9d', 1.5);
      c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(0, 3, 7.5, Math.PI * 1.15, Math.PI * 1.45); c.stroke();
    } else if (i.op === 'bne' || i.op === 'beq') {
      c.rotate(-0.08); rr(c, -9, -13, 18, 22, 1); fs(c, '#fff'); c.fillStyle = '#d7261e'; c.fillRect(-8, -12, 16, 4);
      text(c, o.ans == null ? '？' : o.ans ? '要' : '否', 0, 1, 13, o.ans == null ? '#d7261e' : INK, { bold: 1 });
    } else if (i.op === 'lw') {
      rr(c, -13, -3, 26, 11, 3); fs(c, '#e8483a');
      for (const k of [-7, 0, 7]) line(c, [[k, 0], [k, 5]], '#a81f16', 2);
      if (o.look !== 'raw') food(c, kindOf(o.addr == null ? i.imm : o.addr), 0, -7, 0.85);
    } else if (i.op === 'mul') {
      line(c, [[-13, -2], [-17, -2]], INK, 4); line(c, [[13, -2], [17, -2]], INK, 4);
      rr(c, -13, -6, 26, 15, 6); fs(c, '#8c4a22'); oval(c, 0, -6, 13, 4, '#5c2d12'); if (o.look !== 'raw') oval(c, 0, -6, 9, 2.4, '#e0a23a', 0);
    } else if (o.look === 'done') {
      oval(c, 0, 3, 15, 6.5, '#fff'); oval(c, 0, 0, 10, 5.5, FOODCOL[h % 7], 1.5); circ(c, -3, -2, 2, FOODCOL[(h >> 4) % 7], 0); circ(c, 4, -1, 2, '#4fa83d', 0);
    } else {
      line(c, [[12, -1], [23, -6]], INK, 6); line(c, [[13, -1], [22, -5.5]], '#b87333', 3);
      c.beginPath(); c.moveTo(-14, -4); c.quadraticCurveTo(0, 16, 14, -4); c.closePath(); fs(c, '#3b3f42');
      oval(c, 0, -4, 14, 4.5, '#565c60');
      if (o.look !== 'raw') { oval(c, 0, -5, 10, 3.6, FOODCOL[h % 7], 0); circ(c, -4, -7, 2.4, FOODCOL[(h >> 4) % 7], 0); circ(c, 3, -7, 2.4, '#4fa83d', 0); circ(c, 0, -5, 2, '#e0261c', 0); }
      else { circ(c, -3, -5, 2, '#a9d16a', 0); circ(c, 3, -5, 2, '#fbf3ea', 0); }
    }
    c.restore();
  }
  function saucer(c, r, x, y, s) { c.save(); c.translate(x, y); c.scale(s || 1, s || 1); oval(c, 0, 1, 6, 4.4, '#fff', 1.6); oval(c, 0, 0.4, 3.8, 2.4, SAUCE[r % 10], 0); c.restore(); }

  function flame(c, x, y, t, s) {
    for (const [dx, h, col, k] of [[-8, 13, '#ff7a14', 0], [7, 14, '#ff7a14', 2], [0, 19, '#ff5a0a', 1], [-4, 10, '#ffd21c', 3], [4, 11, '#ffd21c', 4], [0, 7, '#fff6c8', 5]]) {
      const q = h * s * (0.8 + 0.3 * Math.sin(t / 55 + k * 2));
      c.beginPath(); c.moveTo(x + dx - 5 * s, y); c.quadraticCurveTo(x + dx - 5 * s, y - q * 0.5, x + dx + Math.sin(t / 80 + k) * 2, y - q); c.quadraticCurveTo(x + dx + 5 * s, y - q * 0.5, x + dx + 5 * s, y); c.closePath(); c.fillStyle = col; c.fill();
    }
  }
  function bubble(c, s, x, y, o) {
    o = o || {};
    const size = o.size || 12;
    c.font = '700 ' + size + 'px ' + FONT;
    const w = c.measureText(s).width + 14 + (o.reg ? 14 : 0), h = size + 10;
    x = Math.max(w / 2 + 3, Math.min(o.W - w / 2 - 3, x));
    c.beginPath(); c.moveTo(x - 4, y - 1); c.lineTo(x + (o.tail || 0), y + 7); c.lineTo(x + 5, y - 1); fs(c, o.bg || '#fff');
    rr(c, x - w / 2, y - h, w, h, 7); fs(c, o.bg || '#fff');
    c.fillStyle = o.bg || '#fff'; c.fillRect(x - 3, y - 3, 7, 3);
    text(c, s, x + (o.reg ? 7 : 0), y - h / 2 + 0.5, size, o.col || INK, { bold: 1 });
    if (o.reg) saucer(c, o.reg, x - w / 2 + 12, y - h / 2);
  }
  function cat(c, x, y, t, dir) {
    c.save(); c.translate(x, y); c.scale(dir, 1);
    const w = Math.sin(t / 90) * 3;
    for (const [a, k] of [[-8, 1], [-4, -1], [5, 1], [9, -1]]) line(c, [[a, -4], [a + w * k, 0]], INK, 3);
    line(c, [[-10, -9], [-17, -15 + w * 0.5]], INK, 5); line(c, [[-10, -9], [-17, -15 + w * 0.5]], '#ef9a3c', 2.5);
    oval(c, 0, -8, 12, 5.5, '#ef9a3c'); circ(c, 12, -13, 6, '#ef9a3c');
    for (const k of [8, 14]) { c.beginPath(); c.moveTo(k - 2, -17); c.lineTo(k + 1, -23); c.lineTo(k + 3, -17); fs(c, '#ef9a3c', 1.5); }
    circ(c, 14, -14, 1, INK, 0); for (const k of [-5, 0, 5]) line(c, [[k, -13], [k, -9]], '#b9601a', 2);
    c.restore();
  }
  function scooter(c, x, y, dir, col) {
    c.save(); c.translate(x, y); c.scale(dir, 1);
    circ(c, -11, 0, 5, '#222'); circ(c, 12, 0, 5, '#222'); circ(c, -11, 0, 1.8, '#ccc', 0); circ(c, 12, 0, 1.8, '#ccc', 0);
    c.beginPath(); c.moveTo(-17, -3); c.lineTo(-14, -11); c.lineTo(-1, -11); c.lineTo(1, -4); c.lineTo(7, -4); c.lineTo(9, -17); c.lineTo(13, -17); c.lineTo(15, -3); c.closePath(); fs(c, col);
    rr(c, -9, -25, 11, 15, 4); fs(c, '#f4efe2'); circ(c, -2, -30, 6, '#ffd21c'); c.fillStyle = '#9ad'; c.fillRect(0, -31, 4, 3); line(c, [[0, -21], [9, -18]], INK, 3);
    c.fillStyle = 'rgba(255,240,170,.35)'; c.beginPath(); c.moveTo(15, -14); c.lineTo(50, -20); c.lineTo(50, -2); c.closePath(); c.fill();
    c.restore();
  }

  window.KitchenArt = { INK, SAUCE, FONT, SIGN, rr, fs, circ, oval, line, text, person, food, kindOf, dish, saucer, flame, bubble, cat, scooter };
})();
