import {photo} from './photo.js';
import {soundWalls} from './soundWalls.js';
import {enhanceBarrierMaterial,createRetroreflectorMaterial} from './gemini/roadside.js';
import {RoadLight} from './roadLight.js';
import {nightCity,nearTower} from './nightCity.js';
import {glintTexture} from './wetRoad.js';
import {buildBay} from './bay.js';
import {bayOffset} from './route.js';
import {buildTunnel,tunnelAt} from './tunnel.js';
import {expressway} from './expressway.js';
import {skyline} from './city.js';
// The road and everything along it.
//
// The highway bends: every cross-section of it is placed by the same curve
// function of the distance ahead, so the tarmac, the lane lines, the rails and
// the scenery all sweep together into the distance. Nothing scrolls as a group:
// each ribbon is rebuilt from the curve every frame, and every roadside prop
// carries its own distance and walks towards the car.

import * as THREE from 'three';
import { barrier, canopy, asphaltTexture, lampVolume } from './textures.js';

export const LANE_WIDTH = 2.4;
export const LANES = [-3.6, -1.2, 1.2, 3.6];
export const ROAD_HALF = 4.8;

const AHEAD = 420;
const BEHIND = 24;
const SPAN = AHEAD + BEHIND;

const TREE_COUNT = 44;
const LAMP_STEP = 18;
const LAMPS_PER_SIDE = 25;
const LAMP_COUNT = LAMPS_PER_SIDE * 2;
const DASH_STEP = 12;

/// How far the centre of the road is pushed sideways at distance `d`.
function bend(distance, scroll) {
  const s = distance + scroll;
  return 13 * Math.sin(s * 0.011) + 4 * Math.sin(s * 0.027 + 1.7);
}

function bendSlope(distance, scroll) {
  const s = distance + scroll;
  return 13 * 0.011 * Math.cos(s * 0.011) + 4 * 0.027 * Math.cos(s * 0.027 + 1.7);
}

/// A strip that follows the road: tarmac, paint, rails. Its vertices are
/// rewritten every frame from the curve, which is what bends the whole thing.
class Ribbon {
  constructor({ segments, material, mode = 'flat', width = 0, offsetX = 0, y = 0, yTop = 0, uvScale = 0 }) {
    this.segments = segments;
    this.mode = mode;
    this.width = width;
    this.offsetX = offsetX;
    this.y = y;
    this.yTop = yTop;
    this.uvScale = uvScale;

    const count = (segments + 1) * 2;
    this.positions = new Float32Array(count * 3);
    this.uvs = new Float32Array(count * 2);

    const indices = [];
    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2));
    this.geometry.setIndex(indices);

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
    if(uvScale)this.geometry.attributes.uv.setUsage(THREE.DynamicDrawUsage);
    const normals=new Float32Array(count*3);
    for(let i=0;i<=segments;i++){
      const d=-BEHIND+i*(SPAN/segments),o=i*6;
      this.positions[o+1]=y;
      this.positions[o+4]=mode==='wall'?yTop:y;
      this.positions[o+2]=this.positions[o+5]=-d;
      this.uvs[i*4+2]=1;
      const n=o+(mode==='wall'?0:1);
      normals[n]=normals[n+3]=mode==='wall'?-1:1;
    }
    this.geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));
  }

  update(scroll) {
    const {positions:p,uvs,curve,uvScale,width,offsetX}=this;
    const tile=uvScale?1/uvScale:0;
    const s0=uvScale?((scroll%tile)+tile)%tile:0;
    for(let i=0;i<curve.length;i++){
      const x=curve[i]+offsetX;
      p[6*i]=x-width;
      p[6*i+3]=x+width;
      if(uvScale)uvs[i*4+1]=uvs[i*4+3]=(s0-p[i*6+2])*uvScale;
    }
    this.geometry.attributes.position.needsUpdate=true;
    if(uvScale)this.geometry.attributes.uv.needsUpdate=true;
  }
}

export class Highway {
  constructor(scene,random=Math.random) {
    this.random=random;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.scroll = 0;
    this.ribbons = [];
    this.curves=new Map();

    this.matrix = new THREE.Matrix4();
    this.dummy = new THREE.Object3D();

    // Terrain either side: one big plain whose colour follows the weather.
    this.terrainMat = new THREE.MeshStandardMaterial({ color: 0x4e7a3a, roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), this.terrainMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.08, -250);
    this.root.add(ground);
    this.updateBay=buildBay(this,ground);

    this.buildRoad();
    this.light=new RoadLight();
    if(photo.albedo)this.roadMat.scan=photo.albedo;
    this.light.surface=this.roadMat.map;
    this.light.bind(this.roadMat,'asphalt');
    this.light.bind(this.lineMat,'stripe');
    this.light.bind(this.railMat,'rail');
    enhanceBarrierMaterial(this.railMat);
    this.light.bind(this.shoulderMat,'shoulder');
    this.terrainMat.map=this.roadMat.map;
    this.light.bind(this.terrainMat,'sidewalk');
    this.buildDashes();
    this.buildTrees();
    this.buildLamps();
    this.city=skyline(this.root,random);
    this.light.frontage=this.root.getObjectByName('towers').material.map;
    this.updateWalls=soundWalls(this);
    this.district=nightCity(this);
    this.crossings=expressway(this.root);
    this.tunnel=0;
    this.updateTunnel=buildTunnel(this);
    this.neonTint=new THREE.Color();
    this.cool=new THREE.Color(0x87ceff);
    this.clock=0;
  }

  xAt(d) {
    return bend(d, this.scroll);
  }

  slopeAt(d) {
    return bendSlope(d, this.scroll);
  }

  buildRoad() {
    this.roadDry = new THREE.Color(0xffffff);
    this.roadWet = new THREE.Color(0x8794ad);
    this.roadMat = new THREE.MeshStandardMaterial({
      map: asphaltTexture(),
      normalMap: photo.road||null,
      normalScale: new THREE.Vector2(.47,.47),
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0
    });

    this.addRibbon({ segments: 110, material: this.roadMat, width: ROAD_HALF, y: 0, uvScale: 1 / 14 });

    this.shoulderMat = new THREE.MeshStandardMaterial({ map:this.roadMat.map,color: 0x777e89, roughness: 1 });
    this.addRibbon({ segments: 60, material: this.shoulderMat, width: ROAD_HALF + 1.3, y: -0.04, uvScale:1/12 });

    this.lineMat = new THREE.MeshStandardMaterial({
      color: 0xe8e2d2,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    for (const side of [-1, 1]) {
      this.addRibbon({
        segments: 110,
        material: this.lineMat,
        width: 0.09,
        offsetX: side * (ROAD_HALF - 0.22),
        y: 0.014
      });
    }

    this.railMat = new THREE.MeshStandardMaterial({
      map:barrier(),
      color:0xd9e1eb,
      roughness: 0.45,
      metalness: 0.08,
      side: THREE.DoubleSide
    });
    for (const side of [-1, 1]) {
      this.addRibbon({
        segments: 60,
        material: this.railMat,
        mode: 'wall',
        offsetX: side * (ROAD_HALF + 1.05),
        uvScale:1/18,
        y: -.05,
        yTop: 0.78
      });
    }
  }

  addRibbon(options) {
    const ribbon = new Ribbon(options);
    const n=options.segments;
    if(!this.curves.has(n))this.curves.set(n,new Float64Array(n+1));
    ribbon.curve=this.curves.get(n);
    this.root.add(ribbon.mesh);
    this.ribbons.push(ribbon);
    return ribbon;
  }

  buildDashes() {
    const perLine = Math.ceil(SPAN / DASH_STEP);
    const count = perLine * 3;
    const geometry = new THREE.PlaneGeometry(0.16, 3.2);
    geometry.rotateX(-Math.PI / 2);

    this.dashMat = this.lineMat;
    this.dashes = new THREE.InstancedMesh(geometry, this.dashMat, count);
    this.dashes.frustumCulled = false;
    this.dashes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.dashes);

    this.perLine=perLine;
  }

  buildTrees() {
    const trunkGeo = new THREE.CylinderGeometry(0.085, 0.17, 2.2, 6);
    trunkGeo.translate(0, 1.1, 0);
    const leafGeo = new THREE.PlaneGeometry(6.7,5.5);
    leafGeo.translate(0, 4.4, 0);

    this.trunks = new THREE.InstancedMesh(
      trunkGeo,
      new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.95 }),
      TREE_COUNT
    );
    this.leaves = new THREE.InstancedMesh(
      leafGeo,
      new THREE.MeshLambertMaterial({map:canopy(),alphaTest:.44,side:THREE.DoubleSide}),
      TREE_COUNT
    );

    for (const mesh of [this.trunks, this.leaves]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(mesh);
    }

    this.treeD = new Float32Array(TREE_COUNT);
    this.treeSide = new Float32Array(TREE_COUNT);
    this.treeOffset = new Float32Array(TREE_COUNT);
    this.treeScale = new Float32Array(TREE_COUNT);
    this.treeRot = new Float32Array(TREE_COUNT);

    for (let i = 0; i < TREE_COUNT; i++) {
      this.treeD[i] = -BEHIND + (i / TREE_COUNT) * SPAN + this.random() * 6;
      this.treeSide[i] = i % 2 === 0 ? -1 : 1;
      this.treeOffset[i] = 4.5 + this.random() * 11;
      this.treeScale[i] = 0.75 + this.random() * 0.75;
      this.treeRot[i] = this.random() * Math.PI * 2;
    }
  }

  buildLamps() {
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.13, 7, 6);
    poleGeo.translate(0, 3.5, 0);
    const armGeo = new THREE.BoxGeometry(2.2, 0.08, 0.08);
    const headGeo = new THREE.BoxGeometry(0.86, 0.15, 0.34);


    this.poleMat = new THREE.MeshStandardMaterial({ color: 0x3c424c, roughness: 0.6, metalness: 0.5 });
    this.lampOff = new THREE.Color(0x55575e);
    this.lampOn = new THREE.Color(0xffe3b0);
    this.headMat = new THREE.MeshBasicMaterial({ color: 0x55575e });
    const halo = new THREE.MeshBasicMaterial({
      map: lampVolume(),
      color: 0xffd9a0,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    this.poles = new THREE.InstancedMesh(poleGeo, this.poleMat, LAMP_COUNT);
    this.arms = new THREE.InstancedMesh(armGeo, this.poleMat, LAMP_COUNT);
    this.heads = new THREE.InstancedMesh(headGeo, this.headMat, LAMP_COUNT);


    halo.color.setHex(0xffc982);
    this.halos=new THREE.InstancedMesh(new THREE.PlaneGeometry(7.2,8.8).translate(0,-2.45,0),halo,LAMP_COUNT);
    const streak=halo.clone();
    streak.map=glintTexture();
    streak.color.setHex(0xffbe74);
    this.haze={value:0};
    halo.onBeforeCompile=shader=>{
      shader.uniforms.hwHaze=this.haze;
      shader.fragmentShader='uniform float hwHaze;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        vec2 beam=texture2D(map,vMapUv).rg;
        diffuseColor.a*=beam.x+hwHaze*beam.y;
      `);
    };
    const streakGeo=new THREE.PlaneGeometry(.82,11).rotateX(-Math.PI/2);
    this.streaks=new THREE.InstancedMesh(streakGeo,streak,LAMP_COUNT);
    this.markers=new THREE.InstancedMesh(new THREE.BoxGeometry(.055,.11,.08),
      createRetroreflectorMaterial(this.light),LAMP_COUNT);
    const markerLeft=new THREE.Color(0xe4f5ff),markerRight=new THREE.Color(0xffb448);
    for(let i=0;i<LAMP_COUNT;i++)this.markers.setColorAt(i,i%2===0?markerLeft:markerRight);
    this.markers.instanceColor.needsUpdate=true;
    for (const mesh of [this.markers,this.poles, this.arms, this.heads, this.halos,this.streaks]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(mesh);
    }

    // A single pooled light washes the cabin and paint as a pole passes.
    this.wash=new THREE.PointLight(0xffd69a,0,17,2);
    this.root.add(this.wash);
    this.lampD = new Float32Array(LAMP_COUNT);
    this.lampSide = new Float32Array(LAMP_COUNT);
    for (let i = 0; i < LAMP_COUNT; i++) {
      const k = Math.floor(i / 2);
      this.lampD[i] = -BEHIND + k * LAMP_STEP;
      this.lampSide[i] = i % 2 === 0 ? -1 : 1;
    }
  }

  update(dt, speed, weather) {
    this.scroll += speed * dt;
    const s = weather.current;
    this.city(this,s);
    this.district(s);
    this.crossings(this,s,this.clock);
    this.updateTunnel(s);
    this.updateWalls();
    this.updateBay(s,this.clock);

    for(const [segments,curve] of this.curves){
      const step=SPAN/segments;
      for(let i=0;i<=segments;i++)curve[i]=this.xAt(-BEHIND+i*step);
    }
    for(const ribbon of this.ribbons)ribbon.update(this.scroll);

    // All three dashed lines share the same heading. Derive their phase
    // from absolute distance so long runs and replay seeks cannot drift.
    const phase=this.scroll-Math.floor(this.scroll/DASH_STEP)*DASH_STEP;
    for(let i=0;i<this.perLine;i++){
      const d=-BEHIND+(i+1)*DASH_STEP-phase;
      const x=this.xAt(d);
      this.matrix.makeRotationY(-Math.atan(this.slopeAt(d)));
      for(let lane=0;lane<3;lane++){
        this.matrix.setPosition(x+(lane-1)*LANE_WIDTH,.018,-d);
        this.dashes.setMatrixAt(i+lane*this.perLine,this.matrix);
      }
    }
    this.dashes.instanceMatrix.needsUpdate=true;
    const travel=speed*dt;

    // Trees.
    for (let i = 0; i < TREE_COUNT; i++) {
      let d = this.treeD[i] - travel;
      if (d < -BEHIND || d >= AHEAD) d -= SPAN*Math.floor((d+BEHIND)/SPAN);
      this.treeD[i] = d;

      const x = this.xAt(d) + this.treeSide[i] * 14+this.treeOffset[i]*.32;
      this.dummy.position.set(x, 0, -d);
      this.dummy.rotation.set(0,-this.treeSide[i]*(.6+.1*this.treeRot[i]),0);
      this.dummy.scale.setScalar((tunnelAt(this.scroll+d)>=0||bayOffset(this.scroll+d)>=0||nearTower(this.scroll+d))?0:this.treeScale[i]);
      this.dummy.updateMatrix();
      this.trunks.setMatrixAt(i, this.dummy.matrix);
      this.leaves.setMatrixAt(i, this.dummy.matrix);
    }
    this.trunks.instanceMatrix.needsUpdate = true;
    this.leaves.instanceMatrix.needsUpdate = true;

    // Streetlights, lamp heads and wet highlights.
    let nearest=Infinity;
    for (let i = 0; i < LAMP_COUNT; i++) {
      let d = -BEHIND + Math.floor(i/2)*LAMP_STEP - this.scroll;
      const period=LAMPS_PER_SIDE*LAMP_STEP;
      d-=period*Math.floor((d+BEHIND)/period);
      this.lampD[i] = d;

      const markerD=d+LAMP_STEP/2;
      const side=this.lampSide[i];
      const markerAbs=this.scroll+markerD;
      const idx=Math.round(markerAbs/LAMP_STEP);
      const bendDelta=this.slopeAt(markerD+9)-this.slopeAt(markerD-9);
      const outerCurve=Math.abs(bendDelta)>.10&&side===-Math.sign(bendDelta);
      const staggered=((idx+(side<0?0:1))%2+2)%2===0;
      if(markerD<-6||markerD>112||bayOffset(markerAbs)>=0||tunnelAt(markerAbs)>=0||(!staggered&&!outerCurve)){
        this.matrix.makeScale(0,0,0);
      }else{
        this.matrix.makeRotationY(-Math.atan(this.slopeAt(markerD)));
        this.matrix.setPosition(this.xAt(markerD)+side*(ROAD_HALF+1.00),.825,-markerD);
      }
      this.markers.setMatrixAt(i,this.matrix);
      if(bayOffset(this.scroll+d)>=0){
        this.matrix.makeScale(0,0,0);
        for(const mesh of [this.poles,this.arms,this.heads,this.halos,this.streaks])mesh.setMatrixAt(i,this.matrix);
        continue;
      }
      const centre = this.xAt(d);
      const z = -d;
      const poleX = side * (ROAD_HALF + 1.7);

      this.matrix.makeTranslation(centre + poleX, 0, z);
      this.poles.setMatrixAt(i, this.matrix);
      this.matrix.makeTranslation(centre + poleX - side * 1.05, 6.9, z);
      this.arms.setMatrixAt(i, this.matrix);
      this.matrix.makeTranslation(centre + poleX - side * 2.1, 6.78, z);
      if(side>0 && Math.abs(d)<Math.abs(nearest))nearest=d;
      this.heads.setMatrixAt(i, this.matrix);
      const inTunnel=tunnelAt(this.scroll+d)>=0;
      if(inTunnel||d<2.2)this.matrix.makeScale(0,0,0);
      this.halos.setMatrixAt(i,this.matrix);
      if(inTunnel){
        this.matrix.makeScale(0,0,0);
      }else{
        this.matrix.makeRotationY(-Math.atan(this.slopeAt(d)));
        this.matrix.setPosition(centre+side*(ROAD_HALF-.4),.028,z);
      }
      this.streaks.setMatrixAt(i,this.matrix);
    }
    this.markers.instanceMatrix.needsUpdate=true;
    this.markers.visible=s.lamp+this.tunnel>.05||s.rain>.15;
    if(Math.abs(nearest)>LAMP_STEP/2)nearest=LAMP_STEP/2;
    const t=this.tunnel;
    this.wash.color.copy(this.lampOn).lerp(this.cool,t);
    const tint=this.neonTint.setRGB(0,0,0);
    let sum=0;
    for(let i=0;i<this.neonCount;i++){
      const light=this.neons[i],weight=Math.max(0,1-Math.abs(light.d)/28)**2;
      tint.r+=light.tint.r*weight;
      tint.g+=light.tint.g*weight;
      tint.b+=light.tint.b*weight;
      sum+=weight;
    }
    if(sum>.001)this.wash.color.lerp(tint.multiplyScalar(1/sum),Math.min(1,sum)*.7*s.night*(1-t));
    this.wash.position.set(this.xAt(nearest*(1-t)),6.75-1.6*t,-nearest*(1-t));
    this.wash.intensity=(1-t)*63*s.lamp*Math.max(0,1-(nearest/(LAMP_STEP/2))**2)**2+
      t*(35+6*Math.cos(this.scroll*Math.PI/12));
    this.poles.instanceMatrix.needsUpdate = true;
    this.arms.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;

    // Weather on the road surface, the land and the lamps.
    this.roadMat.color.copy(this.roadDry).lerp(this.roadWet, s.wet);
    this.roadMat.roughness = 0.95 - s.wet * 0.7;
    this.roadMat.metalness = s.wet * 0.3;
    this.terrainMat.color.copy(s.terrain);

    this.headMat.color.copy(this.lampOff).lerp(this.lampOn, s.lamp);
    this.halos.instanceMatrix.needsUpdate=this.streaks.instanceMatrix.needsUpdate=true;
    this.halos.visible=s.lamp+t>.04;
    this.halos.material.opacity=s.lamp*(.46+.28*s.rain);
    this.haze.value=.045+.48*s.rain+.22*Math.max(0,1-s.fogFar/190);
    this.streaks.visible=s.wet*s.lamp>.02;
    this.streaks.material.opacity=.34*s.lamp*s.wet;
  }
}
