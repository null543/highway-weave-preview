import * as THREE from 'three';

// A shared light rig for the entire scene. Road, paint and lane markings
// use the same headlight origin and the same phase as the physical poles.
export class RoadLight {
  constructor(){
    this.beam=new THREE.Vector4();
    this.street=new THREE.Vector4();
    this.sky=new THREE.Color();
    this.offset={value:0};
  }
  update(road,s,x,turn){
    const t=road.tunnel;
    this.beam.set(road.xAt(0)+x,road.slopeAt(0)+turn,
      Math.max(t,s.night,.6*s.rain),s.wet);
    this.street.set((road.scroll+24)%18,road.slopeAt(0),Math.max(t,s.lamp),t);
    this.sky.copy(s.skyHorizon);
    this.offset.value=(road.scroll%144)/144;
  }
  bind(material,type){
    const rig=this;
    material.customProgramCacheKey=()=> 'highway-light-'+type;
    material.onBeforeCompile=shader=>{
      if(type==='paint'){
        shader.uniforms.hwFrontage={value:rig.frontage};
        shader.uniforms.hwOffset=rig.offset;
        shader.fragmentShader='uniform sampler2D hwFrontage; uniform float hwOffset;\n'+shader.fragmentShader;
      }
      shader.uniforms.hwBeam={value:rig.beam};
      shader.uniforms.hwStreet={value:rig.street};
      shader.uniforms.hwSky={value:rig.sky};
      shader.vertexShader='varying vec3 hwPos;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        vec4 hwVertex=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          hwVertex=instanceMatrix*hwVertex;
        #endif
        hwPos=(modelMatrix*hwVertex).xyz;`);
      if(type==='sidewalk')shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        vec2 stone=hwPos.xz;
        stone.y-=hwStreet.x;
        vec2 tile=abs(fract(stone/1.5)-.5);
        float edge=smoothstep(.467,.5,max(tile.x,tile.y));
        float grit=texture2D(map,stone/6.).g;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.067,.071,.085),.66)*(.65+.7*grit)*(1.-.48*edge);
      `);
      if(type==='shoulder')shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb*=.12+.17*texture2D(map,vMapUv).g;');
      if(type==='asphalt')shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        vec3 surface=texture2D(map,vMapUv).rgb;
        diffuseColor.rgb*=vec3(.045,.049,.057);
      `);
      shader.fragmentShader=`
        varying vec3 hwPos;
        uniform vec4 hwBeam, hwStreet;
        uniform vec3 hwSky;
        `+shader.fragmentShader.replace('#include <opaque_fragment>',common+effects[type]+'\n#include <opaque_fragment>');
    };
  }
}

const common=`
  float ahead=-hwPos.z;
  float span=.52+.164*max(ahead,0.);
  float axis=hwPos.x-hwBeam.x-ahead*hwBeam.y;
  vec2 beams=(axis+vec2(-.76,.76))/span;
  vec2 focus=exp2(-1.85*beams*beams);
  float reach=smoothstep(1.95,5.5,ahead)*(1.-smoothstep(11.,45.,ahead));
  float lux=dot(focus,vec2(.52))*reach*hwBeam.z;
  vec3 xenon=vec3(.77,.89,1.);
  vec3 sodium=mix(vec3(1.,.67,.36),vec3(.53,.78,1.),hwStreet.w);
  float row=mod(ahead+hwStreet.x+9.,18.)-9.;
  float wash=exp2(-.052*row*row)*hwStreet.z;
`;
const effects={
  asphalt:`
    // The texture stores mineral grain, long-range repairs and surface water.
    float grit=texture2D(map,vMapUv*vec2(4.,6.)).r;
    float track=abs(fract(vMapUv.x*4.)-.5);
    float wear=1.-smoothstep(.035,.154,abs(track-.301));
    float tooth=.48+.60*surface.r+.43*grit;
    float water=hwBeam.w*smoothstep(.15,.80,surface.b+.17*wear);
    float aggregate=tooth*(.65+.70*surface.g)*(1.-.19*wear);
    vec3 eye=normalize(cameraPosition-hwPos);
    float grazing=pow(1.-clamp(eye.y,0.,1.),4.);
    outgoingLight*=aggregate*(1.-.36*water);
    outgoingLight+=xenon*lux*(.096+.072*grit)*aggregate;
    outgoingLight+=sodium*wash*.036*aggregate;
    outgoingLight+=hwSky*(.06+.34*water)*grazing*tooth;
    float shoulder=abs(vMapUv.x-.5)*9.6;
    float dx=shoulder-4.25+(surface.r-.5)*.24;
    outgoingLight+=sodium*wash*water*.19*exp2(-3.*dx*dx)*tooth;
  `,
  stripe:`
    outgoingLight+=xenon*lux*.83+sodium*wash*.22;
  `,
  sidewalk:`
    outgoingLight+=sodium*wash*diffuseColor.rgb*.61;
  `,
  shoulder:`
    outgoingLight+=sodium*wash*.024+xenon*lux*.13;
  `,
  rail:`
    outgoingLight+=diffuseColor.rgb*(sodium*wash*.49+xenon*lux*.78);
  `,
  paint:`
    vec3 N=inverseTransformDirection(normal,viewMatrix);
    vec3 V=normalize(cameraPosition-hwPos);
    vec3 ray=reflect(-V,N);
    float fresnel=.048+.68*pow(1.-clamp(dot(N,V),0.,1.),4.);
    float gloss=1.-smoothstep(.17,.79,roughness);
    // Project the reflected ray onto a parallel bank of windows.
    float travel=(17.-sign(ray.x)*hwPos.x)/max(.18,abs(ray.x));
    float high=(hwPos.y+ray.y*travel)/55.;
    vec2 facade=vec2(fract(hwOffset+(ahead-ray.z*travel)/144.),clamp(high,.03,.98));
    vec3 windows=texture2D(hwFrontage,facade,1.8*roughness).rgb;
    float amount=smoothstep(.15,.55,abs(ray.x))*smoothstep(-.02,.08,high)*(1.-smoothstep(.7,1.,high));
    outgoingLight+=windows*amount*gloss*(.21+fresnel)*hwStreet.z*(1.-hwStreet.w);
    float height=max(.1,6.78-hwPos.y);
    float range=height/max(.14,ray.y);
    float hit=mod(row-ray.z*range+9.,18.)-9.;
    float lateral=abs(hwPos.x-ahead*hwStreet.y+(ray.x+hwStreet.y*ray.z)*range)-4.4;
    float dist2=lateral*lateral+.58*hit*hit;
    float strip=exp2(-6.*dist2)+.18*exp2(-.46*dist2);
    outgoingLight+=sodium*hwStreet.z*smoothstep(.14,.46,ray.y)*strip*(.28+fresnel)*gloss;
    outgoingLight+=fresnel*(hwSky+.045)*smoothstep(-.17,.23,ray.y);
    // Long soft reflections off low guard rails and overhead light strips.
    float belt=exp2(-185.*(ray.y-.105)*(ray.y-.105));
    float sweep=exp2(-.37*hit*hit);
    outgoingLight+=gloss*hwStreet.z*(.1+fresnel)*(
      vec3(.32,.43,.57)*belt+(.29*sodium)*sweep*smoothstep(.15,.55,ray.y));
    outgoingLight+=diffuseColor.rgb*(wash*.29*sodium+.78*xenon*lux*max(0.,N.z));
  `
};
