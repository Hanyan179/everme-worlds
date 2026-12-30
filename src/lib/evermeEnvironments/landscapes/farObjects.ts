import type * as T from 'three';
import { distantLayer } from '@/scenes/distance';

// A far silhouette carries density, without competing with the selectable objects.
export function petalsBeyond(scene: T.Scene) {
  return distantLayer(
    scene,
    `
    float age=fract(s.y+time*(.024+.033*s.x));
    point=vec3((s.x-.5)*4.62+.59*sin(phase+age*8.),.12+3.56*(1.-age),-2.46-6.66*s.z-3.*age);
    tone=mix(vec3(1.,.726,.797),vec3(1.,.983,.871),s.z);
    light=.83*sin(age*3.14159);
    size=.061+.076*s.x;
  `,
    `
    float a=phase+time*.8;
    q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;
    alpha=1.-smoothstep(.53,.94,length(q*vec2(1.83,1.)));
  `,
  );
}

export function farButterflies(scene: T.Scene) {
  return distantLayer(
    scene,
    `
   float z=-13.-13.*s.z;
   float x=-7.+35.*s.x;
   point=vec3(x+.62*sin(time*.48+phase),1.62+4.1*s.y+.35*sin(time*.64+phase),z);
   tone=mix(vec3(1.,.803,.27),vec3(1.,.988,.894),s.z);
   light=.7;
   size=.116+.214*s.x;
  `,
    `
    float wing=abs(q.x)*(.5+.41*sin(phase+14.*time));
    vec2 lobe=vec2(abs(q.x)-.31,q.y+wing);
    alpha=exp(-7.7*dot(lobe,lobe));
  `,
  );
}

export function offshore(scene: T.Scene) {
  return distantLayer(
    scene,
    `
    float z=-48.-33.*s.z;
    point=vec3(-46.+55.*s.x+.93*sin(.076*time+phase),.55+s.y*.43,z);
    size=1.24+.97*s.y;
    tone=mix(vec3(.923,.72,.631),vec3(.981,.592,.251),walk);
    light=.506+.25*sin(.71*time+phase)+.26*walk;
  `,
    `
    float heel=.109*sin(.77*time+phase);
    float triangle=abs(q.x+heel*(q.y-.58))*1.86-(q.y+.618)*.58;
    float sail=(1.-smoothstep(-.08,.14,triangle))*step(-.62,q.y)*step(q.y,.58);
    float lamp=exp(-4.*r*r)+.67*exp(-54.*r*r);
    alpha=mix(sail,lamp,walk);
  `,
  );
}

export function snowPath(scene: T.Scene) {
  return distantLayer(
    scene,
    `
    float z=-21.-29.*s.y;
    float x=sin(z*.251)*3.16+sign(s.x-.5)*(5.+7.*s.z);
    point=vec3(x,-2.49+.79*sin(.3*z)+1.19*s.x,z);
    size=.51+.427*s.z;
    tone=mix(vec3(1.,.633,.256),vec3(.956,.933,.787),s.y);
    light=.57+.201*sin(time*.65+phase);
  `,
    `
    float halo=3.8-.34*sin(time*.65+phase);
    alpha=.48*exp(-halo*r*r)+exp(-39.*r*r);
  `,
  );
}

export function iceNotes(planet: T.Group) {
  return distantLayer(
    planet,
    `
    float r=.39+s.y*.432;
    float a=6.283*s.x-time*.043*(2./r);
    point=vec3(cos(a)*r,sin(a)*r,.007+.039*s.z);
    tone=mix(vec3(.576,.766,1.),vec3(1.,.874,.412),s.z);
    size=.098+.13*s.y;
    light=.38+.47*pow(.5+.5*cos(phase+time*1.113),4.);
  `,
    `
    float sparkle=cos(phase+time*1.113);
    alpha=.57*alpha+.72*exp(-(39.-8.*sparkle)*r*r);
  `,
  );
}

export function lightFlight(scene: T.Scene) {
  return distantLayer(
    scene,
    `
    float u=fract(s.x*.78+.17+.037*time);
    point=vec3(-7.+21.*u,-.9+6.83*s.y+2.41*u,-6.-9.*s.y);
    tone=mix(vec3(.399,.827,.991),vec3(.929,.97,1.),s.z);
    size=.27+.39*s.z;
    light=(.46+.22*sin(2.16*time+phase))*sin(u*3.14159);
  `,
    `
    float h=q.y+(.237+.057*cos(.63*time+phase))*q.x;
    float edge=abs(h)-.211*(q.x+.59);
    alpha=1.-smoothstep(-.043,.135,edge);
    alpha*=smoothstep(-.93,-.63,q.x)*(1.-smoothstep(.11,1.,q.x));
  `,
  );
}

export function distantLights(scene: T.Scene) {
  return distantLayer(
    scene,
    `
    float a=s.x*6.283-.114*time;
    float d=2.12+s.z*2.641;
    point=vec3(cos(a)*d,.32*cos(a)*d+sin(a)*(1.43+.7*s.y),-.36-2.*s.y);
    tone=mix(vec3(1.,.671,.354),vec3(.953,.824,.614),s.y);
    size=.076+.066*s.z;
    light=.537+.29*sin(phase+time*.57);
  `,
    `
    alpha=exp(-6.*r*r)+.31*exp(-32.*abs(q.y-.2*q.x)-2.*abs(q.x));
  `,
  );
}
