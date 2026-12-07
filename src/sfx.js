// 极简音效(WebAudio 合成，无需资源文件)：滑稽的“滑哨 + 木鱼”用于大冤种播报
let ctx = null;
let muted = false;

try {
  muted = localStorage.getItem('duck-muted') === '1';
} catch {
  muted = false;
}

// iOS Safari 只允许在用户手势里创建/恢复 AudioContext：首次触摸/点击之前绝不初始化，所有操作包 try-catch
let gestured = false;
const GESTURES = ['touchstart', 'touchend', 'pointerdown', 'click', 'keydown'];

function resumeSafely() {
  try {
    const result = ctx.resume?.();
    result?.catch?.(() => {});
  } catch {
    // 恢复失败(仍被系统挂起)：下次手势再试
  }
}

function unlock() {
  gestured = true;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') resumeSafely();
    else for (const type of GESTURES) removeEventListener(type, unlock, true); // 已解锁，不再监听
  } catch {
    ctx = null; // 不支持 WebAudio：静音降级，不影响游戏
  }
}
for (const type of GESTURES) addEventListener(type, unlock, { capture: true, passive: true });

// 供 BGM 使用：只有用户手势后、且未全局静音时才给出 AudioContext
export function getAudioContext() {
  return gestured && !muted ? ctx : null;
}

function audio() {
  if (muted || !gestured) return null;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') resumeSafely();
    return ctx;
  } catch {
    return null;
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(value) {
  muted = Boolean(value);
  try {
    localStorage.setItem('duck-muted', muted ? '1' : '0');
  } catch {
    // 隐私模式忽略本地持久化
  }
  if (!ctx) return muted;
  try {
    if (muted && ctx.state === 'running') ctx.suspend()?.catch?.(() => {});
    else if (!muted && ctx.state === 'suspended') resumeSafely();
  } catch {
    // 忽略状态切换异常
  }
  return muted;
}

export function toggleMute() {
  return setMuted(!muted);
}

function tone(c, { type = 'sine', from, to, start, length, gain = 0.18 }) {
  const osc = c.createOscillator();
  const amp = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + length);
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(gain, start + 0.02);
  amp.gain.exponentialRampToValueAtTime(0.001, start + length);
  osc.connect(amp).connect(c.destination);
  osc.start(start);
  osc.stop(start + length + 0.05);
}

// 从高到低的滑哨，收尾两声“咚咚”
export function sadTrombone() {
  const c = audio();
  if (!c) return;
  const t = c.currentTime;
  tone(c, { type: 'triangle', from: 1400, to: 180, start: t, length: 0.9 });
  tone(c, { type: 'square', from: 220, to: 200, start: t + 0.95, length: 0.18, gain: 0.1 });
  tone(c, { type: 'square', from: 160, to: 140, start: t + 1.15, length: 0.3, gain: 0.1 });
}

export function ding() {
  const c = audio();
  if (!c) return;
  tone(c, { type: 'sine', from: 880, to: 1320, start: c.currentTime, length: 0.25, gain: 0.12 });
}

export function clickSfx() {
  const c = audio();
  if (!c) return;
  tone(c, { type: 'sine', from: 560, to: 820, start: c.currentTime, length: 0.08, gain: 0.06 });
}
