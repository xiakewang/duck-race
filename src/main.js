import * as THREE from 'three';
import './style.css';
import { PLAYER, ITEMS, MONSTER, applyUrlOverrides } from './config.js';
import { QUIPS } from './names.js';
import { ItemBoxes } from './ItemBoxes.js';
import { Track } from './Track.js';
import { DuckFactory, createStudioEnvironment } from './DuckFactory.js';
import { loadDuckModels } from './DuckModels.js';
import { DuckRenderer } from './DuckRenderer.js';
import { River } from './River.js';
import { Race } from './Race.js';
import { Effects } from './Effects.js';
import { CameraRig } from './CameraRig.js';
import { UI } from './UI.js';

try {
  PLAYER.name = localStorage.getItem('duck-name') || PLAYER.name;
} catch {
  // 隐私模式下没有本地存储，用默认昵称
}
applyUrlOverrides();

// 先把 4 个鸭子模型预加载、归一化、分区完，再搭场景
const loading = document.getElementById('loading');
const models = await loadDuckModels((done, total) => (loading.textContent = `鸭子下水中… ${done}/${total}`)).catch((error) => {
  loading.textContent = `鸭子模型加载失败：${error.message}`;
  throw error;
});

const isTouch = matchMedia('(pointer: coarse)').matches;
const maxPixelRatio = Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2);
let pixelRatio = maxPixelRatio;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(pixelRatio);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9e1ff');
scene.fog = new THREE.Fog('#a9e1ff', 42, 118);
scene.environment = createStudioEnvironment(renderer);
scene.environmentIntensity = 1.0;
// 天光 + 水面反上来的青光，让果冻鸭的暗部也透亮
scene.add(new THREE.HemisphereLight(0xe8f7ff, 0x5fd6e0, 0.55));
const sun = new THREE.DirectionalLight(0xfff4dd, 1.6);
sun.position.set(4, 8, 5);
scene.add(sun);

const track = new Track();
const river = new River(scene, track);
const race = new Race(track);
river.buildZones();
const factory = new DuckFactory(models, river.time, renderer);
const boxes = new ItemBoxes(scene);
const ducks = new DuckRenderer(scene, factory, river.time);
const effects = new Effects(scene, track);
const rig = new CameraRig(track, river.arches);

let mode = 'menu'; // menu → countdown → race → finished
let countdown = 0;
let countdownLabel = '';

/* ---------------- 漂移输入：Shift 或屏幕漂移键；方向来自方向键或滑动 ---------------- */

const touchDrift = { held: false, swipe: 0 };
let shiftHeld = false;
let drag = null; // { id, x, from, start }

function updateDrift() {
  race.input.drift = shiftHeld || touchDrift.held;
  const canvasSwipe = drag && Math.abs(drag.now - drag.start) > 14 ? Math.sign(drag.now - drag.start) : 0;
  race.input.swipe = race.input.drift ? touchDrift.swipe || canvasSwipe : 0;
}

const ui = new UI({
  onStart() {
    if (mode !== 'menu') return;
    document.activeElement?.blur();
    mode = 'countdown';
    countdown = 3;
    countdownLabel = '';
    ui.setMode(mode);
  },
  onRestart() {
    race.reset();
    river.buildZones();
    ducks.reset(race.ducks);
    effects.reset();
    ui.clearRoll();
    ui.hideResult();
    ui.countdown('');
    mode = 'menu';
    ui.setMode(mode);
    rig.update(race.player, mode, time, 0, true);
  },
  onTurbo() {
    if (race.useTurbo()) ui.toast('涡轮冲刺！');
  },
  onShock() {
    const hits = race.useShock();
    if (hits >= 0) ui.toast(hits ? `震开 ${hits} 只鸭！` : '周围没有鸭');
  },
  onItem() {
    race.usePlayerItem();
  },
  onDrift(held, swipe) {
    touchDrift.held = held;
    touchDrift.swipe = swipe;
    updateDrift();
  },
  onLookChange() {
    const { player } = race;
    player.model = PLAYER.model;
    player.skin = PLAYER.skin;
    player.finish = PLAYER.finish;
    player.accessories = [...PLAYER.accessories];
    player.spring.trigger(2.8);
    race.setupPartner();
    ducks.relabel(race.ducks[1]);
    effects.reset();
  },
  onName(value) {
    PLAYER.name = value.trim() || '我';
    race.player.name = PLAYER.name;
    ducks.relabel(race.player);
    try {
      localStorage.setItem('duck-name', PLAYER.name);
    } catch {
      // 存不了就只在本局生效
    }
  }
});

/* ---------------- 操控：键盘 ---------------- */

const held = new Set();
const STEER_KEYS = { KeyA: -1, ArrowLeft: -1, KeyD: 1, ArrowRight: 1 };
const ACTION_KEYS = { Space: 'turbo', KeyQ: 'shock', KeyE: 'item' };
const updateAxis = () => {
  race.input.axis = Math.sign([...held].reduce((sum, code) => sum + STEER_KEYS[code], 0));
};
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return; // 正在输入昵称
  if (e.code.startsWith('Shift')) {
    shiftHeld = true;
    updateDrift();
  } else if (STEER_KEYS[e.code]) {
    if (mode !== 'menu') e.preventDefault();
    held.add(e.code);
    updateAxis();
  } else if (mode === 'race' && ACTION_KEYS[e.code]) {
    e.preventDefault(); // 避免焦点按钮被空格再触发一次
    if (!e.repeat) ui.press(ACTION_KEYS[e.code]);
  }
});
addEventListener('keyup', (e) => {
  if (e.code.startsWith('Shift')) {
    shiftHeld = false;
    updateDrift();
  } else if (STEER_KEYS[e.code]) {
    held.delete(e.code);
    updateAxis();
  }
});

/* ---------------- 操控：按住屏幕左右滑动 + 点鸭子 Q 弹 ---------------- */

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hitSphere = new THREE.Sphere(new THREE.Vector3(), 0.85);
const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', (e) => {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, rig.camera);
  for (const duck of race.ducks) {
    hitSphere.center.copy(duck.position).y += 0.8;
    if (raycaster.ray.intersectsSphere(hitSphere)) duck.spring.trigger(3.2);
  }
  if (drag) return;
  drag = { id: e.pointerId, x: e.clientX, from: race.player.l, start: e.clientX, now: e.clientX };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  drag.now = e.clientX;
  if (race.input.drift) {
    // 漂移中滑动只决定方向；结束后从当前位置继续拖
    updateDrift();
    drag.x = e.clientX;
    drag.from = race.player.l;
    race.input.target = null;
    return;
  }
  // 手指划过约 2/3 屏宽(电脑上 600px)即可横跨整条河
  const span = Math.min(innerWidth * 0.66, 600);
  const half = track.halfWidth;
  const wanted = drag.from + ((e.clientX - drag.x) / span) * half * 2;
  race.input.target = THREE.MathUtils.clamp(wanted, -half, half);
  // 超出河岸的多余滑动不累积，反向滑立刻有响应
  if (Math.abs(wanted) > half) drag.x = e.clientX - ((race.input.target - drag.from) / (half * 2)) * span;
});
const endDrag = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  drag = null;
  race.input.target = null;
  updateDrift();
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
addEventListener('blur', () => {
  held.clear();
  updateAxis();
  drag = null;
  race.input.target = null;
  shiftHeld = false;
  touchDrift.held = false;
  updateDrift();
});

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  rig.resize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();

// 帧率偏低时自动降分辨率
let frames = 0;
let sampleStart = performance.now();
function adaptResolution(now) {
  frames++;
  if (now - sampleStart < 2000) return;
  const fps = (frames * 1000) / (now - sampleStart);
  frames = 0;
  sampleStart = now;
  let next = pixelRatio;
  if (fps < 48) next = Math.max(1, pixelRatio - 0.25);
  else if (fps > 58) next = Math.min(maxPixelRatio, pixelRatio + 0.125);
  if (next !== pixelRatio) {
    pixelRatio = next;
    renderer.setPixelRatio(pixelRatio);
    resize();
  }
}

const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

function handle(event) {
  const { player } = race;
  const near = (duck) => Math.abs(duck.s - player.s) < 30;
  switch (event.type) {
    case 'crash':
      effects.splash(event.position, 36, 1.1);
      if (event.player) rig.shake(0.55);
      break;
    case 'shock':
      effects.shockwave(event.position);
      rig.shake(0.35);
      break;
    case 'splash':
      effects.splash(event.position, 26);
      break;
    case 'box':
      effects.confetti(event.position);
      // 手里没道具时才会抽到新的
      if (event.duck.isPlayer && player.itemRoll > 0.3) ui.rollItem(player.item);
      break;
    case 'item':
      if (event.key === 'nitro' && near(event.duck)) effects.burst(event.duck);
      if (event.duck.isPlayer) {
        ui.toast(`${ITEMS[event.key].icon} ${ITEMS[event.key].label}！`);
        if (event.key === 'giant') rig.shake(0.4);
      }
      break;
    case 'zap':
      if (near(event.from)) effects.zap(event.from, event.targets);
      if (event.targets.includes(player)) {
        rig.shake(0.5);
        ui.toast('被电麻了！');
      }
      break;
    case 'miniBoost':
      effects.burst(event.duck);
      rig.shake(0.2);
      ui.toast('出弯小喷！');
      break;
    case 'quip':
      // 换位和水怪的台词要顶掉正在显示的气泡
      if (near(event.duck)) ducks.say(event.duck, pickOne(QUIPS[event.key]), event.key === 'monster' || event.key.startsWith('swap'));
      break;
    case 'swapStart':
      effects.swapStart(event.a, event.b);
      if (event.a === player || event.b === player) ui.toast(event.a === player ? '🔄 乾坤换位！' : `🔄 ${event.a.name} 盯上你了！`);
      break;
    case 'swapDone':
      if (event.a === player || event.b === player) {
        // 位置瞬移，镜头直接跟过去
        rig.update(player, 'race', time, 0, true);
        rig.shake(0.5);
        ui.flash();
      }
      break;
    case 'swapBlocked':
      ui.toast(event.cooldown > 0 ? `换位能量恢复中 ${Math.ceil(event.cooldown)}s` : '现在没有可换的目标');
      break;
    case 'monsterWarn':
      if (player.rank <= MONSTER.leaderRanks && near(event.monster)) ui.toast('⚠️ 水怪出没！快躲开！');
      break;
    case 'monsterStrike':
      if (near(event.duck)) rig.shake(event.duck === player ? 0.8 : 0.4);
      if (event.duck === player) ui.toast('被水怪抓住啦！');
      break;
    case 'slam':
      effects.splash(event.duck.position, 70, 1.6);
      effects.shockwave(event.duck.position);
      if (event.duck === player) rig.shake(0.8);
      break;
    case 'geyserHit':
      effects.splash(event.duck.position, 22, 1.2);
      break;
    case 'playerFinish':
      mode = 'finished';
      ui.setMode(mode);
      ui.showResult(event.rank, event.time);
      break;
  }
}

// 跟随画面的 DOM 效果：速度线、漂移蓄力弧
const projected = new THREE.Vector3();
function updateOverlay() {
  const p = race.player;
  const racing = mode === 'race';
  ui.speed(racing ? (p.boostMul - 1.18) / 0.45 : 0);
  if (!racing || !p.drift) {
    ui.driftArc(null);
    return;
  }
  projected.copy(p.position).y += 0.8;
  projected.project(rig.camera);
  // 弧放在漂移方向的反侧
  const side = -p.drift;
  ui.driftArc({
    x: ((projected.x + 1) / 2) * innerWidth + side * 62,
    y: ((1 - projected.y) / 2) * innerHeight,
    side,
    charge: p.driftCharge
  });
}

const STEP = 1 / 60;
let accumulator = 0;
let time = 0;
let uiTimer = 0;
let last = performance.now();

ducks.reset(race.ducks);
loading.remove();
ui.setMode(mode);
ui.update(race);
rig.update(race.player, mode, 0, 0, true);

function tick(now) {
  const dt = Math.min(Math.max(0, (now - last) / 1000), 0.1);
  last = now;

  if (mode === 'countdown') {
    countdown -= dt;
    const label = countdown > 0 ? String(Math.ceil(countdown)) : 'GO!';
    if (label !== countdownLabel) {
      countdownLabel = label;
      ui.countdown(label);
    }
    if (countdown <= 0) {
      mode = 'race';
      race.running = true;
      ui.setMode(mode);
    }
  }

  // 固定步长模拟，弹簧与碰撞在低帧率下也稳定
  accumulator += dt;
  while (accumulator >= STEP) {
    time += STEP;
    race.step(STEP, time);
    accumulator -= STEP;
  }

  for (const event of race.events.splice(0)) handle(event);

  if ((uiTimer -= dt) <= 0) {
    uiTimer = 0.15;
    ui.update(race);
  }

  const inMenu = mode === 'menu';
  river.update(time, race.player.s);
  rig.update(race.player, inMenu ? 'menu' : mode === 'countdown' ? 'countdown' : 'race', time, dt);
  boxes.update(time, race.boxes, race.player.s);
  effects.update(dt, time, race, renderer.domElement.height, inMenu);
  ducks.sync(race.ducks, rig.camera, inMenu ? race.player.position : null, time, dt);
  renderer.render(scene, rig.camera);
  updateOverlay();
  adaptResolution(now);
}
renderer.setAnimationLoop(tick);

if (import.meta.env.DEV) window.__game = { race, renderer, scene, rig, river, ducks, effects, ui };
