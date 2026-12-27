// Cradle of Dust: materials. Everything reads the same dryness map, so the
// whole jungle yellows, wilts and is buried without any work outside the shader.
import * as THREE from 'three';
import { GLSL, U, WATER } from './land.js';
import * as tex from './textures.js';

// Light shining through thin leaves from behind.
const THIN = THREE.ShaderChunk.lights_physical_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
  'float nl = dot( geometryNormal, directLight.direction ); float dotNL = max( saturate( nl ), saturate( -nl ) * 0.7 );')
  .replace('reflectedLight.directSpecular += irradiance *', 'reflectedLight.directSpecular += saturate( nl ) * directLight.color * 0.5 *');

// As a sandling, the trees between the camera and you melt away. Everything else stays whole, and as the worm so do the trees: all but what's right against the lens.
const CLEAR = (tree) => `
  { float lens = smoothstep(0.12, 0.35, distance(vWP, cameraPosition)), keep = lens;
    ${tree ? `vec3 ab = uYou - cameraPosition; float t = clamp(dot(vWP - cameraPosition, ab) / dot(ab, ab), 0.0, 1.0), L = length(ab);
    float off = length(vWP - cameraPosition - ab * t), r = L * mix(0.16, 0.13, t) + 0.12;
    keep = max(max(smoothstep(r * 0.72, r, off), smoothstep(0.93, 1.0, t)) * smoothstep(0.25, 0.9, distance(vWP, cameraPosition)), (1.0 - uSolid) * lens);` : ''}
    if (keep < 0.99 && keep <= fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard; }`;

const VARS = 'varying float vDry; varying vec3 vWP; uniform float uSolid;\n';
function patch(m, key, vert, frag, thin) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, m.userData.u || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL + VARS + (vert.pars || ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 org = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          org = instanceMatrix * org;
        #endif
        org = modelMatrix * org; float rnd0 = hash2(org.xz);
        vDry = dryOf(landAt(org.xz), (rnd0 - 0.5) * 16.0);
        ${vert.main || ''}
        vec4 wp0 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp0 = instanceMatrix * wp0;
        #endif
        vWP = (modelMatrix * wp0).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL + VARS + (frag.pars || ''))
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + (frag.start || ''))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (frag.color || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (frag.normal || ''))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (frag.rough || ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (frag.glow || ''));
    if (thin) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', THIN);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

// What glows on a plant at night, 0 … 1 (tx: its texture, vGl: grove, touched, height, its own number).
const mid = 'smoothstep(0.045, 0.0, abs(vMapUv.x - 0.5))';
const GLOWS = {
  fern: `float g = ${mid} + smoothstep(0.24, 0.42, abs(vMapUv.x - 0.5)) * 0.55;`,
  veins: 'float g = smoothstep(0.6, 0.78, sampledDiffuseColor.r);',
  dots: 'vec2 gq = vMapUv * 4.0, gi = floor(gq); float g = smoothstep(0.3, 0.12, length(fract(gq) - 0.5)) * step(0.55, hash2(gi + floor(vGl.w * 40.0)));',
  petals: 'float g = smoothstep(0.24, 0.3, vGl.z); hue = mix(diffuseColor.rgb, vec3(1.0, 0.16, 0.75), 0.45) * 1.1; vGlow.x = max(vGlow.x, 0.6);',
  drip: 'float g = pow(0.5 + 0.5 * sin(vGl.z * 1.4 + uTime * 0.9 + vGl.w * 6.28), 4.0) * sampledDiffuseColor.r * 0.9; hue = mix(hue, vec3(0.45, 0.25, 1.0), 0.65); vGlow.x = max(vGlow.x, 0.35 * step(0.5, vGl.w));',
  crown: 'float g = sampledDiffuseColor.r * 0.3; hue = vec3(0.95, 0.12, 0.6); vGlow = vec2(step(0.6, vGl.w) * vNear, 0.0);',
  tips: 'float g = smoothstep(0.22, 0.6, vGl.z) * step(0.6, vGl.w) * 0.5;',
};

// A plant. sway: how far the wind bends it; wilt: how much it sinks as it dies; shed: leaf cards drop one by one.
export function living({ map = null, sway = 0.02, wilt = 0, shed = false, rough = 0.6, tree = false, glow = '' }) {
  const key = [sway, wilt, shed, tree, !!map, glow].join();
  const vert = {
    pars: (shed ? 'attribute float aR;\n' : '') + (glow ? 'varying vec4 vGl; varying vec3 vHue;\n' : ''),
    main: (glow ? 'vGl = vec4(0.0); vHue = vec3(0.0); if (uNight > 0.0) { float al = 1.0 - smoothstep(0.05, 0.45, vDry); vGl = vec4(grove(org.xz) * al, touched(org.xz) * al, position.y, rnd0); vHue = glowHue(org.xz); }\n' : '') + `float hgt = max(position.y, 0.0);
      float gust = sin(uTime * 1.3 + org.x * 0.21 + org.z * 0.17) * 0.6 + sin(uTime * 2.9 + org.x * 0.9 + position.y * 1.4 + position.x) * 0.4;
      #ifdef USE_INSTANCING
        gust *= smoothstep(0.3, 0.95, normalize(instanceMatrix[1].xyz).y);   // (once it's knocked over, the wind lets it lie)
      #endif
      transformed.xz += vec2(gust, gust * 0.6) * ${sway.toFixed(4)} * hgt;
      ${wilt ? `float wl = smoothstep(0.3, 1.0, vDry) * ${wilt.toFixed(2)}; transformed.y *= 1.0 - wl; transformed.xz *= 1.0 - wl * 0.35;` : ''}
      ${shed ? 'if (vDry * 1.12 > 0.12 + aR) transformed = vec3(0.0);' : ''}`,
  };
  const m = patch(new THREE.MeshStandardMaterial({ map, alphaTest: map ? 0.42 : 0, vertexColors: true, side: THREE.DoubleSide, roughness: rough, metalness: 0 }), 'live' + key, vert, {
    start: CLEAR(tree) + (shed ? 'if (abs(dot(normalize(cross(dFdx(vWP), dFdy(vWP))), normalize(cameraPosition - vWP))) < 0.2) discard;' : ''),
    color: `{ float l = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); vec3 g = diffuseColor.rgb;
      g = mix(g, vec3(1.0, 0.62, 0.12) * l * 2.0, smoothstep(0.06, 0.4, vDry));
      g = mix(g, vec3(0.62, 0.32, 0.13) * l * 1.7, smoothstep(0.4, 0.75, vDry));
      diffuseColor.rgb = mix(g, vec3(0.78, 0.5, 0.29) * (0.25 + l), smoothstep(0.75, 1.0, vDry) * 0.8); }`,
    pars: glow ? 'varying vec4 vGl; varying vec3 vHue;\n' : '',
    glow: glow ? `if (uNight > 0.0) { vec3 hue = vHue; vec2 vGlow = vGl.xy; float vNear = 1.0 - smoothstep(0.05, 0.45, vDry); ${GLOWS[glow]} g = mix(g, 0.15, smoothstep(9.0, 36.0, length(vViewPosition)) * ${glow === 'crown' || glow === 'petals' ? '0.0' : '0.85'}); totalEmissiveRadiance += hue * g * uNight * (vGlow.x * 0.9 + vGlow.y * 2.4); }` : '',
  }, true);
  const depth = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: map ? 0.42 : 0, side: THREE.DoubleSide }), 'liveD' + key, vert, {});
  return { m, depth };
}

const TRI = `
  uniform sampler2D uTile, uMoss, uSand;
  vec4 tri(sampler2D t, vec3 p, vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z; return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z; }
  vec3 relief(vec3 n, vec3 p, vec2 dh, float k) { vec3 dx = dFdx(p), dy = dFdy(p), a = cross(dy, n), b = cross(n, dx); float d = dot(dx, a);
    vec3 g = sign(d) * (dh.x * a + dh.y * b); return normalize(max(abs(d), 1e-12) * n - k * g); }
  vec3 relief(vec3 n, vec3 p, float h, float k) { return relief(n, p, vec2(dFdx(h), dFdy(h)), k); }
  float gHgt; vec2 gDh;`;
// Rock, bark and old stone, with moss where it's flat or damp and sand settling on it later.
export function mossy({ tile = tex.rock, scale = 0.4, moss = 0.5, bump = 0.05, uv = false, tint = '#ffffff', tree = false, sway = 0, dryTint = '1.3' }) {
  const m = new THREE.MeshStandardMaterial({ color: tint, vertexColors: true, roughness: 0.92, metalness: 0 });
  m.userData.u = { uTile: { value: tile }, uMoss: { value: tex.moss }, uSand: { value: tex.sand } };
  if (uv) m.defines = { ...m.defines, USE_UV: '' };
  return patch(m, ['mossy', scale, moss, bump, uv, tree, sway, dryTint].join(), { main: sway ? `transformed.xz += sin(uTime * 1.3 + org.x * 0.21 + org.z * 0.17) * ${sway.toFixed(4)} * max(position.y, 0.0);` : '' }, {
    pars: TRI, start: CLEAR(tree),
    color: `{ vec3 wn = normalize(inverseTransformDirection(normalize(vNormal), viewMatrix));
      vec4 r = ${uv ? 'texture2D(uTile, vUv)' : `tri(uTile, vWP * ${scale.toFixed(3)}, wn)`};
      vec4 ms = tri(uMoss, vWP * 0.55, wn);
      float dry = dryOf(landAt(vWP.xz), 0.0), n = vnoise(vWP.xz * 0.9 + vWP.y * 0.7) * 0.6 + vnoise(vWP.zy * 3.1) * 0.4;
      float mk = smoothstep(0.42, 0.62, n * 0.62 + wn.y * 0.3 + ${(moss - 0.3).toFixed(3)} + (r.a - 0.5) * 0.25);
      vec3 c = diffuseColor.rgb * r.rgb;
      vec3 mc = mix(ms.rgb * vec3(1.15, 1.25, 0.8), ms.g * vec3(1.25, 0.86, 0.42), smoothstep(0.1, 0.6, dry));
      c = mix(c, mc * mix(vec3(1.0), diffuseColor.rgb, 0.3), mk * (1.0 - smoothstep(0.55, 1.0, dry)));
      float sk = smoothstep(0.55, 0.85, wn.y + (n - 0.5) * 0.3) * smoothstep(0.6, 1.0, dry);
      c = mix(c * mix(1.0, ${dryTint}, dry), tri(uSand, vWP * 0.4, wn).rgb, sk * 0.85);
      ${uv ? `{ float mh = ms.a * 0.8 + 0.3; vec2 e = vec2(texture2D(uTile, vUv + dFdx(vUv)).a, texture2D(uTile, vUv + dFdy(vUv)).a) - r.a; gDh = mix(e, vec2(dFdx(mh), dFdy(mh)), mk * (1.0 - dry)); }   // (bark: the slope at every single pixel, or its thin slanting lines turn into beads)`
        : 'gHgt = mix(r.a, ms.a * 0.8 + 0.3, mk * (1.0 - dry));'}
      diffuseColor.rgb = c; }`,
    normal: `normal = relief(normal, -vViewPosition, ${uv ? 'gDh' : 'gHgt'}, ${bump.toFixed(3)});`,
  });
}

// The crags' dark, layered rock (the deep desert's mountains, material.js), with sand at the foot and on the ledges.
export function cragRock() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0 }); m.userData.u = { uTile: { value: tex.rock }, uMoss: { value: tex.moss }, uSand: { value: tex.sand } };
  return patch(m, 'crag', { pars: 'varying float vH;\n', main: 'vH = position.y;' }, {
    pars: TRI + 'varying float vH;', start: CLEAR(false),
    color: `{ vec3 wn = normalize(inverseTransformDirection(normalize(vNormal), viewMatrix)), p = vWP;
      float steep = smoothstep(0.25, 0.6, 1.0 - abs(wn.y)), sy = p.y / 0.8 + 1.5 * vnoise(p.xz / 9.0) + 0.5 * vnoise(p.xz / 2.4), fs = fract(sy);
      float layer = vnoise(vec2(floor(sy) * 1.7, 4.3)), band = 0.5 + 0.5 * sin(p.y * 1.1 + vnoise(p.xz * 0.05) * 6.0), n = vnoise(p.xz * 0.9 + p.y * 0.7);
      float streak = smoothstep(0.4, 0.8, vnoise(vec2(p.x / 0.55 + p.z / 0.8, p.z / 0.55 - p.x / 0.9))); vec4 r = tri(uTile, p * 0.3, wn);
      vec3 c = mix(vec3(0.036, 0.022, 0.017), vec3(0.082, 0.05, 0.034), band * 0.6);
      c = mix(c, vec3(0.013, 0.009, 0.008), smoothstep(0.1, 0.75, 1.0 - wn.y) * 0.85);
      c *= (0.75 + 0.5 * layer) * (1.0 - 0.45 * streak * steep) * (0.55 + 0.9 * r.a);
      float sk = max(smoothstep(0.8, 0.95, wn.y + (n - 0.5) * 0.2) * 0.75, smoothstep(0.05, 0.0, vH + (n - 0.5) * 0.05));
      c = mix(c, tri(uSand, p * 0.4, wn).rgb * vec3(1.0, 0.86, 0.7), sk);
      gHgt = mix(r.a * 0.6 + (fs - smoothstep(0.65, 1.0, fs)) * 0.8 * steep, 0.5, sk);
      diffuseColor.rgb = c; }`,
    normal: 'normal = relief(normal, -vViewPosition, gHgt, 0.14);',
  });
}

// Coral on the great lake's bed. It lives until the water has sunk below it, then bleaches, and at last the sand dusts it over.
// bare: { value: (seconds since the lake was sealed, how slowly it drains, how far its water sinks) }; its CPU twin is bareFor() in plants.js.
export function coralSkin(bare, groove) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
  m.userData.u = { uBare: bare, uSand: { value: tex.sand } };
  return patch(m, 'coral' + groove, { pars: 'uniform vec3 uBare; varying vec3 vLP;\n',
    main: `vLP = position; { float tu = 3.0 + 45.0 * (0.5 - sin(asin(1.0 - 2.0 * clamp((${WATER.toFixed(2)} - org.y) / uBare.z, 0.0, 1.0)) / 3.0)); vDry = smoothstep(5.0, 65.0, uBare.x - tu * uBare.y - rnd0 * 20.0); }` }, {
    pars: TRI + 'varying vec3 vLP;', start: CLEAR(false),
    color: `{ vec3 wn = normalize(inverseTransformDirection(normalize(vNormal), viewMatrix)); if (!gl_FrontFacing) wn = -wn;
      float a = ${groove ? 'abs(fract(vnoise(vLP.xz * 4.0 + vLP.y * 3.0) * 4.0) - 0.5) * 2.0' : 'vnoise(vLP.xz * 34.0 + vLP.y * 27.0)'}, l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
      gHgt = a; vec3 c = diffuseColor.rgb * (0.55 + 0.6 * a);
      c = mix(c, vec3(0.80, 0.74, 0.64) * (0.35 + 0.45 * a + 0.35 * l), smoothstep(0.0, 0.8, vDry));                       // bleached
      c = mix(c, tri(uSand, vWP * 0.4, wn).rgb, smoothstep(0.35, 0.8, wn.y + (a - 0.5) * 0.4) * smoothstep(0.6, 1.0, vDry) * 0.7);
      diffuseColor.rgb = c; }`,
    normal: `normal = relief(normal, -vViewPosition, gHgt, ${groove ? '0.05' : '0.012'});`,
  });
}

// The ground.
export function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  m.userData.u = { uTile: { value: tex.litter }, uMoss: { value: tex.moss }, uSand: { value: tex.sand }, uDirt: { value: tex.dirt }, uCrack: { value: tex.cracks }, uLevel: { value: 0 } };
  return patch(m, 'ground', {
    pars: 'attribute float aDune; varying float vRim; attribute float aRim; attribute vec2 aSlope;\n',   // (aSlope: how the sand that fills the hollows changes the lie of the land)
    main: 'vRim = aRim; { vec4 mp = landAt(position.xz); float dr = dryOf(mp, 0.0); transformed.y += aDune * dr; vNormal = normalize(normalMatrix * vec3(normal.x - aSlope.x * dr * normal.y, normal.y, normal.z - aSlope.y * dr * normal.y)); }',
  }, {
    pars: TRI + `uniform sampler2D uDirt, uCrack; uniform float uLevel; varying float vRim; float gWet, gLive;`,
    color: `{ vec2 p = vWP.xz; vec4 mp = landAt(p); float n1 = vnoise(p * 0.23), n2 = vnoise(p * 1.7 + 9.0), n3 = vnoise(p * 7.0);
      float dry = dryOf(mp, (n2 - 0.5) * 9.0);
      vec4 lt = mix(texture2D(uTile, p * 0.42), texture2D(uTile, p.yx * 0.31 + 0.37), smoothstep(0.35, 0.65, n2));
      vec4 ms = mix(texture2D(uMoss, p * 0.5), texture2D(uMoss, p.yx * 0.23 + 0.2), 0.4);
      vec4 dt = mix(texture2D(uDirt, p * 0.36), texture2D(uDirt, p.yx * 0.27 + 0.6), smoothstep(0.4, 0.6, n1));
      vec4 cr = texture2D(uCrack, p * 0.3 + n1 * 0.05), sd = mix(texture2D(uSand, p * 0.55), texture2D(uSand, p.yx * 0.13), 0.35);
      float mk = smoothstep(0.42, 0.66, n1 * 0.75 + n2 * 0.25 + (ms.a - lt.a) * 0.5);
      vec4 c = mix(lt, vec4(ms.rgb * vec3(1.05, 1.15, 0.8), ms.a), mk);
      float tr = smoothstep(0.35, 0.65, mp.a + (dt.a - 0.45) * 0.7 + (n3 - 0.5) * 0.3);
      c = mix(c, dt, tr);
      float under = smoothstep(0.1, -0.5, vRim);                          // the pond's bed: dark silt
      c = mix(c, vec4(dt.rgb * vec3(0.5, 0.5, 0.42), dt.a), under * 0.9);
      c.rgb *= 1.0 - 0.62 * mp.b * (1.0 - dry);                           // deep shade under the plants
      gWet = (1.0 - smoothstep(0.0, 0.45, vWP.y - uLevel)) * (1.0 - smoothstep(0.35, 0.8, dry)) * smoothstep(6.0, 1.0, vRim);
      c.rgb *= 1.0 - 0.5 * gWet;
      c.rgb = mix(c.rgb, dot(c.rgb, vec3(0.4, 0.5, 0.1)) * vec3(1.5, 1.05, 0.55), smoothstep(0.05, 0.4, dry) * 0.75);
      float ck = smoothstep(0.32, 0.55, dry + (n1 - 0.5) * 0.25) * mix(0.75, 1.0, under);
      c = mix(c, cr, ck);
      float sk = smoothstep(0.52, 0.8, dry + (n2 - 0.5) * 0.25 + (0.5 - cr.a) * 0.2);
      float rip = sin((p.x * 0.42 + p.y * 0.9 + vnoise(p * 0.6) * 1.9) * 10.0) * 0.5 + 0.5;
      c = mix(c, vec4(sd.rgb * vec3(1.0, 0.86, 0.7) * mix(0.82, 0.98, n1), sd.a * 0.35 + rip * 0.4), sk);
      gHgt = c.a * mix(1.0, 0.6, sk); gLive = (1.0 - smoothstep(0.05, 0.4, dry)) * (0.12 + 2.2 * n3 * c.a * c.a);
      diffuseColor.rgb = c.rgb; }`,
    rough: 'roughnessFactor = mix(roughnessFactor, 0.28, gWet * 0.85);',
    glow: 'if (uNight > 0.0) { vec2 p = vWP.xz; totalEmissiveRadiance += glowHue(p) * uNight * gLive * (grove(p) * 0.06 + touched(p) * 0.2); }',   // (the plants\' light on it, and footsteps)
    normal: 'normal = relief(normal, -vViewPosition, gHgt, 0.055);',
  });
}
