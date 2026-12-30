// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

export const brush = `
  uniform float time, walk, width;
  float square(float v){return v*v;}
  float bell(float x){return exp(-x*x);}
  float hash(vec2 p){
    vec3 seed=fract(p.xyx*vec3(.1031,.0913,.0973));
    seed+=dot(seed,seed.yxz+33.33);
    return fract((seed.x+seed.y)*seed.z);
  }
  float noise(vec2 p){
    vec2 f=fract(p),u=f*f*(3.-2.*f),i=floor(p);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);
  }
  float wash(vec2 p){
    return .55*noise(p)+.26*noise(p*2.17+11.6)+.131*noise(p*4.71-3.9)+.059*noise(p*10.14);
  }
  const vec3 ivory=vec3(.979,.954,.886);
  const vec3 smoke=vec3(.725,.801,.771);
  const vec3 stone=vec3(.103,.206,.207);
  const vec3 soot=vec3(.047,.108,.119);
  const vec3 cinnabar=vec3(.856,.245,.131);
  const vec3 brass=vec3(.906,.644,.306);
  vec3 paper(vec3 dye) {
    // Fixed mulberry fibres stay put while mist travels across the mountains.
    vec2 p=gl_FragCoord.xy;
    float fleck=hash(p);
    float thread=noise(p*vec2(.062,.72)+p.y*.012);
    float tooth=.052*(fleck-.51)+.026*(thread-.53);
    return dye+tooth*(.42+.58*dye.g)-.09*smoothstep(.978,.998,fleck)*thread;
  }
  vec3 sunRay(){return normalize(vec3(width*(.168+.022*walk),.182-.043*walk,-1.));}
`;

export const project = `
  varying vec3 world;
  void main(){
    vec4 v=modelMatrix*vec4(position,1.);
    world=v.xyz;
    gl_Position=projectionMatrix*viewMatrix*v;
  }
`;

export function createPaper(scene: T.Scene) {
  const rings = Array.from({ length: 3 }, () => new T.Vector3(0, 0, -10));
  const uniforms = {
    time: { value: 0 },
    walk: { value: 0 },
    width: { value: 1 },
    drops: { value: rings },
  };
  const sky = new T.Mesh(
    new T.SphereGeometry(152, 32, 16),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: project,
      fragmentShader:
        brush +
        `
    varying vec3 world;
    void main() {
      vec3 ray=normalize(world-cameraPosition),sun=sunRay();
      vec2 p=ray.xy/max(.4,-ray.z);
      float edge=smoothstep(.015,.507,p.y);
      float vapour=wash(p*vec2(4.1,13.5)+vec2(10.-.009*time,.24));
      float tuft=wash(p*vec2(4.5,94.)+vec2(.014*time,vapour));
      vec3 c=mix(ivory,vec3(.704,.816,.823),edge*(.46+.56*vapour));
      float delta=length(ray-sun);
      float hue=exp(-delta*4.3);
      c=mix(c,vec3(1.,.803,.61),hue*(.53+.36*walk));
      c-=.051*(.48-vapour)+.037*(.51-tuft);
      float cloud=smoothstep(.51,.716,.62*vapour+.38*tuft);
      float rim=.052*(.74+.26*width);
      float relief=wash(p*vec2(92.,168.));
      float d=delta+.0021*(relief-.43);
      float ink=1.-smoothstep(rim-.0013,rim+.0012,d);
      vec3 pigment=mix(cinnabar,vec3(.987,.535,.237),.7*relief+.27*(1.-walk));
      c=mix(c,cinnabar,.115*bell(141.*(delta-rim)));
      c=mix(c,pigment,ink*(.97-.126*cloud));
      float veil=(.094*cloud+.75*smoothstep(.676,.84,tuft))*bell(22.*(p.y-.159+.033*walk));
      c=mix(c,ivory,veil);
      gl_FragColor=vec4(paper(c),1.);
    }`,
    }),
  );
  sky.renderOrder = -20;
  scene.add(sky);
  const river = new T.Mesh(
    new T.PlaneGeometry(256, 196),
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: project,
      fragmentShader:
        brush +
        `
      varying vec3 world;
      uniform vec3 drops[3];
      void main(){
        vec2 p=world.xz;
        vec3 view=normalize(world-cameraPosition);
        float remote=1.-smoothstep(.018,.126,-view.y);
        float textureScale=1.-smoothstep(.15,1.65,fwidth(p.y));
        float meander=p.y+.18*noise(.66*p+.13*time)+.098*sin(1.27*p.x+.428*p.y+.51*time);
        float ripple=noise(vec2(.46*p.x,.61*time+5.27*meander));
        float relief=noise(vec2(.81*p.x-.012*time,21.7*meander+1.17*ripple+.52*time));
        float brushed=wash(vec2(.24*p.x,6.8*meander+.42*time));
        float ink=smoothstep(.62,.82,.48*relief+.34*ripple+.18*brushed)*textureScale;
        float glint=bell(21.*(view.x-sunRay().x+.044*(ripple-.45)));
        float sheet=bell(4.7*(view.x-sunRay().x));
        vec3 colour=mix(ivory,smoke,smoothstep(.018,.46,-view.y)*.84);
        colour=mix(colour,vec3(.999,.857,.675),.56*sheet);
        colour-=vec3(.236,.202,.184)*ink;
        float washOut=.48+.41*brushed+.059*relief;
        float rust=smoothstep(.601,.817,.38*relief+.62*ripple);
        colour=mix(colour,vec3(.944,.594,.281),glint*(.21+.62*rust));
        colour+=vec3(.121,.128,.107)*sheet*rust;
        for(int i=0;i<3;i++){
          vec3 drop=drops[i];float age=time-drop.z;
          if(age<0.||age>4.2)continue;
          vec2 delta=p-drop.xy;
          float radius=sqrt(age+.028)*1.45-.212;
          float range=length(delta)+.023*sin(delta.x*14.+delta.y*7.)*(.2+.8*brushed);
          float brushWidth=max(fwidth(range),.026);
          float pulse=bell((range-radius)/brushWidth)+.7*bell((range-radius*.76)/(brushWidth*1.34));
          float pool=bell(range*4.)*exp(-age*1.42);
          float line=pulse*(1.-smoothstep(.05,3.85,age))*(.49+.47*ripple);
          colour=mix(colour,stone,clamp(.76*pool+.68*line,0.,1.));
          colour+=.36*vec3(1.,.73,.29)*line*smoothstep(.42,.68,brushed);
          washOut=max(washOut,line);
        }
        gl_FragColor=vec4(paper(colour),mix(washOut,.90,remote));
      }`,
    }),
  );
  river.position.set(0, 0, -61);
  river.rotation.x = -Math.PI / 2;
  river.renderOrder = -1;
  scene.add(river);
  const hit = new T.Vector3(),
    caster = new T.Raycaster();
  const water = new T.Plane(new T.Vector3(0, 1, 0), 0);
  let next = 0;
  return {
    uniforms,
    dab(pointer: T.Vector2, camera: T.PerspectiveCamera) {
      caster.setFromCamera(pointer, camera);
      if (!caster.ray.intersectPlane(water, hit) || hit.z < -46) return;
      rings[next].set(hit.x, hit.z, uniforms.time.value);
      next = (next + 1) % rings.length;
    },
  };
}
export type InkUniforms = ReturnType<typeof createPaper>['uniforms'];
export function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
