// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import type { Grid } from './terrain';
import { gl } from './common';

// Only triangles crossing the tidal band produce foam. Sharing their
// heights with the terrain makes each little bay wrap the actual rock.
export function breakers(scene: T.Scene, land: Grid, time: T.IUniform<number>, dusk: T.IUniform<number>) {
  const vertices: number[] = [];
  const points = land.position,
    indices = land.index;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const hi = Math.max(points[a + 1], points[b + 1], points[c + 1]);
    const lo = Math.min(points[a + 1], points[b + 1], points[c + 1]);
    if (hi < -0.93 || lo > 0.033) continue;
    for (let k = 0; k < 3; k++) {
      const index = indices[i + k] * 3;
      vertices.push(points[index], points[index + 1], points[index + 2]);
    }
  }
  const edge = new T.BufferGeometry();
  edge.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  const material = new T.ShaderMaterial({
    uniforms: { time, dusk },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 P;
      void main(){
        P=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(P.x,.019,P.z,1.);
      }`,
    fragmentShader:
      gl +
      `
      varying vec3 P;uniform float dusk;
      void main(){
        float depth=-P.y;
        if(depth>.926||depth<-.013)discard;
        vec2 p=P.xz;
        float curl=evFbm2(.916*p+vec2(.109*time,-.28*time));
        float spray=evNoise2(p*vec2(13.,17.)+curl*4.98+vec2(.46*time,.271*time));
        float chop=evNoise2(p*27.06+vec2(-.138*time,1.179*time)+.45*spray);
        float phase=1.391*time+P.x*.788+P.z*.53-3.1*curl;
        float rise=.5+.5*sin(phase);
        float wake=.071+.142*rise+.11*(curl-.5)+.042*spray;
        float hair=bell((depth-wake)*47.);
        float sprayFront=smoothstep(.019,.076,depth)*bell((depth-wake-.16)*9.81);
        float foam=(1.-smoothstep(.029,wake+.11,depth))*(.816+.169*chop)+.614*hair;
        foam+=.42*sprayFront*step(.588,spray+.136*chop);
        float sky=smoothstep(.34,.781,spray+.37*curl);
        vec3 lace=mix(vec3(.529,.587,.706),vec3(1.,.927,.794),sky)*(.791+.351*chop);
        lace=mix(lace,vec3(.226,.411,.604)*(.611+.382*spray),dusk);
        float part=1.-smoothstep(.259,.886,depth);
        float opacity=clamp(foam*(.54+.386*sky)+.12*part,0.,.929);
        gl_FragColor=vec4(lace,opacity);
      }`,
  });
  scene.add(new T.Mesh(edge, material));
}
