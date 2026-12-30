// SPDX-License-Identifier: AGPL-3.0-only
// Generic ink wash for custom scenes that opt in to the ink motion.
// The physical frame in the living room has a dedicated camera path.
export const inkBridge = `
  uniform bool streamPage;
  vec3 openPage(vec2 uv,vec3 realScene,vec3 painting,vec2 physical,vec2 subject,float soak){
    vec2 screen=vec2(aspect,1.);
    float span=max(.64,length(screen));
    float close=streamPage?1.-soak:soak;
    vec2 centre=physical;
    if(!streamPage)centre.y-=.061;
    centre.y=clamp(centre.y,.216,.484);
    vec2 p=(uv-centre)*screen;
    float raw=length(p*vec2(1.,2.59));
    vec2 along=vec2(p.x,p.y*5.82);
    float grain0=evFbm2(along*vec2(4.711,1.36)+47.631);
    float grain1=evFbm2(22.1*along+grain0*2.066);
    float hairs=evNoise2(p*vec2(54.7,501.2)+grain1*5.286);
    float run=.118*(grain0-.481)+.041*(grain1-.46)+.009*(hairs-.5);
    float reach=abs(p.x)/span;
    float water=1.-smoothstep(.073,.136,p.y+run*.43);
    float winter=.172+.3*reach+.492*abs(p.y)+.347*max(p.y,0.);
    float spring=.151+.224*reach+.487*abs(p.y)+.316*max(p.y,0.);
    float stage=streamPage?spring:winter;
    float wet=close-stage+run-.046*(1.-water);
    float brushed=smoothstep(-.057,.082,wet);
    float dry=smoothstep(.018,.266,wet+.059*(grain1-.5));
    float end=smoothstep(.74,.96,close);
    brushed=max(brushed,end);
    dry=max(dry,end);
    float glimmer=sin(3.14159265*close);
    vec3 first=streamPage?painting:realScene;
    vec3 last=streamPage?realScene:painting;
    float density=dot(first,vec3(.222,.707,.071));
    vec3 fibre=mix(vec3(.38,.407,.383),vec3(.98,.954,.869),smoothstep(.0,.59,density));
    fibre=mix(fibre,vec3(.976,.942,.836),.51+.237*water);
    fibre+=.049*grain()+.045*(hairs-.5)+.077*(grain1-.48);
    vec3 color=mix(mix(first,fibre,brushed),last,dry);
    float spread=smoothstep(.056,.893,close);
    float h=raw+.027*(grain0-.48)+.007*(hairs-.5);
    float crest=bell((h-spread*1.017)*128.)+.69*bell((h-spread*.858)*193.);
    float ripple=sin(168.*(h-spread))*.136*bell((h-spread*1.037)*17.);
    color+=vec3(.93,.651,.317)*(.16*crest+ripple)*water*glimmer*(.37+.42*hairs);
    vec2 from=streamPage?subject:physical;
    vec2 to=streamPage?physical:subject;
    float catchUp=smoothstep(.187,.677,close);
    vec2 light=mix(from,to,catchUp);
    light.y-=.078*sin(catchUp*3.141593);
    vec2 q=(uv-light)*screen;
    float flame=smoothstep(.047,.231,close)*(1.-smoothstep(.492,.732,close));
    float blink=exp(-length(q)*31.)+.31*exp(-length(q*vec2(1.,8.))*17.);
    color+=vec3(1.,.625,.295)*flame*blink*(streamPage?.291:.598);
    return mix(first,mix(color,last,end),smoothstep(.018,.184,close));
  }
`;
