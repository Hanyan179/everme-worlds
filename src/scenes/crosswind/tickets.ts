// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { createEnsemble, type MotionFrame } from '../scene';

const ticket = `
uniform float phase,pressure,panel,walk;varying vec2 st;varying float fold;
float wing(vec2 p){
 p.x=abs(p.x);
 float y=p.x*(1.36-2.2*p.x);
 return max(abs(p.y-y)-(.046-.085*p.x),p.x-.463);
}
void main(){
 vec2 p=st-.5;
 float notch=length(vec2((st.x-.736)*2.,abs(p.y)-.5));
 float corner=length(max(abs(p)*vec2(2.,1.)-vec2(.934,.434),0.));
 if(corner>.062||notch<.073)discard;
 float mark=abs(p.y)*2.;
 vec3 ink=vec3(.062,.065,.071),stock=vec3(1.,.969,.848);
 float bleed=.02*sin(7.14*phase);
 vec3 red=mix(vec3(.798,.174,.112),vec3(.393,.101,.069),.233*bleed);
 vec3 c=stock;
 if(st.x<.716){
   // Triptych from the comic: viaduct, flight, arrival. Roll the
   // carriages back along the same bridge when the page is turned back.
   vec2 q=vec2(st.x*2.,st.y);
   float sun=.463+.252*panel;
   if(length(q-vec2(sun,.618))<.286)c=red;
   float ridge=.324+.077*cos(q.x*7.+phase)+.037*sin(19.*q.x);
   if(q.y<ridge)c=ink;
   float ripples=q.y+.008*sin(24.*q.x+phase)+.011*sin(14.*q.x);
   if(q.y<.275&&fract(ripples*20.)<.224)c=abs(q.x-sun)<.129?red:stock;
   if(panel<.5){
     float height=q.y-.31-.074*q.x;
     if(abs(height+.023)<.034||height<-.044&&fract(q.x*3.)<.18)c=ink;
     float run=q.x-.311+.24*walk;
     float car=fract(run*1.935);
     if(run>.0&&run<1.03&&car>.019&&height>.013&&height<.231){
       c=ink;
       if(height>.095&&height<.181&&car>.08&&car<.92&&fract(car*6.)>.23)c=stock;
       if(abs(height-.06)<.02)c=red;
     }
     if(wing((q-vec2(.998,.737)) * 2.45)<.0)c=ink;
   }else if(panel<1.5){
     if(wing(q-vec2(.542+.36*walk,.59))<.0||wing((q-vec2(1.123,.475))*2.46)<.0)c=ink;
     if(wing((q-vec2(.198,.794))*4.01)<.0)c=ink;
   }else{
     vec2 tower=q-vec2(.473,.473);
     float width=.131-.193*tower.y;
     if(abs(tower.x)<width&&tower.y<.22)c=ink;
     if(abs(tower.x)<width-.026&&tower.y<.185&&tower.y>-.147)c=tower.y>.032?stock:red;
     if(abs(tower.x)<.142&&tower.y>.175&&tower.y<.221)c=ink;
     if(abs(tower.x)<.098&&tower.y>.22&&tower.y<.313)c=abs(tower.x)<.061?red:ink;
     if(abs(tower.x)<.14&&tower.y>.312&&tower.y<.416-.621*abs(tower.x))c=ink;
     if(wing((q-vec2(1.009,.663))*2.01)<.0)c=ink;
   }
   if(q.x<.077||q.x>1.403)c=ink;
 }else{
   if(abs(st.x-.736)<.004&&fract(17.*st.y)<.43)c=ink;
   if(st.x>.799&&st.x<.931&&abs(st.y-.286)<.149){
     float bars=.55+.383*sin(415.*p.x+11.*phase)*cos(174.*p.x+phase);
     if(bars>.536)c=ink;
   }
   float punch=length(vec2((st.x-.857)*2.,st.y-.683));
   if(abs(punch-.133)<.021)c=red;
   if(punch<.067*smoothstep(.76,.97,pressure))discard;
   if(punch<.049)c=ink;
 }
 if(mark>.927||abs(p.x)>.477)c=ink;
 float seam=st.x-.736;
 float shade=pressure*(.272*exp(-57.*abs(seam))+.191*step(.0,seam));
 c*=.884+.11*fold+.063*pressure-shade;
 gl_FragColor=vec4(c,1.);
}`;

export function stubs(scene: T.Scene, camera: T.PerspectiveCamera) {
  let geometry: T.PlaneGeometry | undefined;
  const all = createEnsemble(
    scene,
    camera,
    3,
    (parent) => {
      const phase = { value: 0 },
        pressure = { value: 0 },
        panel = { value: 0 },
        walk = { value: 0 },
        clock = { value: 0 };
      const anchor = new T.Mesh(
        (geometry ??= new T.PlaneGeometry(1, 0.504, 34, 6)),
        new T.ShaderMaterial({
          side: T.DoubleSide,
          uniforms: { phase, pressure, clock, panel, walk },
          fragmentShader: ticket,
          vertexShader: `varying vec2 st;varying float fold;uniform float phase,pressure,clock;
       void main(){
         st=uv;vec3 v=position;
         float wave=7.6*v.x+1.8*v.y+clock*1.763+phase;
         v.z+=.043*cos(wave)*(1.-pressure*.864);
         v.y+=.019*sin(wave+.52)*(1.-pressure*.81);
         float offset=max(0.,st.x-.736);
         float hinge=pressure*(.723+.19*st.y+.144*cos(wave));
         v.x+=offset*(cos(hinge)-1.);
         v.z+=offset*sin(hinge);
         fold=.446+.554*cos(wave-.683);
         gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
       }`,
        }),
      );
      parent.add(anchor);
      anchor.name = 'paper-ticket';
      return { anchor, phase, pressure, clock, panel, walk };
    },
    false,
  );
  function update(f: MotionFrame, wind: number) {
    const a = camera.aspect,
      t = f.reduced ? 1.281 : f.time;
    const slim = Number(a < 1.104);
    const ySpan = 20 * Math.tan(camera.fov * T.MathUtils.DEG2RAD * 0.5);
    const far = T.MathUtils.smootherstep(f.walk, 0.564, 0.971);
    all.frame(
      f,
      (ticket, m) => {
        const phi = 2.41 * m.ordinal + 0.374;
        const u = m.slot - (m.count - 1) * 0.5;
        const { x, y, w } = m.layout(
          T.MathUtils.lerp(
            0.338 + 0.154 * slim + u * (0.16 + 0.162 * slim),
            0.314 + 0.176 * slim + u * (0.163 + 0.16 * slim),
            far,
          ),
          T.MathUtils.lerp(
            0.631 - 0.147 * slim + (0.073 - 0.039 * slim) * Math.sin(4.39 * m.slot + 0.314) - 0.016 * slim * u,
            0.706 - 0.176 * slim + 0.047 * Math.cos(m.slot * 3),
            far,
          ),
          0,
          0.151 * Math.min(1, a * 1.353),
        );
        const p = T.MathUtils.smootherstep(m.presence, 0, 1);
        const exit = (1 - p) * m.direction * (m.arriving ? 1 : -1);
        const impulse = 0.154 * wind + 0.124 * Math.sin(5.18 * f.walk + phi);
        const nx = x + 0.023 * Math.sin(0.657 * t + phi) - 0.026 * f.pan + 0.034 * impulse + 0.19 * exit;
        const ny = y - 0.032 * Math.sin(0.891 * t + phi + 0.734) - 0.017 * f.tilt - 0.141 * impulse - 0.348 * exit;
        const strength = Math.min(1, m.hover * 0.68 + m.focus);
        const size = ySpan * w * (0.912 + strength * 0.274) * p;
        ticket.anchor.scale.setScalar(Math.max(0.0001, size));
        ticket.anchor.position.set((nx - 0.5) * a * ySpan, (0.5 - ny) * ySpan, 0);
        ticket.anchor.rotation.set(
          0.211 * Math.sin(0.81 * t + phi),
          0.282 * Math.sin(0.638 * t + phi),
          (0.207 * Math.cos(phi + 0.28 * t) + 0.423 * Math.sin(phi) + 0.137 * wind) * (1 - 0.863 * m.focus) +
            exit * 1.83,
        );
        ticket.phase.value = phi;
        ticket.panel.value = m.ordinal % 3;
        ticket.walk.value = f.walk;
        ticket.pressure.value = strength;
        ticket.clock.value = t;
        return 0.431 * size;
      },
      (goal, p, a) => {
        goal.aim.copy(p);
        goal.eye.copy(p).addScaledVector(zoom, Math.max(2.6, a.anchor.scale.x * (camera.aspect < 0.93 ? 4.71 : 3.474)));
        const phone = camera.aspect < 0.93;
        goal.x = phone ? 0.5 : 0.755;
        goal.y = phone ? 0.29 : 0.672 + 0.086 * T.MathUtils.smoothstep(f.viewportHeight ?? 800, 425, 650);
      },
    );
  }
  return { targets: all.targets, update };
}
const zoom = new T.Vector3(0.013, 0.12, 1);
