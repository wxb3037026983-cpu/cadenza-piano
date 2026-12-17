import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addPlate } from './plate.js';

const PI = Math.PI, V = (x,y,z)=>new T.Vector3(x,y,z);
const mat = (color, metalness, roughness, extra={}) => new T.MeshStandardMaterial({color, metalness, roughness,...extra});
const ebony = mat(0x100f10,.32,.145), satin=mat(0x151416,.27,.25), dark=mat(0x090809,.12,.32);
const gold = mat(0xe9b558,.84,.22), bronze=mat(0xa36828,.71,.29), brass=mat(0xffda84,.78,.17);
const ivory = mat(0xe6dfd6,.06,.28), black = mat(0x100e10,.14,.245), felt=mat(0x861218,0,.88);
const walnut=mat(0x5c2f15,.15,.29), under=mat(0x35241c,.08,.54);
function mesh(group,geo,m,x=0,y=0,z=0){
  const o = new T.Mesh(geo,m); o.position.set(x,y,z); group.add(o); return o;
}
function block(group,m,x,y,z,w,h,d,r=0){
  const g = r ? new RoundedBoxGeometry(w,h,d,2,r) : new T.BoxGeometry(w,h,d);
  return mesh(group,g,m,x,y,z);
}
function rod(group,m,start,end,r,rb=r,n=16) {
  const a=V(...start),b=V(...end), axis=b.clone().sub(a), mid=a.clone().lerp(b,.5);
  const o=mesh(group,new T.CylinderGeometry(rb,r,axis.length(),n),m,...mid.toArray());
  o.quaternion.setFromUnitVectors(V(0,1,0),axis.normalize()); return o;
}
function slab(group,m,path,y,h,bevel=.002) {
  const g=new T.ExtrudeGeometry(path,{depth:h,curveSegments:40,bevelEnabled:!!bevel,bevelThickness:bevel,bevelSize:bevel,bevelSegments:3});
  return mesh(group,g.rotateX(-PI/2),m,0,y,0);
}
function side(group,m,path,x,w,bevel=.002){
  const g=new T.ExtrudeGeometry(path,{depth:w,curveSegments:14,bevelEnabled:!!bevel,bevelThickness:bevel,bevelSize:bevel,bevelSegments:3});
  return mesh(group,g.rotateY(PI/2),m,x,0,0);
}
function curve(i=0,front=.324){
  const s=new T.Shape();
  s.moveTo(-.702-i,front); s.lineTo(.702+i,front); s.lineTo(.702+i,.655);
  s.bezierCurveTo(.702+i,1.215+i*.4,.135+i,1.25,.064+i,1.82);
  s.bezierCurveTo(.022+i,2.18,-.06+i,2.49+i,-.386,2.49+i);
  s.bezierCurveTo(-.591-i,2.49+i,-.702-i,2.36+i,-.702-i,2.13);
  s.closePath();return s;
}
function rim(g,m,outer,inner,y,h,b) {
  const shape=curve(outer,.324-outer);shape.holes.push(curve(inner,.324-inner));
  return slab(g,m,shape,y,h,b);
}
function combine(group){
  const batches=new Map();
  for(const obj of [...group.children]){
    if(!obj.isMesh || obj.name || obj.material.map) continue;
    obj.updateMatrix();
    const g=obj.geometry.index?obj.geometry.toNonIndexed():obj.geometry;
    g.applyMatrix4(obj.matrix);
    if(!batches.has(obj.material)) batches.set(obj.material,[]);
    batches.get(obj.material).push(g);
    group.remove(obj);
  }
  for(const [m,arr] of batches) mesh(group,mergeGeometries(arr),m);
}
function addLegs(g){
  for(const [x,z] of [[-.643,-.192],[.643,-.192],[-.385,-2.295]]){
    // Tapered square legs with a short stepped capital
    block(g,ebony,x,.562,z,.193,.082,.207,.009);
    block(g,satin,x,.523,z,.16,.022,.166,.005);
    block(g,ebony,x,.501,z,.148,.035,.151,.006);
    const geo=new T.CylinderGeometry(.096,.048,.37,4,1);
    geo.rotateY(PI/4);mesh(g,geo,ebony,x,.301,z);
    block(g,ebony,x,.129,z,.079,.037,.079,.004);
    block(g,gold,x,.11,z,.081,.033,.081,.003);
    rod(g,bronze,[x,.075,z],[x,.096,z],.031);
    rod(g,brass,[x,.077,z],[x,.086,z],.039);
    const wheel=new T.Group();wheel.position.set(x,0,z);wheel.rotation.y=x>0?-.34:.25;g.add(wheel);
    for(const d of [-1,1]){
      block(wheel,gold,d*.021,.058,.009,.01,.05,.052,.004);
      rod(wheel,dark,[d*.027,.036,.022],[d*.045,.036,.022],.036,.036,26);
      rod(wheel,gold,[d*.037,.036,.022],[d*.046,.036,.022],.029,.029,26);
      rod(wheel,bronze,[d*.046,.036,.022],[d*.047,.036,.022],.014);
      rod(wheel,brass,[d*.047,.036,.022],[d*.05,.036,.022],.006);
    }
    combine(wheel);
  }
}
function addPedals(g,refs){
  block(g,ebony,0,.537,-.275,.257,.059,.135,.008);
  for(let d of [-1,1]){
    block(g,ebony,.08*d,.333,-.272,.042,.383,.062,.007);
    block(g,ebony,.08*d,.489,-.272,.055,.047,.074,.005);
    block(g,satin,.08*d,.176,-.272,.055,.062,.077,.004);
    rod(g,bronze,[.075*d,.141,-.32],[.155*d,.589,-.76],.008);
  }
  block(g,ebony,0,.119,-.266,.26,.086,.145,.012);
  block(g,satin,0,.084,-.259,.266,.021,.15,.006);
  for(let i=-1;i<2;i++){
    const x=i*.057;
    rod(g,gold,[x,.159,-.272],[x,.505,-.272],.0043);
    rod(g,brass,[x,.16,-.272],[x,.20,-.272],.008);
    block(g,dark,x,.114,-.192,.036,.047,.007,.002);
    const lever=new T.Group();g.add(lever);lever.position.set(x,.116,-.216);
    rod(lever,gold,[0,0,0],[i*.005,-.017,.086],.009);
    const pedal=mesh(lever,new T.SphereGeometry(1,24,12),brass,i*.005,-.019,.102);
    pedal.scale.set(.019,.008,.047);
    for(const m of lever.children){m.userData.pedal=i+1;refs.pick.push(m)}
    refs.pedals.push(lever);
  }
}
function addMark(g){
  const c=document.createElement('canvas');c.width=1024;c.height=200;
  const ctx=c.getContext('2d'); ctx.textAlign='center';ctx.fillStyle='#ffcf7e';
  ctx.font='86px "Times New Roman"';ctx.fillText('C A D E N Z A',512,158);
  ctx.strokeStyle='#ffcf7e';ctx.lineWidth=5;
  for(const d of [-1,1]){
    ctx.beginPath();ctx.moveTo(512+11*d,77);ctx.bezierCurveTo(578*d+512*(1-d),60,512+9*d,31,512+37*d,16);ctx.stroke();
    for(let i=0;i<3;i++)ctx.fillRect(512+8*d*i-1,31,2,40);
  }
  ctx.fillRect(476,32,72,4);ctx.fillRect(483,76,58,6);
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  const logo=mesh(g,new T.PlaneGeometry(.248,.049),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}),0,.807,-.164);
  logo.rotation.x=-.116;
}
function addCase(g){
  slab(g,under,curve(.046,.294),.618,.037);
  rim(g,ebony,.053,.014,.628,.33,.004);
  rim(g,walnut,.013,0,.653,.3,.0015);
  rim(g,ebony,.054,.001,.953,.01,.002);
  rim(g,satin,.054,.006,.609,.018,.003);
  rim(g,gold,.005,0,.954,.009,.0005);
  block(g,ebony,0,.628,-.16,1.51,.059,.387,.008);
  block(g,satin,0,.662,-.15,1.506,.025,.354,.004);
  block(g,ebony,0,.68,-.008,1.51,.025,.07,.004);
  block(g,ebony,0,.613,.03,1.504,.016,.013,.003);
  for(let i=-1;i<=1;i++)block(g,gold,i*.486,.691,.019,.058,.005,.011,.002);
  block(g,dark,0,.694,-.088,1.268,.011,.194);
  for(let d of [-1,1]){
    const path=new T.Shape();path.moveTo(-.028,.665);path.lineTo(-.028,.728);
    path.bezierCurveTo(-.028,.765,.018,.757,.055,.772);
    path.bezierCurveTo(.164,.819,.155,.929,.272,.959);
    path.lineTo(.329,.959);path.lineTo(.329,.619);path.lineTo(.013,.619);path.lineTo(-.028,.665);
    side(g,ebony,path,d<0?-.751:.664,.087,.005);
    block(g,ebony,d*.642,.721,-.083,.058,.074,.211,.005);
    block(g,gold,d*.641,.76,-.118,.028,.003,.043,.001);
    rod(g,bronze,[d*.641,.761,-.117],[d*.641,.764,-.117],.006);
  }
  // Fallboard, key slip, crimson felt and folded music desk
  block(g,ebony,0,.803,-.19,1.333,.161,.048,.007).rotation.x=-.116;
  block(g,ebony,0,.885,-.225,1.341,.033,.132,.008);
  block(g,satin,0,.892,-.165,1.33,.023,.021,.004);
  block(g,gold,0,.876,-.158,1.326,.003,.003);
  block(g,felt,0,.7365,-.15,1.26,.012,.015,.001);
  block(g,ebony,0,.949,-.301,1.478,.038,.107,.005);
  block(g,satin,0,.969,-.307,1.257,.011,.086,.002);
  block(g,ebony,0,.994,-.266,.951,.044,.06,.007);
  block(g,ebony,0,1.039,-.344,.89,.133,.024,.004).rotation.x=-.36;
  block(g,ebony,0,1.108,-.366,.899,.027,.03,.005);
  block(g,ebony,0,1.005,-.245,.955,.018,.015,.003);
  for(let d of [-1,1]){
    rod(g,gold,[d*.452,.994,-.293],[d*.49,.994,-.293],.008);
    block(g,brass,d*.389,1.019,-.23,.011,.005,.078,.002);
  }
  addMark(g);
}
function addKeyboard(g,refs){
  const w=1.224/52, isBlack=n=>[1,3,6,8,10].includes(n%12);
  let idx=0;
  for(let n=21;n<=108;n++){
    const b=isBlack(n),x=(idx-26+(b?0:.5))*w;
    const pivot=new T.Group();g.add(pivot);pivot.position.set(x,.722,-.16);
    let key;
    if(b) key=block(pivot,black,0,.022,.055,.0131,.022,.104,.0012);
    else {
      const left=-w/2+.00075,right=w/2-.00075;
      const shape = new T.Shape();shape.moveTo(left,-.171);shape.lineTo(right,-.171);
      shape.lineTo(right,-.11);shape.lineTo(right-(isBlack(n+1)?.0068:0),-.11);
      shape.lineTo(right-(isBlack(n+1)?.0068:0),0);
      shape.lineTo(left+(n>21&&isBlack(n-1)?.0068:0),0);
      shape.lineTo(left+(n>21&&isBlack(n-1)?.0068:0),-.11);shape.lineTo(left,-.11);shape.closePath();
      key=slab(pivot,ivory,shape,-.022,.034,.0003);
      idx++;
    }
    key.userData.midi=n;refs.keys[n]=pivot;refs.pick.push(key);
  }
}
function addTop(g,refs){
  const hinge=new T.Group();g.add(hinge);hinge.position.set(-.76,.973,0);refs.lid=hinge;
  const top=new T.Group();hinge.add(top);top.position.x=.76;
  slab(top,ebony,curve(.066,.433),0,.024,.004);
  const fold=new T.Shape();fold.moveTo(-.764,.443);fold.lineTo(.764,.443);fold.lineTo(.764,.71);
  fold.lineTo(-.764,.71);fold.closePath();
  slab(top,ebony,fold,.031,.021,.003);
  for(const x of [-.564,-.271,0,.271,.564]){
    rod(top,gold,[x-.039,.028,-.431],[x+.039,.028,-.431],.0045);
    block(top,bronze,x,.006,-.444,.043,.014,.022,.001);
  }
  for(const z of [-.553,-1.286,-2.025]){
    rod(g,gold,[-.766,.97,z-.049],[-.766,.97,z+.049],.007);
    block(g,gold,-.76,.95,z,.005,.033,.071,.001);
  }
  block(g,gold,.632,.922,-.786,.062,.018,.061,.003);
  block(top,gold,.638,-.006,-.786,.04,.01,.045,.003);
  const pole=new T.Group();g.add(pole);pole.position.set(.632,.93,-.786);
  rod(pole,ebony,[0,0,0],[0,.97,0],.018,.011);
  rod(pole,gold,[0,.968,0],[0,1,0],.0115,.009);
  rod(pole,brass,[0,0,0],[0,.044,0],.019);
  combine(pole);combine(top);
  const underside=new T.Shape(curve(.065,.433).getPoints(40).map(p=>new T.Vector2(p.x,-p.y)));
  const shader={...Reflector.ReflectorShader};
  shader.fragmentShader=shader.fragmentShader.replace('blendOverlay( base.rgb, color )','vec3(.009,.009,.011) + min(base.rgb, vec3(1.))*.14');
  const mir=new Reflector(new T.ShapeGeometry(underside),{textureWidth:640,textureHeight:480,multisample:0,shader});
  mir.rotation.x=PI/2;mir.position.y=-.0045;top.add(mir);
  refs.reflect=mir;
  refs.setLid=f=>{
    const angle=f*.586;hinge.rotation.z=angle;
    const end=V(-.76+1.398*Math.cos(angle),.966+1.398*Math.sin(angle),-.786);
    const diff=end.sub(pole.position);
    // The prop folds along the right rim as the lid is lowered.
    diff.z=-Math.sqrt(Math.max(0,.824*.824-diff.lengthSq()));
    pole.scale.y=diff.length();
    pole.quaternion.setFromUnitVectors(V(0,1,0),diff.normalize());
    pole.visible=f>.04;
  };
  refs.setLid(1);
}
export function makePiano(){
  const group=new T.Group(), fixed=new T.Group(), refs={group,keys:{},pick:[],pedals:[]};
  group.add(fixed);addLegs(fixed);addPedals(fixed,refs);addCase(fixed);addKeyboard(group,refs);
  addTop(group,refs);
  combine(fixed);refs.damper=addPlate(group,curve());
  return refs;
}
