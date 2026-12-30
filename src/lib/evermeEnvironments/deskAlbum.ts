// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { drawCoastalPrint } from '../coastalPrint';
import type { RoomFurniture } from './roomGeometry';
import { contactShade } from './roomSurfaces';

// Local coordinates start at the binding. A turning cover carries the
// verso, so light, foreshortening and occlusion come from the same camera.
const paper = `
  varying vec2 st;
  uniform sampler2D view;
  uniform float side,turn;
  uniform vec3 windowRect;
  void main(){
    vec2 pos = vec2(side*.938*st.x, (st.y-.5)*1.251);
    vec2 q = (pos-vec2(windowRect.z,0.))/windowRect.xy;
    float trim = max(abs(q.x),abs(q.y))-.5;
    vec3 stock = vec3(.976,.932,.851), ink=vec3(.052,.076,.108);
    vec3 print=texture2D(view,q+.5).rgb;
    if(trim>0.){
      // A narrow edition uses the right-hand page. The opposite leaf
      // holds its colophon, a setting sun, and the same blue-black tide.
      vec2 p=st-vec2(.498,.563);
      p.y*=1.334;
      float dots = smoothstep(.241,.278,length(fract(p*76.)-.5));
      float rising=1.-smoothstep(.205,.209,length(p));
      vec3 field=mix(stock,vec3(.82,.196,.117),rising);
      if(p.y<-.024+.011*sin(22.*p.x) && p.y>-.177){
        float a=sin(155.*p.y+1.27*sin(14.*p.x)+cos(7.*p.x-18.*p.y));
        field=mix(ink,stock,smoothstep(.23,.47,a));
      }
      float title=1.-smoothstep(.0,.003,abs(p.y+.247)-.015);
      title*=step(abs(p.x),.114);
      field=mix(field,ink,title);
      field=mix(field,stock,.222*(1.-dots));
      print=mix(stock,field,1.-smoothstep(.231,.28,abs(p.x)));
      if(trim<.004) print=ink;
    }
    float spine=1.-.411*exp(-abs(pos.x)*43.);
    float shade=mix(.34,1.,smoothstep(.032,.922,turn));
    if(side>0.)shade=mix(.193,.993,smoothstep(.274,.543,turn+st.x*.333));
    vec3 light=mix(vec3(.68,.568,.421), vec3(1.,.904,.793), .23+.769*st.y);
    gl_FragColor=vec4(pow(print,vec3(2.36))*light*shade*spine,1.);
  }`;

export function deskAlbum(rig: RoomFurniture) {
  const book = new T.Group(),
    hinge = new T.Group();
  const canvas = document.createElement('canvas');
  drawCoastalPrint(canvas);
  const map = rig.own(new T.CanvasTexture(canvas));
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const wrapper = rig.own(
    new T.MeshStandardMaterial({ map, roughness: 0.67, emissive: 0x272527, emissiveIntensity: 0.39 }),
  );
  const linen = rig.finish(0x7e3323, 0.67),
    edge = rig.finish(0xeacba2, 0.73);
  book.position.set(0.674, 0.814, -1.129);
  book.rotation.y = -0.157;
  hinge.position.set(-0.47, 0.101, 0);
  book.add(hinge);
  rig.box([0, 0.011, 0], [0.962, 0.019, 1.282], linen, 0.009, book);
  rig.box([0, 0.057, 0], [0.94, 0.084, 1.26], edge, 0.018, book);
  rig.box([-0.469, 0.052, 0], [0.037, 0.098, 1.281], linen, 0.017, book);
  rig.box([0.47, 0.011, 0], [0.962, 0.019, 1.282], linen, 0.008, hinge);
  const print = rig.mesh(new T.PlaneGeometry(0.938, 1.263), wrapper, [0.475, 0.021, 0], hinge);
  print.rotation.x = -Math.PI / 2;
  const pad = contactShade(rig)(0, -0.003, 0, 1, 1.33, 0, book);
  const turn = { value: 0 },
    view = { value: null as T.Texture | null },
    windowRect = { value: new T.Vector3(1, 1, 0) };
  const paperGeometry = rig.own(new T.PlaneGeometry(0.938, 1.251));
  function printPage(side: number) {
    const surface = rig.own(
      new T.ShaderMaterial({
        uniforms: { view, turn, windowRect, side: { value: side } },
        side: side < 0 ? T.BackSide : T.FrontSide,
        vertexShader: `varying vec2 st;
        void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: paper,
      }),
    );
    const leaf = rig.mesh(
      paperGeometry,
      surface,
      [side < 0 ? 0.469 : -0.001, side < 0 ? 0.0003 : 0.101, 0],
      side < 0 ? hinge : book,
    );
    leaf.rotation.x = -Math.PI * 0.5;
    leaf.visible = false;
    leaf.castShadow = false;
    return leaf;
  }
  const recto = printPage(1),
    verso = printPage(-1);
  const center = new T.Vector3(),
    target = new T.Vector3();
  rig.group.add(book);
  const { smootherstep, lerp, degToRad } = T.MathUtils;
  function approach(t: number, eye: T.Vector3, aim: T.Vector3, camera: T.PerspectiveCamera) {
    // Move clear of the speaker before the board swings open.
    const slide = smootherstep(t, 0.156, 0.447);
    const fold = smootherstep(t, 0.347, 0.684);
    book.position.set(0.674 + 1.019 * slide, 0.814, -1.129 + 0.31 * slide);
    book.rotation.y = -0.157 * (1 - slide);
    hinge.rotation.z = fold * Math.PI;
    turn.value = fold;
    pad.scale.x = 1 + fold;
    pad.position.x = -fold * 0.47;
    recto.visible = verso.visible = fold > 0.0001;
    if (t <= 0) return;
    const { aspect } = camera;
    const single = aspect < 0.721;
    const width = Math.min(single ? 0.878 : 1.802, 1.174 * aspect);
    const height = width / aspect;
    const inset = single ? 0.469 : 0;
    windowRect.value.set(width, height, inset);
    const rise = smootherstep(t, 0, 0.352),
      dolly = smootherstep(t, 0.511, 0.849);
    const follow = smootherstep(t, 0.317, 0.676);
    const frame = single ? 1.128 : 2.268;
    const angle = 2 * Math.tan(degToRad(camera.fov) * 0.5);
    const distance = lerp(Math.max(1.736, frame / aspect) / angle, (height * 0.992) / angle, dolly);
    center.set((inset - 0.47) * follow, 0.101, 0);
    book.localToWorld(center);
    aim.lerp(center, smootherstep(t, 0, 0.339));
    target.copy(center);
    target.y += distance;
    // Keep the horizon stable as the viewing direction tends to vertical.
    target.z += lerp(0.603, 0.00026, smootherstep(t, 0.396, 0.812));
    eye.lerp(target, rise);
    eye.y += 0.291 * Math.sin(Math.PI * rise);
  }
  return { view, approach, print };
}
