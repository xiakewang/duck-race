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

- 漂移：内倾约 25°、扇形白水花加宽；蓄力 0.8 秒鸭尾冒蓝火花、1.6 秒变橙红火焰，松开获得 +35%(满蓄 +50%)的出弯小喷，同时镜头拉开 FOV、出现速度线
- 手感：高速过急弯时普通转向被削弱，离心力会把鸭子甩向弯外，撞上护栏有火花并轻微减速；漂移不受离心力影响
- 冲刺中撞上别的鸭子，双方打转并临时换表情
- 问号箱双排(每排 4~5 个横跨河道，1.5 秒带弹跳动画刷新)，道具：巨无霸药水(5 秒 2.2 倍，免疫漩涡与水怪，撞飞普通鸭) / 整蛊墨汁弹(前三名被打中时糊屏 3 秒；自己在前三则打最近的前后对手) / 滑溜大肥皂(踩中转 360° 并减速 1.5 秒) / 震荡冲击波(青紫光环，震开周围并打断加速与漂移) / 超级氮气 / 呆萌电击 / 乾坤换位。名次越靠后越容易抽到换位、巨无霸和墨汁弹；全场两次换位至少间隔 6 秒
- 后排追赶：前 3 名基础速度 ×0.94~0.96，落后 8 米起逐渐加速，落后 56 米达到上限 ×1.26；玩家被甩开超过 40 米时前十名额外收速，领跑集团始终追得上
- 深渊触手水怪(位于深渊激流段，按赛程长度放 2~4 只)：只抓前 3 名；水面出现警示圈后约 1 秒破水，向两边变道或漂移可躲开
- 间歇水柱(中段，数量随赛程长度增加)：顶起翻一个跟头，不减速
- 青色箭头是激流加速带，黄色箭头是弯道指引，深蓝漩涡会减速(部分会左右巡逻)
- 情侣皮肤会生成「我的CP」搭子，6 米内连线并小幅加速

## 配置(`src/config.js`)

| 项 | 说明 |
| --- | --- |
| `SIGN` | 起点招牌文字/配色；`imageUrl` 可换整张图片(文件放 `public/`) |
| `MODEL_OPTIONS` / `FINISHES` / `SKINS` / `ACCESSORIES` | 造型、质感、配色、配饰字典 |
| `PLAYER` | 玩家默认昵称与外观(昵称也可在选装界面改，存在浏览器本地) |
| `ITEMS` / `DRIFT` / `COUPLE` | 道具强度、漂移蓄力与小喷、CP 范围与加速 |
| `COURSES` / `setCourse()` | 赛程：短途 1200 m / 标准 2200 m(默认，约 60~75 秒) / 马拉松 3600 m；选装界面「赛程」胶囊切换，也可用 `?course=short|standard|marathon`。巡逻漩涡、水怪、水柱按赛程长度自动摊开 |
| `RACE` | 鸭子数量(60~100)、流速、吃水深度、道具箱间距、冲刺提示距离与冲刺段收窄比例 |
| `HANDLING` | 急弯转向削弱、离心力、护栏火花与减速 |
| `SKILLS` / `SPIN` | 技能冷却与强度、打转时长 |
| `RUBBER_BAND` | 追赶系数、领跑阻尼、生效距离 |
| `SWAP` | 换位目标名次范围、光束时长、保护时间、冷却、抽中权重 |
| `MONSTER` / `GEYSER` | 水怪位置、抓取范围、甩飞距离、冷却；水柱数量、周期、高度 |

URL 参数：`?model=cry&skin=lava&finish=aurora&acc=crown,chain&sign=HELLO`

特别皮肤键名：`galaxy` `mecha` `magma` `ghost` `koi` `strawhat` `ninja` `golden` `swordsman` `eva`；情侣：`demon` `angel` `berry` `soda`。
高定盲盒款：`blackgold` `dunhuang` `vangogh` `mermaid` `ukiyo` `inkwash` `stained` `disco` `astronaut` `amber`。
影视风格款：`monkey` `talisman` `ironduck` `wizard` `knight` `matrix` `captain` `kaiju`。
限定皮肤可在 `SKINS` 里用 `beakMaterial` 指定专属鸭嘴材质(不填为默认亮橘)。

质感键名：`jelly` `vinyl` `aurora` `matte` `toon` `porcelain` `plush` `mercury`。
新配饰键名：`propeller` `goggles` `fish` `headphones` `sprout` `chef`。
皮肤自带帽子等部件时，`SKINS[key].hides` 里列出的部位配饰会隐藏。

赛道分四段(占全程比例)：0~20% 宽阔起跑段 → 20~55% 连续 S 弯漂移段(弯心内侧有加速带) → 55~85% 深渊激流段(漩涡、水怪、更密的道具箱) → 85~100% 略窄的冲刺直道(连续加速带，剩 300 米弹出「最后 300 米！冲刺！」)。走向由 `src/Track.js` 的 `buildHeadings()` 按赛程长度生成，河道网格按 60 米分块并做视锥剔除、护栏/树木用 InstancedMesh；昵称与吐槽台词在 `src/names.js`。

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
  HazardsView.js   巢穴、警示圈与水下暗影、触手姿态、浪花环、水柱的画面
  Tentacle.js      深渊触手网格：样条变径管、双排吸盘、条纹贴图
  Particles.js     发光粒子(星芒/爱心/金币/气泡/叶子/浪花)
  SpecialSkins.js  特别限定与情侣皮肤：着色器、挂件、尾流
  AnimeSkins.js    草帽/忍者/爆发 3 款皮肤
  skins/kit.js     皮肤公共工具：贴图缓存、贴图材质、鸭嘴材质、贴面几何
  skins/redo.js    机甲/熔岩/剑客/紫绿机甲/天使
  skins/couture.js 10 款高定盲盒款
  skins/cinema.js  8 款影视风格款
  Shaders.js / Textures.js  材质插桩工具；格纹、青花、卡通阶梯、水银环境
  ItemBoxes.js     问号道具箱
  CameraRig.js     跟随相机、冲刺广角、震屏
  Spring.js        Q 弹弹簧
  UI.js / Scroller.js / style.css
  names.js         人机昵称
```

`duck-ref.html` 仅作技术参考，游戏不依赖它。

## DIY 工坊 / 纯自然漂流 / 每日全球大漂流

- **🎨 DIY 工坊**：表情(4 套白模)、体型比例(整体缩放预设)、头饰/眼部/背饰/拖尾四槽、主色、鸭嘴材质、质感、印花、胸口照片；可存档为“我的专属鸭”，复制/导入分享码(`DUCK1:`)。
- **纯自然漂流**：菜单勾选后全员自动漂流/放技能，可切换观赛镜头与 2x 倍速；批量起名支持 5~80 个。
- **每日全球大漂流**：每天 13:00 UTC(配置 `DAILY.times`)，3200 m 赛道；种子取自 UTC 日期，模拟固定步长，所有人看到同一结果。完赛发放永久奖励(冠军王冠/锦鲤流光/漂流先锋)，需先报名。
- 云端报名池(可选)：设置 `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`(`VITE_SUPABASE_TABLE` 默认 `daily_entries`，列 `id, date_key, name, payload`)；未配置则降级为本地模拟池。
