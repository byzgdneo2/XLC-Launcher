/* 宣传片配乐 v2「更燃版」：125 BPM / A 小调 / 21 小节 = 40.32s
 * 纯 Node 合成（无采样素材），与 promo.html 共用同一条小节网格：
 *   bar = 1.92s，beat = 0.48s，16 分 = 0.12s
 *
 * 相比 v1 的变化：
 *   - 主旋律换成 5 层 supersaw lead（v1 只有琶音，所以听感偏 ambient）
 *   - 贝斯改 16 分 rolling bass（带饱和），低频有推进感
 *   - 鼓组重做：更 fat 的 kick、独立 snare、crash、32 分加花
 *   - 加发送式混响，段落动态拉开（intro 薄 / C 段最满）
 *   - 转场加 riser + 军鼓滚奏 + 低频冲击
 *
 * 用法：node qa/promo2/music.js out.wav
 */
const fs = require('fs');

const SR = 44100;
const BPM = 125, BEAT = 60 / BPM, BAR = BEAT * 4;
const BARS = 21;
const DUR = BARS * BAR;                       // 40.32
const N = Math.round(DUR * SR);
const S16 = BAR / 16;                         // 16 分音符时长

const bus = () => ({ L: new Float32Array(N), R: new Float32Array(N) });
const drums = bus(), bass = bus(), pad = bus(), arp = bus(), lead = bus(), fx = bus();

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const sec = (bar, beat = 0) => (bar * 4 + beat) * BEAT;
const s16 = (bar, step) => bar * BAR + step * S16;   // 16 分网格定位
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const saw = ph => 2 * ((ph / (2 * Math.PI)) % 1) - 1;

/* 一阶高通（就地），给 pad / arp 切低频 */
function highpass(b, cut) {
  const a = Math.exp(-2 * Math.PI * cut / SR);
  let lx = 0, ly = 0, rx = 0, ry = 0;
  for (let i = 0; i < N; i++) {
    ly = a * (ly + b.L[i] - lx); lx = b.L[i]; b.L[i] = ly;
    ry = a * (ry + b.R[i] - rx); rx = b.R[i]; b.R[i] = ry;
  }
}

/* ================= 乐器 ================= */

/* 底鼓：低频更 fat，衰减更长，带 click */
function kick(t, amp = 1) {
  const i0 = Math.round(t * SR), n = Math.round(0.46 * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const idx = i0 + i; if (idx >= N) break;
    const x = i / n;
    const f = 40 + 150 * Math.exp(-x * 26);
    ph += 2 * Math.PI * f / SR;
    const env = Math.exp(-x * 4.6);
    const click = Math.exp(-x * 260) * 0.34;
    let v = Math.sin(ph) * env + (Math.random() * 2 - 1) * click;
    v = Math.tanh(v * 1.5) * 0.78;
    drums.L[idx] += v * amp; drums.R[idx] += v * amp;
  }
}

/* 军鼓：body + 噪声，比 clap 更实 */
function snare(t, amp = 1) {
  const i0 = Math.round(t * SR), n = Math.round(0.18 * SR);
  let pb = 0;
  for (let i = 0; i < n; i++) {
    const idx = i0 + i; if (idx >= N) break;
    const x = i / n;
    pb += 2 * Math.PI * (196 - 60 * x) / SR;
    const body = Math.sin(pb) * Math.exp(-x * 9) * .5;
    const nz = (Math.random() * 2 - 1) * Math.exp(-x * 11) * .5;
    const v = (body + nz) * amp * .95;
    drums.L[idx] += v; drums.R[idx] += v * .95;
  }
}

function clap(t, amp = 1) {
  for (const [d, g] of [[0, 1], [0.011, .72], [0.024, .46]]) {
    const i0 = Math.round((t + d) * SR), n = Math.round(0.15 * SR);
    for (let i = 0; i < n; i++) {
      const idx = i0 + i; if (idx >= N) break;
      const x = i / n;
      const v = (Math.random() * 2 - 1) * Math.exp(-x * 14) * g * .3;
      drums.L[idx] += v * amp; drums.R[idx] += v * amp * .9;
    }
  }
}

function hat(t, amp = 1, open = false) {
  const dur = open ? 0.19 : 0.042;
  const i0 = Math.round(t * SR), n = Math.round(dur * SR);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const idx = i0 + i; if (idx >= N) break;
    const x = i / n;
    const w = Math.random() * 2 - 1;
    const hpv = w - prev; prev = w;
    const v = hpv * Math.exp(-x * (open ? 6.2 : 42)) * amp * .55;
    drums.L[idx] += v * .86; drums.R[idx] += v;
  }
}

/* 吊镲：落点用，高频长尾 */
function crash(t, amp = 1) {
  const i0 = Math.round(t * SR), n = Math.round(1.7 * SR);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const idx = i0 + i; if (idx >= N) break;
    const x = i / n;
    const w = Math.random() * 2 - 1;
    const hp = w - prev * .55; prev = w;
    const v = hp * Math.exp(-x * 2.6) * amp * .45;
    fx.L[idx] += v * .9; fx.R[idx] += v;
  }
}

/* 贝斯：饱和锯齿 + 正弦下潜，16 分用短包络 */
function bassHit(t, midi, amp = 1, dur = 0.115) {
  const f = mtof(midi);
  const i0 = Math.round(t * SR), n = Math.round(dur * SR);
  let p = 0, p2 = 0, p3 = 0;
  for (let i = 0; i < n; i++) {
    const idx = i0 + i; if (idx >= N) break;
    const x = i / n;
    const env = Math.min(1, x * 160) * Math.exp(-x * 3.2);
    p += 2 * Math.PI * f / SR;
    p2 += 2 * Math.PI * f * 2 / SR;
    p3 += 2 * Math.PI * f * 0.5 / SR;
    let v = Math.sin(p) * .56 + saw(p) * .26 + Math.sin(p2) * .12 + Math.sin(p3) * .2;
    v = Math.tanh(v * 2.1) * .62;
    bass.L[idx] += v * env * amp;
    bass.R[idx] += v * env * amp;
  }
}

/* supersaw 主音：多层失谐锯齿 + 低八度 sub */
function leadNote(t, dur, midi, amp = 1, o = {}) {
  const f = mtof(midi);
  const DET = o.det || [-0.015, -0.008, 0, 0.008, 0.015];
  const n = Math.round((dur + (o.rel ?? 0.16)) * SR);
  const i0 = Math.round(t * SR);
  const ph = new Float64Array(DET.length);
  for (let k = 0; k < DET.length; k++) ph[k] = (k * 0.618) * 2 * Math.PI;
  const cut = o.cut ?? 4200;
  const a = Math.exp(-2 * Math.PI * cut / SR);
  const atk = o.atk ?? 0.006;
  const rel = o.rel ?? 0.16;
  const pan = o.pan ?? .5;
  const gl = Math.cos(pan * Math.PI / 2) * amp, gr = Math.sin(pan * Math.PI / 2) * amp;
  let lp = 0, sub = 0;
  for (let i = 0; i < n; i++) {
    const idx = i0 + i; if (idx >= N) break;
    const x = i / SR;
    let env = Math.min(1, x / atk) * (0.78 + 0.22 * Math.exp(-x * 2.6));
    if (x > dur) env *= Math.max(0, 1 - (x - dur) / rel);
    let s = 0;
    for (let k = 0; k < DET.length; k++) {
      ph[k] += 2 * Math.PI * f * (1 + DET[k]) / SR;
      s += saw(ph[k]);
    }
    s /= DET.length * 0.62;
    lp += (s - lp) * (1 - a);
    sub += 2 * Math.PI * f * 0.5 / SR;
    const drv = Math.tanh(lp * 1.7) * .72;      /* 轻饱和：补 2/3 次谐波 */
    const v = (drv + Math.sin(sub) * .24) * env;
    lead.L[idx] += v * gl; lead.R[idx] += v * gr;
  }
}

/* 和弦铺底 */
const env2 = x => 0.86 + 0.14 * Math.sin(x * 0.9);
function padChord(t, dur, midis, amp = 1) {
  for (const m of midis) {
    for (const [det, pan] of [[-0.0016, .3], [0.0019, .7]]) {
      const f = mtof(m) * (1 + det);
      const i0 = Math.round(t * SR), n = Math.round((dur + 0.5) * SR);
      let p1 = 0, p2 = 0;
      const gl = Math.cos(pan * Math.PI / 2), gr = Math.sin(pan * Math.PI / 2);
      for (let i = 0; i < n; i++) {
        const idx = i0 + i; if (idx >= N) break;
        const x = i / SR;
        const att = Math.min(1, x / 0.38);
        const rel = x > dur ? Math.max(0, 1 - (x - dur) / 0.5) : 1;
        const env = att * rel * env2(x);
        p1 += 2 * Math.PI * f / SR;
        p2 += 2 * Math.PI * f * 2.004 / SR;
        const v = (Math.sin(p1) * .54 + saw(p1) * .16 + Math.sin(p2) * .15 + Math.sin(p1 * 3) * .05) * env;
        pad.L[idx] += v * gl * amp; pad.R[idx] += v * gr * amp;
      }
    }
  }
}

function pluck(t, midi, amp = 1, pan = 0.5) {
  const f = mtof(midi);
  const i0 = Math.round(t * SR), n = Math.round(0.3 * SR);
  let p = 0;
  const gl = Math.cos(pan * Math.PI / 2) * amp, gr = Math.sin(pan * Math.PI / 2) * amp;
  for (let i = 0; i < n; i++) {
    const idx = i0 + i; if (idx >= N) break;
    const x = i / n;
    const env = Math.min(1, x * 200) * Math.exp(-x * 8.5);
    p += 2 * Math.PI * f / SR;
    const v = (Math.sin(p) * .7 + saw(p) * .2 + Math.sin(p * 2) * .12) * env;
    arp.L[idx] += v * gl; arp.R[idx] += v * gr;
  }
}

/* 低频冲击（落点） */
function impact(t, amp = 1) {
  const i0 = Math.round(t * SR), n = Math.round(1.2 * SR);
  let p = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    const idx = i0 + i; if (idx >= N) break;
    const x = i / n;
    const f = 34 + 40 * Math.exp(-x * 8);
    p += 2 * Math.PI * f / SR;
    const w = Math.random() * 2 - 1, hp = w - prev; prev = w;
    const v = (Math.sin(p) * Math.exp(-x * 3.6) * .62 + hp * Math.exp(-x * 30) * .1) * amp;
    fx.L[idx] += v; fx.R[idx] += v;
  }
}

/* 军鼓滚奏：越接近落点越密越响 */
function roll(t0, dur, amp = 1) {
  let t = t0, k = 0;
  while (t < t0 + dur - 0.001) {
    const x = (t - t0) / dur;
    const step = 0.115 * (1 - x) + 0.030;
    snare(t, amp * (0.22 + 0.78 * x) * 0.75);
    t += step; k++;
  }
}

/* 上行噪声 riser */
function riser(t, dur, amp = 1) {
  const i0 = Math.round(t * SR), n = Math.round(dur * SR);
  let lp = 0, lp2 = 0;
  for (let i = 0; i < n; i++) {
    const idx = i0 + i; if (idx >= N) break;
    const x = i / n;
    const w = Math.random() * 2 - 1;
    lp = lp * (0.55 + 0.36 * x) + w * (0.45 - 0.36 * x);
    lp2 = lp2 * 0.28 + lp * 0.72;
    const v = (lp - lp2) * Math.pow(x, 1.7) * .3 * amp;
    fx.L[idx] += v * (1 - x * .25); fx.R[idx] += v;
  }
}

/* 下行扫频（段落收口） */
function downlift(t, dur, amp = 1) {
  const i0 = Math.round(t * SR), n = Math.round(dur * SR);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const idx = i0 + i; if (idx >= N) break;
    const x = i / n;
    const w = Math.random() * 2 - 1;
    lp = lp * (0.86 - 0.3 * x) + w * (0.14 + 0.3 * x);
    const v = lp * Math.pow(1 - x, 2.4) * .3 * amp;
    fx.L[idx] += v; fx.R[idx] += v * .92;
  }
}

/* ================= 编排 ================= */

const CH = [
  { root: 33, notes: [57, 60, 64, 69] },   // Am
  { root: 29, notes: [53, 57, 60, 65] },   // F
  { root: 36, notes: [60, 64, 67, 72] },   // C
  { root: 31, notes: [55, 59, 62, 67] },   // G
];

/* 主旋律：[16 分步位, 长度(16分), midi] */
const LEAD = {
  4:  [[0, 3, 76], [3, 3, 72], [6, 2, 74], [8, 4, 76], [12, 4, 81]],
  5:  [[0, 3, 77], [3, 3, 76], [6, 2, 74], [8, 6, 72], [14, 2, 69]],
  6:  [[0, 3, 79], [3, 3, 76], [6, 2, 74], [8, 4, 76], [12, 4, 79]],
  7:  [[0, 4, 79], [4, 2, 74], [6, 2, 71], [8, 4, 74], [12, 4, 79]],
  8:  [[0, 8, 76], [8, 4, 74], [12, 4, 72]],
  10: [[8, 4, 72], [12, 4, 76]],
  11: [[0, 4, 79], [4, 2, 74], [6, 2, 71], [8, 4, 74], [12, 4, 79]],
  12: [[0, 4, 81], [4, 2, 76], [6, 2, 72], [8, 4, 76], [12, 4, 81]],
  13: [[0, 4, 77], [4, 2, 72], [6, 2, 69], [8, 4, 72], [12, 4, 77]],
  14: [[0, 3, 79], [3, 3, 76], [6, 2, 74], [8, 6, 72]],
  15: [[0, 2, 79], [2, 2, 81], [4, 2, 83], [6, 2, 81], [8, 4, 79], [12, 2, 74], [14, 2, 79]],
  16: [[0, 2, 81], [2, 2, 84], [4, 2, 86], [6, 2, 84], [8, 4, 81], [12, 4, 76]],
  17: [[0, 2, 84], [2, 2, 81], [4, 2, 77], [6, 2, 81], [8, 6, 84], [14, 2, 86]],
  18: [[0, 16, 76]],
  19: [[0, 16, 72]],
};

const secOf = bar => bar < 2 ? 'intro' : bar < 4 ? 'build' : bar < 9 ? 'A'
  : bar < 11 ? 'break' : bar < 15 ? 'B' : bar < 18 ? 'C' : 'outro';

for (let bar = 0; bar < BARS; bar++) {
  const ch = CH[bar % 4];
  const s = secOf(bar);
  const t0 = sec(bar);
  const full = s === 'A' || s === 'B' || s === 'C';

  /* ---- pad ---- */
  const padAmp = s === 'intro' ? .30 : s === 'build' ? .33 : s === 'break' ? .46
    : s === 'outro' ? .30 : .38;
  padChord(t0, BAR * .99, ch.notes, padAmp);

  /* ---- 贝斯 ---- */
  if (s === 'build') {
    for (let b = 0; b < 8; b++) {
      bassHit(sec(bar, b * .5), ch.root + (b === 7 ? 12 : 0), (b % 2 === 0 ? .58 : .40));
    }
  } else if (full) {
    const amp = s === 'C' ? .66 : s === 'B' ? .62 : .56;
    for (let i = 0; i < 16; i++) {
      /* 16 分滚动：强拍重、弱拍轻，每 8 个 16 分里跳一次八度 */
      let a = (i % 4 === 0 ? 1 : i % 2 === 0 ? .74 : .52) * amp;
      let note = ch.root;
      if (i === 6 || i === 14) note += 12;
      if (s === 'C' && i === 11) note += 7;
      bassHit(s16(bar, i), note, a, 0.112);
    }
  } else if (s === 'break' && bar === 10) {
    for (let i = 8; i < 16; i++) bassHit(s16(bar, i), ch.root, .3 + (i - 8) * .06, .11);
  }

  /* ---- 主旋律 ---- */
  const lic = LEAD[bar];
  if (lic) {
    const isC = s === 'C', isB = s === 'B';
    for (const [st, ln, midi] of lic) {
      const t = s16(bar, st), dur = ln * S16 * .94;
      const amp = isC ? .92 : isB ? .84 : s === 'outro' ? .34 : s === 'break' ? .30 : .80;
      const cut = isC ? 6200 : isB ? 5200 : 4400;
      leadNote(t, dur, midi, amp, { cut, pan: .46, rel: ln >= 6 ? .3 : .16 });
      if (isB || isC) {
        /* 低八度加厚，往两侧铺 */
        leadNote(t, dur, midi - 12, amp * .36, { cut: 2200, pan: .22, rel: .2 });
        leadNote(t, dur, midi - 12, amp * .36, { cut: 2200, pan: .78, rel: .2 });
      }
      if (isC) {
        /* 高八度薄层，末段多一道亮线 */
        leadNote(t, dur, midi + 12, amp * .26, { cut: 8000, pan: .5, rel: .14 });
      }
    }
  }

  /* ---- 琶音 ---- */
  const PATS = [
    [0, 1, 2, 3, 2, 1, 2, 3],
    [0, 2, 1, 3, 2, 3, 1, 2],
    [0, 1, 3, 2, 1, 3, 2, 0],
    [0, 3, 1, 2, 3, 0, 2, 1],
  ];
  const pat = PATS[Math.floor(bar / 4) % 4];
  if (s !== 'outro' || bar < 20) {
    for (let i = 0; i < 16; i++) {
      const inBar = i / 16;
      let amp = s === 'intro' ? .16 : s === 'build' ? .24 : s === 'break' ? .27 : .24;
      if (s === 'outro') amp *= (1 - (bar - 18) / 3) * .8;
      if (s === 'break' && i % 2 === 1) continue;
      if (full && i % 4 !== 0) amp *= .72;         /* 主旋律在场时琶音让位 */
      const note = ch.notes[pat[i % 8]] + (i >= 8 ? 12 : 0);
      pluck(s16(bar, i), note, amp, i % 2 ? .64 : .36);
    }
  }
  if (s === 'break' && bar === 10) {
    /* 间奏末拍的上行琶音，把落点顶出来 */
    for (let i = 0; i < 8; i++) {
      pluck(s16(bar, 8 + i), ch.notes[i % 4] + 24 + (i >= 4 ? 5 : 0), .20, .5);
    }
  }

  /* ---- 鼓组 ---- */
  /* 进大段落前一小节：kick 加密到 8 分，做出"加速"的推力 */
  const kickDense = bar === 3 || bar === 14;
  if ((s === 'build' || full || (s === 'outro' && bar === 18)) && !kickDense) {
    for (let b = 0; b < 4; b++) {
      let a = s === 'build' ? .82 : s === 'outro' ? .78 : 1;
      kick(s16(bar, b * 4), b === 0 ? a : a * .9);
    }
    if (s === 'C' || s === 'B') {
      kick(s16(bar, 15), .55);                     /* 末拍 16 分补一下，推着走 */
    }
  }
  if (kickDense) {
    for (let i = 0; i < 8; i++) kick(sec(bar, i * .5), .56 + i * .045);
  }
  if (s === 'intro' && bar === 1) {
    kick(s16(bar, 0), .6); kick(s16(bar, 8), .48);
  }
  if (full) {
    clap(s16(bar, 4), .92); clap(s16(bar, 12), .96);
    for (let i = 0; i < 16; i++) {
      let a = i % 4 === 0 ? .46 : i % 2 === 0 ? .30 : .20;
      if (s === 'C') a *= 1.22;
      hat(s16(bar, i), a);
    }
    if (bar % 2 === 1) hat(s16(bar, 14), .42, true);
    if (s === 'B' || s === 'C') {
      snare(s16(bar, 7), .30); snare(s16(bar, 15), .36);
      for (let i = 12; i < 16; i++) if (bar % 4 === 3) snare(s16(bar, i), .18 + (i - 12) * .05);
    }
    if (s === 'C') {
      for (let i = 0; i < 4; i++) {                 /* 32 分加花 */
        hat(s16(bar, i * 4 + 3), .18); hat(s16(bar, i * 4 + 3.5), .12);
        snare(s16(bar, i * 4), .34);                /* 顶一层军鼓，硬起来 */
      }
    }
  }
  if (s === 'build' || (s === 'outro' && bar === 18)) {
    for (let b = 0; b < 8; b++) hat(sec(bar, b * .5), b % 2 ? .30 : .18);
  }
  if (s === 'break') {
    if (bar === 9) { for (let b = 0; b < 4; b++) hat(sec(bar, b), .16); }
    if (bar === 10) {
      for (let i = 0; i < 8; i++) hat(s16(bar, i), .12 + i * .02);
    }
  }

  /* ---- 转场 ---- */
  const dropBars = [2, 4, 11, 15, 18];
  if (dropBars.includes(bar)) {
    impact(t0, bar === 4 || bar === 15 ? 1 : .8);
    crash(t0, bar === 4 || bar === 15 ? .95 : .7);
  }
  if (bar === 1) riser(sec(bar, 2), BEAT * 2, .55);
  if (bar === 3) { riser(sec(bar, 0), BAR * .98, 1); roll(sec(bar, 2), BEAT * 2, .9); }
  if (bar === 10) { riser(sec(bar, 0), BAR * .98, .9); roll(sec(bar, 2), BEAT * 2, .85); }
  if (bar === 14) { riser(sec(bar, 2), BEAT * 2, .85); roll(sec(bar, 3), BEAT, .8); }
  if (bar === 17) downlift(sec(bar, 2), BEAT * 2, .8);
}

/* ================= 效果 ================= */

/* 琶音 ping-pong 延迟 3/16 */
(function delay() {
  const d = Math.round(BEAT * 0.75 * SR);
  const bufL = new Float32Array(N), bufR = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const dl = i - d >= 0 ? bufL[i - d] : 0;
    const dr = i - d >= 0 ? bufR[i - d] : 0;
    bufL[i] = arp.L[i] + dr * 0.32;
    bufR[i] = arp.R[i] + dl * 0.32;
    arp.L[i] = arp.L[i] + dl * 0.26;
    arp.R[i] = arp.R[i] + dr * 0.26;
  }
})();

/* 发送式混响：多抽头反馈延迟网络 */
const rvInL = new Float32Array(N), rvInR = new Float32Array(N);
for (let i = 0; i < N; i++) {
  rvInL[i] = lead.L[i] * .55 + arp.L[i] * .26 + pad.L[i] * .14 + fx.L[i] * .18;
  rvInR[i] = lead.R[i] * .55 + arp.R[i] * .26 + pad.R[i] * .14 + fx.R[i] * .18;
}
const rvL = new Float32Array(N), rvR = new Float32Array(N);
(function reverb() {
  const TAPS = [0.0179, 0.0233, 0.0299, 0.0371, 0.0431, 0.0527];
  const g = 0.5 / TAPS.length;
  for (let k = 0; k < TAPS.length; k++) {
    const d = Math.round(TAPS[k] * SR * (k % 2 ? 1.09 : 1));
    const bl = new Float32Array(d), br = new Float32Array(d);
    let idx = 0, lpL = 0, lpR = 0;
    for (let i = 0; i < N; i++) {
      const rl = bl[idx], rr = br[idx];
      lpL = lpL * .70 + rl * .30;
      lpR = lpR * .70 + rr * .30;
      bl[idx] = rvInL[i] + lpL * .74;
      br[idx] = rvInR[i] + lpR * .74;
      rvL[i] += lpL * g; rvR[i] += lpR * g;
      idx = idx + 1 === d ? 0 : idx + 1;
    }
  }
})();

/* 亮度自动化：pad 随段落开合 */
(function brightness() {
  const cutAt = bar => {
    const s = secOf(bar);
    return s === 'intro' ? 900 : s === 'build' ? 2600 : s === 'A' ? 4600
      : s === 'break' ? 3000 : s === 'B' ? 6400 : s === 'C' ? 9000 : 2400;
  };
  for (let bar = 0; bar < BARS; bar++) {
    const i0 = Math.round(sec(bar) * SR), i1 = Math.round(sec(bar + 1) * SR);
    const a = Math.exp(-2 * Math.PI * cutAt(bar) / SR);
    let yl = 0, yr = 0;
    for (let i = i0; i < Math.min(i1, N); i++) {
      yl = (1 - a) * pad.L[i] + a * yl; pad.L[i] = yl;
      yr = (1 - a) * pad.R[i] + a * yr; pad.R[i] = yr;
    }
  }
})();

/* 高通：把 pad / arp 的浑浊低频让给 kick 与 bass */
highpass(pad, 110);
highpass(arp, 260);

/* 侧链：kick 包络压低 pad/bass/arp/lead，做出 pumping */
(function sidechain() {
  const env = new Float32Array(N);
  for (let bar = 0; bar < BARS; bar++) {
    const s = secOf(bar);
    if (s === 'break') continue;
    if (!(s === 'build' || s === 'A' || s === 'B' || s === 'C' || (s === 'outro' && bar === 18))) continue;
    for (let b = 0; b < 4; b++) {
      const i0 = Math.round(s16(bar, b * 4) * SR);
      const n = Math.round(0.30 * SR);
      for (let i = 0; i < n; i++) {
        const idx = i0 + i; if (idx >= N) break;
        env[idx] = Math.max(env[idx], Math.exp(-(i / n) * 5.0));
      }
    }
  }
  for (let i = 0; i < N; i++) {
    const bar = Math.floor(i / (BAR * SR));
    const s = secOf(bar);
    const dep = s === 'C' ? .70 : s === 'B' ? .62 : .52;
    const g = 1 - dep * env[i];
    pad.L[i] *= g; pad.R[i] *= g;
    bass.L[i] *= g; bass.R[i] *= g;
    arp.L[i] *= g; arp.R[i] *= g;
    const lg = 1 - dep * .42 * env[i];
    lead.L[i] *= lg; lead.R[i] *= lg;
  }
})();

/* ================= 混音 ================= */
const G = { drums: 1.0, bass: .80, lead: .58, pad: .30, arp: .30, fx: .52, rv: .38 };
const L = new Float32Array(N), R = new Float32Array(N);
let pre = 0;
for (let i = 0; i < N; i++) {
  const l = drums.L[i] * G.drums + bass.L[i] * G.bass + lead.L[i] * G.lead
    + pad.L[i] * G.pad + arp.L[i] * G.arp + fx.L[i] * G.fx + rvL[i] * G.rv;
  const r = drums.R[i] * G.drums + bass.R[i] * G.bass + lead.R[i] * G.lead
    + pad.R[i] * G.pad + arp.R[i] * G.arp + fx.R[i] * G.fx + rvR[i] * G.rv;
  L[i] = l; R[i] = r;
  pre = Math.max(pre, Math.abs(l), Math.abs(r));
}
/* 先归一化到 1.0 再做软削波，最后限到 0.95 */
const g0 = 1.0 / (pre || 1);
let peak = 0;
for (let i = 0; i < N; i++) {
  const l = Math.tanh(L[i] * g0 * 1.12) * .97;
  const r = Math.tanh(R[i] * g0 * 1.12) * .97;
  L[i] = l; R[i] = r;
  peak = Math.max(peak, Math.abs(l), Math.abs(r));
}
const norm = 0.95 / (peak || 1);
/* 首尾淡入淡出 */
for (let i = 0; i < N; i++) {
  const t = i / SR;
  let f = 1;
  if (t < 0.2) f = t / 0.2;
  const tail = DUR - 1.5;
  if (t > tail) f = Math.min(f, Math.max(0, 1 - (t - tail) / 1.5));
  L[i] *= norm * f; R[i] *= norm * f;
}

/* 高频 shelf：补 6k 以上的"空气感"，让整段听起来更亮更现代 */
(function shelf() {
  const a = Math.exp(-2 * Math.PI * 6200 / SR);
  let lx = 0, ly = 0, rx = 0, ry = 0;
  for (let i = 0; i < N; i++) {
    ly = a * (ly + L[i] - lx); lx = L[i];
    ry = a * (ry + R[i] - rx); rx = R[i];
    L[i] += (L[i] - ly) * 0.30;
    R[i] += (R[i] - ry) * 0.30;
  }
  let pk = 0;
  for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  const g = 0.90 / (pk || 1);   /* 留 -1dB 余量，避免 AAC 编码后过冲 */
  for (let i = 0; i < N; i++) { L[i] *= g; R[i] *= g; }
})();

/* ================= 写 WAV ================= */
const pack = (file) => {
  const buf = Buffer.alloc(44 + N * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  let o = 44;
  for (let i = 0; i < N; i++) {
    buf.writeInt16LE(clamp(Math.round(L[i] * 32767), -32768, 32767), o); o += 2;
    buf.writeInt16LE(clamp(Math.round(R[i] * 32767), -32768, 32767), o); o += 2;
  }
  fs.writeFileSync(file, buf);
  return buf.length;
};

const out = process.argv[2] || 'qa/out/bgm.wav';
const size = pack(out);
console.log('[bgm]', out, (size / 1048576).toFixed(2) + 'MB', 'preclip', pre.toFixed(2),
  'peak', peak.toFixed(3), 'dur', DUR);
