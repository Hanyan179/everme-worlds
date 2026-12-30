import * as THREE from 'three';
import { coastalSun } from './coastalLight';
import { GLSL_NOISE, hash1 } from './climate';

const SKY_SAMPLER_GLSL = /* glsl */ `
// A full change of light is scrubbed by the walk. The sun, cloud shadows,
// glints on the water and the indoor cast shadows share this bearing.
${coastalSun}
vec3 sampleCoastalSky(vec3 d, float passage, float readDepth) {
  float up = smoothstep(-0.04, 0.48, d.y);
  vec3 zenith = evToLinear(vec3(0.026, 0.062, 0.145)) * mix(1.0, 0.72, readDepth);
  vec3 mid = evToLinear(vec3(0.095, 0.205, 0.375)) * mix(1.0, 0.86, readDepth);
  vec3 horizon = evToLinear(vec3(0.185, 0.335, 0.495));

  vec3 evening = mix(horizon, mid, smoothstep(-0.02, 0.16, d.y));
  evening = mix(evening, zenith, up);

  // Distant horizon afterglow centered slightly right of center through the panoramic window
  vec3 glowDir = normalize(vec3(0.24, 0.015, -0.97));
  float azimuthGlow = exp(-3.4 * length(d.xz - glowDir.xz));
  float band = exp(-13.5 * abs(d.y - 0.012));
  evening += evToLinear(vec3(0.72, 0.42, 0.34)) * azimuthGlow * band * (0.72 - 0.14 * readDepth);
  evening += evToLinear(vec3(0.30, 0.30, 0.48)) * exp(-7.5 * abs(d.y - 0.065)) * 0.32;

  // Soft backlit high cirrus clouds
  float cirrus = 0.64 * evNoise3(d * vec3(4.5, 28.0, 5.5) + 8.0) + 0.36 * evNoise3(d * vec3(10.0, 58.0, 12.0));
  float cloudMask = smoothstep(0.42, 0.78, cirrus) * exp(-4.8 * abs(d.y - 0.13));
  evening += mix(evToLinear(vec3(0.16, 0.25, 0.40)), evToLinear(vec3(0.68, 0.45, 0.38)), azimuthGlow) * cloudMask * 0.42;

  // Subtle high Milky Way stardust band (deepens gently as reader journeys farther)
  float latitude = d.y - .284 - .259*d.x;
  float dust = .61*evNoise3(d*13.4+3.1) + .39*evNoise3(d*32.-1.5);
  float milky = exp(-13.6*abs(latitude+.055*(dust-.5)));
  vec3 field = mix(vec3(.037,.056,.122),vec3(.102,.071,.069),smoothstep(.36,.895,dust));
  evening += field*milky*smoothstep(.285,.822,dust)*(.64+.294*readDepth);
  evening += field*.09*exp(-86.*abs(latitude-.055))*(1.-dust);

  // Distant atmospheric island & headland silhouettes
  float ridgeFar = -0.012 + 0.052 * evNoise3(vec3(d.x * 3.8 + 1.4, 0.4, d.z * 2.0)) + 0.018 * evNoise3(vec3(d.x * 9.5, 1.1, d.z * 3.5));
  float ridgeNear = -0.028 + 0.036 * evNoise3(vec3(d.x * 6.4 - 2.8, 2.0, d.z * 2.6)) + 0.01 * sin(d.x * 5.2);
  float farMask = 1.0 - smoothstep(ridgeFar - 0.01, ridgeFar + 0.01, d.y);
  float nearMask = 1.0 - smoothstep(ridgeNear - 0.007, ridgeNear + 0.007, d.y);
  evening = mix(evening, evToLinear(vec3(0.085, 0.155, 0.265)), farMask * 0.72);
  evening = mix(evening, evToLinear(vec3(0.055, 0.105, 0.195)), nearMask * 0.88);
  float mist = exp(-46.0 * abs(d.y - ridgeNear)) * smoothstep(0.32, 0.85, cirrus);
  evening += evToLinear(vec3(0.16, 0.26, 0.39)) * mist * 0.45;

  if (passage <= 0.) return evening;
  float sunUp=smoothstep(.154,.781,passage);
  float dawn=smoothstep(.064,.354,passage)*(1.-smoothstep(.356,.748,passage));
  float light=smoothstep(.014,.268,passage);
  vec3 sun=gardenSun(passage);
  float gap=length(sun-d);
  float air=smoothstep(-.072,.498,d.y);
  vec3 rim=mix(vec3(1.286,.416,.154),vec3(.59,.734,.841),sunUp);
  rim+=vec3(.27,.089,.033)*dawn;
  vec3 turquoise=mix(vec3(.131,.098,.246),vec3(.061,.312,.644),sunUp);
  vec3 high=mix(vec3(.064,.063,.139),vec3(.012,.131,.328),sunUp);
  vec3 day=mix(rim,turquoise,pow(air,.47));
  // Look away from the sun and the belt of pink gives way to cool air.
  float lateral=smoothstep(.18,1.13,gap);
  day=mix(day,vec3(.048,.193,.36),lateral*dawn*(.22+.38*air));
  day=mix(day,high,smoothstep(.303,.912,d.y));
  // A stretched cloud deck, lit underneath during the last minutes.
  vec2 deck=d.xz/(.173+max(.003,d.y));
  deck.x+=.006*u_time+1.781*passage;
  float haze=evFbm2(deck*vec2(1.06,2.71)+.08*cirrus);
  float cloud=smoothstep(.493,.773,haze+.071*cirrus)*smoothstep(-.004,.043,d.y);
  float edge=1.-smoothstep(.52,.695,haze);
  float sheet=evNoise2(deck*vec2(2.246,13.59)+2.93*haze-.014*u_time);
  cloud*=.783+.407*sheet;
  vec3 cloudBase=mix(vec3(.454,.172,.109),vec3(.363,.441,.528),sunUp);
  vec3 cloudRim=mix(vec3(1.37,.557,.227),vec3(.842,.811,.777),sunUp);
  day=mix(day,mix(cloudBase,cloudRim,.748*edge+.152*cirrus),cloud*.639);
  #ifdef CLOUD_TOPS
   // A second, much closer cumulus deck catches the last gold light on
   // its upper edge. Its bulk travels with the sea breeze, never the eye.
   vec2 bank=vec2(atan(d.x,-d.z)*2.32+.0037*u_time+.318*passage,d.y*6.289);
   float body=evFbm2(bank*1.981+4.927);
   float rolls=evFbm2(bank*vec2(4.83,6.66)+body*1.326);
   float detail=evFbm2(bank*vec2(19.51,22.69)+rolls*1.719+body*.897);
   float edgeHeight=.091+.138*pow(.5+.5*cos(bank.x*2.881+.436),3.)+.035*sin(bank.x*6.179-.138);
   float scallop=evNoise2(bank*vec2(31.,43.)+detail*2.18+rolls*1.46);
   float cotton=evNoise2(bank*vec2(83.,119.)+scallop*2.57-vec2(.09*u_time,0.));
   float relief=.188*(body-.472)+.128*(rolls-.457)+.062*(detail-.486)+.018*(scallop-.45)+.008*(cotton-.47);
   float density=edgeHeight-d.y+relief;
   float coverage=smoothstep(.009,.112+body*.038,d.y+.012*detail)
                   *smoothstep(-.016,.031,density)*smoothstep(.014,.171,gap);
   vec3 cliff=mix(vec3(.189,.078,.132),vec3(.157,.317,.542),sunUp);
   vec3 chalk=mix(vec3(1.638,.611,.217),vec3(1.247,1.217,1.104),sunUp);
   float white=1.-smoothstep(-.036,.144,density-.091*(rolls-.4)-.038*(scallop-.5));
   float front=clamp(.037+.881*white+.343*(detail-.44)+.104*(cotton-.5),0.,1.);
   vec3 mass=mix(cliff,chalk,front);
   float bottom=exp(-max(.0,d.y-.058)*15.41);
   mass=mix(mass,rim,.47*bottom+.116);
   float lightEdge=exp(-abs(density-.009)*82.)*(.361+.72*detail);
   mass+=mix(vec3(.767,.349,.143),vec3(.358,.316,.237),sunUp)*lightEdge;
   mass+=vec3(.358,.121,.028)*dawn*exp(-1.849*gap)*rolls;
   day=mix(day,mass,coverage*.873);
  #endif
  vec3 beam=mix(vec3(1.416,.442,.108),vec3(1.417,1.19,.767),sunUp);
  day+=beam*(.376*exp(-gap*5.21)+.723*exp(-gap*34.164)+.001/(.009+gap*gap*2.03));
  day+=vec3(.526,.176,.024)*dawn*(.81*exp(-gap*10.3)+.107*exp(-d.y*d.y*81.));
  day*=mix(.759,.621,sunUp);
  #ifdef CLOUD_TOPS
    // A hard solar disc belongs to the sky. At a grazing angle the sea
    // integrates it over many differently tilted facets, below.
    day+=vec3(3.14,2.37,1.47)*(1.-smoothstep(.011,.0141,gap))*(1.-.841*cloud);
  #endif
  day=mix(day,vec3(.142,.223,.308)+rim*.284,farMask*.86);
  day=mix(day,vec3(.087,.146,.23)+rim*.116,nearMask*.85);
  return mix(evening,day,light);
}
`;

/** Blue-hour coastal sky dome + optical Glass Sea with underwater caustics, Beer-Lambert absorption,
 *  Fresnel twilight sky reflections, HDR wave sparkles, and rising twinkling stars.
 */
export function createCoastalLagoon() {
  const group = new THREE.Group();
  const owned: { dispose(): void }[] = [];

  const time = { value: 0 };
  const passage = { value: 0 };
  const lampWarmth = { value: 1 };
  const readDepth = { value: 0 };
  const scrollEnergy = { value: 0 };
  const mouseWorld = { value: new THREE.Vector3(1.5, -1.25, -12) };
  const mouseGlow = { value: 0 };
  const ripples = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -100, 0));
  let rippleIdx = 0;
  let lastSeconds = 0;
  let targetMouseGlow = 0;

  const skyGeo = new THREE.SphereGeometry(95, 48, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    defines: { CLOUD_TOPS: 1 },
    uniforms: { u_time: time, u_passage: passage, u_readDepth: readDepth },
    vertexShader: `varying vec3 vRay;
      void main() {
        vRay = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position + cameraPosition, 1.);
      }`,
    fragmentShader: `varying vec3 vRay; uniform float u_time; uniform float u_passage; uniform float u_readDepth;
      ${GLSL_NOISE}
      ${SKY_SAMPLER_GLSL}
      void main() {
        vec3 d = normalize(vRay);
        gl_FragColor = vec4(sampleCoastalSky(d, u_passage, u_readDepth), 1.0);
      }`,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = -10;
  group.add(skyDome);
  owned.push(skyGeo, skyMat);

  // One water level runs from the harbor below the terrace to the open sea.
  const waterGeo = new THREE.PlaneGeometry(534, 422, 1, 1);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(0, -1.25, -57);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      u_time: time,
      u_passage: passage,
      u_lampWarmth: lampWarmth,
      u_readDepth: readDepth,
      u_scrollEnergy: scrollEnergy,
      u_mouseWorld: mouseWorld,
      u_mouseGlow: mouseGlow,
      u_ripples: { value: ripples },
    },
    vertexShader: `varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `varying vec3 vWorldPos;
      uniform float u_time; uniform float u_passage; uniform float u_lampWarmth;
      uniform float u_readDepth; uniform float u_scrollEnergy;
      uniform vec3 u_mouseWorld; uniform float u_mouseGlow;
      uniform vec4 u_ripples[6];
      ${GLSL_NOISE}
      ${SKY_SAMPLER_GLSL}

      float evCaustic(vec2 p, float t) {
        vec2 a = p * 0.42 + vec2(t * 0.09, -t * 0.06);
        vec2 b = p * 0.56 + vec2(-t * 0.07, t * 0.11);
        float w1 = sin(a.x * 2.1 + evNoise2(a * 1.4) * 3.8 + t * 0.45);
        float w2 = sin(b.y * 2.4 - b.x * 1.1 + evNoise2(b * 1.6) * 3.4 - t * 0.38);
        float ridge = 1.0 - abs(w1 + w2) * 0.5;
        return pow(clamp(ridge, 0.0, 1.0), 3.4);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float t = u_time;
        float dist = length(vWorldPos - cameraPosition);
        float footprint = max(fwidth(p.x), fwidth(p.y));
        float rippleFade = 1.0 - smoothstep(0.04, 0.42, footprint);

        // Multi-octave wave height derivatives for silky optical Fresnel & refraction
        float nDrift = evNoise2(p * vec2(0.18, 0.32) + vec2(t * 0.04, -t * 0.025));
        float nChop = evNoise2(p * vec2(0.68, 0.48) + vec2(-t * 0.09, t * 0.06));
        float w1 = p.y * 0.92 + p.x * 0.36 + nDrift * 3.2 + t * 0.58;
        float w2 = p.x * 1.15 - p.y * 0.68 - nChop * 2.8 + t * 0.46;
        float w3 = p.y * 2.35 + p.x * 1.42 + nChop * 4.4 - t * 0.72;
        float w4 = p.x * 4.2 - p.y * 3.1 + nDrift * 5.2 + t * 0.94;

        float breeze = 1.0 + u_scrollEnergy * 0.55;
        float dx = ((0.036 * cos(w1) + 0.042 * cos(w2)) + rippleFade * (0.026 * cos(w3) + 0.016 * cos(w4))) * breeze;
        float dz = ((0.068 * cos(w1) - 0.034 * cos(w2)) + rippleFade * (0.034 * cos(w3) - 0.014 * cos(w4))) * breeze;

        float ripple=evNoise2(p*vec2(2.741,6.938)+.68*nChop+vec2(.361*t,.893*t))-.5;
        // Cross-swell at the bow. Filter the smallest wavelets as their
        // projected footprint shrinks instead of stretching the sky.
        float chopFade=(1.-smoothstep(24.,77.,dist))*.067;
        float near=1.-smoothstep(3.3,16.3,dist);
        float minor=evNoise2(p*vec2(16.48,27.41)+vec2(.481*t,-1.187*t)+.928*ripple)-.5;
        dx+=(minor*.097+.046*sin(dot(p,vec2(6.541,14.287))+.67*nDrift+.837*t))*near*rippleFade;
        dz+=.083*near*rippleFade*(evNoise2(p*vec2(44.12,13.19)-vec2(1.784,.531)*t+2.43*minor)-.52);
        dx+=ripple*chopFade;
        dz+=(evNoise2(p*vec2(.714,3.777)+.79*ripple-vec2(.103*t,.547*t))-.5)*chopFade;
        // Interactive expanding click ripples across the Glass Sea
        float ripCaustic = 0.0;
        for (int i = 0; i < 6; i++) {
          vec4 rip = u_ripples[i];
          float age = t - rip.z;
          if (age > 0.0 && age < 6.2 && rip.w > 0.01) {
            vec2 diff = p - rip.xy;
            float rd = length(diff);
            float waveR = age * 6.4;
            float env = exp(-0.42 * (rd - waveR) * (rd - waveR)) * exp(-age * 0.66) * rip.w;
            float phase = (rd - waveR) * 3.8;
            float slope = -cos(phase) * env * 0.16;
            vec2 dir = diff / max(rd, 0.08);
            dx += dir.x * slope;
            dz += dir.y * slope;
            ripCaustic += (0.5 + 0.5 * sin(phase)) * env;
          }
        }

        // Cursor-guided optical surface glow & subtle caustic wake
        float mouseD = length(p - u_mouseWorld.xz);
        float pointerGlow = exp(-0.075 * mouseD * mouseD) * u_mouseGlow;

        vec3 N = normalize(vec3(-dx, 1.0, -dz));
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Lagoon depth & Beer-Lambert optical water absorption
        float reef = evFbm2(p * 0.042 + vec2(3.1, -1.7));
        float shoal = smoothstep(-36.,-4.,p.y) * (1.-smoothstep(12.,38.,abs(p.x)));
        float depth = clamp(1. - shoal * (.48+.47*smoothstep(.17,.71,u_passage)) + .16*(reef-.48),.055,1.);
        vec2 refrUv = p + N.xz * (1.2 + 2.4 * depth);
        float c1 = evCaustic(refrUv, t);
        float c2 = evCaustic(refrUv * 1.45 + vec2(4.2, -2.9), t * 1.15);
        float causticFade = 1.0 - smoothstep(14.0, 62.0, dist);
        float caustics = (0.62 * c1 + 0.38 * c2) * exp(-depth * 2.1) * causticFade * (1.0 + u_readDepth * 0.38 + pointerGlow * 0.55);

        vec3 shallowSand = evToLinear(vec3(0.12, 0.44, 0.54));
        vec3 causticAqua = evToLinear(vec3(0.28, 0.88, 0.94));
        vec3 deepSapphire = mix(vec3(.004,.011,.033), vec3(.014,.068,.101), smoothstep(.018,.356,u_passage));
        vec3 lagoonFloor = shallowSand + causticAqua * (caustics * 0.92 + ripCaustic * 0.52 + pointerGlow * 0.16);
        vec3 waterBody = mix(lagoonFloor, deepSapphire, 1.0 - exp(-depth * 3.2));
        waterBody+=vec3(.007,.135,.185)*smoothstep(.241,.829,u_passage)*(.421+reef*.754+.514*ripple);
        waterBody += evToLinear(vec3(0.38, 0.94, 0.98)) * (ripCaustic * 0.34 + pointerGlow * 0.12);

        // Schlick Fresnel reflecting exact twilight sky, horizon glow & distant islands
        vec3 R = reflect(-V, N);
        R.y = max(R.y, 0.012);
        vec3 skyRefl = sampleCoastalSky(normalize(R), u_passage, u_readDepth);
        float fresnel = 0.055 + 0.937 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.14);
        vec3 col = mix(waterBody, skyRefl, fresnel * 0.86);

        // Warm afterglow shimmer + gentle HDR wave-crest sparkles for serene reading accompaniment
        vec3 L = normalize(mix(vec3(.32,.09,-.94),gardenSun(u_passage),smoothstep(.01,.17,u_passage)));
        float specBroad = pow(max(dot(R, L), 0.0), 24.0);
        float specSharp = pow(max(dot(R, L), 0.0), 175.0);
        col += evToLinear(vec3(0.76, 0.50, 0.42)) * specBroad * 0.20;
        col += evToLinear(vec3(1.0, 0.84, 0.72)) * specSharp * (0.48 + 0.78 * nChop) * (0.45 + 0.55 * rippleFade);

        // Soft interior warm lamp glint reflected only near the far-right window foreground
        float lampGlint = exp(-0.08 * length(p - vec2(4.5, -9.5)));
        col += evToLinear(vec3(0.95, 0.64, 0.32)) * lampGlint * (0.045 * u_lampWarmth) * (1.0 - u_passage);

        // Seamless horizon aerial mist so far sea dissolves softly into sky
        float flight=smoothstep(9.,61.,cameraPosition.y);
        float facing=dot(normalize(-V.xz),normalize(L.xz));
        float wind=evNoise2(vec2(p.x*.539+t*.187,p.y*2.26))-.5;
        vec3 horizonFog=sampleCoastalSky(normalize(vec3(-V.x,.013,-V.z)),u_passage,u_readDepth);
        // A steep aerial view sees another stretch of sea, not the
        // horizon mapped down onto a flat runway of light.
        float grazing=1.-smoothstep(.015,.497,V.y);
        float fog=smoothstep(42.,162.,dist)*(.156+.784*grazing);
        vec3 bank=mix(vec3(.014,.035,.079),vec3(.091,.264,.326),smoothstep(.016,.77,u_passage));
        bank*=.782+.573*nDrift+.136*wind;
        col=mix(col,bank,flight*smoothstep(42.,147.,dist)*.718);
        col=mix(col,horizonFog,fog);
        float shimmer=pow(max(.0,facing+.008*(ripple-.11)),143.)*exp(-10.1*abs(V.y-L.y));
        float flake=smoothstep(.41,.96,.59*nChop+.34*nDrift+.55*wind);
        col+=vec3(1.36,.755,.28)*shimmer*(.03+.791*flake)*smoothstep(.079,.251,u_passage);

        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.renderOrder = -8;
  group.add(waterMesh);
  owned.push(waterGeo, waterMat);

  // Emerging crisp stars with subtle warm/cool hues & HDR cores for soft Bloom
  const starCount = 3600;
  const coords: number[] = [];
  const sizes: number[] = [];
  const phasesAttr: number[] = [];
  const tints: number[] = [];
  for (let i = 0; i < starCount; i++) {
    const az = hash1(i * 7.9 + 2) * Math.PI * 2;
    const el = 0.025 + hash1(i * 4.62 + 5) * 1.5;
    coords.push(78 * Math.cos(az) * Math.cos(el), 78 * Math.sin(el), 78 * Math.sin(az) * Math.cos(el));
    const bright = hash1(i * 2.15 + 8);
    sizes.push(1.1 + 2.2 * Math.pow(bright, 4));
    phasesAttr.push(hash1(i * 13.7 + 1.9) * Math.PI * 2);
    tints.push(bright > 0.94 ? 1.0 : 0.0);
  }
  // Tiny members of the oblique band above the same headland, visible
  // from the pier and from the desk without rotating with the camera.
  for (let i = 0; i < 2406; i++) {
    const x = 1.84 * hash1(i * 7.34 + 71.5) - 0.92;
    const b = hash1(i * 4.21 + 0.07);
    const c = hash1(4.71 * i + 6.1);
    const y = 0.284 + 0.259 * x + 0.291 * (b - 0.5) * c + 0.011 * Math.sin(x * 46);
    const z = -Math.sqrt(Math.max(0, 1 - x * x - y * y));
    if (z > -0.18 || y < 0.054) continue;
    coords.push(78 * x, 78 * y, 78 * z);
    sizes.push(0.654 + 1.486 * hash1(i * 12.981 + 11) ** 8);
    phasesAttr.push(c * 6.28);
    tints.push(b > 0.854 ? 1 : 0);
  }
  const starsGeo = new THREE.BufferGeometry();
  starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
  starsGeo.setAttribute('size', new THREE.Float32BufferAttribute(sizes, 1));
  starsGeo.setAttribute('phase', new THREE.Float32BufferAttribute(phasesAttr, 1));
  starsGeo.setAttribute('warm', new THREE.Float32BufferAttribute(tints, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: { u_time: time, u_readDepth: readDepth, u_day: passage },
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute float size;attribute float phase;attribute float warm;
      varying float power;varying float vPhase;varying float vWarm;
      void main(){
        power=size;vPhase=phase;vWarm=warm;
        gl_PointSize=size;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position+cameraPosition,1.);
      }`,
    fragmentShader: `uniform float u_time;uniform float u_readDepth;uniform float u_day;varying float power;varying float vPhase;varying float vWarm;
      ${GLSL_NOISE}
      void main(){
        float a=1.0-smoothstep(0.08,0.52,length(gl_PointCoord-0.5));
        float twinkle=0.78+0.22*sin(u_time*1.35+vPhase*7.0);
        vec3 col=mix(evToLinear(vec3(0.80,0.88,1.0)),evToLinear(vec3(1.0,0.90,0.74)),vWarm);
        float energy=(vWarm>0.5?1.45:0.95)*(1.0+0.28*u_readDepth);
        float night=1.-smoothstep(.04,.58+.13*vWarm,u_day);
        gl_FragColor=vec4(col*energy,a*mix(.26,1.,smoothstep(.794,1.536,power))*(0.42+0.22*power+0.28*u_readDepth)*twinkle*night);
      }`,
  });
  const stars = new THREE.Points(starsGeo, starMat);
  stars.renderOrder = -9;
  group.add(stars);
  owned.push(starsGeo, starMat);

  return {
    group,
    stars,
    setPointer(x: number, z: number, active: boolean) {
      if (active) {
        mouseWorld.value.x = THREE.MathUtils.lerp(mouseWorld.value.x, x, 0.22);
        mouseWorld.value.z = THREE.MathUtils.lerp(mouseWorld.value.z, z, 0.22);
      }
      targetMouseGlow = active ? 1 : 0;
    },
    triggerRipple(x: number, z: number, strength = 1) {
      ripples[rippleIdx].set(x, z, lastSeconds, THREE.MathUtils.clamp(strength, 0.2, 1.5));
      rippleIdx = (rippleIdx + 1) % ripples.length;
    },
    update(seconds: number, daylight: number, lampScale: number, depth = 0, scrollVel = 0) {
      lastSeconds = seconds;
      time.value = seconds;
      passage.value = daylight;
      lampWarmth.value = lampScale;
      readDepth.value = THREE.MathUtils.clamp(depth, 0, 1);
      scrollEnergy.value = THREE.MathUtils.clamp(scrollVel, 0, 1);
      mouseGlow.value = THREE.MathUtils.lerp(mouseGlow.value, targetMouseGlow, 0.14);
      stars.visible = daylight < 0.72;
    },
    dispose() {
      owned.forEach((o) => o.dispose());
    },
  };
}
