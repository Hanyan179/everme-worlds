// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

const wing = /* glsl */ `
  attribute vec4 vane;
  uniform vec4 beat,gaze;
  varying vec3 rest, N, V;
  varying vec4 pattern;
  mat2 roll(float a){
    float c=cos(a),s=sin(a);
    return mat2(c,s,-s,c);
  }
  void main(){
    vec3 p=position;
    vec3 n=normal;
    rest=p; pattern=vane;
    float side=sign(p.x);
    float phase=beat.x;
    if(vane.z>7.5) {
      // Lift comes mostly from the bent inner wing. Even on a long
      // glide the outer blade feathers and flexes in the slipstream.
      float x=abs(p.x);
      float root=smoothstep(.061,.184,x);
      float power=beat.y;
      float recovery=smoothstep(-.42,.91,cos(phase))*power;
      float trim=beat.w*side;
      float humerus=.142+beat.z*.081+trim*.096+power*(.119+.624*sin(phase)+.048*sin(2.*phase+.37));
      float wrist=-.235-.141*beat.z-.062*trim+power*(-.36*cos(phase)-.33*recovery);
      float bend=smoothstep(.41,.91,x);
      float outer=smoothstep(.681,1.41,x);
      float twist=-.037+trim*.031+power*(.085*cos(phase-.191)-.128*sin(phase));
      float load=power*(-.175*cos(phase-.65)-.021)-.041-.039*trim;
      vec2 span=vec2(x-.072,p.y-.064);
      span.y-=twist*(p.z+.1)*root;
      vec2 joint=vec2(.584,.062);
      span=joint+roll(wrist*bend)*(span-joint);
      span=roll(root*humerus)*span;
      span.y+=outer*((x-.635)*load-.019*p.z*sin(phase-1.)*power);
      p.xy=vec2(side*(span.x+.072),span.y+.064);
      p.z+=.18*recovery*outer+power*.039*cos(phase)*root;
      p.x-=side*.082*recovery*outer;
      n.xy=roll(side*(root*humerus+wrist*bend+load*outer))*n.xy;
      n.yz=roll(-twist)*n.yz;
    } else if(vane.z<5.5) {
      float head=1.-smoothstep(-.296,-.149,p.z);
      if(vane.z>1.5 && vane.z<4.5) {
        float lid=1.-.978*gaze.w;
        p.y=.054+(p.y-.054)*lid+.085*(p.z+.355);
        p.x-=.008*gaze.w*sign(p.x);
      }
      // Look into the current, keeping the eyes nearly level in a bank.
      vec3 joint=vec3(0.,.029,-.239);
      p-=joint;
      mat2 turn=roll(gaze.x*head), dip=roll(gaze.y*head), level=roll(gaze.z*head);
      p.xy=level*p.xy; n.xy=level*n.xy;
      p.yz=dip*p.yz; n.yz=dip*n.yz;
      p.xz=turn*p.xz; n.xz=turn*n.xz;
      p+=joint;
      p.y+=head*(.003*beat.y*sin(phase-.9)-.002*beat.z);
    } else if(vane.z>6.5) {
      p.y+=(.018*sin(phase-.26)*beat.y+.031*beat.z+.063*beat.w*p.x)*smoothstep(.2,.56,p.z);
      p.x*=1.+.072*beat.z;
    }
    vec4 v=modelViewMatrix*vec4(p,1.);
    V=-v.xyz;
    N=normalMatrix*n;
    gl_Position=projectionMatrix*v;
  }
`;

const down = /* glsl */ `
  varying vec4 pattern;
  varying vec3 rest,N,V;
  uniform vec3 sun;
  uniform vec3 weather;
  float grain(vec2 p){ return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))))-.5;}
  float between(float a,float b,float x,float w){
    return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));
  }
  // Shingles on the mantle are staggered. Pale edges follow the breast
  // and become smooth masses of colour when a bird recedes.
  float mantle(vec2 p){
    p.y+=.5*mod(floor(p.x),2.);
    vec2 q=fract(p)-.5;
    float curve=q.x+.71*q.y*q.y;
    float detail=1.-smoothstep(.32,.94,length(fwidth(p)));
    return (.141*between(.283,.348,curve,.056)-.092*between(.15,.277,curve,.09)
      -.085*abs(q.y)+.043*grain(floor(p)))*detail;
  }
  void main(){
    vec3 v=normalize(V);
    vec3 n=normalize(N);
    if(dot(n,v)<0.)n=-n;
    float light=weather.x;
    float evening=1.-light;
    float kind=pattern.z;
    vec2 uv=pattern.xy;
    float y=rest.y;
    vec3 white=vec3(1.,.997,.984);
    vec3 pewter=vec3(.708,.762,.834);
    vec3 ink=vec3(.079,.107,.156);
    vec3 base=white;
    float enamel=0.;
    float occlusion=1.;
    if(kind<.5){
      float back=smoothstep(-.204,-.084,rest.z)*smoothstep(-.019,.058,y);
      back*=1.-smoothstep(.144,.293,rest.z);
      base=mix(white,pewter,back);
      base+=.22*back*mantle(vec2(rest.z*28.+.81*y,uv.y*27.));
      float cover=between(-.166,.16,rest.z,.07);
      occlusion-=.165*cover*between(-.01,.071,y,.052);
      float z=rest.z;
      float rough=.00155*grain(floor(vec2(z*411.,y*116.)));
      float zEye=z+.355;
      float side=abs(rest.x);
      float line=.053+.189*zEye+.0032*sin(zEye*54.);
      float mask=smoothstep(-.402,-.35,z);
      float thickness=.008+.012*mask+.012*smoothstep(-.326,-.253,z);
      float cap=smoothstep(.01,.062,side)*smoothstep(-.425,-.355,z)*
           (1.-smoothstep(thickness-.006,thickness+.003,abs(y-line+rough)));
      float nape=smoothstep(-.343,-.282,z+.12*y)*smoothstep(.055,.077,y+rough);
      cap=max(cap,nape)*(1.-smoothstep(-.265,-.21,z));
      float quill=grain(floor(vec2(492.*(y-.26*z),81.*z)));
      cap*=.958+.079*quill;
      float cheek=smoothstep(-.414,-.335,z)*(1.-smoothstep(-.321,-.236,z));
      float shadow=exp(-abs(y-line+.026)*75.)*cheek;
      base*=1.-.111*shadow;
      vec3 hood=mix(vec3(.083,.098,.143),vec3(.207,.253,.321),smoothstep(.042,.126,y));
      hood+=.021*grain(floor(vec2(z*203.,y*731.)));
      base=mix(base,hood,cap);
      float lore=between(-.455,-.373,z,.007)*(1.-smoothstep(.0,.008,abs(y-(.043+.089*(z+.438)))));
      base=mix(base,vec3(.175,.116,.09),lore*.84);
      float corner=1.-smoothstep(-.435,-.403,z+.726*abs(y-.042)+.0026*quill);
      base=mix(base,vec3(.789,.291,.078),corner*.9);
      float streak=.013+.102*(z+.355);
      float brow=between(-.378,-.31,z,.021)*(1.-smoothstep(.0,.005,abs(y-line-streak+rough)));
      base=mix(base,vec3(.639,.702,.75),.32*brow);
      base+=.051*cheek*grain(vec2(480.*y,56.*z));
      float eyelid=length(vec2(z+.355,1.28*(y-.054)-.12*(z+.355)));
      base*=1.-.31*exp(-eyelid*52.);
    }else if(kind<1.5){
      float lip=y-(.042+.122*(rest.z+.433)-.0016*cos(66.*rest.z));
      float end=1.-smoothstep(-.575,-.567,rest.z+.137*y);
      base=mix(vec3(.82,.252,.054),vec3(1.,.723,.164),smoothstep(-.012,.017,lip));
      base*=1.-.637*exp(-abs(lip)*676.);
      base=mix(base,vec3(.063,.07,.092),end);
      enamel=.089;
    }else if(kind<2.5){
      base=vec3(.266,.189,.124);
    }else if(kind<5.5){
      if(kind>3.5&&kind<4.5){gl_FragColor=vec4(1.,1.,.987,1.);return;}
      float iris=length(vec2(rest.z+.355,1.06*(rest.y-.054)));
      base=mix(vec3(.011,.016,.024),vec3(.24,.155,.086),smoothstep(.006,.01,iris));
      if(kind>4.5)base=vec3(.171,.054,.03);
      enamel=.176;
    }else if(kind<6.5){
      base=ink;
    }else if(kind<7.5){
      base=mix(vec3(.78,.821,.889),white,.61+.32*smoothstep(.38,.94,uv.x));
      base*=1.-.16*smoothstep(.29,.52,abs(uv.y-.5));
    }else{
      float u=uv.x, a=uv.y, rib=abs(a-.517);
      float plane=fract(pattern.w*.618);
      float x=abs(rest.x);
      float top=smoothstep(.02,.087,rest.y+.052*smoothstep(-.14,.137,rest.z));
      float dark=smoothstep(1.058,1.187,x+.33*rest.z+.048*plane);
      vec3 slate=mix(vec3(.799,.862,.951),vec3(.559,.642,.763),.634+.203*top);
      base=mix(white,slate,.32+.646*top);
      if(kind<8.5){
        base+=.225*mantle(vec2(21.*rest.z+1.12*x,17.*x));
      }else{
        float shaft=(1.-smoothstep(.0,.021,rib))*(1.-u);
        float seam=smoothstep(.328,.492,rib);
        float barbs=sin(164.*(u-.14*rib))*(1.-smoothstep(.018,.042,fwidth(u)));
        float band=smoothstep(.665,.902,u);
        if(kind<10.5)base=mix(base,white,band*.964);
        base*=.971+.044*plane+.016*barbs-.126*seam;
        base+=.079*shaft+smoothstep(10.25,11.,kind)*.089*max(band,seam*.81);
        occlusion-=.108*(1.-smoothstep(.024,.61,u));
      }
      base=mix(base,ink+plane*.033,dark);
      // Pale mirrors on the two outer flight feathers remain separate
      // when the wing opens. The smaller primaries have only a pale tip.
      if(kind>8.5&&kind<9.5){
        vec2 mirror=vec2((u-.831)*9.32,(a-.48)*2.44);
        float mark=(1.-smoothstep(.75,1.13,length(mirror)))*(1.-step(1.5,pattern.w));
        float tip=smoothstep(.945,.994,u)*(1.-smoothstep(2.,8.,pattern.w));
        base=mix(base,white,.907*max(mark,tip));
      }
    }
    vec3 L=normalize(mat3(viewMatrix)*sun);
    float incident=dot(n,L);
    float diffuse=.69+.213*n.y+.032*n.z+.195*incident;
    float rim=pow(max(0.,1.-abs(dot(n,v))),3.8);
    vec3 shade=mix(vec3(.668,.767,.906),vec3(.77,.617,.683),evening);
    vec3 sunny=mix(vec3(1.13,1.09,1.01),vec3(1.19,.834,.573),evening);
    vec3 color=base*mix(shade,sunny,clamp(diffuse,0.,1.))*occlusion;
    float reflected=.103*max(0.,-n.y);
    color*=.923+.206*max(incident,-.44)+.052*n.y+reflected;
    // Pale sea light from underneath, amber transmitted through the
    // secondaries. A dark tip holds the silhouette against a sunlit cloud.
    color+=base*vec3(.023,.047,.061)*reflected;
    color+=base*rim*(.079+.066*evening);
    float edge=clamp(.47+.422*incident+.163*n.y,.0,1.)*(1.-.6*smoothstep(1.03,1.29,abs(rest.x)));
    color+=sunny*rim*edge*(.329+.44*evening+weather.z*.19);
    if(kind>7.5){
      float warm=pow(max(.0,-incident),2.14);
      float feather=smoothstep(.37,.99,uv.x)*smoothstep(.11,.44,abs(.51-uv.y));
      float rimLight=pow(max(0.,dot(-L,v)),6.);
      vec3 amber=mix(vec3(1.,.61,.248),vec3(1.,.9,.774),light);
      color+=base*sunny*warm*.219;
      color+=amber*(.111+.374*weather.z)*rimLight*feather;
    }
    if(enamel>0.) color+=enamel*pow(max(0.,dot(reflect(-L,n),v)),26.);
    color+=.021*grain(gl_FragCoord.xy);
    vec3 haze=mix(vec3(.973,.684,.565),vec3(.744,.843,.922),light);
    gl_FragColor=vec4(mix(color,haze,weather.y),1.);
  }
`;
export function plumage() {
  const beat = new T.Vector4(),
    gaze = new T.Vector4(),
    sun = new T.Vector3(-0.56, 0.83, -0.443),
    weather = new T.Vector3();
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader: wing,
    fragmentShader: down,
    uniforms: { beat: { value: beat }, gaze: { value: gaze }, weather: { value: weather }, sun: { value: sun } },
  });
  return { material, beat, gaze, sun, weather };
}
