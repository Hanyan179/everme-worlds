// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { RoomFurniture, roundedOutline } from './roomGeometry';
import { harborGlass } from './harborGlass';
import { contactShade } from './roomSurfaces';
import { cushion } from './salon';
import { GLSL_NOISE } from './climate';
import { readingPendant } from './harborPosition';
import type { BuildPart } from './terrace';

// The depth of the upper floor is deliberately shorter. Its seaward
// corner projects over the deck, leaving the roof garden open to the sky.
export function headlandHouse(parent: T.Group, add: BuildPart, clock: T.IUniform<number>, day: T.IUniform<number>) {
  const rig = new RoomFurniture();
  const limestone = rig.finish(0xded3c0, 0.818);
  limestone.emissive.setRGB(0.052, 0.047, 0.036);
  // Honed stone. Cuts run around the corner, and the tiny pores remain
  // fixed to the material instead of moving with the camera.
  limestone.onBeforeCompile = (shader) => {
    shader.uniforms.day = day;
    shader.vertexShader =
      'varying vec3 ashlar;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nashlar=(modelMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 ashlar;uniform float day;\n' +
      GLSL_NOISE +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 surface=vec2(ashlar.x+.563*ashlar.z,ashlar.y);
        float vein=evFbm2(surface*vec2(.517,4.37));
        float pore=evNoise2(surface*83.4+vein);
        float freckle=evNoise2(surface*15.476+.67*vein);
        float cut=abs(fract((ashlar.x+ashlar.z)*.441)-.5);
        float edge=1.-smoothstep(.0006,.0028+.39*fwidth(cut),cut);
        float role=.742+.172*vein+.079*pore+.096*freckle-.192*edge;
        float glow=exp(-abs(ashlar.y-5.424)*8.43)+exp(-abs(ashlar.y-9.679)*8.61);
        float salt=evNoise2(vec2(1.23*ashlar.x,ashlar.z*.71)+.42*surface.y);
        diffuseColor.rgb*=role*(.77+.51*day)*(.734+.274*salt);
        diffuseColor.rgb+=vec3(.38,.176,.041)*glow;`,
      );
  };
  const graphite = rig.finish(0x232732, 0.69, 0.42);
  const oak = rig.finish(0x995a33, 0.74);
  const wash = rig.own(new T.MeshBasicMaterial({ color: new T.Color(1.42, 0.742, 0.247) }));
  const linen = rig.finish(0xc8b294, 0.95);
  linen.emissive.setRGB(0.051, 0.031, 0.016);
  const window = rig.own(harborGlass(clock, day));
  function band(
    x: number,
    y: number,
    z: number,
    width: number,
    depth: number,
    radius: number,
    height: number,
    m: T.Material,
  ) {
    const bevel = Math.min(0.023, height * 0.187);
    const g = new T.ExtrudeGeometry(roundedOutline(width - bevel * 2, depth - bevel * 2, radius - bevel), {
      depth: height - 2 * bevel,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 11,
    });
    g.rotateX(-Math.PI / 2);
    rig.mesh(g, m, [x, y + bevel, z]);
  }
  band(0.21, 5.337, 2.13, 24.56, 16.372, 1.441, 0.176, oak);
  band(0.21, 5.513, 2.13, 24.47, 16.328, 1.416, 0.109, graphite);
  band(0.21, 5.623, 2.13, 24.64, 16.506, 1.489, 0.531, limestone);
  band(0.21, 6.155, 2.13, 24.47, 16.376, 1.433, 0.062, graphite);
  band(0.21, 5.347, 2.13, 24.58, 16.389, 1.45, 0.038, wash);

  // The free corner wraps round, with real vertical returns in the glass.
  const center = -3.834;
  band(center, 9.909, 1.239, 17.831, 12.147, 2.316, 0.493, limestone);
  band(center, 10.404, 1.239, 17.689, 12.007, 2.266, 0.068, graphite);
  band(center, 9.763, 1.239, 17.723, 12.064, 2.236, 0.146, graphite);
  band(center, 9.632, 1.239, 17.438, 11.852, 2.173, 0.132, oak);
  band(center, 9.664, 1.239, 17.446, 11.863, 2.187, 0.038, wash);
  band(center, 6.211, 1.239, 17.394, 11.712, 2.181, 0.118, graphite);
  // A slim clerestory remains visible through the last bank of cloud.
  // It is the same warm spot we follow all the way down to the terrace.
  const bronze: [number, number, number] = [0.059, 0.061, 0.073];
  add(-4.101, 10.532, 0.624, 11.469, 0.154, 7.45, bronze);
  add(-4.101, 10.639, 0.624, 11.073, 0.071, 7.053, [0.014, 0.029, 0.068], 2);
  for (let k = 0; k < 13; k++) {
    add(-9.58 + k * 0.916, 10.681, 0.624, 0.048, 0.084, 7.183, bronze);
  }
  for (let k = 0; k < 4; k++) add(-4.064, 10.682, -2.723 + 2.251 * k, 11.153, 0.076, 0.067, bronze);
  add(-0.906, 10.663, 3.131, 3.561, 0.219, 1.917, bronze);
  add(-0.906, 10.794, 3.131, 3.321, 0.06, 1.716, [0.684, 0.328, 0.077], 2);
  for (let i = 0; i < 6; i++) add(-2.549 + 0.656 * i, 10.849, 3.131, 0.051, 0.081, 1.768, bronze);
  const glass = (x: number, y: number, z: number, w: number, h: number, a: number) => {
    const pane = rig.mesh(new T.PlaneGeometry(w, h), window, [x, y, z]);
    pane.rotation.y = a;
  };
  glass(-4.836, 7.957, 5.31, 12.05, 3.38, 0);
  glass(3.253, 7.957, -0.649, 7.841, 3.38, Math.PI / 2);
  rig.mesh(new T.CylinderGeometry(2.063, 2.063, 3.38, 16, 1, true, 0, Math.PI / 2), window, [1.191, 7.957, 3.247]);
  for (let i = 0; i <= 5; i++) rig.box([-10.861 + i * 2.41, 7.951, 5.319], [0.056, 3.391, 0.086], graphite);
  rig.box([3.216, 7.95, 3.252], [0.064, 3.391, 0.064], graphite);
  // Long linen folds hang just behind the glass. Their top seam stays
  // on the rail. The sea breeze only lifts the loose lower edge.
  const drape = rig.own(
    new T.ShaderMaterial({
      uniforms: { clock, day },
      side: T.DoubleSide,
      vertexShader: `uniform float clock;centroid varying vec3 linen;
        void main(){
          vec3 p=position;
          float slack=pow(1.-uv.y,1.7);
          float gust=sin(clock*.839+.836*p.x)+.43*sin(clock*1.377-p.y);
          float pleat=13.54*p.x+.681*slack*gust+.571*sin(p.x*2.42);
          p.z+=.072*sin(pleat)+.091*slack*gust;
          p.x+=.147*slack*gust;
          p.y+=slack*(.063+.046*cos(pleat+.27*clock));
          linen=vec3(pleat,uv.y,p.x);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `uniform float day;centroid varying vec3 linen;
        void main(){
          float seam=1.-smoothstep(.009,.017,abs(linen.y-.04));
          float roll=.493+.381*sin(linen.x)+.111*cos(2.*linen.x-1.33);
          float lit=exp(-.47*abs(linen.z+4.31))+.49*exp(-abs(linen.z-.46));
          vec3 warm=mix(vec3(.123,.069,.045),vec3(.578,.291,.132),roll);
          vec3 shade=mix(vec3(.126,.131,.146),vec3(.32,.305,.282),roll);
          vec3 fabric=mix(shade,warm,clamp(lit*1.661+.271,0.,1.));
          fabric+=vec3(.613,.367,.179)*(.211+.73*roll)*lit;
          fabric*=.58+.427*smoothstep(.0,.31,linen.y)+.254*day;
          fabric+=vec3(.602,.316,.147)*exp(-16.41*(1.-linen.y));
          gl_FragColor=vec4(fabric*(1.-.27*seam),1.);
        }`,
    }),
  );
  for (const [x, width] of [
    [-8.883, 3.261],
    [-5.781, 0.838],
    [0.013, 1.856],
  ]) {
    rig.mesh(new T.PlaneGeometry(width, 3.323, 66, 12), drape, [x, 7.967, 5.001]);
  }
  // Warm indirect light behind translucent shades, with a clear quiet bay
  // around the pendant and a reading bench at the corner.
  add(-5.81, 7.97, -2.63, 11.422, 3.424, 0.219, [0.51, 0.229, 0.079], 5);
  add(-10.92, 7.977, 0.081, 0.364, 3.4, 10.691, [0.106, 0.062, 0.029], 3);
  add(-0.601, 7.96, 0.18, 1.01, 3.339, 5.64, [0.288, 0.152, 0.074], 3);
  for (let j = 0; j < 6; j++) add(-7.17 + j * 0.185, 7.962, 5.637, 0.071, 3.34, 0.34, [0.088, 0.052, 0.034]);
  const [pendantX, pendantY, pendantZ] = readingPendant;
  for (let j = 0; j < 3; j++) {
    const x = pendantX - 0.59 * j,
      y = pendantY + 0.42 * Math.sin(j * 2.04);
    rig.rod([x, y, pendantZ], [x, 9.652, pendantZ], 0.018, graphite);
    rig.mesh(new T.SphereGeometry(0.225 - j * 0.025, 18, 12), wash, [x, y, pendantZ]);
  }
  rig.box([-3.31, 6.898, 3.173], [2.92, 0.121, 1.28], oak, 0.045);
  rig.box([-3.31, 6.575, 3.173], [0.59, 0.65, 0.71], graphite);
  for (const s of [-1, 1]) {
    rig.box([-3.31 + s * 1.383, 6.751, 3.667], [0.813, 0.437, 0.831], linen, 0.17);
    rig.box([-3.31 + s * 1.383, 6.981, 4.073], [0.813, 0.674, 0.232], linen, 0.11);
  }
  // A stack of clothbound books beside the upstairs light.
  for (let j = 0; j < 3; j++) {
    rig.box([-2.611, 7.003 + j * 0.083, 3.267], [0.482, 0.078, 0.331], j === 1 ? linen : oak, 0.013).rotation.y =
      0.172 * j;
  }
  rig.box([1.318, 6.605, 1.261], [1.789, 0.564, 3.421], linen, 0.182);
  glass(0, 6.771, 9.41, 21.749, 1.103, 0);
  for (const s of [-1, 1]) {
    glass(s * 10.871, 6.771, 1.618, 15.588, 1.103, Math.PI / 2);
    rig.box([s * 10.871, 7.341, 1.618], [0.039, 0.047, 15.602], graphite);
    rig.box([s * 10.871, 6.766, 9.406], [0.051, 1.129, 0.054], graphite);
  }
  rig.box([0, 7.341, 9.41], [21.781, 0.047, 0.055], graphite);
  rig.box([0, 6.263, 9.41], [21.781, 0.108, 0.128], graphite);
  for (let j = 1; j < 9; j++) rig.box([-10.871 + j * 2.718, 6.767, 9.41], [0.018, 1.11, 0.056], graphite);
  // The roof planter is open between the two rounded eaves.
  band(7.533, 6.188, 1.947, 5.781, 6.482, 1.067, 0.58, limestone);
  band(7.533, 6.771, 1.947, 5.61, 6.351, 1.061, 0.022, graphite);
  rig.box([6.771, 6.481, 5.911], [4.13, 0.4, 1.078], oak, 0.124);
  rig.box([6.771, 6.729, 5.911], [4.109, 0.212, 1.037], linen, 0.086);
  for (const s of [-1, 1]) {
    rig.box([s * 10.575, 2.61, 7.128], [1.391, 5.434, 5.226], limestone, 0.211);
    rig.box([s * 9.979, 2.61, 9.684], [0.087, 5.408, 0.066], graphite);
  }
  // The first outside seat looks along the path to the boat. Its red
  // woollen edge lifts just before the sliding door comes into view.
  const shadow = contactShade(rig);
  shadow(4.11, -0.014, 10.126, 3.978, 1.54);
  for (const x of [3.092, 5.136]) {
    rig.box([x, 0.247, 10.095], [0.106, 0.542, 0.818], graphite, 0.019);
    shadow(x, -0.012, 10.095, 0.416, 1.12);
  }
  for (let j = 0; j < 5; j++) rig.box([4.112, 0.483, 9.685 + 0.189 * j], [3.22, 0.097, 0.179], oak, 0.019);
  rig.mesh(cushion(2.167, 0.207, 0.886, 0.284), linen, [4.363, 0.625, 10.071]);
  const back = rig.mesh(cushion(0.634, 0.46, 0.353, 0.48), linen, [5.068, 0.907, 10.015]);
  back.rotation.set(-0.39, 0.349, -0.12);
  shadow(5.073, 0.733, 10.047, 0.769, 0.461, 0.349);
  const notebook = rig.finish(0x214d52, 0.74);
  const cream = rig.finish(0xead8c6, 0.562);
  cream.emissive.setRGB(0.103, 0.067, 0.042);
  for (const [y, thickness, material] of [
    [0.543, 0.024, notebook],
    [0.577, 0.044, cream],
    [0.608, 0.018, notebook],
  ] as const)
    rig.box([2.911, y, 10.157], [0.356, thickness, 0.453], material, 0.008).rotation.y = -0.267;
  rig.turned(
    [
      [0, 0],
      [0.071, 0],
      [0.103, 0.091],
      [0.111, 0.19],
      [0.098, 0.19],
      [0.092, 0.107],
      [0.021, 0.032],
    ],
    cream,
    [3.044, 0.535, 9.792],
  );
  rig.turned(
    [
      [0, 0],
      [0.098, 0],
      [0.098, 0.005],
      [0, 0.005],
    ],
    graphite,
    [3.044, 0.678, 9.792],
  );
  rig.mesh(new T.TorusGeometry(0.055, 0.014, 9, 23), cream, [3.151, 0.637, 9.792]);
  shadow(3.044, 0.534, 9.792, 0.324, 0.287);
  const wool = rig.own(
    new T.ShaderMaterial({
      uniforms: { clock, day },
      side: T.DoubleSide,
      vertexShader: `uniform float clock;
      centroid varying vec2 thread;
      centroid varying float nap;
      void main(){
        float x=uv.x-.5;
        float loose=smoothstep(.57,1.,uv.y);
        float fold=cos(19.7*x+loose*.673*sin(clock*1.277));
        float billow=loose*(.053+.031*sin(1.271*clock+3.6*x));
        float bend=smoothstep(.469,.697,uv.y);
        float z=-.427+1.536*min(.46,uv.y)+.043*sin(1.73*bend)+fold*.024+billow;
        vec3 p=vec3(.523*x-.09*uv.y+billow*.26,0.,z);
        // A short rolled lip and a freely hanging end.
        p.y=.307-.049*bend-1.16*max(.0,uv.y-.558)-.009*fold+.016*x+.34*billow;
        nap=fold+.314*cos(x*43.);
        thread=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `uniform float day;
      centroid varying vec2 thread;
      centroid varying float nap;
      void main(){
        if(thread.y>.967&&fract(thread.x*26.)<.297)discard;
        vec3 wool=vec3(.298,.039,.017);
        float selvedge=abs(thread.y-.89);
        float trim=1.-smoothstep(.006,.015,abs(selvedge-.021));
        vec3 c=mix(wool,vec3(.681,.352,.146),trim*.697);
        c*=1.-.27*smoothstep(.42,.773,thread.y);
        gl_FragColor=vec4(c*(.66+.164*nap)*(.314+.811*day),1.);
      }`,
    }),
  );
  rig.mesh(new T.PlaneGeometry(1, 1, 38, 23), wool, [3.803, 0.455, 10.298]).castShadow = false;
  rig.batch();
  parent.add(rig.group);
}
