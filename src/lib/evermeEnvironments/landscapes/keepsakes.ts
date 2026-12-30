import * as T from 'three';

// A floating bloom for each active entry in the creek.
export function streamBlossom(scene: T.Group, variant: number) {
  const bloom = new T.Group();
  bloom.name = 'pool-lily';
  const petal = new T.PlaneGeometry(1, 1, 16, 20);
  const points = petal.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const u = points.getX(i) * 2,
      v = points.getY(i) + 0.5;
    const arc = Math.sin(Math.PI * v);
    const width = 0.042 * Math.pow(Math.max(0, Math.sin(Math.PI * v ** 0.89)), 0.73);
    points.setXYZ(
      i,
      width * u,
      0.003 + 0.019 * v * v + 0.013 * u * u * arc + 0.004 * Math.cos(u * 5.16) * arc,
      0.172 * v,
    );
  }
  const palette = [
    [0.99, 0.712, 0.274, 1, 0.986, 0.952],
    [0.822, 0.416, 0.543, 1, 0.896, 0.934],
    [0.608, 0.563, 0.79, 0.949, 0.93, 1],
    [0.983, 0.617, 0.265, 1, 0.959, 0.72],
    [0.74, 0.322, 0.455, 1, 0.816, 0.786],
  ][variant % 5];
  const opening = { value: 0 },
    folded = { value: 0 };
  const tissue = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      opening,
      folded,
      core: { value: new T.Vector3(...palette.slice(0, 3)) },
      rim: { value: new T.Vector3(...palette.slice(3)) },
    },
    vertexShader: `varying vec2 st;varying vec3 pos;varying float tint;uniform float opening,folded;
    void main(){
      st=uv;
      tint=fract(float(gl_InstanceID)*.381966);
      vec3 p=position;
      p.x+=.006*sin(uv.y*4.+tint*8.)*uv.y;
      p.y+=(.012*opening+.009*(tint-.5))*uv.y*uv.y;
      vec4 local=instanceMatrix*vec4(p,1.);
      local.xz*=1.-.68*folded;
      local.y+=.121*folded*uv.y*uv.y;
      vec4 world=modelMatrix*local;
      pos=world.xyz;
      gl_Position=projectionMatrix*viewMatrix*world;
    }`,
    fragmentShader: `varying vec2 st;varying vec3 pos;varying float tint;uniform float opening;uniform vec3 core,rim;
    void main(){
      vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
      vec3 l=normalize(vec3(.52,.83,-.614));
      float light=dot(n,l);
      float edge=abs(st.x-.5)*2.;
      float crease=sin(st.x*28.+st.y*5.+.7*sin(st.y*8.+tint*4.));
      float veins=pow(.5+.5*cos(st.x*112.+.71*crease),12.);
      float petal=smoothstep(.012,.574,st.y+.043*crease-.027*veins);
      vec3 tissue=mix(core,rim,petal);
      float shadow=smoothstep(.17,.91,st.y-.173*edge*edge+.19*tint);
      float soft=.76+.25*max(.0,light)+.116*max(.0,-light);
      float curl=pow(edge,6.)*.04+smoothstep(.76,1.,st.y)*.062;
      tissue*=mix(vec3(.64,.533,.438),vec3(1.),shadow);
      tissue*=soft+.068*tint+.013*crease-.034*veins;
      tissue+=mix(vec3(.076,.09,.177),vec3(.059,.041,.008),light*.5+.5);
      tissue+=curl*vec3(1.,.916,.943);
      gl_FragColor=vec4(tissue+.023*opening,1.);
    }`,
  });
  // Alternate the seams of each whorl, leaving an opening above the stamens.
  const tool = new T.Object3D(),
    petals = new T.InstancedMesh(petal, tissue, 28);
  let slot = 0;
  tool.rotation.order = 'YXZ';
  for (const [count, length, tilt, offset] of [
    [11, 1, 0.147, 0],
    [9, 0.855, 0.39, 0.293],
    [8, 0.673, 0.682, 0.141],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = (i * 2 * Math.PI) / count + offset;
      const wave = Math.cos(2.171 * slot);
      tool.rotation.set(-tilt - 0.049 * wave, a, 0.132 * Math.sin(4.3 * i));
      tool.scale.set(1 - 0.235 * tilt, length, length + 0.072 * wave);
      tool.position.set(Math.sin(a) * 0.007, 0.004 * tilt, Math.cos(a) * 0.007);
      tool.updateMatrix();
      petals.setMatrixAt(slot++, tool.matrix);
    }
  }
  bloom.add(petals);
  const pollen = new T.InstancedMesh(
    new T.SphereGeometry(0.0036, 8, 7),
    new T.ShaderMaterial({
      vertexShader: `varying vec3 norm;varying float hue,v;
       void main(){norm=mat3(instanceMatrix)*normal;hue=fract(float(gl_InstanceID)*.683);v=uv.y;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 norm;varying float hue,v;
       void main(){float a=.5+.5*dot(normalize(norm),normalize(vec3(.48,1.,.14)));
       vec3 pollen=mix(vec3(.794,.283,.029),vec3(1.,.954,.424),a*.65+.27*hue+.18*v);
       gl_FragColor=vec4(pollen*(.61+.46*v),1.);}`,
    }),
    97,
  );
  for (let i = 0; i < pollen.count; i++) {
    const radius = 0.00345 * Math.sqrt(i);
    const a = i * 2.39996;
    const sunflower = 0.425 + radius * 6;
    tool.rotation.set(sunflower, a, 0);
    tool.position.set(
      radius * Math.sin(a),
      0.033 + 0.006 * Math.cos(a * 5) + 0.013 * Math.sin((Math.PI * i) / pollen.count),
      radius * Math.cos(a),
    );
    tool.scale.set(0.79, 4.92 + 1.24 * Math.cos(i * 1.85), 0.79);
    tool.updateMatrix();
    pollen.setMatrixAt(i, tool.matrix);
  }
  bloom.add(pollen);
  // A quiet meniscus sits on the water plane, not on the tilting petals.
  // Every crest is radial. None of the ripples imply a downstream current.
  const clock = { value: 0 };
  const surface = new T.Mesh(
    new T.PlaneGeometry(1.16, 1.16),
    new T.ShaderMaterial({
      depthWrite: false,
      transparent: true,
      uniforms: { clock, opening },
      vertexShader: `varying vec2 v;
      void main(){
        v=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `uniform float clock,opening;varying vec2 v;
      void main(){
        float radius=length(v);
        float direction=atan(v.x,v.y);
        float shift=.008*sin(direction*3.+clock*.591)+.004*cos(direction*7.-clock*.323);
        float span=.398+.056*opening;
        float t=(radius-.119+shift)/span;
        float crest=sin(14.8*t-clock*1.443);
        float light=pow(max(0.,crest),6.);
        float shade=pow(max(0.,-crest),3.);
        float water=smoothstep(-.07,.093,t)*(1.-smoothstep(.25,1.,t));
        float spec=.33+.67*pow(abs(cos(direction+.49)),4.);
        float touch=1.-smoothstep(.034,.181,radius+.007*cos(8.*direction));
        float fade=water*spec*(.103+.189*opening);
        float alpha=touch*.347+fade*(light+.526*shade);
        gl_FragColor=vec4(mix(vec3(.024,.079,.081),vec3(.943,.947,.81),light*water),alpha);
      }`,
    }),
  );
  surface.rotation.x = -Math.PI / 2;
  scene.add(surface, bloom);
  return {
    anchor: bloom,
    tint: new T.Vector3(...palette.slice(0, 3)),
    update(time: number, x: number, z: number, scale: number, light: number, angle: number, growth: number) {
      bloom.position.set(x, 0.013 + 0.0018 * Math.cos(time * 1.2 + angle), z);
      bloom.rotation.y = angle + 0.138 * Math.sin(time * 0.51 + angle);
      bloom.rotation.z = 0.052 * Math.sin(time * 1.12 + angle);
      folded.value = 1 - growth;
      clock.value = time + angle;
      surface.position.set(x, 0.001, z);
      surface.scale.setScalar(scale);
      opening.value = light;
      bloom.scale.setScalar(scale);
    },
  };
}
