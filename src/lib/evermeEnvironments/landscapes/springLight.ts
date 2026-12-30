// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { gl, random } from './common';

// The light crosses two gaps between the birches. Its position is tied to
// the banks, so moving down to the lily also moves its reflected shafts.
export function springLight(scene: T.Scene, time: T.IUniform<number>, year: T.IUniform<number>) {
  const air = new T.Group();
  const light = new T.ShaderMaterial({
    uniforms: { year, time },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 P;
      void main(){
        vec4 p=instanceMatrix*vec4(position,1.);
        P=p.xyz;
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader:
      gl +
      `
      varying vec3 P;
      uniform float year;
      void main(){
        vec3 view=normalize(P-cameraPosition);
        float morning=smoothstep(.538,.85,year);
        vec3 sun=normalize(vec3(mix(-.618,.417,year),-.102+.763*year-.347*smoothstep(.352,.927,year),-1.));
        float halo=pow(max(.0,dot(view,sun)),9.);
        float across=P.x-P.y*1.286+.18*P.z;
        float w=evNoise2(vec2(across*.536,P.z+.031*time));
        float ray=evNoise2(vec2(across*2.97+.018*time,P.z));
        float thin=evNoise2(vec2(across*8.956+.023*time,P.z*.714));
        float shafts=smoothstep(.306,.843,.643*w+.258*ray+.11*thin);
        float edge=smoothstep(-.23,.26,P.y)*(1.-smoothstep(2.3,6.55,P.y));
        float mist=evFbm2(P.xy*vec2(.341,1.39)+P.z+.041*time);
        float vapour=exp(-max(0.,P.y)*1.76)*(.52+mist);
        float pool=bell((across-1.04)*.242);
        float warm=pool*shafts*(.142+.427*halo);
        float milky=.153*vapour+.14*halo;
        vec3 hue=mix(vec3(.911,.941,.829),vec3(1.,.814,.49),.63*halo+.26*shafts);
        gl_FragColor=vec4(hue,(warm+milky)*edge*morning);
      }`,
  });
  const layers = new T.InstancedMesh(new T.PlaneGeometry(28, 7), light, 2);
  const matrix = new T.Matrix4();
  layers.setMatrixAt(0, matrix.makeTranslation(0, 3.25, -13.2));
  layers.setMatrixAt(1, matrix.makeTranslation(0, 3.25, -4.36));
  air.add(layers);
  const rng = random(1026);
  const dots = new T.BufferGeometry();
  dots.setAttribute(
    'position',
    new T.BufferAttribute(
      Float32Array.from({ length: 236 * 3 }, () => rng()),
      3,
    ),
  );
  const pollen = new T.Points(
    dots,
    new T.ShaderMaterial({
      uniforms: { year, time },
      depthWrite: false,
      transparent: true,
      vertexShader: `uniform float year,time;
      varying float strength;
      void main(){
        float t=time*.263+position.x*72.;
        vec3 p=vec3(-3.76+9.7*position.x,.152+2.43*position.y,-8.81+9.43*position.z);
        p+=vec3(.23*cos(t*1.5),.126*sin(t),.38*sin(t+.44));
        float sun=.473+.421*sin(23.*position.z+time*.971+.33*sin(t*3.));
        vec4 q=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*q;
        gl_PointSize=clamp(16./max(.11,-q.z),1.25,6.7);
        strength=sun*smoothstep(.594,.879,year)*smoothstep(1.,3.,-q.z);
      }`,
      fragmentShader: `varying float strength;void main(){
      vec2 q=gl_PointCoord-.5;
      gl_FragColor=vec4(1.,.941,.656,strength*exp(-17.1*dot(q,q)));
    }`,
    }),
  );
  pollen.frustumCulled = false;
  air.add(pollen);
  scene.add(air);
  return air;
}

// Unfurl leaves at the same terminal shoots as the pink blossom. The
// small branches keep their own shadows even in the water's second view.
export function youngLeaves(
  spring: T.Group,
  sites: number[],
  tips: number,
  year: T.IUniform<number>,
  time: T.IUniform<number>,
) {
  const r = random(83209);
  const leaf = new T.PlaneGeometry(1, 1, 2, 7);
  const { position, uv } = leaf.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = uv.getY(i),
      v = uv.getX(i) * 2 - 1;
    const span = Math.pow(Math.sin(Math.PI * u ** 0.924), 0.893);
    position.setXYZ(i, 0.283 * v * span, 0.109 * span * Math.abs(v) - 0.411 * u * u, u);
  }
  const material = new T.ShaderMaterial({
    uniforms: { time, year },
    side: T.DoubleSide,
    vertexShader: `
      uniform float time,year;varying vec2 v;varying vec3 P;varying float tint;
      void main(){
        v=uv;
        tint=fract(float(gl_InstanceID)*.381967);
        vec3 root=instanceMatrix[3].xyz;
        float growth=smoothstep(.611+.086*tint,.963,year);
        vec3 q=position;
        q.y+=.146*sin(2.89*time+root.y*1.79+root.x*1.17+2.*tint)*v.y;
        vec4 p=instanceMatrix*vec4(q*growth,1.);
        p.x+=.029*sin(time+root.z);
        P=p.xyz;
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader:
      gl +
      `
      varying vec2 v;varying vec3 P;varying float tint;
      void main(){
        vec3 n=normalize(cross(dFdx(P),dFdy(P)));
        float sheen=abs(dot(n,normalize(vec3(.31,.69,-.37))));
        float dapple=evNoise3(P*2.8);
        float light=clamp(.584*sheen+.386*dapple+.371*tint-.186,.0,1.);
        float mid=bell((v.x-.5)*39.);
        vec3 shade=mix(vec3(.026,.117,.067),vec3(.324,.516,.074),light);
        shade+=vec3(.391,.363,.087)*pow(light,3.);
        shade+=vec3(.118,.167,.08)*mid;
        shade*=.712+.344*v.y;
        shade=mix(shade,vec3(.675,.819,.764),.83*haze(distance(P,cameraPosition),.057));
        gl_FragColor=vec4(shade,1.);
      }`,
  });
  const shoots = Math.floor(tips / 12);
  const leaves = new T.InstancedMesh(leaf, material, shoots * 5);
  const bud = new T.Object3D();
  let count = 0;
  for (let i = 0; i < shoots; i++) {
    const j = i * 36;
    const x = sites[j],
      y = sites[j + 1],
      z = sites[j + 2];
    if (z < -7.844 || Math.abs(x) > 8.71) continue;
    for (let k = 0; k < 5; k++) {
      const yaw = r() * Math.PI * 2;
      const size = 0.123 + 0.241 * r();
      bud.position.set(x, y - 0.011, z);
      bud.scale.setScalar(size);
      bud.rotation.set((r() - 0.47) * 1.25, yaw, r() * 1.53 - 0.72, 'YXZ');
      bud.updateMatrix();
      leaves.setMatrixAt(count++, bud.matrix);
    }
  }
  leaves.count = count;
  spring.add(leaves);
}
