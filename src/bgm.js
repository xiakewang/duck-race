// BGM：优先播放本地 public/bgm.mp3(构建时检测到该文件才会去加载，没有就不发请求、无任何报错)；
// 否则使用 140 BPM 街机竞速合成器(纯 Web Audio 实时合成：四四拍底鼓 / 军鼓+反拍踩镲 / 八度弹跳贝斯 / 锯齿+方波主旋律)。
// 只借用 sfx.js 里已在用户手势后解锁的 AudioContext；解锁前什么都不做，解锁后淡入。
import { getAudioContext } from './sfx.js';

const KEY = 'duck-bgm-muted';
let muted = false;
try {
  muted = localStorage.getItem(KEY) === '1';
} catch {
  muted = false;
}

const HAS_FILE = typeof __HAS_BGM__ !== 'undefined' && __HAS_BGM__;
const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';

// ---------- 编曲：C 大调 I - V - vi - IV(C G Am F)，每小节 16 个十六分音符，共 16 小节 ----------
const ROOT = [36, 43, 45, 41]; // 贝斯根音 C2 G2 A2 F2
const N = null;
// 主旋律：八分音符(每小节 8 个)，全部落在当前和弦的和弦音上(含少量经过音)，不会出现不和谐音程
const LEAD = [
  // A 段 1~4：琶音上行，朗朗上口
  [76, 79, 84, 79, 76, 79, 84, N], [83, 79, 74, 79, 83, 79, 74, N], [81, 76, 72, 76, 81, 76, 72, N], [77, 81, 84, 81, 77, 81, 84, N],
  // A 段 5~8：变奏收束
  [84, N, 79, N, 76, 79, 84, N], [83, N, 79, N, 74, 79, 83, N], [84, 81, 76, 81, 84, N, 81, 76], [84, N, 81, N, 77, 79, 81, 84],
  // B 段 9~12：高音切分，推进感
  [84, 84, N, 79, 84, N, 88, N], [83, 83, N, 79, 83, N, 86, N], [84, 84, N, 81, 84, N, 88, N], [84, 84, N, 81, 84, N, 89, N],
  // B 段 13~16：下行跑动后冲回主题
  [88, 84, 79, 84, 88, N, 84, N], [86, 83, 79, 83, 86, N, 83, N], [84, 81, 76, 81, 84, N, 81, N], [84, 81, 77, 81, 84, N, 89, N]
];
const BARS = LEAD.length;
const BPM = 140;
const GAIN = 0.3;

let ctx = null;
let master = null;
let bus = null; // 合成器总线(大厅阶段在这里滤掉高频)
let busFilter = null;
let leadBus = null;
let noise = null;
let nextTime = 0;
let step = 0;
let level = 0; // 0 大厅 / 1 比赛 / 2 漂移小喷·巨无霸·氮气(提速 5%)
let tempo = BPM;
let fade = 0;
let file = HAS_FILE ? 'pending' : 'none'; // pending → loading → ready | none
let fileSource = null;

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function setup(c) {
  ctx = c;
  master = ctx.createGain();
  master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor?.();
  if (comp) {
    master.connect(comp);
    comp.connect(ctx.destination);
  } else master.connect(ctx.destination);
  bus = ctx.createGain();
  busFilter = ctx.createBiquadFilter();
  busFilter.type = 'lowpass';
  busFilter.frequency.value = 2400;
  bus.connect(busFilter);
  busFilter.connect(master);
  // 主旋律专用：低通 + 轻微失真，让锯齿波更厚但不刺耳
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i / 255) * 2 - 1) * 2.2);
  shaper.curve = curve;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 4200;
  leadBus = ctx.createGain();
  leadBus.connect(shaper);
  shaper.connect(tone);
  tone.connect(bus);
  const length = Math.floor(ctx.sampleRate * 0.4);
  noise = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  nextTime = 0;
  step = 0;
  fade = 0;
  fileSource = null;
  if (file === 'pending') loadFile();
}

// 本地 bgm.mp3：取得并解码成功就无缝循环；任何失败都静默回退到合成器
async function loadFile() {
  file = 'loading';
  try {
    const res = await fetch(`${BASE}bgm.mp3`);
    const type = res.headers.get('content-type') || '';
    if (!res.ok || type.includes('text/html')) throw new Error('no file');
    const data = await res.arrayBuffer();
    const buffer = await new Promise((resolve, reject) => ctx.decodeAudioData(data, resolve, reject)); // 回调式兼容旧 Safari
    fileSource = ctx.createBufferSource();
    fileSource.buffer = buffer;
    fileSource.loop = true;
    fileSource.connect(master);
    fileSource.start();
    file = 'ready';
  } catch {
    file = 'none';
  }
}

function env(g, t, peak, decay, attack = 0.005) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
}

// 底鼓：正弦频率急速下潜 + 瞬态点击
function kick(t, vel) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(165, t);
  o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
  env(g, t, vel, 0.24, 0.002);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + 0.28);
  const c = ctx.createOscillator();
  const cg = ctx.createGain();
  c.type = 'square';
  c.frequency.value = 900;
  env(cg, t, vel * 0.18, 0.012, 0.001);
  c.connect(cg).connect(bus);
  c.start(t);
  c.stop(t + 0.03);
}

function hiss(t, { freq, type, vel, len, q = 0.8 }) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  env(g, t, vel, len, 0.002);
  src.connect(f).connect(g).connect(bus);
  src.start(t);
  src.stop(t + len + 0.02);
}

// 军鼓：噪声 + 三角波鼓身
function snare(t, vel) {
  hiss(t, { freq: 1900, type: 'highpass', vel: vel * 0.9, len: 0.17 });
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(220, t);
  o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
  env(g, t, vel * 0.55, 0.11, 0.002);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + 0.14);
}

const hat = (t, vel, open = false) => hiss(t, { freq: 8000, type: 'highpass', vel, len: open ? 0.085 : 0.035, q: 0.5 });

// 弹跳八度贝斯：锯齿波 + 低通扫频，另叠一层正弦低音垫底
function bass(t, midi, vel, len) {
  const o = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = 'sawtooth';
  o.frequency.value = hz(midi);
  sub.type = 'sine';
  sub.frequency.value = hz(midi);
  f.type = 'lowpass';
  f.frequency.setValueAtTime(1400, t);
  f.frequency.exponentialRampToValueAtTime(280, t + len);
  env(g, t, vel, len, 0.004);
  o.connect(f);
  sub.connect(f);
  f.connect(g).connect(bus);
  o.start(t);
  sub.start(t);
  o.stop(t + len + 0.03);
  sub.stop(t + len + 0.03);
}

// 主旋律：两把轻微失谐的锯齿波 + 方波(合唱厚度)
function lead(t, midi, vel, len) {
  const g = ctx.createGain();
  env(g, t, vel, len, 0.008);
  g.connect(leadBus);
  for (const [type, detune, amp] of [['sawtooth', -9, 0.5], ['sawtooth', 9, 0.5], ['square', 0, 0.28]]) {
    const o = ctx.createOscillator();
    const a = ctx.createGain();
    o.type = type;
    o.frequency.value = hz(midi);
    o.detune.value = detune;
    a.gain.value = amp;
    o.connect(a).connect(g);
    o.start(t);
    o.stop(t + len + 0.03);
  }
}

function play(i, t, sixteenth) {
  const bar = i >> 4;
  const s = i & 15;
  const chord = bar % 4;
  const race = level >= 1;
  const soft = race ? 1 : 0.7; // 大厅：鼓点收敛
  // 1) 四四拍底鼓：每拍踩实
  if (s % 4 === 0) kick(t, 0.85 * soft);
  // 2) 第 2、4 拍军鼓 + 反拍踩镲(嘶-哒-嘶-哒)
  if (s === 4 || s === 12) snare(t, race ? 0.5 : 0.28);
  if (s % 4 === 2) hat(t, race ? 0.3 : 0.16, true);
  if (race && s % 2 === 1) hat(t, 0.1);
  // 3) 八度弹跳贝斯：低-高-低-高，比赛里补十六分幽灵音
  const root = ROOT[chord];
  if (s % 4 === 0) bass(t, root, race ? 0.62 : 0.4, sixteenth * 1.8);
  else if (s % 4 === 2) bass(t, root + 12, race ? 0.5 : 0, sixteenth * 1.6);
  else if (race && s % 2 === 1) bass(t, root, 0.22, sixteenth * 0.8);
  // 4) 主旋律(八分音符)；大厅里压低音量，比赛里全开
  if (s % 2 === 0) {
    const note = LEAD[bar][s >> 1];
    if (note !== null) lead(t, note, race ? 0.2 : 0.11, sixteenth * 1.7);
  }
}

function frame() {
  try {
    const c = getAudioContext(); // 未解锁 / 全局静音时为 null
    if (!c || c.state !== 'running') {
      nextTime = 0;
      return;
    }
    if (c !== ctx) setup(c);
    const now = ctx.currentTime;
    const want = muted ? 0 : GAIN;
    if (Math.abs(master.gain.value - want) > 0.001 || fade === 0) {
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(want, now + (fade === 0 ? 2 : 0.4));
      fade = 1;
    }
    // 大厅滤掉高频(轻松期待)，比赛全开
    const cut = level === 0 ? 2400 : 18000;
    busFilter.frequency.setTargetAtTime(cut, now, 0.35);
    if (muted || file === 'ready' || file === 'loading' || file === 'pending') {
      nextTime = 0;
      return;
    }
    if (!nextTime || nextTime < now - 0.2) nextTime = now + 0.05;
    while (nextTime < now + 0.14) {
      tempo += (BPM * (level === 2 ? 1.05 : 1) - tempo) * 0.06;
      const sixteenth = 60 / tempo / 4;
      play(step, nextTime, sixteenth);
      nextTime += sixteenth;
      step = (step + 1) % (BARS * 16);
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
