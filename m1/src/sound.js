import {doppler} from './passFeel.js';
import {el} from './ui.js';
import {iconDataURI} from './icons.js';
import {Engine} from './engine.js';
let ctx,engine,enabled=true;
try { enabled=localStorage.hwSound!=='off'; } catch {}

function resume(){
  if(ctx&&enabled&&!document.hidden&&ctx.state!=='running')ctx.resume().catch(()=>{});
}
export function unlock(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!enabled||!Audio)return;
  if(ctx){resume();return}
  try{
    ctx=new Audio({latencyHint:'interactive'});
    resume();
    engine=new Engine(ctx);
    window.addEventListener('pointerdown',resume,{passive:true});
    window.addEventListener('touchend',resume,{passive:true});
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){engine.stop();ctx.suspend().catch(()=>{})}
      else resume();
    });
  }catch(err){
    ctx?.close().catch(()=>{});
    ctx=undefined;
    console.warn('Audio unavailable',err);
  }
}
export function motor(state){
  if(!engine)return;
  if(!state||!enabled||document.hidden){engine.stop();return}
  engine.drive(state);
}
export function effect(kind){
  if(enabled&&!document.hidden)engine?.effect(kind);
}
export function impactSound(){effect('impact')}

export function driveSound(run){
  if(!engine||!enabled||document.hidden)return;
  const fast=run.express?.car;
  const rushing=fast?.active&&!fast.smashed&&fast.progress<76&&!fast.yielding;
  const car=rushing?fast:run.leader||run.partner||run.opponent;
  const dx=car?car.lateral-run.playerX:0;
  const rival=car?(rushing?1.35:1)/(1+(car.d/(rushing?13:8))**2+(dx/5)**2):0;
  const closing=rushing?fast.worldSpeed-run.speed:car?.rate??run.track?.depth.v??0;
  const side=car?dx/Math.hypot(1,dx,car.d*.6):0;
  const pitch=car?doppler(-closing,car.d,dx):1;
  const {rpm,gear,shift}=run.cockpit.power;
  motor({rpm,gear,shift,speed:run.speed,boost:run.boostBlend,steer:run.playerVX/8,
    scroll:run.cockpit.highway?.scroll,tunnel:run.cockpit.highway?.tunnel,cover:run.cockpit.highway?.cover,wet:run.cockpit.weather.current.wet,wake:run.feel,rival,side,closing,pitch});
}

export function soundButton(){
  const b=el('button','tool');
  function paint(){
    b.style.backgroundImage='url("'+iconDataURI(enabled?'volume-2':'volume-x')+'")';
    b.setAttribute('aria-label',enabled?'Выключить звук':'Включить звук');
    b.setAttribute('aria-pressed',String(enabled));
  }
  b.onclick=()=>{
    enabled=!enabled;
    try{localStorage.hwSound=enabled?'on':'off';}catch{}
    unlock();
    motor(0);
    if(engine)engine.master.gain.setTargetAtTime(enabled?.84:0,ctx.currentTime,.012);
    if(enabled)effect('charge');
    paint();
  };
  paint();
  return b;
}
