// SPDX-License-Identifier: AGPL-3.0-only
// The far lights belong to the station and the house. The last image
// in the tunnel and the first image on the crossing share these optics.
export const lampHandover = 0.089;
export const landingGlow = `
  vec2 lampOffset(float aspect){
    // Keep both cores separable in the eye of a portrait tunnel.
    return vec2(max(.008,.0095/max(.1,aspect)),.001);
  }
  const float handover=${lampHandover};
  const float firstLight=.467;
  vec3 gleam(vec2 p,vec3 tint,float scale){
    p/=max(.012,scale);
    float r=length(p);
    float aura=.42*exp(-r*13.)+exp(-r*63.);
    float core=exp(-r*273.);
    float spike=exp(-24.*abs(p.x)-1167.*abs(p.y))+exp(-26.*abs(p.y)-1167.*abs(p.x));
    return tint*aura+vec3(.99,.951,.913)*(.664*spike+core);
  }
  vec3 homeLights(vec2 p,vec2 ratio,vec2 platform,vec2 reading,float level){
    float softness=.086+.733*level;
    vec3 a=gleam((p-platform)*ratio,vec3(1.,.593,.242),softness);
    vec3 b=gleam((p-reading)*ratio,vec3(1.,.739,.363),softness*.924);
    return level*(a+.898*b);
  }
`;
