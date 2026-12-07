// DOM 界面层
import { CLASSIC, GAME, isClassic, DUCK_COUNTS, SKINS, SKIN_GROUPS, FINISHES, ACCESSORIES, MODEL_OPTIONS, ITEMS, PLAYER, SKILLS, RACE, DRIFT, COURSES, COURSE } from './config.js';
import { Scroller } from './Scroller.js';
import { TRAILS, BASE_COLORS, sourceOf, refOfSkin } from './catalog.js';
import { owns, colorCount } from './profile.js';

const $ = (id) => document.getElementById(id);
const pickKeys = (dictionary, keys) => Object.fromEntries(keys.map((k) => [k, dictionary[k]]));

export class UI {
  constructor({ onCount, onStart, onRestart, onTurbo, onShock, onItem, onDrift, onLookChange, onName, onRandomName, onCourse, onDrawerToggle, onMuteToggle, onGameMode, onLocked, onStamps }) {
    this.onDrawerToggle = onDrawerToggle;
    this.onLocked = onLocked;
    this.lastColor = BASE_COLORS.includes(PLAYER.skin) ? PLAYER.skin : 'classic';
    this.drawerOpen = false;
    this.scrollers = [];

    this.rows = Array.from({ length: 4 }, (_, i) => {
      const li = document.createElement('li');
      li.innerHTML = `<b>${i + 1}</b><span></span>`;
      $('rank-list').appendChild(li);
      return li;
    });

    this.stampDots = BASE_COLORS.map((key) => {
      const dot = document.createElement('i');
      dot.style.setProperty('--c', SKINS[key].body ?? '#ffd92e');
      $('stamp-dots').appendChild(dot);
      return [key, dot];
    });
    $('stamps').addEventListener('click', () => onStamps?.());

    this.#buildMenu(onLookChange, onName, onCourse, onCount);
    this.modeButtons = [...document.querySelectorAll('[data-game-mode]')];
    for (const button of this.modeButtons) {
      button.addEventListener('click', () => {
        if (GAME.mode === button.dataset.gameMode) return;
        onGameMode?.(button.dataset.gameMode);
        this.syncGameMode();
      });
    }
    this.syncGameMode();
    $('start-btn').addEventListener('click', onStart);
    $('again-btn').addEventListener('click', onRestart);
    $('mute-btn').addEventListener('click', () => onMuteToggle?.());
    $('random-name-btn').addEventListener('click', () => {
      const btn = $('random-name-btn');
      btn.classList.remove('spin');
      void btn.offsetWidth;
      btn.classList.add('spin');
      onRandomName?.();
    });
    $('workshop-btn').addEventListener('click', () => this.setDrawerOpen(!this.drawerOpen));
    $('workshop-close').addEventListener('click', () => this.setDrawerOpen(false));
    $('drawer-done').addEventListener('click', () => this.setDrawerOpen(false));
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.drawerOpen && $('modal').hidden) this.setDrawerOpen(false);
    });

    $('total').textContent = RACE.duckCount;
    this.skills = { turbo: onTurbo, shock: onShock, item: onItem };
    this.skillButtons = { turbo: $('turbo-btn'), shock: $('shock-btn'), item: $('item-btn') };
    // pointerdown 响应更跟手；click(detail=0) 兼容焦点回车触发
    for (const [key, button] of Object.entries(this.skillButtons)) {
      button.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.press(key);
      });
      button.addEventListener('click', (e) => e.detail === 0 && this.press(key));
    }
    this.#bindDrift(onDrift);

    this.item = null; // 道具槽当前显示的道具
    this.roulette = 0;
    this.speedLevel = 0;
    this.arc = $('drift-arc');
    this.arcFill = this.arc.querySelector('.fill');
  }

  press(key) {
    if (!this.skillButtons[key].disabled) this.skills[key]();
  }

  // 漂移按钮：按住进入漂移；手指在按钮上左右滑给方向
  #bindDrift(onDrift) {
    const button = $('drift-btn');
    let id = null;
    let from = 0;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      id = e.pointerId;
      from = e.clientX;
      button.setPointerCapture(id);
      button.classList.add('held');
      onDrift(true, 0);
    });
    button.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - from;
      onDrift(true, Math.abs(dx) > 14 ? Math.sign(dx) : 0);
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      button.classList.remove('held');
      onDrift(false, 0);
    };
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
    button.addEventListener('lostpointercapture', end);
  }

  #buildMenu(onChange, onName, onCourse, onCount) {
    const groups = [];
    const scrollers = this.scrollers;
    // picked(key) 判断是否选中；pick(key) 修改 PLAYER；refOf(key) 给出资产引用(用于上锁与来源标签)
    const row = (id, options, picked, pick, refOf) => {
      const scroller = new Scroller($(id));
      scrollers.push(scroller);
      const buttons = Object.entries(options).map(([key, option]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'chip';
        button.dataset.key = key;
        if (option.swatch) {
          const dot = document.createElement('i');
          dot.style.background = option.swatch;
          button.appendChild(dot);
        }
        button.append(option.label);
        button.addEventListener('click', () => {
          if (refOf && !owns(refOf(key))) {
            this.onLocked?.(refOf(key));
            return;
          }
          pick(key);
          refresh();
          onChange();
        });
        scroller.list.appendChild(button);
        return [key, button];
      });
      groups.push({ buttons, picked, scroller, refOf });
    };
    const refresh = () => {
      for (const { buttons, picked, refOf } of groups) {
        for (const [key, button] of buttons) {
          button.setAttribute('aria-pressed', String(picked(key)));
          if (refOf) this.#decorate(button, refOf(key));
        }
      }
      // 限定整套皮肤接管颜色与材质：收起这两行，给一个换回按钮，避免点了没反应
      const special = Boolean(SKINS[PLAYER.skin].special);
      if (!special) this.lastColor = PLAYER.skin;
      $('finish-row').hidden = $('color-row').hidden = special;
      $('special-note').hidden = !special;
      if (special) $('special-note-name').textContent = SKINS[PLAYER.skin].label;
      for (const [key, dot] of this.stampDots) dot.classList.toggle('on', owns(`color:${key}`));
      $('stamp-count').textContent = `(${colorCount()}/${BASE_COLORS.length})`;
    };
    // 再点一次正在穿的限定皮肤即脱下
    const skinRow = (id, keys) => row(id, pickKeys(SKINS, keys), (k) => PLAYER.skin === k, (k) => (PLAYER.skin = PLAYER.skin === k && SKINS[k].special ? this.lastColor : k), refOfSkin);
    $('restore-color-btn').addEventListener('click', () => {
      PLAYER.skin = this.lastColor;
      refresh();
      onChange();
    });

    row('model-picker', MODEL_OPTIONS, (k) => PLAYER.model === k, (k) => (PLAYER.model = k));
    // 赛程：短途 / 标准(默认) / 马拉松，切换后重新生成赛道与机关分布
    const courses = Object.fromEntries(Object.entries(COURSES).filter(([, c]) => !c.hidden).map(([k, c]) => [k, { label: c.ultra ? c.label : `${c.label} ${c.length} m` }]));
    row('course-picker', courses, (k) => COURSE.key === k, (k) => {
      if (COURSE.key === k) return;
      onCourse(k);
    });
    // 鸭子数量：自然观赛可到 500 只(只有镜头近处渲染尾流和昵称牌)
    const counts = Object.fromEntries(DUCK_COUNTS.map((n) => [n, { label: `${n} 只` }]));
    row('count-picker', counts, (k) => RACE.duckCount === Number(k), (k) => {
      if (RACE.duckCount !== Number(k)) onCount(Number(k));
    });
    skinRow('special-picker', SKIN_GROUPS.special);
    skinRow('couple-picker', SKIN_GROUPS.couple);
    row('finish-picker', FINISHES, (k) => PLAYER.finish === k, (k) => (PLAYER.finish = k));
    skinRow('skin-picker', SKIN_GROUPS.normal);
    row('acc-picker', ACCESSORIES, (k) => PLAYER.accessories.includes(k), (k) => {
      const list = PLAYER.accessories;
      // 同一部位只戴一件，再点一次摘下
      PLAYER.accessories = list.includes(k)
        ? list.filter((a) => a !== k)
        : [...list.filter((a) => ACCESSORIES[a].slot !== ACCESSORIES[k].slot), k];
    }, (k) => `acc:${k}`);
    row('trail-picker', TRAILS, (k) => PLAYER.trail === k, (k) => (PLAYER.trail = PLAYER.trail === k ? null : k), (k) => `trail:${k}`);

    // 分类标签
    const tabs = [...document.querySelectorAll('.tabs button')];
    const show = (name) => {
      for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.dataset.tab === name));
      for (const panel of document.querySelectorAll('.tab-panel')) panel.classList.toggle('active', panel.dataset.panel === name);
      for (const { buttons, scroller } of groups) {
        // 让当前选中项滚进视野
        const active = buttons.find(([, b]) => b.getAttribute('aria-pressed') === 'true')?.[1];
        if (active && scroller.list.clientWidth) scroller.reveal(active);
        scroller.sync();
      }
    };
    for (const tab of tabs) tab.addEventListener('click', () => show(tab.dataset.tab));
    refresh();
    this.refreshMenu = refresh;
    const skin = SKINS[PLAYER.skin];
    show(skin.couple ? 'couple' : skin.special ? 'special' : 'normal');

    const input = $('name-input');
    input.value = PLAYER.name === '我' ? '' : PLAYER.name;
    input.addEventListener('input', () => onName(input.value));
    input.addEventListener('keydown', (e) => e.code === 'Enter' && input.blur());
  }

  // 未拥有的上锁；右上角标来源(整套皮肤一直标，配色/配饰只在未拥有时标)
  #decorate(button, ref) {
    const locked = !owns(ref);
    button.classList.toggle('locked', locked);
    let tag = button.querySelector('small');
    if (!locked && !ref.startsWith('skin:')) {
      tag?.remove();
      return;
    }
    if (!tag) button.appendChild((tag = document.createElement('small')));
    tag.textContent = `${locked ? '🔒' : ''}${sourceOf(ref).tag}`;
  }

  // 模式胶囊选中态；经典竞速固定 20 只，数量选择仅大乱斗可用
  syncGameMode() {
    for (const button of this.modeButtons) button.setAttribute('aria-pressed', String(button.dataset.gameMode === GAME.mode));
    this.refreshMenu?.();
    $('count-picker').closest('.picker').classList.toggle('muted', isClassic());
  }

  syncScrollers() {
    for (const scroller of this.scrollers) scroller.sync();
  }

  setDrawerOpen(open) {
    this.drawerOpen = Boolean(open);
    const drawer = $('workshop-drawer');
    drawer.classList.toggle('open', this.drawerOpen);
    drawer.setAttribute('aria-hidden', String(!this.drawerOpen));
    $('workshop-btn').setAttribute('aria-expanded', String(this.drawerOpen));
    document.body.classList.toggle('drawer-open', this.drawerOpen);
    this.onDrawerToggle?.(this.drawerOpen);
    if (this.drawerOpen) requestAnimationFrame(() => this.syncScrollers());
  }

  setMuted(muted) {
    const btn = $('mute-btn');
    btn.setAttribute('aria-pressed', String(muted));
    btn.dataset.muted = muted ? '1' : '0';
  }

  setName(name) {
    $('name-input').value = name === '我' ? '' : name;
  }

  setMode(mode) {
    document.body.dataset.mode = mode;
    if (mode !== 'menu') {
      if (this.drawerOpen) this.setDrawerOpen(false);
      this.speed(0);
      this.driftArc(null);
    }
  }

  update(race) {
    // 联机时榜首与总人数由服务器下发(本地只有最近的几十只)
    const leaders = race.leaders ?? race.ranking;
    this.rows.forEach((li, i) => {
      const duck = leaders[i];
      li.hidden = !duck;
      if (!duck) return;
      li.lastElementChild.textContent = duck.name;
      li.classList.toggle('me', duck.isPlayer);
    });
    const p = race.player;
    $('total').textContent = race.total ?? race.ducks.length;
    $('my-rank').textContent = p.finishRank || race.rankOf(p);
    const v = race.view;
    const progress = Math.min(1, Math.max(0, (v.s - RACE.startS) / (RACE.finishS - RACE.startS)));
    $('progress-fill').style.width = `${progress * 100}%`;
    $('progress-duck').style.left = `${progress * 100}%`;
    $('distance').textContent = `${Math.max(0, Math.ceil(RACE.finishS - v.s))} m`;

    for (const key of ['turbo', 'shock']) {
      const button = this.skillButtons[key];
      const left = race.cooldowns[key];
      button.style.setProperty('--cd', left / SKILLS[key].cooldown);
      button.classList.toggle('cooling', left > 0);
      button.disabled = !race.running || left > 0 || Boolean(p.finishRank);
      button.querySelector('em').textContent = left > 0 ? `${Math.ceil(left)}s` : '';
    }
    if (!this.roulette) this.#showItem(p.item);
    this.#updateSkillTimer(race);
    $('drift-btn').disabled = Boolean(p.finishRank);
    this.#updateCast();
  }

  // 经典竞速：技能槽为空时显示「下一个盲盒技能」倒计时
  #updateSkillTimer(race) {
    const button = this.skillButtons.item;
    const waiting = race.classic && race.running && !(race.player.item || race.player.finishRank) && !this.roulette;
    button.classList.toggle('cooling', waiting);
    if (waiting) button.style.setProperty('--cd', Math.max(0, race.skillTimer) / CLASSIC.skillInterval);
    const em = button.querySelector('em');
    const text = waiting ? `${Math.max(1, Math.ceil(race.skillTimer))}s` : '';
    if (em.textContent !== text) em.textContent = text;
  }

  // 移动端单键：优先放手里的道具，其次涡轮冲刺，最后震波
  castKey() {
    return ['item', 'turbo', 'shock'].find((key) => !this.skillButtons[key].disabled) ?? null;
  }

  #updateCast() {
    const key = this.castKey();
    const icon = { item: this.item ? ITEMS[this.item].icon : '🎁', turbo: '🚀', shock: '💦' }[key ?? 'turbo'];
    if (this.castIcon !== icon) $('cast-icon').textContent = this.castIcon = icon;
    $('cast-btn').disabled = !key;
  }

  #showItem(key) {
    const button = this.skillButtons.item;
    button.disabled = !key || Boolean(this.roulette);
    if (this.item === key) return;
    this.item = key;
    $('item-icon').textContent = key ? ITEMS[key].icon : '?';
    $('item-label').textContent = key ? ITEMS[key].label : '道具';
    button.classList.toggle('ready', Boolean(key));
  }

  // 0.5 秒轮盘，停在抽到的道具上
  rollItem(key, duration = 500) {
    const keys = Object.keys(ITEMS);
    const button = this.skillButtons.item;
    clearInterval(this.roulette);
    clearTimeout(this.rouletteEnd);
    let i = 0;
    button.disabled = true;
    button.classList.add('rolling');
    this.roulette = setInterval(() => {
      $('item-icon').textContent = ITEMS[keys[i++ % keys.length]].icon;
    }, 65);
    this.rouletteEnd = setTimeout(() => {
      this.clearRoll();
      this.#showItem(key);
    }, duration);
  }

  clearRoll() {
    clearInterval(this.roulette);
    clearTimeout(this.rouletteEnd);
    this.roulette = 0;
    this.item = undefined;
    this.skillButtons.item.classList.remove('rolling');
  }

  // 屏幕边缘速度线强度 0~1
  speed(level) {
    const k = Math.min(1, Math.max(0, level));
    if (Math.abs(k - this.speedLevel) < 0.04 && (k || !this.speedLevel)) return;
    this.speedLevel = k;
    const el = $('speedlines');
    el.style.opacity = k;
    el.classList.toggle('on', k > 0);
  }

  // 漂移蓄力弧：state 为 { x, y, side, charge } 或 null
  driftArc(state) {
    if (!state) {
      this.arc.style.display = 'none';
      return;
    }
    const ratio = Math.min(1, state.charge / DRIFT.charge3);
    this.arc.style.display = 'block';
    this.arc.style.transform = `translate(${state.x}px, ${state.y}px) scaleX(${state.side})`;
    this.arcFill.style.strokeDasharray = `${ratio * 100} 100`;
    this.arc.classList.toggle('full', state.charge >= DRIFT.charge);
    this.arc.classList.toggle('max', state.charge >= DRIFT.charge2);
    this.arc.classList.toggle('purple', state.charge >= DRIFT.charge3);
  }

  // 冲刺提示横幅
  banner(text) {
    const el = $('banner');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  // 河道突发事件：全屏宽预警横幅
  eventBanner(text, kind) {
    const el = $('event-banner');
    el.textContent = text;
    el.dataset.kind = kind;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  // 墨汁弹命中玩家：大面积墨团 + 溅射飞沫糊满视野(约 75~85%，只留零星缝隙)，缓缓下流，2.6 秒后淡出
  inkSplat() {
    const layer = $('ink');
    layer.replaceChildren();
    const w = innerWidth;
    const h = innerHeight;
    const cols = 5;
    const rows = 3;
    const skip = new Set([Math.floor(Math.random() * cols * rows), Math.floor(Math.random() * cols * rows)]); // 留两条缝
    const rand = (a, b) => a + Math.random() * (b - a);
    const add = (x, y, size, { drop, delay, squash = 1, drip = true }) => {
      const blob = document.createElement('i');
      if (drip) blob.className = 'drip';
      blob.style.cssText = `--s:${size}px;--sq:${squash};--px:${x}px;--py:${y}px;--r:${rand(-40, 40)}deg;--drop:${drop}vh;--br:${[1, 2, 3, 4].map(() => Math.round(rand(38, 62)) + '%').join(' ')} / ${[1, 2, 3, 4].map(() => Math.round(rand(38, 62)) + '%').join(' ')};animation-delay:${delay}s`;
      layer.appendChild(blob);
    };
    const base = Math.max(w / cols, h / rows) * 1.35;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (skip.has(r * cols + c)) continue;
        add((c + 0.5 + rand(-0.25, 0.25)) * (w / cols), (r + 0.5 + rand(-0.25, 0.25)) * (h / rows), base * rand(0.85, 1.2), { drop: rand(8, 20), delay: rand(0, 0.22) });
      }
    }
    // 溅射飞沫：大小不一、略拉长的小墨点，散落在整个画面
    for (let i = 0; i < 26; i++) {
      add(rand(0, w), rand(0, h), rand(18, 70), { drop: rand(10, 26), delay: rand(0, 0.3), squash: rand(0.6, 1.5), drip: false });
    }
    clearTimeout(this.inkTimer);
    this.inkTimer = setTimeout(() => layer.replaceChildren(), 3800);
  }

  // 踩进水怪紫色残留区：画面底部边缘一层柔和紫光(只在档位变化时写样式)
  slime(k) {
    const el = $('slime');
    const level = Math.round(k * 5) / 5;
    if (level === this.slimeLevel) return;
    this.slimeLevel = level;
    el.style.opacity = String(level);
  }

  clearInk() {
    clearTimeout(this.inkTimer);
    $('ink').replaceChildren();
  }

  // 换位瞬间的紫金闪屏
  flash() {
    const el = $('flash');
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth; // 重启动画
    el.classList.add('show');
  }

  countdown(text) {
    const el = $('countdown');
    el.textContent = text;
    el.classList.remove('pop');
    void el.offsetWidth;
    if (text) el.classList.add('pop');
  }

  // board: [{ rank, name, me }]，awards: 文案数组
  showResult(rank, seconds, { board = null, awards = [], title = '本局排行', total = RACE.duckCount, online = false } = {}) {
    $('result-rank').textContent = `第 ${rank} 名`;
    $('result-time').textContent = `用时 ${seconds.toFixed(1)} 秒 · 共 ${total} 只鸭`;
    $('again-btn').textContent = online ? '返回大厅' : '再来一局';
    const boardEl = $('board');
    boardEl.hidden = !board;
    if (board) {
      const ol = document.createElement('ol');
      for (const row of board) {
        const li = document.createElement('li');
        li.className = row.me ? 'me' : '';
        const b = document.createElement('b');
        b.textContent = row.rank;
        const name = document.createElement('span');
        name.textContent = row.name;
        li.append(b, name);
        ol.append(li);
      }
      const heading = document.createElement('h2');
      heading.textContent = title;
      boardEl.replaceChildren(heading, ol);
    }
    const awardEl = $('awards');
    awardEl.hidden = !awards.length;
    awardEl.textContent = awards.join(' · ');
    $('result').hidden = false;
  }

  hideResult() {
    $('result').hidden = true;
  }

  // 顶部大冤种播报
  victim(text, gossip = false) {
    const el = $('victim');
    el.classList.toggle('gossip', gossip);
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }
}
