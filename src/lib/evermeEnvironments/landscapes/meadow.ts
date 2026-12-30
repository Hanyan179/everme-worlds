import * as T from 'three';
import { GLSL_NOISE } from '@/lib/evermeEnvironments/climate';
import { gl, random } from './common';

// Curved blades rooted in each bank. Stems and their seed heads share one gust field.
export function meadowStems(
  autumn: boolean,
  patch: (r: () => number) => number[] | null,
  count = autumn ? 23800 : 16700,
) {
  const r = random(8319);
  const seed: number[] = [],
    heights: number[] = [];
  const blades: number[] = [],
    lengths: number[] = [];
  for (let i = 0; i < count; i++) {
    const pair = patch(r);
    if (!pair) continue;
    const [x, y, z] = pair;
    const h = (autumn ? 0.41 : 0.155) * (0.34 + 1.57 * r());
    if (autumn && r() < 0.021) {
      seed.push(x, y, z);
      heights.push(0.63 + r() * 0.99, r(), r());
    }
    for (let j = 0; j < 4; j++) {
      blades.push(x, y, z);
      lengths.push(h * (0.57 + r() * 0.51), r(), r());
    }
  }
  return {
    autumn,
    seed: new Float32Array(seed),
    heights: new Float32Array(heights),
    blades: new Float32Array(blades),
    lengths: new Float32Array(lengths),
  };
}
export function meadow(
  scene: T.Object3D,
  time: T.IUniform<number>,
  stems: ReturnType<typeof meadowStems>,
  dusk: T.IUniform<number> = { value: 0 },
  season: T.IUniform<number> = { value: 1 },
) {
  const { autumn, seed, heights, blades, lengths } = stems;
  function batch(head: boolean) {
    const roots = head ? seed : blades,
      forms = head ? heights : lengths;
    if (!roots.length) return;
    const geo = new T.InstancedBufferGeometry();
    const plane = new T.PlaneGeometry(1, 1, 1, head ? 14 : 4);
    geo.setIndex(plane.index);
    geo.setAttribute('position', plane.attributes.position);
    geo.setAttribute('base', new T.InstancedBufferAttribute(roots, 3));
    geo.setAttribute('form', new T.InstancedBufferAttribute(forms, 3));
    geo.instanceCount = roots.length / 3;
    const mat = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { time, dusk, season },
      vertexShader:
        GLSL_NOISE +
        `uniform float time,season;
      attribute vec3 base,form;
      varying vec2 st;varying float light,patchLight;varying vec3 P;
      void main(){
        float y=position.y+.5;
        float spring=smoothstep(.506,.951,season+.125*(form.y-.4));
        float a=form.y*6.283;
        float wave=sin(dot(base.xz,vec2(1.6,.46))+time*1.55+form.z*.21)
           +.59*sin(3.74*base.z+base.x*.88+time*2.43);
        float sway=${autumn ? '.35+.129*wave' : '.024+.143*wave'};
        float bend=y*y*form.x;
        float width=${head ? 'mix(.0036,.094-.033*y,smoothstep(.63,.715,y))' : autumn ? '.025*(1.-.936*y)' : '(.012+.011*form.y)*(1.-.928*y)'};
        float spread=${head ? '.12' : autumn ? '.67' : '.227+.552*form.z'};
        vec3 p=base+vec3(0.,form.x*y-.052,0.);
        p=mix(base-vec3(0.,.093,0.),p,spring);
        bend*=spring;width*=spring;
        p.x+=(-sway+cos(a)*spread)*bend;
        p.xz+=${autumn ? 'vec2(1.,0.)' : 'vec2(cos(a),sin(a))'}*width*position.x;
        p.z+=sin(a)*bend*spread;
        p.y-=bend*(sway*sway*.51+form.z*spread*.4);
        st=vec2(position.x*2.,y);
        light=.23+form.z*.66+.11*wave;
        patchLight=evNoise2(base.xz*.74+.14);
        P=p;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader:
        gl +
        `
      uniform float dusk;
      varying vec2 st;varying float light,patchLight;varying vec3 P;
      void main(){
        float y=st.y;
        float l=(.64+.51*light)*(.48+.74*patchLight);
        vec3 col;
        ${
          head
            ? `
          float v=max(0.,(y-.66)/.34);
          float wind=abs(st.x);
          float blade=v-wind*(.117+.061*v);
          float feather=evNoise2(vec2(blade*67.,v*3.));
          float silk=evNoise2(vec2(blade*194.,v*7.3));
          float tip=pow(max(.0,sin(v*3.14159)),.71);
          if(y>.61&&wind>.026+(.616*feather+.363*silk)*tip)discard;
          col=mix(vec3(.36,.19,.123),vec3(1.,.798,.488),y*y)*l;
          if(y>.66)col=vec3(1.,.724,.436)*(.213+.356*l+.481*feather+.178*silk)+.096*(1.-wind);
        `
            : autumn
              ? `
          col=mix(vec3(.148,.093,.141),vec3(.94,.514,.211),pow(y,.84))*l;
          col+=vec3(.224,.178,.067)*smoothstep(.56,.91,light)*y;
        `
              : `
          float rib=.18*(1.-smoothstep(.0,.27,abs(st.x)));
          float side=.13*st.x-.081*abs(st.x);
          col=mix(vec3(.032,.148,.097),vec3(.484,.722,.168),y)*l*(1.+rib+side);
          col+=vec3(.147,.167,.069)*smoothstep(.52,.93,light)*y;
        `
        }
        col=mix(col,${autumn ? 'vec3(.61,.413,.391)' : 'vec3(.63,.799,.676)'},haze(length(P-cameraPosition),.039));
        col=mix(col,col*vec3(.43,.41,.54)+vec3(.014,.057,.164),dusk);
        gl_FragColor=vec4(col,1.);
      }`,
    });
    const m = new T.Mesh(geo, mat);
    if (autumn) m.layers.set(1);
    m.frustumCulled = false;
    scene.add(m);
    return m;
  }
  const grass = batch(false);
  batch(true);
  return grass;
}
