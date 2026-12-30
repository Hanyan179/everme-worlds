// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { air, type Light } from './sky';

const v = `
  varying vec3 world;
  varying vec2 local;
  varying float ridge;
  float river(float d){
    return -.155*d+6.1*sin(.087*d+2.)+3.3*sin(.181*d+1.02)+1.4*sin(.337*d-.5)+2.;
  }
  float channel(vec2 p){return p.x-river(18.-p.y);}
`;
const surface = `
  vec3 face(){
    vec3 a=normalize(cross(dFdx(world),dFdy(world)));
    return a*sign(a.y);
  }
`;

function slopes(scene: T.Scene, uniforms: Light, layer: number) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1, 856, 36),
    new T.ShaderMaterial({
      uniforms: { ...uniforms, layer: { value: layer } },
      side: T.DoubleSide,
      vertexShader:
        air +
        v +
        `
        uniform float layer;
        void main(){
          local=uv;
          float z=260.-layer*45.;
          float k=position.x*3.2;
          float a=layer*5.4;
          float b=.051*sin(k*6.3+a)+.025*sin(k*17.1-2.*a+1.3);
          float u=uv.y;
          float c=k-.106*(1.-u)*sin(9.*k+a);
          vec2 p=vec2(c*17.+34.,a-u*2.4);
          float rough=brush(p*1.06)+.226*brush(p*4.8)-.62;
          float h=-.026-.037*layer+.056*smoothstep(.0,.669,abs(k+.09))+.093*rough+b*.624;
          float trench=smoothstep(.051,.336,abs(k+.199));
          h=mix(-.065-.039*layer+.069*rough,h,trench);
          ridge=h;
          float dist=z*(.763+.237*u+.021*rough);
          world=vec3(k*dist,10.+z*(h*u-(1.-u)*.477),18.-dist);
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
      fragmentShader:
        air +
        v +
        surface +
        `
        uniform float layer;
        void main(){
          vec3 d=normalize(world-cameraPosition);
          vec3 base=face();
          float facing=dot(base,normalize(vec3(-.84,.56,-.38)));
          float glint=smoothstep(.09,.896,facing);
          float sunward=dawn(d,4.26);
          float band=brush(world.xz*.38+world.y*.036);
          float light=clamp(.071+.424*glint+.1*band,0.,1.);
          vec3 rock=mix(vec3(.194,.222,.368),vec3(.706,.506,.477),light);
          rock=mix(rock,vec3(.123,.264,.335),.542*smoothstep(.8,3.,layer));
          float hot=.17*glint*smoothstep(.0,.143,ridge)*smoothstep(.72,.995,local.y);
          rock=mix(rock,vec3(1.,.784,.598),hot+.138*sunward);
          float soft=1.-smoothstep(.763,.997,local.y-.091*band);
          vec3 haze=mix(vec3(.726,.6,.753),horizon(d),.15+sunward*.63);
          haze=mix(haze,vec3(.902,.695,.722),.391*soft);
          vec3 col=mix(rock,haze,clamp(.716-.149*layer+.57*soft,.0,.958));
          col+=vec3(.442,.206,.069)*sunward+vec3(.055,.026,.027)*(1.-band);
          vec3 cool=mix(vec3(.109,.363,.432),vec3(.725,.872,.929),soft+.384-.092*layer);
          col=mix(col,cool*vec3(.872,.947,1.)+.117*glint,noon*.81);
          gl_FragColor=vec4(col+powder(gl_FragCoord.xy)/228.,1.);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.name = 'ridge-' + layer;
  scene.add(mesh);
}

export function valley(scene: T.Scene, uniforms: Light) {
  for (let i = 0; i < 4; i++) slopes(scene, uniforms, i);
  const meadow = new T.Mesh(
    new T.PlaneGeometry(1, 1, 336, 170),
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader:
        air +
        v +
        `
        void main(){
          local=uv;
          float d=1.+139.*pow(position.y+.5,1.283);
          vec2 p=vec2(position.x*(39.+2.81*d),18.-d);
          float r=abs(channel(p));
          float land=brush(p*.095);
          float hills=1.42*land+.423*brush(p*.25);
          float run=smoothstep(4.,56.,r);
          float high=run*(3.8+6.1*land+2.48*sin(p.x*.279+.114*p.y));
          ridge=run+land*.83;
          world=vec3(p.x,-8.6-16.*smoothstep(107.,139.,d)+smoothstep(2.1,9.8,r)*(hills+high)*(1.-smoothstep(64.,99.,d)),p.y);
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
      fragmentShader:
        air +
        v +
        surface +
        `
        void main(){
          vec3 d=world-cameraPosition;
          float distanceToEye=length(d);
          d=normalize(d);
          vec2 p=world.xz;
          float h=brush(p*.34);
          float g=brush(p*2.);
          vec2 a=p+1.16*polar(p*.122)+.23*polar(p*1.25);
          float banks=channel(a);
          float width=1.54+.573*sin(p.y*.309)+.428*h;
          float r=abs(banks)-width;
          float back=pow(max(0.,dot(normalize(d.xz),normalize(sun.xz))),11.);
          vec2 w=mat2(.879,.478,-.478,.879)*a;
          w*=vec2(.342,.56);
          w.x+=.434*floor(w.y);
          vec2 grid=abs(fract(w)-.5);
          float lane=max(grid.x,grid.y);
          float parcel=n(floor(w)+7.2);
          vec3 crop=mix(vec3(.247,.372,.343),vec3(.677,.646,.311),parcel);
          crop=mix(crop,vec3(.969,.731,.378),smoothstep(.71,.91,parcel));
          crop+=.043*sin((w.x+w.y*step(.62,parcel))*44.)*(.35+.65*parcel);
          crop=mix(crop,vec3(.97,.696,.524),.41*smoothstep(.44,.498,lane));
          float tree=smoothstep(.593,.834,h*.66+g*.362+ridge*.31+.136*lane-.121);
          vec3 forest=mix(vec3(.056,.204,.25),vec3(.43,.499,.316),g);
          vec3 land=mix(crop,forest,max(tree,smoothstep(.5,.87,ridge)));
          float silver=smoothstep(-.31,.67,dot(face(),normalize(vec3(-.64,.5,-.66))));
          land*=.62+.52*silver+.15*(g-.5);
          land=mix(vec3(.063,.254,.286),land,smoothstep(.0,.49,r));
          vec3 water=mix(vec3(.196,.443,.624),vec3(.929,.74,.663),back*.864);
          float scatter=n(vec2(p.x*.861-wind*.123,p.y*9.+.6*sin(p.x*5.)));
          float sunway=exp(-16.*abs(d.x-sun.x-.087+.047*(g-.5)));
          water+=vec3(1.,.796,.386)*(.92*sunway*(.22+smoothstep(.492,.761,scatter))+.126*scatter);
          float antialias=.5*fwidth(r)+.029;
          vec3 col=mix(water,land,smoothstep(-antialias,antialias,r));
          float mist=smoothstep(41.,103.,distanceToEye+14.*h);
          float buff=brush(p*.081-vec2(.067*wind,0.));
          col*=.876+.299*smoothstep(.336,.623,buff);
          float low=1.-smoothstep(-17.3,-.8,world.y);
          vec3 veil=mix(vec3(.583,.511,.667),vec3(.934,.613,.56),.153+back*.395);
          veil=mix(veil,mix(vec3(.223,.436,.635),vec3(.701,.882,.971),back),noon);
          col=mix(col,veil,clamp(.069+.873*mist+.166*low*buff,.0,.927));
          col+=vec3(.096,.058,.043)*back*mist;
          float fog=max(smoothstep(.85,1.,local.y),smoothstep(64.,106.,18.-p.y+6.*buff));
          col=mix(col,mix(mix(vec3(.788,.616,.698),vec3(.984,.785,.715),back),vec3(.675,.862,.982),noon),fog);
          gl_FragColor=vec4(col+powder(gl_FragCoord.xy)/191.,1.-fog);
        }`,
    }),
  );
  meadow.name = 'summer-fields';
  meadow.frustumCulled = false;
  scene.add(meadow);
}
