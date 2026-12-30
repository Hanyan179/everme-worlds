import * as THREE from 'three';
import { GLSL_NOISE, hash1 } from './climate';

// Both tails follow the same arc length through a turn, including their
// ion grains. A zero bend preserves the original straight flight exactly.
const tailArc = `
  uniform float u_bend;
  vec3 arcPoint(vec3 p) {
    if(u_bend<.001) return p;
    float radius=14.8/u_bend;
    float theta=p.x/radius;
    float x=(radius+p.y)*sin(theta);
    float y=p.y-2.*(radius+p.y)*(sin(.5*theta)*sin(.5*theta));
    return vec3(x,y,p.z);
  }
`;

// The same ice nucleus, two tails and ion grains continue from the sky into the project flight.
export function createCometBody(time: THREE.IUniform<number>, pixelRatio: number) {
  const disposables: { dispose(): void }[] = [];
  const cometUniforms = {
    u_time: time,
    u_opacity: { value: 0 },
    u_pixelRatio: { value: pixelRatio },
    u_bend: { value: 0 },
  };

  const cometHeadGroup = new THREE.Group();
  // 晶莹锐利冰晶彗核 + 细密十字星芒（替代之前的模糊大白球）
  const nucleusGeo = new THREE.SphereGeometry(0.123, 24, 20);
  const nucleusMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.65, 1.9), toneMapped: false });
  cometHeadGroup.add(new THREE.Mesh(nucleusGeo, nucleusMat));
  disposables.push(nucleusGeo, nucleusMat);

  const comaGeo = new THREE.PlaneGeometry(3.4, 3.4);
  const comaMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: cometUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float u_opacity;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        // 锐利核心 + 丝滑冰青外晕 + 四道纤细光学十字星芒
        float core = exp(-r * 7.8) * 1.65;
        float halo = exp(-r * 3.1) * 0.42;
        float spikeH = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 2.8) * 0.95;
        float spikeV = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 3.2) * 0.72;
        float diag = exp(-abs(p.x + p.y) * 22.0) * exp(-r * 4.5) * 0.28;
        float glow = core + halo + spikeH + spikeV + diag;
        vec3 col = mix(vec3(0.26, 0.78, 1.32), vec3(1.6, 1.85, 2.1), clamp(core + spikeH * 0.6, 0.0, 1.0));
        gl_FragColor = vec4(col, clamp(glow, 0.0, 1.0) * (1. - smoothstep(.64,1.,r)) * u_opacity);
      }
    `,
  });
  cometHeadGroup.add(new THREE.Mesh(comaGeo, comaMat));
  disposables.push(comaGeo, comaMat);

  const createTailMesh = (
    length: number,
    width: number,
    curveY: number,
    rotZ: number,
    tint: [number, number, number],
  ) => {
    const geo = new THREE.PlaneGeometry(length, width, 48, 8);
    const posAttr = geo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i) + length * 0.5;
      const t = px / length;
      const spread = 0.22 + t * 1.15;
      posAttr.setX(i, px);
      posAttr.setY(i, posAttr.getY(i) * spread + Math.pow(t, 1.8) * curveY);
      posAttr.setZ(i, -t * 2.2);
    }
    const tailU = {
      u_time: time,
      u_opacity: cometUniforms.u_opacity,
      u_bend: cometUniforms.u_bend,
      u_tint: { value: new THREE.Color(...tint) },
    };
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: tailU,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        ${tailArc}
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(arcPoint(position), 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform float u_time;
        uniform float u_opacity;
        uniform vec3 u_tint;
        ${GLSL_NOISE}

        void main() {
          if (u_opacity < 0.01) discard;
          float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
          float core = pow(max(across, 0.0), 2.2);
          float along = smoothstep(0.0, 0.06, vUv.x) * pow(max(0.0, 1.0 - vUv.x), 1.45);
          float streaks = evFbm2(vec2(vUv.x * 5.0 - u_time * 0.65, vUv.y * 9.0));
          float alpha = core * along * (0.45 + streaks * 0.75) * 0.72 * u_opacity;
          vec3 col = mix(u_tint, vec3(1.5, 1.8, 2.0), pow(core, 3.0) * (1.0 - vUv.x));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.z = rotZ;
    disposables.push(geo, mat);
    return m;
  };
  cometHeadGroup.add(createTailMesh(15.5, 2.5, 0.55, -0.14, [0.18, 0.68, 1.25]));
  cometHeadGroup.add(createTailMesh(14.0, 4.1, -1.9, -0.34, [0.46, 0.76, 1.12]));

  const tailPtCount = 1200;
  const tailPos = new Float32Array(tailPtCount * 3);
  const tailSeed = new Float32Array(tailPtCount);
  for (let i = 0; i < tailPtCount; i++) {
    const t = Math.pow(hash1(i * 2.13), 1.35);
    const sp = (hash1(i * 5.71) - 0.5) * (0.4 + t * 3.4);
    tailPos[i * 3] = t * 14.8;
    tailPos[i * 3 + 1] = -t * 3.1 + sp;
    tailPos[i * 3 + 2] = -t * 2.2 + (hash1(i * 9.11) - 0.5) * 1.4;
    tailSeed[i] = hash1(i * 7.31);
  }
  const tailPtGeo = new THREE.BufferGeometry();
  tailPtGeo.setAttribute('position', new THREE.BufferAttribute(tailPos, 3));
  tailPtGeo.setAttribute('aSeed', new THREE.BufferAttribute(tailSeed, 1));
  const tailPtMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: cometUniforms,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      ${tailArc}
      varying float vAlpha;
      uniform float u_time;
      uniform float u_opacity;
      uniform float u_pixelRatio;
      void main() {
        vec3 p = position;
        float flow = mod(p.x + u_time * (1.4 + aSeed * 1.2), 14.8);
        float ratio = flow / 14.8;
        p.x = flow;
        p.y = position.y * (0.35 + ratio * 0.95) + sin(u_time * 1.6 + aSeed * 12.0) * 0.16;
        vec4 mv = modelViewMatrix * vec4(arcPoint(p), 1.0);
        vAlpha = (1.0 - ratio) * (0.4 + aSeed * 0.55) * u_opacity;
        gl_PointSize = clamp((1.4 + aSeed * 2.1) * (18.0 / max(-mv.z, 2.0)) * u_pixelRatio, 1.2, 4.2 * u_pixelRatio);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vAlpha;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        float a = smoothstep(0.5, 0.05, r) * vAlpha;
        gl_FragColor = vec4(0.65, 1.15, 1.5, a);
      }
    `,
  });
  cometHeadGroup.add(new THREE.Points(tailPtGeo, tailPtMat));
  disposables.push(tailPtGeo, tailPtMat);
  return {
    cometHeadGroup,
    cometUniforms,
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}
