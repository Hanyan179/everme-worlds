// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { gull, gullBody } from '../daybreak/gull';
import { bearing, fly } from '../daybreak/passage';
import type { MotionFrame } from '../scene';

const featherInk = `
varying vec3 rest,N,V;varying vec4 pattern;
void main(){
  vec3 n=normalize(N),v=normalize(V);
  float edge=abs(dot(n,v)),part=pattern.z;
  float slope=dot(n,normalize(vec3(.23,.74,.52)));
  float shade=1.-smoothstep(.02,.405,slope);
  vec2 p=gl_FragCoord.xy;
  vec2 cell=fract(mat2(.707,.707,-.707,.707)*p*.264)-.5;
  float dots=1.-smoothstep(.231,.364,length(cell));
  vec3 ink=vec3(.063,.072,.089),paper=vec3(1.,.994,.931);
  vec3 c=mix(paper,ink,dots*shade*.677);
  if(part>.5&&part<1.5)c=vec3(.799,.189,.143);
  if(part>=1.5&&part<6.5)c=part>3.5&&part<4.5?paper:ink;
  float rim=1.-smoothstep(.079,.224,edge);
  if(part>6.5){
    float border=abs(pattern.x-.5)*2.;
    float tips=abs(rest.x)+.054*sin(158.*rest.z)+.147*pattern.y;
    if(part>7.5){
      c=mix(c,ink,smoothstep(1.033,1.061,tips));
      c=mix(c,ink,smoothstep(.854,.925,border)*.632);
    }
    rim=max(rim,smoothstep(.948,.992,border));
  }
  gl_FragColor=vec4(mix(c,ink,rim),1.);
}`;

// Use the same articulated bird as the flight above the meadow, with
// a second ink contour. Wings are free to cross the printed gutters.
export function brushGull(scene: T.Scene, camera: T.PerspectiveCamera) {
  const bird = gull(scene, gullBody()),
    pose = bearing();
  const body = bird.anchor,
    plumage = bird.material;
  plumage.fragmentShader = featherInk;
  const contour = new T.Mesh(
    body.geometry,
    new T.ShaderMaterial({
      side: T.BackSide,
      uniforms: plumage.uniforms,
      vertexShader: plumage.vertexShader.replace(
        'gl_Position=projectionMatrix*v;',
        'v.xyz+=normalize(N)*.0115;gl_Position=projectionMatrix*v;',
      ),
      fragmentShader: 'void main(){gl_FragColor=vec4(.051,.067,.084,1.);}',
    }),
  );
  body.add(contour);
  contour.renderOrder = -2;
  contour.frustumCulled = false;
  const ease = T.MathUtils.smootherstep;
  return (f: MotionFrame, wind: number) => {
    const time = f.reduced ? 1.281 : f.time;
    const w = f.walk;
    const small = 1 - ease(camera.aspect, 0.67, 1.39);
    const glide = ease(w, 0.014, 0.553),
      far = ease(w, 0.592, 0.987);
    const cross = Math.sin(Math.PI * ease(w, 0.413, 0.869));
    const arc = Math.sin(Math.PI * glide);
    pose.x = 0.378 - 0.164 * glide + 0.123 * far + 0.163 * small + 0.038 * Math.sin(0.451 * time) + 0.017 * f.pan;
    pose.y =
      0.231 -
      0.062 * small +
      0.126 * glide -
      0.117 * far -
      0.1 * arc +
      0.037 * Math.sin(0.87 * time + 1.26) +
      0.037 * wind;
    pose.range = 6.89 - 1.437 * cross;
    pose.span = 0.477 + 0.094 * small + 0.141 * arc + 0.828 * cross - 0.163 * far;
    pose.yaw = 2.53 + 0.218 * arc - 1.18 * glide - 0.918 * far + 0.147 * wind;
    pose.bank = 0.339 * Math.cos(4.16 * w + 0.341 * time) + 0.229 * cross;
    pose.pitch = -0.115 + 0.071 * Math.sin(0.812 * time) + 0.036 * wind;
    pose.noon = 0.83;
    pose.haze = 0;
    fly(bird, pose, camera, time, 1.371, wind, f.reduced);
    bird.beat.y = Math.max(0.123, bird.beat.y * 0.74);
  };
}
