import {photo} from './photo.js';
import {upholstery} from './trim.js';
import {createHood} from './hood.js';
// The inside of the player's car, seen from the driver's seat.
//
// Everything is boxes and a few primitives, placed around the camera's eye
// point: dashboard and instrument binnacle, steering wheel, A-pillars, roof,
// mirror, door cards, the hood beyond the glass, and a pair of wipers. The eye
// sits at (eyeX, eyeY, eyeZ) in this group's local space; the car faces -Z.

import * as THREE from 'three';
import { instrumentTexture } from './textures.js';

export function createInterior() {
  const group = new THREE.Group();

  // Fine-grain Alcantara/leather dash top texture with contrast saddle stitching.
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 256;
  dashCanvas.height = 256;
  const dg = dashCanvas.getContext('2d');
  dg.fillStyle = '#151821';
  dg.fillRect(0, 0, 256, 256);
  let dashSeed = 4073;
  const dRand = () => ((dashSeed = Math.imul(dashSeed, 1664525) + 1013904223 >>> 0) / 4294967296);
  for (let i = 0; i < 4200; i++) {
    const shade = dRand() > 0.5 ? '#20253240' : '#0b0e1455';
    dg.fillStyle = shade;
    dg.fillRect(dRand() * 256, dRand() * 256, 2, 2);
  }
  dg.fillStyle = '#c87248';
  for (let x = 0; x < 256; x += 8) {
    dg.fillRect(x, 232, 4.5, 1.5);
    dg.fillRect(x, 239, 4.5, 1.5);
  }
  const dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;
  dashTex.wrapS = THREE.RepeatWrapping;
  dashTex.repeat.x = 3;

  const grain=upholstery();
  const mats = {
    dash: new THREE.MeshStandardMaterial({ color: 0x262733, map:grain, bumpMap:grain, bumpScale:.0005, roughness: 0.82 }),
    dashTop: new THREE.MeshStandardMaterial({ map: dashTex, bumpMap:grain, bumpScale:.0006, roughness: 0.78, metalness: 0.06 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x242832, roughness: 0.5, metalness: 0.25 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x21232a, map:grain, roughness: 0.95 }),
    wheel: new THREE.MeshStandardMaterial({ color: 0x0f1115, roughness: 0.68 }),
    dials: new THREE.MeshBasicMaterial({ map: instrumentTexture() }),
    wiper: new THREE.MeshStandardMaterial({ color: 0x08090c, roughness: 0.8 }),
    startBtn: new THREE.MeshStandardMaterial({ color: 0xd92634, emissive: 0x4a080d, roughness: 0.35, metalness: 0.3 })
  };

  const part = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // Dashboard: the body of it, then the stitched Alcantara padded top.
  if(photo.dash){
    const leather=new THREE.MeshStandardMaterial({color:0x24242a,vertexColors:true,
      normalMap:photo.leather||null,normalScale:new THREE.Vector2(.62,.62),roughness:.68});
    part(photo.dash,leather,0,0,0).name='gt-dashboard';
  }else{
    part(box(1.66, 0.3, 0.45), mats.dash, 0, 0.78, -0.58);
    part(box(1.62, 0.05, 0.5), mats.dashTop, 0, 0.945, -0.57);
  }

  // Flush windshield defroster slots and center-channel speaker grille.
  for (const dx of [-0.32, 0.34]) {
    part(box(0.42, 0.005, 0.036), mats.wiper, dx, 0.971, -0.73);
  }
  part(box(0.232, 0.004, 0.122), mats.trim, 0.14, 0.970, -0.63);
  part(box(0.22, 0.006, 0.11), mats.wiper, 0.14, 0.971, -0.63);

  // Instrument binnacle in front of the driver.
  part(box(0.46, 0.12, 0.17), mats.dash, -0.3, 1.0, -0.7);
  const dials = part(new THREE.PlaneGeometry(0.36, 0.13), mats.dials, -0.3, 0.995, -0.602);
  dials.rotation.x = -0.35;

  // Modern GT centre console: metallic deck, compact selector, drive dial and start button.
  part(box(0.24, 0.36, 1.1), mats.dash, 0.1, 0.58, 0.0);
  part(box(0.26, 0.05, 0.5), mats.trim, 0.1, 0.78, -0.2);
  part(box(0.25, 0.012, 0.56), mats.wiper, 0.1, 0.808, -0.16);
  const selector = part(box(0.048, 0.065, 0.06), mats.wheel, 0.1, 0.855, -0.19);
  selector.rotation.x = 0.18;
  const cap = part(box(0.044, 0.012, 0.05), mats.trim, 0.1, 0.888, -0.185);
  cap.rotation.x = 0.18;
  part(new THREE.CylinderGeometry(0.026, 0.028, 0.016, 20), mats.trim, 0.1, 0.822, -0.06);
  part(new THREE.TorusGeometry(0.027, 0.0025, 6, 24).rotateX(Math.PI / 2), mats.trim, 0.1, 0.829, -0.06);
  part(new THREE.CylinderGeometry(0.017, 0.017, 0.007, 16), mats.trim, 0.02, 0.816, -0.27);
  part(new THREE.CylinderGeometry(0.014, 0.014, 0.009, 16), mats.startBtn, 0.02, 0.818, -0.27);

  // Steering wheel: rim, spokes, hub. The whole group turns on its own Z.
  const wheel = new THREE.Group();
  wheel.position.set(-0.3, 0.9, -0.27);
  wheel.rotation.x = -0.32;
  group.add(wheel);

  // Sculpted leather rim, with a continuous seam and a top centre marker.
  const alloy = new THREE.MeshStandardMaterial({ color: 0x92969b, metalness: 0.42, roughness: 0.34 });
  const thread = new THREE.MeshStandardMaterial({ color: 0xcf5835, emissive: 0x441505 });
  const mount = (geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    wheel.add(mesh);
    return mesh;
  };
  const rimGeo = new THREE.TorusGeometry(0.18, 0.022, 16, 96);
  const pos = rimGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const angle = Math.atan2(y, x);
    const grip = Math.exp(-Math.pow((angle - 0.32) / 0.18, 2)) +
      Math.exp(-Math.pow((angle - Math.PI + 0.32) / 0.18, 2));
    const inset = 0.013 * grip * Math.max(0, (0.18 - Math.hypot(x, y)) / 0.022);
    // An oval, thumb-padded cross-section: flatter on the face, deeper at the grip.
    pos.setXYZ(i, x - inset * Math.cos(angle), y - inset * Math.sin(angle) +
      0.018 * Math.pow(Math.max(0, -Math.sin(angle)), 16),
      z * (0.86 + 0.06 * grip) + 0.0014);
  }
  rimGeo.computeVertexNormals();
  const leather = document.createElement('canvas');
  leather.width = 512;
  leather.height = 64;
  const ctx = leather.getContext('2d');
  const leatherGrain = ctx.createLinearGradient(0, 0, 0, 64);
  leatherGrain.addColorStop(0, '#17181b');
  leatherGrain.addColorStop(.16, '#303134');
  leatherGrain.addColorStop(.5, '#343437');
  leatherGrain.addColorStop(.84, '#2a2b2e');
  leatherGrain.addColorStop(1, '#141518');
  ctx.fillStyle = leatherGrain;
  ctx.fillRect(0, 0, 512, 64);
  let poreSeed = 91173;
  const pore = () => ((poreSeed = Math.imul(poreSeed, 1664525) + 1013904223 >>> 0) / 4294967296);
  for (let i = 0; i < 9000; i++) {
    const x = pore() * 512, y = pore() * 64;
    ctx.fillStyle = i % 3 ? '#0000002c' : '#ffffff15';
    ctx.fillRect(x, y, pore() > .8 ? 2 : 1, 1);
  }
  for (let i = 0; i < 190; i++) {
    const x = pore() * 512, y = pore() * 64;
    ctx.strokeStyle = '#0d0e1155';
    ctx.lineWidth = .7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 2 + pore() * 5, y + (pore() - .5) * 4);
    ctx.stroke();
  }
  // Double saddle-stitch welt along the seam, with a recessed groove and raised thread.
  ctx.fillStyle = '#0a0b0eaa';
  ctx.fillRect(0, 22, 512, 3);
  ctx.fillStyle = '#ffffff16';
  ctx.fillRect(0, 20, 512, 1);
  for (let x = 0; x < 512; x += 7) {
    ctx.fillStyle = '#9b4d2d';
    ctx.fillRect(x, 21, 4.5, 1.2);
    ctx.fillStyle = '#e07a48';
    ctx.fillRect(x + .4, 20.8, 3.7, .9);
  }
  for (let x = 0; x < 512; x += 7) {
    ctx.fillStyle = '#7f3f27';
    ctx.fillRect(x + 3, 24.4, 4.2, 1);
  }
  ctx.fillStyle = '#0b0c0fbb';
  ctx.fillRect(0, 44, 512, 1);
  // Raised twelve-o'clock centring marker, bound with two pitch lines.
  ctx.fillStyle = '#b85f3c';
  ctx.fillRect(124, 0, 8, 64);
  ctx.fillStyle = '#e58a58';
  ctx.fillRect(126, 0, 2, 64);
  ctx.fillStyle = '#141519';
  ctx.fillRect(122, 0, 2, 64);
  ctx.fillRect(134, 0, 2, 64);
  // Grip shadows wrap across the UV seam at three o'clock.
  for(const x of [16,240,528]){
    const shadow=ctx.createLinearGradient(x-32,0,x+32,0);
    shadow.addColorStop(0,'#00000000');
    shadow.addColorStop(.22,'#020308b8');
    shadow.addColorStop(.78,'#020308b8');
    shadow.addColorStop(1,'#00000000');
    ctx.fillStyle=shadow;
    ctx.fillRect(x-32,0,64,64);
  }
  const skin = new THREE.CanvasTexture(leather);
  skin.colorSpace = THREE.SRGBColorSpace;
  skin.anisotropy = 4;
  const rimMaterial = new THREE.MeshStandardMaterial({
    map: skin, bumpMap: skin, bumpScale: 0.0007,
    roughness: 0.6, metalness: 0.02, emissive: 0x0b0705
  });
  if(photo.leather){
    rimMaterial.normalMap=photo.leather;
    rimMaterial.normalScale.set(.42,.42);
    rimMaterial.bumpMap=null;
  }
  mount(rimGeo, rimMaterial);

  const blade = new THREE.Shape();
  blade.moveTo(0.03, 0.017);
  blade.lineTo(0.17, 0.027);
  blade.lineTo(0.17, -0.012);
  blade.quadraticCurveTo(0.10, -0.018, 0.035, -0.044);
  blade.closePath();
  const spokeGeo = new THREE.ExtrudeGeometry(blade, { depth: 0.014, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3 });
  const button = box(0.027, 0.011, 0.006);
  for (const side of [-1, 1]) {
    mount(spokeGeo, mats.trim, 0, 0, -0.008).scale.x = side;
    mount(box(0.105, 0.004, 0.006), alloy, side * 0.105, -0.019, 0.011).rotation.z = side * 0.18;
    for (const y of [-0.005, 0.01]) mount(button, mats.wheel, side * 0.112, y, 0.013);
    mount(box(0.012, 0.113, 0.014), alloy, side * 0.032, -0.103).rotation.z = -side * 0.22;
  }
  mount(new THREE.SphereGeometry(1, 40, 20), mats.wheel, 0, -0.006, 0.006).scale.set(0.079, 0.068, 0.032);
  mount(new THREE.TorusGeometry(0.019, 0.0016, 8, 40), alloy, 0, 0, 0.037);
  for (const x of [-0.006, 0, 0.006]) mount(box(0.003, 0.014, 0.002), thread, x, 0, 0.039).rotation.z = -0.35;

  // Rounded instrument brow and recessed centre vents.
  const brow = part(new THREE.SphereGeometry(1, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), mats.dash, -0.3, 0.968, -0.66);
  brow.scale.set(0.275, 0.117, 0.17);
  brow.scale.z = 0.13;
  dials.position.set(-0.3, 1.005, -0.501);
  part(box(0.32, 0.069, 0.022), mats.wiper, 0.105, 0.888, -0.346);
  for (let i = 0; i < 5; i++) part(box(0.31, 0.004, 0.013), mats.trim, 0.105, 0.864 + i * 0.012, -0.33);
  part(box(0.009, 0.064, 0.017), alloy, 0.105, 0.888, -0.327);
  part(box(1.58, 0.004, 0.008), thread, 0, 0.931, -0.319);

  // A-pillars framing the windscreen, inner weather seals and tweeter pods.
  const pillar = (side) => {
    const mesh = new THREE.Mesh(box(0.075, 0.68, 0.1), mats.roof);
    mesh.position.set(side * 0.74, 1.225, -0.59);
    mesh.rotation.x = 0.6;
    mesh.rotation.z = side * 0.215;
    group.add(mesh);

    const seal = new THREE.Mesh(box(0.022, 0.68, 0.03), mats.wiper);
    seal.position.set(side * 0.7, 1.225, -0.62);
    seal.rotation.x = 0.6;
    seal.rotation.z = side * 0.215;
    group.add(seal);

    part(new THREE.CylinderGeometry(0.027, 0.029, 0.02, 16).rotateX(Math.PI / 2), mats.wiper, side * 0.79, 1.045, -0.49);
    part(new THREE.TorusGeometry(0.024, 0.0025, 6, 20), alloy, side * 0.79, 1.045, -0.478);
  };
  pillar(-1);
  pillar(1);

  // Roof, header above the glass.
  part(box(1.7, 0.1, 0.2), mats.roof, 0, 1.56, -0.46);
  part(box(1.7, 0.07, 1.9), mats.roof, 0, 1.6, 0.35);

  // Door cards, sills, armrests and satin alloy handles extended forward to meet the firewall.
  for (const side of [-1, 1]) {
    part(box(0.06, 0.56, 2.0), mats.dash, side * 0.87, 0.72, 0.10);
    part(box(0.09, 0.055, 2.0), mats.trim, side * 0.85, 0.985, 0.10);
    part(box(0.16, 0.34, 0.30), mats.dash, side * 0.82, 0.86, -0.76);
    part(box(0.08, 0.065, 0.95), mats.wheel, side * 0.825, 0.78, -0.05);
    part(box(0.022, 0.024, 0.13), alloy, side * 0.835, 0.915, -0.26);
  }

  const hood=createHood();
  group.add(hood);
  // Full-width cowl scuttle tray and lower firewall bulkhead sealing the hood-to-cabin seam.
  part(box(1.92,.12,.22),mats.wiper,0,.902,-.88);
  part(box(1.92,.44,.18),mats.dash,0,.70,-.84);

  function wiper(x){
    const mount=new THREE.Group(),arm=new THREE.Group();
    mount.position.set(x,.974,-.844);
    mount.rotation.x=.58;
    mount.add(arm);
    group.add(mount);
    arm.rotation.z=.035;
    const link=new THREE.Mesh(box(.35,.009,.012),mats.trim);
    link.position.set(.175,.004,0);
    const blade=new THREE.Mesh(box(.49,.013,.012),mats.wiper);
    blade.position.set(.36,.014,-.006);
    arm.add(link,blade);
    return arm;
  }
  const wiperL=wiper(-.61),wiperR=wiper(.105);

  return {
    hood,
    padding:mats.dash,
    group,
    wheel,
    rimMaterial,
    wiperL,
    wiperR,
    eyeX: -.3,
    eyeY: 1.21,
    eyeZ: .1
  };
}
