/** One shared material per surface type. Nothing else in the game creates PBR materials. */
import * as THREE from 'three';
import { HAZE_GLSL, SUN_GLSL } from './shaderPatches.js';
import { barkTexture, foliageAtlas, grainNormal, groundTexture, stoneTexture, waterNormal, woodTexture } from './Textures.js';

/** Uniforms shared by reference across every animated shader. */
export const shared = {
  uTime: { value: 0 },
  uWind: { value: 1 },
  uSkyTop: { value: new THREE.Color(0x4f86a0) },
  uHaze: { value: new THREE.Color(0xc9b98a) },
  uSunColor: { value: new THREE.Color(0xffd79a) },
  uNight: { value: 0 },
};

function foliageMaterial() {
  const m = new THREE.MeshStandardMaterial({
    map: foliageAtlas(), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, metalness: 0,
  });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: shared.uTime, uSunColor: shared.uSunColor });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 swayAt = (modelMatrix * instanceMatrix[3]).xyz;
      #else
        vec3 swayAt = modelMatrix[3].xyz;
      #endif
      float sway = min(abs(position.y), 9.0) * 0.012;
      float ph = uTime * 1.3 + swayAt.x * 0.35 + swayAt.z * 0.27;
      transformed.x += (sin(ph) + 0.5 * sin(ph * 2.7 + position.x * 1.7)) * sway;
      transformed.z += cos(ph * 0.8 + position.z * 1.3) * sway;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uSunColor;\n${SUN_GLSL}`)
      // foliage normals are authored; do not flip them on back faces
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      // light shining through leaves when looking toward the sun
      .replace('#include <opaque_fragment>', /* glsl */`
      vec3 toCam = (vec4(normalize(vViewPosition), 0.0) * viewMatrix).xyz;
      float through = pow(max(dot(-toCam, SUN_DIR), 0.0), 3.0);
      outgoingLight += diffuseColor.rgb * uSunColor * through * 0.85;
      #include <opaque_fragment>`);
  };
  return m;
}

function waterMaterial() {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...shared, uNormal: { value: waterNormal() },
      uDeep: { value: new THREE.Color(0x0d3b38) }, uShallow: { value: new THREE.Color(0x2d7a68) },
    },
    vertexShader: /* glsl */`
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform sampler2D uNormal;
      uniform vec3 uDeep, uShallow, uSkyTop, uHaze, uSunColor;
      varying vec3 vWorld;
      ${SUN_GLSL}
      #include <fog_pars_fragment>
      void main() {
        vec2 p = vWorld.xz;
        vec3 a = texture2D(uNormal, p * 0.055 + uTime * vec2(0.012, 0.03)).xyz * 2.0 - 1.0;
        vec3 b = texture2D(uNormal, p * 0.13 + uTime * vec2(-0.025, 0.018)).xyz * 2.0 - 1.0;
        vec3 n = normalize(vec3((a.xy + b.xy) * 0.42, 1.0)).xzy;
        vec3 v = normalize(cameraPosition - vWorld);
        float fres = 0.05 + 0.95 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 r = reflect(-v, n); r.y = abs(r.y);
        vec3 sky = mix(hazeColor(uHaze, r), uSkyTop, smoothstep(0.0, 0.6, r.y));
        vec3 body = mix(uDeep, uShallow, 0.5 + 0.5 * a.x) * (0.35 + 0.65 * uSunColor);
        vec3 c = mix(body, sky * 0.85, fres);
        c += uSunColor * pow(max(dot(r, SUN_DIR), 0.0), 220.0) * 2.2;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

function waterfallMaterial() {
  return new THREE.ShaderMaterial({
    fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared, uNormal: { value: null } },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying float vLen;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv; vLen = length(modelMatrix[1].xyz);
        vec3 q = position; q.z += sin(uv.x * 9.0) * 0.12 + (1.0 - uv.y) * (1.0 - uv.y) * 0.5;
        vec4 mvPosition = modelViewMatrix * vec4(q, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform sampler2D uNormal; uniform vec3 uSunColor, uHaze;
      varying vec2 vUv; varying float vLen;
      #include <fog_pars_fragment>
      void main() {
        float a = texture2D(uNormal, vec2(vUv.x * 1.6, vUv.y * 0.35 + uTime * 0.42)).x;
        float b = texture2D(uNormal, vec2(vUv.x * 3.7 + 0.3, vUv.y * 0.6 + uTime * 0.75)).y;
        float s = smoothstep(0.3, 0.75, a * 0.6 + b * 0.5);
        float edge = smoothstep(0.0, 0.16, vUv.x + (b - 0.5) * 0.12) * smoothstep(1.0, 0.84, vUv.x - (a - 0.5) * 0.12);
        float foam = smoothstep(0.28, 0.0, vUv.y);
        vec3 c = mix(vec3(0.30, 0.56, 0.56), vec3(0.95, 1.0, 0.98), clamp(s + foam * 0.7, 0.0, 1.0)) * (0.35 + 0.6 * uSunColor);
        gl_FragColor = vec4(c, edge * (0.62 + 0.35 * s) * smoothstep(0.0, 0.05, vUv.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** Surfaces of the runners, keyed by the material half of their mesh names. */
function runnerMaterials(std) {
  const weave = grainNormal('weave'), grain = grainNormal('leather');
  weave.repeat.setScalar(3); grain.repeat.setScalar(2.6);
  const cloth = { roughness: 0.92, normalMap: weave, normalScale: new THREE.Vector2(0.45, 0.45), side: THREE.DoubleSide };
  const skin = std({ roughness: 0.56 });
  // light bleeding through skin: warm the edge of the shadow
  skin.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
      outgoingLight += diffuseColor.rgb * vec3(0.32, 0.12, 0.07) * (0.22 + rim * 0.5);
      #include <opaque_fragment>`);
  };
  return {
    skin, eye: std({ roughness: 0.1 }), hair: std({ roughness: 0.5 }), metal: std({ roughness: 0.32, metalness: 0.85 }),
    leather: std({ roughness: 0.6, normalMap: grain, normalScale: new THREE.Vector2(0.5, 0.5) }),
    fabric: std(cloth), cloth: std(cloth), accent: std(cloth),
    hidden: new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
  };
}

export class MaterialLibrary {
  constructor() {
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...o });
    const stone = stoneTexture(), wood = woodTexture(), bark = barkTexture(), ground = groundTexture();
    this.stone = std({ ...stone, roughness: 0.88, normalScale: new THREE.Vector2(0.9, 0.9) });
    this.ground = std({ ...ground, roughness: 1 });
    this.wood = std({ ...wood, roughness: 0.8 });
    this.bark = std({ ...bark, roughness: 0.95 });
    this.foliage = foliageMaterial();
    this.metal = std({ roughness: 0.34, metalness: 0.85 });
    this.gold = std({ roughness: 0.26, metalness: 0.72, emissive: 0x7a4200, emissiveIntensity: 0.55 });
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.9, 1.9, 1.9) });
    this.runner = runnerMaterials(std);
    this.water = waterMaterial();
    this.waterfall = waterfallMaterial();
    this.waterfall.uniforms.uNormal = this.water.uniforms.uNormal;
  }
  dispose() {
    const { runner, ...world } = this;
    for (const m of [...Object.values(world), ...Object.values(runner)]) {
      for (const k of ['map', 'normalMap']) m[k]?.dispose();
      m.uniforms?.uNormal?.value?.dispose();
      m.dispose();
    }
  }
}
export { HAZE_GLSL };
