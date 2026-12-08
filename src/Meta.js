// 大厅的弹窗与面板：任务签到(含好友邀请)、图鉴、商店兑换、账号、排行榜、玩法说明、
// 各模式的开局配置(真人匹配 / 单机练习 / 好友房 / 纯自然)，以及联机热身水域面板。
import { SKINS, DUCK_MAX, CLASSIC } from './config.js';
import { PRACTICE } from './net/rank.js';
import {
  TRAILS, ACC_ICONS, PAID_SKINS, CHECKIN, INVITE, labelOf, parseRef, sourceOf, allRefs, exchangeable
} from './catalog.js';
import {
  state, owns, canUseDiy, onProfileChange, checkinStatus, checkin, dailyList, claimDaily, achievementList, claimAchievement,
  openColorBox, useColorTicket, useRefreshTicket, hasClaimable, colorCount, lockedColors
} from './profile.js';
import { net, api, connect, login, logout, setPassword, knownPassword, suggestPassword, redeem, pickSkin, bindInvite, refreshSession } from './net/api.js';
import { t } from './i18n/locales.ts';
import { RANKED, MILESTONES, HALL, TEMP_HOURS, DRIFT_REWARD, DRIFT_TIMES, dailyReward, nextOpening } from './net/rank.js';
import { NET } from './net/sim.js';
import { PRODUCTS, detectRegion, isPlaceholder } from './config/shop.ts';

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
const skinDot = (skin) => swatchOf(`skin:${SKINS[skin] ? skin : 'classic'}`);

const clampInt = (value, min, max, fallback) => Math.min(max, Math.max(min, Math.round(Number(value)) || fallback));
export const parseNames = (text) => text.split(/[\n,，、;；\t]+/).map((s) => s.trim().slice(0, 8)).filter(Boolean).slice(0, DUCK_MAX);

const MODE_NAMES = { classic: '经典竞速', brawl: '百鸭大乱斗' };
const PRIVATE_NOTE = '纯娱乐模式：不计任务与签到进度，不加排位分，不上榜。';
const TASK_RULES = `真人匹配任务进度 ×2。单机练习 ×1：漂移与道具照常累计，其余任务需赛程 ≥${PRACTICE.distance} 米且同场 ≥${PRACTICE.field} 只。好友私密房不计任务。`;
// 打开后不因档案变化重绘的视图(里面有正在输入的内容)
// 倒计时：时:分:秒
const clock = (ms) => {
  const s = Math.ceil(ms / 1000);
  const two = (n) => String(n).padStart(2, '0');
  return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
};
const FORM_VIEWS = ['account', 'nature', 'private', 'practice', 'shop', 'redeem', 'diy'];

export class Meta {
  // actions: toast, equip(ref), startDrift(), startMatch(mode), startPractice({mode,count,distance}),
  //          createRoom({distance,max}), joinRoom(code), startNature({count,distance,names}), changed()
  constructor(actions) {
    this.actions = actions;
    this.view = null;
    this.filter = 'all';
    this.taskTab = 'daily';
    this.boardTab = 'day';
    this.board = null;
    this.nature = { count: 80, distance: 3000, names: '' };
    this.practice = { mode: 'classic', count: CLASSIC.duckCount, distance: 3000 };
    this.room_ = { distance: 3000, max: 8 };
    this.invitePrefill = '';

    for (const button of document.querySelectorAll('[data-open]')) button.addEventListener('click', () => this.open(button.dataset.open));
    $('modal-close').addEventListener('click', () => this.close());
    $('modal-backdrop').addEventListener('click', () => this.close());
    addEventListener('keydown', (e) => e.key === 'Escape' && this.close());
    onProfileChange(() => this.refresh());
    this.refresh();
  }

  /* ---------------------------------------------------------------- 框架 */

  // 图鉴试穿：弹窗停靠到右侧，左边主舞台的鸭子换上这件(ref 为空则收起预览)
  #preview(ref, docked = Boolean(ref)) {
    this.previewing = ref;
    $('modal').classList.toggle('docked', docked);
    document.body.classList.toggle('codex-dock', docked);
    this.actions.preview(ref, docked);
  }

  open(view, arg) {
    if (view !== 'collection' && (this.previewing || $('modal').classList.contains('docked'))) this.#preview(null);
    // 来源跳转的别名
    const tab = { checkin: 'daily', daily: 'daily', achievements: 'achievements', invite: 'invite' }[view];
    if (tab) {
      this.taskTab = tab;
      view = 'tasks';
    }
    if (view === 'global') {
      this.close();
      this.actions.startDrift();
      return;
    }
    this.view = view;
    this.arg = arg;
    $('modal').hidden = false;
    this.render();
    $('modal-body').scrollTop = 0;
    if (view === 'leaderboard') this.#loadBoard();
  }

  close() {
    if (this.previewing || $('modal').classList.contains('docked')) this.#preview(null);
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
    $('account-label').textContent = `${state.ent.hall ? '🏅' : ''}${state.ent.nickname || t('游客')}`;
    // 填表中的页面不重画，免得清掉输入；还在等连接的名片除外
    const redraw = this.view === 'account' ? this.waiting && net.online : !FORM_VIEWS.includes(this.view) && !(this.view === 'tasks' && this.taskTab === 'invite');
    if (redraw) this.render();
    this.actions.changed();
  }

  async loadChampion() {
    try {
      const { champion } = await api('champion');
      const chip = $('champion-chip');
      chip.hidden = !champion;
      if (champion) chip.replaceChildren('👑 今日锦鲤冠军：', h('span', {}, champion.name), skinDot(champion.skin));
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

  #seg(options, current, pick) {
    return h('div.seg', {}, options.map(([key, label]) => h('button', { onclick: () => pick(key), ariaPressed: String(current === key) }, label)));
  }

  // 数字输入框 + 快捷预设，值写进 config[key]
  #number(config, key, min, max, presets, unit) {
    const input = h('input', {
      type: 'number', min, max, value: config[key], inputMode: 'numeric',
      oninput: (e) => (config[key] = Number(e.target.value)),
      onchange: (e) => (e.target.value = config[key] = clampInt(config[key], min, max, min))
    });
    const buttons = h('div.seg', {}, presets.map((v) => h('button', { onclick: () => (input.value = config[key] = v) }, `${v}${unit}`)));
    return { input, nodes: [buttons, input] };
  }

  #tickets() {
    return h('p.tickets', {}, `🎫 自选券 ${state.ent.vouchers}　♻️ 焕新券 ${state.progress.refreshTickets}　🎨 配色券 ${state.progress.colorTickets}`);
  }

  /* ---------------------------------------------------------------- 任务 / 签到 / 邀请 */

  view_tasks() {
    const tabs = this.#seg([['daily', '签到·日常'], ['achievements', '成就'], ['invite', '🎀 好友邀请']], this.taskTab, (key) => {
      this.taskTab = key;
      this.render();
    });
    if (this.taskTab === 'invite') return ['🎁 任务与签到', [tabs, this.#invitePanel()]];
    const task = (t, claim) => h('div.task', {},
      h('div', {}, h('b', {}, t.label), h('small', {}, `${t.value}/${t.goal} · 奖励：${t.rewardText}`)),
      this.#button(t.claimed ? '已领' : '领取', () => this.#say(claim(t.id)), t.done && !t.claimed ? 'hot' : '', !t.done || t.claimed));

    const out = [tabs, this.#tickets()];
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
        h('p.note', {}, `基础配色已收集 ${colorCount()}/${colorCount() + lockedColors().length}，集齐开惊喜礼盒。纯自然观赛不计任务。`),
        h('p.note', {}, TASK_RULES)
      );
    } else {
      out.push(achievementList().map((a) => task({ ...a, rewardText: labelOf(a.reward) }, claimAchievement)));
    }
    return ['🎁 任务与签到', out];
  }

  #invitePanel() {
    const { ent } = state;
    if (!net.online || !ent.inviteCode) return h('p.note.warn', {}, '当前连不上联机服务器，邀请码暂时不可用。');
    const link = `${location.origin}${location.pathname}?invite=${ent.inviteCode}`;
    const share = `来小黄鸭漂流赛和我比一场！填我的邀请码 ${ent.inviteCode} 立得潮流焕新券 +${INVITE.gift}：${link}`;
    const unlock = (title, need, ref, done) => h('div.task', {},
      h('div', {}, h('b', {}, title), h('small', {}, `邀请 ${need} 位 · ${Math.min(ent.invites, need)}/${need}`)),
      done && ref ? this.#button('穿戴', () => (this.actions.equip(ref), this.actions.toast(`已穿戴【${labelOf(ref)}】`))) : h('span', {}, done ? '✅' : '🔒'));
    const code = h('input', { placeholder: '输入好友邀请码', maxLength: 6, value: this.invitePrefill, autocomplete: 'off' });
    return [
      h('div.invite', {}, h('small', {}, '我的专属邀请码'), h('strong', {}, ent.inviteCode),
        this.#button('复制邀请文案+链接', () => this.#copy(share), 'hot')),
      h('p', {}, `已成功邀请 ${ent.invites} 位好友`),
      unlock('【邀请好友专属】双子星航鸭', INVITE.twinstar, 'skin:twinstar', owns('skin:twinstar')),
      unlock('DIY 工坊「保存并出战」', INVITE.diy, null, canUseDiy()),
      unlock('青花瓷釉限定皮肤', INVITE.porcelain, 'skin:porcelain', owns('skin:porcelain')),
      h('p.note', {}, `从第 2 位起，每新增 1 位好友再得潮流焕新券 +${INVITE.bonus}(奖励到第 ${INVITE.cap} 位为止)。`),
      h('h3', {}, '输入好友邀请码'),
      ent.invitedBy
        ? h('div.task', {}, h('b', {}, '✅ 已绑定好友邀请码'))
        : h('div.form-row', {}, code, this.#button('确认绑定', () => this.#run(async () => (await bindInvite(code.value)).join(' · ')), 'hot')),
      h('p.note', {}, `填写成功立得潮流焕新券 +${INVITE.gift}。每个账号终身只能填 1 次，不能填自己的，可以和好友互填。`),
      this.#button('刷新邀请人数', () => this.#run(refreshSession, '已刷新'))
    ];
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
    const filters = this.#seg([['all', '全部'], ['owned', '已拥有'], ['locked', '未解锁']], this.filter, (key) => {
      this.filter = key;
      this.render();
    });
    const card = (ref) => {
      const have = owns(ref);
      const source = sourceOf(ref);
      const paid = ref.startsWith('skin:') && PAID_SKINS.includes(parseRef(ref).id);
      const actions = [];
      if (have) actions.push(this.#button('穿戴', () => {
        // 真正换上之后就不再是预览了
        if (this.previewing) this.#preview(null, true);
        this.actions.equip(ref);
        this.actions.toast(`已穿戴【${labelOf(ref)}】`);
        this.render();
      }));
      else {
        actions.push(this.#button(paid ? '去兑换' : '去获取', () => this.open(source.go, ref)));
        if (ref.startsWith('color:') && state.progress.colorTickets > 0) actions.push(this.#button('用配色券', () => this.#say(useColorTicket(parseRef(ref).id)), 'hot'));
        if (exchangeable(ref) && state.progress.refreshTickets > 0) actions.push(this.#button('♻️焕新券', () => this.#say(useRefreshTicket(ref)), 'hot'));
      }
      const show = (e) => {
        if (e.target.closest('button')) return;
        this.#preview(ref);
        this.render();
      };
      return h(`div.card${have ? '.owned' : '.locked'}${this.previewing === ref ? '.previewing' : ''}`, {
        title: source.hint, tabIndex: 0, onclick: show,
        onkeydown: (e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), show(e))
      },
        h('small.tag', {}, ref.startsWith('color:') && have ? '基础' : source.tag),
        swatchOf(ref), h('b', {}, labelOf(ref)), h('div.card-actions', {}, actions));
    };
    const out = [filters, this.#tickets(), h('p.note', {}, '点任意卡片即可 3D 试穿，拖动左侧画面旋转查看。')];
    for (const [kind, title] of groups) {
      const list = refs[kind].filter((ref) => this.filter === 'all' || (this.filter === 'owned') === owns(ref));
      if (!list.length) continue;
      out.push(h('h3', {}, `${title}(${refs[kind].filter(owns).length}/${refs[kind].length})`), h('div.cards', {}, list.map(card)));
    }
    return ['📖 我的收藏 / 图鉴', out];
  }

  /* ---------------------------------------------------------------- 商店 / 兑换 */

  #redeemRow(placeholder, done) {
    const input = h('input', { placeholder, maxLength: 64, autocomplete: 'off', spellcheck: false });
    const button = this.#button('激活', async () => {
      if (button.disabled || !input.value.trim()) return;
      button.disabled = true; // 验证 Gumroad 要一两秒，别让人连点
      const ok = await this.#run(() => redeem(input.value));
      button.disabled = false;
      if (ok) done?.();
    }, 'hot');
    input.addEventListener('keydown', (e) => e.key === 'Enter' && button.click());
    return h('div.form-row.redeem', {}, input, button);
  }

  // 按地区只给出一个购买渠道
  #product(product, region) {
    const cn = region === 'cn' && !(isPlaceholder(product.mianbaoduo) && !isPlaceholder(product.gumroad));
    const url = cn ? product.mianbaoduo : product.gumroad;
    return h(`div.pack${product.featured ? '.featured' : ''}`, {},
      product.featured && h('small.badge', {}, '主推'),
      h('b', {}, product.title),
      h('strong', {}, cn ? product.cny : product.usd),
      h('small', {}, (!cn && product.gumroadDesc) || product.desc),
      this.#button(cn ? '前往面包多购买' : 'Buy on Gumroad', () => {
        if (isPlaceholder(url)) this.actions.toast('商品即将上架，敬请期待');
        else window.open(url, '_blank', 'noopener');
      }, 'hot'));
  }

  view_shop(wanted) {
    const region = detectRegion(net.country);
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
      this.#button('🔑 兑换激活码', () => this.open('redeem'), 'hot'),
      this.#tickets(),
      h('p.note', {}, '付款后拿到激活码，点上面的按钮兑换即可到账。'),
      h('div.packs', {}, PRODUCTS.map((p) => this.#product(p, region))),
      h('h3', {}, '自选池(20 款)'),
      h('div.cards', {}, pool),
      h('p.note.warn', {}, '建议在兑换皮肤前点击个人头像复制保存您的 UID 与密码，防止更换设备后资产丢失。')
    ]];
  }

  view_redeem() {
    return ['🔑 兑换激活码', [
      h('p.note', {}, '粘贴 Gumroad 收据里的 License Key，或站内兑换码。'),
      this.#redeemRow('粘贴激活码', () => this.open('shop')),
      !net.online && h('p.note.warn', {}, '当前连不上联机服务器，暂时无法兑换。'),
      h('p.note.warn', {}, '建议在兑换皮肤前点击个人头像复制保存您的 UID 与密码，防止更换设备后资产丢失。'),
      this.#button('返回商店', () => this.open('shop'))
    ]];
  }

  /* ---------------------------------------------------------------- 账号 */

  // 个人名片：UID、昵称、密码、换设备登录
  view_account() {
    const { ent } = state;
    const known = knownPassword();
    this.waiting = !net.online;
    if (this.waiting) {
      connect().then((ok) => !ok && this.actions.toast('连不上联机服务器(单机玩法照常)'));
      return ['👤 个人名片', [h('p.note.warn', {}, '正在连接账号服务器，连上后这里会自动显示。')]];
    }

    const name = h('input', { value: ent.nickname, maxLength: 8, autocomplete: 'off' });
    const pass = h('input', { placeholder: '密码(至少 4 位)', type: 'password', maxLength: 64, autocomplete: 'new-password' });
    const uid = h('input', { placeholder: '专属 UID(6 位数字)', maxLength: 6, inputMode: 'numeric', autocomplete: 'username' });
    const key = h('input', { placeholder: '账号密码', type: 'password', maxLength: 64, autocomplete: 'current-password' });

    return ['👤 个人名片', [
      h('div.uid-card', {},
        h('b.uid', {}, `UID: ${ent.uid}`),
        this.#button('📋 一键复制账号凭证', () => this.#copyCredential(), 'hot'),
        h('small', {}, ent.hasPassword ? '换设备时用 UID 和密码登录。' : '还没设密码：点复制时会自动生成一个。')),
      ent.hall && h('p', {}, h('span.hall', {}, '殿堂十强')),
      h('p', {}, `真人匹配总积分：${ent.total}`),

      h('h3', {}, '昵称(可以和别人重名)'),
      h('div.form-row', {}, name, this.#button('保存昵称', () => {
        if (!name.value.trim()) return this.actions.toast('昵称不能为空');
        this.actions.rename(name.value.trim());
        this.actions.toast('昵称已保存');
      })),

      h('h3', {}, ent.hasPassword ? '修改密码' : '设置密码'),
      known && h('p.note', {}, '本机已记住当前密码。'),
      h('div.form-row', {}, pass, this.#button('保存密码', () => this.#run(() => setPassword(pass.value), '密码已保存'))),

      h('h3', {}, '用已有账号登录'),
      uid, key,
      h('div.form-row', {}, this.#button('登录', () => this.#run(() => login(uid.value, key.value), '欢迎回来'))),
      h('p.note', {}, ent.hasPassword ? '切换后，当前账号请用它自己的 UID 和密码登回。' : '本机这个还没设密码的账号，券、皮肤和积分会并入登录的账号。'),

      h('div.form-row', {},
        this.#button('🎀 好友邀请', () => this.open('invite'), 'hot'),
        ent.hasPassword && this.#button('退出登录', () => this.#run(logout, '已退出，本机换了一个新账号')))
    ]];
  }

  // 网址 + UID + 密码。复制必须在点击的同一瞬间发起(iOS 限制)，所以新密码先在本地生成
  #copyCredential() {
    const known = knownPassword();
    if (!known && state.ent.hasPassword) return this.actions.toast('本机没有记住密码，请先在下面设一个新密码');
    const password = known || suggestPassword();
    const text = [
      `${t('游戏网址')}: ${location.origin}`,
      `${t('专属 UID')}: ${state.ent.uid}`,
      `${t('账号密码')}: ${password}`
    ].join('\n');
    const copied = this.#copy(text, '账号凭证已复制，请妥善保存');
    if (!known) this.#run(async () => { await setPassword(password); await copied; });
  }

  async #copy(text, done = '已复制') {
    try {
      await navigator.clipboard.writeText(text);
      this.actions.toast(done);
    } catch {
      prompt('长按复制', text);
    }
  }

  view_diy() {
    const region = detectRegion(net.country);
    return ['🎨 解锁 DIY 出战', [
      h('p', {}, '捏鸭子和拍照预览人人免费。要让专属鸭下水比赛，满足任一条件即可：'),
      this.#redeemRow('粘贴 DIY 解锁兑换码'),
      h('div.task', {}, h('div', {}, h('b', {}, `邀请 ${INVITE.diy} 位好友`), h('small', {}, `当前 ${state.ent.invites}/${INVITE.diy}`)), this.#button('去邀请', () => this.open('invite'), 'hot')),
      h('div.packs', {}, PRODUCTS.filter((p) => p.id === 'diy').map((p) => this.#product(p, region)))
    ]];
  }

  /* ---------------------------------------------------------------- 排行榜 */

  async #loadBoard() {
    this.board = null;
    this.render();
    try {
      this.board = await api('leaderboard');
    } catch (error) {
      this.board = { error: error.message };
    }
    if (this.view === 'leaderboard') this.render();
  }

  view_leaderboard() {
    const tabs = this.#seg([['day', '每日积分榜'], ['total', '总积分榜']], this.boardTab, (key) => {
      this.boardTab = key;
      this.render();
    });
    const data = this.board;
    const rows = data?.[this.boardTab];
    const first = dailyReward(1);
    const rules = this.boardTab === 'day'
      ? [
        h('p.note', {}, `每天 0 点(北京时间)重置，次日自动发奖：第 1 名 限定皮肤自选券 +${first.vouchers}、潮流焕新券 +${first.refresh}、烈焰王者皇冠、赤金流光与白银战翼(${TEMP_HOURS} 小时)`),
        h('p.note', {}, `第 2~10 名 潮流焕新券 +${dailyReward(2).refresh}、白银战翼(${TEMP_HOURS} 小时)；第 11~100 名 潮流焕新券 +${dailyReward(11).refresh}`)
      ]
      : [
        h('p.note', {}, `实时前 ${HALL} 名挂「殿堂十强」金色徽章。累计总积分永久解锁：`),
        h('div.milestones', {}, MILESTONES.map((m) => h(`div.task${owns(m.ref) ? '.done' : ''}`, {}, swatchOf(m.ref), h('div', {}, h('b', {}, labelOf(m.ref)), h('small', {}, `${m.points} 分`)), h('span', {}, owns(m.ref) ? '✅' : '🔒'))))
      ];
    let list;
    if (!data) list = h('p.note', {}, '加载中…');
    else if (data.error) list = h('p.note.warn', {}, data.error);
    else if (!rows.length) list = h('p.note', {}, '榜上还没有人，去打一局真人匹配吧。');
    else {
      list = h('ol.board', {}, rows.map((row, i) => h(`li${row.me ? '.me' : ''}`, {},
        h('b', {}, String(i + 1)), skinDot(row.skin), h('span', {}, row.name), row.hall && h('em.hall', {}, '殿堂十强'), h('strong', {}, String(row.points)))));
    }
    return ['🏆 积分排行榜(前 100)', [
      tabs,
      data?.mine && h('p.tickets', {}, `我的积分：今日 ${data.mine.day} · 累计 ${data.mine.total}`),
      rules,
      list
    ]];
  }

  /* ---------------------------------------------------------------- 玩法说明 */

  view_help() {
    const item = (title, ...text) => h('div.help', {}, h('b', {}, title), text.map((t) => h('p', {}, t)));
    const [t1, t2, t3, t4] = RANKED.tiers.map(([, m]) => m);
    return ['? 玩法说明', [
      item('双端操控',
        '电脑：A/D 转向 · Shift+A/D 漂移蓄力 · 空格冲刺 · Q 震波 · E 道具。',
        '手机：按住左/右半屏转向，或点左上角「体感」开启陀螺仪，倾斜手机转向。',
        '长按漂移蓄力，松开瞬间喷射加速；蓄得越久喷得越猛。'),
      item('技能、道具与河道机关',
        '主动技能：冲刺(短时爆发加速并撞开贴身对手)、震波(震开周围鸭子并打断其蓄力)。百鸭大乱斗中技能冷却快一倍以上。',
        '河道道具(撞道具箱获取)：🦑 整蛊墨汁弹(大面积泼墨遮挡对手视野，持续约 1.5 秒)、🌀 震荡冲击波(释放范围气浪弹开周围鸭子)、🛡️ 泡泡护盾(数秒内免疫道具、碰撞与触手)、⚡ 超级氮气(获得持续高速推进)、🧪 巨无霸冲撞(数秒内变大提速、撞飞沿途鸭子，且不怕道具和触手)、🧼 滑溜大肥皂(丢在身后，踩中者打滑减速)、🌩️ 呆萌电击(电麻身前最近的 3 只鸭子使其减速)、🔄 乾坤换位(和另一只鸭子互换位置)、💣 击鼓传花炸弹(粘到别人头上，碰到谁传给谁，到时引爆)、🧊 冰块冰壶(冻住周围鸭子使其失控滑行)、🐟 毒奶诱饵(招来触手抓向领头鸭)、🪝 顺风车抓钩(勾住前方鸭子把自己拽过去)。',
        '河道水怪：河道中会潜伏出现水怪触手，触碰会被重重向后甩飞(联机 18 米，单机练习 50~80 米)并大幅减速，注意提前转向躲避或开启护盾硬闯。'),
      item('真人匹配(手操排位)',
        `经典竞速 / 百鸭大乱斗分池匹配，固定 ${NET.matchDistance} 米，全员真人，满 ${NET.matchMin} 人开始倒计时。`,
        `有效独立玩家不足 ${RANKED.min} 人是热身友谊局，全员 0 分(同一网络或设备只算 1 人)。`,
        `人数系数：10~29 人 ×${t1}、30~59 人 ×${t2}、60~99 人 ×${t3}、100 人以上 ×${t4}。`,
        `仅完赛且没挂机的前 30% 得分：第 1 名 ${RANKED.first}、前 5% ${RANKED.places[0][1]}、前 15% ${RANKED.places[1][1]}、前 30% ${RANKED.places[2][1]}(再乘系数)，其余 0 分。`),
      item('每日全球大漂流(零操作)',
        `固定 ${NET.driftDistance} 米。小鸭穿着各自的皮肤顺水漂流，道具与技能冷却好立即自动释放；可随时切换镜头看自己或任意选手。`,
        `每天 ${DRIFT_TIMES.join(' 和 ')}(北京时间)开闸。点进大漂流即锁定当期报名，离开或关掉网页鸭子照常参赛。`,
        '开闸后进来可实时观战；赛果在下次进入大漂流时查看。',
        '同一设备每场只算一个名额，以最后一次报名的账号为准。',
        '参与奖：报名即可，结算后随机解锁 1 个基础配色(已集齐则潮流焕新券 +1)。',
        `名次奖按最终名次发放，不必在线。前 10%：另得潮流焕新券 +${DRIFT_REWARD.topRefresh} 和 1 款基础配饰。第 1 名：全球锦鲤皇冠 + 潮流焕新券 +${DRIFT_REWARD.championRefresh}，并在大厅展示。`,
        '以上三档奖励每人每天各一次。大漂流不计日常任务与成就。'),
      item('单机练习', '和 AI 鸭练手，经典竞速或大乱斗任选，人数与距离可自定义。超过 1 万米自动变为超长自然漂流。', TASK_RULES, '练习赛不结算排位分，也不进积分日榜和总榜。'),
      item('冲出护栏怎么办', '寻常蹭到护栏会弹回河道。漂移太猛或被撞飞会翻出护栏：落水后立刻复位回赛道继续比赛，速度会降一截。'),
      item('好友私密房', '创建房间生成 6 位房间码，自定义人数与距离，房主发车。', PRIVATE_NOTE),
      item('纯自然观赛', '零操作纯物理随机赛跑，支持自定义人数(2~500 只)、距离与批量导入名单，适合群抽奖。'),
      item('换装 / DIY 工坊', '换配色、整套皮肤、配饰与拖尾，或自己捏一只专属鸭。'),
      h('div.help.about-auth', {},
        h('b', {}, '关于与官方认证'),
        h('p', {}, '官方爱发电主页：', h('a', { href: 'https://ifdian.net/a/duckdrift', target: '_blank', rel: 'noopener noreferrer', 'data-no-i18n': '' }, 'https://ifdian.net/a/duckdrift'))
      )
    ]];
  }

  /* ---------------------------------------------------------------- 开局配置 */

  view_match() {
    const card = (mode, icon, text) => h('button.mode-card', { onclick: () => (this.close(), this.actions.startMatch(mode)) }, h('b', {}, `${icon} ${MODE_NAMES[mode]}`), h('small', {}, text));
    return ['⚔️ 真人匹配', [
      h('p.note', {}, `全员真人手操 · 固定 ${NET.matchDistance} 米 · 满 ${NET.matchMin} 人发车`),
      h('p.note.bonus', {}, '🔥 任务进度双倍：打 1 局顶 2 局'),
      card('classic', '🏁', '拼走线和漂移，道具适中'),
      card('brawl', '💥', '道具箱更密、冷却更快、互相弹开'),
      this.#button('🏆 查看排行榜', () => this.open('leaderboard'))
    ]];
  }

  view_practice() {
    const config = this.practice;
    const count = this.#number(config, 'count', 2, DUCK_MAX, [20, 50, 100], ' 只');
    const distance = this.#number(config, 'distance', 500, 100000, [1000, 3000, 5000], 'm');
    return ['🏁 单机练习', [
      this.#seg([['classic', '🏁 经典竞速'], ['brawl', '💥 百鸭大乱斗']], config.mode, (mode) => {
        config.mode = mode;
        this.render();
      }),
      h('h3', {}, '鸭子数量(2~500)'), count.nodes,
      h('h3', {}, '赛道距离(500~100000 米)'), distance.nodes,
      h('p.note', {}, '超过 10000 米为超长自然漂流：全员自动，可导播、快进。'),
      h('p.note', {}, TASK_RULES),
      h('p.note', {}, '练习赛不结算排位分，也不进积分日榜和总榜。'),
      this.#button('开始练习', () => {
        this.close();
        this.actions.startPractice({ mode: config.mode, count: clampInt(config.count, 2, DUCK_MAX, 20), distance: clampInt(config.distance, 500, 100000, 3000) });
      }, 'hot')
    ]];
  }

  view_nature() {
    const config = this.nature;
    const count = this.#number(config, 'count', 2, DUCK_MAX, [50, 150, 300, 500], ' 只');
    const distance = this.#number(config, 'distance', 500, 10000, [1000, 3000, 6000], 'm');
    const hint = h('p.note', {});
    const names = h('textarea', { rows: 4, value: config.names, placeholder: '一行一个名字(或用逗号分隔)，人数自动同步', spellcheck: false });
    const sync = () => {
      config.names = names.value;
      const list = parseNames(names.value);
      if (list.length >= 2) count.input.value = config.count = list.length;
      hint.textContent = !list.length ? '' : list.length < 2 ? '至少 2 个名字' : `已识别 ${list.length} 个名字，人数已同步；名字随机分给鸭子`;
    };
    names.addEventListener('input', sync);
    sync();
    return ['👀 纯自然观赛', [
      h('p.note', {}, '零操作、全员同一套随机规则，结果只看运气。'),
      h('h3', {}, '人数(2~500)'), count.nodes,
      h('h3', {}, '距离(500~10000 米)'), distance.nodes,
      h('h3', {}, '批量导入名单(可选)'), names, hint,
      this.#button('开始观赛', () => {
        const list = parseNames(config.names);
        const n = list.length >= 2 ? list.length : clampInt(config.count, 2, DUCK_MAX, 2);
        this.close();
        this.actions.startNature({ count: n, distance: clampInt(config.distance, 500, 10000, 3000), names: list.length >= 2 ? list : [] });
      }, 'hot')
    ]];
  }

  view_private() {
    const config = this.room_;
    const distance = this.#number(config, 'distance', 500, 10000, [1000, 3000, 4800], 'm');
    const max = this.#number(config, 'max', 2, 100, [4, 8, 20, 50], ' 人');
    const code = h('input', { placeholder: '6 位房间码', maxLength: 6, inputMode: 'numeric', autocomplete: 'off' });
    return ['👫 好友私密房', [
      h('p.note', {}, PRIVATE_NOTE),
      h('h3', {}, '距离(500~10000 米)'), distance.nodes,
      h('h3', {}, '人数上限(2~100)'), max.nodes,
      this.#button('创建房间', () => this.actions.createRoom({ distance: clampInt(config.distance, 500, 10000, 3000), max: clampInt(config.max, 2, 100, 8) }), 'hot'),
      h('h3', {}, '加入房间'),
      h('div.form-row', {}, code, this.#button('加入', () => this.actions.joinRoom(code.value.trim()), 'hot'))
    ]];
  }

  /* ---------------------------------------------------------------- 热身水域面板 */

  // 大漂流报名面板：drift 是上一场赛果 { last, mine }
  #driftPanel(title, data, drift, copy, leave) {
    const hour = (at) => `${String(new Date(at + 8 * 3600e3).getUTCHours()).padStart(2, '0')}:00`;
    const { last, mine } = drift ?? {};
    return [
      h('h2', {}, title),
      h('strong', {}, '✅ 已成功报名本期漂流！'),
      h('p.count', {}, `距开闸 ${clock(data.left ?? 0)}`),
      h('p.note', {}, `可随时离开去玩其他模式，${hour(nextOpening())}(北京时间)开闸后回来观看你的鸭子冲刺`),
      h('p.note', {}, `已报名 ${data.n} 人 · ${data.distance} 米零操作漂流`),
      last && h('p.note', {}, mine
        ? `上一场 ${hour(last.at)}：你的鸭子第 ${mine.rank} / ${last.total} 名`
        : `上一场 ${hour(last.at)}：共 ${last.total} 只鸭`),
      last && h('p.note', { 'data-no-i18n': '' }, last.board.slice(0, 3).map((name, i) => `${['🥇', '🥈', '🥉'][i]} ${name}`).join('  ')),
      h('div.form-row', {}, copy, leave)
    ].filter(Boolean);
  }

  // data: 服务器的 lobby 消息；handlers: { leave, ready(v), config({distance,max}), start }
  room({ mode, code, pid, data, drift, handlers }) {
    const panel = $('room-panel');
    panel.hidden = false;
    const isPrivate = mode === 'private';
    const title = isPrivate ? `👫 私密房 ${code}` : mode === 'drift' ? '🌍 每日全球大漂流' : `⚔️ 真人匹配 · ${MODE_NAMES[mode]}`;
    const link = `${location.origin}${location.pathname}?${isPrivate ? `room=${code}` : `join=${mode}`}`;
    const copy = this.#button('📋 复制链接摇人', () => this.#copy(link), 'hot');
    const leave = this.#button('离开', handlers.leave);
    // 线上连接要一两秒：首个房间状态到达前只显示连接中
    if (!data) {
      panel.replaceChildren(h('h2', {}, title), h('p', {}, '正在进入房间…'), h('div.form-row', {}, leave));
      return;
    }

    if (mode === 'drift') {
      panel.replaceChildren(...this.#driftPanel(title, data, drift, copy, leave));
      return;
    }

    if (!isPrivate) {
      const left = data.left;
      panel.replaceChildren(...[
        h('h2', {}, title),
        h('strong', {}, `已集结 ${data.n} 人`),
        h('p.count', {}, left === null || left === undefined
          ? `等待玩家加入，还差 ${Math.max(1, NET.matchMin - data.n)} 人开始倒计时`
          : `${Math.ceil(left / 1000)} 秒后发车`),
        h('p.note', {}, `${data.distance} 米 · 手操排位 · 满 ${RANKED.min} 位独立玩家计分`),
        h('div.form-row', {}, copy, leave)
      ]);
      return;
    }

    const players = data.players ?? [];
    const me = players.find((p) => p.pid === pid);
    const host = Boolean(me?.host);
    // 房主正在输入时不重绘
    if (panel.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    const field = (key, min, max, unit) => {
      const input = h('input', { type: 'number', min, max, value: data[key], disabled: !host, inputMode: 'numeric' });
      input.addEventListener('change', () => handlers.config({ distance: data.distance, max: data.max, [key]: clampInt(input.value, min, max, data[key]) }));
      return h('label', {}, input, unit);
    };
    panel.replaceChildren(
      h('h2', {}, title),
      h('p', {}, `${data.n}/${data.max} 人`),
      h('div.form-row.room-config', {}, field('distance', 500, 10000, '米'), field('max', 2, 100, '人')),
      h('ul.players', {}, players.slice(0, 30).map((p) => h('li', {}, skinDot(p.skin), h('span', {}, p.name), h('small', {}, p.host ? '房主' : p.ready ? '✅ 已准备' : '准备中')))),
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
