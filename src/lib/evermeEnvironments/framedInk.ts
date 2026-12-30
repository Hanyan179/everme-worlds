// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import type { RoomFurniture } from './roomGeometry';
import { compileViews } from './compileViews';

export const frameWidth = 3.849;
export const frameHeight = 2.328;
export const printAspect = frameWidth / frameHeight;
const wall = new T.Vector3(9.756, 2.916, 3.573);
const step = new T.Vector3();

// When the lens meets the physical frame, crop the view through the
// opening. The painter's perspective changes as the aperture opens.
export function printGate(t: number, aspect: number, scale: T.Vector2) {
  const k = T.MathUtils.smootherstep(t, 0.759, 1);
  scale.set(
    T.MathUtils.lerp(0.991 * Math.min(1, aspect / printAspect), 1, k),
    T.MathUtils.lerp(0.991 * Math.min(1, printAspect / aspect), 1, k),
  );
  return (aspect * scale.y) / scale.x;
}

/** Look past the arm of the sofa. The first part is also reachable
 * with the room dial. Use the same wall and eye on the return trip. */
export function approachInk(
  eye: T.Vector3,
  look: T.Vector3,
  angle: number,
  progress: number,
  camera: T.PerspectiveCamera,
) {
  const { aspect } = camera;
  const portrait = 1 - T.MathUtils.smoothstep(aspect, 0.49, 1.068);
  const turn = T.MathUtils.smootherstep(progress, 0, 0.324);
  const wallView = T.MathUtils.lerp(T.MathUtils.smootherstep(angle, 0, 1), 1, turn);
  const dolly = T.MathUtils.smootherstep(progress, 0.238 - 0.13 * angle, 0.671);
  // Leave the entire mat within a portrait viewport before stepping up.
  const wide = T.MathUtils.smoothstep(aspect, 1.81, 2.448);
  const fov = T.MathUtils.lerp(camera.fov, 44.71 + 22.167 * portrait - 5.387 * wide, wallView);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  const z = (frameHeight / (2 * Math.tan(T.MathUtils.degToRad(fov) * 0.5))) * 0.991 * Math.min(1, printAspect / aspect);
  const distance = T.MathUtils.clamp(2.532 / (Math.tan(T.MathUtils.degToRad(fov) * 0.5) * aspect), 7.042, 12.74);
  eye.lerp(step.set(wall.x - distance, 2.652, 5.089 - 0.783 * wide + 0.134 * portrait), wallView);
  look.lerp(step.set(9.756, 2.433 - 0.286 * portrait, 3.038 + 0.442 * portrait + 0.186 * wide), wallView);
  eye.lerp(step.copy(wall).setX(wall.x - z), dolly);
  eye.y += Math.sin(dolly * Math.PI) * 0.141;
  look.lerp(wall, T.MathUtils.smootherstep(progress, 0.248, 0.639));
}

// A small, neutral print is painted once by the same landscape module.
// No user content is read in the room. As we approach, the live camera
// takes over this very surface, with the main canvas still in place.
export function inkPanel(rig: RoomFurniture) {
  const view = { value: null as T.Texture | null },
    proof = { value: null as T.Texture | null };
  const through = { value: 0 },
    ready = { value: 0 };
  const paper = rig.own(
    new T.ShaderMaterial({
      uniforms: { view, proof, through, ready },
      vertexShader: `varying vec2 st;void main(){
      st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
      fragmentShader: `varying vec2 st;uniform sampler2D view,proof;uniform float through,ready;
      void main(){
        float h=fract(52.982*fract(dot(floor(st*vec2(1542.,942.)),vec2(.06711056,.00583715))));
        vec3 ivory = vec3(.916,.889,.839);
        // An underpainting remains on the wall if the optional module
        // cannot be loaded. Its sun is in the same place as the print.
        if(ready<.999){
          float hue=length((st-vec2(.646,.774))*vec2(1.65,1.));
          ivory=mix(ivory,vec3(.846,.329,.143),1.-smoothstep(.064,.07,hue));
          float height=.464+.127*abs(st.x-.57)+.077*cos(st.x*13.76)+.04*sin(st.x*39.21+.3*h);
          float layer=smoothstep(.192,.27,st.y)*(.687+.26*h)*(1.-smoothstep(height-.011,height,st.y));
          ivory=mix(ivory,vec3(.388,.49,.479),layer);
        }
        vec3 paper=mix(ivory,texture2D(proof,st).rgb,ready);
        if(through>.001)paper=mix(paper,texture2D(view,st).rgb,through);
        float border=min(min(st.x,1.-st.x)*1.65,min(st.y,1.-st.y));
        vec3 light=vec3(.741,.681,.587)*(.767+.29*st.y+.072*h);
        vec3 tone=pow(max(paper,vec3(.0)),vec3(2.22))*light;
        tone*=.617+.383*smoothstep(.0,.019,border);
        gl_FragColor=vec4(tone,1.);
      }`,
    }),
  );
  const art = rig.mesh(new T.PlaneGeometry(frameWidth, frameHeight), paper, [wall.x, wall.y, wall.z]);
  art.castShadow = false;
  art.rotation.y = -Math.PI / 2;
  let started = false,
    closed = false;
  rig.own({
    dispose() {
      closed = true;
    },
  });
  async function mountPrint(renderer: T.WebGLRenderer) {
    const liveFrame = () => new Promise<boolean>((resolve) => requestAnimationFrame(() => resolve(!closed)));
    const { default: river } = await import('@/scenes/looks/look-ink-flight');
    if (closed) return;
    const model = river();
    const target = rig.own(
      new T.WebGLRenderTarget(866, 524, { minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true }),
    );
    try {
      // Keep mesh construction, first link and first draw on separate
      // frames. Never borrow the live canvas across an asynchronous step.
      if (!(await liveFrame())) return;
      const { camera, scene } = model;
      camera.aspect = printAspect;
      camera.updateProjectionMatrix();
      model.update({ walk: 0, enter: 0, time: 0, dt: 0, pan: 0, tilt: 0, reduced: true, viewportHeight: 524 });
      await compileViews(renderer, [{ scene, camera, target }]);
      if (!(await liveFrame()) || renderer.getContext().isContextLost()) return;
      const before = renderer.getRenderTarget();
      const shadows = renderer.shadowMap.enabled;
      try {
        renderer.shadowMap.enabled = false;
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        proof.value = target.texture;
        ready.value = 1;
      } finally {
        renderer.setRenderTarget(before);
        renderer.shadowMap.enabled = shadows;
      }
    } finally {
      model.dispose();
    }
  }
  function develop(renderer: T.WebGLRenderer, t: number) {
    through.value = T.MathUtils.smootherstep(t, 0.062, 0.167);
    if (started || closed) return;
    started = true;
    void mountPrint(renderer).catch(() => {
      // The physical link and the painted study remain usable.
    });
  }
  return { art, view, develop };
}
