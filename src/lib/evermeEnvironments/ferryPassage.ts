import * as THREE from 'three';
import { GLSL_NOISE, fbm2Cpu, hash1 } from './climate';
import { roundedOutline } from './roomGeometry';
import { createChannelBoat } from './channelBoat';

/** A ferry passage interpreted from travel memories. Sea, spray, islands and window are drawn locally. */
export function createFerryPassage() {
  const group = new THREE.Group(),
    owned: { dispose(): void }[] = [];
  const time = { value: 0 },
    light = { value: 0 },
    onboard = { value: 0 },
    focus = { value: 0 },
    dusk = { value: 0 };
  const shores: THREE.MeshBasicMaterial[] = [];
  const launch = createChannelBoat();
  group.add(launch.mesh);
  owned.push(launch);
  // Overlap the lagoon as the eye crosses the study glass. Fade at the sill,
  // behind the view, so the seaward edge never draws a line through the water.
  const waterGeo = new THREE.PlaneGeometry(164, 101, 134, 86);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(0, -0.05, -50.5);
  const water = new THREE.ShaderMaterial({
    uniforms: { u_time: time, u_mix: light, u_boat: { value: launch.path }, u_onboard: onboard, u_dusk: dusk },
    transparent: true,
    vertexShader: `uniform float u_time;varying vec3 pWorld;void main(){vec3 p=position;
      p.y+=.075*sin(p.x*.76+p.z*1.6+u_time*.67)+.05*sin(p.z*.86-p.x*.61-u_time*.41)+.024*sin(p.x*2.94+p.z*2.55+u_time*.88);
      pWorld=(modelMatrix*vec4(p,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(pWorld,1.);}`,
    fragmentShader: `uniform float u_time;uniform float u_mix;uniform float u_onboard;uniform float u_dusk;uniform vec2 u_boat;varying vec3 pWorld;
      ${GLSL_NOISE}
      void main(){
        vec2 p=pWorld.xz;float t=u_time;
        float drift=evNoise2(p*vec2(.33,.64)+vec2(t*.087,-t*.03));
        float chop=evNoise2(p*vec2(1.4,.77)+vec2(-t*.21,t*.14));
        float waves=sin(p.y*6.6+p.x*1.34+drift*6.+chop*1.8+t*.89);
        float crossSea=sin(p.x*4.75-p.y*3.04-chop*5.3+t*.73);
        float fine=sin(p.y*13.8-p.x*3.26+chop*6.9-t*.84);
        float footprint=max(fwidth(p.x),fwidth(p.y));
        float ripple=1.-smoothstep(.06,.62,footprint);
        float dx=.057*cos(p.x*.76+p.y*1.6+t*.67)-.030*cos(p.y*.86-p.x*.61-t*.41)+ripple*(.065*crossSea+.022*fine);
        float dz=.12*cos(p.x*.76+p.y*1.6+t*.67)+.043*cos(p.y*.86-p.x*.61-t*.41)+ripple*(.082*waves+.026*fine);
        vec3 n=normalize(vec3(-dx,1.,-dz));vec3 v=normalize(cameraPosition-pWorld);
        float graz=pow(1.-max(dot(n,v),0.),2.);
        vec3 c=mix(vec3(.031,.096,.141),vec3(.239,.346,.399),graz*.83);
        float sunPath=p.x-cameraPosition.x-.182*(cameraPosition.z-p.y);
        float travel=abs(sunPath)/max(1.,abs(cameraPosition.z-p.y));
        float opening=exp(-12.*travel*travel);
        float slivers=smoothstep(.32,.76,.53*waves+.32*chop+.24*fine);
        c+=vec3(.27,.102,.018)*opening*(.47+.34*slivers);
        float crest=pow(max(0.,.51*waves+.25*fine+.24*crossSea),3.);
        c+=crest*(.2+.8*chop)*ripple*vec3(.14,.17,.18);
        vec3 sun=normalize(vec3(.32,.15,-.95));
        float shine=pow(max(0.,dot(reflect(-sun,n),v)),52.);
        c+=vec3(.65,.35,.125)*shine*(.23+.77*chop);
        c+=vec3(.61,.397,.17)*slivers*exp(-22.*travel)*ripple;
        // The water directly under the viewer belongs below the ferry's sill.
        float outside=1.-u_onboard*(1.-smoothstep(11.10,11.34,-p.y));
        if(outside<.001) discard;
        vec2 boat=p-u_boat;
        float track=abs(boat.y-boat.x*.097);
        float aft=1.36-boat.x;
        float trailWidth=.16+.175*max(0.,aft);
        float lip=(track-trailWidth)/(.10+.078*max(0.,aft));
        float fringe=exp(-lip*lip)*smoothstep(0.,.36,aft)*(1.-smoothstep(.8,10.8,aft));
        float froth=exp(-5.*track*track)*smoothstep(2.55,3.23,aft)*(1.-smoothstep(3.32,9.1,aft));
        float foam=evNoise2(boat*vec2(5.1,8.)+vec2(.82*t,1.5*chop));
        float wake=(fringe+.8*froth)*smoothstep(.14,.92,foam+.11*fine);
        // Project the broken reflection back along the sight line, including the warm saloon windows.
        float lean=(cameraPosition.x-u_boat.x)/(cameraPosition.z-u_boat.y);
        float across=abs(boat.x+.12-lean*boat.y+(.32+.11*max(0.,boat.y))*(chop-.49)+.152*waves);
        float nearBoat=smoothstep(-.18,.42,boat.y)*exp(-.79*max(0.,boat.y));
        float dark=nearBoat*(1.-smoothstep(1.08,1.62,across))*(.94+.39*waves);
        c=mix(c,vec3(.024,.061,.078),dark);
        float along=1.-smoothstep(.57,1.12,across);
        c=mix(c,vec3(.89,.80,.68),min(.95,wake*1.26));
        float haze=smoothstep(20.,82.,length(pWorld-cameraPosition));
        c=mix(c,vec3(.38,.48,.55),haze*.75);
        c*=mix(vec3(1.),vec3(.148,.132,.255),u_dusk);
        c+=vec3(.95,.32,.045)*along*smoothstep(.34,.86,.44*chop+.56*fine+.22*waves)
          *exp(-.42*max(0.,boat.y))*smoothstep(.28,1.2,boat.y);
        gl_FragColor=vec4(c,outside*u_mix*smoothstep(2.7,5.9,-pWorld.z));
      }`,
  });
  group.add(new THREE.Mesh(waterGeo, water));
  owned.push(waterGeo, water);
  for (const [x, z, width, height, tint] of [
    [-18, -54, 33, 2.2, 0x52687c],
    [9, -46, 21, 3.11, 0x455c6e],
    [24, -33, 14, 1.94, 0x38515f],
    [-6, -77, 13, 1.32, 0x76899a],
    [15, -72, 36, 4.1, 0x8b999f],
    [-12, -67, 29, 3.65, 0x728690],
  ]) {
    const pos: number[] = [],
      colors: number[] = [],
      indices: number[] = [];
    const base = new THREE.Color(tint);
    const rows = 6;
    for (let i = 0; i <= 178; i++) {
      const s = i / 178,
        edge = Math.sin(s * Math.PI);
      const spur = Math.sin(51 * s + z) + 0.45 * Math.cos(170 * s + x) + 0.28 * Math.sin(247 * s);
      const ridge = 0.49 + 0.19 * Math.sin(7.8 * s + z) + 0.21 * Math.sin(16 * s + 0.6);
      const peak = ridge + 0.039 * spur + 0.029 * hash1(i + z);
      const h = Math.pow(Math.max(0, edge), 0.7) * height * peak;
      for (let row = 0; row < rows; row++) {
        const v = row / (rows - 1);
        const grain = hash1(i * 7.92 + row * 32.7 + x);
        const y = row === 0 ? -0.14 : h * v;
        const offset = (1 - v) * (0.125 * Math.sin(13 * s + z) + 0.033 * Math.sin(34 * s));
        pos.push(x + (s - 0.5) * width + offset, y, z + (1 - 2 * v) * 1.24 + 0.23 * spur);
        const fog = (1 - v) * (1 - v) * 0.032;
        const rock = fbm2Cpu(21 * s + 4.8 * v + x, v * 2.13 + z, 3);
        const shade = 0.535 + 0.21 * v + 0.42 * rock + 0.052 * spur + 0.12 * grain;
        const edgeLight = (0.027 + 0.019 * Math.cos(17 * s)) * v * v * (0.5 + 0.5 * grain);
        colors.push(
          base.r * shade + fog + edgeLight,
          base.g * shade + fog * 0.92 + edgeLight * 0.52,
          base.b * shade + fog * 0.82 + edgeLight * 0.23,
        );
      }
      if (i)
        for (let j = 0; j < rows - 1; j++) {
          const k = i * rows + j;
          indices.push(k - rows, k, k + 1, k - rows, k + 1, k + 1 - rows);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setIndex(indices);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    mat.transparent = true;
    mat.forceSinglePass = true;
    shores.push(mat);
    group.add(new THREE.Mesh(g, mat));
    owned.push(g, mat);
  }
  const frame = new THREE.Group();
  frame.position.set(1.87, 2.1, -11.35);
  group.add(frame);
  const opening = roundedOutline(6.54, 3.24, 0.41),
    panel = roundedOutline(20, 9, 0.5);
  panel.holes.push(new THREE.Path(opening.getPoints(14).reverse()));
  const hullGeo = new THREE.ExtrudeGeometry(panel, {
    depth: 0.2,
    steps: 1,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    bevelEnabled: true,
    bevelSegments: 2,
    curveSegments: 14,
  });
  const hull = new THREE.MeshStandardMaterial({
    color: 0x263740,
    metalness: 0.51,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });
  frame.add(new THREE.Mesh(hullGeo, hull));
  owned.push(hullGeo, hull);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151e21, roughness: 0.58 }),
    trim = new THREE.MeshStandardMaterial({ color: 0x677980, metalness: 0.76, roughness: 0.39 });
  owned.push(rubber, trim);
  const outline = opening.getSpacedPoints(112).slice(0, -1);
  for (const [radius, z, mat] of [
    [0.084, 0.25, rubber],
    [0.023, 0.31, trim],
  ] as const) {
    const curve = new THREE.CatmullRomCurve3(
      outline.map((p) => new THREE.Vector3(p.x, p.y, z)),
      true,
    );
    const geo = new THREE.TubeGeometry(curve, 128, radius, 8, true);
    frame.add(new THREE.Mesh(geo, mat));
    owned.push(geo);
  }
  const studGeo = new THREE.SphereGeometry(0.028, 8, 6);
  const studs = new THREE.InstancedMesh(studGeo, trim, 28);
  const transform = new THREE.Object3D();
  for (let i = 0; i < 28; i++) {
    const p = outline[i * 4];
    transform.position.set(p.x * 1.07, p.y * 1.12, 0.243);
    transform.scale.set(1, 1, 0.46);
    transform.updateMatrix();
    studs.setMatrixAt(i, transform.matrix);
  }
  frame.add(studs);
  owned.push(studs, studGeo);
  const glassGeo = new THREE.PlaneGeometry(6.4, 3.12);
  const drops = Array.from({ length: 3 }, () => new THREE.Vector3(0, 0, -10));
  let nextDrop = 0;
  const glass = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { u_time: time, u_focus: focus, u_drops: { value: drops } },
    vertexShader: `varying vec2 uvw;void main(){uvw=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 uvw;
      uniform float u_time, u_focus;
      uniform vec3 u_drops[3];
      float hash(vec2 p){
        vec3 t=fract(p.xyx*vec3(.1031,.1030,.0973));
        t+=dot(t,t.yzx+33.33);
        return fract((t.x+t.y)*t.z);
      }
      // A bead holds the inverted horizon. A few heavy ones slip under gravity, leaving a wet track.
      vec4 beads(vec2 st,float move) {
        vec2 cell=floor(st),uv=fract(st);
        float h=hash(cell);
        float rnd=hash(cell+27.44);
        float clock=fract(u_time*(.037+.023*h)+rnd*5.18);
        float fall=move*smoothstep(.07,.88,clock+sin(clock*24.)*.023);
        float phase=move*fall*(1.-fall);
        vec2 center=vec2(.16+.68*hash(cell+73.12),mix(.15+.70*rnd,.83-.65*fall,move));
        vec2 d=uv-center;
        d.x+=.014*move*sin(uv.y*13.+h*45.);
        float size=(.037+.086*rnd*rnd+.022*h)*mix(1.,.76,move);
        float aa=max(.003,.55*fwidth(st.x));
        float q=length(d*vec2(1.,(1.-.9*phase)*(1.-.24*move))) - size;
        float shape=1.-smoothstep(-aa,aa,q);
        float streak=move*(1.-smoothstep(0.,.026+aa,abs(d.x)))*smoothstep(0.,.08,d.y)
          *(1.-smoothstep(.01,.37,d.y))*smoothstep(.025,.14,phase);
        float opacity=shape*(.45+.32*h)+.23*streak;
        vec2 n=d/size;
        float spec=exp(-10.*dot(n-vec2(-.31,-.52),n-vec2(-.31,-.52)));
        float light=1.-smoothstep(-.24,.13,n.y-.19*n.x);
        vec3 col=mix(vec3(.026,.061,.098),vec3(.48,.635,.713),light);
        col+=vec3(.81,.86,.85)*(spec+.12*streak);
        float begin=mix(.54,.89,move);
        float fade=mix(1.,smoothstep(.002,.14,clock)*(1.-smoothstep(.82,.996,clock)),move);
        return vec4(col,opacity*smoothstep(begin,begin+.10,h)*fade);
      }
      void main(){
        vec2 v=uvw*vec2(2.05,1.);
        vec4 salt=beads(v*47.3+13.51,0.);
        vec4 rain=beads(v*vec2(21.2,8.1),1.);
        vec4 mist=beads(v*109.7,0.);
        float edge=smoothstep(.15,.52,abs(uvw.x-.5));
        float side=.15+.79*edge+.31*abs(uvw.y-.4);
        vec3 tint=mix(mist.rgb,salt.rgb,smoothstep(.02,.13,salt.a));
        tint=mix(tint,rain.rgb,smoothstep(.03,.18,rain.a));
        float alpha=max(.29*mist.a,max(.58*salt.a,.85*rain.a));
        alpha *= side;
        // Moisture collects under a fingertip, hesitates, then runs down the pane.
        float pixel=max(fwidth(v.x),fwidth(v.y));
        for(int i=0;i<3;i++){
          vec3 tap=u_drops[i];
          float age=u_time-tap.z;
          if(age<0. || age>3.8) continue;
          vec2 offset=v-tap.xy;
          if(abs(offset.x)>.071 || offset.y>.072) continue;
          float seed=hash(tap.xy);
          float slip=smoothstep(.17,2.9,age);
          float fall=slip*(.33+.19*seed)+.012*sin(17.*age)*slip*(1.-slip);
          vec2 d=offset+vec2(0.,fall);
          d.x+=.0025*(sin(offset.y*69.+seed)-sin(seed))+.013*offset.y;
          float flow=4.*slip*(1.-slip);
          float r=.0045+.0085*smoothstep(0.,.27,age)+.004*slip;
          vec2 lens=d*vec2(1.+.19*smoothstep(-r,1.2*r,d.y),.88-.29*flow);
          float mask=1.-smoothstep(r-pixel,r+pixel,length(lens));
          vec2 normal=lens/r;
          vec2 highlight=normal-vec2(-.29,.31);
          float sun=exp(-32.*dot(highlight,highlight));
          float flash=exp(-age*4.9);
          vec3 refract=mix(vec3(.036,.058,.081),vec3(.6,.71,.78),1.-smoothstep(-.41,.04,normal.y+normal.x*.13));
          refract+=vec3(1.28,1.03,.67)*(sun+.25*flash);
          float dry=(1.-smoothstep(.054,.26,d.y))*(1.-smoothstep(.001,.0045+pixel,abs(d.x)))
            *smoothstep(.0,.04,d.y)*(1.-smoothstep(-.015,.005,offset.y));
          float heart=exp(-460.*dot(offset,offset))*flash;
          float weight=(.87*mask+.21*dry)*(1.-smoothstep(2.66,3.8,age));
          tint=mix(tint,vec3(.98,.696,.356),heart);
          tint=mix(tint,refract,mask);
          alpha=max(alpha,max(weight,.28*heart));
        }
        gl_FragColor=vec4(tint,alpha*u_focus);
      }`,
  });
  const pane = new THREE.Mesh(glassGeo, glass);
  pane.renderOrder = 2;
  pane.position.z = 0.284;
  frame.add(pane);
  owned.push(glassGeo, glass);
  // Small points of shore light stay off the water itself.
  const lamps: number[] = [];
  for (let i = 0; i < 28; i++)
    lamps.push(-18 + hash1(i * 3.1) * 41, 0.14 + hash1(i * 11) * 0.13, -45 - hash1(i * 21) * 4);
  const lampsGeo = new THREE.BufferGeometry();
  lampsGeo.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  const lampsMat = new THREE.PointsMaterial({
    color: 0xe7c99a,
    size: 0.048,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  group.add(new THREE.Points(lampsGeo, lampsMat));
  owned.push(lampsGeo, lampsMat);
  return {
    group,
    tap(ray: THREE.Raycaster) {
      if (!frame.visible || focus.value < 0.37) return false;
      const hit = ray.intersectObject(pane, false)[0]?.uv;
      if (!hit || hit.x < 0.02 || hit.x > 0.98 || hit.y < 0.03 || hit.y > 0.97) return false;
      drops[nextDrop].set(hit.x * 2.05, hit.y, time.value);
      nextDrop = (nextDrop + 1) % drops.length;
      return true;
    },
    update(seconds: number, progress: number) {
      time.value = seconds;
      dusk.value = THREE.MathUtils.smootherstep(progress, 0.883, 0.964);
      focus.value = 1 - THREE.MathUtils.smootherstep(progress, 0.898, 0.943);
      light.value =
        THREE.MathUtils.smootherstep(progress, 0.754, 0.819) *
        (1 - THREE.MathUtils.smootherstep(progress, 0.926, 0.979));
      for (const shore of shores) {
        shore.opacity = light.value;
        shore.color.setRGB(1 - 0.65 * dusk.value, 1 - 0.67 * dusk.value, 1 - 0.42 * dusk.value);
      }
      lampsMat.opacity = (0.53 + 0.47 * dusk.value) * light.value;
      launch.update(
        seconds,
        THREE.MathUtils.smootherstep(progress, 0.751, 0.798) *
          (1 - THREE.MathUtils.smootherstep(progress, 0.965, 0.98)),
        dusk.value,
        THREE.MathUtils.smootherstep(progress, 0.916, 0.979),
      );
      // The ferry frame comes into the field of view only after the study glass has passed.
      // The sea stays in place throughout and the same curve runs in reverse on scroll-up.
      const reveal = THREE.MathUtils.smootherstep(progress, 0.814, 0.842);
      onboard.value = THREE.MathUtils.smootherstep(reveal, 0.75, 0.98);
      frame.visible = reveal > 0 && progress < 0.949;
      const size = 1 + 1.62 * (1 - reveal);
      frame.scale.set(size, size, 1);
    },
    dispose() {
      owned.forEach((x) => x.dispose());
    },
  };
}
