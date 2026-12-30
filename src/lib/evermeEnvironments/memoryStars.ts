import * as THREE from 'three';
import { hash1 } from './climate';
import { portraitHome } from '@/lib/homeJourney';
import type { SkyBridge, SkyMark } from '@/lib/memorySky';

type ClosingCamera = (portrait: boolean, eye: THREE.Vector3, look: THREE.Vector3) => void;

/** The same ink follows a page into the garden, independent of pagination and screen size. */
export function memoryWarmth(index: number) {
  return 0.52 + 0.37 * Math.cos(index * 4.46);
}

/** The selected spread lives in the sky above the water. Titles stay on the accessible reading surface. */
export function createMemoryStars(pose: ClosingCamera) {
  const group = new THREE.Group();
  group.visible = false;
  const reference = new THREE.PerspectiveCamera(45, 1, 0.1, 320);
  const look = new THREE.Vector3(),
    p = new THREE.Vector3();
  const uniforms = {
    u_light: { value: 0 },
    u_time: { value: 0 },
    u_birth: { value: 1 },
    u_hover: { value: -1 },
    u_page: { value: -1 },
    u_dpr: { value: 1 },
  };
  const sparks = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 signature;
      uniform float u_time, u_hover, u_page, u_dpr, u_birth;
      varying vec3 tint;
      varying float bookmark;
      void main(){
        float seed=signature.x;
        float nearStar=step(0.,signature.y);
        float hot=1.-step(.01,abs(u_hover-signature.y));
        bookmark=nearStar*(1.-step(.01,abs(u_page-signature.y)));
        float breath=.89+.11*sin(u_time*1.37+seed*24.);
        float birth=smoothstep(.0,.38,u_birth-.52*signature.z);
        tint=vec3(seed,(.46+.54*birth)*breath,hot)*(.23+.77*nearStar);
        gl_PointSize=u_dpr*mix(2.2+2.*seed,(32.+9.*seed+14.*max(hot,bookmark))*(.7+.3*birth),nearStar);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform float u_light;
      varying vec3 tint;
      varying float bookmark;
      void main(){
        vec2 delta=abs(gl_PointCoord-.5)*2.;
        float d=length(delta);
        float halo=exp(-d*4.75)+.15*exp(-d*d*4.);
        float gleam=exp(-d*16.)+.18*exp(-d*4.-min(delta.x,delta.y)*28.);
        vec3 dye=mix(vec3(.24,.62,1.),vec3(1.,.61,.19),smoothstep(.22,.82,tint.x));
        vec3 color=dye*halo;
        color+=vec3(1.,.94,.81)*gleam;
        // Keep the four points of the pressed-paper star inside the
        // focus ring. Hovering another date never moves the bookmark.
        float ray=max(delta.x,delta.y);
        float arm=.19*pow(max(0.,1.-1.46*ray),2.);
        float flare=(1.-smoothstep(arm,arm+.027,min(delta.x,delta.y)))*(1.-smoothstep(.41,.69,ray));
        color+=bookmark*flare*(dye+.35);
        gl_FragColor=vec4(color,u_light*tint.y*(1.+tint.z*.46)*(1.-smoothstep(.74,1.,d)));
      }
    `,
  });
  const silk = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float stepNumber;
      varying float along;
      void main(){along=stepNumber;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader: `
      varying float along;
      uniform float u_time,u_birth,u_light;
      void main(){
        float thread=fract(.079*u_time+.012);
        float star=exp(-abs(along-thread)*42.)*smoothstep(.02,.25,thread)*(1.-smoothstep(.79,.99,thread));
        vec3 silver=mix(vec3(.25,.45,.78),vec3(.87,.77,.47),along*.65);
        float reach=smoothstep(0.,.11,u_birth*1.15-along);
        gl_FragColor=vec4(silver,u_light*reach*(.26+.48*star));
      }
    `,
  });
  const dots = new THREE.Points(new THREE.BufferGeometry(), sparks);
  const trail = new THREE.Line(new THREE.BufferGeometry(), silk);
  group.add(dots, trail);
  let marks: readonly SkyMark[] | undefined;
  let lastWidth = 0,
    lastHeight = 0,
    lastTotal = 0,
    birth = 0;
  const project = (x: number, y: number, depth: number) => {
    const f = depth * Math.tan((reference.fov * Math.PI) / 360);
    return new THREE.Vector3((2 * x - 1) * f * reference.aspect, (1 - 2 * y) * f, -depth).applyMatrix4(
      reference.matrixWorld,
    );
  };
  function rebuild(sky: SkyBridge, width: number, height: number, seconds: number) {
    birth = seconds;
    marks = sky.marks;
    lastWidth = width;
    lastHeight = height;
    lastTotal = sky.total;
    reference.aspect = width / height;
    pose(portraitHome(width, height), reference.position, look);
    reference.lookAt(look);
    reference.updateProjectionMatrix();
    reference.updateMatrixWorld();
    const visible = marks.map(({ index, x, y }) => project(x, y, 18.7 + Math.sin(index * 2.37) * 1.32));
    const all = visible.slice(),
      signature: number[] = [];
    const steps = marks.map(({ index }, i) => {
      const t = i / Math.max(1, visible.length - 1);
      signature.push(memoryWarmth(index), index, t);
      return t;
    });
    // Unopened dates are soft, distant light. One buffer and two draws even for the largest profile.
    const end = sky.total;
    for (let i = 0; i < end; i++) {
      if (i >= marks[0].index && i <= marks[marks.length - 1].index) continue;
      const t = (i + 0.5) / end;
      const salt = hash1(i * 81.4 + 17);
      const x = 0.046 + 0.908 * t + 0.038 * (hash1(i * 9.3 + 15) - 0.5);
      const haze = hash1(i * 17.8) + hash1(i * 17.1 + 3) + hash1(i * 46.51 + 3) - 1.5;
      const y = 0.083 + 0.49 * (t - 0.53) ** 2 + 0.039 * Math.sin(7 * t + 1.9) + haze * (0.026 + 0.081 * t);
      all.push(project(x, y, 37 + salt * 12));
      signature.push(salt, -2, t);
    }
    dots.geometry.dispose();
    trail.geometry.dispose();
    dots.geometry = new THREE.BufferGeometry().setFromPoints(all);
    dots.geometry.setAttribute('signature', new THREE.Float32BufferAttribute(signature, 3));
    trail.geometry = new THREE.BufferGeometry().setFromPoints(visible);
    trail.geometry.setAttribute('stepNumber', new THREE.Float32BufferAttribute(steps, 1));
    trail.visible = visible.length > 1;
  }
  return {
    group,
    update(sky: SkyBridge | undefined, progress: number, seconds: number, page = -1) {
      uniforms.u_light.value = THREE.MathUtils.smootherstep(progress, 0.905, 0.984);
      uniforms.u_time.value = seconds;
      uniforms.u_hover.value = sky?.hot ?? -1;
      uniforms.u_page.value = page;
      group.visible = !!sky?.marks.length && uniforms.u_light.value > 0.001;
      if (!group.visible) marks = undefined;
    },
    project: (
      sky: SkyBridge | undefined,
      camera: THREE.PerspectiveCamera,
      width: number,
      height: number,
      dpr: number,
    ) => {
      if (!group.visible || !sky?.marks.length || !width || !height) return;
      const at = uniforms.u_time.value;
      if (marks !== sky.marks || lastWidth !== width || lastHeight !== height || lastTotal !== sky.total)
        rebuild(sky, width, height, at);
      uniforms.u_dpr.value = dpr;
      uniforms.u_birth.value = at === 0 ? 1 : Math.min(1, (at - birth) / 1.24);
      if (!sky.move) return;
      for (let i = 0; i < sky.marks.length; i++) {
        const mark = sky.marks[i];
        p.fromBufferAttribute(dots.geometry.getAttribute('position'), i).project(camera);
        sky.move(mark.index, width * (0.5 + 0.5 * p.x - mark.x), height * (0.5 - 0.5 * p.y - mark.y));
      }
    },
    dispose() {
      dots.geometry.dispose();
      trail.geometry.dispose();
      sparks.dispose();
      silk.dispose();
    },
  };
}
