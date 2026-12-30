// SPDX-License-Identifier: AGPL-3.0-only
import type { Vector3 } from 'three';

// One direction for the disc, its path in the water, the panes of glass
// and the shadows on either side of the threshold. Z points out to sea.
const west = -0.286,
  below = -0.086,
  azimuth = 1.076,
  rise = 0.412;
export function daylightDirection(day: number, out: Vector3) {
  return out.set(west + azimuth * day, below + rise * day, -1).normalize();
}

export const coastalSun = `
vec3 gardenSun(float day){
  return normalize(vec3(${west}+${azimuth}*day,${below}+${rise}*day,-1.));
}
`;

// Project a point on the deck or the oak floor back towards the crowns.
// The long shadows drift through the open doors, without a second shadow
// map for the individual moving leaves.
export const treeLight =
  coastalSun +
  `
float crownLight(vec3 p,float day,float time){
  vec3 dir=gardenSun(day);
  vec2 slope=dir.xz/max(.082,dir.y);
  vec2 bough=p.xz+slope*(4.83-p.y);
  vec2 east=p.xz+slope*(3.91-p.y);
  float shade=1.-smoothstep(.56,1.23,length((bough-vec2(-2.61,-11.61))/vec2(5.28,3.73)));
  shade=max(shade,1.-smoothstep(.41,1.29,length((east-vec2(6.77,-15.24))/vec2(3.33,2.98))));
  float breeze=.11*sin(.73*time+.94*p.z)+.07*sin(1.21*time+.41*p.x);
  vec2 leaf=bough+vec2(breeze,.32*breeze);
  float dapple=evNoise2(leaf*1.16)+.42*evNoise2(leaf*4.93+vec2(.61,1.94));
  float light=smoothstep(.37,.98,dapple);
  vec2 post=vec2(-4.35,-11.52)-p.xz;
  float along=clamp(dot(post,dir.xz)/dot(dir.xz,dir.xz),0.,3.63/max(.117,dir.y));
  float trunk=1.-smoothstep(.22,.59,length(post-dir.xz*along));
  return (1.-.77*trunk)*(1.-shade*(.89-.77*light));
}
`;
