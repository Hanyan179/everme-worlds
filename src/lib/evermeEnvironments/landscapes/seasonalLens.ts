// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

/** The focus plane follows a point in the world, independent of the viewport.
 * Aperture is the radius at infinity as a fraction of the short edge. */
export function seasonalLens() {
  return { subject: new T.Vector3(), aperture: 0 };
}

const vertexShader = `
varying vec2 st;
void main() {
  st=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`;
const optics = `
varying vec2 st;
uniform sampler2D plate, distances;
uniform vec2 size;
uniform vec3 lens;
float defocus(vec2 at) {
  // 1/z is linear in a perspective depth buffer. Preserve the sign so
  // a bright, sharp petal cannot be picked up by the water behind it.
  float diopter=mix(lens.x,lens.y,texture2D(distances,at).x);
  return clamp(lens.z*(1.-diopter),-1.42*lens.z,lens.z);
}`;

/** A small, reusable gather pass for the close lenses. Keep the original
 * full-resolution depth for the bank, the grass and the next landscape. */
export function developLens(renderer: T.WebGLRenderer, geometry: T.PlaneGeometry, camera: T.Camera) {
  const buffer = () => new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const scatter = buffer();
  const outputs = [buffer(), buffer()];
  const distance = new T.Vector3();
  const uniforms = {
    plate: { value: null as T.Texture | null },
    distances: { value: null as T.Texture | null },
    blur: { value: scatter.texture },
    size: { value: new T.Vector2() },
    lens: { value: new T.Vector3() },
  };
  function pass(fragmentShader: string) {
    const scene = new T.Scene();
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: optics + fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    const screen = new T.Mesh(geometry, material);
    screen.frustumCulled = false;
    scene.add(screen);
    return { scene, material };
  }
  const gather = pass(`
    void main() {
      float coc=defocus(st);
      vec3 first=texture2D(plate,st).rgb;
      if(abs(coc)<.85){
        gl_FragColor=vec4(first,1.);
        return;
      }
      vec3 sum=first*first;
      float weights=1.;
      // Equal-area samples in the pupil. A fixed pattern prevents
      // swimming in the highlights when the camera comes to rest.
      vec2 ray=vec2(.878,.479);
      vec2 pitch=abs(coc)/size;
      for(int i=0;i<32;i++){
        ray=mat2(-.737369,.67549,-.67549,-.737369)*ray;
        float r=sqrt((float(i)+.5)/32.);
        vec2 p=st+ray*pitch*r;
        float d=defocus(p);
        float keep=smoothstep(-1.45,.65,abs(d)-abs(coc)*r);
        keep*=1.-smoothstep(.14,1.,-coc*d);
        vec3 tap=texture2D(plate,p).rgb;
        float sun=smoothstep(.71,1.,dot(tap,vec3(.32,.58,.1)));
        float w=keep*(1.+2.6*sun*sun);
        sum+=tap*tap*w;
        weights+=w;
      }
      gl_FragColor=vec4(sqrt(sum/weights),1.);
    }`);
  const develop = pass(`
    uniform sampler2D blur;
    void main() {
      float radius=abs(defocus(st));
      vec3 color=texture2D(plate,st).rgb;
      if(radius>.65){
        vec2 stepUV=vec2(1.1)/size*min(2.8,radius*.19);
        vec3 soft=texture2D(blur,st).rgb*2.;
        soft+=texture2D(blur,st+stepUV).rgb+texture2D(blur,st-stepUV).rgb;
        stepUV.y=-stepUV.y;
        soft+=texture2D(blur,st+stepUV).rgb+texture2D(blur,st-stepUV).rgb;
        color=mix(color,soft/6.,smoothstep(.65,3.1,radius));
      }
      vec2 q=st-.5;
      float iris=smoothstep(.0,10.,lens.z);
      color*=1.-.24*dot(q,q)*iris;
      gl_FragColor=vec4(color,1.);
    }`);
  return {
    views: [
      { scene: gather.scene, camera, target: scatter },
      { scene: develop.scene, camera, target: null },
    ],
    render(
      c: T.PerspectiveCamera,
      optical: ReturnType<typeof seasonalLens>,
      frame: T.WebGLRenderTarget,
      index: number,
    ) {
      const { width, height } = frame;
      const output = index < 0 ? null : outputs[index];
      scatter.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
      output?.setSize(width, height);
      const z = Math.max(c.near, -distance.copy(optical.subject).applyMatrix4(c.matrixWorldInverse).z);
      uniforms.lens.value.set(z / c.near, z / c.far, Math.min(26, optical.aperture * Math.min(width, height)));
      uniforms.size.value.set(width, height);
      uniforms.plate.value = frame.texture;
      uniforms.distances.value = frame.depthTexture;
      renderer.setRenderTarget(scatter);
      renderer.render(gather.scene, camera);
      renderer.setRenderTarget(output);
      renderer.render(develop.scene, camera);
      return output?.texture;
    },
    dispose() {
      gather.material.dispose();
      develop.material.dispose();
      scatter.dispose();
      for (const target of outputs) target.dispose();
    },
  };
}
