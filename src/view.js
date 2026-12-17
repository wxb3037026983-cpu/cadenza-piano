import * as T from 'three';
import { makePiano } from './model.js';

function studio(renderer) {
  // A ring of tall studio windows and overhead diffusers, generated entirely offline.
  const room = new T.Scene(), bright=(r,g=r,b=r)=>new T.MeshBasicMaterial({color:new T.Color(r,g,b),side:T.DoubleSide});
  const panel=(x,y,z,w,h,m,tilt=0)=>{
    const wall=new T.Mesh(new T.PlaneGeometry(w,h),m);
    wall.position.set(x,y,z);wall.lookAt(0,0,0);wall.rotation.z+=tilt;room.add(wall);
  };
  room.background=new T.Color(.015,.016,.021);
  panel(0,-3.8,0,15,14,bright(.28,.24,.20));
  panel(0,5,0,16,16,bright(.16,.16,.19));
  panel(-4,2,-1.7,3.4,5.3,bright(2.3,2.14,1.94));
  panel(-4,.65,2.9,.45,6,bright(1.42,1.49,1.6));
  panel(-3,.6,4,.13,6,bright(2.75));
  panel(-.5,3,4,4,2.5,bright(.8,.77,.74));
  panel(1,1.9,-5,6,1,bright(2.9,2.85,2.76));
  panel(4,.1,-2,1.35,5.9,bright(1.54,1.62,1.91));
  panel(4,.1,-.95,.14,5.9,bright(2.57,2.72,3.06));
  panel(5,4,2.4,2.6,4,bright(.7));
  panel(.2,4,-2.3,2.8,3.7,bright(3,2.92,2.8));
  panel(1,-.95,5,4.9,.14,bright(2.23,2.14,2.0));
  const pmrem=new T.PMREMGenerator(renderer), env=pmrem.fromScene(room,.018,.1,24);
  pmrem.dispose();
  room.children.forEach(o=>{o.geometry.dispose();o.material.dispose()});
  return env.texture;
}
function shadow(){
  const c=document.createElement('canvas');c.width=c.height=1024;
  const ctx=c.getContext('2d');ctx.translate(512,512);ctx.scale(198,198);ctx.translate(0,1.15);
  function shade(x,y,w,h,a,rot=0){
    ctx.save();ctx.translate(x,y);ctx.rotate(rot);ctx.scale(w,h);
    const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
    gradient.addColorStop(0,'rgba(28,17,10,'+a+')');gradient.addColorStop(.44,'rgba(35,21,8,'+a*.53+')');gradient.addColorStop(1,'rgba(41,24,9,0)');
    ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  shade(.01,-.88,1.4,2,.19,-.3);shade(.04,-.52,1.22,.91,.13);shade(-.279,-1.8,.84,1.18,.11,-.24);
  for(const [x,y] of [[-.643,-.17],[.643,-.17],[-.385,-2.273]]){
    shade(x+.16,y-.11,.62,.122,.14,-.53);shade(x,y,.23,.23,.28);
    shade(x,y,.103,.068,.65);shade(x,y,.067,.027,.86);
  }
  shade(0,-.218,.341,.212,.26);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const floor=new T.Mesh(new T.PlaneGeometry(5.172,5.172),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  floor.rotation.x=-Math.PI/2;floor.position.z=-1.15;return floor;
}
export function createViewer(container,handlers){
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power',preserveDrawingBuffer:true});
  const canvas=renderer.domElement;canvas.setAttribute('aria-label','三角钢琴三维模型，可拖动旋转、滚轮缩放或点击琴键');
  const scene=new T.Scene(), cam=new T.PerspectiveCamera(20,1,.1,70);
  const piano=makePiano(),center=new T.Vector3(-.055,.867,-1.13);
  scene.add(piano.group,shadow());
  scene.environment=studio(renderer);
  scene.environmentIntensity=.68;
  const light=new T.DirectionalLight(0xfff4e4,1.25);light.position.set(-2,5,3);scene.add(light);
  const rim=new T.DirectionalLight(0xe3eafb,1.03);rim.position.set(3,3,-3.5);scene.add(rim);
  const front=new T.DirectionalLight(0xfff7ed,.36);front.position.set(2,1,4);scene.add(front);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  light.position.set(1.8,4,1.5);light.target.position.set(0,.58,-1.15);scene.add(light.target);
  light.castShadow=true;Object.assign(light.shadow.camera,{left:-1.85,right:1.85,bottom:-1.85,top:1.85,near:.2,far:9});
  light.shadow.mapSize.set(2048,2048);light.shadow.normalBias=.002;light.shadow.bias=-.00016;
  piano.group.traverse(o=>{if(o.isMesh&&!o.isReflector&&!o.material.transparent){o.castShadow=true;o.receiveShadow=true;}});
  const home={az:.883,el:.31,zoom:1}, orientation={...home};
  let dest={...home},lid=1,open=1,step=0,last=0,w=0,h=0;
  const moving=new Set(),pressed=new Set();
  const focus=new T.Vector3();
  const pedalTarget=[0,0,0],pedalAmount=[0,0,0],captured=new Set();
  let dirtyReflection=true;
  const mirror=piano.reflect, drawReflection=mirror.onBeforeRender;
  mirror.onBeforeRender=function(...args){
    if(dirtyReflection){drawReflection.call(this,...args);dirtyReflection=false}
  };
  const amber=new T.MeshStandardMaterial({color:0xe6ab5a,roughness:.26});
  function resize(){
    w=container.clientWidth;h=container.clientHeight;if(!w||!h)return;
    renderer.setPixelRatio(Math.min(2,Math.max(1.4,window.devicePixelRatio||1)));renderer.setSize(w,h);
    cam.aspect=w/h;prev="";invalidate();
  }
  // Frame the case, keyboard and casters so a full turn never crops the instrument.
  const bounds=[];
  piano.group.updateMatrixWorld();
  piano.group.traverse(o=>{
    if(!o.isMesh || o.name.startsWith('plate') || o.userData.midi)return;
    const attr=o.geometry.attributes.position;
    for(let k=0;k<attr.count;k+=11)bounds.push(new T.Vector3().fromBufferAttribute(attr,k).applyMatrix4(o.matrixWorld));
  });
  let prev='';
  function render(){
    const {az,el,zoom}=orientation;
    if(prev!==[az,el,zoom,w,h].join()){
      dirtyReflection=true;
      const d=7.25;
      cam.position.set(Math.sin(az)*Math.cos(el)*d,Math.sin(el)*d,Math.cos(az)*Math.cos(el)*d);
      cam.position.add(center);cam.lookAt(center);cam.updateMatrixWorld();
      cam.zoom=1;cam.updateProjectionMatrix();
      let x1=10,x2=-10,y1=10,y2=-10;
      for(const p of bounds){
        focus.copy(p).project(cam);
        x1=Math.min(x1,focus.x);x2=Math.max(x2,focus.x);y1=Math.min(y1,focus.y);y2=Math.max(y2,focus.y);
      }
      cam.zoom=Math.min(1.857/(x2-x1),1.8/(y2-y1))*zoom;cam.updateProjectionMatrix();
      cam.projectionMatrix.elements[8]=(x1+x2)*.5*cam.zoom;
      cam.projectionMatrix.elements[9]=(y1+y2)*.5*cam.zoom+.016;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      prev=[az,el,zoom,w,h].join();
    }
    renderer.render(scene,cam);
  }
  function frame(t){
    const dt=Math.min(60,Math.max(5,t-last));last=t;step=0;
    let anim=false;
    for(const k of ['az','el','zoom']){
      const diff=dest[k]-orientation[k];
      if(Math.abs(diff)<.0003)orientation[k]=dest[k];
      else {orientation[k]+=diff*(1-Math.exp(-dt/62));anim=true}
    }
    if(lid!==open) {dirtyReflection=true;renderer.shadowMap.needsUpdate=true;
      lid=T.MathUtils.clamp(lid+Math.sign(open-lid)*dt/760,0,1);
      piano.setLid(lid*lid*(3-2*lid));anim=true;
    }
    for(const n of moving){
      const key=piano.keys[n],goal=pressed.has(n)?.068:0;
      const diff=goal-key.rotation.x;
      if(Math.abs(diff)<.001){key.rotation.x=goal;moving.delete(n)}
      else {key.rotation.x+=diff*(1-Math.exp(-dt/(goal?13:33)));anim=true}
    }
    for(let i=0;i<3;i++){
      if(pedalAmount[i]===pedalTarget[i])continue;
      pedalAmount[i]=T.MathUtils.clamp(pedalAmount[i]+Math.sign(pedalTarget[i]-pedalAmount[i])*dt/85,0,1);
      piano.pedals[i].rotation.x=pedalAmount[i]*.22;anim=true;
    }
    for(let n=21;n<90;n++){
      const amount=Math.max(piano.keys[n].rotation.x/.068,pedalAmount[2],captured.has(n)?pedalAmount[1]:0);
      const key=piano.keys[n];
      if(key.userData.lift!==amount){piano.damper(n,amount);key.userData.lift=amount}
    }
    if(w&&h)render();if(anim)invalidate();
  }
  function invalidate(){if(!step)step=requestAnimationFrame(frame)}
  const ray=new T.Raycaster(),pt=new T.Vector2();
  function keyAt(e){
    if(Math.cos(orientation.az)<.05)return;
    const rect=canvas.getBoundingClientRect();
    pt.set((e.clientX-rect.left)/w*2-1,1-(e.clientY-rect.top)/h*2);
    ray.setFromCamera(pt,cam);
    const hit=ray.intersectObjects(piano.pick,false)[0];
    if(hit){
      const first=ray.intersectObject(piano.group,true)[0];
      if(first?.object===hit.object) return hit.object.userData.midi??(-1-hit.object.userData.pedal);
    }
  }
  let drag=null;
  canvas.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    const midi=keyAt(e);
    if(midi<0){handlers.pedal(-midi-1);return}
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,az:dest.az,el:dest.el,key:!!midi,midi};
    canvas.setPointerCapture(e.pointerId);
    if(midi)handlers.on(midi);else canvas.style.cursor='grabbing';
  };
  canvas.onpointermove=e=>{
    if(!drag){canvas.style.cursor=keyAt(e)?'pointer':'grab';return}
    if(e.pointerId!==drag.id)return;
    if(drag.key){
      const n=keyAt(e);if(n!==drag.midi){handlers.off();if(n>0)handlers.on(n);drag.midi=n}return;
    }
    dest.az=drag.az-(e.clientX-drag.x)*.009;
    dest.el=T.MathUtils.clamp(drag.el+(e.clientY-drag.y)*.007,.06,1.48);invalidate();
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(e.pointerId!==drag?.id)return;
    if(drag.key)handlers.off();drag=null;canvas.style.cursor='grab';
  };
  function zoom(f){dest.zoom=T.MathUtils.clamp(dest.zoom*f,.65,2.45);invalidate()}
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0011))},{passive:false});
  container.appendChild(canvas);resize();new ResizeObserver(resize).observe(container);
  return {
    key(n,down){
      const mesh=piano.keys[n].children[0];mesh.userData.rest??=mesh.material;
      mesh.material=down?amber:mesh.userData.rest;
      if(down)pressed.add(n);else pressed.delete(n);moving.add(n);invalidate()
    },
    pedal(i,on,held){
      if(i===1 && on&&!pedalTarget[i]){captured.clear();for(const n of held)captured.add(n)}
      pedalTarget[i]=+on;invalidate()
    },
    sustain(on){pedalTarget[2]=+on;invalidate()},
    lid(){open=1-open;invalidate();return !!open},
    zoom,reset(){dest={...home};orientation.az-=Math.round((orientation.az-home.az)/(Math.PI*2))*Math.PI*2;invalidate()},
    preset(az,el,zoom){dest={az,el,zoom};invalidate()}
  };
}
