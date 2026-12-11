import { NOISE_GLSL } from '../../gl/glsl/noise';
import { STARS_GLSL } from '../../gl/glsl/stars';

/**
 * Fragment shader for the Projects dialog's starfield: the page sky's indigo base, star layers and
 * tone curve (see sky.frag.ts), without its nebulae or the hero's Earth, so the dialog's stars
 * twinkle just like the page's. Keep the layers and the curve in step with the sky. Opaque.
 */
export const STARFIELD_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec2 res;     // canvas size in CSS pixels
uniform float scale;  // device pixels per CSS pixel
uniform float time;
uniform vec2 offset;  // how far the stars have panned, in CSS pixels

${NOISE_GLSL}

${STARS_GLSL}

void main(){
  vec2 p = vec2(gl_FragCoord.x / scale, res.y - gl_FragCoord.y / scale);
  vec2 far = p + offset;

  // the sky's deep space and its three star layers
  const vec3 BASE = vec3(0.004, 0.006, 0.042);
  vec3 col = BASE;
  col += stars(far, 13.0, 0.17, 0.75, 0.0) * 0.75;
  col += stars(far + 91.0, 31.0, 0.20, 1.15, 0.0);
  col += stars(far + 17.0, 97.0, 0.16, 1.5, 0.45);

  // the sky's filmic roll-off
  col = 1.0 - exp(-col * 1.5);
  col = mix(vec3(dot(col, vec3(0.25, 0.60, 0.15))), col, 1.18);
  col = max(col, 0.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.25);
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;
