import {profile} from './profile.js';
import {RaceClock} from './motion.js';
import {Peer} from './peer.js';
import {el} from './ui.js';
import {unlock} from './sound.js';
import {DuoScene} from './scenes/DuoScene.js';

export function button(text,action,style=''){
  const b=el('button','duo-button '+style,text);
  b.onclick=action;
  return b;
}
const clean=str=>str.toUpperCase().replace(/[^A-Z2-9]/g,'').slice(0,8);
const setCode=code=>history.replaceState(null,'',location.pathname+location.search+(code?'#room='+code:''));
function identity(code){
  const key='weave-seat-'+code;
  try{return sessionStorage.getItem(key)||crypto.randomUUID()}catch{return crypto.randomUUID()}
}
async function request(data){
  const ctrl=new AbortController();
  const timer=setTimeout(()=>ctrl.abort(),4500);
  try{
    const r=await fetch('/api/duo',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(data),signal:ctrl.signal,cache:'no-store'});
    const s=await r.json();
    if(!r.ok)throw Object.assign(new Error(s.error||'Ошибка подключения'),{fatal:r.status<500});
    return s;
  }finally{clearTimeout(timer)}
}

export class Link {
  constructor(game,id,initial,lobby){
    this.game=game;
    this.id=id;
    this.s=initial;
    this.lobby=lobby;
    this.x=initial.players[initial.seat].x;
    this.received=performance.now();
    this.clock=new RaceClock();
    this.peer=new Peer(this);
    this.lag=0;
    this.retry=0;
    this.before=game.weather;
    this.accept(initial);
  }
  accept(s){
    if(s.round!==this.s.round||s.phase!==this.s.phase){
      this.motion=null;
      this.fast=null;
      this.lastTarget=null;
      this.peer.samples.length=0;
      this.peer.frame=null;
      this.peer.lastPacket=-Infinity;
    }
    this.s=s;
    this.received=performance.now();
    this.retry=0;
    if(s.phase==='lobby')this.lobby(s,this);
    else if(this.game.scene.round!==s.round){
      this.game.weather=s.weather;
      this.game.start(DuoScene,this);
    }
  }
  steer(scene){
    const frame=this.motion={t:scene.time,x:scene.playerX,vx:scene.playerVX,
      target:scene.targetX,power:scene.boostBlend};
    this.x=frame.x;
    this.peer.send(frame);
    if(this.peer.active||this.retry||this.closed)return;
    const now=performance.now();
    const meta={code:this.s.code,id:this.id,seat:this.s.seat,round:this.s.round};
    // Keep input independent from the heartbeat. Bound both paths to avoid
    // building a queue on slow links, and never retry obsolete positions.
    if(this.lastTarget==null)this.lastTarget=frame.target;
    if(!this.posting && this.lastTarget!==frame.target && now-(this.lastPost||0)>95){
      this.lastTarget=frame.target;
      this.lastPost=now;
      this.posting=true;
      request({...meta,act:'steer',x:this.x,motion:frame})
        .catch(()=>{}).finally(()=>{this.posting=false});
    }
    if(!this.reading && now-this.received>55 && now-(this.lastRead||0)>92){
      this.lastRead=now;
      this.reading=true;
      request({...meta,act:'sample'}).then(data=>{
        if(this.s.round===data.round && this.s.phase==='drive' && data.frame)this.fast=data.frame;
      }).catch(()=>{}).finally(()=>{this.reading=false});
    }
  }
  queue(act){
    this.pending={act,round:this.s.round,phase:this.s.phase};
    if(!this.busy)this.tick();
  }
  async tick(){
    if(this.closed||this.busy)return;
    clearTimeout(this.timer);
    this.busy=true;
    const start=performance.now();
    const op=this.pending||{act:'sync',round:this.s.round};
    this.pending=null;
    try{
      const data=await request({...op,id:this.id,code:this.s.code,x:this.x,
        motion:this.motion,...this.peer.metadata});
      if(this.closed)return;
      const end=performance.now();
      this.httpRTT=end-start;
      this.clock.sync(data,start,end);
      this.lag=this.clock.age(data,end);
      this.peer.negotiate(data).catch(()=>{});
      this.accept(data);
    }catch(e){
      if(this.closed)return;
      if(e.fatal){this.exit(e.message);return}
      if(!this.pending && op.act!=='sync')this.pending=op;
      this.retry++;
      if(this.s.phase==='lobby')this.lobby(this.s,this);
    }finally{
      this.busy=false;
      const interval=this.s.phase==='drive'?(this.peer.active?196:85):this.s.players.length===2?360:650;
      const wait=this.retry?450:this.pending?0:Math.max(12,interval-performance.now()+start);
      if(!this.closed)this.timer=setTimeout(()=>this.tick(),wait);
    }
  }
  exit(error){
    if(this.closed)return;
    clearTimeout(this.timer);
    this.closed=true;
    this.peer.close();
    if(!error)request({id:this.id,code:this.s.code,act:'leave'}).catch(()=>{});
    this.game.weather=this.before;
    setCode('');
    this.game.start(this.game.menu);
    if(error)openDuo(this.game,'',error);
  }
}

export function openDuo(game,invite='',notice=''){
  const hud=document.getElementById('hud');
  const layer=el('div','room'),box=el('div','room-card');
  layer.append(box);hud.append(layer);
  // GitHub Pages serves static files only. Keep the existing room backend
  // and invitations on the same origin to avoid splitting a pair of drivers.
  if(location.hostname==='null543.github.io'){
    const server=new URL('https://highway-weave-543.defakt970.chatgpt.site/');
    if(clean(invite))server.hash='room='+clean(invite);
    box.append(el('strong','daily-label','HIGHWAY WEAVE  /  ОНЛАЙН'),
      el('h2','','С другом'),
      el('p','',invite?'Открой приглашение на сервере игры.':'На сервере игры выбери «С другом». Гараж и рекорды тестовой версии останутся здесь.'),
      button('Открыть сервер игры',()=>location.assign(server.href),'primary'),
      button('Назад',()=>{setCode('');layer.remove()},'quiet'));
    return;
  }
  let link,busy=false,closed=false;
  const close=()=>{
    closed=true;
    if(link)link.exit();
    else{setCode('');layer.remove()}
  };
  const entry=el('input','room-code');
  entry.placeholder='Код комнаты';
  entry.autocomplete='off';entry.maxLength=9;
  entry.setAttribute('aria-label','Код комнаты');
  entry.value=clean(invite);
  entry.oninput=()=>{entry.value=clean(entry.value)};
  entry.onkeydown=e=>{if(e.key==='Enter')connect('join')};
  const info=el('p','',notice||'Создай комнату и отправь другу ссылку или введи его код.');
  async function connect(act){
    if(busy)return;
    const code=clean(entry.value);
    if(act==='join'&&code.length!==8){info.textContent='В коде должно быть 8 символов';return}
    busy=true;unlock();
    info.textContent='Подключение…';
    const id=act==='create'?crypto.randomUUID():identity(code);
    try{
      const s=await request({act,code,id,density:game.density,weather:game.weather,paint:profile().paint});
      if(closed)return;
      try{sessionStorage.setItem('weave-seat-'+s.code,id)}catch{}
      setCode(s.code);
      link=new Link(game,id,s,lobby);
      link.tick();
    }catch(e){
      info.textContent=e.fatal?e.message:'Сервер не ответил. Нажми ещё раз.';
    }finally{busy=false}
  }
  const join=button('Войти по коду',()=>connect('join'),invite?'primary':'');
  const create=button('Создать комнату',()=>connect('create'),invite?'':'primary');
  box.append(el('h2','','С другом'),info,...(invite?[entry,join,create]:[create,entry,join]),
    el('div','peer-note','Играй с теми, кому доверяешь. При прямом соединении друг может увидеть твой IP-адрес.'),
    button('В меню',close,'quiet'));
  const status=el('p'),ready=button('Готов к старту',()=>{unlock();link.queue('ready')},'primary');
  const copy=button('Скопировать ссылку',async()=>{
    try{await navigator.clipboard.writeText(location.href);copy.textContent='Ссылка скопирована'}
    catch{window.prompt('Скопируй ссылку',location.href)}
  });
  const share=button('Поделиться',async()=>{
    try{await navigator.share({title:'Highway Weave',text:'Поехали вместе!',url:location.href})}catch{}
  });
  function lobby(s,net){
    if(!status.parentNode){
      box.replaceChildren(el('h2','','Комната · '+({120:'Редкий',72:'Плотный'}[s.spacing]||'Обычный')+' трафик'),el('strong','room-number',s.code),status,
        ready,copy,...(navigator.share?[share]:[]),button('Выйти',close,'quiet'));
    }
    const friend=s.players[1-s.seat], me=s.players[s.seat];
    status.textContent=net.retry?'Восстанавливаем связь…':!friend?'Ждём друга. Отправь ему ссылку.':
      friend.age>4000?'Друг потерял связь':friend.ready?'Друг готов к старту':'Друг подключился';
    ready.hidden=!friend;
    ready.disabled=me.ready||friend?.age>4000;
    ready.textContent=me.ready?'Ждём друга…':'Готов к старту';
  }
}
