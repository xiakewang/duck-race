// 鸭群渲染：玩家、CP 搭子 + 镜头附近几只用高模单体(MeshPhysical，特别皮肤只出现在这里)；
// 其余按 造型 × 轻量材质 实例化，颜色走 instanceColor
import { t } from './i18n/locales.ts';
import { gfx } from './gfx.js';
import { proportionOf } from './Diy.js';
import * as THREE from 'three';
import { SKINS, ACCESSORIES, RACE, DUCK_MAX } from './config.js';

const V = RACE.visualScale;
import { MODEL_KEYS } from './DuckModels.js';
import { LITE_KINDS, liteKind, accessoryMotion } from './DuckFactory.js';
import { WakeField } from './River.js';

const UNIT = [1, 1, 1];
const HERO_SLOTS = 5; // 玩家 + 4(有 CP 时它占其中一个)
const BUBBLE_TIME = 1.5;
const BUBBLE_MAX = 2; // 同屏气泡上限
const BUBBLE_MAX_PX = 150; // 气泡屏幕宽度上限(像素)，近景不会巨大化
const LABEL_LIMIT = gfx.mobile ? 5 : 8;
const LABEL_RANGE = 24;
const CULL_RANGE = gfx.cull;
const WAKE_RANGE = gfx.mobile ? 22 : 55; // 尾流只给镜头近处的鸭画(手机 22 米外不画)

const FONT = '600 34px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';

function canvasSprite(width, height, draw, { depthTest = true, order = 10 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest, toneMapped: false, fog: false })
  );
  sprite.renderOrder = order;
  sprite.visible = false;
  return sprite;
}

const measure = (() => {
  const ctx = document.createElement('canvas').getContext('2d');
  return (text) => {
    ctx.font = FONT;
    return Math.ceil(ctx.measureText(text).width);
  };
})();

function makeLabel(duck) {
  const width = measure(duck.name) + 32;
  const special = duck.isPlayer || duck.isPartner;
  const sprite = canvasSprite(width, 52, (ctx) => {
    ctx.font = FONT;
    if (duck.isPlayer) {
      // 主角专属名牌：深色底 + 亮金描边胶囊 + 高亮文字，对比度最高
      ctx.fillStyle = '#14233a';
      ctx.beginPath();
      ctx.roundRect(0, 0, width, 52, 26);
      ctx.fill();
      ctx.strokeStyle = '#ffd21f';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(3, 3, width - 6, 46, 23);
      ctx.stroke();
      ctx.fillStyle = '#fff6c2';
    } else {
      ctx.fillStyle = duck.isPartner ? '#ff5fa2' : 'rgba(12,28,48,0.34)';
      ctx.beginPath();
      ctx.roundRect(0, 0, width, 52, 26);
      ctx.fill();
      ctx.fillStyle = duck.isPartner ? '#ffffff' : 'rgba(255,255,255,0.72)';
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t(duck.name), width / 2, 28);
  }, { depthTest: !special, order: duck.isPlayer ? 31 : special ? 20 : 10 });
  // 路人(前 3 名 / 宿敌)只留极淡小字
  if (!special) sprite.material.opacity = 0.55;
  const h = duck.isPlayer ? 0.46 : duck.isPartner ? 0.42 : 0.26;
  sprite.userData = { size: new THREE.Vector2((h * width) / 52, h), name: duck.name, partner: duck.isPartner };
  return sprite;
}

// 主角头顶高亮倒三角 ▼
function makeArrow() {
  const sprite = canvasSprite(96, 96, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(10, 16);
    ctx.lineTo(86, 16);
    ctx.lineTo(48, 82);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#14233a';
    ctx.stroke();
    ctx.fillStyle = '#ffd21f';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff6c2';
    ctx.stroke();
  }, { depthTest: false, order: 32 });
  sprite.userData.size = 0.5;
  return sprite;
}

// 主角脚底水面光环：亮金 + 青色双环，柔光渐变，呼吸缩放
function makeHeroRing(color, inner) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 128 * inner, 128, 128, 126);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.55, color);
  g.addColorStop(0.7, '#ffffff');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  mesh.renderOrder = 3;
  mesh.visible = false;
  mesh.frustumCulled = false;
  return mesh;
}

// 吐槽气泡：白底圆角框 + 小尾巴
function makeBubble(text) {
  const width = measure(text) + 44;
  const sprite = canvasSprite(width, 76, (ctx) => {
    ctx.font = FONT;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#17324d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(3, 3, width - 6, 56, 24);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(width / 2 - 10, 58);
    ctx.lineTo(width / 2, 73);
    ctx.lineTo(width / 2 + 12, 58);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(width / 2 - 8, 52, 18, 5);
    ctx.fillStyle = '#17324d';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, 33);
  }, { depthTest: false, order: 25 });
  sprite.userData.size = new THREE.Vector2((0.62 * width) / 76, 0.62);
  return sprite;
}

export class DuckRenderer {
  constructor(scene, factory, time) {
    this.scene = scene;
    this.factory = factory;

    const white = new THREE.Color('#ffffff');
    const instanced = (geometry, material, tinted = false) => {
      const mesh = new THREE.InstancedMesh(geometry, material, DUCK_MAX);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; // 逐只剔除在 sync() 里做
      // 首次编译前就建好 instanceColor，着色器才会带上实例颜色
      if (tinted) for (let i = 0; i < DUCK_MAX; i++) mesh.setColorAt(i, white);
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    };
    // 每种造型一套批次；count=0 的批次不会产生绘制调用
    this.batches = {};
    this.allBatches = [];
    for (const model of MODEL_KEYS) {
      const geometry = factory.models[model].lite;
      const add = (geo, material, tinted) => {
        const mesh = instanced(geo, material, tinted);
        this.allBatches.push(mesh);
        return mesh;
      };
      const batch = { body: {}, accessories: {} };
      for (const kind of LITE_KINDS) batch.body[kind] = add(geometry.body, factory.liteBodies[kind], true);
      batch.outline = add(geometry.outline, factory.outlineMaterial);
      batch.beak = add(geometry.beak, factory.beakMaterial);
      batch.eye = add(geometry.eye, factory.eyeMaterial(model));
      batch.pupil = add(geometry.pupil, factory.pupilMaterial);
      if (geometry.tear) {
        batch.tear = add(geometry.tear, factory.tearMaterial);
        batch.tear.renderOrder = 1; // 半透明泪滴要画在眼珠之后
      }
      if (geometry.lid) batch.lid = add(geometry.lid, factory.liteLidMaterial, true);
      for (const acc of Object.keys(ACCESSORIES)) batch.accessories[acc] = add(factory.accessories[model].lite[acc], factory.accessoryMaterials[acc]);
      this.batches[model] = batch;
    }

    this.wakes = new WakeField(scene, DUCK_MAX, time);
    this.heroes = Array.from({ length: HERO_SLOTS }, () => {
      const group = factory.createHeroDuck();
      group.rotation.order = 'YXZ';
      group.visible = false;
      scene.add(group);
      return group;
    });

    this.ringGold = makeHeroRing('#ffc400', 0.52);
    this.ringCyan = makeHeroRing('#27e6d6', 0.4);
    this.arrow = makeArrow();
    this.scene.add(this.ringGold, this.ringCyan, this.arrow);

    this.labels = [];
    this.bubbleCache = new Map(); // 文案 → 闲置精灵
    this.bubbles = new Map(); // duck → { sprite, text, age }
    this.heroSet = new Set();
    this.frustum = new THREE.Frustum();
    this.projection = new THREE.Matrix4();
    this.sphere = new THREE.Sphere(new THREE.Vector3(), 1.6);
    this.dummy = new THREE.Object3D();
    this.dummy.rotation.order = 'YXZ';
    this.local = new THREE.Object3D(); // 动画配饰的局部变换
    this.matrix = new THREE.Matrix4();
    this.centre = new THREE.Vector3();
    this.visible = [];
    this.nearby = [];
  }

  reset(ducks) {
    for (const label of this.labels) if (label) this.#disposeLabel(label);
    // 昵称牌按需创建：几百只鸭时只有镜头近处的才会做出来
    this.labels = new Array(ducks.length).fill(null);
    for (const duck of this.bubbles.keys()) this.#hush(duck);
    this.heroSet.clear();
  }

  #disposeLabel(label) {
    this.scene.remove(label);
    label.material.map.dispose();
    label.material.dispose();
  }

  // 昵称或 CP 身份变化后重做标签
  relabel(duck) {
    const old = this.labels[duck.id];
    if (!old) return;
    if (old.userData.name === duck.name && old.userData.partner === duck.isPartner) return;
    this.#disposeLabel(old);
    this.labels[duck.id] = null;
  }

  say(duck, text, force = false) {
    const current = this.bubbles.get(duck);
    if (!force && current && current.age < 0.8) return; // 别连着刷屏
    this.#hush(duck);
    const pool = this.bubbleCache.get(text) ?? [];
    this.bubbleCache.set(text, pool);
    let sprite = pool.pop();
    if (!sprite) {
      sprite = makeBubble(text);
      this.scene.add(sprite);
    }
    this.bubbles.set(duck, { sprite, text, age: 0 });
  }

  #hush(duck) {
    const bubble = this.bubbles.get(duck);
    if (!bubble) return;
    bubble.sprite.visible = false;
    this.bubbleCache.get(bubble.text).push(bubble.sprite);
    this.bubbles.delete(duck);
  }

  #updateBubbles(dt, camera, player) {
    const live = [];
    for (const [duck, bubble] of this.bubbles) {
      bubble.age += dt;
      if (bubble.age > BUBBLE_TIME) {
        this.#hush(duck);
        continue;
      }
      bubble.sprite.visible = false;
      const ref = player?.position ?? camera.position;
      const near = ref.distanceToSquared(duck.position);
      if (duck === player || (near < 28 * 28 && camera.position.distanceToSquared(duck.position) < 28 * 28)) {
        live.push({ duck, bubble, score: duck === player ? -1 : near });
      }
    }
    // 同屏最多 3 个气泡：玩家自己 + 离玩家最近的
    live.sort((a, b) => a.score - b.score);
    live.length = Math.min(live.length, BUBBLE_MAX);
    for (const { duck, bubble } of live) {
      const { sprite } = bubble;
      sprite.visible = true;
      const pop = Math.min(1, bubble.age * 9);
      const shrink = THREE.MathUtils.clamp(camera.position.distanceTo(duck.position) / 13, 0.65, 1.1);
      const k = shrink * (0.6 + 0.4 * pop);
      sprite.position.set(duck.position.x, duck.position.y + 2.55 * duck.size * V + 0.1, duck.position.z);
      // 锁定最大屏幕像素尺寸：按距离折算世界尺寸，近处不放大
      const dist = Math.max(camera.position.distanceTo(sprite.position), 0.1);
      const pxPerUnit = (this.viewHeight / (2 * Math.tan((camera.fov * Math.PI) / 360) * dist)) || 1;
      const cap = Math.min(1, BUBBLE_MAX_PX / (sprite.userData.size.x * k * pxPerUnit));
      sprite.scale.set(sprite.userData.size.x * k * cap, sprite.userData.size.y * k * cap, 1);
    }
  }

  // 主角三重视觉锚点：脚底呼吸光环 + 头顶跳动 ▼ + 专属名牌(后两者 depthTest:false，被巨鸭/鸭群遮挡也看得见)
  #updateHeroMarks(player, label, camera, time, menuFocus) {
    const on = Boolean(player && !menuFocus);
    this.ringGold.visible = this.ringCyan.visible = on;
    this.arrow.visible = Boolean(on && label);
    if (!on) return;
    const size = player.size * V;
    const breathe = 0.5 + 0.5 * Math.sin(time * 3.2);
    const y = (Number.isFinite(player.waterY) ? player.waterY : 0) + 0.1;
    this.ringGold.position.set(player.position.x, y, player.position.z);
    this.ringCyan.position.set(player.position.x, y + 0.01, player.position.z);
    const rg = (3.0 + 0.5 * breathe) * size;
    const rc = (2.3 + 0.5 * (1 - breathe)) * size;
    this.ringGold.scale.set(rg, 1, rg);
    this.ringCyan.scale.set(rc, 1, rc);
    this.ringGold.material.opacity = 0.65 + 0.3 * breathe;
    this.ringCyan.material.opacity = 0.55 + 0.35 * (1 - breathe);
    this.ringGold.rotation.y = time * 0.6;
    this.ringCyan.rotation.y = -time * 0.9;
    if (!label) return;
    // 名牌与箭头：随距离缩放，保持屏幕上大小稳定
    const dist = camera.position.distanceTo(label.position);
    const k = THREE.MathUtils.clamp(dist / 12, 0.6, 1.6);
    label.scale.set(label.userData.size.x * k, label.userData.size.y * k, 1);
    const bounce = Math.sin(time * 7) * 0.14 * k;
    const a = this.arrow.userData.size * k;
    this.arrow.scale.set(a, a, 1);
    this.arrow.position.set(label.position.x, label.position.y + label.userData.size.y * k * 0.5 + a * 0.5 + 0.08 + bounce, label.position.z);
  }

  // 高模名额给玩家和离镜头最近的几只；已是高模的略占优势，避免来回闪换
  #pickHeroes(camera) {
    for (const item of this.visible) {
      item.score = item.duck.isPlayer ? -3 : item.duck.isPartner ? -2 : camera.position.distanceTo(item.duck.position) - (this.heroSet.has(item.duck) ? 1.2 : 0);
    }
    this.visible.sort((a, b) => a.score - b.score);
    this.heroSet = new Set(this.visible.slice(0, HERO_SLOTS).map((item) => item.duck));
  }

  // menuFocus 不为空时(选装界面)隐藏玩家周围的鸭，避免挡镜头
  sync(ducks, camera, menuFocus, time, dt, viewHeight = 800) {
    this.viewHeight = viewHeight;
    camera.updateMatrixWorld();
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projection);

    this.visible.length = 0;
    // 先全部藏起：联机时鸭子会离开近景列表，它的昵称牌不能留在原地
    for (const label of this.labels) if (label) label.visible = false;
    for (const duck of ducks) {
      if (menuFocus && !duck.isPlayer) {
        const dx = duck.position.x - menuFocus.x;
        const dz = duck.position.z - menuFocus.z;
        if (dx * dx + dz * dz < 36) continue;
      }
      // 超过剔除距离的鸭已经被雾吃得差不多了，不进入渲染
      if (duck.position.distanceToSquared(camera.position) > CULL_RANGE * CULL_RANGE) continue;
      this.sphere.center.copy(duck.position).y += 0.8;
      this.sphere.radius = 1.6 * duck.size * V;
      if (this.frustum.intersectsSphere(this.sphere)) this.visible.push({ duck, score: 0 });
    }
    this.#pickHeroes(camera);

    const { dummy, factory } = this;
    for (const mesh of this.allBatches) mesh.count = 0;
    this.wakes.begin();
    const push = (mesh, color) => {
      if (color) mesh.setColorAt(mesh.count, color);
      mesh.setMatrixAt(mesh.count++, dummy.matrix);
    };

    let heroIndex = 0;
    let heroLabel = null;
    this.nearby.length = 0;
    const player = ducks.find((d) => d.isPlayer); // 观赛镜头下自己的鸭可能被剔出列表，所以下面都按可空处理

    for (const { duck } of this.visible) {
      // 尾流：只跟航向走，不随打转旋转
      dummy.position.set(duck.position.x, 0, duck.position.z);
      dummy.rotation.set(0, duck.heading, 0);
      // 漂移时尾迹条带更宽更长(横向 ×1.7、纵向 ×1.5)，强度提高
      const dw = duck.drift ? 1.7 : 1;
      dummy.scale.set(duck.size * V * dw, duck.size * V, duck.size * V * (duck.drift ? 1.5 : 1));
      dummy.updateMatrix();
      const strength = menuFocus && duck.isPlayer ? 0.28 : THREE.MathUtils.clamp((duck.vs - 3) / 14, 0, 1) * (duck.turbo > 0 || duck.drift ? 1.5 : 0.8);
      if (duck.lift < 0.4 && (duck.isPlayer || duck.position.distanceToSquared(camera.position) < WAKE_RANGE * WAKE_RANGE)) this.wakes.push(dummy.matrix, strength, duck.isPlayer && !menuFocus);

      dummy.position.copy(duck.position);
      dummy.rotation.set(duck.pitch, duck.yaw, duck.roll);
      const { scaleXZ, scaleY } = duck.spring;
      // 起步瞬间的 Q 弹拉伸
      const stretch = duck.dash > 0 ? Math.sin(Math.PI * (1 - duck.dash / 0.35)) : 0;
      const size = duck.size * V;
      // DIY 体型比例(大头/胖墩)：整体缩放，挂件跟着一起缩，不会穿模
      const [px, py, pz] = duck.skin === 'diy' ? proportionOf() : UNIT;
      dummy.scale.set(scaleXZ * size * px * (1 - stretch * 0.14), scaleY * size * py * (1 - stretch * 0.16), scaleXZ * size * pz * (1 + stretch * 0.34));
      // 空翻时绕身体中心转，而不是绕脚底
      if (duck.flip) {
        this.centre.set(0, 0.75 * size, 0);
        dummy.position.add(this.centre).sub(this.centre.applyEuler(dummy.rotation));
      }
      dummy.updateMatrix();

      const model = duck.faceModel ?? duck.model; // 打转后临时换表情
      if (this.heroSet.has(duck) && heroIndex < HERO_SLOTS) {
        const hero = this.heroes[heroIndex++];
        hero.visible = true;
        hero.position.copy(dummy.position);
        hero.rotation.copy(dummy.rotation);
        hero.scale.copy(dummy.scale);
        factory.applyLook(hero, model, duck.skin, duck.finish, duck.accessories, duck.bare);
        hero.userData.special?.update(time, duck);
        factory.animateAccessories(hero, time, duck.phase);
      } else {
        const batch = this.batches[model];
        push(batch.body[liteKind(duck.skin, duck.finish)], factory.liteColor(duck.skin, duck.finish));
        push(batch.beak);
        push(batch.eye);
        push(batch.pupil);
        if (batch.tear) push(batch.tear);
        if (batch.lid) push(batch.lid, factory.lidColors[duck.skin]);
        if (duck.finish === 'toon' && duck.skin !== 'porcelain') push(batch.outline);
        for (const key of duck.accessories) {
          const mesh = batch.accessories[key];
          const { anim } = ACCESSORIES[key];
          if (!anim) {
            push(mesh);
            continue;
          }
          const { local } = this;
          local.position.copy(mesh.geometry.userData.pivot);
          accessoryMotion(anim, time, duck.phase, local.rotation);
          local.updateMatrix();
          mesh.setMatrixAt(mesh.count++, this.matrix.multiplyMatrices(dummy.matrix, local.matrix));
        }
      }

      // 手机：只给玩家、前 3 名、玩家 45 m 内的鸭子建昵称牌，其余一律不建、不更新
      // 路人 AI 一律不显示昵称：只保留前 3 名与宿敌的极淡小字，免得满屏文字遮挡
      const top3 = duck.rank <= 3 || duck.id === player?.nemesisId;
      if (!(duck.isPlayer || duck.isPartner) && !top3) continue;
      let label = this.labels[duck.id];
      if (!label) {
        label = this.labels[duck.id] = makeLabel(duck);
        this.scene.add(label);
      }
      // 昵称改了(批量起名/DIY)：重做
      if (label.userData.name !== duck.name) {
        this.#disposeLabel(label);
        label = this.labels[duck.id] = makeLabel(duck);
        this.scene.add(label);
      }
      const tall = duck.accessories.some((a) => ACCESSORIES[a].slot === 'head' || ACCESSORIES[a].slot === 'above');
      label.position.set(duck.position.x, duck.position.y + (tall ? 2.1 : 1.8) * duck.size * V * (duck.skin === 'diy' ? proportionOf()[1] : 1), duck.position.z);
      // 近处标签按距离缩小，避免糊脸
      const shrink = THREE.MathUtils.clamp(camera.position.distanceTo(label.position) / 14, 0.5, 1);
      label.scale.set(label.userData.size.x * shrink, label.userData.size.y * shrink, 1);
      if (duck.isPlayer || duck.isPartner) {
        label.visible = !menuFocus;
        if (duck.isPlayer) heroLabel = label;
      } else if (!menuFocus && player && duck.s > player.s - 3 && duck.position.distanceToSquared(player.position) > 6) {
        // 贴着玩家的鸭不显示昵称，免得盖住自己
        const d = camera.position.distanceToSquared(duck.position);
        if (top3) this.nearby.push({ label, d: 0 });
        else if (d < LABEL_RANGE * LABEL_RANGE) this.nearby.push({ label, d });
      }
    }

    this.#updateHeroMarks(player, heroLabel, camera, time, menuFocus);
    for (; heroIndex < HERO_SLOTS; heroIndex++) this.heroes[heroIndex].visible = false;
    this.nearby.sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(LABEL_LIMIT, this.nearby.length); i++) this.nearby[i].label.visible = true;
    for (const mesh of this.allBatches) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.wakes.end();
    this.#updateBubbles(dt, camera, player);
  }
}
