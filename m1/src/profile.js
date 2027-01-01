export const paints=[
  ['Кармин','#e12343',0],['Лагуна','#11e7df',1],['Сакура','#ff75bc',3],
  ['Ультрафиолет','#8651ff',8],['Ледник','#eafaff',16],['Кинцуги','#ffb31b',30]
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
export function rankFor(p){
  const score=p.meters/1000+p.totalPasses*.15;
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
  const caliper=Number.isInteger(memory.caliper)&&calipers[memory.caliper]?.[2]<=totalPasses?memory.caliper:0;
  const cabin=Number.isInteger(memory.cabin)&&cabins[memory.cabin]?.[2]*1000<=meters?memory.cabin:0;
  const topSpeed=Number.isFinite(memory.topSpeed)?Math.max(0,memory.topSpeed):0;
  const bestCombo=Number.isSafeInteger(memory.bestCombo)?Math.max(0,memory.bestCombo):0;
  const runs=Number.isSafeInteger(memory.runs)?Math.max(0,memory.runs):0;
  const seen=memory.seen||1;
  const seenAll=Number.isSafeInteger(memory.seenAll)?memory.seenAll:seen+2;
  return {meters,paint,caliper,cabin,topSpeed,bestCombo,totalPasses,runs,seen,seenAll,day:memory.day,best:Number.isSafeInteger(memory.best)?memory.best:0};
}
export function save(changes){
  memory={...profile(),...changes};
  try{localStorage.setItem('weave.profile',JSON.stringify(memory))}catch{}
}
export function recordRun({topSpeed=0,topCombo=0,closePasses=0}={}){
  const p=profile();
  save({
    topSpeed:Math.max(p.topSpeed,Math.round(topSpeed)),
    bestCombo:Math.max(p.bestCombo,topCombo),
    totalPasses:p.totalPasses+Math.max(0,closePasses),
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
