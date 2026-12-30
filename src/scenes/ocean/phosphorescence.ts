// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

// The sky and the bioluminescent fringes share a blue-white palette.
export const nightSpectrum = `
vec3 stellarColor(float seed){
  vec3 cool=mix(vec3(.398,.643,.997),vec3(.933,.96,1.),smoothstep(.0,.493,seed));
  vec3 violet=mix(vec3(.866,.757,1.),vec3(.631,.823,1.),smoothstep(.526,.813,seed));
  vec3 white=mix(cool,violet,smoothstep(.462,.572,seed));
  vec3 peach=mix(vec3(1.,.496,.381),vec3(1.,.837,.691),smoothstep(.817,1.,seed));
  return mix(white,peach,smoothstep(.747,.813,seed));
}`;

// Reuse the bell's live surface. A point keeps its seed in either
// direction, including when the reader holds or reverses the descent.
export function seaSnow() {
  const motes = new T.BufferGeometry();
  let seed = 21951;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  motes.setAttribute('position', new T.BufferAttribute(Float32Array.from({ length: 13296 * 3 }, random), 3));
  return motes;
}

export function lightCurrent(geometry: T.BufferGeometry, bell: string, shared: Record<string, T.IUniform>) {
  const tide = { value: 0 },
    exposure = { value: 1 },
    scale = { value: 1 };
  const points = new T.Points(
    geometry,
    new T.ShaderMaterial({
      uniforms: { ...shared, tide, exposure, scale },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: T.AdditiveBlending,
      vertexShader:
        bell +
        nightSpectrum +
        `
      uniform float tide,exposure,scale;
      uniform vec3 pigment,lip;
      varying float power,ray,blurSpot;
      varying vec3 tint;
      void main(){
        vec3 s=position;
        float rnd=fract(s.x*196.376+s.y*83.+phase*.41);
        float phi=tau*s.x+phase;
        float v=sqrt(s.y);
        float filament=step(.616,s.z);
        if(filament>.5)phi=floor(phi*8.)/8.;
        vec3 p=bellPoint(phi,mix(v,1.,filament),pulse);
        if(filament>.5){
          float trail=s.y*(2.41+1.26*fract(s.x*63.));
          p.y-=trail;
          p.xz*=.91-.16*s.y+.109*cos(4.*s.y-time*.32);
          p.xz+=s.y*vec2(.29*sin(phase+.33*time+4.89*s.y)+.5*s.y,.18*cos(phase+7.34*s.y-time*.6));
          p.xz+=.176*s.y*sin(1.74*time+phase-4.62*s.y);
        }
        // Swell in the water column. Fine grains leave the fringe first,
        // before the ribs and crown join the current.
        float free=smoothstep(.114+.171*rnd,.398+.081*s.y,tide+.046*filament);
        float rise=smoothstep(.19,.867,tide);
        float spin=phi*5.+time*(.153+.122*s.z)+free*3.12;
        float drift=sin(free*3.14159265);
        float twinkle=.5+.5*sin(43.*phi+s.z*38.+time*(.68+rnd));
        float depth=fract(s.z*9.913+phase);
        vec3 view=(modelViewMatrix*vec4(p,1.)).xyz;
        // Keep each particle on its own bell. As the eye turns upwards,
        // fine luminous plankton peel off the rim in loose rising eddies.
        float grain=fract(23.61*s.z+1.317*phase+6.37*s.y);
        float bokeh=smoothstep(.938,.998,grain);
        float swirl=spin+free*(1.83+.26*depth);
        float width=(.47+.69*rnd+.94*abs(s.y-.5))*free;
        float buoyancy=(.53+5.81*depth*depth)*rise;
        float driftY=.161*sin(.72*time+phase+4.7*depth);
        vec3 eddy=vec3(width*(cos(swirl)+.42*sin(phi*4.+time*.42)),
              buoyancy+drift*driftY-.331*free, width*sin(swirl)+bokeh*1.245*free);
        view+=(mat3(modelViewMatrix)*eddy);
        float hue=fract(21.8*s.z+.17*phase);
        tint=mix(pigment,lip,v*.656+.279*filament);
        tint=mix(tint,vec3(.326,.796,1.),.65*free);
        vec3 star=stellarColor(hue);
        tint=mix(tint,mix(star,vec3(.191,.858,.946),.728),smoothstep(.143,.54,tide+.067*depth-.077*hue));
        blurSpot=bokeh*free;
        float spark=fract(s.z*376.82+s.y*92.71+phase*.056);
        float gleam=step(.947,spark);
        ray=step(.9941,spark);
        float bright=(.099+.473*twinkle*twinkle+.361*gleam);
        float shine=smoothstep(.007+.141*rnd,.241+.08*filament,tide);
        power=exposure*shine*bright*(1.-.34*s.y*filament)*(1.24+.46*free)*(1.-.56*rise);
        power*=mix(1.,.719+.391*twinkle+.572*gleam,free);
        float blur=gleam*(.768+1.778*twinkle)+ray*5.13+blurSpot*7.7;
        gl_PointSize=clamp((1.36+1.751*rnd*rnd+blur)*scale*(8.1/max(1.,-view.z)),1.171,25.);
        gl_Position=projectionMatrix*vec4(view,1.);
      }`,
      fragmentShader: `
      varying vec3 tint;
      varying float power,ray,blurSpot;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=dot(p,p);
        float spark=exp(-53.*abs(p.x*p.y)-3.6*sqrt(r));
        float core=exp(-4.97*r)+.158*exp(-2.41*r);
        float beam=mix(core+.781*ray*spark,.163*exp(-4.*r),sqrt(blurSpot));
        gl_FragColor=vec4(tint,power*beam);
      }`,
    }),
  );
  points.renderOrder = 6;
  points.frustumCulled = false;
  points.onBeforeRender = (renderer) => {
    const { width, height } = renderer.domElement;
    scale.value = T.MathUtils.clamp(Math.min(height, width * 1.48) / 853, 0.794, 1.751);
  };
  return {
    points,
    illuminate(drift: number, strength: number) {
      tide.value = drift;
      exposure.value = strength;
      points.visible = drift > 0.002 && strength > 0.001;
    },
  };
}
