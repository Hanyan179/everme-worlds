// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { createEnsemble, disposeScene, type SceneView } from '../scene';
import { distantLayer } from '../distance';
import { saltAir } from '../rail/horizon';
import { onTrack, viaduct, village } from '../rail/line';
import { wildflowers } from '../rail/wildflowers';
import { carriageView, trainCar } from '../rail/train';

// A long travel at an even angular pace. Integrate a short ramp at each
// end so the hand can coast to a stop without a rush past the window.
function dolly(t: number) {
  const ramp = 0.174;
  const x = Math.min(t, 1 - t);
  const u = x / ramp;
  const s = x < ramp ? ramp * u ** 3 * (1 - 0.5 * u) : x - 0.5 * ramp;
  return t > 0.5 ? 1 - s / (1 - ramp) : s / (1 - ramp);
}

function windowLight(parent: T.Group) {
  const anchor = new T.Object3D();
  const intensity = { value: 1 };
  const glow = new T.Mesh(
    new T.PlaneGeometry(1.79, 1.73),
    new T.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
      uniforms: { intensity },
      side: T.DoubleSide,
      vertexShader: `varying vec2 v;void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform float intensity;varying vec2 v;
    void main(){float r=length(v);gl_FragColor=vec4(1.,.674,.227, (.74*exp(-r*8.)+.64*exp(-r*r*177.))*intensity);}`,
    }),
  );
  anchor.add(glow);
  parent.add(anchor);
  return { anchor, intensity };
}

export default function seasideTrain(): SceneView {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.039, 380);
  const time = { value: 0 },
    travel = { value: 0 },
    twilight = { value: 0 },
    mileage = { value: 0 };
  const colorway = { value: new T.Vector3() },
    season = new T.Vector3();
  const gust = saltAir(scene, time, travel, colorway, twilight, mileage);
  const cross = viaduct(scene, twilight);
  wildflowers(scene, time, travel, gust, twilight, mileage);
  village(scene, time, twilight);
  const cars = [0, 1, 2].map((index) => trainCar(time, travel, index));
  for (const coach of cars) scene.add(coach.base);
  const windows = createEnsemble(scene, camera, 3, windowLight, false);
  const far = distantLayer(
    scene,
    `
   float x=-19.+44.*s.x;
   float where=fract(s.z+time*.014);
   point=vec3(x+.75*sin(time*.37+phase),-4.96+s.y*6.4,-32.+where*7.);
   tone=vec3(1.,.869,.474);
   size=.43+.146*s.y;
   light=.673+.24*cos(phase+.9*time);
 `,
    `alpha=exp(-4.*r*r);`,
  );
  const seat = new T.Vector3(),
    view = new T.Vector3(),
    aim = new T.Vector3(),
    direction = new T.Vector3();
  const middle = cars[1];

  let wave = 0,
    first = true;
  return {
    scene,
    camera,
    targets: windows.targets,
    windowView: middle.nextShore,
    press() {
      wave = 1;
    },
    update(f) {
      const a = camera.aspect,
        slim = 1 - T.MathUtils.smoothstep(a, 0.445, 1.27);
      const horizon = 1 - T.MathUtils.smoothstep(a, 0.32, 0.91);
      const angle = Math.sin(Math.PI * f.walk);
      time.value = f.time;
      travel.value = f.walk;
      const last = Number(!!f.homebound);
      twilight.value = first || f.reduced ? last : T.MathUtils.damp(twilight.value, last, 5.62, f.dt);
      first = false;
      season.set(+(f.season === 'winter'), +(f.season === 'spring'), +(f.season === 'summer'));
      colorway.value.lerp(season, f.reduced ? 1 : 1 - Math.exp(-f.dt * 3.674));
      wave = f.reduced ? 0 : Math.max(0, wave - f.dt * 0.362);
      gust.value = Math.sin(wave * Math.PI);
      const distance = f.walk * 53.7 + f.time * 3.45;
      mileage.value = distance;
      cross(distance);
      far(f);
      const s = -3.08 + f.walk * 5.414 + 0.276 * Math.sin(f.time * 0.21);
      const lane = T.MathUtils.lerp(1.66, -0.88, f.walk);
      // Look across the verge, match the centre carriage at window
      // height and rise beyond the lighthouse. Keep the selected group
      // reachable on square windows as well as on the two-pane phone.
      const follow =
        T.MathUtils.smootherstep(f.walk, 0.016, 0.47) * (1 - T.MathUtils.smootherstep(f.walk, 0.528, 0.995));
      const height = T.MathUtils.lerp(6.06 + 1.87 * f.walk, 1.534, follow);
      const fit = Math.max(1, 0.496 / a);
      const span = (24.18 / Math.max(0.94, a)) * T.MathUtils.smoothstep(a, 0.638, 0.94);
      const track = (35.37 + 3.7 * slim + 3.4 * f.walk - 21.22 * follow) * fit;
      const back = Math.max(span, track) + 0.5 * Math.max(0, 1 - Math.abs(span - track) / 2) ** 2;
      const front = (15.32 + 2.161 * follow) * (1 - 0.58 * slim) * (1 - f.walk * 1.39);
      camera.position.set(front + f.pan * 0.596, height + f.tilt * 0.31 + f.enter * 3.22, back + f.enter * 4.66);
      aim.set(s * 0.78 + lane * 0.32 - 0.4 + 0.128 * f.pan, 2.246 + 0.903 * angle + 0.749 * f.walk, 0);

      for (const [i, coach] of cars.entries()) {
        const u = s + (1 - i) * 8.249;
        coach.at.value = distance + u;
        coach.base.position.fromArray(onTrack(u, 0.049 + 0.0074 * Math.cos(distance * 4 + i), 0));
        coach.base.rotation.set(
          0.012 * Math.sin(distance * 0.833 + i),
          u / 64,
          0.0023 * Math.sin(distance * 2.182 + i),
          'YXZ',
        );
        coach.base.updateMatrixWorld();
        coach.dusk.value = T.MathUtils.lerp(
          0.719 * colorway.value.x * T.MathUtils.smootherstep(f.walk, 0.18, 1),
          0.67 + 0.256 * f.walk,
          twilight.value,
        );
        coach.selected.value.setScalar(0);
        coach.season.value.copy(colorway.value);
      }
      if (f.crossing === 'boarding') {
        const docked = dolly(Math.min(1, f.enter / 0.417));
        // Register against the car itself. Even the suspension moves with
        // the camera until the last post has left the station.
        seat.set(...carriageView.pane);
        middle.base.localToWorld(seat);
        aim.lerp(seat, docked);
        view.set(...carriageView.eye);
        middle.base.localToWorld(view);
        direction.subVectors(camera.position, aim);
        view.sub(seat);
        const range = direction.length();
        const distance = range * Math.pow(view.length() / range, docked);
        direction.normalize().lerp(view.normalize(), docked).normalize();
        camera.position.copy(aim).addScaledVector(direction, distance);
      }
      const transfer = f.crossing === 'rail' ? f.enter : 0;
      middle.through.value = T.MathUtils.smoothstep(transfer, 0.094, 0.891);
      if (transfer > 0) {
        // Approach the actual central pane along its surface normal.
        // A log dolly keeps the angular speed gentle both near and far.
        seat.set(...carriageView.pane);
        middle.base.localToWorld(seat);
        const approach = dolly(Math.min(1, transfer / 0.937));
        const rotate = T.MathUtils.smootherstep(transfer, 0.026, 0.72);
        const distance = Math.min(0.521, 0.594 / Math.max(0.61, a));
        direction.set(0, 0, 1).applyQuaternion(middle.base.quaternion);
        view.copy(camera.position).sub(seat);
        const ratio = Math.max(1, view.length() / distance);
        view.normalize().lerp(direction, rotate).normalize();
        camera.position.copy(seat).addScaledVector(view, distance * Math.pow(ratio, 1 - approach));
        aim.lerp(seat, T.MathUtils.smootherstep(transfer, 0.0, 0.58));
      }
      camera.lookAt(aim);
      const t = 1 - horizon;
      windows.frame(
        f,
        (item, m) => {
          const windowSeat = a < 0.94 && m.count === 2;
          const at = windowSeat ? 1 : [1, 0, 2][m.slot];
          const coach = cars[at];
          const pane = windowSeat ? (m.slot === 1 ? -1 : 1) : 0;
          seat.set(pane * 1.728, carriageView.pane[1], 1.092);
          coach.base.localToWorld(seat);
          const rest = m.layout(seat.x, seat.y, seat.z);
          item.anchor.position.set(rest.x, rest.y, rest.z);
          const available = m.presence * (1 - T.MathUtils.smoothstep(transfer, 0.007, 0.315));
          item.intensity.value =
            available * (1 - 0.944 * m.focus) * (0.653 + 0.142 * Math.sin(f.time * 2.4 + m.ordinal) + m.hover * 0.419);
          // Portrait uses two separate panes in the middle car. Fade
          // the beacon once the reader can see through the glass.
          const touch = available * Math.min(1, m.hover * 0.55 + m.focus);
          const lights = coach.selected.value;
          lights.setComponent(1 + pane, Math.max(lights.getComponent(1 + pane), touch));
          item.anchor.quaternion.copy(coach.base.quaternion);
          return 1.125 - 0.27 * (1 - t);
        },
        (goal, p) => {
          const z = a < 0.94 ? Math.max(3.84, 2.12 / a) : 3.48;
          goal.eye.set(p.x + 0.67 + 0.176 * f.pan, p.y + 0.171 + 0.106 * f.tilt, p.z + z);
          goal.aim.copy(p);
          goal.x = a < 0.94 ? 0.5 : 0.681;
          goal.y = a < 0.94 ? 0.318 : 0.453;
        },
      );
    },
    dispose: () => disposeScene(scene),
  };
}
