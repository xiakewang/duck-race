// 在内置材质上插入程序化效果的小工具
export const NOISE3 = /* glsl */ `
  float h31(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.23)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + 1.0), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { return n3(p) * 0.6 + n3(p * 2.1 + 7.0) * 0.28 + n3(p * 4.3 + 13.0) * 0.12; }
  // 绕竖轴展开的贴图坐标：u 一圈为 1，v 为模型高度
  vec2 wrapUv(vec3 p) { return vec2(atan(p.x, p.z) / 6.2831853, p.y); }
`;

// color：改 diffuseColor；emissive：累加 totalEmissiveRadiance(可用 facing)；normal：扰动 normal
// 片元里可用 vObj(模型空间坐标)与 uTime
export function injectShader(material, key, { time, uniforms = {}, declare = '', color = '', normal = '', emissive = '' }) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.uniforms.uTime = time ?? { value: 0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj;\nuniform float uTime;\n${declare}\n${NOISE3}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\nfloat facing = 1.0 - saturate(dot(normal, normalize(vViewPosition)));\n${emissive}`
      );
  };
  material.customProgramCacheKey = () => `duck-${key}`;
  return material;
}
