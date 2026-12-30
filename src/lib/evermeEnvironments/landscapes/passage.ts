import type { EvermeSceneId } from '@/lib/evermeWorld';
import * as T from 'three';
import { opticalPaths, sharesEarth, type Handoff } from './crossings';
import { waterSurface } from './waterline';
import { platformLamp, readingPendant, harborWater } from '../harborPosition';
import { printGate } from '../framedInk';
import { inkBridge } from './inkBridge';
import { cometBearing } from './orbitalSun';
import { followLight } from './handOffLight';
import { compileViews } from '../compileViews';
import { firstDraw } from './firstDraw';
import { developLens } from './seasonalLens';
import { overBank, overTheStream } from './meadowFlight';
import { gl, type Place } from './common';

const lightOf: Partial<Record<EvermeSceneId, [number, number, number]>> = {
  'archive-orbit': [0.579, 0.816, 1],
  'workshop-orbit': [0.361, 0.856, 1],
  'saturn-orbit': [0.921, 0.716, 0.437],
  'prairie-aurora': [1, 0.756, 0.294],
  'alpine-peaks': [1, 0.53, 0.187],
  'mirror-bay': [1, 0.581, 0.239],
  'cascade-falls': [1, 0.824, 0.643],
  'hearth-ridge': [1, 0.622, 0.304],
};
// Project a unit circle through the real view. Normalizing by clip W keeps the two projections
// comparable even when their cameras have different focal lengths.
function projectRing(view: Place, out: T.Matrix3, matrix: T.Matrix4) {
  if (!view.ring) return false;
  const { frame, radius } = view.ring;
  frame.updateWorldMatrix(true, false);
  const m = matrix
    .multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse)
    .multiply(frame.matrixWorld).elements;
  if (m[15] <= 0.01) return false;
  const scale = 1 / m[15];
  out
    .set(
      (m[0] + m[3]) * radius,
      -(m[8] + m[11]) * radius,
      m[12] + m[15],
      (m[1] + m[3]) * radius,
      -(m[9] + m[11]) * radius,
      m[13] + m[15],
      2 * m[3] * radius,
      -2 * m[11] * radius,
      2 * m[15],
    )
    .multiplyScalar(scale * 0.5);
  return true;
}

const daylight: [number, number, number] = [0.56, 0.884, 1];
// While moving between places both cameras advance in their own world.
// The screen pass only blends transmitted light. It never stretches a still frame.
export function passage(renderer: T.WebGLRenderer) {
  const buffer = () =>
    new T.WebGLRenderTarget(1, 1, { samples: 2, depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType) });
  const a = buffer(),
    b = buffer();
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    from: { value: a.texture },
    to: { value: b.texture },
    time: { value: 0 },
    ground: { value: null as T.Texture | null },
    fieldInverse: { value: new T.Matrix4() },
    lakeOrigin: { value: new T.Vector3() },
    waterLevel: { value: 0 },
    moored: { value: new T.Vector3() },
    inverseBoat: { value: new T.Matrix4() },
    landingLights: { value: new T.Vector4() },
    eventHorizon: { value: new T.Vector4(0.5, 0.5, 0.12, 0) },
    mixAt: { value: 0 },
    hasRing: { value: false },
    rim: { value: new T.Matrix3() },
    flightPoint: { value: new T.Vector3() },
    warmA: { value: false },
    warmB: { value: false },
    sky: { value: false },
    alignedGlobe: { value: false },
    inbound: { value: new T.Vector2(0.5, 0.5) },
    outbound: { value: new T.Vector2(0.5, 0.5) },
    emberA: { value: new T.Vector3(...daylight) },
    emberB: { value: new T.Vector3(...daylight) },
    connected: { value: 0 },
    aspect: { value: 1 },
    journey: { value: 0 },
    dive: { value: 0 },
    ink: { value: 0 },
    aperture: { value: new T.Vector2(1, 1) },
    streamPage: { value: false },
    rise: { value: 0 },
  };
  const mat = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:
      gl +
      `
      varying vec2 st;
      uniform float mixAt;
      uniform sampler2D from,to;
      uniform bool warmA,warmB,sky,hasRing,alignedGlobe;
      uniform mat3 rim;
      uniform highp sampler2D ground;
      uniform mat4 fieldInverse;
      uniform vec3 lakeOrigin;
      uniform float waterLevel;
      uniform vec3 moored;
      uniform mat4 inverseBoat;
      uniform vec4 landingLights;
      uniform vec3 flightPoint;
      uniform vec2 inbound,outbound,aperture;
      uniform vec3 emberA,emberB;
      uniform float connected,aspect,dive,ink,rise;
      ${inkBridge}
      ${followLight}
      ${waterSurface}
      vec2 ride(float u){
        float arc=sin(3.141593*u);
        return mix(outbound,inbound,u)+vec2(-.151/max(aspect,.74),.123)*arc;
      }
      float trail(vec2 p,vec2 a,vec2 b){
        vec2 q=p-a,v=b-a;
        float k=clamp(dot(q,v)/max(dot(v,v),.00001),.0,1.);
        return bell(length(q-k*v)*563.)*(.1+.9*k);
      }
      vec3 displayColor(vec3 c,bool linear){
        if(!linear)return c;
        c*=.98;
        return pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.),vec3(1./2.2));
      }
      void main(){
        vec3 before=displayColor(texture2D(from,st).rgb,warmA);
        if(mixAt<=0.){gl_FragColor=vec4(before,1.);return;}
        vec3 after=displayColor(texture2D(to,st).rgb,warmB);
        if(mixAt>=1.){gl_FragColor=vec4(after,1.);return;}
        // Only the star field and map accents change once the two globe
        // projections coincide. No second travelling light is needed.
        if(alignedGlobe){gl_FragColor=vec4(mix(before,after,mixAt),1.);return;}
        float progress=smoothstep(.064,.943,mixAt);
        float life=sin(progress*3.141593);
        vec2 ratio=vec2(aspect,1.);
        vec2 centre=ride(progress);
        vec2 relative=(st-centre)*ratio;
        float extent=length(relative);
        vec3 fire=mix(emberA,emberB,progress);
        if(abs(journey)>.5){
          bool ahead=journey>0.;
          if(abs(journey)==${opticalPaths.surface}.){
            // A second, independent crossing sees daylight from below.
            // Keep the view at wave height while the lens clears.
            float progress=ahead?mixAt:1.-mixAt;
            float q=progress-.43;
            float depth=clamp(.602-q*(1.078+21.7*q*q),0.,1.);
            vec3 sea=ahead?before:after;
            vec3 air=ahead?after:before;
            gl_FragColor=vec4(immersion(st,air,sea,depth,!ahead),1.);
            return;
          }
          if(abs(journey)==${opticalPaths.panel}.){
            float t=ahead?mixAt:1.-mixAt;
            vec2 gate=(st-.5)*aperture+.5;
            vec3 wall=ahead?before:after;
            vec3 river=ahead?texture2D(to,gate).rgb:texture2D(from,gate).rgb;
            // Wait until the frame has cleared all four edges. Only the
            // light changes from here on, from warm glass to bare paper.
            gl_FragColor=vec4(mix(wall,river,smoothstep(.664,.756,t)),1.);
            return;
          }
          float leg=ahead?mixAt:1.-mixAt;
          float key=abs(journey);
          vec3 c=voyage(st,ahead?before:after,ahead?after:before,leg,key,
            ahead?outbound:inbound,ahead?inbound:outbound);
          // The optical pass uses route position, even on reversal.
          // Its grain must follow that same ray rather than blend order.
          if(key==${opticalPaths.orbit}.||key==${opticalPaths.clock}.||key==${opticalPaths.return}.||
             key==${opticalPaths.meadow}.||key==${opticalPaths.descent}.)
            life=sin(smoothstep(.064,.943,leg)*3.141593);
          gl_FragColor=vec4(c+.011*grain()*life,1.);
          return;
        }
        if(abs(rise)>.5){
          // Ascend through a front of backlit mist. The returning flight traverses the
          // same front in reverse, without moving either rendered image in screen space.
          float up=rise>0.?mixAt:1.-mixAt;
          vec3 grass=rise>0.?before:after;
          vec3 air=rise>0.?after:before;
          // Keep the ridge in front until the viewer clears it. A cloud
          // opening crosses the valley at two depths, then drops behind.
          vec2 p=(st-.5)*ratio;
          float climb=smoothstep(.241,.779,up);
          float tail=sin(3.14159*climb);
          vec2 q=vec2(p.x*1.719+.312*up-.031*time,p.y*1.914+2.16*climb-1.);
          float a=evFbm2(q*1.348+vec2(.02*time,1.21));
          float b=evFbm2(q*4.51+.792*a);
          float c=evFbm2(q*13.17+1.144*b+.537*a);
          float wind=.4*(a-.5)+.247*(b-.541)+.098*(c-.519);
          float edge=p.y+.276*cos(1.43*p.x+.17)+wind+1.71*climb-1.201;
          float mountain=texture2D(ground,st).r;
          float sky=step(.99999,mountain);
          float opening=smoothstep(.555,.681,up+.093*wind)*sky;
          float beyond=smoothstep(-.033,.084,edge);
          float front=smoothstep(.61,.774,up+.281*wind);
          float light=.147+.797*b+.484*c+.331*a-.309*edge;
          vec3 vapor=mix(vec3(.447,.712,.918),vec3(.991,.992,.973),smoothstep(.332,1.034,light));
          vapor+=vec3(.144,.123,.086)*bell((edge+.044)*18.)*b;
          float rim=evNoise2(q*28.11+2.14*c);
          float veil=bell((edge+.029)*4.93)*(.549+.371*b+.241*c);
          float mist=.139*bell((edge+.221)*3.51)*(.716+.718*a);
          float split=bell((edge+.067+.043*(rim-.5))*27.5);
          float ray=bell((p.x+.491*p.y-.348+.018*b)*2.41);
          vapor+=vec3(.171,.108,.046)*split*b*(.42+.88*ray);
          vapor*=.962+.062*rim;
          vec3 color=mix(grass,air,max(max(opening,beyond),front));
          // The foreground bird is on the near side of the cloud bank.
          float inFront=1.-smoothstep(.991,.997,mountain);
          float clear=1.-.616*inFront;
          color=mix(color,vapor,clamp((veil+mist)*tail,0.,.988)*clear);
          color+=vec3(.137,.107,.047)*tail*ray*veil*clear;
          life=sin(smoothstep(.064,.943,up)*3.141593);
          gl_FragColor=vec4(color+.008*grain()*life,1.);
          return;
        }
        vec2 wind=vec2(st.x*2.6-time*.076,st.y*5.+mixAt*1.55);
        float veil=evFbm2(wind+evFbm2(wind*2.6));
        // The foreground disappears first at the moving light. The corners follow.
        float front=.18-.51*min(1.,extent);
        float t=mixAt+life*((veil-.49)*.43+mix(.17*(st.y-.5),front,.47+.5*connected));
        float k=smoothstep(.176,.82,t);
        if(abs(ink)>.5){
          bool enterPage=ink>0.;
          vec3 c=openPage(st,enterPage?before:after,enterPage?after:before,
            enterPage?outbound:inbound,enterPage?inbound:outbound,enterPage?mixAt:1.-mixAt);
          gl_FragColor=vec4(c,1.);
          return;
        }
        if(hasRing){
          vec3 sheet=rim*vec3(st,1.);
          vec2 p=sheet.xy/max(.016,abs(sheet.z));
          float r=length(p);
          float phi=atan(p.y,p.x);
          float edge=max(fwidth(r),.001);
          float around=.5+.5*cos(phi+8.9*progress-2.4);
          float wave=sin(192.*r+4.*sin(phi+progress*3.14));
          float reveal=smoothstep(.309,.731,mixAt+life*(.142-.292*smoothstep(.67,1.82,r)+.057*(around-.5)));
          vec3 scene=mix(before,after,reveal);
          float filament=bell((r-1.)/(edge+.003))+.64*bell((r-.961)/(edge+.001));
          float ring=bell((r-.93)*8.)*(.21+.31*wave*(1.-smoothstep(.009,.027,edge)));
          vec3 gold=mix(vec3(.563,.69,.96),vec3(1.,.717,.403),around);
          float glint=pow(around,68.)*bell((r-1.)*17.);
          float glow=smoothstep(.09,.395,progress)*(1.-smoothstep(.59,.926,progress));
          scene+=gold*(.3*filament+.43*ring+.88*glint)*glow;
          gl_FragColor=vec4(scene+grain()*.012*life,1.);
          return;
        }
        if(abs(dive)>.5){
          float descent=dive>0.?mixAt:1.-mixAt;
          bool sink=dive>0.;
          vec3 top=sink?before:after;
          vec3 ocean=sink?after:before;
          vec3 wet=immersion(st,top,ocean,descent,sink);
          gl_FragColor=vec4(wet,1.);
          return;
        }
        vec3 color=mix(before,after,k);
        float mist=bell((t-.487)*4.84)*life;
        vec3 cloud=sky?mix(vec3(.076,.125,.189),fire,.15):mix(vec3(.767,.849,.89),fire,.214);
        color=mix(color,cloud,mist*(.26+veil*.58));
        if(sky){
          float theta=atan(relative.y,relative.x);
          float line=evNoise2(vec2(theta*148.,12.57));
          float rays=pow(line,8.)*bell((extent-.25)*4.7);
          color+=fire*rays*life*.196;
        }
        float head=bell(extent*69.)+.36*bell(extent*19.)+.147*bell(extent*5.3);
        float streak=bell(relative.x*13.)*bell(relative.y*293.)+.64*bell(relative.y*31.)*bell(relative.x*427.);
        vec2 tail=ride(max(0.,progress-.17));
        float thread=trail(st*ratio,tail*ratio,centre*ratio);
        float pulse=smoothstep(.0,.281,mixAt)*(1.-smoothstep(.72,.99,mixAt));
        color+=fire*(head+.33*streak+.357*thread)*pulse*(.189+.811*connected);
        gl_FragColor=vec4(color+grain()*.009*life,1.);
      }`,
  });
  const plane = new T.PlaneGeometry(2, 2);
  scene.add(new T.Mesh(plane, mat));
  const optics = developLens(renderer, plane, camera);
  const render = (slot: Place, target: T.WebGLRenderTarget | null) => {
    renderer.shadowMap.enabled = !!slot.linear;
    if (target) {
      const output = target === a ? uniforms.from : uniforms.to;
      if (slot.linear && slot.finishRoom) {
        output.value = slot.finishRoom();
        return;
      }
      output.value = target.texture;
    }
    const lens = slot.lens;
    if (lens && lens.aperture > 0.0001) {
      const frame = target ?? a;
      if (!target) {
        renderer.getDrawingBufferSize(size);
        frame.setSize(size.x, size.y);
      }
      renderer.setRenderTarget(frame);
      renderer.render(slot.scene, slot.camera);
      const developed = optics.render(slot.camera, lens, frame, target ? Number(target === b) : -1);
      if (developed) (target === a ? uniforms.from : uniforms.to).value = developed;
      return;
    }
    renderer.setRenderTarget(target);
    renderer.render(slot.scene, slot.camera);
  };
  const flight = overTheStream(renderer);
  const size = new T.Vector2();
  const matrix = new T.Matrix4(),
    firstRing = new T.Matrix3(),
    lastRing = new T.Matrix3();
  const head = new T.Vector3(),
    nextPoint = new T.Vector3(),
    clipped = new T.Vector3();
  // Land the actual nucleus on the ring of the incoming sky, preserving
  // the depth of its old camera. The tangent turns both tails. The inverse
  // projection lets the two views share the same trail, also in reverse.
  function followOrbit(comet: Place, sky: Place, t: number) {
    const body = comet.anchor;
    const rim = uniforms.rim.value;
    if (!body || !projectRing(sky, rim, matrix) || Math.abs(rim.determinant()) < 0.00001) return false;
    const angle = cometBearing(t);
    const point = (v: T.Vector3, theta: number) => {
      v.set(Math.cos(theta), Math.sin(theta), 1).applyMatrix3(rim);
      v.divideScalar(Math.max(0.001, v.z));
    };
    point(head, angle);
    point(nextPoint, angle + 0.047);
    const tangent = Math.atan2(head.y - nextPoint.y, (head.x - nextPoint.x) * sky.camera.aspect);
    const turn = tangent - body.rotation.z;
    const rise = T.MathUtils.smootherstep(t, 0.019, 0.302);
    clipped.copy(body.position).project(comet.camera);
    const x = T.MathUtils.lerp(0.5 + 0.5 * clipped.x, head.x, rise);
    const y = T.MathUtils.lerp(0.5 + 0.5 * clipped.y, head.y, rise);
    body.position.set(2 * x - 1, 2 * y - 1, clipped.z).unproject(comet.camera);
    body.rotation.z += Math.atan2(Math.sin(turn), Math.cos(turn)) * rise;
    uniforms.flightPoint.value.set(x, y, angle);
    rim.invert();
    return true;
  }
  const windowStar = new T.Vector3(),
    skyStar = new T.Vector3();
  function drawComet(room: Place, orbit: Place, t: number) {
    const star = orbit.anchor,
      glimpse = room.voyager;
    if (!star || !glimpse) return;
    star.visible = true;
    glimpse.visible = true;
    const s = star.scale.x,
      angle = star.rotation.z;
    clipped.copy(star.position);
    // Atlas bodies sit beneath a scaled, translated group. Project the
    // world transform so the single visible nucleus never leaves its tail.
    glimpse.getWorldPosition(head);
    const scale = glimpse.getWorldScale(nextPoint).x;
    const projected = windowStar.copy(head).project(room.camera);
    const p = skyStar.copy(star.position).project(orbit.camera);
    const near = -nextPoint.copy(head).applyMatrix4(room.camera.matrixWorldInverse).z;
    const far = -nextPoint.copy(star.position).applyMatrix4(orbit.camera.matrixWorldInverse).z;
    const span =
      (scale * room.camera.projectionMatrix.elements[5] * far) /
      Math.max(0.01, near * orbit.camera.projectionMatrix.elements[5]);
    const u = T.MathUtils.smootherstep(t, 0.005, 0.97);
    const curve = Math.sin(Math.PI * u);
    star.position.copy(p).lerp(projected, 1 - u);
    star.position.y += curve * 0.067;
    star.position.z = p.z;
    star.position.unproject(orbit.camera);
    star.rotation.z = T.MathUtils.lerp(glimpse.rotation.z, angle, u);
    star.scale.setScalar(T.MathUtils.lerp(span, s, u));
    const clear = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(star, orbit.camera);
    } finally {
      star.position.copy(clipped);
      star.rotation.z = angle;
      star.scale.setScalar(s);
      renderer.autoClear = clear;
    }
  }
  function transitionRing(first: Place, last: Place, progress: number) {
    const path = uniforms.journey.value;
    if (Math.abs(path) === opticalPaths.orbit) {
      return path > 0 ? followOrbit(first, last, progress) : followOrbit(last, first, 1 - progress);
    }
    if (
      progress <= 0.075 ||
      progress >= 0.925 ||
      !projectRing(first, firstRing, matrix) ||
      !projectRing(last, lastRing, matrix)
    )
      return false;
    const t = T.MathUtils.smootherstep(progress, 0.118, 0.881);
    const out = uniforms.rim.value;
    for (let i = 0; i < 9; i++) out.elements[i] = T.MathUtils.lerp(firstRing.elements[i], lastRing.elements[i], t);
    if (Math.abs(out.determinant()) < 0.00018) return false;
    out.invert();
    return true;
  }
  // The reader can unmount one frame before the transition starts.
  // Keep only the last visible ray for this exact ring instance. Once
  // the clock has opened, no marker, date or record travels with it.
  const hand = new T.Vector2();
  let lastDial = -1,
    fadeAt = -Infinity;
  function rememberBearing(ring: Place, time: number) {
    const month = ring.anchor?.getObjectByName('calendar-bearing');
    if (!month?.visible) return;
    const spot = month.getWorldPosition(head).project(ring.camera);
    hand.set(0.5 + 0.5 * spot.x, 0.5 + 0.5 * spot.y);
    lastDial = ring.scene.id;
    fadeAt = time + 0.32;
  }
  return {
    prime: firstDraw(renderer, b),
    relay(
      from: EvermeSceneId,
      to: EvermeSceneId,
      a: T.Vector2,
      b: T.Vector2,
      active: boolean,
      dive = 0,
      ink = 0,
      rise = 0,
      path?: Handoff,
    ) {
      uniforms.alignedGlobe.value = sharesEarth(from, to);
      uniforms.outbound.value.copy(a);
      uniforms.inbound.value.copy(b);
      uniforms.emberA.value.set(...(lightOf[from] ?? daylight));
      uniforms.emberB.value.set(...(lightOf[to] ?? daylight));
      uniforms.connected.value = active ? 1 : 0;
      uniforms.dive.value = dive;
      uniforms.ink.value = ink;
      uniforms.streamPage.value = from === 'cascade-falls' || to === 'cascade-falls';
      uniforms.rise.value = rise;
      uniforms.journey.value = path ? opticalPaths[path.name] * path.sign : 0;
    },
    prepare(dest: Place) {
      // Direct visits also need the second colour space on the way out.
      const view = { scene: dest.scene, camera: dest.camera, shadows: dest.linear };
      return compileViews(renderer, [
        { ...view, target: null },
        { scene, camera, target: null },
        { ...view, target: b },
        ...(dest.lens ? optics.views : []),
      ]);
    },
    draw(active: Place, incoming: Place | undefined, progress: number, time: number, inOrbit: boolean) {
      if (!incoming && !active.linear) {
        if (active.ring) rememberBearing(active, time);
        else lastDial = -1;
        render(active, null);
        return;
      }
      const path = Math.abs(uniforms.journey.value);
      if (incoming && path === opticalPaths.clock) {
        // Begin at the hand on the tilted calendar, when a period is
        // actually selected. Only a projected light crosses this boundary.
        const ahead = uniforms.journey.value > 0;
        const ring = ahead ? active : incoming;
        rememberBearing(ring, time);
        const selected = lastDial === ring.scene.id && time <= fadeAt;
        if (selected) {
          const origin = ahead ? uniforms.outbound : uniforms.inbound;
          origin.value.copy(hand);
          fadeAt = time + 0.32;
        }
        // The lens shader measures impact in world units about the line
        // of sight to the origin. Project its unit radius into this frame.
        const { camera: lens } = uniforms.journey.value > 0 ? incoming : active;
        const centre = head.set(0, 0, 0).project(lens);
        const radius = (lens.projectionMatrix.elements[5] * 0.5) / Math.max(1, lens.position.length());
        uniforms.eventHorizon.value.set(0.5 + centre.x * 0.5, 0.5 + centre.y * 0.5, radius, Number(selected));
      }
      if (incoming && path === opticalPaths.return) {
        const home = uniforms.journey.value > 0 ? incoming : active;
        const left = head.set(...platformLamp);
        const right = nextPoint.set(...readingPendant);
        left.project(home.camera);
        right.project(home.camera);
        uniforms.landingLights.value.set(
          left.x * 0.5 + 0.5,
          left.y * 0.5 + 0.5,
          right.x * 0.5 + 0.5,
          right.y * 0.5 + 0.5,
        );
      }
      if (incoming && uniforms.dive.value) {
        const sinking = uniforms.dive.value > 0;
        const depth = sinking ? progress : 1 - progress;
        // Nothing refracts through the dry side of the lens. Don't
        // draw a complete second ecosystem while still on the bluff.
        if (depth < 0.296) {
          render(sinking ? active : incoming, null);
          return;
        }
      }
      renderer.getDrawingBufferSize(size);
      // A room pass renders into its own composer. Its unused terrain target
      // may just have been resized without being bound. Sampling that depth
      // texture here would allocate the old dimensions before the next pass.
      // Only bind depth below for a surface rendered during this draw.
      uniforms.ground.value = null;
      a.setSize(size.x, size.y);
      if (incoming) b.setSize(size.x, size.y);
      // Both shores share a camera, terrain and weather clock. Keep
      // exactly one physical reflection active while the ice retreats.
      if (incoming && path === opticalPaths.thaw) {
        const early = uniforms.journey.value > 0;
        const spring = (early ? progress : 1 - progress) >= 0.511;
        render(spring === early ? incoming : active, null);
        return;
      }
      if (path === opticalPaths.panel)
        printGate(uniforms.journey.value > 0 ? progress : 1 - progress, size.x / size.y, uniforms.aperture.value);
      const receive = (view: Place) =>
        path === opticalPaths.rail ||
        path === opticalPaths.descent ||
        path === opticalPaths.panel ||
        path === opticalPaths.page
          ? view.windowView
          : undefined;
      // The receiver can be on either side of the trip. Bind the other
      // live camera only for this draw, never the target being written.
      uniforms.hasRing.value = !!incoming && transitionRing(active, incoming, progress);
      const starlight = incoming && path === opticalPaths.starlight;
      const fromWindow = uniforms.journey.value > 0;
      const room = fromWindow ? active : incoming;
      const orbit = fromWindow ? incoming : active;
      if (starlight && room?.voyager && orbit?.anchor) {
        orbit.anchor.visible = false;
        room.voyager.visible = false;
      }
      const crossingField = incoming && path === opticalPaths.meadow;
      const towardSummer = uniforms.journey.value > 0;
      const hill = towardSummer ? incoming : active;
      const stream = towardSummer ? active : incoming;
      const flightProgress = overBank(towardSummer ? progress : 1 - progress);
      if (crossingField && stream && flightProgress === 0) {
        render(stream, null);
        return;
      }
      if (crossingField && stream) {
        uniforms.ground.value = (towardSummer ? a : b).depthTexture;
        uniforms.fieldInverse.value.multiplyMatrices(stream.camera.matrixWorld, stream.camera.projectionMatrixInverse);
        uniforms.lakeOrigin.value.copy(stream.camera.position);
      }
      if (incoming && (uniforms.dive.value || path === opticalPaths.surface)) {
        const rising = path === opticalPaths.surface;
        const coast = (rising ? uniforms.journey.value < 0 : uniforms.dive.value > 0) ? active : incoming;
        uniforms.waterLevel.value = rising ? harborWater : 0;
        const { camera } = coast;
        uniforms.fieldInverse.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
        uniforms.lakeOrigin.value.copy(camera.position);
        const boat = coast.hull ?? coast.targets?.[0]?.anchor.parent;
        if (boat?.visible) {
          boat.updateWorldMatrix(true, false);
          head.setFromMatrixPosition(boat.matrixWorld);
          uniforms.moored.value.set(head.x, head.z, boat.scale.x);
          uniforms.inverseBoat.value.copy(boat.matrixWorld).invert();
          if (rising) uniforms.inverseBoat.value.multiply(matrix.makeTranslation(0, harborWater, 0));
          if (coast.hull) uniforms.inverseBoat.value.premultiply(matrix.makeScale(1 / 2.73, 1 / 2.141, 1 / 2.73));
        } else uniforms.moored.value.set(0, 0, 0);
      }
      if (incoming && (path === opticalPaths.grove || path === opticalPaths.jetty)) {
        const farBank = towardSummer ? incoming : active;
        uniforms.ground.value = (towardSummer ? b : a).depthTexture;
        uniforms.fieldInverse.value.multiplyMatrices(
          farBank.camera.matrixWorld,
          farBank.camera.projectionMatrixInverse,
        );
        uniforms.lakeOrigin.value.copy(farBank.camera.position);
      }
      const guide = crossingField ? hill?.targets?.[0]?.anchor : undefined;
      const rise = uniforms.rise.value;
      if (rise && incoming) uniforms.ground.value = rise > 0 ? a.depthTexture : b.depthTexture;
      if (guide) {
        guide.visible = false;
        if (stream?.guide) stream.guide.visible = false;
      }
      const first = incoming && receive(active);
      const last = incoming && receive(incoming);
      if (first) {
        render(incoming, b);
        first.value = b.texture;
        try {
          render(active, a);
        } finally {
          first.value = null;
        }
      } else {
        render(active, a);
        if (incoming) {
          if (last) last.value = a.texture;
          try {
            render(incoming, b);
          } finally {
            if (last) last.value = null;
          }
        }
      }
      uniforms.time.value = time;
      uniforms.mixAt.value = crossingField ? (towardSummer ? flightProgress : 1 - flightProgress) : progress;
      uniforms.warmA.value = !!active.linear && !active.finishRoom;
      uniforms.warmB.value = !!incoming?.linear && !incoming.finishRoom;
      uniforms.sky.value = inOrbit;
      uniforms.aspect.value = size.x / Math.max(1, size.y);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      if (starlight && room && orbit) drawComet(room, orbit, fromWindow ? progress : 1 - progress);
      if (guide && stream && hill) {
        guide.visible = true;
        if (stream.guide) stream.guide.visible = true;
        flight(stream.guide, stream.camera, guide, hill.camera, flightProgress, time);
      }
    },
    dispose() {
      optics.dispose();
      a.dispose();
      b.dispose();
      mat.dispose();
      plane.dispose();
    },
  };
}
