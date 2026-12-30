// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import {createEnsemble,disposeScene,type SceneView} from '../scene';

// Replace this study of paper stars with an original place. Keep the selection anchors and camera contract.
export default function createScene():SceneView {
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(47,1,.02,90);
  scene.background=new T.Color(0x10243c);
  scene.add(new T.HemisphereLight(0xbde7ff,0xe08c6e,1.8));
  const light=new T.DirectionalLight(0xffe6aa,3.2);
  light.position.set(-4,6,5);scene.add(light);
  const cast=createEnsemble(scene,camera,__CAPACITY__,(parent,variant)=>{
    const anchor=new T.Mesh(new T.IcosahedronGeometry(.24,0),
      new T.MeshStandardMaterial({color:[0xffb16b,0x7ddaea,0xc1b4fe][variant%3],flatShading:true}));
    parent.add(anchor);return {anchor};
  },false);
  return {
    scene,camera,targets:cast.targets,
    update(f){
      camera.position.set(.19*f.pan,.16*f.tilt,7-f.walk*.6+f.enter);
      camera.lookAt(0,0,0);
      cast.frame(f,(actor,m)=>{
        // Retained subjects glide to their next place as the group changes.
        const u=m.layout((m.slot+.5)/m.count-.5).x;
        actor.anchor.position.set(u*Math.min(1.28,camera.aspect)*4.2,.485*Math.sin(.67*f.time+3.8*m.ordinal),.12*Math.cos(m.ordinal*1.71));
        actor.anchor.scale.setScalar(m.presence*(1+.18*m.hover));
        actor.anchor.rotation.set(.47*f.time,.25*f.time+m.ordinal,.27*m.hover);
        actor.anchor.material.emissive.setRGB(.3*m.hover,.12*m.hover,.09*m.focus);
        return .32;
      },(goal,p)=>{
        goal.eye.copy(p).add(new T.Vector3(.05,.02,camera.aspect<.94?2.48:1.72));
        goal.aim.copy(p);
      });
    },
    dispose:()=>disposeScene(scene),
  };
}
