// 河道视觉：起伏水面(与 Track.getWaveHeight 同一波形)、鸭子尾流、两岸、护栏、浮标、拱门、机关水纹
import { gfx } from './gfx.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RACE, SIGN, RAMP } from './config.js';
import { WAVE_GLSL, getWaveHeight } from './Track.js';
import { grassTexture } from './Textures.js';

const CHUNK = 60; // 沿河分块长度：只常驻镜头前后窗口内的分段
const BEHIND = 130; // 镜头身后保留的距离
const AHEAD = 300; // 镜头前方预生成的距离
const BUOY_GAP = 14;
const FLOW = 13;  // 水纹顺流速度(米/秒)，与鸭速同比例下调
const BANK_Y = 1.2; // 岸边高度，要高过涌浪

const NOISE_GLSL = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(0.3183099, 0.3678794)); p += dot(p, p.yx + 19.19); return fract(p.x * p.y * 95.4337); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }
`;

function woodTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#b7773f';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = Math.random() < 0.5 ? 'rgba(90,48,20,0.35)' : 'rgba(255,214,160,0.22)';
    g.lineWidth = 1 + Math.random() * 2;
    const y = Math.random() * 128;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(40, y + Math.random() * 8 - 4, 90, y + Math.random() * 8 - 4, 128, y);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = gfx.aniso;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// 招牌贴图：默认画文字；配置了 imageUrl 则加载图片覆盖(加载失败保留文字)
export function createSignTexture({ text, imageUrl, background, color }) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 224;
  const g = c.getContext('2d');
  g.fillStyle = background;
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 12;
  g.strokeRect(18, 18, c.width - 36, c.height - 36);
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = 130;
  do {
    g.font = `900 ${size}px "Arial Rounded MT Bold", "PingFang SC", "Microsoft YaHei", sans-serif`;
    size -= 6;
  } while (g.measureText(text).width > c.width - 110 && size > 30);
  g.fillText(text, c.width / 2, c.height / 2 + 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = gfx.aniso;
  if (imageUrl) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      g.drawImage(img, 0, 0, c.width, c.height);
      tex.needsUpdate = true;
    };
    img.src = imageUrl;
  }
  return tex;
}

export class River {
  constructor(scene, track) {
    this.patrols = [];
    this.scene = scene;
    this.track = track;
    this.time = { value: 0 };
    this.scroll = { value: 0 }; // 水纹流动相位(开闸泄洪时跑得更快)
    this.arches = []; // 供相机穿门时压低机位(切换赛程时原地更新，相机持有同一个数组)
    this.wood = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.75 });
    this.group = null;
    this.groundPos = new THREE.Vector3();
    this.rebuild();
  }

  // 切换赛程后重置河道：旧网格全部释放，之后按镜头位置分段(CHUNK)生成/回收，
  // 所以 100 km 的赛程也只常驻镜头前后 ~400 m 的网格
  rebuild() {
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((o) => {
        o.geometry?.dispose();
        if (o.material && o.material !== this.wood) o.material.dispose?.();
      });
    }
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.chunks = new Map(); // 分段序号 → { group, zones }
    this.arches.length = 0;
    this.patrols = [];
    this.focusS = 0;
    this.chunksBuilt = 0;

    this.#prepareWater();
    this.#prepareBanks();
    this.#prepareRails();
    this.#prepareScenery();
    this.#prepareRamps();
    this.#buildBuoys();

    const { startS, finishS } = RACE;
    this.#buildGantry(startS + 3, SIGN);
    const span = finishS - startS;
    [['1 / 4', '#2fbf8f', 0.25], ['半 程', '#4a8dff', 0.5]].forEach(([text, background, k]) =>
      this.#buildGantry(startS + span * k, { text, background, color: '#ffffff' })
    );
    this.#buildGantry(finishS - RACE.sprintBanner, { text: '最后 300 米', background: '#ff8a2e', color: '#ffffff' });
    this.#buildGantry(finishS, { text: 'FINISH', background: '#243b73', color: '#ffe14d' });
    this.#buildLine(startS + 1);
    this.#buildLine(finishS);
    this.#buildZoneMaterials();
    this.ensure(startS, true);
  }

  // 保证 focusS 前后的分段都已生成；force 时一口气补齐，否则每帧最多补 2 段，避免卡顿
  ensure(focusS, force = false) {
    const last = Math.floor((this.track.length - 1) / CHUNK);
    const lo = Math.max(0, Math.floor((focusS - BEHIND) / CHUNK));
    const hi = Math.min(last, Math.floor((focusS + AHEAD) / CHUNK));
    let budget = force ? Infinity : 2;
    // 先补离镜头近的(前方优先)，再回收窗口外的
    const order = [];
    for (let i = lo; i <= hi; i++) order.push(i);
    order.sort((a, b) => Math.abs(a * CHUNK + CHUNK / 2 - focusS) - Math.abs(b * CHUNK + CHUNK / 2 - focusS));
    for (const i of order) {
      if (this.chunks.has(i)) continue;
      if (budget-- <= 0) break;
      this.#buildChunk(i);
    }
    for (const [i, chunk] of this.chunks) {
      if (i < lo - 1 || i > hi + 1) this.#freeChunk(i, chunk);
    }
  }

  #buildChunk(index) {
    const s0 = index * CHUNK;
    const s1 = Math.min(this.track.length, s0 + CHUNK);
    const group = new THREE.Group();
    this.#chunkWater(s0, s1, group);
    this.#chunkBanks(s0, s1, group);
    this.#chunkRails(s0, group);
    this.#chunkScenery(s0, group);
    const zones = new THREE.Group();
    group.add(zones);
    const chunk = { group, zones, patrols: [] };
    this.#fillZones(chunk, s0, s1);
    this.group.add(group);
    this.chunks.set(index, chunk);
    this.chunksBuilt++;
  }

  #freeChunk(index, chunk) {
    this.group.remove(chunk.group);
    chunk.group.traverse((o) => {
      o.geometry?.dispose();
      if (o.isInstancedMesh) o.dispose?.();
    });
    for (const p of chunk.patrols) {
      const at = this.patrols.indexOf(p);
      if (at >= 0) this.patrols.splice(at, 1);
    }
    this.chunks.delete(index);
  }

  // 沿河铺一条带状网格
  #ribbon(s0, s1, l0, l1, acrossSegments, y, colorFn) {
    const positions = [];
    const river = [];
    const colors = [];
    const curves = [];
    const indices = [];
    const along = Math.ceil((s1 - s0) / 0.75);
    const v = new THREE.Vector3();
    for (let i = 0; i <= along; i++) {
      const s = s0 + (i / along) * (s1 - s0);
      for (let j = 0; j <= acrossSegments; j++) {
        const k = j / acrossSegments;
        const a = typeof l0 === 'function' ? l0(s) : l0;
        const b = typeof l1 === 'function' ? l1(s) : l1;
        const l = a + (b - a) * k;
        this.track.toWorld(s, l, v, typeof y === 'function' ? y(k) : y);
        positions.push(v.x, v.y, v.z);
        river.push(s, l);
        curves.push(this.track.curveAt(s));
        if (colorFn) colors.push(...colorFn(k, s).toArray());
      }
    }
    const row = acrossSegments + 1;
    for (let i = 0; i < along; i++) {
      for (let j = 0; j < acrossSegments; j++) {
        const a = i * row + j;
        indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aRiver', new THREE.Float32BufferAttribute(river, 2));
    geo.setAttribute('aCurve', new THREE.Float32BufferAttribute(curves, 1));
    if (colorFn) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  #waterShader(fragmentShader, { lift = 0, ...extra } = {}) {
    const material = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
      vertexShader: /* glsl */ `
        attribute vec2 aRiver;
        attribute float aCurve;
        uniform float uTime;
        uniform float uLift;
        varying float vCurve;
        varying vec2 vRiver;
        varying vec2 vLocal;
        varying vec3 vWorld;
        #include <fog_pars_vertex>
        ${WAVE_GLSL}
        void main() {
          vRiver = aRiver;
          vCurve = aCurve;
          vLocal = uv;
          vec3 p = position;
          p.y += getWaveHeight(p.xz, uTime) + uLift;
          vWorld = p;
          vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uScroll;
        varying vec2 vRiver;
        varying vec2 vLocal;
        varying vec3 vWorld;
        varying float vCurve;
        #include <fog_pars_fragment>
        ${NOISE_GLSL}
        ${fragmentShader}
      `,
      fog: true,
      side: THREE.DoubleSide,
      ...extra
    });
    material.uniforms.uTime = this.time; // 共享时间
    material.uniforms.uScroll = this.scroll;
    material.uniforms.uLift = { value: lift };
    return material;
  }

  #prepareWater() {
    const material = this.#waterShader(/* glsl */ `
      ${WAVE_GLSL}
      void main() {
        float s = vRiver.x, l = vRiver.y, t = uTime, sc = uScroll;
        vec2 p = vWorld.xz;

        // 大浪的解析坡度(差分) + 两层顺流高速滑动的细水纹
        const float e = 0.3;
        float h = getWaveHeight(p, t);
        vec2 slope = vec2(getWaveHeight(p + vec2(e, 0.0), t) - h, getWaveHeight(p + vec2(0.0, e), t) - h) / e;
        float flow = s - sc * ${FLOW.toFixed(1)};
        float r1 = noise(vec2(l * 1.5, flow * 0.85));
        float r2 = noise(vec2(l * 3.4 + 9.0, (s - sc * ${(FLOW * 1.5).toFixed(1)}) * 1.6));
        vec2 ripple = vec2(r1 - 0.5, r2 - 0.5) * 0.34;
        vec3 n = normalize(vec3(-slope.x + ripple.x, 1.0, -slope.y + ripple.y));

        vec3 view = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - max(dot(n, view), 0.0), 3.0);
        float edge = abs(l) / (${RACE.halfWidth.toFixed(2)} * ${this.#widthGLSL()});
        vec3 color = mix(vec3(0.015, 0.36, 0.62), vec3(0.09, 0.62, 0.70), smoothstep(0.25, 1.0, edge));
        color += vec3(0.05, 0.20, 0.20) * clamp(h * 2.2, -0.35, 1.0); // 浪峰透亮、浪谷深
        color = mix(color, vec3(0.5, 0.8, 0.98), fresnel * 0.58);
        color += vec3(0.08, 0.16, 0.2) * smoothstep(0.55, 0.9, r1);

        // 白色流线：沿流向拉得很长、快速后掠
        float lineA = noise(vec2(l * 2.3, flow * 0.13));
        float lineB = noise(vec2(l * 4.1 + 31.0, (s - sc * ${(FLOW * 1.7).toFixed(1)}) * 0.2));
        float streak = smoothstep(0.73, 0.88, lineA) * smoothstep(0.25, 0.7, r2) + smoothstep(0.8, 0.93, lineB) * 0.6;
        color = mix(color, vec3(0.82, 0.95, 1.0), clamp(streak, 0.0, 1.0) * 0.46);

        // 岸边浪花(涌浪经过时扑得更宽) + 浪峰白沫
        float surge = surgeAt(p, t);
        float froth = noise(vec2(l * 5.0, (s - sc * 5.0) * 2.1));
        float shore = smoothstep(0.80, 0.98, edge + (noise(vec2(l * 2.0, (s - sc * 3.5) * 0.9)) - 0.5) * 0.3 + surge * 0.12);
        float crest = smoothstep(0.55, 0.98, surge) * smoothstep(0.34, 0.72, froth * 0.6 + r1 * 0.4);
        float foam = clamp(shore * (0.55 + froth * 0.7) + crest, 0.0, 1.0);
        color = mix(color, vec3(0.94, 0.99, 1.0), foam * 0.9);
        color += vec3(0.1, 0.18, 0.2) * surge;
        // 涌浪前沿压一道深色浪谷、浪脊一条亮线，跟随视角也能看出立体感
        float trough = surgeAt(p - vec2(0.0, 4.2), t);
        color *= 1.0 - 0.34 * trough * (1.0 - surge);
        color = mix(color, vec3(0.96, 1.0, 1.0), smoothstep(0.9, 0.995, surge) * (0.45 + 0.4 * froth));

        // 弯道：指向下游、尖端偏向弯心的发光箭头
        float bend = smoothstep(0.011, 0.026, abs(vCurve));
        if (bend > 0.0) {
          float x = l + sign(vCurve) * 1.2;
          float k = fract((s + abs(x) * 1.05) / 6.0 - t * 1.5);
          float body = smoothstep(0.5, 0.56, k) * (1.0 - smoothstep(0.76, 0.82, k));
          float halo = smoothstep(0.36, 0.55, k) * (1.0 - smoothstep(0.77, 0.96, k));
          float span = 1.0 - smoothstep(2.1, 2.4, abs(x));
          color = mix(color, vec3(1.0, 0.86, 0.18), body * span * bend * 0.92);
          color += vec3(0.55, 0.36, 0.0) * halo * span * bend * 0.45;
        }

        vec3 sun = normalize(vec3(0.35, 0.75, 0.45));
        color += vec3(1.0, 0.96, 0.84) * pow(max(dot(reflect(-sun, n), view), 0.0), 90.0) * 0.85;

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `);
    // 水面保持不透明，果冻鸭的折射缓冲里才能采到它
    this.waterMat = material;
    this.foamMat = this.#waterShader(/* glsl */ `
      void main() {
        float s = vRiver.x, l = vRiver.y, t = uTime;
        float d = abs(l) - ${RACE.halfWidth.toFixed(2)} * ${this.#widthGLSL()}; // 离水线的米数(>0 在岸侧)
        float lap = 0.28 * sin(t * 1.7 + s * 0.55) + (noise(vec2(s * 0.8 - t * 0.9, 3.0)) - 0.5) * 0.4;
        float front = 1.0 - smoothstep(0.0, 0.16, abs(d - 0.05 - lap * 0.5)); // 一道来回拍岸的浪线
        float body = smoothstep(-0.7, 0.15, d) * (1.0 - smoothstep(0.3, 0.46, d));
        float bubbles = smoothstep(0.38, 0.72, noise(vec2(s * 3.2 - t * 1.6, l * 7.0)));
        float a = clamp(body * (0.35 + 0.55 * bubbles) + front * 0.55, 0.0, 1.0) * 0.9;
        gl_FragColor = vec4(vec3(0.96, 1.0, 1.0), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `, { lift: 0.05, transparent: true, depthWrite: false });
  }

  #chunkWater(s0, s1, group) {
    const half = (s) => this.track.halfAt(s) + 0.45;
    group.add(new THREE.Mesh(this.#ribbon(s0, s1, (s) => -half(s), half, gfx.mobile ? 14 : 20, 0), this.waterMat));
    // 栅栏下方的岸边白沫：贴水面的半透明条带，随时间涌动
    for (const side of [-1, 1]) {
      const a = (s) => side * (this.track.halfAt(s) - 0.7);
      const b = (s) => side * (this.track.halfAt(s) + 0.45);
      const strip = new THREE.Mesh(this.#ribbon(s0, s1, side < 0 ? b : a, side < 0 ? a : b, 4, 0), this.foamMat);
      strip.renderOrder = 2;
      group.add(strip);
    }
  }

  // 到中心线的最近距离：只扫描 s 附近 ±240 米的采样点(河道不会和自己的远处相邻——超长赛程的相邻直道相隔 400 m 以上)
  #distanceToRiver(x, z, s) {
    let best = Infinity;
    const { px, pz, count, step } = this.track;
    const stride = Math.max(1, Math.round(2 / step));
    const from = Math.max(0, Math.floor((s - 240) / step / stride) * stride);
    const to = Math.min(count, Math.ceil((s + 240) / step));
    for (let i = from; i < to; i += stride) {
      const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  #landHeight(distance) {
    return BANK_Y + Math.max(0, distance - this.track.halfWidth - 8) * 0.12;
  }

  // 冲刺段收窄的 GLSL 因子(与 Track.halfAt 同一条曲线)
  #widthGLSL() {
    const { narrowFrom: a, narrowTo: b } = this.track;
    return `(1.0 - ${(1 - RACE.sprintNarrow).toFixed(3)} * smoothstep(${a.toFixed(2)}, ${b.toFixed(2)}, s))`;
  }

  #prepareBanks() {
    this.grassMap = grassTexture();
    this.bankMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.grassMap, roughness: 0.95, side: THREE.DoubleSide });
    const groundMap = this.grassMap.clone();
    groundMap.repeat.set(150, 150);
    groundMap.needsUpdate = true;
    this.groundMat = new THREE.MeshStandardMaterial({ color: '#6cbf4b', map: groundMap, roughness: 1 });
    // 跟随镜头的大地面：不再按整条河的包围盒铺一整张
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), this.groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.frustumCulled = false;
    this.group.add(this.ground);
  }

  #chunkBanks(s0, s1, group) {
    const w = this.track.halfWidth;
    const innerAt = (s) => this.track.halfAt(s) + 0.38;
    const sand = new THREE.Color('#e8cd8f');
    const grass = new THREE.Color('#6cbf4b');
    const grassDark = new THREE.Color('#4a9e3f');
    const tint = (k, s) => (k < 0.07 ? sand : Math.sin(s * 0.21 + k * 9) > 0.35 ? grassDark : grass);
    const width = 20;
    for (const side of [-1, 1]) {
      const geo = this.#ribbon(
        s0, s1,
        side < 0 ? (s) => -innerAt(s) - width : innerAt,
        side < 0 ? (s) => -innerAt(s) : (s) => innerAt(s) + width,
        16, 0,
        (k, s) => tint(side < 0 ? 1 - k : k, s)
      );
      const position = geo.attributes.position;
      const river = geo.attributes.aRiver;
      for (let i = 0; i < position.count; i++) {
        const offset = Math.abs(river.getY(i));
        const inner = innerAt(river.getX(i));
        const lip = offset < inner + 0.1;
        const d = this.#distanceToRiver(position.getX(i), position.getZ(i), river.getX(i));
        // 另一段河道离得更近：按那段的距离决定，落在水里就沉下去
        const wet = !lip && d < this.track.halfAt(river.getX(i)) + 0.2;
        position.setY(i, lip ? -0.5 : wet ? -0.9 : this.#landHeight(Math.min(d, offset + (w - this.track.halfAt(river.getX(i))))));
      }
      // 草纹贴图按世界坐标平铺(1 张 = 约 6 米)，接缝处连续
      const uv = new Float32Array(position.count * 2);
      for (let i = 0; i < position.count; i++) {
        uv[i * 2] = position.getX(i) / 6;
        uv[i * 2 + 1] = position.getZ(i) / 6;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.deleteAttribute('aRiver');
      geo.deleteAttribute('aCurve');
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      group.add(new THREE.Mesh(geo, this.bankMat));
    }
  }

  #prepareRails() {
    const postGeo = new THREE.CylinderGeometry(0.16, 0.19, 2.0, 8);
    postGeo.translate(0, 0.7, 0);
    const capGeo = new THREE.SphereGeometry(0.17, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    capGeo.translate(0, 1.7, 0);
    this.postGeo = mergeGeometries([postGeo, capGeo]);
    this.beamGeo = new THREE.BoxGeometry(0.13, 0.15, 1);
  }

  #chunkRails(s0, group) {
    const spacing = 2.4;
    const dummy = new THREE.Object3D();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const perChunk = Math.round(CHUNK / spacing);
    const posts = new THREE.InstancedMesh(this.postGeo, this.wood, perChunk * 2);
    const beams = new THREE.InstancedMesh(this.beamGeo, this.wood, perChunk * 4);
    let p = 0;
    let q = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < perChunk; i++) {
        const s = s0 + i * spacing;
        const l = side * (this.track.halfAt(s) + 0.3);
        this.track.toWorld(s, l, dummy.position);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(p++, dummy.matrix);
        for (const y of [1.2, 1.55]) {
          this.track.toWorld(s, l, a, y);
          this.track.toWorld(s + spacing, side * (this.track.halfAt(s + spacing) + 0.3), b, y);
          dummy.position.addVectors(a, b).multiplyScalar(0.5);
          dummy.scale.set(1, 1, a.distanceTo(b));
          dummy.lookAt(b);
          dummy.updateMatrix();
          beams.setMatrixAt(q++, dummy.matrix);
        }
      }
    }
    posts.computeBoundingSphere();
    beams.computeBoundingSphere();
    group.add(posts, beams);
  }

  #prepareScenery() {
    const crown = new THREE.IcosahedronGeometry(1, gfx.mobile ? 0 : 1);
    crown.translate(0, 1.9, 0);
    const trunk = new THREE.CylinderGeometry(0.17, 0.24, 1.4, 6);
    trunk.translate(0, 0.7, 0);
    this.crownGeo = crown;
    this.trunkGeo = trunk;
    this.crownMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    this.trunkMat = new THREE.MeshStandardMaterial({ color: '#8a5a34', roughness: 1 });
    this.palette = ['#2f9e52', '#57b84a', '#8ccf4d', '#ff9ec0', '#ffc94d'].map((c) => new THREE.Color(c));
  }

  #chunkScenery(start, group) {
    const dummy = new THREE.Object3D();
    const perChunk = gfx.mobile ? 14 : 22;
    const { palette } = this;
    const crowns = new THREE.InstancedMesh(this.crownGeo, this.crownMat, perChunk);
    const trunks = new THREE.InstancedMesh(this.trunkGeo, this.trunkMat, perChunk);
    for (let i = 0; i < perChunk; i++) {
      const side = i % 2 ? 1 : -1;
      const dist = 2.5 + Math.random() * 11;
      this.track.toWorld(start + Math.random() * CHUNK, side * (this.track.halfWidth + dist), dummy.position);
      const d = this.#distanceToRiver(dummy.position.x, dummy.position.z, start + CHUNK / 2);
      dummy.position.y = this.#landHeight(Math.min(d, this.track.halfWidth + dist)) - 0.15;
      dummy.scale.setScalar(d < this.track.halfWidth + 2 ? 0 : 0.65 + Math.random() * 0.75);
      dummy.rotation.set(0, Math.random() * 6.28, 0);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      trunks.setMatrixAt(i, dummy.matrix);
      crowns.setColorAt(i, palette[Math.random() < 0.82 ? Math.floor(Math.random() * 3) : 3 + Math.floor(Math.random() * 2)]);
    }
    crowns.computeBoundingSphere();
    trunks.computeBoundingSphere();
    group.add(crowns, trunks);
  }

  // 两侧红白浮标，随波起伏(每帧只更新相机附近的几十个)
  #buildBuoys() {
    const body = new THREE.SphereGeometry(0.27, 12, 9).toNonIndexed();
    const pos = body.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const red = new THREE.Color('#ff4152');
    const white = new THREE.Color('#ffffff');
    for (let i = 0; i < pos.count; i += 3) {
      const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
      for (let k = 0; k < 3; k++) (Math.abs(y) < 0.09 ? white : red).toArray(colors, (i + k) * 3);
    }
    body.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.buoys = [];
    for (let s = RACE.startS + 12; s < RACE.finishS; s += BUOY_GAP) {
      for (const side of [-1, 1]) {
        this.buoys.push({ s, position: this.track.toWorld(s, side * (this.track.halfAt(s) + 0.02)) });
      }
    }
    this.buoyMesh = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 }), this.buoys.length);
    this.buoyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.buoyMesh.frustumCulled = false;
    this.buoyMesh.count = 0;
    this.dummy = new THREE.Object3D();
    this.group.add(this.buoyMesh);
  }

  #buildGantry(s, sign) {
    const group = new THREE.Group();
    const w = this.track.halfAt(s) + 0.55;
    const postGeo = new THREE.CylinderGeometry(0.28, 0.34, 10, 12);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, this.wood);
      post.position.set(side * w, 4.2, 0);
      group.add(post);
    }
    for (const y of [6.15, 9.05]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 0.7, 0.28, 0.34), this.wood);
      beam.position.y = y;
      group.add(beam);
    }
    const material = new THREE.MeshBasicMaterial({ map: createSignTexture(sign), toneMapped: false });
    const geo = new THREE.PlaneGeometry(12, 2.625);
    for (const facing of [Math.PI, 0]) {
      const board = new THREE.Mesh(geo, material);
      board.position.set(0, 7.6, facing ? -0.04 : 0.04);
      board.rotation.y = facing;
      group.add(board);
    }
    this.track.toWorld(s, 0, group.position);
    group.rotation.y = this.track.headingAt(s);
    this.group.add(group);
    this.arches.push(s);
  }

  #buildLine(s) {
    const material = this.#waterShader(
      /* glsl */ `
        void main() {
          float c = mod(floor(vRiver.x / 0.6) + floor(vRiver.y / 0.65), 2.0);
          gl_FragColor = vec4(vec3(c), 0.62);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
      { transparent: true, depthWrite: false, lift: 0.03 }
    );
    this.group.add(new THREE.Mesh(this.#patch(s, 0, 0.6, this.track.halfWidth, 4, 40), material));
  }

  // 以 (s,l) 为中心的矩形贴片，uv 归一化到 -1..1
  #patch(s, l, halfS, halfL, segS, segL) {
    const positions = [];
    const river = [];
    const uvs = [];
    const indices = [];
    const v = new THREE.Vector3();
    for (let i = 0; i <= segS; i++) {
      const u = (i / segS) * 2 - 1;
      for (let j = 0; j <= segL; j++) {
        const w = (j / segL) * 2 - 1;
        this.track.toWorld(s + u * halfS, l + w * halfL, v);
        positions.push(v.x, v.y, v.z);
        river.push(s + u * halfS, l + w * halfL);
        uvs.push(w, u);
      }
    }
    for (let i = 0; i < segS; i++) {
      for (let j = 0; j < segL; j++) {
        const a = i * (segL + 1) + j;
        indices.push(a, a + 1, a + segL + 1, a + 1, a + segL + 2, a + segL + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aRiver', new THREE.Float32BufferAttribute(river, 2));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    return geo;
  }

  #buildZoneMaterials() {
    const decal = { transparent: true, depthWrite: false, lift: 0.045 };
    this.whirlMaterial = this.#waterShader(
      /* glsl */ `
        void main() {
          float r = length(vLocal);
          if (r > 1.0) discard;
          float angle = atan(vLocal.y, vLocal.x);
          float spiral = sin(angle * 3.0 + r * 11.0 + uTime * 8.0);
          vec3 color = mix(vec3(0.0, 0.015, 0.12), vec3(0.04, 0.2, 0.55), r);
          color = mix(color, vec3(0.75, 0.9, 1.0), smoothstep(0.55, 1.0, spiral) * smoothstep(0.12, 0.55, r));
          gl_FragColor = vec4(color, (1.0 - smoothstep(0.74, 1.0, r)) * 0.94);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
      decal
    );
    this.laneMaterial = this.#waterShader(
      /* glsl */ `
        void main() {
          float dash = step(0.5, fract(vRiver.y / 0.9 - uTime * 0.6));
          float line = 1.0 - smoothstep(0.1, 0.22, abs(abs(vLocal.y) - 0.75));
          float soft = (1.0 - smoothstep(0.8, 1.0, abs(vLocal.x))) * (1.0 - smoothstep(0.7, 1.0, abs(vLocal.y)));
          gl_FragColor = vec4(0.35, 0.55, 1.0, soft * 0.16 + line * dash * 0.55);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
      { transparent: true, depthWrite: false, lift: 0.035 }
    );
    this.rapidMaterial = this.#waterShader(
      /* glsl */ `
        void main() {
          float side = 1.0 - smoothstep(0.7, 1.0, abs(vLocal.x));
          float ends = 1.0 - smoothstep(0.78, 1.0, abs(vLocal.y));
          // 指向下游的一串箭头
          float k = fract((vRiver.x + abs(vLocal.x) * 1.6) / 2.6 - uTime * 3.2);
          float arrow = smoothstep(0.5, 0.62, k) * (1.0 - smoothstep(0.86, 0.96, k));
          float froth = smoothstep(0.62, 0.85, noise(vec2(vRiver.y * 4.0, (vRiver.x - uTime * 16.0) * 0.7)));
          vec3 color = mix(vec3(0.18, 0.95, 0.92), vec3(1.0), max(arrow * 0.85, froth));
          float alpha = (0.3 + arrow * 0.55 + froth * 0.35) * side * ends;
          gl_FragColor = vec4(color, alpha);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
      decal
    );
  }

  // 分段内的机关水纹
  // 飞跃跳台：共享几何体与材质，只在对应分段里摆放
  #prepareRamps() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const g = canvas.getContext('2d');
    g.fillStyle = '#ffd21f';
    g.strokeStyle = '#7a4a00';
    g.lineWidth = 6;
    g.lineJoin = 'round';
    for (const y of [10, 52]) {
      g.beginPath(); // 箭头朝画布下方(铺到斜面上后指向前进方向)
      g.moveTo(24, y);
      g.lineTo(64, y + 40);
      g.lineTo(104, y);
      g.lineTo(104, y + 20);
      g.lineTo(64, y + 60);
      g.lineTo(24, y + 20);
      g.closePath();
      g.fill();
      g.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.rampSlab = new THREE.BoxGeometry(RAMP.halfL * 2, 0.3, RAMP.halfS * 2);
    this.rampArrow = new THREE.PlaneGeometry(RAMP.halfL * 1.4, RAMP.halfS * 1.5);
    this.rampWood = new THREE.MeshStandardMaterial({ color: '#d99a52', roughness: 0.7 });
    this.rampDecal = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  }

  #addRamps(chunk, s0, s1) {
    for (const ramp of this.track.ramps ?? []) {
      if (ramp.s < s0 || ramp.s >= s1) continue;
      const group = new THREE.Group();
      const slab = new THREE.Mesh(this.rampSlab, this.rampWood);
      const arrow = new THREE.Mesh(this.rampArrow, this.rampDecal);
      arrow.rotation.x = -Math.PI / 2;
      arrow.position.y = 0.17;
      group.add(slab, arrow);
      this.track.toWorld(ramp.s, ramp.l, group.position, 0.25);
      group.rotation.set(-0.22, this.track.headingAt(ramp.s), 0, 'YXZ');
      chunk.zones.add(group);
    }
  }

  #fillZones(chunk, s0, s1) {
    this.#addRamps(chunk, s0, s1);
    for (const zone of this.track.zonesIn(s0, s1)) {
      const { type, s, l, halfS, halfL } = zone;
      const material = type === 'whirlpool' ? this.whirlMaterial : this.rapidMaterial;
      const mesh = new THREE.Mesh(this.#patch(s, l, halfS, halfL, type === 'whirlpool' ? 14 : 30, 10), material);
      mesh.renderOrder = 1;
      chunk.zones.add(mesh);
      if (!zone.patrol) continue;
      mesh.frustumCulled = false;
      const patrol = { zone, mesh };
      chunk.patrols.push(patrol);
      this.patrols.push(patrol);
      // 淡淡的巡逻轨迹
      const lane = new THREE.Mesh(this.#patch(zone.s, 0, 1.1, zone.patrol.amp + zone.halfL, 4, 36), this.laneMaterial);
      lane.renderOrder = 1;
      chunk.zones.add(lane);
    }
  }

  // 比赛重开后按 track.zones 重建水纹
  buildZones() {
    for (const chunk of this.chunks.values()) {
      for (const mesh of chunk.zones.children) mesh.geometry?.dispose();
      chunk.zones.clear();
      chunk.patrols.length = 0;
    }
    this.patrols = [];
    for (const [index, chunk] of this.chunks) this.#fillZones(chunk, index * CHUNK, (index + 1) * CHUNK);
  }

  // 巡逻漩涡每帧按当前横向位置重铺网格
  #movePatrols() {
    const v = new THREE.Vector3();
    for (const { zone, mesh } of this.patrols) {
      if (!mesh.visible) continue;
      const { position, aRiver, uv } = mesh.geometry.attributes;
      for (let i = 0; i < uv.count; i++) {
        const s = zone.s + uv.getY(i) * zone.halfS;
        const l = zone.l + uv.getX(i) * zone.halfL;
        this.track.toWorld(s, l, v);
        position.setXYZ(i, v.x, v.y, v.z);
        aRiver.setXY(i, s, l);
      }
      position.needsUpdate = true;
      aRiver.needsUpdate = true;
    }
  }

  update(time, focusS, force = false) {
    this.time.value = time;
    this.focusS = focusS;
    this.ensure(focusS, force);
    // 大地面跟着镜头走，永远铺在脚下
    this.track.toWorld(focusS, 0, this.groundPos);
    this.ground.position.set(this.groundPos.x, -1.6, this.groundPos.z);
    this.#movePatrols();
    const { dummy } = this;
    let count = 0;
    const first = Math.max(0, Math.floor((focusS - 25 - (RACE.startS + 12)) / BUOY_GAP) * 2);
    for (let i = first; i < this.buoys.length; i++) {
      const buoy = this.buoys[i];
      if (buoy.s < focusS - 25) continue;
      if (buoy.s > focusS + 110) break;
      const { x, z } = buoy.position;
      dummy.position.set(x, getWaveHeight(x, z, time) + 0.06, z);
      dummy.rotation.set(Math.sin(time * 2.3 + z) * 0.2, 0, Math.cos(time * 1.9 + z) * 0.2);
      dummy.updateMatrix();
      this.buoyMesh.setMatrixAt(count++, dummy.matrix);
    }
    this.buoyMesh.count = count;
    this.buoyMesh.instanceMatrix.needsUpdate = true;
  }
}

/* ---------------------------------------------------------------- 尾流 */

// 每只鸭一片贴着波面的实例化贴花：船身白沫圈 + 身后 V 字尾流；玩家额外带黄色光圈
export class WakeField {
  constructor(scene, capacity, time) {
    const geometry = new THREE.PlaneGeometry(4.4, 6.4, 8, 12);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, -1.8); // 局部 -Z 是鸭尾方向
    this.params = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2); // 强度, 是否玩家
    this.params.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aWake', this.params);

    const material = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time },
      vertexShader: /* glsl */ `
        attribute vec2 aWake;
        uniform float uTime;
        varying vec2 vWake;
        varying vec2 vLocal;
        #include <fog_pars_vertex>
        ${WAVE_GLSL}
        void main() {
          vWake = aWake;
          vLocal = position.xz;
          vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
          world.y = getWaveHeight(world.xz, uTime) + 0.055;
          vec4 mvPosition = viewMatrix * world;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vWake;
        varying vec2 vLocal;
        #include <fog_pars_fragment>
        ${NOISE_GLSL}
        void main() {
          float x = abs(vLocal.x);
          float back = -vLocal.y - 0.35;
          float grain = noise(vec2(vLocal.x * 6.0, (vLocal.y + uTime * ${FLOW.toFixed(1)}) * 3.0));

          // V 字两臂 + 臂间向外扩散的波纹
          float spread = 0.48 + back * 0.33;
          float fade = smoothstep(0.0, 0.5, back) * (1.0 - smoothstep(1.4, 4.4, back));
          float arm = (1.0 - smoothstep(0.03, 0.2 + back * 0.04, abs(x - spread))) * fade;
          float inner = step(x, spread) * smoothstep(0.6, 1.0, sin(back * 7.5 - uTime * 15.0 + x * 5.0)) * fade * 0.45;
          // 船身一圈浪沫
          float hull = length(vLocal / vec2(0.66, 0.88));
          float collar = 1.0 - smoothstep(0.03, 0.3, abs(hull - 1.0));
          float white = clamp((arm + inner) * vWake.x + collar * (0.35 + vWake.x * 0.4), 0.0, 1.0) * (0.45 + grain * 0.75);

          float ring = (1.0 - smoothstep(0.07, 0.11, abs(length(vLocal) - 1.12))) * vWake.y;
          vec3 color = mix(vec3(0.95, 0.99, 1.0), vec3(1.0, 0.9, 0.12), ring);
          float alpha = max(min(white, 0.85), ring * 0.95);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(color, alpha);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      fog: true
    });
    material.uniforms.uTime = time;

    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  begin() {
    this.mesh.count = 0;
  }

  push(matrix, strength, isPlayer) {
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, matrix);
    this.params.setXY(i, strength, isPlayer ? 1 : 0);
  }

  end() {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.params.needsUpdate = true;
  }
}
