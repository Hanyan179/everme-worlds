// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { air, type Light } from './sky';
import type { MotionFrame } from '../ensemble';

// The viewer and the lead gull share the descent. A projection of the
// actual cape sits behind the flock but ahead of the distant valley.
// Ordinary depth testing keeps the wing feathers in front of it.
export function cloudPass(scene: T.Scene, camera: T.PerspectiveCamera, light: Light) {
  const landscape = { value: null as T.Texture | null };
  const amount = { value: 0 };
  const mist = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: { ...light, landscape, amount },
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:
        air +
        `
      uniform sampler2D landscape;
      uniform float amount; uniform mat4 projectionMatrix;
      varying vec2 st;
      float dome(vec2 p,float x,float y,float w,float h){
        return (length((p-vec2(x,y))/vec2(w,h))-1.)*min(w,h);
      }
      // A view from below the lit shelf. Large lobes cast a violet
      // underside, fine curls scatter evening light at the rim.
      float formation(vec2 p){
        float k=dome(p,-.156,.039,.99,.268);
        k=min(k,dome(p,-.568,.22,.29,.257));
        k=min(k,dome(p,-.186,.268,.319,.359));
        k=min(k,dome(p,.205,.195,.268,.211));
        k=min(k,dome(p,.483,.144,.239,.19));
        k=min(k,dome(p,.721,.076,.212,.172));
        return k;
      }
      void main(){
        vec3 land=texture2D(landscape,st).rgb;
        if(amount>.696){gl_FragColor=vec4(land,1.);return;}
        float aspect=projectionMatrix[1][1]/projectionMatrix[0][0];
        float rise=smoothstep(.006,.541,amount);
        vec2 plane=(st-.5)*vec2(aspect,1.);
        vec2 p=plane*(1.455-.316*rise);
        p.y+=.948-2.011*rise;
        p.x+=.216-.473*rise+.084*cos(.211*wind);
        float windward=brush(p*4.91+vec2(4.32,-.053*wind));
        float bank=brush(p*10.17+1.078*windward);
        float puff=brush(p*26.617+.526*bank+vec2(.019*wind,.076*wind));
        float curl=brush(59.126*p+1.472*bank+2.4*puff);
        vec2 eddy=.151*polar(42.31*p+1.391*puff);
        vec2 q=p+vec2(.251*(windward-.514)+.092*(puff-.531),
          .318*(bank-.467)+.174*(windward-.451)+.082*(puff-.488))+.16*eddy;
        // Extend the cloud laterally on a wide display. The shelf has
        // thickness, so the two landscapes are never visible in a gap.
        float drift=clamp(q.x,-.711,.711);
        vec2 shelf=vec2(drift,q.y+.056*sin(5.1*p.x));
        float crest=formation(shelf);
        float shadow=formation(shelf+vec2(-.071,.119));
        float fine=.018*(curl-.5);
        crest+=fine;
        float wave=smoothstep(-.182,.051,shadow+.032*puff);
        float outer=exp(-abs(crest)*22.);
        float skin=1.-smoothstep(-.044,.047,crest);
        float volume=1.-smoothstep(-.116,.081,crest);
        float rays=exp(-6.62*length((st-vec2(.296,.711))*vec2(aspect,1.)));
        float tone=.212+.391*wave+.242*bank+.12*windward+.078*puff+.083*curl+.172*rays;
        vec3 under=mix(vec3(.493,.441,.659),vec3(.814,.653,.723),smoothstep(.246,.556,tone));
        vec3 cloud=mix(under,vec3(.994,.791,.657),smoothstep(.504,.798,tone));
        cloud=mix(cloud,vec3(1.,.956,.771),smoothstep(.738,.993,tone));
        cloud+=vec3(.224,.182,.125)*outer*wave+.048*(curl-.47);
        cloud+=vec3(.484,.303,.111)*rays;
        // The one sun remains over the valley as the shore comes into
        // view below. The ridge and the coast exchange behind the cloud.
        float open=1.-smoothstep(-.042,.098,shelf.y-.031*curl);
        open=max(open,smoothstep(.404,.553,amount));
        vec3 horizon=mix(vec3(.972,.726,.597),vec3(.879,.628,.541),1.-st.y);
        vec3 distant=mix(horizon,land,.774+.226*smoothstep(.268,.514,amount));
        float vapour=1.-smoothstep(.392,.546,amount);
        float veil=clamp((.266*volume+.684*skin+.162*outer)*vapour,0.,1.);
        vec3 color=mix(distant,cloud,1.-open*(1.-veil));
        gl_FragColor=vec4(color,max(veil,open)*smoothstep(.022,.187,amount));
      }`,
    }),
  );
  const reach = 65;
  mist.name = 'cape-beyond-the-flock';
  mist.position.z = -reach;
  mist.visible = false;
  mist.frustumCulled = false;
  mist.renderOrder = 22;
  camera.add(mist);
  scene.add(camera);
  return {
    landscape,
    frame(f: MotionFrame) {
      mist.visible = false;
      if (f.crossing !== 'descent') return;
      const t = f.enter;
      const pass = T.MathUtils.smootherstep(t, 0, 0.586);
      const arc = Math.sin(Math.PI * pass);
      camera.translateZ(-0.741 * pass);
      camera.translateY(-0.126 * pass);
      camera.rotateZ(-0.022 * arc);
      camera.rotateX(-0.029 * arc);
      amount.value = t;
      const height = 2 * reach * Math.tan(T.MathUtils.degToRad(camera.fov) * 0.5);
      mist.scale.set(camera.aspect * height, height, 1);
      mist.visible = t > 0.031;
    },
  };
}
