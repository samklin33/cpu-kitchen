/* 小小的合成音效。預設靜音，按了「聲音」才會建立 AudioContext。 */
(function () {
  'use strict';
  let ac = null, on = false, lastAt = {};
  function tone(f, d, type, v, to) {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d);
  }
  function noise(d, v, f) {
    const n = Math.floor(ac.sampleRate * d), b = ac.createBuffer(1, n, ac.sampleRate), a = b.getChannelData(0);
    for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = b; q.type = 'bandpass'; q.frequency.value = f; g.gain.value = v; s.connect(q).connect(g).connect(ac.destination); s.start();
  }
  const FX = {
    commit: () => { tone(1320, 0.25, 'sine', 0.08); tone(1980, 0.3, 'sine', 0.04); },
    fwd: () => tone(420, 0.12, 'triangle', 0.08, 900),
    flush: () => { tone(220, 0.45, 'sawtooth', 0.07, 60); noise(0.3, 0.12, 500); },
    market: () => { tone(520, 0.1, 'square', 0.03); setTimeout(() => ac && tone(520, 0.14, 'square', 0.03), 130); },
    sizzle: () => noise(0.35, 0.06, 5200),
    good: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => on && tone(f, 0.22, 'triangle', 0.09), i * 90)),
    bad: () => tone(300, 0.5, 'triangle', 0.09, 130),
  };
  window.KitchenSound = {
    toggle() {
      on = !on;
      if (on && !ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { on = false; } }
      if (on && ac.state === 'suspended') ac.resume().catch(() => {});
      return on;
    },
    play(k) {
      if (!on || !ac) return;
      const t = performance.now(); if (t - (lastAt[k] || 0) < 70) return; lastAt[k] = t;
      try { FX[k](); } catch (e) { /* 沒聲音也能炒菜 */ }
    },
  };
})();
