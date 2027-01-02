import {liftFlash} from '../powertrain.js';
import {motor,effect,unlock,soundButton} from '../sound.js';
import * as THREE from 'three';
import {Scene} from '../scene.js';
import {VehicleKit} from '../cars.js';
import {clearHUD} from '../hud.js';
import {el} from '../ui.js';
import {paints,finishes,rims,calipers,cabins,profile,save,applyPaint,applyFinish,applyRim,applyCaliper,rankFor,challenges,unlockCount} from '../profile.js';
import {softDiscTexture} from '../textures.js';

export class GarageScene extends Scene {
  create(){
    this.root.background=new THREE.Color(0x080c20);
    this.root.fog=new THREE.FogExp2(0x080c20,.038);
    const car=this.car=new VehicleKit(4).make('coupe');
    car.rotation.y=2.36;
    this.root.add(car,new THREE.HemisphereLight(0xfffaff,0x899aff,1.8));
    for(const [x,y,z,c] of [[4,6,2,0xffeee0],[-4,3,-4,0x95cfff]]){
      const light=new THREE.DirectionalLight(c,2.1);
      light.position.set(x,y,z);
      this.root.add(light);
    }
    const floor=new THREE.Mesh(new THREE.CircleGeometry(80,96),new THREE.MeshPhongMaterial({color:0x101730,shininess:26}));
    floor.rotation.x=-Math.PI/2;
    floor.position.y=-.018;
    this.root.add(floor);
    this.rim=new THREE.MeshBasicMaterial();
    for(const r of [2.83,2.9,3.8]){
      const ring=new THREE.Mesh(new THREE.RingGeometry(r,r+(r===2.83?.025:.009),128),this.rim);
      ring.rotation.x=-Math.PI/2;
      this.root.add(ring);
    }
    this.glow=new THREE.MeshBasicMaterial({transparent:true,map:softDiscTexture(),opacity:.55,depthWrite:false,blending:THREE.AdditiveBlending});
    const halo=new THREE.Mesh(new THREE.PlaneGeometry(19,10),this.glow);
    halo.position.set(0,.15,-4);
    this.root.add(halo);
    const pool=new THREE.Mesh(new THREE.PlaneGeometry(8,7),this.glow);
    pool.rotation.x=-Math.PI/2;
    pool.position.y=.003;
    this.root.add(pool);
    const back=el('button','garage-back','‹   В меню');
    back.onclick=()=>this.game.start(this.game.menu);
    const title=el('div','garage-title','ГАРАЖ');
    const p0=profile();
    const stats=el('div','garage-stats',`${rankFor(p0)} · ${(p0.meters/1000).toFixed(1)} км · ${p0.topSpeed} км/ч · ${p0.totalPasses} обг.`);
    const goals=challenges(p0);
    const nextGoal=goals.find(g=>g.cur<g.goal);
    const goalEl=el('div','garage-goal'+(nextGoal?'':' done'),
      nextGoal?`Цель: ${nextGoal.title} · ${nextGoal.unit==='км'?nextGoal.cur.toFixed(1):Math.round(nextGoal.cur)} / ${nextGoal.goal} ${nextGoal.unit}`:'Все 4 вызова Shutoko пройдены!');
    applyPaint(car,p0.paint);
    applyFinish(car,p0.finish);
    applyRim(car,p0.rim);
    applyCaliper(car,p0.caliper);
    const panel=el('section','garage');
    const tabs=el('div','garage-tabs');
    const name=el('h2'),note=el('p'),row=el('div','swatches'),choose=el('button','duo-button primary');
    const progress=el('progress');
    panel.append(tabs,name,note,progress,row,choose);
    const rev=this.rev=el('button','rev','Держи газ');
    const camLabels=['Обзор','Диски','Выхлоп'];
    this.viewMode=0;
    this.overview=new THREE.Vector3();
    this.focus=new THREE.Vector3();
    this.target=new THREE.Vector3();
    const camBtn=el('button','garage-cam','Камера · '+camLabels[0]);
    camBtn.onclick=()=>{
      this.viewMode=(this.viewMode+1)%camLabels.length;
      camBtn.textContent='Камера · '+camLabels[this.viewMode];
      this.setView();
    };
    const sound=soundButton();
    sound.classList.add('garage-sound');
    document.getElementById('hud').append(back,title,stats,goalEl,panel,rev,camBtn,sound);
    this.rpm=900;
    this.releaseAge=1;
    this.flame=new THREE.MeshBasicMaterial({map:softDiscTexture(),color:0xff9a42,
      transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:0});
    for(const x of [-.69,-.535,.535,.69]){
      const glow=new THREE.Mesh(new THREE.PlaneGeometry(.5,.46),this.flame);
      glow.position.set(x,.32,2.18);
      car.shell.add(glow);
    }
    const press=()=>{
      if(this.gas)return;
      unlock();
      this.gas=true;
      this.running=true;
      rev.classList.add('held');
    };
    this.release=()=>{
      if(!this.gas)return;
      this.gas=false;
      if(this.rpm>4000){
        effect('lift');
        this.releaseAge=0;
        this.flame.opacity=1;
      }
      rev.classList.remove('held');
    };
    rev.onpointerdown=e=>{rev.setPointerCapture(e.pointerId);press()};
    rev.onlostpointercapture=rev.onpointercancel=rev.onpointerup=this.release;
    rev.onkeydown=e=>{if(['Space','Enter'].includes(e.code))press()};
    rev.onkeyup=rev.onblur=this.release;
    window.addEventListener('blur',this.release);
    const categories=[
      {key:'paint',title:'Кузов',items:paints,unit:'км',metric:p=>p.meters,scale:1000,apply:(i)=>applyPaint(car,i)},
      {key:'finish',title:'Лак',items:finishes,unit:'км',metric:p=>p.meters,scale:1000,apply:(i)=>applyFinish(car,i)},
      {key:'rim',title:'Диски',items:rims,unit:'км',metric:p=>p.meters,scale:1000,apply:(i)=>applyRim(car,i)},
      {key:'caliper',title:'Суппорты',items:calipers,unit:'обг.',metric:p=>p.totalPasses,scale:1,apply:(i)=>applyCaliper(car,i)},
      {key:'cabin',title:'Салон',items:cabins,unit:'км',metric:p=>p.meters,scale:1000,apply:()=>{}}
    ];
    let currentTab=categories[0];
    let choices=[];
    const preview=index=>{
      const p=profile(),cat=currentTab,[label,color,req]=cat.items[index]||cat.items[0];
      const val=cat.metric(p),need=req*cat.scale;
      const locked=val<need;
      const next=locked?cat.items[index]:cat.items.find(a=>a[2]*cat.scale>val);
      cat.apply(index);
      this.rim.color.set(color);
      this.glow.color.set(color);
      name.textContent=label;
      if(next){
        const left=cat.scale===1000?Math.ceil(next[2]*1000-val)+' м':Math.ceil(next[2]-val)+' обг.';
        note.textContent='До «'+next[0]+'» ещё '+left;
      }else{
        note.textContent='Все открыто';
      }
      progress.max=next?next[2]*cat.scale:1;
      progress.value=next?val:1;
      progress.style.accentColor=color;
      choices.forEach((b,i)=>b.setAttribute('aria-pressed',i===index));
      choose.disabled=locked||index===p[cat.key];
      choose.textContent=locked?'Откроется на '+req+' '+cat.unit:index===p[cat.key]?'Установлено':'Выбрать';
      choose.onclick=()=>{if(!locked){save({[cat.key]:index});preview(index)}};
    };
    const showTab=cat=>{
      currentTab=cat;
      tabButtons.forEach((b,i)=>b.setAttribute('aria-pressed',categories[i]===cat));
      const p=profile();
      applyPaint(car,p.paint);
      applyFinish(car,p.finish);
      applyRim(car,p.rim);
      applyCaliper(car,p.caliper);
      row.replaceChildren();
      const val=cat.metric(p);
      choices=cat.items.map(([label,color,req],i)=>{
        const b=el('button','swatch');
        b.style.backgroundColor=color;
        b.setAttribute('aria-label',label+' · '+req+' '+cat.unit);
        if(val<req*cat.scale)b.classList.add('locked');
        b.onclick=()=>preview(i);
        row.append(b);
        return b;
      });
      preview(p[cat.key]);
    };
    const tabButtons=categories.map(cat=>{
      const b=el('button','garage-tab',cat.title);
      b.onclick=()=>showTab(cat);
      tabs.append(b);
      return b;
    });
    showTab(categories[0]);
    save({seen:paints.filter(p=>p[2]*1000<=p0.meters).length,seenAll:unlockCount(p0)});
    const canvas=this.game.renderer.domElement;
    this.handlers={
      pointerdown:e=>{
        canvas.setPointerCapture(e.pointerId);
        this.drag=e.clientX;
      },
      pointermove:e=>{
        if(this.drag==null)return;
        car.rotation.y+=(e.clientX-this.drag)*.012;
        this.drag=e.clientX;
      },
      lostpointercapture:()=>this.drag=null
    };
    for(const [type,fn] of Object.entries(this.handlers))canvas.addEventListener(type,fn);
  }
  resize(w,h){
    this.viewW=w;this.viewH=h;
    const c=this.game.camera;
    c.fov=38;
    c.updateProjectionMatrix();
    const d=Math.max(8.7,8.35*h/w);
    this.overview.set(0,1.1+d*.21,d);
    this.overviewY=.65-d*(w>h?.105:.066);
    this.setView();
    c.position.copy(this.overview);
    this.focus.set(0,this.overviewY,0);
    c.lookAt(this.focus);
  }
  setView(){
    // Rotate the car along the shortest arc. Moving the camera through
    // the chassis after a manual spin would clip the bodywork.
    const wheel=this.viewMode===1;
    const angle=wheel?-1.26:-.26;
    const delta=angle-this.car.rotation.y;
    this.goalYaw=this.car.rotation.y+Math.atan2(Math.sin(delta),Math.cos(delta));
    const narrow=Math.max(1,this.viewH/this.viewW*.57);
    this.detail??=new THREE.Vector3();
    this.detail.set(wheel?-1.1:0,wheel?.77:1.04,(wheel?1:2.1)+narrow*(wheel?2.45:3.55));
    this.target.set(wheel?.94:0,wheel?.25:.22,wheel?1.32:2.1)
      .applyAxisAngle(THREE.Object3D.DEFAULT_UP,angle);
    if(!this.viewMode)this.target.set(0,this.overviewY,0);
  }
  update(dt){
    const k=-Math.expm1(-6*dt);
    if(this.drag==null){
      if(this.viewMode)this.car.rotation.y+=(this.goalYaw-this.car.rotation.y)*k;
      else if(!this.gas)this.car.rotation.y+=dt*.23;
    }
    const c=this.game.camera;
    c.position.lerp(this.viewMode?this.detail:this.overview,k);
    this.focus.lerp(this.target,k);
    c.lookAt(this.focus);
    if(!this.running)return;
    // A soft ignition limiter only cuts when the motor actually reaches it.
    if(!this.gas||this.rpm<7290)this.cut=false;
    else if(this.rpm>7580)this.cut=true;
    const target=this.gas?(this.cut?6750:7920):880;
    this.rpm+=(target-this.rpm)*-Math.expm1(-(this.gas?3.9:2.9)*dt);
    this.releaseAge+=dt;
    this.flame.opacity=Math.max(this.flame.opacity*Math.exp(-dt*26),liftFlash(this.releaseAge,dt));
    this.car.suspend((target-this.rpm)*.000003,this.gas?.004:0,0);
    const label=Math.round(this.rpm/50)*50+' RPM';
    if(this.rev.textContent!==label)this.rev.textContent=label;
    motor({speed:0,gear:1,rpm:this.rpm,throttle:this.gas&&!this.cut?1:0});
    if(!this.gas&&this.rpm<940){
      this.running=false;
      this.rev.textContent='Держи газ';
      motor(0);
    }
  }
  dispose(){
    window.removeEventListener('blur',this.release);
    motor(0);
    for(const [type,fn] of Object.entries(this.handlers))this.game.renderer.domElement.removeEventListener(type,fn);
    clearHUD();
  }
}
