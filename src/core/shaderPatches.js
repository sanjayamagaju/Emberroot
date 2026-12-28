/**
 * Replaces Three's flat fog with an atmospheric version used by every material:
 * fog glows toward the sun and pools as mist near the water.
 * Must be imported before any material is compiled.
 */
import { ShaderChunk } from 'three';
import { SUN_DIR } from '../utils/Constants.js';

const v = SUN_DIR.map((n) => n / Math.hypot(...SUN_DIR)).map((n) => n.toFixed(4)).join(', ');
export const SUN_GLSL = `const vec3 SUN_DIR = vec3(${v});`;

/** Colour of the haze in a given world direction. Shared with the sky dome so they match. */
export const HAZE_GLSL = /* glsl */`
vec3 hazeColor(vec3 base, vec3 dir) {
  float s = max(dot(dir, vec3(${v})), 0.0);
  return mix(base, base * vec3(1.5, 1.28, 1.02) + vec3(0.05, 0.025, 0.0), 0.75 * pow(s, 5.0));
}`;

ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogView;\n#endif';
ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogView = mvPosition.xyz;\n#endif';
ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogNear;
  uniform float fogFar;
  varying vec3 vFogView;
  ${HAZE_GLSL}
#endif`;
ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  float fogDist = length(vFogView);
  vec3 fogDir = (vec4(vFogView, 0.0) * viewMatrix).xyz;
  float fogY = cameraPosition.y + fogDir.y;
  float fogFactor = smoothstep(fogNear, fogFar, fogDist);
  fogFactor = max(fogFactor, (1.0 - smoothstep(-5.5, 2.5, fogY)) * smoothstep(14.0, 75.0, fogDist) * 0.7);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor(fogColor, fogDir / max(fogDist, 0.001)), fogFactor);
#endif`;
