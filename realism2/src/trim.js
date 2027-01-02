import * as THREE from 'three';

// One repeatable grain shared by the seatside trim, cuffs and gloves.
// The same channels break up gloss and surface normals under moving lamps.
let pixels;
export function upholstery(){
  const n=128;
  if(!pixels){
    let seed=1941;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    pixels=new Uint8Array(n*n*4);
    for(let i=0;i<n*n;i++){
      const thread=((i+(i>>7))%4)<2?12:0;
      const shade=172+random()*68+thread;
      pixels[4*i]=pixels[4*i+1]=pixels[4*i+2]=shade;
      pixels[4*i+3]=255;
    }
  }
  const map=new THREE.DataTexture(pixels,n,n);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return map;
}

export function stitchedTrim(group,mat,metal,black,thread){
  const put=(geometry,material,x,y,z)=>{
    const mesh=new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    group.add(mesh);
    return mesh;
  };
  // Recessed scallop, padded door handle and twin seams.
  for(const s of [-1,1]){
    const points=[[.824,.808,.13],[.80,.826,-.025],[.801,.895,-.185],[.814,.91,-.32]];
    const line=(y,z,r,m)=>{
      const path=new THREE.CatmullRomCurve3(points.map(([x,h,d])=>new THREE.Vector3(s*x,h+y,d+z)));
      put(new THREE.TubeGeometry(path,15,r,8,false),m,0,0,0);
    };
    line(0,0,.026,mat);
    line(.017,0,.004,metal);
    line(.022,.003,.0015,thread);
    put(new THREE.BoxGeometry(.02,.07,.224),black,s*.829,.915,-.26);
    put(new THREE.BoxGeometry(.023,.011,.141),metal,s*.81,.923,-.26).rotation.x=.075;
    put(new THREE.BoxGeometry(.034,.009,.196),black,s*.8,.818,-.086);
    for(let k=0;k<4;k++){
      put(new THREE.BoxGeometry(.026,.01,.034),mat,s*.8,.825,-.016-k*.046).rotation.x=-.14;
      put(new THREE.BoxGeometry(.015,.002,.003),thread,s*.8,.831,-.012-k*.046);
    }
  }
  // Instrument pod with an arched glare shield and a welt on the front lip.
  const path=new THREE.CatmullRomCurve3([[-.503,.965],[-.486,1.067],[-.423,1.098],
    [-.267,1.101],[-.16,1.084],[-.122,.971]].map(([x,y])=>new THREE.Vector3(x,y,-.398)));
  put(new THREE.TubeGeometry(path,36,.012,8,false),mat,0,-.021,0);
  put(new THREE.TubeGeometry(path,36,.0016,5,false),thread,0,-.016,.011);
  for(const side of [-1,1]){
    const path=new THREE.CatmullRomCurve3([[-.30,.82],[-.235,.823],[-.12,.84],[.04,.86]]
      .map(([z,y])=>new THREE.Vector3(.1+side*.115,y,z)));
    put(new THREE.TubeGeometry(path,12,.006,6,false),metal,0,0,0);
  }
  // Knurled selector collar and a row of illuminated console switches.
  for(let i=0;i<5;i++){
    put(new THREE.BoxGeometry(.031,.01,.036),mat,.026+.038*i,.823,-.26);
    put(new THREE.BoxGeometry(.014,.002,.003),thread,.026+.038*i,.829,-.26);
  }
  put(new THREE.TorusGeometry(.026,.002,6,24).rotateX(-Math.PI/2),metal,.1,.869,-.19);
}

// Low-power lamps at the instruments and console. Evaluate illumination
// at cabin vertices, so distant traffic gets no additional light loops.
export function instrumentSpill(cabin,wheel,accent,street){
  const origin=new THREE.Vector3(),consoleLamp=new THREE.Vector3();
  const wash=new THREE.Vector3();
  const materials=new Set();
  for(const node of [cabin,wheel]){
    for(const child of node.children){
      if(child===wheel)continue;
      child.traverse(part=>{
        const mat=part.material;
        if(!mat?.isMeshStandardMaterial||mat.envMap||mat.transparent||materials.has(mat))return;
        materials.add(mat);
        mat.customProgramCacheKey=()=> 'instrument-spill';
        mat.onBeforeCompile=shader=>{
          shader.uniforms.hwWash={value:wash};
          shader.uniforms.hwDash={value:origin};
          shader.uniforms.hwConsole={value:consoleLamp};
          shader.uniforms.hwAccent={value:accent};
          shader.vertexShader=`
            uniform vec3 hwDash,hwConsole,hwAccent,hwWash;
            varying vec3 spill;
            float bounce(vec3 delta,vec3 n){
              return (.22+.78*max(0.,dot(normalize(delta),n)))/(1.+22.*dot(delta,delta));
            }
          `+shader.vertexShader.replace('#include <project_vertex>',`
            #include <project_vertex>
            vec3 p=(viewMatrix*vec4(hwDash,1.)).xyz-mvPosition.xyz;
            vec3 q=(viewMatrix*vec4(hwConsole,1.)).xyz-mvPosition.xyz;
            vec3 n=normalize(transformedNormal);
            spill=vec3(1.,.345,.10)*bounce(p,n)+hwAccent*.56*bounce(q,n);
            // Soft side light moves from wrist to wrist as a pole passes.
            float side=dot(n,normalize(vec3(hwWash.x,.68,.23)));
            float falloff=1./(1.+6.*dot(p,p));
            spill+=vec3(1.,.44,.14)*hwWash.y*falloff*pow(.5+.5*side,2.);
            spill+=vec3(.39,.61,1.)*hwWash.z*max(0.,n.y);
          `);
          shader.fragmentShader='varying vec3 spill;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
            outgoingLight+=spill*(.14*diffuseColor.rgb+.016);
            #include <opaque_fragment>
          `);
        };
      });
    }
  }
  return ()=>{
    if(street)wash.set(street.nearest*.27,(1.9*street.lamp+6.6*street.wash),.31*street.lamp);
    origin.set(-.3,1.05,-.255).applyMatrix4(cabin.matrixWorld);
    consoleLamp.set(.1,.93,-.175).applyMatrix4(cabin.matrixWorld);
  };
}
