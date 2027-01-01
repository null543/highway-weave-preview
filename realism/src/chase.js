import {RearView} from './mirror.js';
import * as THREE from 'three';
import {softDiscTexture} from './textures.js';
import {applyPaint,applyFinish,applyRim,applyCaliper,profile} from './profile.js';

const {clamp}=THREE.MathUtils;
const follow=(a,b,k,dt)=>a+(b-a)*-Math.expm1(-k*dt);

// The chassis follows the line of travel. The camera has a separate, slower
// lateral response, so a lane change is visible without moving the horizon.
export class Chase {
  yaw=0;
  lift=0;
  constructor(run){
    const player=this.car=run.kit.make('coupe');
    const saved=profile();
    applyPaint(player,saved.paint);
    applyFinish(player,saved.finish,run.cockpit.interior.hood);
    applyRim(player,saved.rim);
    applyCaliper(player,saved.caliper);
    const finish=player.getObjectByName('paint').material;
    const bonnet=run.cockpit.interior.hood.material[0];
    bonnet.color.copy(finish.color);
    bonnet.emissive.copy(finish.emissive);
    bonnet.envMap=finish.envMap;
    run.root.add(player);
    this.brake=player.getObjectByName('brake');
    this.tail=new THREE.MeshBasicMaterial({map:softDiscTexture(),color:0xff301e,
      blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,opacity:.48});
    this.exhaust=this.tail.clone();
    this.exhaust.color.setHex(0x5bceff);
    this.exhaust.opacity=0;
    for(const side of [-1,1]){
      const light=new THREE.Mesh(new THREE.PlaneGeometry(1.25,.64),this.tail);
      light.position.set(side*.58,.78,2.16);
      player.shell.add(light);
      const reflection=new THREE.Mesh(new THREE.PlaneGeometry(.9,3.8),this.tail);
      reflection.rotation.x=-Math.PI/2;
      reflection.position.set(side*.58,.046,3.18);
      player.add(reflection);
      const glow=new THREE.Mesh(new THREE.PlaneGeometry(.72,.5),this.exhaust);
      glow.position.set(side*.61,.32,2.21);
      player.shell.add(glow);
    }
    this.reduced=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.active=true;
    try{this.active=localStorage.getItem('hw.camera')!=='cockpit'}catch{}
    this.select(run,run.game.cockpitPreview?false:this.active);
  }
  exhaustLight(boost,flash,time){
    this.exhaust.color.setHex(flash>.18?0xff8330:0x5bceff);
    this.exhaust.opacity=Math.min(1,flash+boost*(.8+.15*Math.sin(37*time)));
  }
  select(run,active){
    this.car.visible=this.active=active;
    if(active&&this.mirror){
      this.mirror.cars.clear();
      this.mirror.timer=1;
    }
    run.cockpit.cabin.visible=!active;
    this.track=run.playerX;
    this.lift=0;
    run.cameraButton.setAttribute('aria-pressed',String(active));
    run.cameraButton.setAttribute('aria-label',active?'Вид из салона':'Вид сзади');
    run.notice?.classList.toggle('outside',active);
  }
  toggle(run){
    if(run.state!=='playing')return;
    run.game.cockpitPreview=false;
    this.select(run,!this.active);
    try{localStorage.setItem('hw.camera',this.active?'chase':'cockpit')}catch{}
  }
  update(run,dt){
    const {cockpit,playerX:x,playerVX:vx,speed,boostBlend:boost}=run;
    const {highway:road,ride}=cockpit;
    const travel=this.scroll==null?0:road.scroll-this.scroll;
    this.scroll=road.scroll;
    const heading=Math.atan2(vx,Math.max(28,speed));
    const aim=run.state==='over'?0:clamp(heading,-.19,.19);
    this.yaw=follow(this.yaw,aim,23,dt);
    const feel=run.feel;
    const motion=!this.reduced&&run.state==='playing';
    const wake=motion?feel.pressure-.55*feel.trail:0;
    const push=motion?feel.lean-.78*feel.drift:0;
    const surge=motion?feel.surge:0;
    if(!this.active){
      const eye=run.game.camera;
      eye.rotation.z+=push*.011;
      eye.position.z+=surge*.037+wake*.018;
      eye.position.y-=wake*.012;
      eye.position.x+=push*.024;
      this.mirror??=new RearView(cockpit.cabin);
      this.mirror.update(run,dt);
      return;
    }
    const car=this.car,cam=run.game.camera;
    car.position.set(road.xAt(0)+x,0,0);
    car.rotation.y=-Math.atan(road.slopeAt(0))-this.yaw;
    car.suspend(ride.roll,ride.pitch,ride.steer);
    car.rollWheels(travel);
    this.brake.visible=run.state==='over';
    this.tail.opacity=(this.brake.visible ? .96 : .44)+cockpit.weather.current.wet*.2;
    this.exhaustLight(boost,cockpit.power.flash,run.time);
    const tall=clamp((1.14-cam.aspect)/.72,0,1);
    const strength=this.reduced ? .32 : 1;
    this.track=follow(this.track,x,10,dt);
    const lag=clamp(x-this.track,-.72,.72)*strength;
    // Look over tall traffic during a cut back in front of a van.
    let lift=0;
    for(const c of run.traffic){
      if(!c.group.visible||c.d>1||c.d< -10||c.kind==='sedan')continue;
      const distance=Math.abs(c.lateral-(x-lag));
      lift=Math.max(lift,clamp((2.8-distance)*.72,0,1)*(c.kind==='truck'?1.25:.55));
    }
    this.lift=follow(this.lift,lift,lift>this.lift?13:5,dt);
    const back=7.7+tall*.7+boost*.45+.24*wake+.34*surge;
    cam.position.set(road.xAt(-back)+x-lag+push*.116,3.95+.28*tall+this.lift+ride.pitch*2-.105*surge-.065*wake,back);
    const look=7.4+tall*3;
    cam.lookAt(road.xAt(look)+x*.87+this.yaw*1.25,.84,-look);
    cam.rotation.z+=strength*(this.yaw*.063+ride.roll*.25)+push*.012;
    const fov=56+tall*20+clamp(speed/64,0,1)*4+boost*5*strength+wake*1.65+surge*1.35;
    if(Math.abs(cam.fov-fov)>.01){cam.fov=fov;cam.updateProjectionMatrix()}
    cockpit.sky.rain.position.copy(cam.position);
    cockpit.sky.rain.position.y=0;
  }
}
