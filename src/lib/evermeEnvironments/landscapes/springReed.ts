// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { gl, random, smooth } from './common';

// This entire blade moves on one joint. Keep the landing point, the dew
// and the shadow in the blade's local coordinates all the way to takeoff.
const rest = 0.694;
function onBlade(t: number, side: number, out: T.Vector3) {
  const width = 0.051 * Math.pow(Math.sin(Math.PI * t), 0.74);
  return out.set(
    -0.798 * t + 0.012 * side * width,
    0.272 * Math.sin(2.636 * t) - 0.027 * t + width * (0.128 * Math.abs(side) + side * (0.16 - 0.67 * t)),
    0.153 * t + width * side + 0.023 * Math.sin(5 * t),
  );
}
export function springReed(scene: T.Scene, drip: T.IUniform<T.Vector3>) {
  const reed = new T.Group();
  reed.position.set(3.714, -0.012, -0.344);
  const geo = new T.PlaneGeometry(1, 1, 42, 8);
  const { position, uv } = geo.attributes;
  const point = new T.Vector3();
  for (let j = 0; j < position.count; j++) {
    onBlade(uv.getX(j), uv.getY(j) * 2 - 1, point);
    position.setXYZ(j, point.x, point.y, point.z);
  }
  const foot = onBlade(rest, 0, new T.Vector3());
  const axis = onBlade(rest + 0.001, 0, new T.Vector3())
    .sub(foot)
    .normalize();
  const normal = axis
    .clone()
    .cross(onBlade(rest, 0.01, new T.Vector3()).sub(foot))
    .normalize();
  const basis = new T.Matrix4().makeBasis(axis.clone().cross(normal), axis, normal);
  const feet = new T.Quaternion().setFromRotationMatrix(basis);
  const shade = { value: new T.Vector2() };
  const drop = { value: new T.Vector2() };
  const leaf = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { shade, drop, foot: { value: foot } },
      vertexShader: `varying vec2 v; varying vec3 p;
      void main(){v=uv;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:
        gl +
        `
      varying vec2 v; varying vec3 p; uniform vec3 foot; uniform vec2 shade,drop;
      void main(){
        float flank=abs(v.y-.5);
        float rib=bell(84.*flank);
        float fibre=evNoise2(v*vec2(4.,173.));
        float line=sin(158.*v.y+.19*sin(16.*v.x)+.54*fibre);
        float light=.026*line+.078*evNoise2(v*vec2(34.,215.))+.111*evNoise2(v*vec2(9.,27.))+.111*fibre;
        float speck=evNoise2(v*vec2(457.,158.));
        light+=.081*(speck-.5)+.061*bell(10.*sin(v.x*104.+flank*23.+.831*fibre));
        float tissue=evFbm2(v*vec2(8.,1.6)+.31*fibre);
        vec3 col=mix(vec3(.059,.214,.083),vec3(.585,.753,.149),pow(v.x,.82));
        col*=.516+.442*tissue+light+.154*smoothstep(.453,.546,v.y)+.17*flank;
        col+=vec3(.063,.096,.061)*smoothstep(.47,.94,v.y);
        col-=vec3(.027,.086,.071)*step(.788,speck)*tissue;
        col+=vec3(.251,.296,.147)*(rib+.93*smoothstep(.456,.499,flank));
        // Project the two halves of the wings in the direction of the
        // morning sun. The two shadows shorten as the wings close.
        vec2 q=p.xz-foot.xz+vec2(.013,-.016);
        vec2 b=mat2(-.213,.977,-.977,-.213)*q;
        float body=bell(length(b*vec2(119.,35.)));
        float w=shade.y;
        b+=vec2(.027,-.034)*sin(w);
        b.x=abs(b.x)/max(.22,cos(w));
        float front=length((b-vec2(.061,-.034))*vec2(18.2,27.8));
        float back=length((b-vec2(.043,.021))*vec2(23.9,31.2));
        float wing=1.-smoothstep(.6,1.43,min(front,back));
        col*=1.-shade.x*min(.754,.396*wing+.676*body);
        vec2 tip=v-vec2(drop.x,.731);
        col*=1.-.51*drop.y*bell(length(tip*vec2(42.,2.7)));
        col+=vec3(.51,.47,.23)*drop.y*bell(length((tip-vec2(.009,-.083))*vec2(118.,17.)));
        gl_FragColor=vec4(col,1.);
      }`,
    }),
  );
  leaf.name = 'butterfly-perch';
  reed.add(leaf);
  const dew = new T.InstancedMesh(
    new T.SphereGeometry(1, 16, 10),
    new T.ShaderMaterial({
      vertexShader: `varying vec3 N;
      void main(){N=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 N;
      void main(){
        vec3 n=normalize(N);
        float rim=pow(1.-abs(n.z),2.1);
        float glint=pow(max(.0,dot(n,normalize(vec3(.28,.635,.75)))),84.);
        float foot=pow(max(.0,dot(n,normalize(vec3(-.233,-.816,.52)))),10.);
        vec3 sky=mix(vec3(.107,.201,.079),vec3(.613,.853,.876),smoothstep(.213,.68,n.y));
        sky*=.86+.16*cos(n.x*9.+n.y*2.)+.09*sin(13.*n.x);
        sky+=vec3(.114,.235,.089)*smoothstep(.18,.66,-n.y);
        gl_FragColor=vec4(sky+glint+rim*.682+vec3(.887,.916,.542)*foot,1.);
      }`,
    }),
    6,
  );
  const pose = new T.Object3D();
  for (const [i, [t, u, r]] of [
    [0.879, 0.46, 0.0123],
    [0.84, 0.21, 0.004],
    [0.895, -0.56, 0.0036],
    [0.485, 0.27, 0.007],
    [0.431, 0.62, 0.0033],
    [0.207, 0.334, 0.009],
  ].entries()) {
    onBlade(t, u, pose.position);
    pose.position.y += r * 0.596;
    pose.scale.set(r, 0.841 * r, r);
    pose.updateMatrix();
    dew.setMatrixAt(i, pose.matrix);
  }
  dew.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const tip = onBlade(1, 0, new T.Vector3());
  reed.add(dew);
  scene.add(reed);
  const rng = random(10476);
  const clump = new T.InstancedMesh(
    geo,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexShader: `varying vec2 st; varying float tint;
      void main(){st=uv;tint=fract(.618*float(gl_InstanceID));gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:
        gl +
        `varying vec2 st;varying float tint;void main(){
      vec3 green=mix(vec3(.036,.142,.099),vec3(.493,.657,.154),.487*tint+.443*st.x);
      float rib=bell((st.y-.5)*63.);
      float rim=smoothstep(.469,.5,abs(st.y-.5));
      float vein=evNoise2(st*vec2(7.,146.));
      float light=evNoise2(st*vec2(6.,1.52)+tint*19.);
      green*=.509+.39*st.x+.238*st.y+.086*vein+.161*light;
      green+=vec3(.198,.217,.059)*(.64*rib+rim);
      gl_FragColor=vec4(green,1.);}`,
    }),
    86,
  );
  for (let i = 0; i < clump.count; i++) {
    const z = rng() * 3.44 - 2.18;
    pose.position.set(3.857 + rng() * 0.587, -0.019, z);
    pose.rotation.set(0, rng() * 6.28, -rng() * 0.82);
    pose.scale.set(0.34 + rng() * 0.59, 0.713 + rng() * 0.73, 0.221 + rng() * 0.398);
    pose.updateMatrix();
    clump.setMatrixAt(i, pose.matrix);
  }
  scene.add(clump);
  return (anchor: T.Object3D, time: number, year: number, launch: number, stroke: number, crossing: number) => {
    const growth = smooth(0.592, 0.896, year);
    reed.visible = clump.visible = growth > 0.001;
    reed.scale.setScalar(growth);
    clump.position.y = -(1 - growth);
    reed.rotation.z = 0.016 * Math.sin(1.452 * time) + 0.011 * (1 - launch) + 0.014 * Math.sin(launch * Math.PI * 2);
    reed.rotation.x = 0.032 * Math.sin(0.94 * time);
    reed.updateMatrixWorld();
    anchor.position.copy(foot).applyMatrix4(reed.matrixWorld);
    anchor.quaternion.copy(reed.quaternion).multiply(feet);
    anchor.translateZ(0.02145 * growth);
    shade.value.set(1 - smooth(0.0, 0.28, launch), stroke);
    // The outer bead rolls to the tip before it drops. Drive the
    // parabolic fall and its water rings from one reversible clock.
    const slide = smooth(0.148, 0.244, crossing);
    const fall = Math.max(0, (crossing - 0.244) / 0.019);
    const wet = Math.min(1, fall * fall);
    const radius = 0.0123 * (1 - smooth(0.928, 1.116, fall));
    drop.value.set(0.879 + 0.121 * slide, 1 - smooth(0.0, 0.43, fall));
    onBlade(drop.value.x, 0.46, pose.position);
    pose.position.y += 0.00732;
    pose.position.y -= wet * (pose.position.y + reed.position.y - 0.003);
    pose.rotation.set(0, 0, 0);
    pose.scale.set(radius, radius * (0.842 + 0.513 * wet), radius);
    pose.updateMatrix();
    dew.setMatrixAt(0, pose.matrix);
    dew.instanceMatrix.needsUpdate = true;
    drip.value.set(reed.position.x + tip.x, reed.position.z + tip.z, (crossing - 0.263) * 12);
  };
}
