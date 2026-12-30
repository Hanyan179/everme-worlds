// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import type { MotionFrame } from '../scene';
import { traveller } from './traveller';
import { seawall, viaduct, electricCar } from './station';
import { reflection, jettyWalker } from './details';

const sketch = `
uniform sampler2D land,rail,car,eye,reader,walker;
uniform float t,walk,aspect,touch;
uniform vec2 glance;
varying vec2 at;
const vec3 paper=vec3(1.,.98,.922),dark=vec3(.052,.079,.101),rust=vec3(.805,.185,.129);
float hash(vec2 p){
 vec3 a=fract(p.xyx*vec3(.1031,.113,.131));
 a+=dot(a,a.yzx+33.3);
 return fract((a.x+a.y)*a.z);
}
float bell(float n){return exp(-n*n);}
vec4 plate(sampler2D image,vec2 p){
 if(min(p.x,p.y)<.0||max(p.x,p.y)>1.)return vec4(0.);
 return texture2D(image,vec2(p.x,1.-p.y));
}
vec3 over(vec3 c,vec4 drawing){return mix(c,drawing.rgb,drawing.a);}
float halfTone(vec2 p,float width){
  vec2 r=mat2(.707,.707,-.707,.707)*p;
  return 1.-smoothstep(width-.081,width+.081,length(fract(r)-.5));
}
float paperLine(float value,float width){
 float edge=max(fwidth(value),.00074);
 return 1.-smoothstep(width-edge,width+edge,abs(value));
}

// One coast in both chapters. Wheels stay on the inclined rail while
// the sea moves more slowly. A pole passes the traveller, very close.
vec3 trainPage(vec2 p,float turn){
 vec2 coast=p+vec2(.011*walk+.009*glance.x,.011*glance.y);
 vec2 horizon=coast;
 float wake=smoothstep(.511,.568,horizon.y);
 horizon.x+=.0014*sin(116.3*horizon.y+t*.87)*wake;
 vec3 c=over(paper,plate(land,horizon));
 float wind=.08*sin(.222*t)+.012*touch;
 vec2 track=coast;
 track.x+=.021*glance.x+.031*walk;
 float dist=track.y-(.652-.1495*track.x);
 float balance=1.-.437*track.x;
 float y=.913+dist/(balance*.316);
 float journey=1.02*smoothstep(.0,.63,walk)+.172*smoothstep(.751,1.,walk);
 float engine=mix(.261-.572*journey,.61-.478*smoothstep(.688,1.,walk),turn)-.108*wind;
 float x=(track.x-engine)/(.844*balance);
 vec4 coaches=plate(car,vec2(x,y));
 c=over(c,coaches);
 c=over(c,plate(rail,track));
 float pole=track.x-.191+.339*journey+.041*glance.x;
 float near=paperLine(pole+.047*(p.y-.337),.0071);
 near+=paperLine(p.y+.209*track.x-.154,.0014);
 near+=paperLine(p.y+.073*track.x-.233,.0011);
 c=mix(c,dark,.894*min(1.,near));
 // Printed plumes above the rails pass under moving, tapered pen marks.
 float stripe=p.y+.132*p.x;
 float seed=hash(vec2(floor(stripe*392.),18.4));
 float flick=fract(.71*p.x+1.53*seed+t*.111+walk*.521);
 float whiteLine=step(.891,seed)*smoothstep(.78,.926,flick)*(1.-smoothstep(.937,.998,flick));
 return mix(c,paper,.67*whiteLine);
}
vec3 ribbon(vec3 c,vec2 p){
 float reach=p.x-.713;
 if(reach<0.)return c;
 float wave=reach*17.-t*2.461+walk*4.16;
 float lift=(.06+.17*touch)*reach+.027*sin(wave)*min(1.,reach*4.2);
 float y=p.y-.599+lift+.094*reach;
 float width=.056-.02*reach+.017*cos(wave*.873);
 float hem=abs(y)-width;
 float upper=abs(y+.063+.042*cos(12.*reach-t*2.341))-.014;
 float edge=min(hem,upper);
 float shade=.823+.176*sin(wave-.167)+.079*step(y,.01);
 vec3 cloth=mix(rust*shade,dark,.9*paperLine(y+.024-.013*sin(11.*reach+t),.003));
 cloth=mix(cloth,paper,paperLine(hem+.011,.0016));
 cloth=mix(cloth,dark,smoothstep(-.006,-.001,edge));
 return mix(c,cloth,1.-smoothstep(.0,.003,edge));
}
vec3 portraitPanel(vec2 st,float narrow,float lean){
 float margin=mix(.137,.365,smoothstep(.49,1.11,aspect));
 vec2 p=(st-vec2(mix(.508,margin,narrow),mix(.048,.391,narrow)))*vec2(aspect,1.);
 float size=mix(1.038,.646,narrow);
 p/=size*vec2(.81554,1.);
 p=(p-.44)/(1.+.126*lean)+.44;
 p+=vec2(.014*glance.x+.0034*sin(.7*t),.007*glance.y+.003*sin(.81*t));
 vec3 c=paper;
 vec2 q=vec2(st.x*aspect,st.y);
 // The panel has its own vanishing point. All motion lines follow
 // that point, including those near the fold.
 vec2 vp=q-vec2(aspect*.614,.453);
 float a=atan(vp.y,vp.x);
 float pressure=hash(vec2(floor(a*72.),.772));
 float k=smoothstep(.176,.614,length(vp)+.273*pressure);
 float lines=smoothstep(.961,.999,abs(sin(177.*a+t*.161))) * k;
 c=mix(c,dark,.286*lines);
 float dotting=halfTone(gl_FragCoord.xy*.223,.256);
 c=mix(c,dark,clamp(.326*dotting*max(.0,.78-.89*st.y),.0,.41));
 c=mix(c,dark,smoothstep(.779,.807,st.y+.091*st.x));
 c=ribbon(c,p);
 vec4 portrait=plate(reader,p);
 c=over(c,portrait);
 float hair=step(.416,p.x)*step(p.x,1.12);
 for(int i=0;i<6;i++){
   float n=float(i);
   float u=p.x-.67;
   float air=p.y-(.197+.026*n)+(.143+.061*sin(t*1.921+n))*u+.017*sin(u*16.-t*1.026+n*2.17);
   float strand=paperLine(air,.0019)*smoothstep(.017,.182,u)*(1.-smoothstep(.221,.383+.148*sin(n),u));
   c=mix(c,dark,hair*strand);
 }
 // An eyelid closes and opens independently of the paper movement.
 float blink=1.-smoothstep(.021,.107,abs(mod(t+4.72,5.921)-2.94));
 vec2 lid=(p-vec2(.276,.386))*vec2(14.72,31.4);
 float cover=(1.-smoothstep(.62,.932,length(lid)))*blink;
 c=mix(c,mix(paper,dark,paperLine(lid.y-.23+.156*lid.x*lid.x,.092)),cover);
 return c;
}
vec3 firstPage(vec2 st,float slim){
 float close=smoothstep(.131,.492,walk);

 float column=st.x-mix(.526,1.249,slim)+(.111+.041*close)*(st.y-.5);
 float bottom=mix(.664,.341,slim)-(.13-.067*slim)*(st.x-.27)-close*(.24-.176*slim);
 float eyeTop=st.y-bottom;
 float eyeEnd=mix(1.38,.469,slim)+.092*(.5-st.x)+.073*close*slim;
 float edge=min(-column,eyeEnd-st.y);
 float gutter=.012+.003*slim;
 float span=min(mix(1.173,2.274,slim),mix(2.429,1.501,slim)/aspect);
 vec2 q=st*vec2(aspect/1.68,1.)*span+vec2(.022,.014);
 q=(q-.407)/(1.+.27*close)+.407+vec2(.021*close,-.029*close);
 vec3 c=portraitPanel(st,slim,close);
 if(edge>-.002){
    vec2 detail=vec2(st.x/mix(.682,1.271,slim)+.043,
      (st.y-bottom)*mix(2.467,4.34,slim)+.14);
    detail=(detail-vec2(.341,.473))/(1.+1.136*close)+vec2(.341,.473);
    detail.x+=.043*glance.x-.038*close;
    detail.y+=.018*glance.y-.067*close;
    vec3 lower=over(dark,plate(eye,detail));
    vec3 view=trainPage(q,.0);
    c=mix(view,lower,smoothstep(.0,.002,eyeTop));
    c=mix(c,dark,paperLine(eyeTop,gutter+.0061));
    c=mix(c,paper,paperLine(eyeTop,gutter));
 }
 float line=abs(edge);
 c=mix(c,dark,paperLine(line,gutter+.0054));
 return mix(c,paper,paperLine(line,gutter));
}
vec3 secondPage(vec2 st,float slim){
 float scale=min(.943,.843*1.68/aspect);
 vec2 q=(st-vec2(.341,.312))*vec2(aspect/1.68,1.)*scale+vec2(.358,.316);
 vec3 c=trainPage(q,1.);
 // On the last page the viewpoint is on the path above the tracks.
 float x=st.x*aspect;
 float y=st.y+.183*st.x;
 float bank=smoothstep(.951,1.026,y-.027*sin(14.279*x)-.018*sin(48.14*x));
 c=mix(c,dark,bank);
 vec2 origin=mix(vec2(.498,.23),vec2(mix(.081,.386,smoothstep(.484,1.104,aspect)),.41),slim);
 vec2 back=(st-origin)*vec2(aspect*1.1425,1.)/mix(.889,.611,slim);
 back.x+=glance.x*.011;
 return over(c,plate(walker,back));
}
void main(){
 vec2 uv=at;
 // Choose a layout before drawing the gutters. Blending these two
 // geometries would put the diagonal across the face on a square screen.
 float slim=1.-step(1.104,aspect);
 float turn=smoothstep(.564,.931,walk);
 float fold=1.371-1.68*turn-uv.x-.181*uv.y+.034*uv.y*uv.y;
 vec3 c;
 if(fold<.0)c=secondPage(uv,slim)*(1.-.241*exp(fold*19.4));
 else {
   c=firstPage(uv,slim);
   float width=.141*sin(3.141593*turn);
   if(fold<width){
     float v=fold/max(.001,width);
     c=mix(paper,dark,.091+.28*v*v);
     c+=.126*bell((v-.31)*5.);
     c=mix(c,dark,.663*paperLine(fold,.00216));
   }
 }
 float fibre=hash(gl_FragCoord.xy);
 c+=.046*(fibre-.53);
 gl_FragColor=vec4(c,1.);
}`;

export function panels(scene: T.Scene, camera: T.PerspectiveCamera) {
  const plates = {
    land: { value: seawall() },
    rail: { value: viaduct() },
    car: { value: electricCar() },
    reader: { value: traveller() },
    walker: { value: jettyWalker() },
    eye: { value: reflection() },
  };
  const uniforms = {
    ...plates,
    t: { value: 0 },
    walk: { value: 0 },
    touch: { value: 0 },
    aspect: { value: 1 },
    glance: { value: new T.Vector2() },
  };
  const page = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: `varying vec2 at;void main(){at=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,.996,1.);}`,
      fragmentShader: sketch,
    }),
  );
  page.renderOrder = -29;
  page.frustumCulled = false;
  page.material.addEventListener('dispose', () => Object.values(plates).forEach((p) => p.value.dispose()));
  scene.add(page);
  return (f: MotionFrame, gust: number) => {
    uniforms.t.value = f.reduced ? 1.281 : f.time;
    uniforms.walk.value = f.walk;
    uniforms.touch.value = gust;
    uniforms.aspect.value = camera.aspect;
    uniforms.glance.value.set(f.pan, f.tilt);
  };
}
