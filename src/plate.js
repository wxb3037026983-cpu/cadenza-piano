import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The drawing plane uses metres across the keyboard and away from the pianist.
const up = new T.Vector3(0, 1, 0);
const point = (x, d, h) => new T.Vector3(x, h, -d);

function spruce() {
  // A cut spruce board with narrow winter growth bands and wider glued strips.
  const w = 512, h = 128;
  const pixels = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const s = i + 1.8 * Math.sin(j * Math.PI / 64) + Math.sin(i * Math.PI / 32);
      const grain = Math.pow(.5 + .5 * Math.sin(s * Math.PI / 2 + Math.sin(s * Math.PI / 8)), 7);
      const val = .99 - .11 * grain - .04 * (Math.floor(i / 64) % 2) + .012 * Math.cos(s * .39);
      const n = (j * w + i) * 4;
      pixels[n] = val * 208;
      pixels[n + 1] = val * 147;
      pixels[n + 2] = val * 82;
      pixels[n + 3] = 255;
    }
  }
  const map = new T.DataTexture(pixels, w, h);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.rotation = -.55;
  map.repeat.set(1.24, .66);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

export function addPlate(parent, outline) {
  const batches = new Map(), movable = new Map();
  function finish(name, color, metalness, roughness, options = {}) {
    const material = new T.MeshStandardMaterial({color, metalness, roughness, ...options});
    material.name = 'plate-' + name;
    batches.set(material, []);
    return material;
  }
  const wood = finish('spruce', 0xffffff, .02, .56, {map: spruce()});
  const gilding = finish('iron', 0xd8a34f, .5, .34);
  const relief = finish('gold', 0xf1c16d, .62, .26);
  const brass = finish('brass', 0xaa692c, .53, .35);
  const bridge = finish('maple', 0x66361f, .04, .48);
  const felt = finish('felt', 0x911931, .0, .96);
  const copper = finish('bass', 0xd38c51, .73, .32);
  const steel = finish('strings', 0xbbb5a7, .72, .27);
  const pin = finish('pins', 0x636266, .7, .27);
  const black = finish('dampers', 0x1d1715, .08, .28);
  const wool = finish('wool', 0xe0c7a0, .0, .93);

  function add(material, geom) {
    batches.get(material).push(geom.index ? geom.toNonIndexed() : geom);
  }
  function horizontal(material, shape, lower, upper, edge = .0015) {
    const geom = new T.ExtrudeGeometry(shape, {
      depth: upper - lower - 2 * edge,
      curveSegments: 20, bevelSegments: 2, bevelThickness: edge, bevelSize: edge,
      bevelEnabled: !!edge
    });
    add(material, geom.rotateX(-Math.PI / 2).translate(0, lower + edge, 0));
  }
  const cylinder = new T.CylinderGeometry(1, 1, 1, 6, 1, true).toNonIndexed();
  const box = new T.BoxGeometry(1, 1, 1).toNonIndexed();
  const axis = new T.Vector3();
  const q = new T.Quaternion();
  // width2 is the thickness of a rectangular rail. Wires use an open cylinder.
  function span(material, a, b, width, width2 = 0) {
    axis.subVectors(b, a);
    const length = axis.length();
    const geom = width2 ? box.clone().scale(width, width2, length)
                        : cylinder.clone().scale(width, length, width);
    if (width2) geom.rotateY(Math.atan2(axis.x, axis.z));
    else geom.applyQuaternion(q.setFromUnitVectors(up, axis.normalize()));
    add(material, geom.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
  }
  const stud = new T.CylinderGeometry(1, 1, 1, 7).toNonIndexed();
  function post(material, x, d, top, height, r) {
    add(material, stud.clone().scale(r, height, r).translate(x, top - height / 2, -d));
  }
  function strip(material, coords, y, w, t) {
    for (let i = 1; i < coords.length; i++) {
      const [x, d] = coords[i - 1], [u, v] = coords[i];
      const a = point(x, d, y), b = point(u, v, y);
      const overhang = b.clone().sub(a).normalize().multiplyScalar(w * .14);
      span(material, a.sub(overhang), b.add(overhang), w, t);
    }
  }

  // The interior of the plate is open. Both the soundboard and bridge are
  // visible through it, as well as through the round, rolled-edge apertures.
  horizontal(wood, outline, .771, .79, 0);
  const frame = new T.Shape();
  frame.moveTo(-.664, .358);
  frame.lineTo(.664, .358);
  frame.quadraticCurveTo(.681, .358, .681, .388);
  frame.lineTo(.681, .655);
  frame.bezierCurveTo(.681, 1.197, .113, 1.22, .042, 1.814);
  frame.bezierCurveTo(.0, 2.163, -.085, 2.463, -.386, 2.463);
  frame.bezierCurveTo(-.565, 2.463, -.681, 2.352, -.681, 2.13);
  frame.lineTo(-.681, .388);
  frame.quadraticCurveTo(-.681, .358, -.664, .358);

  const aperture = new T.Path();
  aperture.moveTo(-.599, .569);
  aperture.quadraticCurveTo(-.622, .569, -.622, .603);
  aperture.lineTo(-.622, 1.914);
  aperture.quadraticCurveTo(-.622, 1.986, -.557, 1.961);
  aperture.bezierCurveTo(-.31, 1.859, -.188, 1.72, -.085, 1.529);
  aperture.bezierCurveTo(.095, 1.117, .286, 1.052, .542, .787);
  aperture.quadraticCurveTo(.61, .706, .61, .597);
  aperture.quadraticCurveTo(.61, .52, .559, .52);
  aperture.lineTo(.425, .52);
  aperture.lineTo(.39, .539);
  aperture.lineTo(.128, .539);
  aperture.lineTo(.09, .554);
  aperture.lineTo(-.224, .553);
  aperture.lineTo(-.253, .569);
  aperture.closePath();
  frame.holes.push(aperture);
  const holes = [
    [-.493, 2.221, .112], [-.147, 2.229, .072], [-.303, 2.367, .045],
    [.0, 1.7, .037], [.2, 1.338, .032], [.374, 1.128, .032]
  ];
  for (const [x, d, r] of holes) {
    const cut = new T.Path();
    cut.absarc(x, d, r, 0, 2 * Math.PI, true);
    frame.holes.push(cut);
    add(relief, new T.TorusGeometry(r + .003, .004, 6, 34)
      .rotateX(-Math.PI / 2).translate(x, .864, -d));
  }
  horizontal(gilding, frame, .827, .865, .003);

  // Tapered webs with a raised, polished spine. Clearance under the webs
  // lets the copper bass courses cross above the treble plane.
  function rib(x, d, u, v, width) {
    const origin = point(x, d, 0);
    const tangent = point(u, v, 0).sub(origin);
    const length = tangent.length();
    tangent.normalize();
    const lateral = tangent.clone().cross(up);
    const local = new T.Matrix4().makeBasis(tangent, up, lateral).setPosition(origin);
    const section = new T.Shape();
    section.moveTo(0, .858);
    section.bezierCurveTo(.024, .934, .08, .938, length * .42, .94);
    section.bezierCurveTo(length * .84, .941, length - .036, .939, length, .858);
    section.lineTo(length - .054, .858);
    section.quadraticCurveTo(length - .063, .9, length - .128, .903);
    section.lineTo(.105, .903);
    section.quadraticCurveTo(.064, .903, .055, .858);
    section.closePath();
    const geom = new T.ExtrudeGeometry(section, {
      depth: width, bevelThickness: .004, bevelSize: .004, bevelSegments: 3
    });
    add(gilding, geom.translate(0, 0, -width / 2).applyMatrix4(local));
    const profile = section.getPoints(12);
    const path = profile.slice(0, 25).map(p => new T.Vector3(p.x, p.y + .004, 0).applyMatrix4(local));
    add(relief, new T.TubeGeometry(new T.CatmullRomCurve3(path), 32, .004, 6));
  }
  rib(-.261, .456, -.624, 2.122, .036);
  rib(.105, .447, -.103, 1.778, .031);
  rib(.404, .442, .296, 1.148, .028);

  // Plate bolts are seated on recessed washers, following the bent rim.
  for (const [i, p] of frame.getSpacedPoints(48).entries()) {
    if (i % 2 || i === 48) continue;
    const t = i / 48;
    const dir = frame.getTangentAt(t);
    const x = p.x - .029 * dir.y, d = p.y + .029 * dir.x;
    if (d < .413 || (x > .615 && d > .70 && d < .86)) continue;
    post(brass, x, d, .867, .004, .016);
    post(relief, x, d, .87, .004, .013);
    post(pin, x, d, .875, .006, .008);
  }
  strip(relief, [[-.66, .386], [.66, .386]], .867, .009, .005);
  strip(relief, [[-.652, .519], [-.652, 2.103]], .867, .008, .005);

  // First and last tuning positions and hitch pins in each of the four
  // sections. Each note has its own string course and separate pin geometry.
  const scales = [
    [24, -.621, -.294, .555, -.342, 2.262, -.083, 1.839],
    [23, -.223, .068, .539, -.566, 2.044, -.164, 1.767],
    [22, .142, .369, .523, -.053, 1.659, .267, 1.111],
    [19, .441, .626, .504, .334, 1.046, .61, .79]
  ];
  let note = 0;
  for (const [count, left, right, start, a, b, c, e] of scales) {
    const bass = !note;
    const height = bass ? .893 : .876;
    const saddle = [], band = [];
    strip(felt, [[left - .014, start - .043], [right + .014, start - .043]], .869, .019, .006);
    strip(brass, [[left - .013, start], [right + .013, start]], (height + .863) / 2, .013, height - .865);
    strip(relief, [[left - .014, start], [right + .014, start]], height - .001, .008, .004);

    for (let k = 0; k < count; k++, note++) {
      const t = k / (count - 1);
      const x = T.MathUtils.lerp(left, right, t);
      const endX = T.MathUtils.lerp(a, c, t);
      const endD = T.MathUtils.lerp(b, e, t) - (bass ? 0 : .14 * t * (1 - t));
      const gap = bass ? .128 : .075;
      const slope = (endX - x) / (endD - start);
      saddle.push([endX - slope * gap, endD - gap]);
      band.push([endX - slope * .036, endD - .036]);

      const voices = note < 8 ? 1 : bass ? 2 : 3;
      for (let n = 0; n < voices; n++) {
        const dx = (n - (voices - 1) / 2) * (bass ? .0052 : .0032);
        const pinX = x + dx;
        const pinD = .406 + n * .024 + (k % 2) * .012;
        const radius = bass ? .002 - .000038 * note : .00074;
        const wire = bass ? copper : steel;
        post(pin, pinX, pinD, .886, .022, .0039);
        post(steel, pinX, pinD, .887, .002, .0028);
        const head = point(pinX, start, height);
        span(steel, point(pinX, pinD, .872), head, .00082);
        const hitchD = endD + (n === 1 ? .014 : 0);
        const hitchX = endX + dx;
        post(brass, hitchX, hitchD, height + .002, height - .863, .0027);
        span(wire, head, point(hitchX, hitchD, height), radius);
      }

      // The shortest, highest strings have no damper.
      if (note < 69) {
        const d = start + (bass ? .154 : .116);
        const damperWidth = .84 * (right - left) / (count - 1);
        const len = bass ? .09 : .063;
        for (const [m, h, thick] of [[wool, .005, .01], [black, .017, .014]]) {
          const range = batches.get(m);
          if(!movable.has(m))movable.set(m,[]);
          movable.get(m).push([note+21,range.length]);
          const mid = x + slope * (d - start);
          span(m, point(mid - slope * len / 2, d - len / 2, height + h),
            point(mid + slope * len / 2, d + len / 2, height + h), damperWidth, thick);
        }
      }
    }
    strip(bridge, saddle, (height + .79) / 2, .032, height - .79 - .004);
    strip(black, saddle, height - .003, .034, .005);
    strip(felt, band, height - .003, .018, .006);
  }

  const actuators=[];
  for (const [material, geometries] of batches) {
    const mesh = new T.Mesh(mergeGeometries(geometries), material);
    mesh.name = material.name;
    mesh.receiveShadow = true;
    mesh.castShadow = material === gilding || material === bridge || material === black;
    parent.add(mesh);
    if (movable.has(material)){
      const p = mesh.geometry.attributes.position;
      const rest = p.array.slice();
      const starts=[0];
      for(const geometry of geometries)starts.push(starts.at(-1)+geometry.attributes.position.count*3);
      actuators.push((n,amount)=>{
        const id=movable.get(material)[n-21]?.[1];
        if(id===undefined)return;
        for(let k=starts[id]+1;k<starts[id+1];k+=3)p.array[k]=rest[k]+amount*.013;
        p.needsUpdate=true;
      });
    }
  }
  return (n,amount)=>{for(const apply of actuators)apply(n,amount)};
}
