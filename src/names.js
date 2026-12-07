// 人机鸭的趣味昵称
import { random } from './rng.js';
import { lang } from './i18n/locales.ts';

const EN_BASE = [
  'Waddles', 'Captain', 'Snooze', 'Sprinter', 'Nugget', 'Splash', 'Pickle', 'Biscuit', 'Mango', 'Turbo', 'Bubbles', 'Noodle',
  'Pancake', 'Zoomer', 'Sunny', 'Pebble', 'Drifter', 'Puddles', 'Beans', 'Rocket', 'Muffin', 'Quackers', 'Comet', 'Marble',
  'Toast', 'Peanut', 'Whisk', 'Ripple', 'momo', 'Kiki', 'Lucky', 'Mochi', 'Oreo', 'Duckie'
];
const EN_SUFFIX = ['', '', '', '', '2', 'Jr', '66', '_', 'Pro', 'XD', 'Go'];
const ZH_BASE = [
  '脆皮大学生', '早八怨种', '在逃公主', '退堂鼓一级', '秋名山鸭神', '摸鱼大王', '干饭第一名', '熬夜冠军',
  '社恐本恐', '精神离职', '显眼包', '电子榨菜', 'i人鸭', 'e人鸭', '暴躁小鸭', '躺平艺术家',
  '再睡五分钟', '周一受害者', '嘴强王者', '快乐废物', '人间清醒', '尊嘟假嘟', '鸭梨山大', '打工魂',
  '浪里白条', '可达鸭', '一口奶酪', '糯米团子', '柠檬精', '佛系漂流', '肥皂受害者', '不想上班',
  'momo', 'Kiki', 'Lucky', 'Mochi', 'Oreo', 'Duckie'
];
const ZH_SUFFIX = ['', '', '', '', '2号', '本鸭', '666', '_', '呀', '酱', 'Pro'];
const BASE = lang === 'en' ? EN_BASE : ZH_BASE;
const SUFFIX = lang === 'en' ? EN_SUFFIX : ZH_SUFFIX;

export function randomNames(count) {
  const names = new Set();
  // 先保证每个梗昵称都出场一次，再用后缀补足
  for (const name of [...BASE].sort(() => random() - 0.5)) if (names.size < count) names.add(name);
  let clashes = 0;
  while (names.size < count) {
    let name = BASE[Math.floor(random() * BASE.length)] + SUFFIX[Math.floor(random() * SUFFIX.length)];
    // 几百只鸭时组合会用完：撞名多了就补数字编号
    if (names.has(name) && ++clashes > 30) name += names.size;
    names.add(name);
  }
  return [...names].sort(() => random() - 0.5);
}

export function randomNick(exclude = '') {
  const pool = BASE.filter((name) => name !== exclude && name.length <= 8);
  const list = pool.length ? pool : BASE;
  return list[Math.floor(Math.random() * list.length)];
}

// 头顶吐槽气泡
const ZH_QUIPS = {
  crash: ['别挤呀！', '我晕了…', '看路啊喂！', '碰瓷是吧？', '转圈圈～'],
  soap: ['谁丢的肥皂！', '脚滑了！', '救命啊～', '不讲武德！'],
  giant: ['借过借过！', '本鸭来啦！', '让一让！', '无敌了！'],
  boost: ['起飞咯！', '漂移大师！', '走你～', '芜湖！'],
  zap: ['麻了麻了…', '我是谁？', '滋滋滋！'],
  flung: ['飞起来啦！', '太大只了吧！', '我的鸭生！'],
  love: ['等等我～', '贴贴！', '一起冲！'],
  swapUp: ['谢谢老板送的顺风车！', '嘿嘿，位置归我啦！', '白嫖成功！', '我是谁我在哪？'],
  swapDown: ['我是谁我在哪？', '还我名次！', '这不公平！', '刚才的路白游了？'],
  swapFirst: ['还我第一名！'],
  monster: ['救命啊！'],
  inked: ['😵 看不见！', '🦑 糊脸啦！', '眼前一片黑！', '谁关的灯？'],
  geyser: ['哇哦～', '上天啦！', '屁股好烫！', '我会飞了！']
};

const EN_QUIPS = {
  crash: ['Stop pushing!', 'So dizzy…', 'Watch it!', 'Hey!', 'Spinning~'],
  soap: ['Who dropped soap?!', 'Slipped!', 'Help~', 'Not fair!'],
  giant: ['Coming through!', 'Here I am!', 'Make way!', 'Unstoppable!'],
  boost: ['Liftoff!', 'Drift master!', 'Bye~', 'Woohoo!'],
  zap: ['I am numb…', 'Who am I?', 'Bzzz!'],
  flung: ['I can fly!', 'Way too big!', 'My duck life!'],
  love: ['Wait for me~', 'Hugs!', 'Together!'],
  swapUp: ['Thanks for the ride!', 'Mine now!', 'Free upgrade!', 'Where am I?'],
  swapDown: ['Where am I?', 'Give it back!', 'No fair!', 'All that swimming…'],
  swapFirst: ['Give me back 1st!'],
  monster: ['Heeelp!'],
  inked: ['😵 I can’t see!', '🦑 Splat!', 'So dark!', 'Lights out?'],
  geyser: ['Whoa~', 'Up I go!', 'Hot hot!', 'Flying!']
};
export const QUIPS = lang === 'en' ? EN_QUIPS : ZH_QUIPS;
