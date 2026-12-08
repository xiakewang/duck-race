// 中英双语。中文原文即键名(源码里照常写中文)，英文集中在这里；{0} {1} 是参数占位。
// 页面文字由 dom.js 统一翻译；画在画布上的文字(昵称牌、气泡、河道标牌)调用 t()。
// ★ 新增中文界面文案时在这里补一条英文。
export type Lang = 'zh' | 'en';

const KEY = 'duck-lang';

function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // 隐私模式：按浏览器语言
  }
  return typeof navigator === 'undefined' || /^zh/i.test(navigator.language ?? 'zh') ? 'zh' : 'en';
}

export const lang: Lang = detect();

export function toggleLang(): void {
  try {
    localStorage.setItem(KEY, lang === 'zh' ? 'en' : 'zh');
  } catch {
    return;
  }
  location.reload();
}

export const EN: Record<string, string> = {
  /* ---- 出界落水 / 图鉴试穿 / 任务结算 ---- */
  '💦 落水了！回到赛道': '💦 Splash! Back on course',
  '图鉴预览中：{0}（未拥有）': 'Previewing: {0} (not owned)', '图鉴预览中：{0}（已拥有）': 'Previewing: {0} (owned)',
  '点任意卡片即可 3D 试穿，拖动左侧画面旋转查看。': 'Tap any card to try it on in 3D; drag the left view to rotate.',
  '🔥 任务进度双倍：打 1 局顶 2 局': '🔥 Double task progress: 1 race counts as 2',
  '练习赛不结算排位分，也不进积分日榜和总榜。': 'Practice awards no ranked points and never appears on leaderboards.',
  '真人匹配任务进度 ×2。单机练习 ×1：漂移与道具照常累计，其余任务需赛程 ≥{0} 米且同场 ≥{1} 只。好友私密房不计任务。': 'Matches give ×2 task progress. Practice gives ×1: drifts and items always count; other tasks need {0}+ m and {1}+ ducks. Private rooms give none.',
  '纯娱乐模式：不计任务与签到进度，不加排位分，不上榜。': 'Just for fun: no task progress, no ranked points, no leaderboards.',
  '创建房间生成 6 位房间码，自定义人数与距离，房主发车。': 'Create a room to get a 6-digit code, set player count and distance; the host starts.',
  '拿一次前 5 名': 'Place top 5 once',
  '冲出护栏怎么办': 'Over the rail?',
  '寻常蹭到护栏会弹回河道。漂移太猛或被撞飞会翻出护栏：落水后立刻复位回赛道继续比赛，速度会降一截。': 'Light bumps on the rail bounce you back. Hard drifts and knocks throw you over it: you splash down and respawn on the track right away, a bit slower.',
  /* ---- 资产 ---- */
  '彩虹泡泡': 'Rainbow Bubbles', '烈焰火星': 'Ember Sparks', '金元宝': 'Gold Ingots', '荧光代码雨': 'Code Rain', '暗黑烟雾': 'Dark Smoke',
  '锦鲤七彩流光': 'Koi Prism', '星尘航迹': 'Stardust Wake', '赤金流光': 'Crimson Gold',
  '磨砂果冻': 'Frosted Jelly', '搪胶电镀': 'Glossy Vinyl', '镭射极光': 'Holo Aurora', '奶油哑光': 'Cream Matte', '二次元漫画': 'Toon', '毛绒公仔': 'Plush', '液态水银': 'Liquid Chrome',
  '经典黄': 'Classic Yellow', '草莓粉': 'Strawberry Pink', '海盐蓝': 'Sea Salt Blue', '电镀金': 'Plated Gold', '哑光黑纹': 'Matte Black', '薄荷苏打': 'Mint Soda', '香芋奶紫': 'Taro Purple', '蜜桃橘': 'Peach', '熔岩红': 'Lava Red', '冰川白': 'Glacier White', '赛博霓虹粉': 'Neon Pink',
  '星河宇宙鸭': 'Galaxy Duck', '赛博机甲鸭': 'Cyber Mecha', '熔岩霸王鸭': 'Magma King', '幽灵果冻鸭': 'Jelly Ghost', '招财锦鲤鸭': 'Lucky Koi', '热血草帽鸭': 'Straw Hat Duck', '疾风忍鸭': 'Ninja Duck', '我的专属鸭': 'My Custom Duck', '燃金爆发鸭': 'Golden Burst', '市松剑客鸭': 'Checker Swordsman', '紫绿机甲鸭': 'Violet Mecha', '黑金巴洛克鸭': 'Baroque Noir', '敦煌飞天鸭': 'Dunhuang Apsara', '星月梵高鸭': 'Starry Night', '极光人鱼鸭': 'Aurora Mermaid', '浮世绘浪花鸭': 'Ukiyo-e Wave', '江南水墨鸭': 'Ink Wash', '彩绘玻璃鸭': 'Stained Glass', '迪斯科镜球鸭': 'Disco Ball', '太空宇航鸭': 'Astronaut', '金箔琥珀鸭': 'Gilded Amber', '金箍行者鸭': 'Monkey Pilgrim', '古宅贴符鸭': 'Talisman Duck', '红金动力鸭': 'Power Armor', '魔法学徒鸭': 'Wizard Apprentice', '暗夜骑士鸭': 'Night Knight', '矩阵特工鸭': 'Matrix Agent', '深海船长鸭': 'Deep Sea Captain', '核能巨兽鸭': 'Atomic Beast', '青花瓷釉': 'Blue Porcelain', '暗夜恶魔': 'Night Demon', '圣光天使': 'Holy Angel', '草莓奶昔': 'Strawberry Shake', '海盐苏打': 'Sea Salt Soda', '双子星航鸭': 'Gemini Voyager', '黄金圣斗鸭': 'Golden Paladin',
  '巨无霸冲撞': 'Giant Smash', '整蛊墨汁弹': 'Ink Bomb', '泡泡护盾': 'Bubble Shield', '滑溜大肥皂': 'Slippery Soap', '震荡冲击波': 'Shockwave', '超级氮气': 'Super Nitro', '呆萌电击': 'Zap', '乾坤换位': 'Swap', '击鼓传花炸弹': 'Hot Potato Bomb', '冰块冰壶': 'Freeze', '毒奶诱饵': 'Jinx Bait', '顺风车抓钩': 'Grapple Hook',
  '牛仔帽': 'Cowboy Hat', '小皇冠': 'Tiara', '荷叶帽': 'Lily Pad Hat', '恶魔角': 'Devil Horns', '天使光环': 'Halo', '墨镜': 'Sunglasses', '像素墨镜': 'Pixel Shades', '大金链子': 'Gold Chain', '救生圈': 'Swim Ring', '竹蜻蜓': 'Propeller', '潜水护目镜': 'Dive Goggles', '头顶咸鱼': 'Salted Fish', '电竞耳机': 'Gaming Headset', '发芽小草': 'Sprout', '大厨高帽': 'Chef Hat', '全球锦鲤皇冠': 'Global Lucky Crown', '烈焰王者皇冠': 'Flame King Crown', '战神头盔': 'War Helm', '白银战翼': 'Silver Wings',
  '标准鸭': 'Classic', '哭哭鸭': 'Teary', '斗鸡眼': 'Cross-eyed', '歪嘴鸭': 'Smirk',
  '我': 'Me', '我的CP': 'My Duo', '无名鸭': 'Duck',

  /* ---- 任务与来源 ---- */
  '完成 1 局比赛': 'Finish 1 race', '触发 10 次漂移加速': 'Trigger 10 drift boosts', '使用 3 次道具': 'Use 3 items', '拿一次前 5 名(4 只以上同场)': 'Place top 5 once (4+ ducks)', '首次完赛': 'First finish', '累计漂移加速 15 次': '15 drift boosts', '累计完赛 5 局': 'Finish 5 races', '单局获得前 3 名': 'Place top 3', '被墨汁/触手命中仍完赛': 'Finish despite ink or tentacle', '拿下 1 次第一名': 'Win a race', '被深渊触手卷走 3 次': 'Get grabbed by tentacles 3 times', '累计漂移加速 50 次': '50 drift boosts', '累计使用道具 30 次': 'Use 30 items', '累计完赛 10 局': 'Finish 10 races', '累计 5 次前 3 名': 'Top 3 five times', '累计完赛 15 局': 'Finish 15 races', '累计使用道具 60 次': 'Use 60 items', '累计漂移加速 100 次': '100 drift boosts',
  '锦鲤冠军': 'Drift Champ', '每日全球大漂流第 1 名': '1st place in the Daily Global Drift', '日榜第1': 'Daily #1', '每日积分榜第 1 名，次日发放，限时 24 小时': 'Daily board #1, granted next day for 24 hours', '日榜前10': 'Daily Top 10', '每日积分榜前 10 名(含第 1 名)，次日发放，限时 24 小时': 'Daily board top 10 (including #1), granted next day for 24 hours', '总分{0}': '{0} pts', '真人匹配总积分达到 {0} 永久解锁': 'Reach {0} total ranked points (permanent)', '邀请好友专属': 'Invite reward', '邀请 {0} 位好友填写你的邀请码': '{0} friend enters your invite code', '邀请解锁': 'Invite', '邀请 {0} 位好友，或输入 DIY 专属卡密': 'Invite {0} friends or redeem a DIY code', '累计邀请 {0} 位好友注册': 'Invite {0} friends', 'CP限定': 'Duo', '自选限定': 'Premium', '用限定皮肤自选券解锁(卡密兑换)': 'Unlock with a skin voucher (redeem code)', '7日签到': '7-day', '连续签到第 {0} 天': 'Day {0} check-in streak', '成就免费': 'Achievement', '集色礼盒': 'Color Box', '集齐全部基础颜色后开礼盒随机获得': 'From the gift box after collecting all basic colors', '配色券': 'Color Ticket', '日常任务配色券 / 大漂流参与奖': 'Daily color ticket / Global Drift reward', '日常任务': 'Daily', '每日任务随机掉落': 'Random drop from daily tasks',

  /* ---- 比赛播报 ---- */
  '🌊 警告：开闸泄洪，全员贴地飞行！': '🌊 Flood gates open — hold on!', '🐙 警告：河怪暴走，全员保命！': '🐙 River monsters are raging!', '🪵 警告：前方出现水上旋转滚木阵！': '🪵 Spinning logs ahead!',
  '设备不支持体感': 'Motion controls not supported', '未授权体感，已切换触屏': 'Motion permission denied — switched to touch', '体感授权失败，已切换触屏': 'Motion permission failed — switched to touch', '未检测到陀螺仪，已切换触屏': 'No gyroscope — switched to touch',
  '鸭子下水中…': 'Ducks hitting the water…', '鸭子模型加载失败：{0}': 'Failed to load duck models: {0}', '搭建河道…': 'Building the river…', '出发！': 'Go!', '加载出错了': 'Loading failed', 'WebGL 初始化失败：{0}。请换用 Safari / Chrome 最新版，或关闭省电模式后重试': 'WebGL failed: {0}. Try the latest Safari / Chrome or turn off low-power mode',
  'DIY 专属鸭出战需先解锁，本局换回基础配色': 'Custom duck is locked for racing — using a basic color', '涡轮冲刺！': 'Turbo!', '震开 {0} 只鸭！': 'Blasted {0} ducks!', '周围没有鸭': 'No ducks nearby', '全局音效：静音': 'Sound off', '全局音效：开启': 'Sound on', '体感': 'Tilt', '触屏': 'Touch', '体感转向：左右倾斜手机': 'Tilt your phone to steer', '触屏转向：长按左/右半屏': 'Hold the left/right half to steer', '连不上联机服务器(单机玩法照常)': 'Server unreachable (offline modes still work)', '房间码是 6 位数字': 'Room codes are 6 digits',
  '🦑 被墨汁糊脸啦！': '🦑 Inked!', '本局积分 +{0} · 有效玩家 {1} 人(系数 ×{2})': '+{0} points · {1} valid players (×{2})', '热身友谊局：有效独立玩家 {0}/{1}，本局不计积分': 'Warm-up match: {0}/{1} unique players, no points', '今天的大漂流奖励已经领过啦': 'Today’s drift rewards already claimed', '今日全球漂流排行榜': 'Global Drift Results', '真人匹配排行': 'Match Results', '好友房排行': 'Room Results', '比赛刚刚发车，请再试一次': 'The race just started, try again',
  '💦 震飞 {0} 只鸭！': '💦 Blasted {0} ducks!', '🔁 {0} 已被新道具替换': '🔁 {0} replaced by a new item', '🦑 墨汁命中 {0} 只鸭！': '🦑 Inked {0} ducks!', '🦑 {0} 墨汁炸场，糊了你的脸！': '🦑 {0} inked you!', '附近没有目标…': 'No target nearby…', '🌀 震飞 {0} 只鸭！': '🌀 Blasted {0} ducks!', '🌀 周围没有鸭': '🌀 No ducks nearby',
  '💣 炸弹粘到你头上了！快撞别的鸭子传出去！': '💣 Bomb on you! Bump a duck to pass it!', '💣 炸弹粘到 {0} 头上！': '💣 Bomb stuck on {0}!', '💣 炸弹传给你了！': '💣 You got the bomb!', '💣 {0} 把炸弹传染给你了！': '💣 {0} passed you the bomb!', '💣 炸弹传出去啦！': '💣 Bomb passed on!', '💣 {0} 头顶炸弹引爆，炸飞了周围 {1} 只鸭子！': '💣 {0}’s bomb blew away {1} ducks!',
  '🧊 冻住 {0} 只鸭！': '🧊 Froze {0} ducks!', '🧊 周围没有鸭': '🧊 No ducks nearby', '🧊 你被冻成冰壶了！': '🧊 You are frozen!', '🐟 你被毒奶盯上了！触手要来了！': '🐟 Jinxed! A tentacle is coming!', '🐟 诱饵已投给 {0}！': '🐟 Bait sent to {0}!', '🪝 勾住 {0}，顺风车起飞！': '🪝 Hooked {0} — slingshot!', '🪝 被抓钩拽住，减速！': '🪝 Hooked! Slowed down!', '{0}：前方没有目标…': '{0}: no target ahead…',
  '🎳 {0} 巨鸭保龄球连撞 {1} 只！': '🎳 {0} bowled over {1} ducks!', '⚔️ 【{0}】一雪前耻，把宿敌【{1}】狠狠收拾了！': '⚔️ {0} got revenge on {1}!', '🤸 完美落地！加速喷射': '🤸 Perfect landing! Boost!', '💦 歪了！冲出边缘落水': '💦 Bad landing!', '最后 300 米！冲刺！': 'Last 300 m! Sprint!', '被电麻了！': 'Zapped!', '💜 紫金爆发！': '💜 Max boost!', '💜 紫火喷射！': '💜 Purple boost!', '🩵 青火小喷！': '🩵 Mini boost!', '撞墙！漂移蓄力清零': 'Hit the wall — drift charge lost',
  '🔄 {0} 与第 {1} 名 {2} 互换位置！': '🔄 {0} swapped with #{1} {2}!', '🔄 乾坤换位！': '🔄 Swap!', '🔄 {0} 盯上你了！': '🔄 {0} is after you!', '现在没有可换的目标': 'Nobody to swap with', '⚠️ 水怪出没！快躲开！': '⚠️ Monster ahead! Dodge!', '被水怪抓住啦！': 'Grabbed by the monster!', '🍉 触手一锅端，一次性甩飞了 {0} 只鸭子！': '🍉 A tentacle flung {0} ducks at once!', '🐙 你被深渊触手卷走，凌空飞鸭！': '🐙 A tentacle sent you flying!', '🍉 {0} 被深渊触手卷走，当场表演凌空飞鸭！': '🍉 {0} got flung by a tentacle!', '【天选大冤种】{0} 发动乾坤换位，从第 {1} 名反向逆袭至第 {2} 名！': 'Oops! {0} swapped from #{1} to #{2}!', '🔥宿敌': '🔥Rival', '📸 照片已保存': '📸 Photo saved', '回大厅打开「图鉴」查看配色收集': 'Open the Dex in the lobby to see your colors', '🎬 导演控制台已开启': '🎬 Director console on', '背景音乐：关闭': 'Music off', '背景音乐：开启': 'Music on', '实际快进 {0}x · 鸭 {1} · 河道分段 {2} 块 · 赛程 {3} m': 'Speed {0}x · ducks {1} · chunks {2} · {3} m',
  '半 程': 'HALFWAY', '最后 300 米': 'LAST 300 m',

  /* ---- 大厅与弹窗 ---- */
  '经典竞速': 'Classic', '百鸭大乱斗': 'Duck Brawl', '游客': 'Guest', '👑 今日锦鲤冠军：': '👑 Today’s Champion: ', '当前连不上联机服务器，稍后再试': 'Server unreachable, try later', '完成': 'Done',
  '🎫 自选券 {0}　♻️ 焕新券 {1}　🎨 配色券 {2}': '🎫 Vouchers {0}　♻️ Refresh {1}　🎨 Color {2}', '签到·日常': 'Check-in', '成就': 'Achievements', '🎀 好友邀请': '🎀 Invite', '🎁 任务与签到': '🎁 Tasks & Check-in', '{0}/{1} · 奖励：{2}': '{0}/{1} · Reward: {2}', '已领': 'Claimed', '领取': 'Claim', '🎁 开启集色礼盒': '🎁 Open Color Box', '第{0}天': 'Day {0}', '7 日连续签到(断签从头开始；已拥有的折成焕新券)': '7-day streak (restarts if missed; duplicates become Refresh tickets)', '今天已签到 ✓': 'Checked in ✓', '签到领奖': 'Check in', '每日任务(每天 0 点刷新)': 'Daily tasks (reset at midnight)', '基础配色解锁券': 'Color ticket', '随机配饰/拖尾': 'Random accessory/trail', '基础配色已收集 {0}/{1}，集齐开惊喜礼盒。纯自然观赛不计任务。': 'Colors {0}/{1}. Collect all for a gift box. Spectator races don’t count.',
  '当前连不上联机服务器，邀请码暂时不可用。': 'Server unreachable — invite code unavailable.', '来小黄鸭漂流赛和我比一场！填我的邀请码 {0} 立得潮流焕新券 +{1}：{2}': 'Race me in Duck Drift! Enter my code {0} for +{1} Refresh tickets: {2}', '邀请 {0} 位 · {1}/{2}': 'Invite {0} · {1}/{2}', '穿戴': 'Wear', '已穿戴【{0}】': 'Wearing {0}', '输入好友邀请码': 'Enter a friend’s code', '我的专属邀请码': 'My invite code', '复制邀请文案+链接': 'Copy invite + link', '已成功邀请 {0} 位好友': 'Friends invited: {0}', '【邀请好友专属】双子星航鸭': 'Invite reward: Gemini Voyager', 'DIY 工坊「保存并出战」': 'Workshop “Save & Race”', '青花瓷釉限定皮肤': 'Blue Porcelain skin', '从第 2 位起，每新增 1 位好友再得潮流焕新券 +{0}(奖励到第 {1} 位为止)。': 'From the 2nd friend on, +{0} Refresh ticket each (up to friend #{1}).', '✅ 已绑定好友邀请码': '✅ Friend code linked', '确认绑定': 'Link', '填写成功立得潮流焕新券 +{0}。每个账号终身只能填 1 次，不能填自己的，可以和好友互填。': 'Get +{0} Refresh tickets. Once per account, not your own code; friends may swap codes.', '刷新邀请人数': 'Refresh count', '已刷新': 'Refreshed',
  '🎁 集色礼盒': '🎁 Color Box', '礼盒已经开过啦。': 'Already opened.', '11 款基础配色全部集齐！里面有 1 款你还没有的免费限定皮肤。': 'All 11 colors collected! Inside is a free skin you don’t own.', '拆开礼盒': 'Open it',
  '限定整套皮肤': 'Full skins', '基础配色': 'Basic colors', '头饰 · 眼部 · 配饰': 'Hats · Eyewear · Accessories', '全部': 'All', '已拥有': 'Owned', '未解锁': 'Locked', '去兑换': 'Redeem', '去获取': 'How to get', '用配色券': 'Use color ticket', '♻️焕新券': '♻️ Refresh', '基础': 'Basic', '📖 我的收藏 / 图鉴': '📖 Collection', '{0}({1}/{2})': '{0} ({1}/{2})',
  '激活': 'Activate', '主推': 'BEST', '前往面包多购买': 'Buy on Mianbaoduo', '商品即将上架，敬请期待': 'Coming soon', '用 1 张券': 'Use 1 voucher', '已解锁【{0}】': 'Unlocked {0}', '🎫 卡密兑换 · 限定皮肤自选': '🎫 Redeem · Premium Skins', '粘贴兑换码，如 ABCD-EFGH-JKLM': 'Paste code, e.g. ABCD-EFGH-JKLM', '当前连不上联机服务器，暂时无法兑换。': 'Server unreachable — can’t redeem now.', '付款后拿到兑换码，粘贴到上面的输入框即可到账。': 'After payment, paste your code in the box above.', '提示：游客的权益只绑在这台设备的浏览器上，建议先注册账号。': 'Guest items live only in this browser — consider registering.', '自选池(20 款)': 'Premium pool (20)',
  '豪华买 5 送 1 包': 'Deluxe 5+1 Pack', '得 6 张限定皮肤自选券': '6 skin vouchers', '基础 3 款自选包': 'Starter 3 Pack', '得 3 张限定皮肤自选券': '3 skin vouchers', '情侣 CP 双人包': 'Duo Pack', '直接解锁 暗夜恶魔 + 圣光天使': 'Unlocks Night Demon + Holy Angel', 'DIY 工坊解锁卡密': 'Workshop Unlock', '解锁 DIY「保存并出战」': 'Unlocks “Save & Race”',
  '👤 个人名片': '👤 Profile', '正在连接账号服务器，连上后这里会自动显示。': 'Connecting to the account server — this will fill in once connected.', '密码(至少 4 位)': 'Password (4+)', '专属 UID(6 位数字)': 'Your UID (6 digits)', '账号密码': 'Password', '专属 UID': 'UID', '游戏网址': 'Game URL', '📋 一键复制账号凭证': '📋 Copy my login', '换设备时用 UID 和密码登录。': 'On a new device, log in with UID and password.', '还没设密码：点复制时会自动生成一个。': 'No password yet — copying will create one.', '昵称(可以和别人重名)': 'Nickname (duplicates are fine)', '保存昵称': 'Save name', '昵称不能为空': 'Nickname can’t be empty', '昵称已保存': 'Name saved', '修改密码': 'Change password', '设置密码': 'Set password', '本机已记住当前密码。': 'This device remembers your password.', '保存密码': 'Save password', '密码已保存': 'Password saved', '用已有账号登录': 'Log in to another account', '登录': 'Log in', '欢迎回来': 'Welcome back', '切换后，当前账号请用它自己的 UID 和密码登回。': 'To come back, use this account’s own UID and password.', '本机这个还没设密码的账号，券、皮肤和积分会并入登录的账号。': 'This password-less account’s tickets, skins and points merge into the one you log in to.', '本机没有记住密码，请先在下面设一个新密码': 'Password not stored here — set a new one below first', '账号凭证已复制，请妥善保存': 'Login copied — keep it safe', '建议在兑换皮肤前点击个人头像复制保存您的 UID 与密码，防止更换设备后资产丢失。': 'Before redeeming skins, tap your profile and copy your UID and password so you don’t lose them on a new device.', '鸭友{0}': 'Duck {0}', 'UID 或密码不对': 'Wrong UID or password', '密码至少 4 位': 'Password needs 4+ characters', '殿堂十强': 'Hall Top 10', '真人匹配总积分：{0}': 'Total ranked points: {0}', '退出登录': 'Log out', '已退出，本机换了一个新账号': 'Logged out — a fresh account was created', '已复制': 'Copied', '长按复制': 'Long-press to copy',
  '🎨 解锁 DIY 出战': '🎨 Unlock Custom Duck', '捏鸭子和拍照预览人人免费。要让专属鸭下水比赛，满足任一条件即可：': 'Designing and photos are free. To race your custom duck, do either:', '粘贴 DIY 解锁兑换码': 'Paste workshop unlock code', '邀请 {0} 位好友': 'Invite {0} friends', '当前 {0}/{1}': 'Now {0}/{1}', '去邀请': 'Invite',
  '每日积分榜': 'Daily Board', '总积分榜': 'All-time Board', '每天 0 点(北京时间)重置，次日自动发奖：第 1 名 限定皮肤自选券 +{0}、潮流焕新券 +{1}、烈焰王者皇冠、赤金流光与白银战翼({2} 小时)': 'Resets at 00:00 (UTC+8), rewards next day. #1: +{0} skin voucher, +{1} refresh tickets, Flame King Crown, Crimson Gold trail and Silver Wings ({2} h)', '第 2~10 名 潮流焕新券 +{0}、白银战翼({1} 小时)；第 11~100 名 潮流焕新券 +{2}': '#2–10: +{0} Refresh, Silver Wings ({1} h). #11–100: +{2} Refresh', '实时前 {0} 名挂「殿堂十强」金色徽章。累计总积分永久解锁：': 'Live top {0} get the gold Hall badge. Total points unlock forever:', '{0} 分': '{0} pts', '加载中…': 'Loading…', '榜上还没有人，去打一局真人匹配吧。': 'No scores yet — play a ranked match!', '🏆 积分排行榜(前 100)': '🏆 Leaderboard (Top 100)', '我的积分：今日 {0} · 累计 {1}': 'My points: today {0} · total {1}',

  /* ---- 玩法说明 ---- */
  '? 玩法说明': '? How to Play', '双端操控': 'Controls', '电脑：A/D 转向 · Shift+A/D 漂移蓄力 · 空格冲刺 · Q 震波 · E 道具。': 'PC: A/D steer · Shift+A/D drift · Space turbo · Q shock · E item.', '手机：按住左/右半屏转向，或点左上角「体感」开启陀螺仪，倾斜手机转向。': 'Phone: hold the left/right half to steer, or tap “Tilt” (top left) to steer with the gyroscope.', '长按漂移蓄力，松开瞬间喷射加速；蓄得越久喷得越猛。': 'Hold drift to charge, release to boost. Longer charge, bigger boost.', '技能、道具与河道机关': 'Skills, Items & River Hazards',
  '主动技能：冲刺(短时爆发加速并撞开贴身对手)、震波(震开周围鸭子并打断其蓄力)。百鸭大乱斗中技能冷却快一倍以上。': 'Active skills: Turbo (short burst that shoves ducks next to you) and Shock (knocks nearby ducks away and breaks their drift charge). In Duck Brawl, cooldowns are less than half.',
  '河道道具(撞道具箱获取)：🦑 整蛊墨汁弹(大面积泼墨遮挡对手视野，持续约 1.5 秒)、🌀 震荡冲击波(释放范围气浪弹开周围鸭子)、🛡️ 泡泡护盾(数秒内免疫道具、碰撞与触手)、⚡ 超级氮气(获得持续高速推进)、🧪 巨无霸冲撞(数秒内变大提速、撞飞沿途鸭子，且不怕道具和触手)、🧼 滑溜大肥皂(丢在身后，踩中者打滑减速)、🌩️ 呆萌电击(电麻身前最近的 3 只鸭子使其减速)、🔄 乾坤换位(和另一只鸭子互换位置)、💣 击鼓传花炸弹(粘到别人头上，碰到谁传给谁，到时引爆)、🧊 冰块冰壶(冻住周围鸭子使其失控滑行)、🐟 毒奶诱饵(招来触手抓向领头鸭)、🪝 顺风车抓钩(勾住前方鸭子把自己拽过去)。': 'River items (from item boxes): 🦑 Ink Bomb (a huge splash blinds rivals for about 1.5 s), 🌀 Shockwave (a wide gust pushes ducks away), 🛡️ Bubble Shield (blocks items, bumps and tentacles for a few seconds), ⚡ Super Nitro (sustained high speed), 🧪 Giant Smash (grow, speed up and ram ducks aside for a few seconds, immune to items and tentacles), 🧼 Slippery Soap (dropped behind you; whoever steps on it slips and slows), 🌩️ Zap (stuns and slows the 3 nearest ducks ahead). Also 🔄 Swap (trade places with another duck), 💣 Hot Potato Bomb (stuck on a rival, passes on contact, then explodes), 🧊 Freeze (nearby ducks slide helplessly), 🐟 Jinx Bait (calls a tentacle onto the leader) and 🪝 Grapple Hook (latch onto a duck ahead and yank yourself forward).',
  '河道水怪：河道中会潜伏出现水怪触手，触碰会被重重向后甩飞(联机 18 米，单机练习 50~80 米)并大幅减速，注意提前转向躲避或开启护盾硬闯。': 'River monsters: tentacles lurk in the river. Touch one and you are hurled backwards (18 m online, 50–80 m in Practice) and slowed hard — steer away early or push through with a shield.',
  '真人匹配(手操排位)': 'Ranked Match (manual)', '经典竞速 / 百鸭大乱斗分池匹配，固定 {0} 米，全员真人，满 {1} 人开始倒计时。': 'Separate Classic / Brawl queues, fixed {0} m, humans only; countdown starts at {1} players.', '有效独立玩家不足 {0} 人是热身友谊局，全员 0 分(同一网络或设备只算 1 人)。': 'Under {0} unique players is a warm-up with 0 points (one per network/device).', '人数系数：10~29 人 ×{0}、30~59 人 ×{1}、60~99 人 ×{2}、100 人以上 ×{3}。': 'Size multiplier: 10–29 ×{0}, 30–59 ×{1}, 60–99 ×{2}, 100+ ×{3}.', '仅完赛且没挂机的前 30% 得分：第 1 名 {0}、前 5% {1}、前 15% {2}、前 30% {3}(再乘系数)，其余 0 分。': 'Only active finishers in the top 30% score: 1st {0}, top 5% {1}, top 15% {2}, top 30% {3} (× multiplier). Others get 0.',
  '每日全球大漂流(零操作)': 'Daily Global Drift (hands-off)', '固定 {0} 米。小鸭穿着各自的皮肤顺水漂流，道具与技能冷却好立即自动释放；可随时切换镜头看自己或任意选手。': 'Fixed {0} m. Ducks drift on their own and fire items and skills automatically. Switch the camera to any racer.', '每天 {0}(北京时间)开闸。点进大漂流即锁定当期报名，离开或关掉网页鸭子照常参赛。': 'Gates open daily at {0} (UTC+8). Entering Global Drift locks your spot; your duck races even if you leave or close the page.', '开闸后进来可实时观战；赛果在下次进入大漂流时查看。': 'Join after the start to watch live; results show next time you open Global Drift.', '同一设备每场只算一个名额，以最后一次报名的账号为准。': 'One entry per device per race; the last account to sign up gets it.', '{0} 和 {1}': '{0} and {1}', '参与奖：报名即可，结算后随机解锁 1 个基础配色(已集齐则潮流焕新券 +1)。': 'Participation: just sign up to unlock a random basic color after the race (or +1 Refresh if you have all).', '距开闸 {0}': 'Gates open in {0}', '✅ 已成功报名本期漂流！': '✅ You’re entered in this drift!', '可随时离开去玩其他模式，{0}(北京时间)开闸后回来观看你的鸭子冲刺': 'Feel free to leave and play other modes. Come back after {0} (UTC+8) to watch your duck sprint', '已报名 {0} 人 · {1} 米零操作漂流': 'Entered: {0} · {1} m hands-off drift', '上一场 {0}：你的鸭子第 {1} / {2} 名': 'Last race {0}: your duck placed {1} of {2}', '上一场 {0}：共 {1} 只鸭': 'Last race {0}: {1} ducks', '本场你没有报名，正在实时观战': 'You didn’t enter this one — watching live', '观战结束': 'Race over', '等待玩家加入，还差 {0} 人开始倒计时': 'Waiting — {0} more players to start the countdown', '名次奖按最终名次发放，不必在线。前 10%：另得潮流焕新券 +{0} 和 1 款基础配饰。第 1 名：全球锦鲤皇冠 + 潮流焕新券 +{1}，并在大厅展示。': 'Placement rewards go by final rank, online or not. Top 10%: +{0} Refresh and a basic accessory. 1st: Global Lucky Crown, +{1} Refresh, shown in the lobby.', '以上三档奖励每人每天各一次。大漂流不计日常任务与成就。': 'Each reward tier once per day. Global Drift doesn’t count toward tasks or achievements.',
  '单机练习': 'Practice', '和 AI 鸭练手，经典竞速或大乱斗任选，人数与距离可自定义。超过 1 万米自动变为超长自然漂流。': 'Race AI ducks in Classic or Brawl with any count and distance. Over 10,000 m becomes an endless auto drift.', '好友私密房': 'Private Room', '创建房间生成 6 位房间码，自定义人数与距离，房主发车。不计积分。': 'Get a 6-digit code, set size and distance; the host starts. No points.', '纯自然观赛': 'Spectate Race', '零操作纯物理随机赛跑，支持自定义人数(2~500 只)、距离与批量导入名单，适合群抽奖。': 'A pure random race: 2–500 ducks, any distance, import a name list for raffles.', '换装 / DIY 工坊': 'Wardrobe / Workshop', '换配色、整套皮肤、配饰与拖尾，或自己捏一只专属鸭。': 'Change colors, skins, accessories and trails, or design your own duck.',

  /* ---- 开局与房间 ---- */
  '⚔️ 真人匹配': '⚔️ Ranked Match', '全员真人手操 · 固定 {0} 米 · 满 {1} 人发车': 'Humans only · {0} m · starts with {1} players', '拼走线和漂移，道具适中': 'Lines and drifting, moderate items', '道具箱更密、冷却更快、互相弹开': 'More boxes, faster cooldowns, bumping', '🏆 查看排行榜': '🏆 Leaderboard',
  '只': '', '🏁 单机练习': '🏁 Practice', '🏁 经典竞速': '🏁 Classic', '💥 百鸭大乱斗': '💥 Duck Brawl', '鸭子数量(2~500)': 'Ducks (2–500)', '赛道距离(500~100000 米)': 'Distance (500–100000 m)', '超过 10000 米为超长自然漂流：全员自动，可导播、快进。': 'Over 10000 m is an auto drift with director camera and fast-forward.', '开始练习': 'Start', '一行一个名字(或用逗号分隔)，人数自动同步': 'One name per line (or comma separated)', '至少 2 个名字': 'At least 2 names', '已识别 {0} 个名字，人数已同步；名字随机分给鸭子': '{0} names found; count synced, names assigned randomly', '👀 纯自然观赛': '👀 Spectate Race', '零操作、全员同一套随机规则，结果只看运气。': 'No input, same rules for all — pure luck.', '人数(2~500)': 'Ducks (2–500)', '距离(500~10000 米)': 'Distance (500–10000 m)', '批量导入名单(可选)': 'Name list (optional)', '开始观赛': 'Watch',
  '6 位房间码': '6-digit code', '👫 好友私密房': '👫 Private Room', '人数上限(2~100)': 'Max players (2–100)', '创建房间': 'Create room', '加入房间': 'Join a room', '加入': 'Join', '👫 私密房 {0}': '👫 Room {0}', '🌍 每日全球大漂流': '🌍 Daily Global Drift', '⚔️ 真人匹配 · {0}': '⚔️ Ranked · {0}', '📋 复制链接摇人': '📋 Copy invite link', '离开': 'Leave', '正在进入房间…': 'Joining…', '已集结 {0} 人': 'Joined: {0}', '等待玩家加入…': 'Waiting for players…', '{0} 秒后发车': 'Starting in {0}s', '{0} 米 · 零操作自然漂流，技能自动释放': '{0} m · hands-off drift, auto skills', '{0} 米 · 手操排位 · 满 {1} 位独立玩家计分': '{0} m · ranked · points with {1}+ players', '{0}/{1} 人': '{0}/{1} players', '米': 'm', '人': 'players', '房主': 'Host', '✅ 已准备': '✅ Ready', '准备中': 'Waiting', '开始比赛': 'Start race', '取消准备': 'Not ready', '准备': 'Ready',
  '{0} 只': '{0}', '{0} 人': '{0}',

  /* ---- 奖励提示 ---- */
  '{0} → 潮流焕新券 +1': '{0} → +1 Refresh ticket', '解锁【{0}】': 'Unlocked {0}', '【{0}】已拥有': '{0} already owned', '奖池已集齐': 'Pool complete', '基础配色已集齐': 'All colors collected', '基础配色解锁券 +1': '+1 Color ticket', '日常配饰已集齐': 'Daily accessories complete', '免费皮肤已集齐': 'All free skins collected', '🍀 大漂流前 10%：潮流焕新券 +{0}': '🍀 Drift Top 10%: +{0} Refresh', '基础配饰已集齐': 'All basic accessories owned', '👑 今日锦鲤冠军：全球锦鲤皇冠 · 潮流焕新券 +{0}': '👑 Today’s Champion: Global Lucky Crown · +{0} Refresh', '限定皮肤自选券 +{0}': '+{0} skin voucher', '潮流焕新券 +{0}': '+{0} Refresh', '【{0}】限时 {1} 小时': '{0} for {1} h', '🏆 积分日榜第 {0} 名：{1}': '🏆 Daily board #{0}: {1}', '🎀 邀请码绑定成功：潮流焕新券 +{0}': '🎀 Code linked: +{0} Refresh', '🛰️ 好友填写了你的邀请码：解锁【双子星航鸭】': '🛰️ A friend used your code: Gemini Voyager unlocked', '🎀 又有好友填写了你的邀请码：潮流焕新券 +{0}': '🎀 Another friend used your code: +{0} Refresh',

  /* ---- 结算与工坊 ---- */
  '道具': 'Item', '本局排行': 'Results', '第 {0} 名': 'Rank #{0}', '用时 {0} 秒 · 共 {1} 只鸭': '{0} s · {1} ducks', '返回大厅': 'Back to lobby', '再来一局': 'Play again', '向左翻': 'Scroll left', '向右翻': 'Scroll right',
  '自动技能：开': 'Auto items: on', '自动技能：关': 'Auto items: off', '自动技能：开 · 拿到道具 0.4 秒后自动释放': 'Auto items on: used 0.4 s after pickup', '基础表情(4 套白模)': 'Face', '体型比例': 'Body shape', '3D 配饰槽': 'Accessory slots', '身体主色': 'Body color', '鸭嘴材质': 'Beak', '表面质感': 'Finish', '一键印花': 'Patterns', '2D 表面涂装': '2D paint', '📷 上传照片/表情包': '📷 Upload photo', '清除照片': 'Clear photo', '图片读取失败': 'Couldn’t read image', '照片印脸(胸口)': 'Photo on chest', '照片缩放': 'Photo scale', '分享码会显示/粘贴在这里': 'Share code appears / paste here', '💾 保存并出战': '💾 Save & Race', '🔒 保存并出战': '🔒 Save & Race', '📸 拍照': '📸 Photo', '复制分享码': 'Copy code', '导入分享码': 'Import code', '已保存，“我的专属鸭”准备出战': 'Saved — your custom duck is ready', '浏览器不允许本地存储': 'Storage blocked by browser', '分享码已复制': 'Code copied', '已生成，请手动复制': 'Generated — copy it manually', '已导入专属鸭': 'Custom duck imported', '分享码无效': 'Invalid code', '分享码格式不对': 'Bad code format', '捏鸭与拍照人人免费；出战需邀请 2 位好友或 DIY 卡密。冠军王冠、锦鲤流光按拥有情况解锁。': 'Designing is free; racing needs 2 invites or a workshop code. Champion crown and koi glow need ownership.',
  '标准身材': 'Standard', 'Q版大头': 'Big head', '扁宽胖墩': 'Chubby', '头饰': 'Hat', '无': 'None', '草帽': 'Straw hat', '宇航头盔': 'Space helmet', '尖顶巫师帽': 'Wizard hat', '恶魔双角': 'Horns', '紧箍金环': 'Gold circlet', '全服冠军纯金王冠': 'Champion crown', '眼部': 'Eyes', '复古金丝眼镜': 'Retro glasses', '黑超墨镜': 'Shades', '海盗眼罩': 'Eye patch', '全息护目镜': 'Holo visor', '背饰': 'Back', '洁白羽翼': 'White wings', '暗红蝙蝠翼': 'Bat wings', '双喷射背包': 'Jetpack', '红色披风': 'Red cape', '红白泳圈': 'Swim ring', '拖尾': 'Trail', '经典橘': 'Orange', '蜜桃粉': 'Peach pink', '奶油鹅黄': 'Cream yellow', '果冻透红': 'Jelly red', '高光陶瓷': 'Gloss ceramic', '哑光丝绒': 'Velvet', '金属电镀': 'Chrome', '纯色': 'Solid', '奶牛斑点': 'Cow spots', '棋盘格': 'Checker', '闪电': 'Lightning', '爱心': 'Hearts', '渐变彩虹': 'Rainbow',

  /* ---- 服务器消息 ---- */
  '连不上联机服务器': 'Server unreachable', '请求失败': 'Request failed', '连接中断，正在重连…(鸭子自由漂流中)': 'Reconnecting… your duck keeps drifting', '已在其他窗口进入房间': 'Joined from another window', '与房间的连接已断开': 'Disconnected from room', '请求过于频繁': 'Too many requests', '会话已失效，请刷新页面': 'Session expired — refresh', '尝试次数过多，请稍后再试': 'Too many attempts, try later', '未登录': 'Not logged in', '卡密无效': 'Invalid code', '卡密已被使用': 'Code already used', '情侣 CP 已解锁 · 重复部分折算自选券 +{0}': 'Duo unlocked · duplicates refunded as +{0} voucher', '情侣 CP 已解锁': 'Duo unlocked', 'DIY 出战权已解锁，卡密未被消耗': 'Already unlocked — code not consumed', 'DIY「保存并出战」已解锁': '“Save & Race” unlocked', '这款不在自选池': 'Not in the premium pool', '已经拥有这款': 'Already owned', '自选券不足': 'Not enough vouchers', '已经填写过邀请码': 'You already entered a code', '邀请码不存在': 'Code not found', '不能填自己的邀请码': 'You can’t use your own code', '开房太频繁，请稍后再试': 'Too many rooms, try later', '房间不存在或已过期': 'Room not found or expired', '服务器开小差了': 'Server error', '比赛已经结束': 'Race is over', '比赛已经开始': 'Race already started', '房间已满': 'Room is full',

  /* ---- 静态页面 ---- */
  '3D 小黄鸭河道漂流赛': 'Duck Drift — 3D River Race', '9:16 录制安全框': '9:16 safe frame', '🎬 导演台': '🎬 Director', '9:16 竖屏安全框': '9:16 frame', '纯净录屏(隐藏 UI)': 'Clean view (hide UI)', '第': 'Rank', '名': '', '实时排行': 'Standings', '配色收集': 'Colors', '🍉 吃瓜导播': '🍉 Director', '跟踪我的鸭子': 'Follow me', '跟踪第 1 名': 'Follow leader', '点击切换鸭子': 'Tap a duck', '释放技能': 'Use skill', '漂移': 'Drift', '震波': 'Shock', '冲刺': 'Turbo', '空格': 'Space', '小黄鸭漂流赛': 'Duck Drift', '玩法说明': 'Help', '任务·签到': 'Tasks', '图鉴': 'Dex', '排行榜': 'Ranks', '👆 拖拽 360° 赏鸭': '👆 Drag to rotate', '真人匹配': 'Ranked Match', '每日全球大漂流': 'Global Drift', '换装 / DIY工坊': 'Wardrobe', '🎨 换装 / DIY 工坊': '🎨 Wardrobe / Workshop', '造型': 'Face', '✨ 特别限定': '✨ Special', '💕 情侣CP': '💕 Duo', '配色质感': 'Colors', '头饰配饰': 'Accessories', '🎨 DIY工坊': '🎨 Workshop', '限定': 'Skins', '整套接管材质、专属部件与尾流粒子 · 左右翻页看全部': 'Full skins with parts and trails · scroll for more', '开局会出现“我的CP”，靠近 6 米内触发甜蜜加速': 'Your duo joins the race; stay within 6 m for a boost', '质感': 'Finish', '配色': 'Color', 'CP': 'Duo', '「': '“', '」是整套限定皮肤，颜色和质感由皮肤决定。': '” is a full skin with its own color and finish.', '换回基础配色': 'Back to basic colors', '配饰': 'Items', '同一部位只能戴一件，再点一次摘下': 'One per slot; tap again to remove', 'A/D 变道 · Shift+A/D 漂移 · 空格冲刺 · Q 震波 · E 道具': 'A/D steer · Shift+A/D drift · Space turbo · Q shock · E item', '完成换装': 'Done', '冲线啦！': 'Finished!', '请将手机横过来，开启极速漂流': 'Rotate your phone to start drifting', '横屏后自动进入 3D 阳光河道大厅': 'The lobby opens in landscape', '已横屏？点击直接进入': 'Already rotated? Tap to enter', '导演控制台': 'Director console', '物理快进': 'Fast forward', '恢复界面': 'Restore UI', '音乐开关': 'Music', '背景音乐 开/关': 'Music on/off', '开启后自动释放拾取的技能': 'Use picked-up items automatically', '实时排行榜': 'Live standings', '观赛镜头': 'Spectator camera', '切换体感/触屏操控': 'Tilt / touch', '漂移(Shift+方向)': 'Drift (Shift+direction)', '使用道具(E)': 'Use item (E)', '水浪震波(Q)': 'Shockwave (Q)', '涡轮冲刺(空格)': 'Turbo (Space)', '全局音效开关': 'Sound', '切换体感或触屏操控': 'Tilt or touch', '大厅功能': 'Lobby menu', '玩家昵称': 'Nickname', '点击起名': 'Your name', '随机生成昵称': 'Random name', '随机昵称': 'Random name', '换装与DIY工坊': 'Wardrobe', '收起工坊': 'Close', '关闭': 'Close', '横屏游玩提示': 'Rotate device', '关于与官方认证': 'About & Creator Verification', '官方爱发电主页：': 'Official Afdian: ', '官方爱发电主页': 'Official Afdian Page'
};

const CJK = /[㐀-鿿]/;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 带参数的条目编成正则；字面量越长越优先
const PATTERNS = Object.keys(EN)
  .filter((key) => /\{\d\}/.test(key))
  .sort((a, b) => b.replace(/\{\d\}/g, '').length - a.replace(/\{\d\}/g, '').length)
  .map((key) => ({ key, test: new RegExp(`^${key.split(/\{\d\}/).map(escape).join('([\\s\\S]*?)')}$`) }));

const cache = new Map<string, string>();

function lookup(text: string): string | null {
  if (Object.hasOwn(EN, text)) return EN[text];
  for (const { key, test } of PATTERNS) {
    const match = test.exec(text);
    if (match) return EN[key].replace(/\{(\d)\}/g, (_, i) => translate(match[Number(i) + 1]));
  }
  return null;
}

// 英文翻译(与当前语言无关，测试也用它)
export function translate(text: string): string {
  const cached = cache.get(text);
  if (cached !== undefined) return cached;
  const [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
  let out = lookup(core);
  // 多段拼接的提示：逐段翻译
  if (out === null && /( · |、)/.test(core)) out = core.split(/ · |、/).map(translate).join(' · ');
  // 图标/锁头前缀 + 词条
  if (out === null) {
    const prefixed = /^([^㐀-鿿A-Za-z0-9【「]+)([\s\S]+)$/.exec(core);
    if (prefixed && lookup(prefixed[2]) !== null) out = prefixed[1] + lookup(prefixed[2]);
  }
  const result = out === null ? text : `${lead}${out}${tail}`;
  if (cache.size > 3000) cache.clear();
  cache.set(text, result);
  return result;
}

export const t = (text: string): string => (lang === 'en' && (CJK.test(text) || Object.hasOwn(EN, text)) ? translate(text) : text);
