export const paints=[
  ['Кармин','#e12343',0],['Лагуна','#11e7df',1],['Сакура','#ff75bc',3],
  ['Ультрафиолет','#8651ff',8],['Ледник','#eafaff',16],['Кинцуги','#ffb31b',30]
];
export const rims=[
  ['Серебро','#e4e8ee',0],['Графит','#6e7682',4],
  ['Бронза TE','#c89152',10],['Золото GT','#f0c14b',20]
];
export const calipers=[
  ['Кармин','#d8202c',0],['Золото','#efb324',10],
  ['Циан','#19e2ff',30],['Титан','#e6edf5',60]
];
export const cabins=[
  ['Циан','#60dcff',0],['Янтарь','#ffaa38',2],
  ['Сакура','#ff64ad',6],['Ультрафиолет','#9b6bff',14]
];
const ranks=[
  [0,'Новичок C1'],[3,'Ночной водитель'],[10,'Мастер шашек'],
  [25,'Призрак Шутоко'],[60,'Король Ванган']
];
export function challenges(p){
  return [
    {id:'rain',title:'Мастер дождя',cur:p.rainMeters/1000,goal:3,unit:'км'},
    {id:'night',title:'Ночной гонщик',cur:p.nightMeters/1000,goal:5,unit:'км'},
    {id:'combo',title:'Повелитель шашек',cur:p.bestCombo,goal:6,unit:'×'},
    {id:'speed',title:'Сверхзвук C1',cur:p.topSpeed,goal:290,unit:'км/ч'}
  ];
}
export function rankFor(p){
  const done=challenges(p).filter(c=>c.cur>=c.goal).length;
  const score=p.meters/1000+p.totalPasses*.15+done*2.5;
  let title=ranks[0][1];
  for(const [req,name] of ranks)if(score>=req)title=name;
  return title;
}
export function applyPaint(car,index){
  const color=(paints[index]||paints[0])[1];
  const mat=car.getObjectByName('paint').material;
  mat.color.set(color);
  mat.emissive.copy(mat.color).multiplyScalar(.12);
  return color;
}
export function applyRim(car,index){
  const color=(rims[index]||rims[0])[1];
  car.traverse(child=>{
    if(child.name?.startsWith('hub:'))child.material.color.set(color);
  });
  return color;
}
export function applyCaliper(car,index){
  const mesh=car.getObjectByName('caliper');
  const color=(calipers[index]||calipers[0])[1];
  if(!mesh)return color;
  mesh.material.color.set(color);
  mesh.material.emissive.copy(mesh.material.color).multiplyScalar(.18);
  return color;
}
export function cabinAccent(index){
  return (cabins[index]||cabins[0])[1];
}
export function unlockCount(p){
  return paints.filter(a=>a[2]*1000<=p.meters).length+
    rims.filter(a=>a[2]*1000<=p.meters).length+
    calipers.filter(a=>a[2]<=p.totalPasses).length+
    cabins.filter(a=>a[2]*1000<=p.meters).length;
}
export function hasNewUnlock(p){
  return unlockCount(p)>p.seenAll;
}
let memory={};
export function profile(){
  try{memory=JSON.parse(localStorage.getItem('weave.profile'))||memory}catch{}
  const meters=Number.isFinite(memory.meters)?Math.max(0,memory.meters):0;
  const totalPasses=Number.isSafeInteger(memory.totalPasses)?Math.max(0,memory.totalPasses):0;
  const paint=Number.isInteger(memory.paint)&&paints[memory.paint]?.[2]*1000<=meters?memory.paint:0;
  const rim=Number.isInteger(memory.rim)&&rims[memory.rim]?.[2]*1000<=meters?memory.rim:0;
  const caliper=Number.isInteger(memory.caliper)&&calipers[memory.caliper]?.[2]<=totalPasses?memory.caliper:0;
  const cabin=Number.isInteger(memory.cabin)&&cabins[memory.cabin]?.[2]*1000<=meters?memory.cabin:0;
  const topSpeed=Number.isFinite(memory.topSpeed)?Math.max(0,memory.topSpeed):0;
  const bestCombo=Number.isSafeInteger(memory.bestCombo)?Math.max(0,memory.bestCombo):0;
  const rainMeters=Number.isFinite(memory.rainMeters)?Math.max(0,memory.rainMeters):0;
  const nightMeters=Number.isFinite(memory.nightMeters)?Math.max(0,memory.nightMeters):0;
  const runs=Number.isSafeInteger(memory.runs)?Math.max(0,memory.runs):0;
  const seen=memory.seen||1;
  const seenAll=Number.isSafeInteger(memory.seenAll)?memory.seenAll:seen+3;
  return {meters,rainMeters,nightMeters,paint,rim,caliper,cabin,topSpeed,bestCombo,totalPasses,runs,seen,seenAll,day:memory.day,best:Number.isSafeInteger(memory.best)?memory.best:0};
}
export function save(changes){
  memory={...profile(),...changes};
  try{localStorage.setItem('weave.profile',JSON.stringify(memory))}catch{}
}
export function recordRun({topSpeed=0,topCombo=0,closePasses=0,rainMeters=0,nightMeters=0}={}){
  const p=profile();
  save({
    topSpeed:Math.max(p.topSpeed,Math.round(topSpeed)),
    bestCombo:Math.max(p.bestCombo,topCombo),
    totalPasses:p.totalPasses+Math.max(0,closePasses),
    rainMeters:p.rainMeters+Math.max(0,rainMeters),
    nightMeters:p.nightMeters+Math.max(0,nightMeters),
    runs:p.runs+1
  });
}
export class Mileage {
  saved=0;
  track(meters,flush=false){
    const delta=meters-this.saved;
    if(delta>0 && (flush||delta>=100)){
      save({meters:profile().meters+delta});
      this.saved=meters;
    }
  }
}
