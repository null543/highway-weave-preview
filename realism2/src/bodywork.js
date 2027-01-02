import {photo} from './photo.js';
import * as THREE from 'three';

const graphite=0x10141b, chrome=0xb9c5cc, satin=0x596774, red=0xff2036;

// All details are baked into the existing material batches. Dimensions in metres.
export function finishBody({kind,add,box,shell,w,rear,axles,r,glass}){
  const coupe=kind==='coupe',truck=kind==='truck',van=kind==='van'||kind==='cargo';
  const cargo=kind==='cargo',sport=kind==='cross',wagon=kind==='wagon';
  const axis=new THREE.Vector3(0,0,1);
  function bar(color,a,b,width,height=width,lit=false){
    const from=new THREE.Vector3(...a),to=new THREE.Vector3(...b);
    const dir=to.clone().sub(from);
    const g=new THREE.BoxGeometry(width,height,dir.length());
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(axis,dir.normalize()));
    add(g,color,...from.lerp(to,.5).toArray(),lit);
  }
  function round(color,x,y,z,width,height,depth){
    add(new THREE.SphereGeometry(1,12,6).scale(width,height,depth),color,x,y,z);
  }
  if(truck){
    // Wind deflector, grille, side impact bars and a reflective cargo chevron.
    shell(null,[[2.41,.89,-3.56,-1.92,.17],[2.65,.91,-3.25,-1.84,.16],[3.02,1,-2.14,-1.77,.12]]);
    box(graphite,0,1.08,-3.907,1.5,.58,.04);
    for(let i=0;i<5;i++)box(satin,0,.85+i*.106,-3.935,1.45,.03,.024);
    box(satin,0,.36,3.98,2.14,.11,.08);
    for(const s of [-1,1]){
      box(graphite,s*.79,.5,3.91,.54,.32,.11);
      box(0xe73d24,s*.81,.38,4.027,.46,.045,.02,true);
      box(chrome,s*1.155,3.1,1.13,.052,.054,5.55);
      box(null,s*1.16,1.42,1.14,.025,.27,5.5);
      box(graphite,s*1.16,1.22,1.14,.026,.067,5.5);
      for(let j=0;j<3;j++){
        const z=1.6+j*.42;
        bar(null,[s*1.168,1.54,z],[s*1.168,2.46,z+.68],.025,.23);
      }
      for(const y of [.36,.61])box(satin,s*1.015,y,-.19,.084,.093,2.48);
      for(const z of [-1.17,.77])box(graphite,s*.98,.61,z,.08,.54,.11);
      for(const z of [-1.56,3.78])box(null,s*1.154,2,z,.042,2.19,.094);
      for(let j=0;j<5;j++)box(j%2?0xd12626:0xf0f0d7,s*(.18+.197*j),1,3.982,.19,.075,.02);
      box(null,s*.565,2.59,3.977,1.02,.16,.026);
      box(graphite,s*1.09,1.16,-2.74,.026,.065,.37);
      bar(graphite,[s*1.03,1.51,-3.41],[s*.978,2.22,-3.31],.095);
      box(graphite,s*1.115,1.73,-3.55,.14,.41,.13);
      box(chrome,s*1.115,1.73,-3.477,.11,.35,.024);
    }
    return;
  }
  // Body-coloured A and C pillars follow the rake of each greenhouse.
  const belt=van?.949:coupe?.93:sport?1.013:.951;
  const roof=van?1.806:coupe?1.318:sport?1.603:wagon?1.505:1.415;
  const bottom=van?.929:coupe?.847:sport?.884:wagon?.87:.845;
  const top=van?.838:coupe?.666:sport?.725:wagon?.735:.689;
  const front=van?-1.69:coupe?-1.06:-1.22;
  const back=van?1.973:coupe?1.562:sport?1.774:wagon?1.755:1.475;
  const a=van?-.93:coupe?-.24:sport?-.41:-.38;
  const c=van?1.86:coupe?.58:sport?1.28:wagon?1.55:.59;
  if(cargo){
    shell(null,[[.942,.948,-.36,2.13,.13],[1.68,.899,-.36,2.061,.12],[1.814,.854,-.33,1.993,.1]]);
    box(graphite,0,1.365,2.102,.02,.84,.065);
    box(graphite,.15,1.083,2.142,.19,.055,.04);
  }
  if(sport){
    shell(glass,[[.96,.91,-1.34,1.94,.18],[1.25,.84,-1,1.81,.18],[1.59,.738,-.51,1.41,.16]]);
    shell(null,[[1.57,.757,-.53,1.5,.14],[1.64,.728,-.45,1.35,.17],[1.678,.61,-.3,1.17,.19]]);
    box(graphite,0,1.57,1.48,1.55,.066,.235);
    box(satin,0,.286,2.04,1.27,.086,.055);
  }
  if(coupe){
    // Low nose, sculpted intakes and a three-piece diffuser.
    box(graphite,0,.786,2.105,.273,.075,.026);
    bar(chrome,[-.072,.805,2.125],[0,.753,2.125],.018);
    bar(chrome,[.072,.805,2.125],[0,.753,2.125],.018);
    for(let i=-5;i<=5;i++)box(satin,i*.071,.327,2.09,.009,.121,.011);
    for(let j=0;j<4;j++)box(satin,0,.307+j*.038,-2.103,1.04,.012,.014);
    box(graphite,0,.31,-2.072,1.19,.147,.043);
    box(0xff3527,0,1.032,1.467,.56,.021,.023,'brake');
    for(let i=0;i<6;i++)box(satin,0,1.007+i*.042,1.488-i*.099,1.15,.006,.014);
  }else if(!van){
    box(graphite,0,.476,-rear-.013,1.33,.227,.042);
    for(let i=0;i<3;i++)box(satin,0,.41+i*.067,-rear-.04,1.22,.013,.01);
    if(!wagon&&!sport)box(null,0,.98,1.84,1.58,.044,.16);
  }
  for(const s of [-1,1]){
    const pillar=(color,z,z2,thickness)=>bar(color,[s*bottom,belt,z],[s*top,roof,z2],thickness);
    pillar(null,front,a,.089);
    pillar(null,back,c,coupe?.114:.111);
    if(wagon||sport||van){
      // Wrap the pillars around the radiused rear quarter windows.
      bar(null,[s*(bottom-.059),belt,back+.063],[s*(top-.064),roof,c+.075],.137);
    }
    pillar(graphite,coupe?.438:van?-.31:.127,coupe?.329:van?-.31:.204,.07);
    if(wagon||sport||van&&!cargo)pillar(graphite,van?.893:1.042,van?.893:.908,.068);
    bar(graphite,[s*bottom,belt,front],[s*bottom,belt,back],.034);
    bar(null,[s*top,roof,a],[s*top,roof,c],.069);
    if(!coupe)bar(chrome,[s*(bottom+.011),belt+.01,front],[s*(bottom+.011),belt+.01,back],.015);
    // Flush seams and inset handles.
    for(const z of coupe?[]:van?[-.925,-.29,.94]:[-.902,.108,.858]){
      bar(graphite,[s*(w-.019),.36,z],[s*(w+.003),.536,z],.011);
      bar(graphite,[s*(w+.003),.536,z],[s*(w+.003),.802,z],.011);
      bar(graphite,[s*(w+.003),.802,z],[s*(w-.022),.906,z],.011);
    }
    if(van){
      box(graphite,s*.99,.88,1.335,.032,.043,1.18);
      if(cargo){
        box(graphite,s*.943,1.125,.827,.048,.069,2.276);
        box(0xffab29,s*.942,1.24,.816,.045,.085,2.272);
      }
    }
    if(s===1&&!cargo&&(sport||wagon||van)){
      const zz=van?2.115:wagon?1.95:1.932;
      bar(graphite,[-.39,1.061,zz],[.27,1.147,zz-.025],.023);
      bar(graphite,[.23,1.073,zz+.005],[.15,1.133,zz-.021],.035);
      box(graphite,.23,1.073,zz+.005,.112,.053,.085);
    }
    if(sport||wagon){
      box(graphite,s*(w+.012),.296,0,.062,.141,1.86);
      box(chrome,s*(w+.046),.303,0,.014,.025,1.72);
    }
    if(sport)box(satin,s*.581,1.684,.498,.054,.047,1.37);
    if(coupe){
      if(photo.body){
        // Section lines follow the flared shoulders of the exported GT shell.
        for(const z of [-.786,.733]){
          bar(graphite,[s*.948,.298,z],[s*.961,.768,z],.007);
          bar(graphite,[s*.961,.768,z],[s*.917,.902,z],.007);
        }
        bar(graphite,[s*.946,.298,-.786],[s*.946,.298,.733],.007);
        bar(null,[s*.942,.27,-.82],[s*.942,.27,.823],.044,.051);
        bar(satin,[s*.963,.259,-.82],[s*.963,.259,.823],.009,.008);
        // Flush louvers and a recessed lower intake in the nose.
        const grille=new THREE.BoxGeometry(.202,.015,.27).rotateX(-.155);
        add(grille,graphite,s*.337,.916,-1.477);
        for(let i=0;i<5;i++)box(satin,s*.337,.91+i*.0075,-1.57+i*.046,.178,.009,.014);
        bar(satin,[s*.04,.49,-2.085],[s*.474,.49,-2.085],.008);
      }else{
        for(const z of [-.786,.733]){
          bar(graphite,[s*.94,.345,z],[s*.97,.48,z],.012);
          bar(graphite,[s*.97,.48,z],[s*.966,.715,z],.012);
          bar(graphite,[s*.966,.715,z],[s*.944,.862,z],.012);
        }
        bar(graphite,[s*.915,.279,-.922],[s*.953,.414,-.67],.037,.091);
        for(let i=0;i<3;i++)box(graphite,s*.965,.645,-.817+i*.052,.017,.127,.019);
        bar(null,[s*.31,.936,-1.147],[s*.505,.812,-1.883],.039);
        const vent=new THREE.BoxGeometry(.216,.017,.306).rotateX(-.124);
        add(vent,graphite,s*.337,.9,-1.477);
        for(let i=0;i<4;i++)box(satin,s*.337,.898+i*.0074,-1.57+i*.059,.191,.008,.023);
      }
      const lens=new THREE.BoxGeometry(.414,.129,.092).rotateZ(s*.108).rotateY(-s*.135);
      add(lens,graphite,s*.665,.685,-2.038);
      bar(0xe8faff,[s*.478,.696,-2.117],[s*.852,.738,-2.065],.021,.021,true);
      for(const x of [.58,.723]){
        add(new THREE.CylinderGeometry(.037,.037,.025,14).rotateX(Math.PI/2),
          0x9ec9ff,s*x,.658+(x-.58)*.1,-2.098+(x-.58)*.14,true);
      }
      box(graphite,s*.686,.404,-2.071,.317,.215,.062);
      for(let i=-1;i<=1;i++)box(satin,s*.699,.409+i*.046,-2.108,.246,.01,.016);
      box(red,s*.95,.748,1.807,.028,.039,.266,true);
      bar(graphite,[s*.65,.949,1.573],[s*.65,1.129,1.845],.045);
      box(graphite,s*.91,1.216,1.849,.047,.021,.268);
    }
    // Mirror stalk, painted housing and silvered lens.
    const mz=van?-1.217:coupe?-.766:-.911;
    bar(graphite,[s*(bottom-.024),belt,mz],[s*(w+.033),belt+.087,mz],.052);
    round(null,s*(w+.058),belt+.09,mz,.119,.066,.087);
    round(graphite,s*(w+.058),belt+.084,mz+.042,.114,.062,.057);
    round(chrome,s*(w+.058),belt+.085,mz+.065,.099,.048,.041);
    for(const z of axles){
      // A recessed black wheelhouse behind the tyre and a thin arch lip.
      const wellR=r+(coupe&&photo.body?.068:.037);
      const well=new THREE.CylinderGeometry(wellR,wellR,.026,24).rotateZ(Math.PI/2);
      const vertices=well.attributes.position;
      for(let i=0;i<vertices.count;i++)vertices.setY(i,Math.max(-r+.084,vertices.getY(i)));
      add(well,graphite,s*(w-.026),r,z,coupe?false:'wheels');
      const lip=new THREE.TorusGeometry(r+.042,sport?.04:coupe&&photo.body?.027:.02,5,20,Math.PI).rotateY(Math.PI/2);
      add(lip,sport||van?graphite:null,s*(w+.006),r,z);
    }
  }
}
