/** Textureless value noise, 0..1. All chunks can coexist in a GLSL ES 1.00 or 3.00 program. */
export const GLSL_NOISE_2D = /* glsl */ `
  float vfxHash2(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise2D(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 w = f*f*(3.0 - 2.0*f);
    return mix(mix(vfxHash2(i), vfxHash2(i + vec2(1.,0.)), w.x),
               mix(vfxHash2(i + vec2(0.,1.)), vfxHash2(i + 1.), w.x), w.y);
  }
`;

/*!
 * Simplex noise adapted from Ian McEwan, Ashima Arts (webgl-noise).
 * Copyright (C) 2011 by Ashima Arts. MIT License.
 * Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files (the "Software"), to deal in
 * the Software without restriction, including without limitation the rights to
 * use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
 * the Software, and to permit persons to whom the Software is furnished to do so,
 * subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
export const GLSL_NOISE_3D = /* glsl */ `
  vec4 vfxPermute(vec4 x) { return mod((34.0*x + 1.0)*x, 289.0); }
  float noise3D(vec3 p) {
    vec3 cell = floor(p + dot(p, vec3(1./3.)));
    vec3 a = p - cell + dot(cell, vec3(1./6.));
    vec3 order = step(a.yzx, a.xyz);
    vec3 low = min(order, 1. - order.zxy), high = max(order, 1. - order.zxy);
    vec3 b = a - low + 1./6., c = a - high + 1./3., d = a - .5;
    cell = mod(cell, 289.);
    vec4 h = vfxPermute(vfxPermute(vfxPermute(cell.z + vec4(0.,low.z,high.z,1.))
                          + cell.y + vec4(0.,low.y,high.y,1.))
                          + cell.x + vec4(0.,low.x,high.x,1.));
    vec4 j = h - 49. * floor(h / 49.);
    vec4 ix = floor(j / 7.);
    vec4 x = (ix * 2. + .5)/7. - 1.;
    vec4 y = ((j - 7.*ix) * 2. + .5)/7. - 1.;
    vec4 z = 1. - abs(x) - abs(y);
    vec4 fold = -step(z, vec4(0.));
    x += (floor(x)*2. + 1.) * fold;
    y += (floor(y)*2. + 1.) * fold;
    vec4 norm = 1.79284291400159 - .85373472095314 * (x*x + y*y + z*z);
    vec4 grad = x*vec4(a.x,b.x,c.x,d.x) + y*vec4(a.y,b.y,c.y,d.y) + z*vec4(a.z,b.z,c.z,d.z);
    vec4 m = max(.6 - vec4(dot(a,a),dot(b,b),dot(c,c),dot(d,d)), 0.);
    m *= m;
    return 42. * dot(m*m, grad*norm);
  }
`;

/** Include GLSL_NOISE_3D before this chunk. */
export const GLSL_FBM_3D = /* glsl */ `
  float fbm3D(vec3 p) {
    float sum = 0., weight = .57;
    for (int octave = 0; octave < 3; ++octave) {
      sum += weight * noise3D(p);
      p = p.yzx * 2.03 + vec3(13.7, 7.1, 19.3);
      weight *= .5;
    }
    return sum;
  }
`;

export const GLSL_FRESNEL = /* glsl */ `
  float fresnel(vec3 normalDir, vec3 viewDir, float power) {
    return pow(1. - clamp(dot(normalize(normalDir), normalize(viewDir)), 0., 1.), power);
  }
`;
