// Terrain material: lit sand/rock from vertex colours, a fine sand-grain texture
// from a tiling normal map (sand only), and a "seismic" mode that colours the
// ground by how deep the sand is above the bedrock.
import * as THREE from 'three';

// Grainy, slightly lumpy sand surface. Built from wrap-around noise so it tiles.
function makeGrainNormalMap(size = 256) {
  let seed = 9071;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const wrap = (i) => (i + size) % size;

  // Lumps: periodic value noise on an 8x8 lattice.
  const L = 8, lattice = Array.from({ length: L * L }, rand);
  const lump = (x, y) => {
    const gx = (x / size) * L, gy = (y / size) * L;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = gx - x0, fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (i, j) => lattice[((j % L) * L) + (i % L)];
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };

  // Grain: white noise softened by two wrap-around blur passes.
  let g = Float32Array.from({ length: size * size }, rand);
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += g[wrap(y + dy) * size + wrap(x + dx)];
        out[y * size + x] = s / 9;
      }
    }
    g = out;
  }

  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) h[y * size + x] = g[y * size + x] * 1.0 + lump(x, y) * 0.35;
  }

  const data = new Uint8Array(size * size * 4);
  const k = 5.0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = h[y * size + ((x - 1 + size) % size)], r = h[y * size + ((x + 1) % size)];
      const d = h[((y - 1 + size) % size) * size + x], u = h[((y + 1) % size) * size + x];
      let nx = (l - r) * k, ny = (d - u) * k, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const o = (y * size + x) * 4;
      data[o] = (nx / len * 0.5 + 0.5) * 255;
      data[o + 1] = (ny / len * 0.5 + 0.5) * 255;
      data[o + 2] = (nz / len * 0.5 + 0.5) * 255;
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function makeTerrainMaterial(renderer) {
  const normalMap = makeGrainNormalMap();
  normalMap.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1.0,
    metalness: 0,
    normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
  });

  const uSeismic = { value: 0 };
  // The 8 spice fields nearest the camera: (x, z, radius, amount). Painted
  // straight onto the sand so the spice follows every dune.
  const uSpice = { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) };
  // Plankton carpet around a worm: density texture and (x0, z0, span, strength).
  const uPlank = { value: null };
  const uPlankRect = { value: new THREE.Vector4(0, 0, 1, 0) };
  // Sinkholes: (x, z, radius, 0). The ground is cut away inside each one and
  // the pit's own funnel mesh (which has pitKeep = 1) drawn in its place.
  const uPits = { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) };
  // Caves of the sand folk (folk.js): (x, z, facing, floor height). The ground
  // is cut away inside each tunnel so you see into it. Unused: floor -1e5.
  const uCaves = { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, -1e5)) };

  const uNight = { value: 0 };   // 1 at night: the spice glows (daynight.js)

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uNight;
    shader.uniforms.uSeismic = uSeismic;
    shader.uniforms.uSpice = uSpice;
    shader.uniforms.uPlank = uPlank;
    shader.uniforms.uPlankRect = uPlankRect;
    shader.uniforms.uPits = uPits;
    shader.uniforms.uCaves = uCaves;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float sandDepth;
        attribute float rockness;
        attribute float pitKeep;
        varying float vPitKeep;
        varying float vDepth;
        varying float vRock;
        varying vec2 vWorldXZ;
        varying float vWorldY;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPitKeep = pitKeep;
        vDepth = sandDepth;
        vRock = rockness;
        vec4 wpos = modelMatrix * vec4(transformed, 1.0);
        vWorldXZ = wpos.xz; vWorldY = wpos.y;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uSeismic;
        uniform float uNight;
        float spiceLit = 0.0;
        uniform vec4 uSpice[8];
        uniform sampler2D uPlank;
        uniform vec4 uPlankRect;
        uniform vec4 uPits[8];
        uniform vec4 uCaves[16];
        varying float vPitKeep;
        // Sine-free hash: stays random even 15 km from the map centre.
        float vhash(vec2 p) {
          p = mod(p, 8192.0);
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(vhash(i), vhash(i + vec2(1.0, 0.0)), f.x), mix(vhash(i + vec2(0.0, 1.0)), vhash(i + vec2(1.0, 1.0)), f.x), f.y) * 2.0 - 1.0;
        }
        varying float vDepth;
        varying float vRock;
        varying vec2 vWorldXZ;
        varying float vWorldY;
        // Rock detail (looks only; the rock's shape is unchanged). Layered
        // strata a couple of metres thick that wander up and down, and a
        // rough, fractured surface.
        float strataY(vec3 p) { return p.y / 2.4 + 1.8 * vnoise(p.xz / 45.0) + 0.5 * vnoise(p.xz / 11.0); }
        float ledge(float sy) { float f = fract(sy); return f - smoothstep(0.65, 1.0, f); }   // gentle bench, then a short steep riser
        // Fracture lines: where a warped, two-octave noise crosses zero.
        float rockFrac(vec3 p) {
          vec2 q = p.xz / 7.0 + vec2(p.y * 0.17, -p.y * 0.11);
          q += 0.9 * vec2(vnoise(q * 0.47 + 3.1), vnoise(q * 0.47 + 7.7));
          return vnoise(q) * 0.7 + vnoise(q * 2.3 + 1.7) * 0.3;
        }
        // 0..1: how cracked the rock is here; fractured zones, with sound rock between.
        float rockCrack(vec3 p, float frac) {
          float zone = smoothstep(0.15, 0.55, vnoise(p.xz / 26.0 + vec2(p.y / 40.0, 2.3)));
          float w = 0.012 + 0.025 * (0.5 + 0.5 * vnoise(p.xz / 3.0 + p.y * 0.2));
          return (1.0 - smoothstep(0.0, w, abs(frac))) * zone;
        }
        // steep: 0 on gentle slopes, 1 on cliffs, where the layers show.
        float rockBump(vec3 p, float steep) {
          float s = ledge(strataY(p)) * 0.22 * steep;
          float frac = rockFrac(p);
          float crack = rockCrack(p, frac);
          float grain = vnoise(p.xz / 1.7 + p.y * 0.37) * 0.35 + vnoise(p.xz / 0.6 - p.y * 0.9) * 0.15 + vnoise(p.xz / 0.21 + p.y * 2.3) * 0.05;
          return s - crack * (0.1 + 0.15 * steep) + grain;
        }
        vec3 seismicColor(float d, float rock) {
          vec3 c;
          // Spread over the whole range of the sand sea (it runs to ~500 m deep),
          // so deep sand still shades gradually instead of all going one blue.
          if (d < 15.0)       c = mix(vec3(0.86, 0.13, 0.09), vec3(0.96, 0.55, 0.12), d / 15.0);
          else if (d < 40.0)  c = mix(vec3(0.96, 0.55, 0.12), vec3(0.96, 0.88, 0.25), (d - 15.0) / 25.0);
          else if (d < 90.0)  c = mix(vec3(0.96, 0.88, 0.25), vec3(0.32, 0.74, 0.36), (d - 40.0) / 50.0);
          else if (d < 180.0) c = mix(vec3(0.32, 0.74, 0.36), vec3(0.16, 0.58, 0.70), (d - 90.0) / 90.0);
          else if (d < 320.0) c = mix(vec3(0.16, 0.58, 0.70), vec3(0.13, 0.22, 0.58), (d - 180.0) / 140.0);
          else                c = mix(vec3(0.13, 0.22, 0.58), vec3(0.08, 0.12, 0.38), clamp((d - 320.0) / 180.0, 0.0, 1.0));
          // Lines every 10 m down to 60 m, then every 40 m (not dozens of rings in the deep sand).
          float f = d < 60.0 ? d / 10.0 : 6.0 + (d - 60.0) / 40.0;
          float line = 1.0 - smoothstep(0.0, fwidth(f) * 1.5, abs(fract(f + 0.5) - 0.5));
          float crowd = 1.0 - smoothstep(0.12, 0.3, fwidth(f));   // lines fade where they'd bunch up
          c = mix(c, c * 0.55, line * 0.6 * crowd * (1.0 - rock));
          c = mix(c, vec3(0.36, 0.34, 0.33), rock);
          return pow(c, vec3(2.2));
        }`)
      .replace('#include <color_fragment>', `
        // Inside a sinkhole: the pit's own mesh draws the sand here.
        if (vPitKeep < 0.5) {
          for (int i = 0; i < 8; i++) {
            vec4 pp = uPits[i];
            if (pp.z > 0.0 && distance(vWorldXZ, pp.xy) < pp.z) discard;
          }
        }
        // Inside a cave tunnel (an arch 2.2 m wide each side, 3.4 m high, 10 m deep).
        for (int i = 0; i < 16; i++) {
          vec4 cv = uCaves[i];
          if (cv.w < -9000.0) continue;
          vec2 dp = vWorldXZ - cv.xy;
          if (dot(dp, dp) > 144.0) continue;   // the tunnel reaches at most ~11 m from its mouth
          float sa = sin(cv.z), ca = cos(cv.z);
          float along = dp.x * sa + dp.y * ca, lat = dp.x * ca - dp.y * sa, hh = vWorldY - cv.w;
          if (along < 0.6 && along > -10.0 && hh > -0.5) {
            float e = lat / 2.3, f = max(hh, 0.0) / 3.5;
            if (e * e + f * f < 1.0) discard;
          }
        }
        #include <color_fragment>
        for (int i = 0; i < 8; i++) {
          vec4 s = uSpice[i];
          if (s.w <= 0.0) continue;
          vec2 d = vWorldXZ - s.xy;
          float dist = length(d);
          if (dist > s.z * 1.15) continue;
          vec2 dir = d / max(dist, 0.001);
          float edge = s.z * (0.8 + 0.3 * vnoise(dir * 2.2 + s.xy * 0.013));
          float inner = 0.88 + 0.12 * vnoise(vWorldXZ / 55.0);
          float a = smoothstep(edge, edge * 0.55, dist) * inner * (0.12 + 0.88 * s.w) * (1.0 - vRock);
          float m = 0.5 + 0.5 * (0.65 * vnoise(vWorldXZ / 30.0 + 9.0) + 0.35 * vnoise(vWorldXZ / 7.0));
          vec3 spice = mix(vec3(0.196, 0.018, 0.004), vec3(0.539, 0.068, 0.009), m);   // #7a240c … #c24a18, linear
          diffuseColor.rgb = mix(diffuseColor.rgb, spice, a);
          spiceLit = max(spiceLit, a * m * m);
        }
        // Plankton carpet: tiny sunlit specks, many where the sand is rich.
        if (uPlankRect.w > 0.01) {
          vec2 uv = (vWorldXZ - uPlankRect.xy) / uPlankRect.z;
          if (uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) {
            float border = smoothstep(0.0, 0.18, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
            float dens = texture2D(uPlank, uv).r * border * uPlankRect.w * (1.0 - vRock);
            float vd = length(vViewPosition);
            // Near: separate specks. Far: they blur into a faint green-gold haze.
            float near = 1.0 - smoothstep(25.0, 80.0, vd);
            // They gather in clumps and streaks, not an even sprinkle.
            float clump = clamp(0.6 + 0.75 * vnoise(vWorldXZ / 2.6) + 0.3 * vnoise(vWorldXZ / 0.9 + 3.1), 0.0, 1.0);
            vec2 g = vWorldXZ / 0.26;
            vec2 c = floor(g);
            float h = vhash(c), h2 = vhash(c + 17.31), h3 = vhash(c + 5.7), h4 = vhash(c + 9.13);
            vec2 q = fract(g) - 0.5 - (vec2(h2, h3) - 0.5) * 0.3;
            // Amber larvae are little rods at random angles; green sun-plankton are round.
            float ang = h4 * 6.2832;
            vec2 rq = vec2(cos(ang) * q.x - sin(ang) * q.y, sin(ang) * q.x + cos(ang) * q.y);
            float larva = step(0.6, h2);
            rq.x *= mix(1.0, 0.45, larva);
            float rad = mix(0.17, 0.33, h3 * h3);   // in cell units (cell = 26 cm)
            float spot = smoothstep(rad, rad * 0.45, length(rq));
            float on = step(1.0 - dens * clump * 0.95, h);
            vec3 speck = larva > 0.5 ? mix(vec3(0.62, 0.34, 0.10), vec3(0.80, 0.52, 0.22), h4)    // amber larvae (linear)
                                     : mix(vec3(0.30, 0.40, 0.05), vec3(0.55, 0.60, 0.16), h4);   // green sun-plankton
            diffuseColor.rgb = mix(diffuseColor.rgb, speck, on * spot * near * (0.65 + 0.3 * h3));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.36, 0.07), dens * 0.16 * (0.4 + 0.6 * (1.0 - near)));
          }
        }
        if (vRock > 0.01) {
          vec3 wp = vec3(vWorldXZ.x, vWorldY, vWorldXZ.y);
          float far = 1.0 - smoothstep(900.0, 3000.0, length(vViewPosition));
          float steep = smoothstep(0.25, 0.6, 1.0 - abs(normalize((vec4(vNormal, 0.0) * viewMatrix).xyz).y));
          float sy = strataY(wp);
          float layer = 0.5 + 0.5 * vnoise(vec2(floor(sy) * 1.7, 4.3));          // each stratum its own shade
          float lip = smoothstep(0.85, 1.0, fract(sy)) * step(0.62, 0.5 + 0.5 * vnoise(vec2(floor(sy) * 2.3, 9.1)));   // pale band under some ledges
          float broad = vnoise(vec2(wp.y / 11.0 + 0.6 * vnoise(wp.xz / 70.0), 1.3));                   // thicker formations
          float frac = rockFrac(wp);
          float crack = rockCrack(wp, frac);
          float varnish = smoothstep(0.1, 0.7, vnoise(vec2(wp.x / 2.2 + wp.z / 3.1, wp.z / 2.2 - wp.x / 3.7)));   // dark streaks run down the faces
          float m = (1.0 + 0.22 * (layer - 0.5) * (0.4 + 0.6 * steep) + 0.16 * broad + 0.12 * lip * steep) * (1.0 - (0.12 + 0.18 * steep) * crack) * (1.0 - 0.15 * varnish) * 1.08;
          diffuseColor.rgb *= mix(1.0, m, vRock * far);
        }
        if (uSeismic > 0.5) diffuseColor.rgb = seismicColor(vDepth, vRock);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(0.2, 0.052, 0.01) * spiceLit * uNight;   // spice glows like embers in the dark`)
      .replace('#include <normal_fragment_maps>',
        THREE.ShaderChunk.normal_fragment_maps.replace(
          'mapN.xy *= normalScale;',
          'mapN.xy *= normalScale * (1.0 - vRock) * (1.0 - smoothstep(250.0, 1100.0, length(vViewPosition))) * (0.12 + 0.88 * smoothstep(8.0, 90.0, length(vViewPosition)));')
        + `
        // Rock: ledges, fractures and grit catch the light.
        if (vRock > 0.01) {
          vec3 wp = vec3(vWorldXZ.x, vWorldY, vWorldXZ.y);
          float vd = length(vViewPosition);
          float k = vRock * (1.0 - smoothstep(500.0, 2200.0, vd)) * 0.9;
          if (k > 0.001) {
            float steep = smoothstep(0.25, 0.6, 1.0 - abs(normalize((vec4(normal, 0.0) * viewMatrix).xyz).y));
            // Slope of the bumps from 4 samples at the corners of a tiny tetrahedron.
            float e = 0.05;
            const vec3 t0 = vec3(1.0, -1.0, -1.0), t1 = vec3(-1.0, -1.0, 1.0), t2 = vec3(-1.0, 1.0, -1.0), t3 = vec3(1.0, 1.0, 1.0);
            vec3 g = (t0 * rockBump(wp + t0 * e, steep) + t1 * rockBump(wp + t1 * e, steep)
                    + t2 * rockBump(wp + t2 * e, steep) + t3 * rockBump(wp + t3 * e, steep)) / (4.0 * e);
            vec3 pert = (viewMatrix * vec4(g, 0.0)).xyz;
            pert -= dot(pert, normal) * normal;
            normal = normalize(normal - pert * k);
          }
        }
        // Close up: fine wind ripples in the sand, a few centimetres apart.
        {
          float vd = length(vViewPosition);
          float k = (1.0 - smoothstep(6.0, 45.0, vd)) * (1.0 - vRock);
          if (k > 0.001) {
            vec2 wdir = vec2(${Math.cos(0.42).toFixed(5)}, ${Math.sin(0.42).toFixed(5)});
            vec2 perp = vec2(-wdir.y, wdir.x);
            vec2 p = vWorldXZ;
            float warp = 1.6 * sin(dot(p, perp) / 0.85 + 1.3 * sin(dot(p, wdir) / 2.3)) + 0.7 * sin(dot(p, perp) / 0.31 + dot(p, wdir) / 1.7);
            float ph = dot(p, wdir) / 0.09 + warp;
            // Gentle stoss side, steep lee side.
            float slope = cos(ph) + 0.4 * cos(2.0 * ph) + 0.15 * cos(3.0 * ph);
            float fade = 0.6 + 0.4 * sin(dot(p, perp) / 1.9 + dot(p, wdir) / 3.7);
            vec2 grad = wdir * slope * 0.5 * k * fade;
            vec3 pert = (viewMatrix * vec4(-grad.x, 0.0, -grad.y, 0.0)).xyz;
            normal = normalize(normal + pert);
          }
        }`);
  };

  return { material, uSeismic, uSpice, uPlank, uPlankRect, uPits, uCaves, uNight };
}
