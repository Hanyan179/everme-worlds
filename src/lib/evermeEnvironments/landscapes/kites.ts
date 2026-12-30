import * as T from 'three';
import { createEnsemble, type MotionFrame } from '@/scenes/ensemble';
import { summerRibbons } from '@/scenes/ribbons';
import { gl } from './common';

const paperSurface =
  gl +
  `
uniform vec3 ink,trim;uniform float style,interest;
varying vec2 st;varying float glow;
void main(){
  vec2 q=st;
  float w=abs(q.x),h=q.y;
  float centre=1.-smoothstep(.004,.009,w);
  float crease=1.-smoothstep(.002,.01,abs(h-.631));
  float seam=1.-smoothstep(.003,.011,abs(w-.938));
  float texture1=evNoise2(q*256.);
  float texture2=evNoise2(q*131.);
  vec3 silk=vec3(1.,.954,.779);
  float side=step(0.,q.x);
  float counter=mix(side,1.-side,step(.631,h));
  vec3 dye=mix(ink,trim,.29+.42*glow);
  vec3 c=mix(dye,silk,counter);
  float stamp=length(vec2(q.x*.47,(h-.435)*1.35));
  if(style==0.){
    float moon=1.-smoothstep(.123,.126,stamp);
    float halo=1.-smoothstep(.002,.006,abs(stamp-.159));
    c=mix(c,mix(trim,ink,counter),moon+halo*.57);
    float bows=fract(6.*h-3.*w);
    c=mix(c,ink,(1.-smoothstep(.0,.039,abs(bows-.57)))*.29*step(.733,h));
  }else if(style==1.){
    float feather=smoothstep(.41,.47,h-.087*sin(3.14*w));
    c=mix(ink,mix(trim,silk,.73),feather);
    c=mix(c,ink,smoothstep(.712,.726,h+.31*w));
    c=mix(c,silk,1.-smoothstep(.012,.026,abs(h-.317*w-.364)));
    float arrow=length(vec2(w-.71,(h-.49)*2.15));
    c=mix(c,trim,smoothstep(.052,.054,arrow)*(1.-smoothstep(.076,.079,arrow)));
    c=mix(c,silk,.54*(1.-smoothstep(.007,.012,abs(h-.25*w-.21))));
  }else{
    vec2 p=vec2((w-.5)*3.7,h*11.);
    float rows=floor(p.y);
    float scale=length(vec2(fract(p.x+.5*mod(rows,2.))-.5,fract(p.y)*.63));
    float block=step(.376,h);
    c=mix(mix(silk,trim,.25+smoothstep(.15,.59,h)),ink,block);
    c=mix(c,silk,.55*block*(1.-smoothstep(.012,.044,abs(scale-.41))));
    c=mix(c,silk,smoothstep(.784,.795,h));
  }
  c=mix(c,trim,(1.-smoothstep(.041,.052,1.-w))*.63);
  c*=.867+.171*glow+.059*texture1+.052*(texture2-.5);
  c*=1.-.092*centre-.108*crease-.28*seam;
  c+=.071*interest+.013*grain();
  gl_FragColor=vec4(c,1.);
}`;
function frameShape(style: number) {
  const geo = new T.PlaneGeometry(1, 1, 32, 38);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2,
      v = p.getY(i) + 0.5;
    const side = Math.abs(u);
    const upper = v > 0.631;
    let y = -0.972 + 1.856 * v;
    let half = 0.706 * (upper ? (1 - v) / 0.369 : v / 0.631);
    if (style === 1) {
      half = 1.139 * (upper ? (1 - v) / 0.369 : 0.178 + (0.822 * v) / 0.631);
      y += Math.pow(side, 1.48) * (0.14 * (1 - v) - 0.446 * Math.pow(1 - v, 4) + 0.321 * Math.sin(Math.PI * v));
    }
    if (style === 2) half = (0.953 + 0.071 * Math.sin(v * 10)) * 0.736 * Math.pow(Math.sin(Math.PI * v), 0.681);
    const belly =
      (1 - side) * (0.063 + 0.147 * Math.sin(Math.PI * v)) + 0.057 * Math.sin(side * 3.14) * Math.sin(Math.PI * v);
    p.setXYZ(i, u * half, y, belly);
  }
  geo.computeVertexNormals();
  return geo;
}

function fabricTails(parent: T.Group, uniforms: Record<string, T.IUniform>) {
  const shape = new T.PlaneGeometry(1, 1, 1, 54);
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
      uniform float time,gust,phase;
      varying vec2 st;
      void main(){
        float side=float(gl_InstanceID);
        float u=.5-position.y;
        float edge=position.x;
        float wave=time*3.28+phase-u*8.46-.92*side;
        float wave2=time*2.64+phase-u*6.8-.43*side;
        float anchor=-.964;
        float bend=sin(wave)*.28+cos(wave2)*.164;
        float twist=cos(1.18*wave+2.*phase);
        vec3 p=vec3(
          -u*(.62+side*.63+bend+.23*gust)+edge*.085,
          anchor-u*(2.41-.433*side)+.184*u*cos(wave2)-.049*gust*u,
          .06-u*.58+u*.224*sin(wave*1.21)+edge*.082*twist
        );
        st=vec2(side,u);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec2 st;uniform vec3 ink,trim;
      void main(){
        float stitch=step(.946,fract(st.y*9.));
        vec3 color=mix(trim,ink,st.x);
        gl_FragColor=vec4(mix(color,vec3(1.,.867,.579),.13+.44*stitch),1.);
      }`,
  });
  const mesh = new T.InstancedMesh(shape, material, 2);
  mesh.frustumCulled = false;
  parent.add(mesh);
}

export function summerKites(scene: T.Scene, camera: T.PerspectiveCamera, time: T.IUniform<number>) {
  const foils = [0, 1, 2].map(frameShape);
  const cast = createEnsemble(scene, camera, 6, (parent) => {
    const anchor = new T.Group(),
      phase = { value: 0 },
      gust = { value: 0 },
      interest = { value: 0 };
    const uniforms = {
      time,
      phase,
      gust,
      interest,
      style: { value: 0 },
      ink: { value: new T.Vector3() },
      trim: { value: new T.Vector3() },
    };
    const paper = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms,
      vertexShader: `
        varying vec2 st;varying float glow;
        uniform float gust,time,phase;
        void main(){
          vec3 p=position;
          float x=uv.x*2.-1.;
          float curl=sin(time*3.2+phase+uv.y*5.)*.52+.67*gust;
          p.z+=.085*abs(x)*curl+.044*x*x*sin(1.7*time+uv.y);
          p.y+=x*x*.046*curl;
          st=vec2(x,uv.y);
          glow=.538+.36*normal.x+.19*curl;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader: paperSurface,
    });
    const sails = foils.map((geometry) => new T.Mesh(geometry, paper));
    anchor.add(...sails);
    const line = new T.BufferGeometry();
    const pts = new T.BufferAttribute(new Float32Array(52 * 3), 3);
    line.setAttribute('position', pts);
    const cotton = new T.Line(
      line,
      new T.LineBasicMaterial({
        color: 0xfff5d7,
        transparent: true,
        opacity: 0.49,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    cotton.frustumCulled = false;
    fabricTails(anchor, uniforms);
    parent.add(cotton, anchor);
    return { anchor, cotton, pts, phase, gust, interest, sails, uniforms, ordinal: -1 };
  });
  const lanes = [
    [0.121, 0.261, -10.18, 1.14],
    [-0.384, 0.269, -13.83, 1.07],
    [0.494, 0.414, -6.26, 0.876],
    [-0.172, 0.398, -20.76, 1.08],
    [0.584, 0.241, -17.62, 1.069],
    [-0.72, 0.356, -21.4, 0.957],
  ];
  const tallLanes = [
    [0.113, 0.416, -10.18, 1.046],
    [-0.491, 0.281, -17.83, 0.968],
    [0.49, 0.263, -24.46, 1.15],
  ];
  const seam = new T.Vector3();
  return {
    targets: cast.targets,
    frame(f: MotionFrame) {
      const narrow = T.MathUtils.smoothstep(camera.aspect, 0.438, 1.174);
      const portrait = camera.aspect < 0.94;
      const mix = T.MathUtils.lerp;
      const range = Math.min(camera.aspect, 1.64);
      cast.frame(
        f,
        (a, m) => {
          if (a.ordinal !== m.ordinal) {
            a.ordinal = m.ordinal;
            const [ink, trim] = summerRibbons(m.ordinal);
            a.uniforms.ink.value.fromArray(ink);
            a.uniforms.trim.value.fromArray(trim);
            const style = m.ordinal % a.sails.length;
            a.uniforms.style.value = style;
            a.sails.forEach((sail, i) => {
              sail.visible = i === style;
            });
          }
          const row = lanes[m.slot],
            small = tallLanes[m.slot] ?? row;
          const phase = 2.39996 * m.ordinal;
          const sun = f.time;
          const {
            x: side,
            y: level,
            z,
            w: span,
          } = m.layout(
            mix(small[0], row[0], narrow),
            mix(small[1], row[1], narrow),
            mix(small[2], row[2], narrow),
            mix(small[3], row[3], narrow),
          );
          const depth = 13.8 - z;
          const spread = 0.414 * depth * range;
          const appear = T.MathUtils.smootherstep(m.presence, 0, 1);
          const slide = (1 - appear) * (m.arriving ? -1 : 1) * m.direction;
          const x = -3 + 0.287 * depth + spread * 0.846 * side;
          const gust =
            0.44 * Math.sin(0.34 * x - 2.1 * f.time + 0.22 * z) + 0.15 * Math.sin(0.72 * x - 3 * f.time + phase);
          const drift = 0.318 * Math.sin(sun * 0.416 + phase) + 0.158 * Math.sin(sun * 0.831 + phase * 0.697);
          const height = 0.95 + depth * (0.052 + (0.5 - level) * 0.817);
          const lift = m.hover + 0.93 * m.focus;
          a.anchor.position.set(
            x + drift + 0.315 * gust + 0.38 * f.walk + 1.631 * slide,
            height +
              0.32 * Math.sin(0.614 * sun + phase) +
              0.146 * gust +
              f.walk * (1.62 - 1.19 * level) +
              0.121 * lift +
              3.47 * slide,
            z + 0.381 * Math.cos(0.36 * sun + phase),
          );
          a.anchor.rotation.set(
            0.131 + 0.148 * Math.sin(sun * 0.61 + phase),
            -0.234 + 0.16 * Math.cos(0.41 * sun + phase),
            -0.164 + 0.17 * Math.sin(sun * 0.71 + phase) + 0.148 * gust - 0.081 * lift,
          );
          const scale = span * appear * (1 + 0.087 * lift);
          a.anchor.scale.setScalar(scale);
          a.phase.value = phase;
          a.gust.value = gust;
          a.interest.value = lift;
          a.cotton.material.opacity = (0.286 + 0.15 * lift) * appear;
          seam.set(0, 0.13, 0.199);
          a.anchor.localToWorld(seam);
          for (let i = 0; i < a.pts.count; i++) {
            const v = i / (a.pts.count - 1);
            const sag = Math.sin(Math.PI * v);
            a.pts.setXYZ(
              i,
              mix(seam.x, x * 0.56 - 2, v) - sag * (0.73 + 0.41 * gust),
              mix(seam.y, -3.7, v) - sag * (0.946 + 0.18 * Math.sin(v * 3.71 + phase + sun)),
              mix(seam.z, 2.54 + 0.76 * Math.cos(phase), v) + 0.57 * sag,
            );
          }
          a.pts.needsUpdate = true;
          return scale * 1.04;
        },
        (goal, p, a) => {
          const scale = a.anchor.scale.x;
          const distance = portrait ? Math.max(5.38, 4.12 / camera.aspect) : 4.6;
          goal.eye.set(
            p.x + scale * (-0.751 + 0.31 * f.pan),
            p.y + scale * (-1.72 + 0.21 * f.tilt),
            p.z + scale * distance,
          );
          goal.aim.copy(p);
          goal.y = portrait ? 0.346 : 0.423;
        },
      );
    },
  };
}
