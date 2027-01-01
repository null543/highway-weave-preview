import * as THREE from 'three';

// u runs across the bonnet, v from the cowl to the swept leading edge.
// Sample the shut lines and vent blades on the same curved surface.
function surface(u,v,lift){
  const a=Math.abs(u), bell=x=>Math.exp(-x*x);
  const shoulder=.72-.08*v;
  const y=.949-.032*v-.078*v**5-.108*a**12
    +.038*bell((a-shoulder)/.124)
    +.009*bell((a-shoulder)/.031)
    +.042*(1-v**3)/(1+(a/(.34-.14*v))**6);
  return [u*(.91+.034*Math.sin(v*Math.PI)),y+lift,-.88-1.29*v+.19*v*a**3];
}

export function createHood(){
  const positions=[],indices=[],colors=[];
  function patch(left,right,start,end,w,h,lift,color){
    const base=positions.length/3;
    for(let j=0;j<=h;j++){
      const v=start+(end-start)*j/h;
      for(let i=0;i<=w;i++){
        const u=left(v)+(right(v)-left(v))*i/w;
        positions.push(...surface(u,v,lift));
        colors.push(color,color,color);
        const k=base+j*(w+1)+i;
        if(i<w&&j<h)indices.push(k,k+1,k+w+1,k+1,k+w+2,k+w+1);
      }
    }
  }
  patch(()=>-1,()=>1,0,1,96,32,0,1);
  const geometry=new THREE.BufferGeometry();
  geometry.addGroup(0,indices.length,0);
  const start=indices.length;
  for(const side of [-1,1]){
    const strip=(x,width,taper,a,b,lift,c)=>{
      const mid=v=>side*(x-v*taper);
      patch(v=>mid(v)-width,v=>mid(v)+width,a,b,6,16,lift,c);
    };
    strip(.626,.003,.088,.012,.984,.002,.006);
    strip(.488,.076,.124,.29,.63,.002,.008);
    for(let i=0;i<5;i++){
      const v=.31+i*.064;
      strip(.488,.068,.124,v,v+.025,.004,.079);
    }
  }
  // Curved dark cowl skirt sealing the underside of the hood rear edge to the scuttle tray.
  const skirtBase=positions.length/3;
  const segs=96;
  for(let i=0;i<=segs;i++){
    const u=-1+2*i/segs;
    const [x,y,z]=surface(u,0,0);
    positions.push(x,y-.001,z);
    colors.push(.02,.022,.03);
    positions.push(x,.82,z+.03);
    colors.push(.015,.017,.024);
  }
  for(let i=0;i<segs;i++){
    const k=skirtBase+i*2;
    indices.push(k,k+1,k+2,k+1,k+3,k+2);
  }
  geometry.addGroup(start,indices.length-start,1);
  geometry.setIndex(indices);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const paint=new THREE.MeshPhysicalMaterial({roughness:.27,metalness:.44,clearcoat:.65,clearcoatRoughness:.18});
  const trim=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.54,side:THREE.DoubleSide});
  return new THREE.Mesh(geometry,[paint,trim]);
}
