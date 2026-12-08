import { gfx } from './gfx.js';
import * as THREE from 'three';
import './style.css';
import { startI18n } from './i18n/dom.js';
import { SKY } from './Waterpark.js';
import { toggleLang } from './i18n/locales.ts';
import { PLAYER, SKINS, ACCESSORIES, FINISHES, MODEL_OPTIONS, SKILLS, ITEMS, MONSTER, RACE, COURSE, COURSES, GAME, setCourse, applyUrlOverrides } from './config.js';
import { Extras } from './UiExtras.js';
import { Meta } from './Meta.js';
import { TRAILS, refOfSkin, parseRef, sourceOf, labelOf } from './catalog.js';
import { Shields } from './Shields.js';
import { state, owns, canUseDiy, save, track as trackStat } from './profile.js';
import { DIY } from './Diy.js';
import { net, connect, api, refreshSession, rename } from './net/api.js';
import { PRACTICE, MATCH_BONUS } from './net/rank.js';
import { Online, onlineLayout } from './net/Online.js';
import { FarSwarm } from './net/FarSwarm.js';
import { TouchControls } from './Controls.js';
import { setBgmLevel, isBgmMuted, toggleBgm } from './bgm.js';
import { sadTrombone, ding, isMuted, toggleMute, clickSfx } from './sfx.js';
import { QUIPS, randomNick } from './names.js';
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

// 顶层 await 在 es2020 目标(iOS Safari 14)下不可用：整个游戏入口包进异步 boot()
async function boot() {
  startI18n();
  document.getElementById('lang-btn').addEventListener('click', toggleLang);

  try {
    PLAYER.name = localStorage.getItem('duck-name') || PLAYER.name;
  } catch {
    // 隐私模式下没有本地存储，用默认昵称
  }

  // 还原上次的穿搭；没拥有的(含正式版里的 ?skin 参数)一律换掉
  function enforceOwned() {
    const skinOk = PLAYER.skin === 'diy' ? canUseDiy() : owns(refOfSkin(PLAYER.skin));
    const before = `${PLAYER.skin}|${PLAYER.accessories}|${PLAYER.trail}`;
    if (!skinOk) PLAYER.skin = 'classic';
    PLAYER.accessories = PLAYER.accessories.filter((a) => owns(`acc:${a}`));
    if (PLAYER.trail && !owns(`trail:${PLAYER.trail}`)) PLAYER.trail = null;
    return before !== `${PLAYER.skin}|${PLAYER.accessories}|${PLAYER.trail}`;
  }
  const saved = state.look;
  if (saved) {
    if (Object.hasOwn(SKINS, saved.skin)) PLAYER.skin = saved.skin;
    if (Object.hasOwn(MODEL_OPTIONS, saved.model)) PLAYER.model = saved.model;
    if (Object.hasOwn(FINISHES, saved.finish)) PLAYER.finish = saved.finish;
    PLAYER.accessories = (saved.accessories ?? []).filter((a) => Object.hasOwn(ACCESSORIES, a));
    PLAYER.trail = Object.hasOwn(TRAILS, saved.trail ?? '') ? saved.trail : null;
  }
  enforceOwned();
  applyUrlOverrides();
  if (!import.meta.env.DEV) enforceOwned(); // 开发环境保留 ?skin / ?acc 预览

  // 先把 4 个鸭子模型预加载、归一化、分区完，再搭场景
  // 加载页进度：模型下载占 5%~70%，场景搭建占 70%~100%(见 index.html 里的 __setLoad)
  const progress = (pct, text) => window.__setLoad?.(pct, text);
  progress(5, '鸭子下水中…');
  const models = await loadDuckModels((fraction) => progress(5 + fraction * 65)).catch((error) => {
    throw new Error(`鸭子模型加载失败：${error.message}`);
  });
  progress(72, '搭建河道…');

  const isTouch = matchMedia('(pointer: coarse)').matches;
  // 高分屏手机也用原生清晰度，上限 2(3 倍屏渲染 9 倍像素会过载发烫)；帧率持续偏低时由 adaptResolution 自动降档
  const capRatio = () => Math.min(window.devicePixelRatio || 1, gfx.maxDpr);
  let maxPixelRatio = capRatio();
  let pixelRatio = maxPixelRatio;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    throw new Error(`WebGL 初始化失败：${error.message}。请换用 Safari / Chrome 最新版，或关闭省电模式后重试`);
  }
  renderer.setPixelRatio(pixelRatio); // iOS 的上限在 gfx.maxDpr = 1.5
  renderer.shadowMap.enabled = false; // 不用实时阴影贴图(鸭子靠尾流/水波表现落水)
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; // 柔和且不偏色，保住鸭身黄/漆面高光层次
  gfx.aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  renderer.toneMappingExposure = 1.0;
  document.getElementById('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY.horizon);
  scene.fog = new THREE.FogExp2(SKY.horizon, gfx.fogDensity);
  scene.environment = createStudioEnvironment(renderer);
  scene.environmentIntensity = 0.85;
  // 冷色半球光(天空蓝 / 水面青)托暗部 + 暖色主平行光塑形，拉开明暗层次
  const hemi = new THREE.HemisphereLight(0xc4ddff, 0x3f9fb0, 0.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0b0, 2.0);
  sun.position.set(4, 8, 5);
  scene.add(sun);
  sun.shadow.mapSize.set(gfx.shadowMapSize, gfx.shadowMapSize); // iOS 上限 1024；当前不启用实时阴影，仅作安全上限
  const RAGE_TINT = { bg: new THREE.Color(SKY.rage), hemi: new THREE.Color(0xd08a86), sun: new THREE.Color(0xff9a7a) };
  const BASE_TINT = { bg: new THREE.Color(SKY.horizon), hemi: new THREE.Color(0xc4ddff), sun: new THREE.Color(0xffe0b0) };
  // 背后一盏冷色轮廓光，勾出鸭身边缘
  const back = new THREE.DirectionalLight(0xa8d4ff, 0.7);
  back.position.set(-4, 5, -7);
  scene.add(back);

  progress(80, '搭建河道…');
  const track = new Track();
  const river = new River(scene, track);
  const race = new Race(track);
  river.buildZones();
  const factory = new DuckFactory(models, river.time, renderer);
  const boxes = new ItemBoxes(scene);
  const ducks = new DuckRenderer(scene, factory, river.time);
  const effects = new Effects(scene, track);
  const rig = new CameraRig(track, river.arches);
  const swarm = new FarSwarm(scene, track);
  const shields = new Shields(scene);

  let mode = 'menu'; // menu → countdown → race → finished
  let countdown = 0;
  let countdownLabel = '';
  let speed = 1; // 观赛倍速(仅自动场)
  let spectate = 'director'; // director(吃瓜导播) | mine | first | pick
  let cut = null; // 高光特写：{ duck, until }
  let simStepsWindow = { steps: 0, since: performance.now(), rate: 1 }; // 实际快进倍率统计
  let finishWait = 0; // 自动场里玩家冲线后等几秒再弹结算
  let saved0 = null; // 进入自定义观赛/联机前的赛程，退出时还原
  let raceHit = false; // 本局是否被墨汁/触手坑过
  let startAt = 0; // 联机赛的发车时刻(performance.now)
  // 零操作场景：纯自然观赛 / 超长漂流 / 每日全球大漂流
  const auto = () => race.nature || Boolean(session?.rules.auto);

  /* ---------------- 漂移输入：Shift 或屏幕漂移键；方向来自方向键或滑动 ---------------- */

  const touchDrift = { held: false, swipe: 0 };
  // 移动端体感控制器(桌面默认关闭；?touch=1 可在桌面强制开启做调试)
  const forceTouch = new URLSearchParams(location.search).get('touch') === '1';
  const touchOn = isTouch || forceTouch;
  if (touchOn) document.body.classList.add('touch');
  let shiftHeld = false;
  let drag = null; // { id, x, from, start }

  function updateDrift() {
    race.input.drift = shiftHeld || touchDrift.held;
    const canvasSwipe = drag && Math.abs(drag.now - drag.start) > 14 ? Math.sign(drag.now - drag.start) : 0;
    race.input.swipe = race.input.drift ? touchDrift.swipe || canvasSwipe : 0;
  }

  function requestLandscapeFullscreen() {
    if (!touchOn) return;
    const el = document.documentElement;
    try {
      if (!document.fullscreenElement) {
        const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
        req?.call(el)?.catch?.(() => {});
      }
    } catch {
      // 部分移动浏览器不支持全屏 API
    }
    try {
      screen.orientation?.lock?.('landscape')?.catch?.(() => {});
    } catch {
      // iOS Safari 等环境不支持横屏锁定 API
    }
  }

  let codexDocked = false; // 图鉴停靠在右侧时，画面同样左移

  // 只改展示中的鸭，不动 PLAYER 与存档：ref 为空即恢复实际装备
  function previewLook(ref) {
    const { player } = race;
    const look = { skin: PLAYER.skin, finish: PLAYER.finish, accessories: [...PLAYER.accessories], trail: PLAYER.trail, bare: false };
    if (ref) {
      const { kind, id } = parseRef(ref);
      // 整套皮肤/配色：摘掉配饰和拖尾，看清它本来的样子与自带尾流
      if (kind === 'skin' || kind === 'color') Object.assign(look, { skin: id, accessories: [], trail: null });
      else {
        if (look.skin === 'diy') look.skin = 'classic'; // 工坊鸭的部件会盖住要看的这件
        if (kind === 'trail') look.trail = id;
        else {
          // 脱掉皮肤自带的头饰等部件，同部位换成要看的这件
          look.bare = true;
          look.accessories = [...look.accessories.filter((a) => ACCESSORIES[a].slot !== ACCESSORIES[id].slot), id];
        }
      }
    }
    const changed = ['skin', 'finish', 'trail', 'bare'].some((k) => player[k] !== look[k]) || String(player.accessories) !== String(look.accessories);
    if (changed) {
      Object.assign(player, look);
      player.spring.trigger(2.8);
      effects.reset();
      if (ref) {
        const { kind, id } = parseRef(ref);
        // 背饰看背面；拖尾从左后方看，尾迹朝画面左侧飘，不会钻到右边面板下面；其余看正面
        rig.pose(kind === 'trail' ? -2.5 : kind === 'acc' && ACCESSORIES[id].slot === 'back' ? 2.8 : 0.38);
      }
    }
    const banner = document.getElementById('preview-banner');
    banner.hidden = !ref;
    if (ref) banner.textContent = `图鉴预览中：${labelOf(ref)}（${owns(ref) ? '已拥有' : '未拥有'}）`;
  }

  function syncDrawerOffset() {
    const shift = (ui?.drawerOpen || codexDocked) && innerWidth > innerHeight ? Math.round(Math.min(410, innerWidth * 0.5) / 2) : 0;
    rig.setDrawerShift(shift);
    document.documentElement.style.setProperty('--drawer-shift', `${shift}px`);
  }

  // 出战前：没解锁 DIY 出战权的专属鸭换回原配色
  function readyLook() {
    // 限时外观可能已经过期
    if (PLAYER.skin !== 'diy' && enforceOwned()) {
      applyLook();
      ui.refreshMenu();
    }
    if (PLAYER.skin === 'diy' && !canUseDiy()) {
      PLAYER.skin = ui.lastColor;
      applyLook();
      ui.refreshMenu();
      ui.toast('DIY 专属鸭出战需先解锁，本局换回基础配色');
    }
  }

  function applyLook() {
    const { player } = race;
    player.model = PLAYER.model;
    player.skin = PLAYER.skin;
    player.finish = PLAYER.finish;
    player.accessories = [...PLAYER.accessories];
    player.trail = PLAYER.trail;
    player.spring.trigger(2.8);
    race.setupPartner();
    if (race.ducks[1]) ducks.relabel(race.ducks[1]);
    effects.reset();
    // 试穿中的 DIY 鸭不写进存档
    if (PLAYER.skin !== 'diy' || canUseDiy()) {
      state.look = { model: PLAYER.model, skin: PLAYER.skin, finish: PLAYER.finish, accessories: [...PLAYER.accessories], trail: PLAYER.trail };
      save();
    }
  }

  const ui = new UI({
    onLocked: (ref) => meta.open(parseRef(ref).kind === 'color' ? 'collection' : sourceGo(ref), ref),
    onRestart() {
      if (session) {
        leaveOnline();
        return;
      }
      ui.clearInk();
      resetFeed();
      resetCameraState();
      PLAYER.nature = false;
      PLAYER.batchNames = [];
      race.nature = false;
      const restore = restoreCourse();
      race.reset();
      if (restore) river.rebuild();
      else river.buildZones();
      race.setupPartner();
      ducks.relabel(race.ducks[1]);
      resetSpectate();
      finishWait = 0;
      extras.setNature(false);
      ducks.reset(race.ducks);
      effects.reset();
      ui.clearRoll();
      ui.hideResult();
      ui.countdown('');
      rig.resetOrbit();
      ui.setDrawerOpen(false);
      mode = 'menu';
      ui.setMode(mode);
      syncDrawerOffset();
      rig.update(race.player, mode, time, 0, true);
    },
    onTurbo() {
      if (!auto() && race.useTurbo()) ui.toast('涡轮冲刺！');
    },
    onShock() {
      if (auto()) return;
      const hits = race.useShock();
      if (hits >= 0) ui.toast(hits ? `震开 ${hits} 只鸭！` : '周围没有鸭');
    },
    onItem() {
      if (!auto()) race.usePlayerItem();
    },
    onDrift(held, swipe) {
      touchDrift.held = held;
      touchDrift.swipe = swipe;
      updateDrift();
    },
    onLookChange: applyLook,
    onName(value) {
      PLAYER.name = value.trim() || '我';
      race.player.name = PLAYER.name;
      ducks.relabel(race.player);
      try {
        localStorage.setItem('duck-name', PLAYER.name);
      } catch {
        // 存不了就只在本局生效
      }
      rename(value);
    },
    onRandomName() {
      const nick = randomNick(PLAYER.name);
      ui.setName(nick);
      PLAYER.name = nick;
      race.player.name = nick;
      ducks.relabel(race.player);
      race.player.spring.trigger(2.4);
      clickSfx();
      rename(nick);
      try {
        localStorage.setItem('duck-name', nick);
      } catch {
        // 存不了就只在本局生效
      }
    },
    onDrawerToggle(open) {
      syncDrawerOffset();
      if (open) clickSfx();
      else if (mode === 'menu') readyLook();
    },
    onMuteToggle() {
      const m = toggleMute();
      ui.setMuted(m);
      if (!m) clickSfx();
      ui.toast(m ? '全局音效：静音' : '全局音效：开启');
    }
  });

  const updateCtlButtons = (m) => {
    const label = m === 'gyro' ? '体感' : '触屏';
    const raceBtn = document.getElementById('ctl-mode');
    if (raceBtn) {
      raceBtn.dataset.mode = m;
      raceBtn.textContent = label;
    }
    const lobbyBtn = document.getElementById('lobby-ctl-mode');
    if (lobbyBtn) lobbyBtn.dataset.mode = m;
    const lobbyLabel = document.getElementById('lobby-ctl-label');
    if (lobbyLabel) lobbyLabel.textContent = label;
  };

  const controls = new TouchControls({
    race,
    isTouch: touchOn,
    toast: (text) => ui.toast(text),
    onModeChange: updateCtlButtons
  });
  updateCtlButtons('gyro');
  const toggleCtlMode = async () => {
    const ok = await controls.toggle();
    if (ok) ui.toast(controls.mode === 'gyro' ? '体感转向：左右倾斜手机' : '触屏转向：长按左/右半屏');
  };
  document.getElementById('ctl-mode').addEventListener('click', toggleCtlMode);
  document.getElementById('lobby-ctl-mode').addEventListener('click', toggleCtlMode);
  // 屏幕上的救援键：按住即向河道内发力(体感/触屏模式都可用，多指互不干扰)
  const rescuePad = document.getElementById('rescue-pad');
  const releasePad = () => (race.input.pad = 0);
  rescuePad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    race.input.pad = Number(rescuePad.dataset.dir);
    rescuePad.setPointerCapture(e.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) rescuePad.addEventListener(type, releasePad);
  rescuePad.addEventListener('contextmenu', (e) => e.preventDefault());

  // 点技能键的事件不能冒泡到画布/其他层，否则会被当成按右半屏转向
  const castBtn = document.getElementById('cast-btn');
  for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'touchmove', 'mousedown']) {
    castBtn.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  }
  castBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const key = ui.castKey();
    if (key) ui.press(key);
  });

  /* ---------------- 操控：键盘 ---------------- */

  const held = new Set();
  const STEER_KEYS = { KeyA: -1, ArrowLeft: -1, KeyD: 1, ArrowRight: 1 };
  const ACTION_KEYS = { Space: 'turbo', KeyQ: 'shock', KeyE: 'item' };
  const updateAxis = () => {
    race.input.axis = Math.sign([...held].reduce((sum, code) => sum + STEER_KEYS[code], 0));
  };
  // 左/右 Shift 通用：按 code、key 判断，并用 shiftKey 校正(部分键盘/输入法下 code 不一致)
  const isShift = (e) => e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.key === 'Shift';
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return; // 正在输入
    // 任意按键都以 shiftKey 校正漂移状态：即使漏掉 Shift 自身的 keydown(如右 Shift 与方向键组合)也能触发
    if (isShift(e) || e.shiftKey !== shiftHeld) {
      shiftHeld = isShift(e) ? true : e.shiftKey;
      updateDrift();
    }
    if (isShift(e)) {
      // 已处理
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
    if (isShift(e)) {
      // 左右 Shift 同时按着时，松开其中一个另一个仍有效：以 shiftKey 为准
      shiftHeld = Boolean(e.shiftKey);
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
  let orbitDrag = null; // { id, x, y, moved }
  canvas.addEventListener('pointerdown', (e) => {
    if (mode === 'menu') {
      if (orbitDrag) return;
      orbitDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      rig.orbitStart();
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (auto() && spectate === 'pick' && mode !== 'menu') {
      // 点击切换观赛对象：点到哪只鸭看哪只，点空地则切到下一名
      const hit = pickDuckAt(e.clientX, e.clientY);
      const order = race.ranking;
      race.focus = hit ?? order[(order.indexOf(race.view) + 1) % order.length];
      return;
    }
    pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, rig.camera);
    for (const duck of race.ducks) {
      hitSphere.center.copy(duck.position).y += 0.8;
      if (raycaster.ray.intersectsSphere(hitSphere)) duck.spring.trigger(3.2);
    }
    // 触屏：体感模式下屏幕不管转向；触屏模式按住左/右半屏转向
    if (touchOn) {
      // 真实触摸由 Controls 的 touchstart(touch.identifier)处理；桌面 ?touch=1 用鼠标模拟
      if (e.pointerType === 'mouse' && controls.pointerDown(e)) canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (drag) return;
    drag = { id: e.pointerId, x: e.clientX, from: race.player.l, start: e.clientX, now: e.clientX };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (orbitDrag && e.pointerId === orbitDrag.id) {
      const dx = e.clientX - orbitDrag.x;
      const dy = e.clientY - orbitDrag.y;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) orbitDrag.moved = true;
      orbitDrag.x = e.clientX;
      orbitDrag.y = e.clientY;
      rig.orbitDrag(dx, dy);
      return;
    }
    controls.pointerMove(e);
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
    if (orbitDrag && e.pointerId === orbitDrag.id) {
      const tapped = !orbitDrag.moved;
      orbitDrag = null;
      rig.orbitEnd();
      if (tapped && mode === 'menu') {
        pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
        raycaster.setFromCamera(pointer, rig.camera);
        hitSphere.center.copy(race.player.position).y += 0.8;
        if (raycaster.ray.intersectsSphere(hitSphere)) {
          race.player.spring.trigger(3.2);
          clickSfx();
        }
      }
      return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    race.input.target = null;
    updateDrift();
  };
  canvas.addEventListener('pointerup', (e) => (controls.pointerUp(e), endDrag(e)));
  canvas.addEventListener('pointercancel', (e) => (controls.pointerUp(e), endDrag(e)));
  addEventListener('blur', () => {
    held.clear();
    updateAxis();
    drag = null;
    if (orbitDrag) {
      orbitDrag = null;
      rig.orbitEnd();
    }
    race.input.target = null;
    race.input.pad = 0;
    shiftHeld = false;
    touchDrift.held = false;
    updateDrift();
  });

  function resize() {
    // 缩放/横竖屏切换时 devicePixelRatio 可能变化：同步上限，当前档位不超过上限
    const cap = capRatio();
    if (cap !== maxPixelRatio) {
      maxPixelRatio = cap;
      pixelRatio = Math.min(pixelRatio, cap);
    }
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(innerWidth, innerHeight);
    rig.resize(innerWidth, innerHeight);
    syncDrawerOffset();
  }
  addEventListener('resize', resize);
  addEventListener('orientationchange', () => setTimeout(resize, 150));
  addEventListener('load', () => setTimeout(resize, 50));
  window.visualViewport?.addEventListener('resize', resize);
  resize();

  // 帧率偏低时自动降分辨率
  let frames = 0;
  let sampleStart = performance.now();
  function adaptResolution(now) {
    if (gfx.mobile) return; // 手机固定 1.5x，不再动态降分辨率(降了会发糊)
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

  /* ---------------- 纯自然 / 每日全服赛 / 观赛 ---------------- */

  function beginCountdown() {
    controls.calibrate();
    mode = 'countdown';
    countdown = 3;
    countdownLabel = '';
    ui.setMode(mode);
  }

  // 每局重开/重建赛场：镜头模式、特写、巨大化拉远、弹性状态、目标引用一并清零
  function resetCameraState() {
    cut = null;
    finishWait = 0;
    race.focus = null;
    rig.resetState();
    rig.setCloseup(false);
  }

  function resetSpectate() {
    spectate = 'director';
    cut = null;
    rig.setCloseup(false);
    speed = 1;
    race.focus = null;
    extras?.resetSpectate();
  }

  // 练习 / 自定义观赛 / 联机会临时换赛程与玩法，退出时还原
  function stashCourse() {
    saved0 ??= { key: COURSE.key, count: RACE.duckCount, gameMode: GAME.mode };
  }
  function restoreCourse() {
    if (!saved0) return false;
    GAME.mode = saved0.gameMode;
    setCourse(saved0.key, saved0.count);
    saved0 = null;
    track.rebuild();
    return true;
  }

  // 换赛程/鸭子数量：重建中心线 → 重新生成机关/道具箱 → 重置河道分段与鸭群
  function applyCourse(key, count = RACE.duckCount) {
    setCourse(key, count);
    resetCameraState();
    track.rebuild();
    race.reset();
    river.rebuild();
    ducks.reset(race.ducks);
    effects.reset();
    ui.clearRoll();
    ui.clearInk();
    ui.update(race);
    rig.update(race.player, mode, time, 0, true);
    race.setupPartner();
    ducks.relabel(race.ducks[1]);
  }

  // 单机练习与纯自然观赛共用：临时赛程 + 发车
  function startOffline({ gameMode = GAME.mode, count, distance, names = [], nature }) {
    if (mode !== 'menu') return;
    document.activeElement?.blur();
    readyLook();
    stashCourse();
    GAME.mode = gameMode;
    COURSES.custom.length = distance;
    COURSES.custom.ultra = distance > 10000; // 超长赛程只能自然漂流
    PLAYER.batchNames = names;
    PLAYER.nature = race.nature = nature || COURSES.custom.ultra;
    extras.setNature(race.nature);
    raceHit = false;
    ui.setDrawerOpen(false);
    applyCourse('custom', count);
    resetSpectate();
    rig.update(race.view, mode, time, 0, true);
    requestLandscapeFullscreen();
    // iOS 的体感授权必须在点击手势里发起
    if (!race.nature && touchOn && controls.mode === 'gyro' && !controls.listening) controls.enableGyro();
    beginCountdown();
  }

  /* ---------------- 联机 ---------------- */

  let session = null;
  let lobbyData = null;
  let joinTries = 0;

  const myLook = () => ({
    skin: PLAYER.skin, model: PLAYER.model, finish: PLAYER.finish, accessories: PLAYER.accessories, trail: PLAYER.trail,
    color: PLAYER.skin === 'diy' ? DIY.color : undefined
  });

  async function ensureOnline() {
    if (net.online || (await connect())) return true;
    ui.toast('连不上联机服务器(单机玩法照常)');
    return false;
  }

  // kind: drift(每日全球大漂流) / classic / brawl(真人匹配)
  async function openRoom(kind) {
    if (mode !== 'menu' || session || !(await ensureOnline())) return;
    try {
      const { room } = await api(`open?mode=${kind}`);
      joinRoom(room);
    } catch (error) {
      ui.toast(error.message);
    }
  }

  async function createPrivate(config) {
    if (mode !== 'menu' || session || !(await ensureOnline())) return;
    try {
      const { code } = await api('rooms', config);
      joinRoom(`p${code}`);
    } catch (error) {
      ui.toast(error.message);
    }
  }

  async function joinPrivate(code) {
    if (mode !== 'menu' || session || !(await ensureOnline())) return;
    if (!/^\d{6}$/.test(code)) {
      ui.toast('房间码是 6 位数字');
      return;
    }
    try {
      const { room } = await api(`rooms/${code}`);
      joinRoom(room);
    } catch (error) {
      ui.toast(error.message);
    }
  }

  function joinRoom(room) {
    if (mode !== 'menu' || session) return;
    document.activeElement?.blur();
    // 默认昵称「我」在别人眼里没法分辨：联机前换成账号名或随机昵称
    if (PLAYER.name === '我') {
      const nick = state.ent.nickname || randomNick();
      PLAYER.name = race.player.name = nick;
      ui.setName(nick);
      try {
        localStorage.setItem('duck-name', nick);
      } catch {
        // 存不了就只在本局生效
      }
    }
    readyLook();
    meta.close();
    ui.setDrawerOpen(false);
    requestLandscapeFullscreen();
    if (touchOn && controls.mode === 'gyro' && !controls.listening) controls.enableGyro();
    lobbyData = null;
    session = new Online({ race, room, look: myLook(), name: PLAYER.name, hooks: onlineHooks });
    mode = 'warmup';
    ui.setMode(mode);
    renderRoom();
  }

  // 按房间距离搭联机赛场
  function buildArena(distance) {
    stashCourse();
    COURSES.online.length = distance;
    setCourse('online', RACE.duckCount);
    resetCameraState();
    track.rebuild();
    race.nature = false;
    race.net = session;
    extras.setNature(session.rules.auto);
    resetSpectate();
    race.resetOnline(onlineLayout(distance, session.rules));
    Object.assign(race.player, { s: session.body.s, l: session.body.l });
    river.rebuild();
    ducks.reset(race.ducks);
    effects.reset();
    swarm.clear();
    ui.clearRoll();
    ui.clearInk();
    document.body.dataset.online = '1';
    race.updateTransforms(time, 0);
    rig.update(race.player, mode, time, 0, true);
    arenaDistance = distance;
  }
  let arenaDistance = 0;

  function renderRoom() {
    if (!session || session.phase !== 'lobby') return;
    meta.room({
      mode: session.mode,
      code: session.room.slice(1),
      pid: session.pid,
      data: lobbyData,
      handlers: {
        leave: () => leaveOnline(),
        ready: (v) => session.send({ t: 'ready', v }),
        config: (c) => {
          document.activeElement?.blur();
          session.send({ t: 'cfg', ...c });
        },
        start: () => session.send({ t: 'go' })
      }
    });
  }

  const onlineHooks = {
    toast: (text) => ui.toast(text),
    onFar: (list) => swarm.set(list),
    onWelcome(m) {
      joinTries = 0;
      buildArena(m.distance);
      renderRoom();
      if (m.phase === 'racing') {
        meta.hideRoom();
        startAt = performance.now() + m.startIn;
        race.elapsed = m.elapsed / 1000;
        beginCountdown();
      }
    },
    onLobby(m) {
      lobbyData = m;
      if (m.distance !== arenaDistance && session.joined) buildArena(m.distance);
      renderRoom();
    },
    onStart(m) {
      meta.hideRoom();
      if (m.distance !== arenaDistance) buildArena(m.distance);
      race.total = m.n;
      raceHit = false;
      startAt = performance.now() + m.in;
      beginCountdown();
    },
    ink() {
      if (session.rules.auto) return; // 观战时不糊屏
      raceHit = true;
      ui.inkSplat();
      ui.toast('🦑 被墨汁糊脸啦！');
    },
    grab() {
      raceHit = true;
      if (!session.rules.auto) addStat('tentacle');
    },
    hit() {
      raceHit = true;
    },
    async onResult(m) {
      const { mode: kind, rules, distance, pid } = session;
      race.running = false;
      mode = 'finished';
      ui.setMode(mode);
      meta.hideRoom();
      if (m.finished && !rules.auto) recordFinish(m.rank, m.total, distance);
      const awards = [];
      if (m.score) {
        awards.push(m.score.multiplier
          ? `本局积分 +${m.score.points} · 有效玩家 ${m.score.n} 人(系数 ×${m.score.multiplier})`
          : `热身友谊局：有效独立玩家 ${m.score.n}/${m.score.min}，本局不计积分`);
      }
      if (kind === 'drift') {
        if (m.reward && !m.reward.finisher && !m.reward.top && !m.reward.champion) awards.push('今天的大漂流奖励已经领过啦');
      }
      const board = m.board.map((r) => ({ rank: r.rank, name: r.name, me: r.pid === pid }));
      if (m.rank > board.length) board.push({ rank: m.rank, name: PLAYER.name, me: true });
      const title = kind === 'drift' ? '今日全球漂流排行榜' : rules.ranked ? '真人匹配排行' : '好友房排行';
      const show = () => ui.showResult(m.rank, m.time, { board, awards, total: m.total, online: true, title });
      show();
      if (kind === 'private') return;
      // 奖励和积分记在服务器上：拉一次会话到账，提示文案只有这一份
      try {
        net.notices.length = 0;
        await refreshSession();
        awards.push(...net.notices.splice(0));
        if (mode === 'finished') show();
        if (kind === 'drift') meta.loadChampion();
      } catch {
        // 下次打开游戏时自动补发
      }
    },
    onClosed(reason) {
      const kind = session?.mode;
      leaveOnline();
      // 这一场刚发车：自动去下一间
      if (reason === 'moved' && kind !== 'private' && joinTries++ < 3) openRoom(kind);
      else ui.toast(reason === 'moved' ? '比赛刚刚发车，请再试一次' : reason);
    }
  };

  function leaveOnline() {
    // 大漂流开赛后离开：参与奖等这一场结算后到账
    if (session?.mode === 'drift' && session.phase === 'racing' && mode !== 'finished') {
      setTimeout(async () => {
        try {
          await refreshSession();
          if (net.notices.length) ui.toast(net.notices.splice(0).join(' · '));
        } catch {
          // 下次打开页面时到账
        }
      }, 5 * 60e3);
    }
    session?.close();
    session = null;
    arenaDistance = 0;
    meta.hideRoom();
    delete document.body.dataset.online;
    race.net = null;
    race.input.drift = false;
    swarm.clear();
    extras.setNature(false);
    resetSpectate();
    ui.clearInk();
    ui.clearRoll();
    ui.hideResult();
    ui.countdown('');
    resetFeed();
    resetCameraState();
    restoreCourse();
    race.reset();
    river.rebuild();
    ducks.reset(race.ducks);
    effects.reset();
    race.setupPartner();
    ducks.relabel(race.ducks[1]);
    rig.resetOrbit();
    mode = 'menu';
    ui.setMode(mode);
    ui.update(race);
    syncDrawerOffset();
    rig.update(race.player, mode, time, 0, true);
  }

  // 任务/成就统计(纯自然观赛与大漂流不计)。真人匹配双倍进度；好友房是纯娱乐，什么都不计
  function addStat(stat) {
    if (session?.mode === 'private') return;
    trackStat(stat, session?.rules.ranked ? MATCH_BONUS : 1);
  }
  // 单机练习(没有联机会话)的防刷门槛：赛程和鸭数都要达标。漂移、道具这类操作进度不受限
  const qualifies = (distance, field) => Boolean(session) || (distance >= PRACTICE.distance && field >= PRACTICE.field);
  function recordFinish(rank, field, distance) {
    if (auto() || distance < 1000 || !qualifies(distance, field)) return;
    addStat('finish');
    if (raceHit) addStat('hitFinish');
    if (field >= 4) {
      if (rank <= 5) addStat('top5');
      if (rank <= 3) addStat('top3');
      if (rank === 1) addStat('win');
    }
  }

  // 观赛镜头：第 1 名每帧跟随，其余固定
  function updateFocus() {
    if (session?.rules.auto) return updateOnlineFocus();
    // 观赛/特写目标已不在场(重建赛场后遗留的旧引用)：回到玩家，避免镜头盯着一只已被移除的鸭
    if (race.focus && race.ducks[race.focus.id] !== race.focus) race.focus = null;
    if (cut && race.ducks[cut.duck.id] !== cut.duck) {
      cut = null;
      rig.setCloseup(false);
    }
    if (!auto()) {
      race.focus = null;
      return;
    }
    if (spectate === 'first') race.focus = race.ranking[0];
    else if (spectate === 'mine') race.focus = null;
    else if (spectate === 'director') {
      // 吃瓜导播：平时盯第 1 名，高光事件给 3 秒特写
      if (cut && performance.now() >= cut.until) {
        cut = null;
        rig.setCloseup(false);
      }
      race.focus = cut ? cut.duck : race.ranking[0];
    }
  }

  // 大漂流观战：告诉服务器镜头在看谁，收到那一带的鸭后再切过去
  function updateOnlineFocus() {
    if (race.focus && !race.ducks.includes(race.focus)) race.focus = null;
    if (spectate === 'mine') {
      race.focus = null;
      session.watch(0);
    } else if (spectate === 'pick') {
      session.watch(race.focus?.pid ?? 0);
    } else {
      // 导播与「跟踪第 1 名」都跟着领头鸭
      session.watch(-1);
      race.focus = session.others.get(session.leader) ?? (session.leader === session.pid ? null : race.focus);
    }
  }

  function cutTo(duck) {
    if (session || !auto() || spectate !== 'director' || mode !== 'race') return;
    const now = performance.now();
    if (cut && now < cut.until - 600) return; // 上一个特写还没演完
    cut = { duck, until: now + 3000 };
    race.focus = duck;
    rig.setCloseup(true);
    river.update(time, duck.s, true);
    rig.update(duck, 'race', time, 0, true);
  }

  // 顶部播报(白名单)：同屏只有 1 条，且 3.5 秒冷却；冷却期内的非关键消息直接丢弃、不堆积。
  // 只放行：水怪事件、高反差名场面(前后排互换 / 巨鸭连撞 ≥3 / 宿敌反杀)、与玩家本人直接相关的关键事件。AI 之间的日常琐碎一律不播。
  const FEED_COOLDOWN = 3500;
  let lastFeed = -1e9;
  function feed(text, { gossip = false, critical = false } = {}) {
    const now = performance.now();
    if (!critical && now - lastFeed < FEED_COOLDOWN) return false;
    lastFeed = now;
    ui.victim(text, gossip);
    return true;
  }
  const resetFeed = () => (lastFeed = -1e9);

  function pickDuckAt(x, y) {
    pointer.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, rig.camera);
    let best = null;
    let bestD = Infinity;
    for (const duck of race.ducks) {
      hitSphere.center.copy(duck.position).y += 0.8;
      const r = hitSphere.radius;
      hitSphere.radius = r * 1.5 * Math.max(1, duck.size);
      const hit = raycaster.ray.intersectsSphere(hitSphere);
      hitSphere.radius = r;
      if (!hit) continue;
      const d = rig.camera.position.distanceTo(duck.position);
      if (d < bestD) [best, bestD] = [duck, d];
    }
    return best;
  }

  // 结算榜：前 12 名 + 玩家自己
  function buildBoard() {
    const rows = race.ranking.slice(0, 12).map((d, i) => ({ rank: i + 1, name: d.name, me: d.isPlayer }));
    const myRank = race.ranking.indexOf(race.player) + 1;
    if (myRank > 12) rows.push({ rank: myRank, name: race.player.name, me: true });
    return rows;
  }

  // 纯自然观赛结算：前 12 名 + 自己
  function finishAuto() {
    const rank = race.player.finishRank || race.ranking.indexOf(race.player) + 1;
    mode = 'finished';
    ui.setMode(mode);
    ui.showResult(rank, race.elapsed, { board: buildBoard() });
  }

  // 只有视觉效果的事件：离镜头远(几百只鸭同场时每秒几十个)就不做粒子/抖动/气泡
  const VISUAL_ONLY = new Set(['bombThrow', 'bombPass', 'bombBlast', 'freeze', 'hook', 'baitDrop', 'ramp', 'stuntLand', 'stuntFail', 'crash', 'shock', 'splash', 'box', 'fence', 'ink', 'shockwave', 'zap', 'miniBoost', 'driftBreak', 'swapStart', 'swapDone', 'slam', 'geyserHit', 'quip', 'monsterWarn', 'item']);
  const involvesPlayer = (e) => [e.duck, e.from, e.a, e.b, e.target, e.to].includes(race.player) || e.player || e.targets?.includes(race.player);

  function handle(event) {
    const { player } = race;
    const view = race.view;
    const near = (duck) => Math.abs(duck.s - view.s) < 30;
    if (VISUAL_ONLY.has(event.type) && !involvesPlayer(event)) {
      const where = event.position ?? event.duck?.position ?? event.from?.position ?? event.a?.position;
      if (where && where.distanceToSquared(view.position) > 90 * 90) return;
    }
    // 任务统计
    if (!auto()) {
      if (event.type === 'miniBoost' && event.duck === player) addStat('drift');
      if (event.type === 'item' && event.duck === player) addStat('item');
      if (event.type === 'ink' && (event.targets ?? [event.target]).includes(player)) raceHit = true;
      if (event.type === 'monsterStrike' && event.ducks.includes(player) && !race.net) {
        raceHit = true;
        if (qualifies(RACE.finishS - RACE.startS, race.ducks.length)) addStat('tentacle');
      }
    }
    switch (event.type) {
      case 'crash':
        effects.splash(event.position, 36, 1.1);
        if (event.player) rig.shake(0.55);
        break;
      case 'shock':
        effects.shockwave(event.position, { radius: SKILLS.shock.radius, amount: 70 });
        if (event.mine !== false) rig.shake(0.55); // 联机里别人放的震波没打到我就不抖镜头
        if (event.hits) ui.toast(`💦 震飞 ${event.hits} 只鸭！`);
        break;
      case 'splash':
        effects.splash(event.position, 26);
        break;
      case 'box':
        effects.confetti(event.position);
        // 手里没道具时才会抽到新的
        if (event.duck.isPlayer && player.itemRoll > 0.3) ui.rollItem(player.item);
        break;
      case 'skillGrant':
        // 经典竞速的定时盲盒：玩家技能槽轮盘滚动后停在新技能上
        if (event.duck === player) ui.rollItem(player.item);
        break;
      case 'itemReplace':
        ui.toast(`🔁 ${ITEMS[event.from].label} 已被新道具替换`);
        break;
      case 'fence':
        if (near(event.duck)) effects.fenceSparks(event.duck, event.side);
        if (event.duck === player) rig.shake(0.3);
        break;
      case 'ink': {
        const hit = event.targets ?? [event.target];
        if (near(event.from) || hit.includes(player)) {
          // 释放者脚下先炸开一圈黑墨水花，再向每个中招的对手飞出墨弹
          effects.shockwave(event.from.position, { radius: 9, color: '#241338', amount: 70 });
          for (const t of hit) effects.inkShot(event.from, t);
          rig.shake(event.from === player || hit.includes(player) ? 0.55 : 0.25);
        }
        if (hit.includes(player)) {
          setTimeout(() => ui.inkSplat(), 380);
          ui.toast('🦑 被墨汁糊脸啦！');
        } else if (event.from === player) ui.toast(`🦑 墨汁命中 ${hit.length} 只鸭！`);
        if (hit.includes(player)) feed(`🦑 ${event.from.name} 墨汁炸场，糊了你的脸！`, { critical: true });
        break;
      }
      case 'inkMiss':
        if (event.from === player) ui.toast('附近没有目标…');
        break;
      case 'shockwave':
        effects.quake(event.from.position, event.radius);
        if (near(event.from)) rig.shake(event.from === player ? 0.85 : 0.45);
        // 联机时命中数由服务器结算，这里不报
        if (event.from === player && event.hits !== undefined) ui.toast(event.hits ? `🌀 震飞 ${event.hits} 只鸭！` : '🌀 周围没有鸭');
        break;
      case 'bombThrow':
        effects.splash(event.target.position, 18, 1);
        if (event.target === player) {
          ui.toast('💣 炸弹粘到你头上了！快撞别的鸭子传出去！');
          feed('💣 炸弹粘到你头上了！快撞别的鸭子传出去！', { critical: true });
          rig.shake(0.4);
        } else if (event.from === player) ui.toast(`💣 炸弹粘到 ${event.target.name} 头上！`);
        break;
      case 'bombPass':
        effects.splash(event.to.position, 14, 0.9);
        if (event.to === player) {
          ui.toast('💣 炸弹传给你了！');
          feed(`💣 ${event.from.name} 把炸弹传染给你了！`, { critical: true });
        }
        else if (event.from === player) ui.toast('💣 炸弹传出去啦！');
        break;
      case 'bombBlast':
        effects.shockwave(event.position, { radius: event.radius, color: '#ff8a3d', amount: 90 });
        rig.shake(near(event.duck) ? (event.duck === player ? 0.9 : 0.5) : 0);
        if (event.duck === player || event.from === player) feed(`💣 ${event.duck.name} 头顶炸弹引爆，炸飞了周围 ${event.hits} 只鸭子！`, { critical: true });
        break;
      case 'freeze':
        effects.shockwave(event.from.position, { radius: event.radius, color: '#9fe8ff', amount: 40 });
        if (event.from === player) ui.toast(event.targets.length ? `🧊 冻住 ${event.targets.length} 只鸭！` : '🧊 周围没有鸭');
        else if (event.targets.includes(player)) {
          ui.toast('🧊 你被冻成冰壶了！');
          rig.shake(0.4);
        }
        break;
      case 'baitDrop':
        if (event.target === player) ui.toast('🐟 你被毒奶盯上了！触手要来了！');
        else if (event.from === player) ui.toast(`🐟 诱饵已投给 ${event.target.name}！`);
        break;
      case 'hook':
        if (event.from === player) ui.toast(`🪝 勾住 ${event.target.name}，顺风车起飞！`);
        else if (event.target === player) ui.toast('🪝 被抓钩拽住，减速！');
        if (event.from === player) rig.shake(0.5);
        break;
      case 'noTarget':
        ui.toast(`${ITEMS[event.key].label}：前方没有目标…`);
        break;
      case 'bowling':
        if (event.count >= 3) {
          feed(`🎳 ${event.duck.name} 巨鸭保龄球连撞 ${event.count} 只！`, { critical: event.duck === player });
          cutTo(event.duck);
        }
        break;
      case 'revenge':
        feed(`⚔️ 【${event.a.name}】一雪前耻，把宿敌【${event.b.name}】狠狠收拾了！`, { critical: event.a === player || event.b === player });
        break;
      case 'riverEvent':
        ui.eventBanner(event.text, event.kind);
        rig.shake(0.3);
        break;
      case 'ramp':
        if (event.duck === player) rig.shake(0.2);
        break;
      case 'stuntLand':
        effects.burst(event.duck);
        if (event.duck === player) ui.toast('🤸 完美落地！加速喷射');
        break;
      case 'stuntFail':
        if (event.duck === player) ui.toast('💦 歪了！冲出边缘落水');
        break;
      case 'rescueStart':
        if (event.duck === player) {
          rig.shake(0.7);
          raceHit = true;
        }
        break;
      case 'rescued':
        effects.burst(event.duck);
        if (event.duck === player) ui.toast('🦆 极限救回！');
        break;
      case 'fell':
        effects.splash(event.position, 60, 1.5);
        if (event.duck === player) {
          rig.shake(0.6);
          ui.toast('💦 落水了！回到赛道');
        }
        break;
      case 'sprint':
        ui.banner('最后 300 米！冲刺！');
        break;
      case 'item':
        if (event.key === 'nitro' && near(event.duck)) {
          effects.burst(event.duck);
          effects.shockwave(event.duck.position, { radius: 6, color: '#ffe066', amount: 30 });
          if (event.duck === player) rig.shake(0.6);
        }
        if (event.duck.isPlayer) {
          ui.toast(`${ITEMS[event.key].icon} ${ITEMS[event.key].label}！`);
          if (event.key === 'giant') rig.shake(0.4);
        }
        break;
      case 'zap':
        if (near(event.from)) {
          effects.zap(event.from, event.targets);
          for (const t of event.targets) effects.shockwave(t.position, { radius: 4, color: '#fff27a', amount: 14 });
        }
        if (event.targets.includes(player)) {
          rig.shake(0.5);
          ui.toast('被电麻了！');
        }
        break;
      case 'miniBoost':
        effects.burst(event.duck);
        if (event.duck === player) {
          rig.shake(0.3 + 0.12 * event.level);
          ui.toast(event.level === 3 ? '💜 紫金爆发！' : event.level === 2 ? '💜 紫火喷射！' : '🩵 青火小喷！');
        }
        break;
      case 'driftBreak':
        if (event.duck === player) {
          rig.shake(0.35);
          ui.toast('撞墙！漂移蓄力清零');
        }
        break;
      case 'quip':
        // 换位和水怪的台词要顶掉正在显示的气泡
        if (near(event.duck)) ducks.say(event.duck, pickOne(QUIPS[event.key]), event.key === 'monster' || event.key.startsWith('swap'));
        break;
      case 'swapStart':
        effects.swapStart(event.a, event.b);
        effects.shockwave(event.a.position, { radius: 6, color: '#ffd23f', amount: 24 });
        effects.shockwave(event.b.position, { radius: 6, color: '#c77dff', amount: 24 });
        if (event.a === player || event.b === player) rig.shake(0.35);
        // 前后排大跨度互换(或玩家参与)才播
        if (event.a === player || event.b === player || Math.abs(event.a.rank - event.b.rank) >= 6) {
          feed(`🔄 ${event.a.name} 与第 ${event.b.rank} 名 ${event.b.name} 互换位置！`, { critical: event.a === player || event.b === player });
        }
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
        ui.toast('现在没有可换的目标');
        break;
      case 'monsterWarn':
        if (player.rank <= MONSTER.leaderRanks && near(event.monster)) ui.toast('⚠️ 水怪出没！快躲开！');
        break;
      case 'monsterStrike':
        if (near(event.duck)) rig.shake(event.ducks.includes(player) ? 0.8 : 0.4);
        if (event.ducks.includes(player)) ui.toast('被水怪抓住啦！');
        if (event.count >= MONSTER.mass) {
          // 一锅端：顶部横幅 + 高光特写(导播视角下镜头切过去)
          feed(`🍉 触手一锅端，一次性甩飞了 ${event.count} 只鸭子！`, { gossip: true, critical: true });
          sadTrombone();
          cutTo(event.duck);
        } else if (event.ducks.includes(player)) {
          feed('🐙 你被深渊触手卷走，凌空飞鸭！', { gossip: true, critical: true });
        } else if (auto()) {
          feed(`🍉 ${event.duck.name} 被深渊触手卷走，当场表演凌空飞鸭！`, { gossip: true });
          cutTo(event.duck);
        }
        break;
      case 'monsterThrow':
        // 甩出去的瞬间每只鸭起一团水花(只给镜头附近的)
        for (const d of event.ducks) if (near(d)) effects.splash(d.position, 26, 1.1);
        break;
      case 'slam':
        effects.splash(event.duck.position, 70, 1.6);
        effects.shockwave(event.duck.position);
        if (event.duck === player) rig.shake(0.8);
        break;
      case 'geyserHit':
        effects.splash(event.duck.position, 22, 1.2);
        break;
      case 'victim':
        feed(`【天选大冤种】${event.duck.name} 发动乾坤换位，从第 ${event.from} 名反向逆袭至第 ${event.to} 名！`, { critical: event.duck === player });
        sadTrombone();
        cutTo(event.duck);
        break;
      case 'lastOvertake':
        if (auto()) {
          cutTo(event.duck);
          ding();
        }
        break;
      case 'playerFinish':
        if (!auto()) {
          recordFinish(event.rank, race.ducks.length, RACE.finishS - RACE.startS);
          mode = 'finished';
          ui.setMode(mode);
          ui.showResult(event.rank, event.time);
        }
        break;
    }
  }

  // 跟随画面的 DOM 效果：速度线、漂移蓄力弧
  const projected = new THREE.Vector3();
  // 头顶世界标签(炸弹倒计时 / 宿敌 / 休眠气泡)：DOM + translate3d，同屏最多 6 个，只在数量变化时动 DOM 结构
  const TAG_MAX = 6;
  const tagEls = [];
  const tagProj = new THREE.Vector3();
  function updateTags() {
    const picks = [];
    if (mode === 'race') {
      const me = race.player;
      const view = race.view;
      for (const d of race.ducks) {
        if (d.bomb > 0) picks.push({ d, text: `💣 ${d.bomb.toFixed(1)}`, cls: 'bomb', score: -1000 + d.position.distanceToSquared(view.position) });
        else if (d.asleep && !d.finishRank) picks.push({ d, text: '💤', cls: 'sleep', score: d.position.distanceToSquared(view.position) });
        else if (d.id === me.nemesisId && !d.finishRank) picks.push({ d, text: '🔥宿敌', cls: 'nemesis', score: d.position.distanceToSquared(view.position) });
      }
      picks.sort((a, b) => a.score - b.score);
    }
    for (let i = 0; i < TAG_MAX; i++) {
      let el = tagEls[i];
      if (!el) {
        el = tagEls[i] = document.createElement('div');
        el.className = 'wtag';
        document.body.appendChild(el);
      }
      const pick = picks[i];
      let shown = false;
      if (pick) {
        tagProj.copy(pick.d.position);
        tagProj.y += (pick.cls === 'sleep' ? 2.3 : 2.9) * pick.d.size * RACE.visualScale + 0.4;
        tagProj.project(rig.camera);
        if (tagProj.z < 1 && Math.abs(tagProj.x) < 1.1 && Math.abs(tagProj.y) < 1.1) {
          el.style.transform = `translate3d(${((tagProj.x + 1) / 2) * innerWidth}px, ${((1 - tagProj.y) / 2) * innerHeight}px, 0) translate(-50%, -100%)`;
          if (el.textContent !== pick.text) el.textContent = pick.text;
          if (el.dataset.cls !== pick.cls) {
            el.dataset.cls = pick.cls;
            el.className = `wtag ${pick.cls}`;
          }
          shown = true;
        }
      }
      if (el.dataset.on !== String(shown)) {
        el.dataset.on = String(shown);
        el.style.visibility = shown ? 'visible' : 'hidden';
      }
    }
  }

  // 突发事件的环境氛围：河怪狂暴期染暗红；开闸泄洪时水纹加速、速度线加强
  let scrollT = 0;
  let lastSimTime = 0;
  function updateAtmosphere() {
    const ev = race.river;
    const dt = time - lastSimTime;
    lastSimTime = time;
    if (dt > 0 && dt < 0.5) scrollT += dt * (1 + 0.5 * ev.floodK);
    river.scroll.value = scrollT;
    const k = 0.4 * ev.rageK;
    scene.background.copy(BASE_TINT.bg).lerp(RAGE_TINT.bg, k);
    scene.fog.color.copy(scene.background);
    river.park.tint.value = k; // 天空穹顶跟着染色
    hemi.color.copy(BASE_TINT.hemi).lerp(RAGE_TINT.hemi, k * 1.4);
    sun.color.copy(BASE_TINT.sun).lerp(RAGE_TINT.sun, k * 1.4);
  }

  function updateOverlay() {
    const p = race.view;
    const racing = mode === 'race';
    updateTags();
    ui.rescue(racing && !auto() ? race.player.rescue : null, touchOn ? controls.mode : 'keys');
    ui.slime(racing ? Math.min(1, p.slimeK * 1.4) : 0);
    ui.speed(racing ? Math.max((p.boostMul - 1.18) / 0.45, p.kick * 1.25, race.river.floodK * 0.7) : 0);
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
  const guardSeen = new Set();
  function guard(where, error) {
    if (guardSeen.has(where)) return; // 同一位置只打印一次，避免刷屏拖慢帧率
    guardSeen.add(where);
    console.error(`[tick] ${where} 抛出异常，已跳过本步：`, error);
  }
  let lastFocusS = 0;
  let accumulator = 0;
  let time = 0;
  let uiTimer = 0;
  let last = performance.now();

  const extras = new Extras({
    toast: (text) => ui.toast(text),
    onLook: applyLook,
    onAuto: (on) => (race.autoItems = on),
    onCam(kind) {
      spectate = kind;
      if (kind !== 'director') {
        cut = null;
        rig.setCloseup(false);
      }
      if (kind === 'mine') race.focus = null;
    },
    onSpeed: (value) => setSpeed(value),
    onDiyLocked: () => meta.open('diy'),
    onSnapshot() {
      // 没开 preserveDrawingBuffer：渲染后同一任务里立刻取图
      renderer.render(scene, rig.camera);
      const link = Object.assign(document.createElement('a'), { href: renderer.domElement.toDataURL('image/png'), download: 'my-duck.png' });
      link.click();
      ui.toast('📸 照片已保存');
    }
  });

  let lastEnt = JSON.stringify(state.ent);
  let lastOwned = '';
  // 账号昵称就是大厅里的显示名(正在输入时不打断)
  function syncName() {
    const name = state.ent.nickname;
    if (!name || name === PLAYER.name || document.activeElement?.id === 'name-input') return;
    PLAYER.name = race.player.name = name;
    ui.setName(name);
    ducks.relabel(race.player);
    try {
      localStorage.setItem('duck-name', name);
    } catch {
      // 无本地存储
    }
  }

  const meta = new Meta({
    toast: (text) => ui.toast(text),
    rename(name) {
      PLAYER.name = race.player.name = name;
      ui.setName(name);
      ducks.relabel(race.player);
      rename(name);
    },
    equip(ref) {
      const { kind, id } = parseRef(ref);
      if (kind === 'skin' || kind === 'color') PLAYER.skin = id;
      else if (kind === 'trail') PLAYER.trail = id;
      else PLAYER.accessories = [...PLAYER.accessories.filter((a) => ACCESSORIES[a].slot !== ACCESSORIES[id].slot), id];
      applyLook();
      ui.refreshMenu();
    },
    preview(ref, docked) {
      codexDocked = docked;
      if (mode === 'menu') previewLook(ref);
      else document.getElementById('preview-banner').hidden = true;
      syncDrawerOffset();
    },
    startDrift: () => openRoom('drift'),
    startMatch: openRoom,
    startPractice: ({ mode: gameMode, count, distance }) => startOffline({ gameMode, count, distance, nature: false }),
    createRoom: createPrivate,
    joinRoom: joinPrivate,
    startNature: ({ count, distance, names }) => startOffline({ count, distance, names, nature: true }),
    // 解锁状态变化：刷新换装抽屉与 DIY 面板
    changed() {
      syncName();
      const ent = JSON.stringify(state.ent);
      const owned = Object.keys(state.progress.owned).join() + ent;
      if (owned === lastOwned) return;
      lastOwned = owned;
      ui.refreshMenu();
      if (ent !== lastEnt) {
        lastEnt = ent;
        extras.refreshDiy();
        if (mode === 'menu' && PLAYER.skin !== 'diy' && enforceOwned()) applyLook();
      }
    }
  });
  const sourceGo = (ref) => {
    const go = sourceOf(ref).go;
    return go === 'global' ? 'collection' : go;
  };
  document.getElementById('global-btn').addEventListener('click', () => openRoom('drift'));
  for (const [id, view] of [['match-btn', 'match'], ['start-btn', 'practice'], ['private-btn', 'private'], ['nature-start-btn', 'nature']]) {
    document.getElementById(id).addEventListener('click', () => meta.open(view));
  }
  document.getElementById('stamps').addEventListener('click', () => ui.toast('回大厅打开「图鉴」查看配色收集'));
  extras.setNature(false);
  document.querySelector('[data-tab="diy"]').addEventListener('click', () => extras.equip());

  // 邀请链接 / 房间链接进来的
  const query = new URLSearchParams(location.search);
  if (query.get('invite')) meta.invitePrefill = query.get('invite').toUpperCase().slice(0, 6);
  connect().then((ok) => {
    if (!ok) return;
    meta.loadChampion();
    if (net.notices.length) ui.toast(net.notices.splice(0).join(' · '));
    if (query.get('room')) joinPrivate(query.get('room'));
    else if (['drift', 'classic', 'brawl'].includes(query.get('join'))) openRoom(query.get('join'));
    else if (meta.invitePrefill && !state.ent.invitedBy) meta.open('invite');
  });

  /* ---------------- 导演控制台(隐藏)：?director=1 或 5 连击 Logo ---------------- */

  const directorEl = document.getElementById('director');
  function setSpeed(value) {
    speed = value;
    directorEl.querySelectorAll('[data-dspeed]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.dspeed) === value)));
    document.querySelectorAll('#spectate [data-speed]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === value)));
  }
  function directorInfo() {
    if (directorEl.hidden) return;
    document.getElementById('dir-info').textContent = `实际快进 ${simStepsWindow.rate.toFixed(1)}x · 鸭 ${race.ducks.length} · 河道分段 ${river.chunks.size} 块 · 赛程 ${(RACE.finishS - RACE.startS).toLocaleString()} m`;
  }
  function showDirector() {
    directorEl.hidden = false;
    directorInfo();
  }
  directorEl.querySelectorAll('[data-dspeed]').forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.dspeed))));
  const safeBtn = document.getElementById('dir-safe');
  safeBtn.addEventListener('click', () => {
    const on = safeBtn.getAttribute('aria-pressed') !== 'true';
    safeBtn.setAttribute('aria-pressed', String(on));
    document.getElementById('safe-frame').hidden = !on;
    rig.setAerial(on); // 竖屏取景：自动拉高俯视
  });
  const cleanBtn = document.getElementById('dir-clean');
  const restore = document.getElementById('clean-restore');
  const setClean = (on) => {
    document.body.classList.toggle('clean-ui', on);
    cleanBtn.setAttribute('aria-pressed', String(on));
    restore.hidden = !on;
  };
  cleanBtn.addEventListener('click', () => setClean(true));
  restore.addEventListener('click', () => setClean(false));
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyH' && document.body.classList.contains('clean-ui')) setClean(false);
  });
  if (new URLSearchParams(location.search).get('director') === '1') showDirector();
  // 连续快速点击左上角 Logo 5 次(每次间隔 < 0.6 s)
  let logoClicks = 0;
  let logoTimer = 0;
  document.getElementById('lobby-logo').addEventListener('click', () => {
    logoClicks++;
    clearTimeout(logoTimer);
    logoTimer = setTimeout(() => (logoClicks = 0), 600);
    if (logoClicks >= 5) {
      logoClicks = 0;
      showDirector();
      ui.toast('🎬 导演控制台已开启');
    }
  });

  ducks.reset(race.ducks);
  progress(100, '出发！');
  window.__loadDone?.();
  ui.setMuted(isMuted());
  const bgmBtn = document.getElementById('bgm-btn');
  const syncBgmBtn = () => bgmBtn.setAttribute('aria-pressed', String(!isBgmMuted()));
  bgmBtn.addEventListener('click', () => {
    toggleBgm();
    syncBgmBtn();
    ui.toast(isBgmMuted() ? '背景音乐：关闭' : '背景音乐：开启');
  });
  syncBgmBtn();
  ui.setMode(mode);
  ui.update(race);
  rig.update(race.player, mode, 0, 0, true);

  function tick(now) {
    // 钳制单帧时长(切后台/弹通知/掉帧后的第一帧可能是几秒)：上限 0.033 s(比 0.05 更严)，非法值按 0 处理
    const rawDt = (now - last) / 1000;
    const dt = Number.isFinite(rawDt) ? Math.min(Math.max(0, rawDt), 0.033) : 0;
    last = Number.isFinite(now) ? now : performance.now();

    if (mode === 'countdown') {
      // 联机赛按服务器给的发车时刻倒数，掉帧也不会落后
      countdown = session ? (startAt - performance.now()) / 1000 : countdown - dt;
      const label = countdown > 0 ? String(Math.ceil(countdown)) : 'GO!';
      if (label !== countdownLabel) {
        countdownLabel = label;
        ui.countdown(label);
      }
      if (countdown <= 0) {
        mode = 'race';
        // 模拟时钟归零：机关(巡逻漩涡/水柱)按 time 运动
        time = 0;
        accumulator = 0;
        controls.calibrate(); // 以开赛时的握持姿势为正
        race.running = true;
        ui.setMode(mode);
      }
    }

    controls.update(dt, mode === 'race' && !auto());
    // BGM：大厅收敛(滤高频)；进入比赛全开；漂移小喷 / 巨无霸 / 氮气时整体提速约 5%
    const hero = race.player;
    setBgmLevel(mode !== 'race' ? 0 : hero.giant > 0 || hero.nitro > 0 || hero.boost > 0 ? 2 : 1);

    // 固定步长模拟，弹簧与碰撞在低帧率下也稳定。快进 = 每帧多跑几步(步长不变，不会穿模)；
    // 单帧模拟预算有限：几百只鸭 20x 时跑不满就按预算降速，不拖垮渲染帧率
    accumulator += dt * speed;
    const simStart = performance.now();
    const budget = speed > 1 ? 10 : 22;
    let ran = 0;
    while (accumulator >= STEP) {
      time += STEP;
      try {
        race.step(STEP, time);
      } catch (error) {
        guard('race.step', error); // 模拟抛错不能中断整帧(否则画面与镜头一起冻住)
        accumulator = 0;
        break;
      }
      accumulator -= STEP;
      ran++;
      if (ran >= 4 && performance.now() - simStart > budget) {
        accumulator = Math.min(accumulator, STEP * 2);
        break;
      }
    }
    simStepsWindow.steps += ran;
    if (now - simStepsWindow.since > 1000) {
      simStepsWindow.rate = simStepsWindow.steps / 60 / ((now - simStepsWindow.since) / 1000);
      simStepsWindow.steps = 0;
      simStepsWindow.since = now;
      directorInfo();
    }
    // 视觉姿态(水面起伏/倾斜)每渲染帧只给镜头附近的鸭算一次
    try {
      race.updateTransforms(time, dt, race.view.s);
    } catch (error) {
      guard('updateTransforms', error);
    }

    for (const event of race.events.splice(0)) {
      try {
        handle(event);
      } catch (error) {
        guard(`event:${event.type}`, error); // 事件里引用了已移除的鸭/特效时，只丢这一个事件
      }
    }
    updateFocus();
    // 纯自然观赛：前 10 名冲线后多看几秒再出榜
    if (race.nature && mode === 'race' && !finishWait && race.finishCount >= Math.min(10, race.ducks.length)) {
      finishWait = 6;
      ding();
    }
    if (finishWait > 0 && mode === 'race' && ((finishWait -= dt) <= 0 || race.finishCount >= race.ducks.length)) {
      finishWait = 0;
      finishAuto();
    }

    if ((uiTimer -= dt) <= 0) {
      uiTimer = 0.15;
      ui.update(race);
    }

    const inMenu = mode === 'menu';
    const focus = race.view;
    const jumped = Math.abs(focus.s - lastFocusS) > 120; // 镜头切到远处：河道分段立刻补齐，镜头直接跳过去
    lastFocusS = focus.s;
    // 相机优先：下面任何一步抛错，都先保证相机更新和渲染照常进行
    try {
      updateAtmosphere();
      river.update(time, focus.s, jumped);
    } catch (error) {
      guard('river', error);
    }
    rig.update(focus, inMenu ? 'menu' : mode === 'countdown' || mode === 'warmup' ? 'countdown' : 'race', time, dt, jumped);
    try {
      boxes.update(time, race.boxes, focus.s);
      effects.update(dt, time, race, renderer.domElement.height, inMenu);
      // 联机没有鸭间碰撞：紧贴在自己身后的鸭会挡住镜头，不画
      const me = race.player;
      const shown = race.net ? race.ducks.filter((d) => d === focus || !(d.s < focus.s - 0.5 && focus.s - d.s < 9 && Math.abs(d.l - focus.l) < 2.2)) : race.ducks;
      ducks.sync(shown, rig.camera, inMenu ? me.position : null, time, dt, innerHeight);
      shields.update(race.ducks, focus, time);
      if (session) {
        // 近景范围以镜头目标为中心(观战别人时自己可能在很远处)
        let from = focus.s;
        let to = focus.s;
        for (const d of race.ducks) {
          if (Math.abs(d.s - focus.s) > 120) continue;
          from = Math.min(from, d.s);
          to = Math.max(to, d.s);
        }
        swarm.update(new Set([session.pid, ...session.nearIds]), focus.s, from, to);
      }
    } catch (error) {
      guard('render-prep', error);
    }
    renderer.render(scene, rig.camera);
    try {
      updateOverlay();
      adaptResolution(now);
    } catch (error) {
      guard('overlay', error);
    }
  }

  // 切回前台：丢掉积压的时间，避免第一帧一次性追赶
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    accumulator = 0;
  });
  renderer.setAnimationLoop(tick);

  if (import.meta.env.DEV) window.__game = { setSpeed, controls, race, renderer, scene, rig, river, ducks, effects, ui, extras, meta, swarm, get session() { return session; }, get mode() { return mode; } };
}

boot().catch((error) => {
  console.error(error);
  window.__loadFail?.(error);
});
