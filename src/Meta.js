// 大厅的弹窗与面板：任务签到、图鉴、商店兑换、账号邀请、玩法说明、DIY 解锁、集色礼盒、
// 纯自然配置、好友房入口，以及联机热身水域面板。
import { SKINS, DUCK_MAX } from './config.js';
import {
  TRAILS, ACC_ICONS, PACKS, PAID_SKINS, SINGLE_PRICE, CHECKIN, INVITE, labelOf, parseRef, sourceOf, allRefs, exchangeable
} from './catalog.js';
import {
  state, owns, canUseDiy, onProfileChange, checkinStatus, checkin, dailyList, claimDaily, achievementList, claimAchievement,
  openColorBox, claimInviteGift, useColorTicket, useRefreshTicket, hasClaimable, colorCount, lockedColors
} from './profile.js';
import { net, api, register, login, logout, redeem, pickSkin, useInviteCode, refreshSession } from './net/api.js';

const $ = (id) => document.getElementById(id);

// h('div.cls', { onclick }, child, 'text')
function h(spec, props = {}, ...children) {
  const [tag, ...classes] = spec.split('.');
  const node = Object.assign(document.createElement(tag || 'div'), props);
  if (classes.length) node.className = classes.join(' ');
  if (tag === 'button') node.type = 'button';
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const swatchOf = (ref) => {
  const { kind, id } = parseRef(ref);
  if (kind === 'skin' || kind === 'color') return h('i.dot', { style: `background:${SKINS[id].swatch ?? SKINS[id].body}` });
  return h('i.emoji', {}, kind === 'acc' ? ACC_ICONS[id] ?? '🎀' : TRAILS[id].icon);
};

export const parseNames = (text) => text.split(/[\n,，、;；\t]+/).map((s) => s.trim().slice(0, 8)).filter(Boolean).slice(0, DUCK_MAX);

export class Meta {
  // actions: toast, equip(ref), openDiy(), startGlobal(), createRoom({distance,max}), joinRoom(code), startNature({count,distance,names}), changed()
  constructor(actions) {
    this.actions = actions;
    this.view = null;
    this.filter = 'all';
    this.taskTab = 'daily';
    this.nature = { count: 80, distance: 3000, names: '' };
    this.invitePrefill = '';

    for (const button of document.querySelectorAll('[data-open]')) button.addEventListener('click', () => this.open(button.dataset.open));
    $('modal-close').addEventListener('click', () => this.close());
    $('modal-backdrop').addEventListener('click', () => this.close());
    addEventListener('keydown', (e) => e.key === 'Escape' && this.close());
    onProfileChange(() => this.refresh());
    this.refresh();
  }

  /* ---------------------------------------------------------------- 框架 */

  open(view, arg) {
    // 来源跳转的别名
    if (view === 'checkin' || view === 'daily' || view === 'achievements') {
      this.taskTab = view === 'achievements' ? 'achievements' : 'daily';
      view = 'tasks';
    }
    if (view === 'global') {
      this.close();
      this.actions.startGlobal();
      return;
    }
    this.view = view;
    this.arg = arg;
    $('modal').hidden = false;
    this.render();
    $('modal-body').scrollTop = 0;
  }

  close() {
    this.view = null;
    $('modal').hidden = true;
  }

  render() {
    if (!this.view) return;
    const [title, ...body] = this[`view_${this.view}`](this.arg);
    $('modal-title').textContent = title;
    const el = $('modal-body');
    const top = el.scrollTop;
    el.replaceChildren(...body.flat(Infinity).filter(Boolean));
    el.scrollTop = top;
  }

  // 档案变化：红点、账号名、当前弹窗
  refresh() {
    $('task-dot').hidden = !hasClaimable();
    $('account-label').textContent = state.ent.registered ? state.ent.nickname : '游客';
    // 正在输入的表单不重绘，免得把字清掉
    if (!['account', 'nature', 'private'].includes(this.view)) this.render();
    this.actions.changed();
  }

  async loadChampion() {
    try {
      const { champion } = await api('champion');
      const chip = $('champion-chip');
      chip.hidden = !champion;
      if (champion) chip.textContent = `👑 大漂流冠军：${champion.name}`;
    } catch {
      // 离线就不展示
    }
  }

  #say(result) {
    if (result?.text) this.actions.toast(result.overflow ? `♻️ ${result.text}` : `🎉 ${result.text}`);
    this.render();
  }

  async #run(task, success) {
    if (!net.online) {
      this.actions.toast('当前连不上联机服务器，稍后再试');
      return false;
    }
    try {
      const text = await task();
      this.actions.toast(success ?? text ?? '完成');
      this.render();
      return true;
    } catch (error) {
      this.actions.toast(error.message);
      return false;
    }
  }

  #button(label, onclick, cls = '', disabled = false) {
    return h(`button.mini-btn${cls ? `.${cls}` : ''}`, { onclick, disabled }, label);
  }

  #tickets() {
    return h('p.tickets', {}, `🎫 自选券 ${state.ent.vouchers}　♻️ 焕新券 ${state.progress.refreshTickets}　🎨 配色券 ${state.progress.colorTickets}`);
  }

  /* ---------------------------------------------------------------- 任务 / 签到 */

  view_tasks() {
    const tabs = h('div.seg', {}, [['daily', '签到·日常'], ['achievements', '成就']].map(([key, label]) =>
      h('button', { onclick: () => ((this.taskTab = key), this.render()), ariaPressed: String(this.taskTab === key) }, label)));
    const task = (t, claim) => h('div.task', {},
      h('div', {}, h('b', {}, t.label), h('small', {}, `${t.value}/${t.goal} · 奖励：${t.rewardText}`)),
      this.#button(t.claimed ? '已领' : '领取', () => this.#say(claim(t.id)), t.done && !t.claimed ? 'hot' : '', !t.done || t.claimed));

    const out = [tabs, this.#tickets()];
    if (state.ent.invitedBy && !state.progress.inviteGift) out.push(this.#button('🎀 领取受邀新人礼', () => this.#say(claimInviteGift()), 'hot'));
    if (state.progress.colorBox === 1) out.push(this.#button('🎁 开启集色礼盒', () => this.open('giftbox'), 'hot'));

    if (this.taskTab === 'daily') {
      const status = checkinStatus();
      const days = CHECKIN.map((ref, i) => {
        const done = i < (status.done ? status.next : status.streak);
        const today = !status.done && i === status.next - 1;
        return h(`div.day${done ? '.done' : ''}${today ? '.today' : ''}`, {}, h('small', {}, `第${i + 1}天`), swatchOf(ref), h('span', {}, labelOf(ref)));
      });
      out.push(
        h('h3', {}, '7 日连续签到(断签从头开始；已拥有的折成焕新券)'),
        h('div.days', {}, days),
        this.#button(status.done ? '今天已签到 ✓' : '签到领奖', () => this.#say(checkin()), status.done ? '' : 'hot', status.done),
        h('h3', {}, '每日任务(每天 0 点刷新)'),
        dailyList().map((t) => task({ ...t, rewardText: t.reward === 'color' ? '基础配色解锁券' : '随机配饰/拖尾' }, claimDaily)),
        h('p.note', {}, `基础配色已收集 ${colorCount()}/${colorCount() + lockedColors().length}，集齐开惊喜礼盒。纯自然观赛不计任务。`)
      );
    } else {
      out.push(achievementList().map((a) => task({ ...a, rewardText: labelOf(a.reward) }, claimAchievement)));
    }
    return ['🎁 任务与签到', out];
  }

  view_giftbox() {
    if (state.progress.colorBox !== 1) return ['🎁 集色礼盒', h('p', {}, '礼盒已经开过啦。')];
    return ['🎁 集色礼盒', h('div.center', {},
      h('div.gift', {}, '🎁'),
      h('p', {}, '11 款基础配色全部集齐！里面有 1 款你还没有的免费限定皮肤。'),
      this.#button('拆开礼盒', () => {
        const result = openColorBox();
        this.close();
        this.#say(result);
        if (result?.ref) this.open('collection');
      }, 'hot'))];
  }

  /* ---------------------------------------------------------------- 图鉴 */

  view_collection() {
    const groups = [['skin', '限定整套皮肤'], ['color', '基础配色'], ['acc', '头饰 · 眼部 · 配饰'], ['trail', '拖尾']];
    const refs = allRefs();
    const filters = h('div.seg', {}, [['all', '全部'], ['owned', '已拥有'], ['locked', '未解锁']].map(([key, label]) =>
      h('button', { onclick: () => ((this.filter = key), this.render()), ariaPressed: String(this.filter === key) }, label)));
    const card = (ref) => {
      const have = owns(ref);
      const source = sourceOf(ref);
      const paid = ref.startsWith('skin:') && PAID_SKINS.includes(parseRef(ref).id);
      const actions = [];
      if (have) actions.push(this.#button('穿戴', () => (this.actions.equip(ref), this.actions.toast(`已穿戴【${labelOf(ref)}】`))));
      else {
        actions.push(this.#button(paid ? '去兑换' : '去获取', () => this.open(source.go, ref)));
        if (ref.startsWith('color:') && state.progress.colorTickets > 0) actions.push(this.#button('用配色券', () => this.#say(useColorTicket(parseRef(ref).id)), 'hot'));
        if (exchangeable(ref) && state.progress.refreshTickets > 0) actions.push(this.#button('♻️焕新券', () => this.#say(useRefreshTicket(ref)), 'hot'));
      }
      return h(`div.card${have ? '.owned' : '.locked'}`, { title: source.hint },
        h('small.tag', {}, ref.startsWith('color:') && have ? '基础' : source.tag),
        swatchOf(ref), h('b', {}, labelOf(ref)), h('div.card-actions', {}, actions));
    };
    const out = [filters, this.#tickets()];
    for (const [kind, title] of groups) {
      const list = refs[kind].filter((ref) => this.filter === 'all' || (this.filter === 'owned') === owns(ref));
      if (!list.length) continue;
      out.push(h('h3', {}, `${title}(${refs[kind].filter(owns).length}/${refs[kind].length})`), h('div.cards', {}, list.map(card)));
    }
    return ['📖 我的收藏 / 图鉴', out];
  }

  /* ---------------------------------------------------------------- 商店 / 兑换 */

  view_shop(wanted) {
    const input = h('input', { placeholder: '输入卡密，如 ABCD-EFGH-JKLM', maxLength: 20, autocomplete: 'off' });
    const submit = this.#button('兑换', () => this.#run(() => redeem(input.value)), 'hot');
    const packs = Object.values(PACKS).map((p) => h('div.pack', {}, h('b', {}, p.label), h('strong', {}, p.price || '卡密'), h('small', {}, p.desc)));
    const pool = PAID_SKINS.map((id) => {
      const ref = `skin:${id}`;
      const have = owns(ref);
      return h(`div.card${have ? '.owned' : '.locked'}${wanted === ref ? '.wanted' : ''}`, {},
        h('small.tag', {}, sourceOf(ref).tag), swatchOf(ref), h('b', {}, labelOf(ref)),
        h('div.card-actions', {}, have
          ? this.#button('穿戴', () => this.actions.equip(ref))
          : this.#button('用 1 张券', () => this.#run(() => pickSkin(id), `已解锁【${labelOf(ref)}】`), state.ent.vouchers ? 'hot' : '', !state.ent.vouchers)));
    });
    return ['🎫 卡密兑换 · 限定皮肤自选', [
      this.#tickets(),
      h('p.note', {}, `单款基准价 ${SINGLE_PRICE}，不单独售卖；用卡密换自选券后任意挑选。卡密请向发行方购买。`),
      h('div.packs', {}, packs),
      h('div.form-row', {}, input, submit),
      !net.online && h('p.note.warn', {}, '当前连不上联机服务器，暂时无法兑换。'),
      !state.ent.registered && h('p.note', {}, '提示：游客的权益只绑在这台设备的浏览器上，建议先注册账号。'),
      h('h3', {}, '自选池(20 款)'),
      h('div.cards', {}, pool)
    ]];
  }

  /* ---------------------------------------------------------------- 账号 / 邀请 */

  view_account() {
    const { ent } = state;
    if (!ent.registered) {
      const name = h('input', { placeholder: '昵称(2~8 字)', maxLength: 8, autocomplete: 'username' });
      const pass = h('input', { placeholder: '密码(至少 4 位)', type: 'password', maxLength: 64, autocomplete: 'current-password' });
      const submit = (task, ok) => this.#run(async () => {
        await task(name.value, pass.value);
        // 邀请链接进来的，注册成功后自动填码
        if (this.invitePrefill && !state.ent.invitedBy) await useInviteCode(this.invitePrefill).catch((e) => this.actions.toast(e.message));
      }, ok);
      return ['👤 账号', [
        h('p', {}, '你现在是游客。注册只要昵称和密码，本机的皮肤、券和任务进度原样带走。'),
        this.invitePrefill && h('p.note', {}, `已带上好友邀请码 ${this.invitePrefill}，注册后可领新人礼。`),
        !net.online && h('p.note.warn', {}, '当前连不上联机服务器，暂时无法注册或登录。'),
        name, pass,
        h('div.form-row', {}, this.#button('注册(升级当前游客)', () => submit(register, '注册成功'), 'hot'), this.#button('已有账号，登录', () => submit(login, '欢迎回来'))),
        h('p.note', {}, '暂无找回密码功能，请记好。')
      ]];
    }
    const link = `${location.origin}${location.pathname}?invite=${ent.inviteCode}`;
    const code = h('input', { placeholder: '填写好友的邀请码', maxLength: 6, value: this.invitePrefill, autocomplete: 'off' });
    return ['👤 账号', [
      h('p', {}, `昵称：${ent.nickname}`),
      h('div.invite', {}, h('small', {}, '我的邀请码'), h('strong', {}, ent.inviteCode),
        this.#button('复制邀请链接', () => this.#copy(link), 'hot')),
      h('p', {}, `已邀请 ${ent.invites} 位好友注册`),
      h('div.task', {}, h('div', {}, h('b', {}, 'DIY 工坊「保存并出战」'), h('small', {}, `邀请 ${INVITE.diy} 位(或 DIY 卡密)`)), h('span', {}, canUseDiy() ? '✅' : '🔒')),
      h('div.task', {}, h('div', {}, h('b', {}, '青花瓷釉限定皮肤'), h('small', {}, `邀请 ${INVITE.porcelain} 位`)), h('span', {}, owns('skin:porcelain') ? '✅' : '🔒')),
      !ent.invitedBy && h('div.form-row', {}, code, this.#button('领新人礼', () => this.#run(() => useInviteCode(code.value), '邀请码已填写，去「任务·签到」领新人礼'))),
      h('div.form-row', {},
        this.#button('刷新邀请人数', () => this.#run(refreshSession, '已刷新')),
        this.#button('退出登录', () => this.#run(logout, '已退出，本机回到游客')))
    ]];
  }

  async #copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      this.actions.toast('链接已复制');
    } catch {
      prompt('长按复制链接', text);
    }
  }

  view_diy() {
    const input = h('input', { placeholder: '输入 DIY 专属卡密', maxLength: 20, autocomplete: 'off' });
    return ['🎨 解锁 DIY 出战', [
      h('p', {}, '捏鸭子和拍照预览人人免费。要让专属鸭下水比赛，满足任一条件即可：'),
      h('div.task', {}, h('div', {}, h('b', {}, `邀请 ${INVITE.diy} 位好友注册`), h('small', {}, `当前 ${state.ent.invites}/${INVITE.diy}`)), this.#button('去邀请', () => this.open('account'), 'hot')),
      h('div.form-row', {}, input, this.#button('兑换', () => this.#run(() => redeem(input.value)), 'hot'))
    ]];
  }

  view_help() {
    const item = (title, text) => h('div.help', {}, h('b', {}, title), h('p', {}, text));
    return ['? 玩法说明', [
      item('操控与技能', '左右转向，长按漂移蓄力松开喷射加速；吃道具箱丢墨汁遮挡对手，躲避河道触手陷阱。'),
      item('每日全球大漂流', '穿戴已解锁皮肤，全服不限人数真人同场竞速（无 AI 人机），完赛即领新配色，第 1 名赢限定自选券与冠军皇冠。'),
      item('好友私密房', '创建房间生成 6 位房间码，邀请好友自定义距离开黑。'),
      item('纯自然观赛', '零操作纯物理随机赛跑，支持自定义人数（2~500只）、米数与批量导入名单，适合群抽奖与整活。'),
      h('p.note', {}, '键盘：A/D 变道 · Shift+A/D 漂移 · 空格冲刺 · Q 震波 · E 道具')
    ]];
  }

  /* ---------------------------------------------------------------- 纯自然观赛配置 */

  view_nature() {
    const config = this.nature;
    const number = (key, min, max) => h('input', {
      type: 'number', min, max, value: config[key], inputMode: 'numeric',
      oninput: (e) => (config[key] = Number(e.target.value)),
      onchange: (e) => (e.target.value = config[key] = Math.min(max, Math.max(min, Math.round(config[key]) || min)))
    });
    const count = number('count', 2, DUCK_MAX);
    const distance = number('distance', 500, 10000);
    const presets = (input, key, values, unit) => h('div.seg', {}, values.map((v) =>
      h('button', { onclick: () => (input.value = config[key] = v) }, `${v}${unit}`)));
    const hint = h('p.note', {});
    const names = h('textarea', { rows: 4, value: config.names, placeholder: '一行一个名字(或用逗号分隔)，人数自动同步', spellcheck: false });
    const sync = () => {
      config.names = names.value;
      const list = parseNames(names.value);
      if (list.length >= 2) count.value = config.count = list.length;
      hint.textContent = !list.length ? '' : list.length < 2 ? '至少 2 个名字' : `已识别 ${list.length} 个名字，人数已同步；名字随机分给鸭子`;
    };
    names.addEventListener('input', sync);
    sync();
    return ['👀 纯自然观赛', [
      h('p.note', {}, '零操作、全员同一套随机规则，结果只看运气。'),
      h('h3', {}, '人数(2~500)'), presets(count, 'count', [50, 150, 300, 500], ' 只'), count,
      h('h3', {}, '距离(500~10000 米)'), presets(distance, 'distance', [1000, 3000, 6000], 'm'), distance,
      h('h3', {}, '批量导入名单(可选)'), names, hint,
      this.#button('开始观赛', () => {
        const list = parseNames(config.names);
        const n = list.length >= 2 ? list.length : Math.min(DUCK_MAX, Math.max(2, Math.round(config.count) || 2));
        this.close();
        this.actions.startNature({ count: n, distance: Math.min(10000, Math.max(500, Math.round(config.distance) || 3000)), names: list.length >= 2 ? list : [] });
      }, 'hot')
    ]];
  }

  /* ---------------------------------------------------------------- 好友房入口 */

  view_private() {
    const distance = h('select', {}, [1000, 2000, 3000, 4800, 6000].map((v) => h('option', { value: v, selected: v === 3000 }, `${v} 米`)));
    const max = h('select', {}, [4, 8, 20, 50, 100].map((v) => h('option', { value: v, selected: v === 8 }, `${v} 人`)));
    const code = h('input', { placeholder: '6 位房间码', maxLength: 6, inputMode: 'numeric', autocomplete: 'off' });
    return ['👫 好友私密房', [
      h('h3', {}, '创建房间'),
      h('div.form-row', {}, distance, max, this.#button('创建', () => this.actions.createRoom({ distance: Number(distance.value), max: Number(max.value) }), 'hot')),
      h('h3', {}, '加入房间'),
      h('div.form-row', {}, code, this.#button('加入', () => this.actions.joinRoom(code.value.trim()), 'hot'))
    ]];
  }

  /* ---------------------------------------------------------------- 热身水域面板 */

  // data: 服务器的 lobby 消息；handlers: { leave, ready(v), config({distance,max}), start }
  room({ kind, code, pid, data, handlers }) {
    const panel = $('room-panel');
    panel.hidden = false;
    const link = `${location.origin}${location.pathname}?${kind === 'private' ? `room=${code}` : 'join=global'}`;
    const copy = this.#button('📋 复制链接摇人', () => this.#copy(link), 'hot');
    const leave = this.#button('离开', handlers.leave);
    // 线上连接要一两秒：首个房间状态到达前只显示连接中
    if (!data) {
      panel.replaceChildren(
        h('h2', {}, kind === 'private' ? `👫 私密房 ${code}` : '🌍 每日全球大漂流'),
        h('p', {}, '正在进入房间…'),
        h('div.form-row', {}, leave)
      );
      return;
    }
    const n = data.n;

    if (kind === 'global') {
      const left = data.left;
      panel.replaceChildren(
        h('h2', {}, '🌍 热身水域 · 每日全球大漂流'),
        h('strong', {}, `已集结 ${n} 人`),
        h('p.count', {}, left === null || left === undefined ? '等待玩家加入…' : `${Math.ceil(left / 1000)} 秒后发车`),
        h('p.note', {}, `${data.distance} 米 · 全员真人，无人机`),
        h('div.form-row', {}, copy, leave)
      );
      return;
    }

    const players = data.players ?? [];
    const me = players.find((p) => p.pid === pid);
    const host = Boolean(me?.host);
    const pick = (values, value, suffix, key) => {
      const select = h('select', { disabled: !host }, [...new Set([...values, value])].sort((a, b) => a - b).map((v) => h('option', { value: v, selected: v === value }, `${v}${suffix}`)));
      select.addEventListener('change', () => handlers.config({ distance: data.distance, max: data.max, [key]: Number(select.value) }));
      return select;
    };
    // 房主正开着下拉框时不重绘，避免选项被关掉
    if (panel.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
    panel.replaceChildren(
      h('h2', {}, `👫 私密房 ${code}`),
      h('p', {}, `${n}/${data.max} 人`),
      h('div.form-row', {}, pick([1000, 2000, 3000, 4800, 6000], data.distance, ' 米', 'distance'), pick([4, 8, 20, 50, 100], data.max, ' 人', 'max')),
      h('ul.players', {}, players.slice(0, 30).map((p) => h('li', {}, swatchOf(`skin:${SKINS[p.skin] ? p.skin : 'classic'}`), h('span', {}, p.name), h('small', {}, p.host ? '房主' : p.ready ? '✅ 已准备' : '准备中')))),
      h('div.form-row', {},
        host
          ? this.#button('开始比赛', handlers.start, 'hot')
          : this.#button(me?.ready ? '取消准备' : '准备', () => handlers.ready(!me?.ready), 'hot'),
        copy, leave)
    );
  }

  hideRoom() {
    $('room-panel').hidden = true;
  }
}
