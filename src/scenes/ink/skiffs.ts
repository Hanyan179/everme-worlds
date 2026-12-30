// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { createEnsemble, type MotionFrame } from '../ensemble';
import { brush, type InkUniforms } from './paper';

type Point = [number, number, number];

// Hand-shaped brush strokes bound to a curved hull, a strip of bamboo
// matting, a sculling oar and a tiny figure in a broad straw hat.
function sampan() {
  const vertices: number[] = [],
    styles: number[] = [],
    indices: number[] = [];
  const surface = (steps: number, swaths: number, ink: number, point: (t: number, u: number) => Point) => {
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= swaths; j++) {
        const t = i / steps,
          u = j / swaths;
        const k = vertices.length / 3;
        vertices.push(...point(t, u));
        styles.push(t, u, ink);
        if (i && j) {
          const a = k - swaths - 1;
          indices.push(a - 1, a, k, k, k - 1, a - 1);
        }
      }
  };
  const line = (a: Point, b: Point, width: number, dye = 0) => {
    surface(4, 1, dye, (t, u) => {
      const w = width * (1 - 0.35 * t) * (u - 0.5);
      const dir = Math.abs(b[0] - a[0]) < Math.abs(b[1] - a[1]);
      return [
        a[0] * (1 - t) + b[0] * t + (dir ? w : 0),
        a[1] * (1 - t) + b[1] * t + (dir ? 0 : w),
        a[2] * (1 - t) + b[2] * t,
      ];
    });
  };
  const turn = (cx: number, cy: number, cz: number, w: number, h: number, r: number, ink: number) => {
    surface(22, 4, ink, (t, u) => {
      const a = t * 6.283185;
      const radial = w * (1 - u) + r * u;
      return [cx + radial * Math.cos(a), cy + u * h, cz + radial * Math.sin(a)];
    });
  };
  const rim = (s: number) => 0.133 + 0.146 * s ** 4 + 0.034 * s;
  const beam = (s: number) => 0.231 * Math.pow(Math.max(0.0, 1 - s * s), 0.603);
  for (const side of [-1, 1]) {
    surface(57, 6, 1, (t, u) => {
      const s = t * 2 - 1;
      return [s * (0.769 + 0.351 * u), -0.039 + rim(s) * u, side * beam(s) * (0.364 + 0.636 * Math.sqrt(u))];
    });
    surface(52, 2, 0, (t, u) => {
      const s = t * 2 - 1;
      return [s * 1.124, rim(s) + 0.021 * u, side * (beam(s) + 0.009)];
    });
    surface(54, 2, 2, (t, u) => {
      const s = t * 2 - 1;
      return [s * 1.047, rim(s) * 0.796 + 0.013 * u, side * (beam(s) + 0.01)];
    });
  }
  surface(29, 2, 0, (t, u) => {
    const s = t * 2 - 1;
    return [s * 1.117, rim(s) - 0.021, (u * 2 - 1) * beam(s)];
  });

  const awning = (t: number, u: number, pad = 0): Point => {
    const a = u * Math.PI;
    return [
      -0.557 + t * 0.783 + 0.02 * Math.sin(a),
      0.127 + (0.366 + 0.023 * Math.sin(Math.PI * t) + pad) * Math.sin(a),
      (0.224 + pad) * Math.cos(a),
    ];
  };
  surface(51, 21, 3, awning);
  for (const v of [0, 0.071, 0.491, 0.91, 0.974]) surface(1, 24, 0, (t, u) => awning(v + t * 0.021, u, 0.009));
  for (const side of [-1, 1]) {
    line([-0.577, 0.121, 0.231 * side], [0.255, 0.122, 0.231 * side], 0.049);
    line([-0.559, 0.137, 0.217 * side], [-0.611, 0.401, 0.13 * side], 0.018);
  }
  // Crossed bamboo stays and the vermilion tie at the prow.
  line([0.211, 0.166, 0.203], [0.271, 0.482, 0.03], 0.021);
  line([0.278, 0.44, 0.053], [0.416, 0.412, 0.051], 0.026);
  turn(0.397, 0.269, 0.047, 0.031, 0.07, 0.054, 4);
  turn(0.397, 0.338, 0.047, 0.054, 0.061, 0.032, 4);
  line([0.396, 0.298, 0.09], [0.39, 0.236, 0.084], 0.014, 4);
  line([0.398, 0.41, 0.074], [0.399, 0.398, 0.074], 0.014);
  // A dark cloak and a wide conical hat. The oar rocks in its lock.
  // Seated at the aft thwart. The shoulder leans into each stroke,
  // while the hem of the cloak remains spread across the seat.
  surface(31, 16, 5, (t, u) => {
    const angle = t * Math.PI * 2;
    const hood = T.MathUtils.smoothstep(u, 0.682, 0.993);
    const wind = Math.sin(angle * 5 + 2.4 * u) * 0.014 * (1 - u);
    const lobe = 0.073 + 0.06 * (1 - u) ** 3 + 0.018 * Math.sin(2.1 * Math.PI * u) - 0.026 * hood + wind;
    const back = -0.729 - 0.068 * Math.sin(2.459 * u) - 0.043 * hood;
    return [
      back + lobe * Math.cos(angle),
      0.143 + u * 0.283 + 0.01 * Math.sin(angle * 7) * (1 - u),
      -0.037 + lobe * Math.sin(angle) * 0.839,
    ];
  });
  turn(-0.799, 0.413, -0.033, 0.048, 0.082, 0.052, 0);
  surface(36, 5, 1, (t, u) => {
    const a = t * 2 * Math.PI;
    const d = 0.156 * (1 - u) + 0.013 * u;
    return [
      -0.796 + d * Math.cos(a),
      0.483 + 0.084 * u - 0.136 * d * Math.cos(a) - 0.018 * Math.sin(u * Math.PI) + 0.004 * Math.sin(6 * a),
      -0.038 + d * Math.sin(a),
    ];
  });
  line([-0.785, 0.391, 0.042], [-0.826, 0.287, 0.079], 0.08, 5);
  line([-0.826, 0.271, 0.079], [-0.652, 0.354, 0.109], 0.048, 5);
  line([-0.688, 0.341, 0.104], [-0.627, 0.351, 0.105], 0.021, 0);
  line([-0.776, 0.396, 0.037], [-0.92, 0.348, 0.061], 0.036, 5);
  line([-0.903, 0.332, 0.056], [-0.933, 0.214, 0.203], 0.026, 0);
  line([-0.543, 0.379, 0.094], [-1.467, -0.007, 0.343], 0.026, 6);
  line([-1.231, 0.089, 0.299], [-1.467, -0.007, 0.344], 0.053, 6);
  line([0.747, 0.131, -0.051], [0.813, 0.304, -0.032], 0.026);
  // A letter tucked between the gunwale and a bamboo stay. Its bottom
  // edge never leaves the boat. The same vertices also appear in the river.
  surface(12, 8, 7, (t, u) => [0.733 + 0.516 * (t - 0.5), 0.164 + 0.34 * u, 0.074]);

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('stroke', new T.Float32BufferAttribute(styles, 3));
  geo.setIndex(indices);
  return geo;
}

const woodVS = `
 varying vec3 dye,p; varying float mist;
 uniform float phase,time,letter;
 attribute vec3 stroke;
 void main(){
   vec3 q=position;
   float scull=sin(time*.997+phase);
   if(stroke.z>6.5){
     float u=stroke.y,t=stroke.x;
     float lift=.21+1.19*letter;
     float curl=.04*u*u*sin(3.13*t+time*1.52+phase);
     q.y=.164+.34*u*sin(lift)+.046*(t-.5)+curl*cos(lift);
     q.z-=.34*u*cos(lift)+curl*sin(lift);
   }else if(stroke.z>5.5){
     q.y+=.059*(q.x+.81)*scull;
     q.z+=.28*(q.x+.81)*cos(time*.997+phase);
   }else if(q.x<-.576 && q.y>.265){
     q.x+=(q.y-.26)*.15*scull;
     q.y+=.013*scull;
   }else if(stroke.z>3.5&&stroke.z<4.5){
     q.x+=.012*sin(time*1.811+phase);
   }
   p=q;dye=stroke;
   vec4 eye=modelViewMatrix*vec4(q,1.);
   mist=smoothstep(11.,38.,-eye.z);
   if(modelMatrix[1].y<0.){
     eye.x+=.017*(sin(59.*p.y+time*2.)+.438*cos(124.*p.y+time*2.86));
     mist+=.112;
   }
   gl_Position=projectionMatrix*eye;
 }`;
const woodFS =
  brush +
  `
 varying vec3 dye,p; varying float mist;
 uniform float touch,phase,hasLetter;
 void main(){
   float t=dye.x,u=dye.y,i=dye.z;
   float dry=wash(p.xy*vec2(34.,82.)+p.z*17.);
   float stroke=noise(p.xy*vec2(14.,313.)-dry*1.37);
   vec3 black=vec3(.046,.064,.069);
   vec3 c=mix(black,stone,.183+.26*dry);
   if(i>.5&&i<1.5)c=mix(black,vec3(.41,.316,.228),.11+.28*u+.237*stroke);
   if(i>1.5&&i<2.5)c=mix(brass,cinnabar,.71);
   if(i>2.5&&i<3.5){
     float reed=cos(172.*t+2.1*dry);
     float binding=step(.956,sin(49.*u+.4*stroke));
     float shine=pow(abs(sin(3.14159*u)),1.3);
     c=mix(black,mix(vec3(.434,.484,.433),vec3(.74,.584,.417),.32+.22*cos(phase)),(.168+.732*shine)*(.51+.39*dry+.13*reed-.241*binding));
   }
   if(i>3.5&&i<4.5)c=mix(cinnabar,vec3(1.,.757,.24),.258+.252*touch+.182*sin(time*.913+phase));
   if(i>4.5&&i<5.5)c=mix(soot,mix(cinnabar,stone,smoothstep(.27,.74,fract(phase*.697))),.371+.41*dry+.14*stroke+.22*pow(.5+.5*cos(23.*t+1.2*u),4.));
   if(i>5.5)c=mix(soot,vec3(.32,.227,.147),.44);
   if(i>6.5){
     if(hasLetter<.5)discard;
     vec2 q=vec2(t-.5,(u-.459)*.659);
     float seam=q.y-.692*abs(q.x);
     float border=min(.5-abs(q.x),.659*min(u,1.-u));
     float softness=max(.004,fwidth(q.x)*.78);
     c=mix(vec3(.804,.633,.392),ivory,.54+.36*dry);
     c-=.17*bell(29.*(seam+.012))+.12*bell(29.*(q.y+.638*abs(q.x)-.018))*step(seam,0.);
     c=mix(c,soot,.68*(1.-smoothstep(.006,.006+softness,border)));
     c=mix(c,stone,.76*(1.-smoothstep(.001,.001+softness,abs(seam))));
     // Cinnabar plum stamp with a pale paper centre and five dry petals.
     float flower=length(q)-.071-.019*cos(5.*atan(q.y,q.x))+.019*(dry-.5);
     c=mix(c,mix(cinnabar,soot,.186*stroke),1.-smoothstep(-softness,softness,flower));
     c=mix(c,ivory,1.-smoothstep(.009,.009+softness,length(q)));
   }
   c=mix(c,ivory,.051*dry+.04*stroke+.241*smoothstep(.81,.969,stroke));
   c=mix(c,smoke,.696*mist);
   gl_FragColor=vec4(paper(c),1.);
 }`;

// Fractions of the open channel. The near and far courses stay separated
// by water, with smaller boats near the mist at the bend.
const wide = [
  [0.531, 12.2, 1.02, 0.28],
  [0.348, 24.67, 1.06, -0.449],
  [0.666, 19.57, 0.82, 0.486],
  [0.332, 8.89, 0.669, -0.626],
  [0.683, 9.64, 0.681, 0.751],
];
const portrait = [
  [0.466, 12.25, 0.662, 0.346],
  [0.703, 18.89, 0.562, 0.744],
  [0.328, 8.86, 0.467, -0.594],
];
export function inkBoats(scene: T.Scene, camera: T.PerspectiveCamera, shared: InkUniforms) {
  const form = sampan(),
    foam = new T.PlaneGeometry(4.811, 2.331);
  const boats = createEnsemble(scene, camera, 5, (parent) => {
    const uniforms = {
      ...shared,
      touch: { value: 0 },
      phase: { value: 0 },
      letter: { value: 0 },
      hasLetter: { value: 0 },
    };
    const boat = new T.Mesh(
      form,
      new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms,
        vertexShader: woodVS,
        fragmentShader: woodFS,
      }),
    );
    const shadow = new T.Mesh(form, boat.material);
    shadow.scale.y = -1;
    shadow.position.y = -0.026;
    const wake = new T.Mesh(
      foam,
      new T.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:
          brush +
          `
      uniform float touch,phase;
      varying vec2 st;
      void main(){
        vec2 p=(st-.5)*vec2(4.81,2.33);
        float fine=noise(vec2(p.x*6.7,p.y*39.)-.46*sin(time*.631+phase));
        float along=abs(p.x+.21);
        float width=.276+.237*max(.0,-p.x);
        float y=abs(p.y)+.074*(fine-.481);
        float slit=bell(48.*(y-width-.067*sin(3.1*p.x+.811*time)));
        float edge=bell((y-.281)*14.)*bell(p.x*1.241);
        float stern=length((p-vec2(-1.45,.357))*vec2(.97,1.12));
        float t=fract((.997*time+phase)*.15915);
        float ring=bell((stern-.431*t)*53.)*sin(3.14159*t);
        float ray=bell(37.*y)*bell((p.x+.104)*.651);
        float stain=bell(p.x*.893)*bell(y*3.6);
        vec3 c=mix(soot,vec3(.967,.601,.262),touch*.48);
        float a=(.763*ray+.271*stain+.32*edge+.421*ring+.674*slit)*(.536+.671*fine)*(1.-smoothstep(.761,2.121,along));
        gl_FragColor=vec4(paper(c),a);
      }`,
      }),
    );
    const anchor = new T.Object3D();
    anchor.position.set(0, 0.279, 0);
    wake.position.y = 0.013;
    wake.rotation.x = -Math.PI * 0.5;
    wake.renderOrder = 1;
    parent.add(shadow, boat, wake, anchor);
    return { parent, boat, shadow, wake, anchor, uniforms };
  });
  return {
    targets: boats.targets,
    move(f: MotionFrame) {
      const a = camera.aspect;
      const mix = T.MathUtils.lerp;
      const slim = 1 - T.MathUtils.smoothstep(a, 0.53, 1.172);
      boats.frame(
        f,
        (member, m, cue) => {
          const phase = m.ordinal * 2.39996;
          const narrow = portrait[m.slot] ?? wide[m.slot];
          const lane = wide[m.slot];
          const course = (i: number) => mix(lane[i], narrow[i], slim);
          const only = m.count === 1;
          const pose = m.layout(
            only ? 0.446 + 0.062 * slim : course(0),
            only ? 13.612 : course(1),
            course(2),
            course(3),
          );
          const lift = T.MathUtils.smootherstep(m.presence, 0, 1);
          const weight = (1 - lift) * m.direction * (m.arriving ? 1 : -1);
          const travel = f.walk;
          const alive = f.crossing === 'panel' ? T.MathUtils.smoothstep(1 - f.enter, 0.119, 0.493) : 1;
          const delta = 0.021 * Math.sin(f.time * 0.179 + phase) * alive + 0.057 * (travel - 0.5);
          const wave = 0.011 * Math.cos(0.987 * f.time + phase);
          const range = pose.y - 2.31 * travel + 0.374 * Math.sin(phase + f.time * 0.131) * alive;
          const amplitude = pose.z * lift * Math.min(1, a / 0.463);
          const x = pose.x + delta + weight * 0.219;
          member.parent.position.set(
            camera.position.x + (x - 0.5) * Math.min(a, 1.91) * range * 0.77,
            0,
            camera.position.z - range,
          );
          member.parent.rotation.y = pose.w + 0.061 * Math.sin(phase + 0.257 * f.time) * alive;
          member.boat.position.y = wave;
          member.boat.rotation.z = wave * 1.27;
          member.shadow.position.y = -0.028 - wave;
          member.shadow.rotation.z = -wave * 1.27;
          member.parent.scale.setScalar(Math.max(0.0001, amplitude));
          member.uniforms.phase.value = phase;
          member.uniforms.touch.value = Math.min(1, m.hover + m.focus);
          member.uniforms.hasLetter.value = Number(cue.count > 0);
          member.uniforms.letter.value = Math.min(1, 0.55 * m.hover + m.focus);
          return amplitude * 0.884;
        },
        (goal, p, actor) => {
          const k = actor.parent.scale.x;
          const narrow = a < 0.928;
          // Frame the end of the oar as well as the prow. Nearly square
          // windows still need to reserve the left column for the letter.
          const range = Math.max(4.31, (narrow ? 3.91 : 6.03) / a);
          goal.eye.set(p.x + 0.61 * k, p.y + 0.789 * k, p.z + range * k);
          goal.aim.copy(p);
          goal.x = narrow ? 0.538 : 0.696;
          goal.y = narrow ? 0.357 : 0.494;
        },
      );
    },
  };
}
