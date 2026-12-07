// 程序化 BGM：纯 Web Audio 合成(马林巴旋律 + 弹跳贝斯 + 电子鼓)，零外部资源、零网络请求。
// 只借用 sfx.js 里已经在用户手势后解锁的 AudioContext；解锁前什么都不做，解锁后淡入。
import { getAudioContext } from './sfx.js';

const KEY = 'duck-bgm-muted';
let muted = false;
try {
  muted = localStorage.getItem(KEY) === '1';
} catch {
  muted = false;
}

// C 大调五声音阶，和弦走向 C - Am - F - G，每小节 16 个十六分音符，共 4 小节循环
const ROOTS = [48, 45, 41, 43]; // 低音根音(C3 A2 F2 G2)
const CHORD = [[0, 4, 7, 12], [0, 3, 7, 12], [0, 4, 7, 12], [0, 4, 7, 11]]; // 琶音和弦音(相对根音)
const MELODY = [ // 八分音符，相对 C5(72)；null 为休止
  7, null, 4, 7, 9, 7, 4, null,
  9, null, 7, 4, 7, null, 4, 2,
  9, null, 12, 9, 7, 9, 5, null,
  7, 5, 4, 2, 4, null, 7, null
];
const TEMPO = [100, 120, 132]; // 0 大厅 / 1 比赛 / 2 冲刺·巨鸭
const GAIN = 0.3;

let ctx = null;
let master = null;
let noise = null;
let nextTime = 0;
let step = 0;
let level = 0;
let tempo = TEMPO[0];
let fade = 0; // 0 = 尚未淡入
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function setup(c) {
  ctx = c;
  master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);
  const length = ctx.sampleRate * 0.3;
  noise = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  nextTime = ctx.currentTime + 0.1;
  step = 0;
}

function env(node, t, peak, decay) {
  node.gain.setValueAtTime(0.0001, t);
  node.gain.exponentialRampToValueAtTime(peak, t + 0.008);
  node.gain.exponentialRampToValueAtTime(0.0001, t + decay);
}

function marimba(t, midi, vel = 0.5, decay = 0.32) {
  const g = ctx.createGain();
  env(g, t, vel, decay);
  g.connect(master);
  for (const [mul, amp, len] of [[1, 1, decay], [4, 0.25, decay * 0.35]]) {
    const o = ctx.createOscillator();
    const a = ctx.createGain();
    a.gain.value = amp;
    o.type = 'sine';
    o.frequency.value = hz(midi) * mul;
    o.connect(a).connect(g);
    o.start(t);
    o.stop(t + len + 0.05);
  }
}

function bass(t, midi, vel = 0.5) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'triangle';
  o.frequency.value = hz(midi);
  env(g, t, vel, 0.24);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.3);
}

function kick(t, vel = 0.7) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  env(g, t, vel, 0.16);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.2);
}

function hiss(t, { freq, type, vel, len }) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = ctx.createGain();
  env(g, t, vel, len);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + len + 0.02);
}
const hat = (t, vel) => hiss(t, { freq: 7500, type: 'highpass', vel, len: 0.05 });
const clap = (t) => hiss(t, { freq: 1600, type: 'bandpass', vel: 0.35, len: 0.12 });

function play(i, t) {
  const bar = i >> 4;
  const s = i & 15;
  const root = ROOTS[bar];
  // 鼓：大厅半拍轻柔，比赛四踩地，冲刺加密
  if (level === 0 ? s === 0 || s === 8 : s % 4 === 0) kick(t, level === 0 ? 0.45 : 0.62);
  if (level >= 1 && (s === 4 || s === 12)) clap(t);
  if (level === 2 ? true : level === 1 ? s % 2 === 0 : s % 4 === 2) hat(t, s % 4 === 2 ? 0.22 : 0.12);
  // 贝斯：大厅长音，比赛弹跳八分
  if (level === 0 ? s === 0 || s === 8 : s % 4 === 0 || (s % 4 === 2 && level >= 1)) bass(t, s % 4 === 2 ? root + 12 : root, 0.5);
  if (level === 2 && s % 4 === 3) bass(t, root + 7, 0.3);
  // 马林巴主旋律
  if (s % 2 === 0) {
    const m = MELODY[bar * 8 + s / 2];
    if (m !== null) marimba(t, 72 + m, 0.42, 0.34);
  }
  // 琶音伴奏(比赛阶段)：高八度闪烁
  if (level >= 1 && s % 2 === 1) marimba(t, root + 24 + CHORD[bar][(s >> 1) % 4], level === 2 ? 0.2 : 0.14, 0.18);
}

function frame() {
  try {
    const c = getAudioContext(); // 未解锁 / 全局静音时为 null
    if (!c || c.state !== 'running') {
      nextTime = 0;
      return;
    }
    if (c !== ctx) setup(c);
    if (!nextTime || nextTime < ctx.currentTime - 0.2) nextTime = ctx.currentTime + 0.05;
    const now = ctx.currentTime;
    const want = muted ? 0 : GAIN;
    if (Math.abs(master.gain.value - want) > 0.001 || fade === 0) {
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(want, now + (fade === 0 ? 2.2 : 0.4)); // 首次淡入 2 秒多
      fade = 1;
    }
    if (muted) {
      nextTime = now + 0.1;
      return;
    }
    while (nextTime < now + 0.14) {
      tempo += (TEMPO[level] - tempo) * 0.03;
      play(step, nextTime);
      nextTime += 60 / tempo / 4;
      step = (step + 1) % 64;
    }
  } catch {
    // 任何音频异常都只影响 BGM，不影响游戏
  }
}
setInterval(frame, 30);

export function setBgmLevel(value) {
  level = value;
}

export function isBgmMuted() {
  return muted;
}

export function toggleBgm() {
  muted = !muted;
  try {
    localStorage.setItem(KEY, muted ? '1' : '0');
  } catch {
    // 隐私模式忽略持久化
  }
  return muted;
}
