// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

// Three silver shoals and a reef school, one instanced draw. Each fish has a spindle, a pair
// of fins and a forked tail. Tangents point along the current, including
// the bow wave which splits the school in front of the whale.
export function silverFish() {
  const points: number[] = [],
    indices: number[] = [];
  const sample = [
    [-0.339, 0.021, 0.016],
    [-0.21, 0.064, 0.046],
    [0.007, 0.101, 0.064],
    [0.197, 0.106, 0.071],
    [0.349, 0.067, 0.048],
    [0.449, 0.011, 0.012],
  ];
  const sides = 8;
  for (let i = 0; i < sample.length; i++) {
    const [x, h, r] = sample[i];
    for (let j = 0; j < sides; j++) {
      const a = (2 * Math.PI * j) / sides;
      const k = i * sides + j,
        next = i * sides + ((j + 1) % sides);
      points.push(x, Math.cos(a) * h, Math.sin(a) * r);
      if (i) indices.push(k - sides, k, next - sides, next - sides, k, next);
    }
  }
  const fin = (...xyz: number[]) => {
    const k = points.length / 3;
    points.push(...xyz);
    indices.push(k, k + 1, k + 2);
  };
  for (const sign of [-1, 1]) {
    fin(-0.304, 0.022 * sign, 0.0, -0.587, 0.147 * sign, 0.007, -0.429, 0, 0);
    fin(0.232, 0, sign * 0.063, 0.032, -0.063, sign * 0.113, 0.128, -0.048, sign * 0.049);
  }
  fin(0.051, 0.086, 0, -0.078, 0.165, 0, -0.127, 0.07, 0);
  const fish = new T.InstancedBufferGeometry();
  fish.setIndex(indices);
  fish.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  fish.computeVertexNormals();
  return fish;
}
function fishes(pelagic: number) {
  const reefEnd = pelagic + 61;
  const shelfEnd = reefEnd + 318;
  const count = shelfEnd + 312;
  const fish = silverFish();
  let seed = 4311;
  const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const traits = new T.InstancedBufferAttribute(new Float32Array(4 * count), 4);
  for (let i = 0; i < count; i++) {
    const cluster =
      i >= shelfEnd ? 5 : i >= reefEnd ? 4 : i >= pelagic ? 3 : i < pelagic * 0.34 ? 0 : i < pelagic * 0.762 ? 1 : 2;
    traits.setXYZW(i, r(), r() + r() + r() - 1.5, r(), cluster + r() * 0.99);
  }
  fish.setAttribute('shoal', traits);
  fish.instanceCount = count;
  return fish;
}
export function shoals(
  scene: T.Scene,
  time: T.IUniform<number>,
  travel: T.IUniform<number>,
  tap: T.IUniform<T.Vector3>,
  ray: T.Vector4,
  shoulder: T.Vector3,
  depth: T.IUniform<number>,
  ascent: T.IUniform<number>,
) {
  const brush = { value: new T.Vector3(0, 0, -99) };
  const fish = new T.Mesh(
    fishes(712),
    new T.ShaderMaterial({
      uniforms: { time, travel, tap, brush, guide: { value: ray }, shoulder: { value: shoulder }, depth, ascent },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `
    uniform float time,travel;
    uniform vec3 tap,brush,shoulder;uniform float depth,ascent;
    uniform vec4 guide;
    attribute vec4 shoal;
    varying float opacity,flank,flash,lit,reefFish;
    varying vec3 local;
    vec3 course(float x,float g,float layer,float twist,float limb){
      float t=time*.383;
      float wave=sin(x*.421+t+g*3.17);
      float flow=cos(x*.267-t*.68+g);
      float spread=smoothstep(.48,.776,travel);
      float bow=spread*exp(-.098*pow(abs(x+1.7-5.7*(1.-spread)),2.));
      float parting=tanh(6.1*(limb+.09*wave));
      // A ribbon of small scad turns with the pressure front. The
      // leading group lifts first and the lower group slips beneath
      // the chin, with a sparser band following the receding flukes.
      if(g>4.5){
        float front=shoulder.x-4.24;
        float offset=x-front;
        float arc=exp(-.145*offset*offset);
        float high=step(.74,layer);
        float width=.247+.28*arc+.25*high;
        float slow=.462*sin(.612*x+t*.73)+.122*cos(1.43*x+.314*t);
        float ridge=shoulder.y-.97-.16*x+slow;
        float y=ridge+mix(-.941-.942*arc,2.414+.821*arc,high);
        y+=width*limb+.186*wave+twist*.149;
        float z=shoulder.z-3.41+.523*flow+twist*2.483+.48*arc;
        return vec3(x,y,z);
      }
      if(g>3.5){
        // At the ledge the silversides wheel back into the light.
        // Lead fish split around the advancing rostrum, the trailing
        // school passes in front of the tail and down into the cleft.
        float outer=step(.61,layer);
        float bend=sin(x*.45+.84*t+twist*.5);
        float depthBand=smoothstep(.136,.427,depth);
        float turn=smoothstep(.31,.691,depth);
        float y=-7.793-2.36*depthBand-.161*x+.556*bend+.81*flow;
        y+=mix(.37,-.83,outer)+limb*(1.18+.47*bend);
        float front=shoulder.x-4.4;
        float sweep=exp(-.063*(x-front-1.362)*(x-front-1.362));
        float fin=smoothstep(.171,.342,depth)*(1.-smoothstep(.48,.64,depth));
        float duck=tanh(3.1*(limb+.37*bend-.243));
        y+=duck*(2.41-.84*outer)*sweep*fin;
        y-=turn*(2.13+layer*2.64);
        return vec3(x,y,-14.64+twist*4.762+6.183*outer+1.03*wave-.142*x);
      }
      if(g>2.5){
        // Short groups of anthias are sheltered by the coral rim.
        float bank=step(.52,layer);
        float bed=mix(13.62,17.04,bank)+twist*2.041;
        return vec3(x,-4.268+.321*flow+.186*wave+.611*limb+.24*bank,bed+.614*wave-.114*x);
      }
      if(g<.5){
        // A small ribbon of fish glances past the viewer, then overhead.
        return vec3(x,-3.293+.692*wave+.218*x+limb*(.892+.508*flow)+.96*bow*parting,
          8.632+1.146*flow+twist*2.435-3.2*layer);
      }
      if(g<1.5){
        return vec3(x,-4.57+.983*flow+.717*wave+limb*(1.18+.43*flow)+bow*parting,
          -.864+.738*wave+twist*3.5-layer*4.47);
      }
      return vec3(x,-7.41+.879*wave+.837*flow+limb*(.647+.413*wave)+1.66*parting+bow*parting,
        -8.6+flow*1.74+twist*3.8-6.46*layer);
    }
    void main(){
      float g=floor(shoal.w);
      float layer=fract(shoal.w);
      reefFish=step(2.5,g)*(1.-step(3.5,g))-step(4.5,g);
      float speed=g>4.5?.063:g>3.5?.058:g<.5?.041:g<1.5?.021:g>2.5?.072:.013;
      float way=g>4.5?1.:g>3.5?-1.:g<.5?1.:g<1.5?-1.:g>2.5?sign(layer-.52):1.;
      float phase=6.283*shoal.x+2.17*shoal.y+12.656*shoal.z;
      float s=fract(shoal.x+time*speed*(.84+.32*layer)+travel*.283);
      float span=g>4.5?24.:g>3.5?28.:g<.5?21.:g<1.5?34.:g>2.5?9.04:46.;
      float x=(s-.5)*span*way;
      float twist=shoal.z-.5;
      float limb=shoal.y+.084*sin(phase+time*1.68);
      vec3 p=course(x,g,layer,twist,limb);
      vec3 heading=normalize(course(x+.114*way,g,layer,twist,limb)-p);
      // The ray parts the school. Fish above the fin clear it first.
      vec3 clear=(p-guide.xyz)*vec3(.66,1.34,.65);
      float lee=exp(-dot(clear,clear))*guide.w;
      p.y+=lee*(.756+.36*layer);
      p.x+=lee*tanh(clear.x*3.)*.437;
      heading.y+=lee*.56;
      // A near fish can fill a portrait frame while still being metres
      // in front of the ray. Bend the nearest school round the sightline
      // in world space, and release it once the ray has passed.
      if(guide.w>.001){
        vec3 toward=guide.xyz-cameraPosition;
        vec3 offset=p-cameraPosition;
        float along=dot(offset,toward)/max(.001,dot(toward,toward));
        vec3 radial=offset-toward*along;
        float gap=length(radial*vec3(.72,1.26,.72));
        float parting=(1.-smoothstep(.162,1.189,gap))*smoothstep(.013,.191,along)
                    *(1.-smoothstep(.81,1.17,along))*smoothstep(.0,.35,guide.w);
        vec3 veer=normalize(radial+vec3(.047,.148+.291*limb,.017));
        p+=veer*parting*(.643+.41*layer);
        heading+=veer*parting*.437;
      }
      // The pressure front from a touch disturbs nearby fish, then settles.
      vec4 clip=projectionMatrix*viewMatrix*vec4(p,1.);
      vec2 projected=clip.xy/max(.08,clip.w);
      vec2 pixel=vec2(projectionMatrix[1][1]/projectionMatrix[0][0],1.);
      vec2 away=(projected-tap.xy)*pixel;
      vec2 nearHand=(projected-brush.xy)*pixel;
      float age=time-tap.z;
      float range=length(away);
      float wake=range-age*.986;
      float response=smoothstep(-.053,.18,-wake)*(1.-smoothstep(.24,1.29,-wake));
      float burst=exp(-6.46*abs(wake))*max(0.,1.-age*.611);
      float trace=(1.-smoothstep(.072,.586,length(nearHand)))*(1.-smoothstep(.081,.743,time-brush.z));
      float urge=(burst*.743+response*1.026)*(1.-smoothstep(.13,1.06,range));
      vec2 split=normalize(away+vec2(.0004,.0003))*urge+normalize(nearHand+vec2(.0002,.0007))*trace*.42;
      split*=.769+.57*layer;
      p.xy+=split;
      p.z-=.665*length(split);
      heading.xy+=split*.661;
      heading.z-=.43*length(split);
      heading=normalize(heading);
      vec3 right=normalize(cross(heading,vec3(.0,1.,.0)));
      vec3 up=cross(right,heading);
      float flex=sin(phase+time*(8.1+4.6*layer)+position.x*4.);
      vec3 q=position;
      q.z+=flex*(.025+.138*(1.-smoothstep(-.61,.22,q.x)));
      q.y+=.029*cos(phase+time*1.689);
      float size=(.235+.241*layer)*(g<.5?1.224:g<1.5?.966:g>2.5?.674:.784);
      if(g>3.5) size*=.73+.224*step(.6,layer);
      if(g>4.5)size=.176+.086*layer;
      q.y*=1.+max(0.,reefFish)*.473;
      vec3 world=p+size*(q.x*heading+q.y*up+q.z*right);
      local=position;
      flank=clamp(.5+position.y*4.36,0.,1.);
      vec3 n=normalize(normal.x*heading+normal.y*up+normal.z*right);
      float shine=.5+.5*cos(x*1.71+time*2.416+phase*1.14+.63*flex);
      flash=pow(shine,8.)*pow(.5+.5*abs(n.y),2.)+.471*length(split);
      lit=layer*.5+shoal.z*.5;
      opacity=smoothstep(.174,.417,travel)*smoothstep(0.,.112,min(s,1.-s))*smoothstep(.47,1.51,clip.w);
      opacity*=g<.5?.934*(1.-smoothstep(.673,.938,travel)):g<1.5?.714*(1.-smoothstep(.723,1.018,travel)):.431*(1.-smoothstep(.919,1.09,travel));
      if(g>2.5)opacity*=1.92-.87*smoothstep(3.,10.,clip.w);
      if(g>2.5)opacity*=smoothstep(.96,2.315,clip.w);
      if(g>3.5){
        opacity=smoothstep(.103,.239,depth)*(1.-smoothstep(.505,.71,depth))*
             (1.-smoothstep(.0,.125,ascent))*smoothstep(.025,.251,min(s,1.-s))*
             smoothstep(1.1,3.5,clip.w)*(.29+.43*step(.61,layer));
        flash*=.431+.67*exp(-abs(x+.37*p.y+3.69));
        if(g>4.5){
          float reflectance=.5+.5*sin(.9*x+time*2.324+3.11*limb);
          flash=.36*flash+.461*pow(reflectance,5.);
          opacity*=1.93*smoothstep(.23,.35,depth)*(1.-smoothstep(.482,.643,depth));
        }
      }
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
      fragmentShader: `
    varying float opacity,flank,flash,lit,reefFish;
    varying vec3 local;
    void main(){
      float eye=1.-smoothstep(.011,.027,length(local.xy-vec2(.291,.025)));
      float silver=exp(-abs(local.y-.006)*69.);
      vec3 blue=mix(vec3(.273,.628,.739),vec3(.003,.063,.123),flank);
      float gill=1.-smoothstep(.001,.013,abs(local.x-.235+local.y*.13+local.y*local.y*3.3));
      float gold=smoothstep(.756,.902,lit);
      blue+=mix(vec3(.189,.281,.303),vec3(.691,.426,.134),gold)*silver;
      blue+=vec3(.103,.191,.229)*smoothstep(.079,.102,local.y);
      blue*=1.-.42*gill;
      blue+=vec3(.351,.239,.107)*gold*(1.-smoothstep(-.53,-.296,local.x));
      blue+=vec3(.661,.975,1.)*flash*(.512+.679*lit);
      if(reefFish<-.5){
        blue=mix(vec3(.089,.337,.479),vec3(.008,.071,.169),flank);
        blue+=vec3(.768,.966,1.)*(flash+.211*silver);
      }
      if(reefFish>.5){
        vec3 amber=mix(vec3(1.,.642,.277),vec3(.82,.213,.146),flank);
        amber=mix(amber,vec3(.563,.168,.339),smoothstep(.743,.932,lit));
        amber+=vec3(.423,.279,.217)*(flash+.542*silver+.431*(1.-smoothstep(-.44,-.27,local.x)));
        blue=amber*(.877-.21*gill)+vec3(.013,.096,.142);
      }
      gl_FragColor=vec4(blue*(1.-.758*eye),min(1.,opacity));
    }`,
    }),
  );
  fish.material.forceSinglePass = true;
  fish.renderOrder = -5;
  fish.frustumCulled = false;
  scene.add(fish);
  return (pan: number, tilt: number) => {
    fish.visible = travel.value > 0.17 && depth.value < 0.71 && ascent.value < 0.126;
    if (fish.visible && Math.hypot(brush.value.x - pan, brush.value.y - tilt) > 0.012) {
      brush.value.set(pan, tilt, time.value);
    }
  };
}
