// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { createEnsemble, disposeScene, type SceneView } from '../scene';
import { canopy } from '../woodland/canopy';
import { trailSide } from '../woodland/path';

// A folded leaf catches the light. Its spine is an actual hinge and
// the two illuminated halves open a little more when the reader approaches.
function folio(parent: T.Group) {
  const anchor = new T.Group();
  parent.add(anchor);
  const seed = { value: 0 },
    light = { value: 0 };
  const leaves: T.Mesh[] = [];
  const uniforms = { seed, light };
  for (const sign of [-1, 1]) {
    const shape = new T.PlaneGeometry(0.472, 0.643, 25, 18);
    const p = shape.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.236,
        v = p.getY(i);
      p.setXYZ(i, sign * u, v + 0.076 * Math.sin(5.07 * u), 0.038 * Math.sin(8 * u) - 0.144 * u * v);
    }
    const paper = new T.Mesh(
      shape,
      new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: { ...uniforms, signPage: { value: sign } },
        vertexShader: `uniform float light,signPage;varying vec2 q;void main(){
        q=uv;
        float unfold=smoothstep(.13,.818,light);
        vec3 leaf=position;
        float taper=pow(max(0.,sin(3.1415926*uv.y)),.701);
        leaf.x*=.662*taper;
        leaf.y=(uv.y-.5)*.96;
        leaf.z+=.093*taper+.086*uv.x*uv.x;
        vec3 page=position;
        // A dog-ear catches the sun. Keep the fold on the outer corner.
        float fold=max(0.,dot(uv-1.,vec2(.734,1.))+.286)*max(signPage,0.);
        page.z+=.108*fold;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(mix(leaf,page,unfold),1.);
     }`,
        fragmentShader: `varying vec2 q;uniform float seed,light,signPage;
     // The specimen in the book has the same veins, hue and asymmetry
     // as the leaf the visitor followed under the canopy.
     vec3 blade(vec2 uv,float fiber){
       float vein=abs(fract(uv.y*10.1-.849*uv.x+.136*uv.x*uv.x)-.5);
       vec3 c=mix(vec3(.872,.169,.034),vec3(1.45,.966,.193),.62*uv.y+.32*abs(uv.x-.5)+.17*cos(seed*3.74));
       if(mod(seed,3.)>1.5)c=mix(c,vec3(.57,.84,.096),.521);
       c*=.883+.197*fiber;
       return c+vec3(.363,.289,.175)*(exp(-uv.x*34.)+exp(-vein*39.)*(1.-uv.x));
     }
     void main(){
       float edge=min(min(q.x,1.-q.x),min(q.y,1.-q.y));
       float trim=1.-smoothstep(.014,.023,edge);
       float inner=1.-smoothstep(.002,.006,abs(edge-.057));
       vec2 p=vec2(.5+signPage*q.x*.5,q.y);
       float fiber=fract(49.92931*fract(dot(floor(q*vec2(416.,571.)),vec2(.06711,.005837))));
       vec3 autumn=blade(q,fiber);
       vec3 dye=mix(vec3(.388,.167,.047),vec3(.967,.796,.509),.188+.641*smoothstep(.0,.336,q.x));
       dye*=.912+.125*fiber;
       vec3 gold=vec3(.846,.472,.131);
       vec3 ink=mix(vec3(.092,.04,.018),vec3(.012,.059,.071),.5+.5*sin(seed*3.716));
       float sun=length((p-vec2(.665+.07*cos(seed),.677))*vec2(1.376,1.));
       dye=mix(dye,vec3(.886,.287,.061),1.-smoothstep(.101,.109,sun));
       for(int i=0;i<5;i++){
         float a=float(i);
         float y=.58-.079*a+.079*sin(8.74*p.x+.66*seed+2.51*a)+.024*cos(21.46*p.x+a*3.51)+.013*sin(54.*p.x+a*6.493);
         float roll=smoothstep(.016,.082,edge)*(1.-smoothstep(y-.019,y+.012,p.y+.028*fiber));
         dye=mix(dye,mix(vec3(.418,.327,.186),ink,.225*a),roll*.972);
         dye+=.37*gold*exp(-abs(p.y-y)*201.)*step(.067,edge);
       }
       float distanceToBottom=smoothstep(.173,.497,p.y);
       dye=mix(dye,ink,inner*.643);
       dye+=.296*gold*(1.-smoothstep(.01,.17,q.x));
       if(mod(seed,4.)>1.5){
          float line=.439+.031*sin(21.*p.x+seed)+.047*sin(p.x*11.+3.);
          float crest=fract((line-p.y)*11.99+.087*sin(p.y*46.));
          float sea=1.-smoothstep(.0,.007,p.y-line);
          vec3 wave=mix(vec3(.013,.156,.168),vec3(.29,.469,.383),p.y);
          dye=mix(dye,wave+gold*(1.-smoothstep(.08,.15,crest))*.517,sea*smoothstep(.053,.081,edge));
       }
       if(signPage<0.){
         vec2 a=vec2((q.x-.536)*.734,q.y-.521);
         float angle=.447+.18*sin(seed*2.31);
         a=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*a;
         float h=a.y/.584+.5;
         float mid=a.x+.012*sin(5.6*h);
         float rib=abs(mid);
         float width=.151*pow(max(0.,sin(clamp(h,0.,1.)*3.141593)),.701);
         float contour=rib-width*(1.+.047*sin(63.45*h)+.047*sign(mid));
         float side=clamp(rib/max(.002,width),0.,1.);
         float leaf=max(contour,max(-h,h-1.));
         float stem=max(rib-.006,max(-h-.132,h-.98));
         float mask=1.-smoothstep(-.003,.004,min(leaf,stem));
         dye*=1.-.54*exp(-abs(min(leaf,stem)) * 34.)*(.6+.4*step(.0,mid));
         vec3 pressed=blade(vec2(side,clamp(h,0.,1.)),fiber);
         pressed*=.91+.064*sign(mid)-.19*side*side;
         pressed=mix(pressed,gold*.72,.81*(1.-smoothstep(.001,.007,rib)));
         dye=mix(dye,pressed,mask);
       }else{
         vec2 corner=(1.-q)*vec2(.734,1.);
         float crease=corner.x+corner.y-.143;
         if(crease<.0&&light>.786)discard;
         float turned=.143-max(corner.x,corner.y);
         dye*=1.-.37*exp(-abs(turned+.003)*71.)*smoothstep(.14,.18,corner.x+corner.y);
         dye=mix(dye,vec3(.981,.83,.563)*(.89+.125*fiber+.723*crease),smoothstep(-.006,.002,turned));
         if(crease<.008)dye=mix(ink,dye,.217);
       }
       gl_FragColor=vec4(mix(autumn,mix(dye,ink,trim*.74)*(.953+.09*light+.073*distanceToBottom),smoothstep(.14,.77,light)),1.);
     }`,
      }),
    );
    anchor.add(paper);
    leaves.push(paper);
  }
  const bookmark = new T.Shape();
  bookmark.moveTo(-0.019, 0);
  bookmark.lineTo(-0.019, -0.193);
  bookmark.lineTo(0, -0.161);
  bookmark.lineTo(0.019, -0.193);
  bookmark.lineTo(0.019, 0);
  const ribbon = new T.Mesh(
    new T.ShapeGeometry(bookmark),
    new T.MeshBasicMaterial({ color: 0xb64c23, side: T.DoubleSide }),
  );
  ribbon.position.set(0, -0.302, -0.006);
  anchor.add(ribbon);
  const aura = new T.Mesh(
    new T.PlaneGeometry(2.769, 2.769),
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec2 st;void main(){st=uv;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);p.z-=.412*length(modelMatrix[0].xyz);p.xy+=position.xy*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec2 st;uniform float light;void main(){
     float d=length(st-.5);
     gl_FragColor=vec4(1.,.586,.097,(.233+.211*light)*exp(-24.*d*d));
   }`,
    }),
  );
  anchor.add(aura);
  return { anchor, leaves, ribbon, seed, light };
}
export default function createScene(): SceneView {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(48, 1, 0.035, 155);
  const time = { value: 0 },
    wind = { value: 0 },
    light = { time, wind };
  canopy(scene, light);
  trailSide(scene, light);
  const notes = createEnsemble(scene, camera, 5, folio, false);
  return {
    scene,
    camera,
    targets: notes.targets,
    press() {
      wind.value = 1;
    },
    update(f) {
      time.value = f.time;
      wind.value = f.reduced ? 0 : Math.max(0, wind.value - f.dt * 0.338);
      const aspect = camera.aspect,
        small = aspect < 0.93;
      const glide = f.crossing === 'grove' ? T.MathUtils.smootherstep(f.enter, 0, 0.967) : 0;
      const z = 10.571 - 6.391 * f.walk;
      const lean = 0.126 * Math.sin(f.walk * 5.8) + 0.42 * f.pan;
      const y = 1.568 + 0.134 * Math.cos(f.walk * 4.67) + f.tilt * 0.186;
      camera.position.set(lean, y, z);
      camera.lookAt(lean * 0.47 + 0.064 * f.pan, y + 0.561 + f.tilt * 0.089, z - 13);
      notes.frame(
        f,
        (leaf, m) => {
          const j = m.slot;
          const t = f.time + 0.761 * m.ordinal;
          const n = m.count;
          const offset = n === 1 ? 0 : j / (n - 1) - 0.5;
          const phase = j % 2 === 0 ? -1 : 1;
          const s = small ? 1 : 0.901;
          const xSpan = n === 1 ? 0.08 : offset * (n > 2 ? 1.135 : 0.813);
          const height = n === 1 ? -0.021 : phase * (small ? 0.119 : 0.081) + 0.041 * Math.sin(j * 2.7);
          const k = m.layout(
            xSpan,
            height,
            0.71 + 0.166 * Math.cos(j * 2.8),
            Math.max(0.512, (n === 1 ? 0.866 : 0.678) - 0.027 * n),
          );
          const on = T.MathUtils.smoothstep(m.presence, 0, 1);
          const held = Math.min(1, m.hover * 0.74 + m.focus);
          const d = 4.614 - 0.72 * f.walk + k.z;
          leaf.anchor.position.set(
            lean * (1 - d / 23.71) +
              k.x * Math.min(1.58, aspect) * d * 0.445 +
              0.073 * Math.cos(t * 0.819) +
              (j % 2 ? 1 : -1) * glide * 2.71 +
              0.531 * m.direction * (1 - on),
            y + 0.221 + k.y * d * 0.888 + 0.079 * Math.sin(t * 0.636) + held * 0.131 + (1 - on) * 0.964,
            z - d + 0.111 * Math.cos(t * 0.496) + 0.23 * m.hover,
          );
          const size =
            k.w *
            (1 - 0.992 * T.MathUtils.smootherstep(glide, 0.313, 0.761)) *
            (1 - 0.213 * (1 - m.focus)) *
            on *
            T.MathUtils.clamp(aspect * 1.531, 0.512, 1.0) *
            s *
            (1 - 0.148 * f.walk + 0.14 * m.hover);
          leaf.seed.value = m.ordinal;
          leaf.light.value = held;
          leaf.ribbon.visible = held > 0.287;
          leaf.ribbon.scale.y = T.MathUtils.smoothstep(held, 0.287, 0.786);
          leaf.anchor.rotation.set(
            -0.485 + 0.176 * Math.cos(t * 0.83) + 0.429 * m.focus,
            0.29 * Math.sin(0.713 * t),
            (0.316 * Math.sin(t * 0.85) + wind.value * 0.197 + 0.33 * Math.cos(m.ordinal * 3.86)) *
              (1 - 0.896 * m.focus),
          );
          leaf.anchor.scale.setScalar(Math.max(0.0001, size));
          const fold = 0.437 + 0.241 * Math.sin(t * 1.617) - 0.177 * held;
          leaf.leaves[0].rotation.y = fold;
          leaf.leaves[1].rotation.y = -fold;
          leaf.ribbon.rotation.z = 0.21 * Math.cos(t) + wind.value * 0.441;
          return 0.422 * size;
        },
        (goal, pos, a) => {
          goal.aim.copy(pos);
          const d = a.anchor.scale.x * Math.max(2.56, 1.914 / aspect);
          goal.eye.set(pos.x + 0.09 * d, pos.y + 0.11 * d, pos.z + d);
        },
      );
      if (glide) {
        camera.translateZ(glide * (2.292 - 10.247 * T.MathUtils.smoothstep(f.walk, 0.12, 0.914)));
        camera.rotateX(-0.112 * glide);
      } else if (f.enter > 0) camera.translateZ(1.31 * f.enter);
    },
    dispose() {
      disposeScene(scene);
    },
  };
}
