export const paints=[
  ['Кармин','#e12343',0],['Лагуна','#11e7df',1],['Сакура','#ff75bc',3],
  ['Ультрафиолет','#8651ff',8],['Ледник','#eafaff',16],['Кинцуги','#ffb31b',30]
];
export function applyPaint(car,index){
  const color=(paints[index]||paints[0])[1];
  const mat=car.getObjectByName('paint').material;
  mat.color.set(color);
  mat.emissive.copy(mat.color).multiplyScalar(.12);
  return color;
}
let memory={};
export function profile(){
  try{memory=JSON.parse(localStorage.getItem('weave.profile'))||memory}catch{}
  const meters=Number.isFinite(memory.meters)?Math.max(0,memory.meters):0;
  const paint=Number.isInteger(memory.paint)&&paints[memory.paint]?.[2]*1000<=meters?memory.paint:0;
  return {meters,paint,seen:memory.seen||1,day:memory.day,best:Number.isSafeInteger(memory.best)?memory.best:0};
}
export function save(changes){
  memory={...profile(),...changes};
  try{localStorage.setItem('weave.profile',JSON.stringify(memory))}catch{}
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
