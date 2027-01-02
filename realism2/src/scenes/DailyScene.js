import {DriveScene} from './DriveScene.js';
import {LANES} from '../highway.js';
import {el} from '../ui.js';
import {profile,save,recordRun} from '../profile.js';
import {unlock,motor,effect} from '../sound.js';
import {haptic} from '../haptics.js';

const today=()=>new Date().toISOString().slice(0,10);
function action(label,fn,style=''){
  const b=el('button','duo-button '+style,label);
  b.onclick=fn;
  return b;
}
function share(day,score){
  return action('Бросить вызов другу',async e=>{
    const button=e.currentTarget;
    const url=new URL(location.href);
    url.hash='daily='+day+'&score='+score;
    if(navigator.share){
      try{await navigator.share({title:'Highway Weave',text:'Трасса дня · '+score+' очк. Побьёшь?',url:url.href});return}
      catch(err){if(err.name==='AbortError')return}
    }
    try{await navigator.clipboard.writeText(url.href);button.textContent='Ссылка скопирована'}
    catch{
      const field=el('input','room-code');
      field.value=url.href;
      field.readOnly=true;
      button.replaceWith(field);
      field.select();
    }
  });
}
function card(){
  const layer=el('div','room'),box=el('section','room-card daily');
  layer.append(box);
  document.getElementById('hud').append(layer);
  return box;
}
export function openDaily(game,invite){
  if(document.querySelector('.room'))return;
  const day=today(),p=profile(),best=p.day===day?p.best:0;
  const expired=invite&&invite.get('daily')!==day;
  const target=!expired&&/^\d{1,4}$/.test(invite?.get('score'))?Number(invite.get('score')):0;
  if(invite)history.replaceState(null,'',location.pathname+location.search);
  const box=card();
  box.append(el('strong','daily-label',day.split('-').reverse().join('.')+'   /   60 СЕК'),
    el('h2','','Трасса дня'),
    el('p','','У всех одна трасса до полуночи UTC. Продержись минуту без турбо. Обгон +10, проезд вплотную ещё +25.'),
    el('strong','',expired?'Вчерашний вызов истёк':target?'Вызов друга · '+target+' очк.':'Твой рекорд · '+best),
    action('На старт',()=>{unlock();game.start(DailyScene,today()===day?target:0)},'primary'));
  if(best)box.append(share(day,best));
  box.append(action('Назад',()=>box.parentNode.remove(),'quiet'));
}

export class DailyScene extends DriveScene {
  constructor(game,target=0){
    super(game);
    // This mode goes directly to its result card, including on impact.
    this.replayEnabled=false;
    this.day=today();
    this.target=target;
    this.seed=Math.imul(Date.parse(this.day)/86400000,2654435761)>>>0;
    this.fixedWeather=[0,2,4][(this.seed>>>12)%3];
  }
  create(){
    super.create();
    this.boostButton.style.display=this.turboBar.style.display='none';
    this.hintEl.textContent='Обгон +10   ·   Вплотную +25';
    const p=profile();
    this.bestEl.textContent=this.target?'ЦЕЛЬ · '+this.target:'РЕКОРД · '+(p.day===this.day?p.best:0);
    this.nextRow=0;
    this.spawn();
  }
  spawnCoins(){}
  spawnPads(){}
  startBoost(){}
  score(){return Math.floor(this.time*(30+.275*this.time))+this.bonus}
  get progress(){return this.time*(16+.115*this.time)}
  spawn(){
    while(65+this.nextRow*67-this.progress<166){
      const n=this.nextRow++;
      let k=Math.imul(n+37,0x45d9f3b)^this.seed;
      k=Math.imul(k^(k>>>16),0x45d9f3b)>>>0;
      const a=k%4,b=(a+1+(k>>>8)%3)%4;
      for(let j=0;j<(n>0&&k%3?2:1);j++){
        const car=j?this.pools.van[n%4]:this.pools.sedan[n%6];
        car.mark=65+n*67+j*11;
        car.d=car.mark-this.progress;
        car.lateral=LANES[j?b:a];
        car.active=car.group.visible=true;
        car.passed=car.nearMissed=false;
        this.placeTrafficCar(car);
      }
    }
  }
  updateTraffic(dt){
    for(const c of this.traffic)if(c.active){
      c.worldSpeed=this.speed-16-.23*(this.time-dt/2);
      c.d=c.mark-this.progress+(this.speed-c.worldSpeed)*dt;
    }
    super.updateTraffic(dt);
  }
  update(dt){
    if(this.state!=='playing')return;
    super.update(Math.min(dt,60-this.time));
    if(this.state!=='playing')return;
    const left=Math.ceil(60-this.time);
    if(left!==this.left){
      this.left=left;
      this.coinsEl.textContent='ОСТАЛОСЬ · '+left+' с';
      if(left<=5)this.flashCoins();
    }
    if(this.time>=60)this.finish(true);
  }
  crash(){this.finish(false)}
  finish(won){
    if(this.done)return;
    this.done=true;
    this.state='result';
    motor(0);
    haptic(won?'start':'impact');
    effect(won?'charge':'impact');
    this.mileage.track(this.meters,true);
    recordRun({topSpeed:this.topSpeed,rainMeters:this.rainMeters,nightMeters:this.nightMeters,
      closePasses:this.closePasses});
    const p=profile(),score=this.score(),best=p.day===this.day?p.best:0;
    if(score>best)save({day:this.day,best:score});
    const result=this.target?score>this.target?'Вызов пройден!':score===this.target?'Ничья':'До победы ещё '+(this.target-score+1)+' очк.':
      score>best?'Новый рекорд дня!':'Рекорд дня · '+best;
    card().append(el('strong','daily-label','ТРАССА ДНЯ   /   '+this.time.toFixed(1)+' С'),
      el('h2','',won?'Финиш!':'Столкновение'),el('strong','room-number',score+' очк.'),
      el('p','',result),action('Ещё заезд',()=>this.game.start(DailyScene,this.day===today()?this.target:0),'primary'),
      share(this.day,score),action('В меню',()=>this.game.start(this.game.menu),'quiet'));
  }
}
