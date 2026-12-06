// 菜单/HUD 新增控件：DIY 工坊面板、每日全球大漂流卡片、纯自然模式开关、批量起名、观赛栏、自动技能
import { PLAYER, MODEL_OPTIONS, RACE } from './config.js';
import {
  DIY, SLOTS, PROPORTIONS, BEAKS, FINISH_OPTIONS, PATTERNS, REWARDS, hasReward, setDiy, replaceDiy, saveDiy, shareCode, parseShareCode, compressImage
} from './Diy.js';
import { dailyStatus, localTimes, tzName, formatCountdown, cloudEnabled, myEntry } from './Daily.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

export class Extras {
  constructor({ onLook, onNature, onNames, onAuto, onCam, onSpeed, onDaily, toast }) {
    this.onLook = onLook;
    this.toast = toast;
    this.#buildDiy();
    this.#buildMode(onNature, onNames);
    this.#buildDaily(onDaily);
    this.onNatureToggle = onNature;

    $('auto-skill').addEventListener('click', () => {
      const on = $('auto-skill').getAttribute('aria-pressed') !== 'true';
      $('auto-skill').setAttribute('aria-pressed', String(on));
      onAuto(on);
      $('auto-skill').textContent = on ? '自动技能：开' : '自动技能：关';
      toast(on ? '自动技能：开 · 拿到道具 0.4 秒后自动释放' : '自动技能：关');
    });
    const spectate = $('spectate');
    spectate.querySelectorAll('[data-cam]').forEach((b) =>
      b.addEventListener('click', () => {
        spectate.querySelectorAll('[data-cam]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        onCam(b.dataset.cam);
      })
    );
    spectate.querySelectorAll('[data-speed]').forEach((b) =>
      b.addEventListener('click', () => {
        spectate.querySelectorAll('[data-speed]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        onSpeed(Number(b.dataset.speed));
      })
    );
  }

  setNature(on) {
    document.body.dataset.nature = on ? '1' : '0';
  }

  setCam(kind) {
    $('spectate').querySelectorAll('[data-cam]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.cam === kind)));
  }

  resetSpectate() {
    $('spectate').querySelectorAll('[data-cam]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.cam === 'director')));
    $('spectate').querySelectorAll('[data-speed]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.speed === '1')));
  }

  /* ---------------- DIY 工坊 ---------------- */

  #commit(patch) {
    setDiy(patch);
    // 戴上专属鸭：皮肤切到 diy，造型跟随 DIY 里选的基础表情
    PLAYER.skin = 'diy';
    PLAYER.model = DIY.model;
    this.onLook();
  }

  equip() {
    PLAYER.skin = 'diy';
    PLAYER.model = DIY.model;
    this.onLook();
  }

  #select(slot) {
    const spec = SLOTS[slot];
    const select = el('select');
    for (const [key, option] of Object.entries(spec.options)) {
      const label = typeof option === 'string' ? option : option.label;
      const locked = typeof option !== 'string' && option.locked && !hasReward(option.locked);
      const node = el('option', { value: key, textContent: locked ? `🔒 ${label}(全服赛解锁)` : label, disabled: locked });
      select.append(node);
    }
    select.value = DIY[slot];
    select.addEventListener('change', () => this.#commit({ [slot]: select.value }));
    return el('label', {}, spec.label, select);
  }

  #simpleSelect(label, table, key, labelOf) {
    const select = el('select');
    for (const [k, v] of Object.entries(table)) select.append(el('option', { value: k, textContent: labelOf(v) }));
    select.value = DIY[key];
    select.addEventListener('change', () => this.#commit({ [key]: select.value }));
    return el('label', {}, label, select);
  }

  #chips(table, key, labelOf) {
    const row = el('div', { className: 'row' });
    for (const [k, v] of Object.entries(table)) {
      const b = el('button', { type: 'button', textContent: labelOf(v) });
      b.setAttribute('aria-pressed', String(DIY[key] === k));
      b.addEventListener('click', () => {
        this.#commit({ [key]: k });
        row.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      });
      row.append(b);
    }
    return row;
  }

  #buildDiy() {
    const panel = $('diy-panel');
    panel.replaceChildren();
    const section = (title, ...nodes) => panel.append(el('h3', { textContent: title }), ...nodes);

    section('基础表情(4 套白模)', this.#chips(MODEL_OPTIONS, 'model', (o) => o.label));
    section('体型比例', this.#chips(PROPORTIONS, 'prop', (o) => o.label));
    section('3D 配饰槽', el('div', { className: 'grid' }, this.#select('head'), this.#select('eyes'), this.#select('back'), this.#select('trail')));

    const color = el('input', { type: 'color', value: DIY.color });
    color.addEventListener('input', () => this.#commit({ color: color.value }));
    const grid = el('div', { className: 'grid' },
      el('label', {}, '身体主色', color),
      this.#simpleSelect('鸭嘴材质', BEAKS, 'beak', (o) => o.label),
      this.#simpleSelect('表面质感', FINISH_OPTIONS, 'finish', (o) => o.label),
      this.#simpleSelect('一键印花', PATTERNS, 'pattern', (o) => o)
    );
    section('2D 表面涂装', grid);

    // 照片/表情包印脸：纯前端 FileReader → Canvas 压缩 → 贴在胸口
    const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
    const upload = el('button', { type: 'button', textContent: '📷 上传照片/表情包' });
    const clear = el('button', { type: 'button', textContent: '清除照片' });
    const scale = el('input', { type: 'range', min: '0.4', max: '2', step: '0.05', value: String(DIY.photoScale) });
    upload.addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      const f = file.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => this.#commit({ photo: compressImage(img, 256, 0.85) });
        img.onerror = () => this.toast('图片读取失败');
        img.src = reader.result;
      };
      reader.readAsDataURL(f);
      file.value = '';
    });
    clear.addEventListener('click', () => this.#commit({ photo: null }));
    scale.addEventListener('input', () => this.#commit({ photoScale: Number(scale.value) }));
    section('照片印脸(胸口)', el('div', { className: 'row' }, upload, clear), el('label', {}, '照片缩放', scale), file);

    // 存档与分享码
    const code = el('textarea', { placeholder: '分享码会显示/粘贴在这里' });
    const save = el('button', { type: 'button', className: 'save', textContent: '💾 保存为“我的专属鸭”' });
    const copy = el('button', { type: 'button', textContent: '复制分享码' });
    const load = el('button', { type: 'button', textContent: '导入分享码' });
    save.addEventListener('click', () => this.toast(saveDiy() ? '已保存到“我的专属鸭”' : '浏览器不允许本地存储'));
    copy.addEventListener('click', async () => {
      code.value = shareCode();
      try {
        await navigator.clipboard.writeText(code.value);
        this.toast('分享码已复制');
      } catch {
        code.select();
        this.toast('已生成，请手动复制');
      }
    });
    load.addEventListener('click', () => {
      try {
        replaceDiy(parseShareCode(code.value));
        PLAYER.skin = 'diy';
        PLAYER.model = DIY.model;
        this.#buildDiy();
        this.onLook();
        this.toast('已导入专属鸭');
      } catch {
        this.toast('分享码无效');
      }
    });
    section('我的专属鸭', el('div', { className: 'row' }, save, copy, load), code);
    const locked = Object.entries(REWARDS).map(([k, r]) => `${hasReward(k) ? '✅' : '🔒'}${r.label}(${r.desc})`).join(' ');
    panel.append(el('p', { className: 'note', textContent: `全服赛奖励：${locked}` }));
  }

  // 奖励解锁后刷新下拉
  refreshDiy() {
    this.#buildDiy();
  }

  /* ---------------- 模式 / 起名 ---------------- */

  #buildMode(onNature, onNames) {
    const toggle = $('nature-toggle');
    if (toggle) {
      toggle.checked = PLAYER.nature;
      toggle.addEventListener('change', () => onNature(toggle.checked));
    }

    const input = $('names-input');
    const hint = $('names-hint');
    const parse = () => input.value.split(/[\n,，、;；]+/).map((s) => s.trim().slice(0, 8)).filter(Boolean);
    input.addEventListener('input', () => {
      const list = parse();
      if (!list.length) {
        hint.textContent = '';
        onNames([]);
      } else if (list.length < 5 || list.length > 80) {
        hint.textContent = `已识别 ${list.length} 个名字：需要 5~80 个才会生效`;
        onNames([]);
      } else {
        hint.textContent = `已识别 ${list.length} 个名字，开局自动分配到小鸭头顶`;
        onNames(list);
      }
    });
  }

  /* ---------------- 每日全球大漂流卡片 ---------------- */

  #buildDaily({ join, go, sim }) {
    this.daily = { join, go };
    $('daily-join').addEventListener('click', () => join());
    $('daily-go').addEventListener('click', () => go(false));
    $('daily-sim').addEventListener('click', () => sim());
    this.tickDaily();
  }

  // 每秒刷新倒计时、按钮状态
  tickDaily() {
    const status = dailyStatus();
    const times = localTimes();
    $('daily-date').textContent = `${status.raceKey.slice(0, 10)} UTC`;
    $('daily-time').textContent = `每日 ${times.join(' / ')}(${tzName()} 当地时间) 准时开闸 · 3200 米长赛`;
    const registered = Boolean(myEntry(status.raceKey));
    const joinBtn = $('daily-join');
    joinBtn.textContent = registered ? '已报名 ✓(点此更新)' : '报名参战';
    const goBtn = $('daily-go');
    if (status.open) {
      $('daily-count').textContent = `今日赛事已开闸 · 下一场倒计时 ${formatCountdown(status.countdown)}`;
      goBtn.disabled = false;
      goBtn.textContent = '观看今日赛况与领奖';
    } else {
      $('daily-count').textContent = `距开闸 ${formatCountdown(status.countdown)}`;
      goBtn.disabled = true;
      goBtn.textContent = '尚未开闸';
    }
    $('daily-note').textContent = cloudEnabled
      ? '云端报名池已连接'
      : `未配置云端：使用本地全服模拟池(${RACE.duckCount} 只种子选手)`;

    const pillTimer = $('daily-pill-timer');
    if (pillTimer) pillTimer.textContent = status.open ? '已开闸 · 领奖' : formatCountdown(status.countdown);
    const pill = $('daily-pill');
    if (pill) pill.dataset.open = status.open ? '1' : '0';
    const pillBadge = $('daily-pill-badge');
    if (pillBadge) pillBadge.hidden = !registered;
  }
}
