# 3D 小黄鸭河道漂流赛

Vite + Three.js。手机竖屏优先，兼容电脑横屏。

```bash
npm install
npm run dev      # 开发(终端会打印 Local 和 Network 地址，手机连同一 Wi-Fi 打开 Network 地址)
npm run build    # 打包到 dist/
npm run preview  # 预览打包结果
```

## 操作

| 动作 | 电脑 | 手机 |
| --- | --- | --- |
| 左右变道 | `A` / `D` 或 `←` / `→`，也可按住鼠标拖动 | 按住屏幕左右滑动 |
| 水上漂移 | 按住 `Shift` + 方向 | 按住左下「漂移」再左右滑(按钮上或屏幕上都行) |
| 涡轮冲刺(冷却 6 秒) | `Space` | 「冲刺」 |
| 水浪震波(冷却 8 秒) | `Q` | 「震波」 |
| 使用道具 | `E` | 点道具槽 |

- 漂移超过 0.6 秒后松开，触发 1.2 秒出弯小喷
- 冲刺中撞上别的鸭子，双方打转并临时换表情
- 问号箱道具：巨无霸 / 大肥皂 / 超级氮气 / 呆萌电击 / 乾坤换位(名次越靠后越容易抽到；全场两次换位至少间隔 6 秒，冷却中道具保留)
- 后排追赶：前 3 名基础速度 ×0.96~0.98，落后 5 米起逐渐加速，落后 40 米达到上限 ×1.16
- 深渊触手水怪(赛道 40% 与 78% 处)：只抓前 3 名；水面出现警示圈后约 1 秒破水，向两边变道或漂移可躲开
- 间歇水柱(中段 3~4 处)：顶起翻一个跟头，不减速
- 青色箭头是激流加速带，黄色箭头是弯道指引，深蓝漩涡会减速(部分会左右巡逻)
- 情侣皮肤会生成「我的CP」搭子，6 米内连线并小幅加速

## 配置(`src/config.js`)

| 项 | 说明 |
| --- | --- |
| `SIGN` | 起点招牌文字/配色；`imageUrl` 可换整张图片(文件放 `public/`) |
| `MODEL_OPTIONS` / `FINISHES` / `SKINS` / `ACCESSORIES` | 造型、质感、配色、配饰字典 |
| `PLAYER` | 玩家默认昵称与外观(昵称也可在选装界面改，存在浏览器本地) |
| `ITEMS` / `DRIFT` / `COUPLE` | 道具强度、漂移蓄力与小喷、CP 范围与加速 |
| `RACE` | 鸭子数量(60~100)、赛道长度、流速、吃水深度、机关数量 |
| `SKILLS` / `SPIN` | 技能冷却与强度、打转时长 |
| `RUBBER_BAND` | 追赶系数、领跑阻尼、生效距离 |
| `SWAP` | 换位目标名次范围、光束时长、保护时间、冷却、抽中权重 |
| `MONSTER` / `GEYSER` | 水怪位置、抓取范围、甩飞距离、冷却；水柱数量、周期、高度 |

URL 参数：`?model=cry&skin=lava&finish=aurora&acc=crown,chain&sign=HELLO`

特别皮肤键名：`galaxy` `mecha` `magma` `ghost` `koi` `strawhat` `ninja` `golden` `swordsman` `eva`；情侣：`demon` `angel` `berry` `soda`。

质感键名：`jelly` `vinyl` `aurora` `matte` `toon` `porcelain` `plush` `mercury`。
新配饰键名：`propeller` `goggles` `fish` `headphones` `sprout` `chef`。
皮肤自带帽子等部件时，`SKINS[key].hides` 里列出的部位配饰会隐藏。

赛道走向在 `src/Track.js` 的 `HEADINGS` 表里；昵称与吐槽台词在 `src/names.js`。

波浪与涌浪参数在 `src/Track.js`(JS 与着色器共用同一份)。

## 鸭子模型

`public/models/` 下的 4 个白模(`duck_normal` / `duck_cry_min` / `duck_derpy` / `duck_smirk`)，加载时自动转正、统一高度、底部对齐水面并分区上色。
嘴/眼/泪滴的轮廓写在 `src/DuckModels.js` 的 `MODELS` 里；重新雕刻五官后需要重新描点。

## 结构

```
src/
  main.js          启动、主循环、键盘与滑动操控
  config.js        可配置项
  Track.js         河道中心线、全局波浪 getWaveHeight、机关区域(纯数学)
  Race.js          漂流物理、碰撞打转、技能、排名(不碰渲染)
  River.js         水面与尾流着色器、两岸、护栏、浮标、拱门
  DuckModels.js    GLB 加载、归一化、分区上色、减面低模、配饰挂点
  DuckFactory.js   环境光、各质感材质、五官、气泡、配饰造型
  DuckRenderer.js  高模名额(玩家、CP+镜头附近)、鸭群实例化、昵称与气泡
  Effects.js       水花、尾流、震波环、肥皂、闪电链、换位光束、CP 连线
  Hazards.js       水怪与水柱的逻辑(不碰渲染)
  HazardsView.js   巢穴、警示圈、触手、水柱的画面
  Particles.js     发光粒子(星芒/爱心/金币/气泡/叶子/浪花)
  SpecialSkins.js  特别限定与情侣皮肤：着色器、挂件、尾流
  AnimeSkins.js    草帽/忍者/爆发/剑客/机甲 5 款皮肤
  Shaders.js / Textures.js  材质插桩工具；格纹、青花、卡通阶梯、水银环境
  ItemBoxes.js     问号道具箱
  CameraRig.js     跟随相机、冲刺广角、震屏
  Spring.js        Q 弹弹簧
  UI.js / Scroller.js / style.css
  names.js         人机昵称
```

`duck-ref.html` 仅作技术参考，游戏不依赖它。
