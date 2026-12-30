// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { coastalSun } from './coastalLight';
import { GLSL_NOISE } from './climate';

// The seaward balcony and the doors reflect the same line of water.
// The cylinder at the upstairs corner turns the highlight in real space.
export function harborGlass(clock: T.IUniform<number>, day: T.IUniform<number>, sliding = false) {
  return new T.ShaderMaterial({
    uniforms: { clock, day },
    transparent: true,
    depthWrite: false,
    side: sliding ? T.FrontSide : T.DoubleSide,
    forceSinglePass: true,
    defines: sliding ? { SLIDING: 1 } : {},
    vertexShader: `
      varying vec3 P,N;varying vec2 pane;
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);
        P=w.xyz;N=normalize(mat3(modelMatrix)*normal);pane=uv;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:
      GLSL_NOISE +
      coastalSun +
      `
      varying vec3 P,N;varying vec2 pane;uniform float clock,day;
      void main(){
        vec3 eye=normalize(cameraPosition-P),n=normalize(N);
        vec3 r=reflect(-eye,n);
        float fresnel=pow(1.-clamp(abs(dot(n,eye)),0.,1.),3.59);
        float h=r.y+.048;
        float near=1.-smoothstep(.081,.52,abs(h));
        float facing=atan(r.x,r.z);
        vec2 sky=vec2(facing*3.3+.016*clock,h*13.1);
        float haze=evFbm2(sky*.719+.317*evNoise2(sky*.55+13.73));
        float cloud=smoothstep(.48,.613,haze+.063*evNoise2(sky*2.19));
        float sunset=smoothstep(.087,.311,day)*(1.-smoothstep(.363,.723,day));
        vec3 skyLight=mix(vec3(.024,.036,.091),vec3(.184,.406,.619),smoothstep(.067,.749,day));
        vec3 horizon=mix(vec3(.163,.217,.273),vec3(.661,.746,.789),day);
        vec3 glass=mix(skyLight,horizon,near*.84);
        glass=mix(glass,vec3(.941,.881,.617),.537*cloud*day);
        glass+=vec3(.466,.136,.018)*near*sunset;
        vec3 solar=gardenSun(day);
        float sweep=exp(-3.73*abs(facing+solar.x));
        float mist=exp(-18.2*abs(h));
        glass+=vec3(.528,.456,.291)*sweep*mist*(.051+.563*day);
        vec2 water=vec2(r.x,r.z)*(P.y+1.226)/max(.047,-r.y);
        float wave=evNoise2((P.xz+water)*vec2(.443,4.13)+clock*.51);
        vec3 sea=mix(vec3(.007,.037,.043),vec3(.143,.356,.424),.718*day+.194*wave);
        sea*=.68+.63*wave;
        glass=mix(sea,glass,smoothstep(-.093,.014,h));
        float rail=1.-smoothstep(.042,.053,abs(P.y-6.27));
        float reflectedSun=max(0.,dot(r,solar));
        float glint=pow(reflectedSun,144.)*smoothstep(-.054,.087,solar.y);
        float opposite=pow(max(.0,dot(r,normalize(vec3(-solar.x,.073+.35*day,1.)))),41.);
        glass+=vec3(1.73,.926,.432)*glint*(.583+.612*sunset);
        glass+=vec3(.582,.347,.221)*opposite*(.28+.73*sunset);
        float transmission=.066+.417*fresnel+.053*cloud*day+.039*glint+.083*rail;
        float toast=clamp(.286+.85*sunset,0.,1.);
        float reed=sin(1.83*P.x+.369*sin(P.y+.112*clock));
        float tide=exp(-abs(P.y-6.834)*2.)*(.628+.372*reed);
        float glimmer=exp(-abs(h-.031-.008*wave)*31.)*sunset;
        glass+=vec3(.542,.282,.134)*tide*toast+vec3(.391,.184,.079)*glimmer;
        transmission+=.056*tide+.08*glimmer;
        #ifdef SLIDING
          float part=fract(2.*pane.x);
          float edge=1.-smoothstep(.003,.0072,min(part,1.-part));
          float sill=1.-smoothstep(.005,.009,min(pane.y,1.-pane.y));
          float frame=max(edge,sill);
          float warm=exp(-abs(pane.y-.991)*12.31);
          glass+=vec3(.68,.236,.033)*warm;
          glass=mix(glass,vec3(.007,.012,.021),frame);
          glass+=vec3(.254,.119,.052)*exp(-abs(part-.0065)*469.);
          glass+=vec3(.163,.071,.03)*exp(-abs(part-.991)*262.)*sweep;
          // At eye level look through to the room. Let the moving
          // reflection remain at the sill, edge and grazing angles.
          glass*=mix(vec3(.312,.517,.773),vec3(.617,.736,.859),sweep);
          transmission+=.009+.931*frame+.086*warm;
        #endif
        gl_FragColor=vec4(glass,clamp(transmission,.051,.99));
      }`,
  });
}
