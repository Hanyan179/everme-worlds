// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

export type OpticalUniforms = Record<'u_time' | 'u_opacity' | 'u_pixelRatio', T.IUniform<number>>;

/** Wide diffraction and soft scattered light share a subpixel core. Billboarding
 * only the light keeps the position of a star and its pick target identical. */
export function starLight(optics: OpticalUniforms, tint: T.Vector3, seed: number) {
  const uniforms = {
    ...optics,
    tint: { value: tint },
    phase: { value: seed * 6.28318 },
    power: { value: 1 },
    arrival: { value: 1 },
  };
  const mat = new T.ShaderMaterial({
    uniforms,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 st;
      void main(){
        st=position.xy*2.;
        vec4 p=modelViewMatrix[3];
        p.xy+=position.xy*length(modelMatrix[0].xyz);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      uniform float phase,power,arrival,u_time,u_opacity;
      uniform vec3 tint;
      varying vec2 st;
      void main(){
        vec2 p=st;
        float r=length(p);
        float breath=1.+.075*sin(1.46*u_time+phase)+.049*sin(3.61*u_time+4.*phase);
        float px=max(.0001,fwidth(p.x));
        float ray=exp(-abs(p.x)*5.8-abs(p.y)*162.)+.81*exp(-abs(p.y)*7.6-abs(p.x)*173.);
        vec2 d=mat2(.7071,.7071,-.7071,.7071)*p;
        ray+=.23*exp(-min(abs(d.x),abs(d.y))*121.-r*9.2);
        float light=1.-smoothstep(.043,.043+px*1.62,r);
        float nebula=.194*exp(-r*3.85)+.73*exp(-r*15.6)+.29*exp(-r*9.);
        float sun=1.77*exp(-r*49.)+ray*.87;
        vec3 col=tint*nebula*breath+mix(tint,vec3(1.),.61)*sun+vec3(1.25)*light;
        gl_FragColor=vec4(col,(1.-smoothstep(.74,1.,r))*breath*power*arrival*u_opacity);
      }`,
  });
  const lamp = new T.Mesh(new T.PlaneGeometry(1, 1), mat);
  lamp.frustumCulled = false;
  return { lamp, uniforms };
}

/** One independently lit depth layer. Most stars are dim dust, a small fraction
 * have a resolvable core and an aureole. Size is specified at a given distance. */
export function starCloud(
  count: number,
  seed: number,
  time: T.IUniform<number>,
  write: (i: number, rng: () => number, position: T.Vector3, light: T.Vector3) => void,
  transform = '',
  reference = 12,
) {
  const coords = new Float32Array(3 * count);
  const tint = new Float32Array(3 * count);
  const scale = new Float32Array(2 * count);
  const p = new T.Vector3();
  const color = new T.Vector3();
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    write(i, rng, p, color);
    p.toArray(coords, 3 * i);
    color.toArray(tint, 3 * i);
    scale[2 * i] = rng();
    scale[2 * i + 1] = rng();
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(coords, 3));
  geo.setAttribute('tint', new T.BufferAttribute(tint, 3));
  geo.setAttribute('magnitude', new T.BufferAttribute(scale, 2));
  const strength = { value: 1 };
  const spread = { value: 1 };
  const pixels = { value: 1 };
  const drift = { value: 0 };
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { time, pixels, strength, spread, drift, reference: { value: reference } },
    vertexShader: `attribute vec2 magnitude;
      attribute vec3 tint;
      uniform float time,pixels,reference,spread,strength,drift;
      varying vec3 flux;
      varying float halo;
      void main(){
        float a=magnitude.x;
        float b=magnitude.y;
        vec3 p=position;
        float energy=1.;
        ${transform}
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float factor=clamp(reference/max(-mv.z,.001),.37,3.5);
        halo=pow(a,72.);
        float scintillation=.9+.15*sin(b*924.+time*(.52+1.34*b))+.081*sin(a*432.+3.11*time);
        float absolute=1.04+2.26*a*a+12.2*halo;
        float size=absolute*spread*factor*pixels;
        gl_PointSize=clamp(size,1.,44.*pixels);
        flux=tint*energy*scintillation*strength*(.37+.96*a*a+.78*halo)*smoothstep(.4,1.5,-mv.z)*min(1.,size);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `varying vec3 flux;
      varying float halo;
      void main(){
        vec2 uv=gl_PointCoord*2.-1.;
        float r=dot(uv,uv);
        float v=exp(-r*(3.7+62.*halo))+.17*halo*exp(-r*4.6)+.23*halo*exp(-r*17.);
        gl_FragColor=vec4(flux,v);
      }`,
  });
  const cloud = new T.Points(geo, material);
  cloud.frustumCulled = false;
  cloud.onBeforeRender = (renderer) => {
    pixels.value = Math.min(2, renderer.domElement.height / 820);
  };
  return { cloud, strength, spread, drift };
}
