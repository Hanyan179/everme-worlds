import * as THREE from 'three';
import { assembleNow, RoomFurniture } from './roomGeometry';
import {
  deskWalnut,
  contactShade,
  roomPlaster,
  deskLampPosition,
  deskLampAim,
  type walnutPixels,
} from './roomSurfaces';
import { listeningCorner } from './listeningCorner';
import { furnishSalon } from './salon';
import { daylightDirection, treeLight, coastalSun } from './coastalLight';
import { GLSL_NOISE, hash1 } from './climate';

const tabletopY = 0.81;

/** Spacious blue-hour coastal architectural pavilion:
 *  - Luminous twilight lime-plaster walls catching sea-bounce and skylight
 *  - Panoramic floor-to-ceiling coastal window with two slim bronze-steel posts
 *  - Overhead warm cedar ceiling beams & honed smoked-oak wide planks
 *  - Sleek writing desk & single sculptural brass-and-opal table lamp with soft atmospheric glow
 */
export function createRoomInterior(grain?: ReturnType<typeof walnutPixels>) {
  return assembleNow(buildRoomInterior(grain));
}
export function* buildRoomInterior(grain?: ReturnType<typeof walnutPixels>) {
  const rig = new RoomFurniture();
  const walnut = deskWalnut(rig, grain);
  walnut.roughness = 0.927;
  const smoked = rig.finish(0x2c2420, 0.68);
  const cedar = rig.finish(0x4d3a2c, 0.78);
  const bronze = rig.finish(0x282c32, 0.36, 0.62);
  const brass = rig.finish(0xcba364, 0.3, 0.84);
  const matteBlack = rig.finish(0x181c22, 0.86);
  const lightClock = { value: 0 };
  const windowDay = { value: 0 };
  const plaster = roomPlaster(rig, 0xd8cdbb, windowDay);
  const slate = roomPlaster(rig, 0xc2b8a7, windowDay);
  const jamb = rig.finish(0x323d4e, 0.82);
  const shade = contactShade(rig);
  const timberFloor = rig.own(new THREE.MeshStandardMaterial({ map: walnut.map, color: 0xffe9c4, roughness: 0.827 }));
  // A moving reflection of the water reaches the polished boards. Keep
  // the cast shadows of the real furniture, with soft blue indirect light.
  timberFloor.onBeforeCompile = (shader) => {
    shader.uniforms.lightClock = lightClock;
    shader.uniforms.windowDay = windowDay;
    shader.vertexShader =
      'varying vec3 oak;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\noak=(modelMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 oak;uniform float lightClock,windowDay;\n' +
      GLSL_NOISE +
      treeLight +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec2 plane=oak.xz;
        vec3 direction=gardenSun(windowDay);
        vec2 ray=vec2(plane.x+direction.x*(plane.y+4.68)/(-direction.z),plane.y);
        float pane=1.-smoothstep(5.87,7.82,abs(ray.x-1.));
        float leaves=crownLight(oak,windowDay,lightClock);
        float pillar=abs(fract((ray.x+.171)/4.97)-.5);
        float opening=pane*(.496+.504*smoothstep(.007,.041,pillar));
        float pool=evNoise2(vec2(plane.x*1.92,plane.y*3.83)+lightClock*.177);
        float mesh=evNoise2(ray*vec2(1.741,5.111)+pool*.873-lightClock*.146);
        float sheen=pow(1.-clamp(dot(normal,normalize(vViewPosition)),.0,1.),2.43);
        vec3 skylight=vec3(.083,.107,.143)*opening*sheen*(.237+.611*pool);
        float ripple=exp(-abs(mesh-.512)*21.);
        vec3 warmth=vec3(.192,.117,.059)*opening*(.237+.392*pool+.171*ripple);
        float hall=1.-smoothstep(4.,8.44,plane.y);
        float dusk=smoothstep(.104,.271,windowDay)*(1.-smoothstep(.469,.776,windowDay));
        outgoingLight*=1.-.346*opening*(1.-leaves)*smoothstep(.19,.41,windowDay);
        outgoingLight+=hall*(skylight*.621+warmth*(.312+.607*dusk)*leaves)*(.197+.803*windowDay);
        outgoingLight+=vec3(.019,.011,.006)*(.234+.766*windowDay);
        #include <opaque_fragment>`,
      );
  };
  const room = rig.group;

  // Panoramic rear wall at z = -4.60 with wide coastal window opening (x: -6.8 .. 8.8, y: 0.00 .. 5.05)
  const face = new THREE.Shape();
  face.moveTo(-10.5, -0.07);
  face.lineTo(10.5, -0.07);
  face.lineTo(10.5, 5.65);
  face.lineTo(-10.5, 5.65);
  face.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-6.8, -0.012);
  hole.lineTo(-6.8, 5.05);
  hole.lineTo(8.8, 5.05);
  hole.lineTo(8.8, -0.012);
  hole.closePath();
  face.holes.push(hole);
  rig.mesh(new THREE.ExtrudeGeometry(face, { depth: 0.34, bevelEnabled: false }), plaster, [0, 0, -4.94]);

  yield;
  // Spacious enclosure walls, ceiling, dark subfloor, wide oak planks, and cedar ceiling beams
  rig.box([-10.58, 2.75, 1.7], [0.18, 5.75, 13.4], slate);
  rig.box([10.58, 2.75, 1.7], [0.18, 5.75, 13.4], slate);
  // Stone returns remain visible when looking sideways after the
  // exterior city has been culled behind the threshold.
  for (const side of [-1, 1]) {
    rig.box([side * 8.76, 2.762, 8.226], [3.421, 5.61, 0.203], slate);
    rig.box([side * 7.031, 2.762, 8.188], [0.077, 5.61, 0.277], jamb);
  }
  rig.box([0, 5.65, 1.7], [21.3, 0.18, 13.5], slate);
  rig.box([0, -0.085, 1.9], [21.3, 0.08, 13.0], matteBlack);

  for (const bz of [-3.8, -1.6, 0.6]) {
    rig.box([0, 5.42, bz], [20.8, 0.24, 0.2], cedar, 0.014);
  }

  for (let i = 0; i < 36; i++) {
    const offset = (i % 3) * 1.25;
    for (let j = 0; j < 4; j++) {
      const zCenter = -6.2 + offset + j * 4.1;
      const z0 = Math.max(-4.58, zCenter - 2.045);
      const z1 = Math.min(8.35, zCenter + 2.045);
      const len = z1 - z0;
      if (len > 0.08) {
        rig.box([-9.8 + i * 0.56, -0.052, (z0 + z1) * 0.5], [len, 0.039, 0.556], timberFloor).rotation.y = Math.PI / 2;
      }
    }
  }
  rig.box([0, -0.023, -4.55], [20.9, 0.051, 0.07], smoked, 0.01);
  for (const x of [-10.44, 10.44]) rig.box([x, 0.03, 1.7], [0.07, 0.11, 12.6], smoked, 0.01);

  // An inset runner spans the floor at the exact height of the terrace.
  rig.box([1.0, -0.018, -4.69], [15.784, 0.044, 0.357], bronze, 0.009);
  for (const x of [-6.8, -1.6, 4.1, 8.8]) {
    rig.box([x, 2.525, -4.81], [0.068, 5.05, 0.22], jamb, 0.005);
    rig.box([x + 0.024, 2.525, -4.68], [0.031, 5.05, 0.071], bronze, 0.004);
  }
  rig.box([1.0, 5.07, -4.74], [15.72, 0.08, 0.34], jamb, 0.006);
  // Subtle architectural glass sheen (never muddies the turquoise sea or stars)
  const glassMat = rig.own(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { u_lampScale: { value: 1 }, windowDay, fixture: { value: deskLampPosition } },
      vertexShader: `varying vec3 vWp;varying vec2 vUv;
        void main(){vUv=uv;vWp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vWp,1.);}`,
      fragmentShader:
        coastalSun +
        `uniform float u_lampScale,windowDay;
        uniform vec3 fixture;
        varying vec3 vWp;varying vec2 vUv;
        void main(){
          vec3 V=normalize(cameraPosition-vWp);
          float fresnel=pow(1.-clamp(abs(V.z),0.,1.),2.8);
          float edgeX=smoothstep(0.,.06,min(vUv.x,1.-vUv.x));
          float edgeY=smoothstep(0.,.08,min(vUv.y,1.-vUv.y));
          float border=(1.-edgeX*edgeY)*0.38;
          // Reflect the real lamp across the glass. Walking sideways
          // moves its image across panes, even while the doors slide.
          vec2 at=vWp.xy-V.xy*(fixture.z-vWp.z)/max(.04,V.z)-fixture.xy;
          float d=length(at*vec2(1.,1.83));
          float ghost=(.356*exp(-2.73*d*d)+.64*(1.-smoothstep(.231,.338,d)))*u_lampScale*(1.-.611*windowDay);
          float sunset=smoothstep(.09,.276,windowDay)*(1.-smoothstep(.41,.65,windowDay));
          float rim=pow(max(.0,dot(-V,gardenSun(windowDay))),46.)*sunset;
          vec3 col=mix(vec3(.16,.35,.57),vec3(1.27,.72,.32),clamp(ghost*2.4+rim,0.,1.));
          float alpha=clamp(.009+.059*fresnel+.034*border+.124*ghost+.084*rim,0.,.157);
          gl_FragColor=vec4(col,alpha);
        }`,
    }),
  );
  const pane = (x: number, w: number, z: number, parent = room) => {
    const surface = rig.mesh(new THREE.PlaneGeometry(w, 5), glassMat, [x, 2.513, z], parent);
    surface.castShadow = false;
    surface.receiveShadow = false;
    surface.renderOrder = 2;
  };
  pane(-4.2, 5.19, -4.83);
  pane(6.45, 4.681, -4.83);

  // Clean architectural honed walnut writing desk on slender matte legs (zero bulky pedestal)
  rig.box([1.35, 0.778, -0.58], [6.8, 0.064, 3.6], walnut, 0.02);
  rig.box([1.35, 0.734, -0.6], [6.62, 0.028, 3.42], smoked, 0.012);
  for (const x of [-1.75, 4.45]) {
    for (const z of [-2.12, 0.96]) rig.rod([x, -0.03, z], [x, 0.72, z], 0.034, bronze);
    rig.rod([x, 0.12, -2.12], [x, 0.12, 0.96], 0.026, bronze);
  }
  rig.box([1.35, 0.62, -2.04], [6.2, 0.065, 0.16], bronze, 0.012);

  yield;
  // Single sculptural brass & frosted-opal table lamp on the right corner of the desk
  const lx = deskLampPosition.x;
  const lz = deskLampPosition.z;
  rig.turned(
    [
      [0, 0],
      [0.24, 0],
      [0.265, 0.018],
      [0.258, 0.044],
      [0.215, 0.065],
      [0.09, 0.08],
      [0, 0.082],
    ],
    brass,
    [lx, tabletopY + 0.002, lz],
  );
  shade(lx, tabletopY + 0.001, lz, 0.66, 0.64);
  rig.rod([lx, tabletopY + 0.08, lz], [lx, deskLampPosition.y - 0.12, lz], 0.024, bronze);
  rig.turned(
    [
      [0.034, -0.02],
      [0.042, 0],
      [0.038, 0.045],
      [0.026, 0.055],
    ],
    brass,
    [lx, deskLampPosition.y - 0.12, lz],
  );

  // Glowing HDR frosted-opal dome shade (UnrealBloomPass softens it into a warm ceramic aura)
  const baseEmissive = 1.23;
  const opalMat = rig.own(
    new THREE.MeshStandardMaterial({
      color: 0xfff0d4,
      emissive: 0xffc478,
      emissiveIntensity: baseEmissive,
      roughness: 0.36,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );
  const domeShade = rig.turned(
    [
      [0.038, -0.14],
      [0.22, -0.13],
      [0.37, -0.075],
      [0.42, 0.0],
      [0.39, 0.11],
      [0.29, 0.21],
      [0.14, 0.27],
      [0, 0.285],
    ],
    opalMat,
    [lx, deskLampPosition.y, lz],
  );
  domeShade.castShadow = false;
  rig.turned(
    [
      [0, 0.01],
      [0.065, 0.008],
      [0.082, 0.0],
      [0.068, -0.008],
      [0, -0.01],
    ],
    brass,
    [lx, deskLampPosition.y + 0.288, lz],
  );

  // Ultra-soft radial atmospheric halo around the lamp shade (zero hard cone edges)
  const auraUniforms = { u_intensity: { value: 1 } };
  const auraGeo = rig.own(new THREE.SphereGeometry(1.45, 24, 16));
  const auraMat = rig.own(
    new THREE.ShaderMaterial({
      uniforms: auraUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      vertexShader: `varying vec3 vNormalV;varying vec3 vViewPos;
        void main(){
          vec4 mv=modelViewMatrix*vec4(position,1.);
          vViewPos=-mv.xyz;
          vNormalV=normalize(normalMatrix*normal);
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader: `uniform float u_intensity;varying vec3 vNormalV;varying vec3 vViewPos;
        void main(){
          float facing=abs(dot(normalize(vNormalV),normalize(vViewPos)));
          float glow=pow(facing,3.2)*0.055*u_intensity;
          gl_FragColor=vec4(vec3(1.0,0.74,0.44)*glow,glow);
        }`,
    }),
  );
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.position.set(lx, deskLampPosition.y + 0.04, lz);
  auraMesh.castShadow = false;
  auraMesh.receiveShadow = false;
  auraMesh.renderOrder = 4;
  room.add(auraMesh);

  // Restrained ambient dust motes catching turquoise sea-light and warm lamp glow
  const moteCount = 158;
  const motePos = new Float32Array(moteCount * 3);
  const motePhase = new Float32Array(moteCount);
  const moteWarmth = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const x = -4.2 + hash1(i * 3.17 + 1.1) * 10.4;
    const y = 0.95 + hash1(i * 5.41 + 2.7) * 3.0;
    const z = -3.8 + hash1(i * 7.89 + 4.3) * 4.8;
    motePos[i * 3] = x;
    motePos[i * 3 + 1] = y;
    motePos[i * 3 + 2] = z;
    motePhase[i] = hash1(i * 9.23 + 0.5) * Math.PI * 2;
    const distLamp = Math.hypot(x - lx, y - deskLampPosition.y, z - lz);
    moteWarmth[i] = THREE.MathUtils.clamp(1.2 - distLamp * 0.36, 0, 1);
  }
  const moteGeo = rig.own(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
  moteGeo.setAttribute('aWarmth', new THREE.BufferAttribute(moteWarmth, 1));
  const moteUniforms = {
    u_time: lightClock,
    u_daylight: windowDay,
    u_lamp: { value: 1 },
    u_scrollEnergy: { value: 0 },
  };
  const moteMat = rig.own(
    new THREE.ShaderMaterial({
      uniforms: moteUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aPhase;attribute float aWarmth;uniform float u_daylight;uniform float u_time;uniform float u_scrollEnergy;varying float vWarmth;varying float vAlpha;
        void main(){
          vWarmth=aWarmth;
          vec3 pos=position;
          pos.x+=0.05*sin(u_time*0.24+aPhase)*(1.0+0.6*u_scrollEnergy);
          pos.y+=0.07*sin(u_time*0.18+aPhase*1.7)+0.14*u_scrollEnergy*sin(aPhase*3.0);
          pos.z+=0.04*cos(u_time*0.20+aPhase*1.3);
          vAlpha=(0.18+0.24*(0.5+0.5*sin(u_time*0.65+aPhase*3.1)))*(1.0+0.45*u_scrollEnergy);
          vec4 mv=modelViewMatrix*vec4(pos,1.);
          float crossing=pos.x+.61*pos.z+1.73-.18*sin(.462*u_time+pos.z*.551);
          float streak=exp(-crossing*crossing*.841)*u_daylight;
          vWarmth=mix(vWarmth,1.,.57*streak);
          vAlpha*=.47+.87*streak+.27*aWarmth;
          gl_PointSize=clamp((12.+13.*streak+3.0*u_scrollEnergy)/max(1.,-mv.z),1.2,5.1);
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader: `uniform float u_lamp;varying float vWarmth;varying float vAlpha;
        void main(){
          float r=length(gl_PointCoord-.5);
          if(r>.5)discard;
          float core=1.-smoothstep(.027,.451,r);
          vec3 cool=vec3(0.48,0.78,0.96);
          vec3 warm=vec3(1.,0.80,0.52)*clamp(u_lamp,0.4,1.35);
          vec3 col=mix(cool,warm,vWarmth);
          float a=core*vAlpha*(0.30+0.70*vWarmth*clamp(u_lamp,0.4,1.35));
          gl_FragColor=vec4(col*.571,a);
        }`,
    }),
  );
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.renderOrder = 5;
  room.add(motes);

  // Balanced Blue-Hour Dual Lighting Rig: cool twilight starlight <-> warm tungsten lamp spill
  const baseTaskIntensity = 18;
  const baseBounceIntensity = 4.2;
  const coolHemiSky = new THREE.Color(0x5a8ec6);
  const warmHemiSky = new THREE.Color(0x907c74);
  const coolHemiGround = new THREE.Color(0x28242a);
  const warmHemiGround = new THREE.Color(0x523622);
  const hemi = new THREE.HemisphereLight(0x5e8ec4, 0x352820, 1.238);
  const seaBounce = new THREE.DirectionalLight(0x4eb8cc, 0.38);
  seaBounce.position.set(0, -2, -12);
  seaBounce.target.position.set(1.5, 2.2, 0);
  const windowLight = new THREE.DirectionalLight(0xa3c5ee, 1.03);
  windowLight.position.set(-1.2, 5.2, -9.5);
  windowLight.target.position.set(1.6, 0.85, 0.2);
  const task = new THREE.SpotLight(0xffc078, baseTaskIntensity, 9.2, Math.PI * 0.42, 0.94, 1.7);
  task.position.set(lx, deskLampPosition.y - 0.04, lz);
  task.target.position.copy(deskLampAim);
  task.castShadow = true;
  task.shadow.mapSize.set(1024, 1024);
  task.shadow.autoUpdate = false;
  task.shadow.needsUpdate = true;
  task.shadow.camera.far = 9;
  task.shadow.bias = -0.00035;
  task.shadow.normalBias = 0.006;
  task.shadow.radius = 3.5;
  task.shadow.camera.near = 0.32;
  const bounce = new THREE.PointLight(0xffa458, baseBounceIntensity, 8.8, 1.65);
  bounce.position.set(2.85, 1.38, 0.45);
  room.add(hemi, seaBounce, seaBounce.target, windowLight, windowLight.target, task, task.target, bounce);
  rig.own(task.shadow);
  yield;
  const drapery = yield* furnishSalon(rig, walnut);
  yield;
  const hifi = listeningCorner(rig, walnut);
  yield;
  // A linen-bound atlas sits just in front of the left-hand spines.
  // The gold leaf on its cover matches the folios between the trees.
  const bookCloth = rig.finish(0x233c35, 0.847);
  bookCloth.emissive.setRGB(0.017, 0.041, 0.026);
  rig.box([-9.377, 2.986, 2.414], [0.19, 0.67, 0.514], bookCloth, 0.023);
  const leafPrint = rig.own(new THREE.MeshBasicMaterial({ color: 0xeacd83 }));
  const leaf = rig.mesh(new THREE.SphereGeometry(0.112, 19, 12), leafPrint, [-9.271, 3.031, 2.404]);
  leaf.scale.set(0.057, 1.49, 0.716);
  leaf.rotation.x = 0.572;
  rig.rod([-9.26, 2.854, 2.354], [-9.26, 3.129, 2.457], 0.007, brass);
  for (const z of [2.216, 2.61]) rig.box([-9.274, 2.986, z], [0.013, 0.591, 0.006], leafPrint);
  const shelf = rig.mesh(new THREE.PlaneGeometry(3.251, 1.787), bookCloth, [-9.247, 2.913, 2.414]);
  shelf.rotation.y = Math.PI / 2;
  shelf.castShadow = false;
  shelf.visible = false;
  yield* rig.batchSteps();
  const doors = [-1, 1].map((side) => {
    const leaf = new THREE.Group();
    room.add(leaf);
    pane(side * 1.424, 2.84, -4.686, leaf);
    for (const edge of [0.023, 2.826])
      rig.box([side * edge, 2.513, -4.684], [0.046, 5.022, 0.092], bronze, 0.009, leaf);
    rig.box([side * 0.117, 1.208, -4.556], [0.033, 0.731, 0.041], bronze, 0.012, leaf);
    for (const h of [0.899, 1.523]) rig.box([side * 0.117, h, -4.619], [0.035, 0.041, 0.134], bronze, 0.008, leaf);
    return { side, leaf };
  });
  const clearSky = new THREE.Color(0xbddbf4);
  const oakBounce = new THREE.Color(0xdab486);
  const sunWhite = new THREE.Color(0xffdfaa);
  const blueHour = new THREE.Color(0xa3c5ee);
  const amber = new THREE.Color(0xff9e5f);
  const sunlight = new THREE.Vector3();
  let shadowDay = -1;
  windowLight.castShadow = true;
  windowLight.shadow.mapSize.set(1536, 1536);
  Object.assign(windowLight.shadow.camera, { left: -13, right: 13, top: 7.85, bottom: -7.85, near: 0.16, far: 31 });
  windowLight.shadow.camera.updateProjectionMatrix();
  windowLight.shadow.radius = 3.8;
  windowLight.shadow.normalBias = 0.013;
  windowLight.shadow.bias = -0.00027;
  windowLight.shadow.autoUpdate = false;
  rig.own(windowLight.shadow);
  let opening = -1;

  return {
    group: room,
    shelf,
    player: hifi.target,
    painting: drapery.landscape,
    update(position: number, shadowChanged: boolean, lampScale = 1, seconds = 0, scrollEnergy = 0, daylight = 0) {
      drapery.cloth.value = seconds;
      hifi.clock.value = seconds;
      const glide = THREE.MathUtils.smootherstep(position, 0.653, 0.748);
      for (const { leaf, side } of doors) leaf.position.x = 1.25 + side * 2.687 * glide;
      const dawn = THREE.MathUtils.smoothstep(daylight, 0.084, 0.322);
      const high = THREE.MathUtils.smoothstep(daylight, 0.274, 0.872);
      daylightDirection(daylight, sunlight);
      sunlight.y = Math.max(0.074, sunlight.y);
      windowLight.position.copy(windowLight.target.position).addScaledVector(sunlight, 16.87);
      windowLight.color.copy(blueHour).lerp(amber, dawn).lerp(sunWhite, high);
      windowLight.intensity = 0.77 + 0.604 * dawn + 0.771 * high;
      if (shadowChanged || opening !== glide || Math.abs(shadowDay - daylight) > 0.002) {
        windowLight.shadow.needsUpdate = true;
        shadowDay = daylight;
      }
      opening = glide;
      if (shadowChanged) task.shadow.needsUpdate = true;
      const warmth = THREE.MathUtils.clamp((lampScale - 0.3) / 0.9, 0, 1);
      hemi.color
        .copy(coolHemiSky)
        .lerp(warmHemiSky, warmth)
        .lerp(clearSky, 0.929 * daylight);
      hemi.groundColor
        .copy(coolHemiGround)
        .lerp(warmHemiGround, warmth)
        .lerp(oakBounce, 0.706 * daylight);
      // As eyes adjust to the white paper, broaden the reflected light instead of bleaching the ink.
      const paper =
        THREE.MathUtils.smootherstep(position, 0.139, 0.345) *
        (1 - THREE.MathUtils.smootherstep(position, 0.689, 0.804));
      task.intensity = baseTaskIntensity * lampScale * (1 - 0.668 * daylight) * (1 - 0.469 * paper);
      bounce.position.y = 1.918 + 0.32 * paper;
      bounce.intensity = baseBounceIntensity * lampScale * (0.758 - 0.174 * paper);
      opalMat.emissiveIntensity = baseEmissive * (1 - 0.28 * daylight) * THREE.MathUtils.clamp(lampScale, 0.2, 1.32);
      auraUniforms.u_intensity.value = lampScale;
      glassMat.uniforms.u_lampScale.value = lampScale;
      moteUniforms.u_lamp.value = lampScale;
      lightClock.value = seconds;
      windowDay.value = daylight;
      moteUniforms.u_scrollEnergy.value = scrollEnergy;
    },
    dispose() {
      rig.dispose();
    },
  };
}
