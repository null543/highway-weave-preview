import * as THREE from 'three';

const LAMP_STEP = 18;
const ROUTE_PERIOD = 1008;

// A shared light rig for the entire scene. Road, paint and lane markings
// use the same headlight origin and the same phase as the physical poles.
export class RoadLight {
  constructor(){
    this.beam=new THREE.Vector4();
    this.street=new THREE.Vector4();
    this.route=new THREE.Vector4();
    this.sky=new THREE.Color();
    this.offset={value:0};
    this.cabin={
      step:LAMP_STEP,
      phase:0,
      nearest:0,
      wash:0,
      lamp:0,
      rain:0,
      wet:0,
      tunnel:0,
      bay:0
    };
  }
  update(road,s,x,turn){
    const t=road.tunnel;
    const phase=((road.scroll+24)%LAMP_STEP+LAMP_STEP)%LAMP_STEP;
    const scrollMod=((road.scroll%ROUTE_PERIOD)+ROUTE_PERIOD)%ROUTE_PERIOD;
    const nearest=((LAMP_STEP/2-phase)%LAMP_STEP+LAMP_STEP)%LAMP_STEP-LAMP_STEP/2;
    const bay=scrollMod>=540&&scrollMod<=716?1:0;
    const lamp=Math.max(t,s.lamp);
    const washFactor=Math.max(0,1-(nearest/(LAMP_STEP/2))**2)**2;
    this.beam.set(road.xAt(0)+x,road.slopeAt(0)+turn,
      Math.max(t,s.night,.6*s.rain),s.wet);
    this.street.set(phase,road.slopeAt(0),lamp,t);
    this.route.set(scrollMod,s.rain||0,s.night||0,s.wet||0);
    this.sky.copy(s.skyHorizon);
    this.offset.value=((road.scroll%144)+144)%144/144;
    this.cabin.phase=phase;
    this.cabin.nearest=nearest;
    this.cabin.wash=bay?0:(1-t)*s.lamp*washFactor+t*(.55+.1*Math.cos(road.scroll*Math.PI/12));
    this.cabin.lamp=lamp;
    this.cabin.rain=s.rain||0;
    this.cabin.wet=s.wet||0;
    this.cabin.tunnel=t;
    this.cabin.bay=bay;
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
      shader.uniforms.hwRoute={value:rig.route};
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
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.058,.063,.078),.70)*(.65+.7*grit)*(1.-.5*edge);
      `);
      if(type==='shoulder')shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb*=.11+.16*texture2D(map,vMapUv).g;');
      if(type==='asphalt')shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        vec3 surface=texture2D(map,vMapUv).rgb;
        diffuseColor.rgb*=vec3(.042,.046,.056);
      `);
      shader.fragmentShader=`
        varying vec3 hwPos;
        uniform vec4 hwBeam, hwStreet, hwRoute;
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
  float reach=smoothstep(1.95,5.5,ahead)*(1.-smoothstep(11.,48.,ahead));
  float lux=dot(focus,vec2(.54))*reach*hwBeam.z;
  vec3 xenon=vec3(.78,.90,1.);
  float sMod=mod(hwRoute.x+ahead,1008.);
  float bayMask=smoothstep(534.,542.,sMod)*(1.-smoothstep(714.,722.,sMod));
  float tunMask=smoothstep(210.,220.,sMod)*(1.-smoothstep(380.,390.,sMod));
  float openMask=max(0.,(1.-bayMask)*(1.-tunMask));
  // Evaluate the two nearest physical lamp pairs so pools sum smoothly across
  // the 9 m midpoint with zero discontinuity at segment boundaries.
  float row0=mod(ahead+hwStreet.x,18.);
  float row1=row0-18.;
  float wash0=exp2(-.046*row0*row0);
  float wash1=exp2(-.046*row1*row1);
  float outdoorWash=(wash0+wash1)*hwStreet.z*openMask;
  float tunRow=mod(sMod-216.+6.,12.)-6.;
  float tunWash=(.62+.44*exp2(-.12*tunRow*tunRow))*tunMask*max(hwStreet.z,hwStreet.w);
  float bayRow=mod(sMod-540.+4.,8.)-4.;
  float bayPulse=.48+.32*exp2(-.22*bayRow*bayRow);
  vec3 sodiumCol=vec3(1.,.65,.32);
  vec3 tunnelCol=vec3(.52,.80,1.);
  vec3 bayGlow=mix(vec3(.26,.82,1.),vec3(.56,.46,1.),clamp((hwPos.x-ahead*hwStreet.y)/9.6+.5,0.,1.));
  vec3 sodium=mix(sodiumCol,tunnelCol,tunMask);
  float row=abs(row0)<abs(row1)?row0:row1;
  float wash=outdoorWash+tunWash+bayMask*bayPulse*hwStreet.z*.38;
  vec3 streetWash=sodiumCol*outdoorWash+tunnelCol*tunWash+bayGlow*bayMask*bayPulse*hwStreet.z*.38;
`;
const effects={
  asphalt:`
    // The texture stores mineral grain, long-range repairs and surface water.
    float roadLat=(vMapUv.x-.5)*9.6;
    float grit=texture2D(map,vMapUv*vec2(4.,6.)).r;
    float track=abs(fract(vMapUv.x*4.)-.5);
    float wear=1.-smoothstep(.035,.154,abs(track-.301));
    float tooth=.46+.58*surface.r+.42*grit;
    float water=hwBeam.w*smoothstep(.16,.80,surface.b+.18*wear);
    float aggregate=tooth*(.64+.68*surface.g)*(1.-.22*wear);
    vec3 eye=normalize(cameraPosition-hwPos);
    float grazing=pow(1.-clamp(eye.y,0.,1.),4.2);
    outgoingLight*=aggregate*(1.-.42*water);
    // Headlight pool on wet & dry mineral grain.
    outgoingLight+=xenon*lux*(.105+.078*grit)*aggregate;
    // Physical dual-pole street wash locked to actual pole longitudinal positions.
    outgoingLight+=streetWash*.040*aggregate;
    // Subtle sky sheen without milky washout on dark night asphalt.
    float skySheen=(.045+.24*water)*grazing*tooth*(1.-.55*tunMask);
    outgoingLight+=hwSky*skySheen;
    // Elongated wet specular reflections anchored to actual lamp heads (+/-4.4, 6.78).
    if(water>.01 && hwStreet.z>.02){
      float micro=(surface.r-.5)*.28;
      float latL=roadLat+4.4+micro;
      float latR=roadLat-4.4-micro;
      float specWidth=.72+water*.55+ahead*.006;
      float wL=exp2(-latL*latL/(specWidth*specWidth));
      float wR=exp2(-latR*latR/(specWidth*specWidth));
      // Three consecutive pole rows (behind/near, next, far) for seamless streak continuity.
      float rA=row0;
      float rB=row0-18.;
      float rC=row0+18.;
      float streakScale=.018+.016*(1.-water);
      float poolA=exp2(-streakScale*rA*rA);
      float poolB=exp2(-streakScale*rB*rB);
      float poolC=exp2(-streakScale*rC*rC);
      float poleSpec=(wL+wR)*(poolA+poolB+poolC*smoothstep(10.,28.,ahead));
      float distFade=smoothstep(1.2,4.5,ahead)*(1.-smoothstep(95.,165.,ahead));
      outgoingLight+=sodiumCol*openMask*hwStreet.z*water*poleSpec*(.11+.15*grazing)*distFade*tooth;
      // Bay bridge cyan/violet wet curb reflections.
      float bayEdge=exp2(-2.2*(abs(roadLat)-4.15+micro)*(abs(roadLat)-4.15+micro));
      outgoingLight+=bayGlow*bayMask*hwStreet.z*water*bayEdge*(.22+.16*bayPulse)*tooth;
      // Tunnel overhead strip reflections along the road shoulders.
      float tunEdge=exp2(-1.8*(abs(roadLat)-3.65+micro)*(abs(roadLat)-3.65+micro));
      outgoingLight+=tunnelCol*tunMask*water*tunEdge*(.14+.10*tunWash)*tooth;
    }
    // Warm curb bounce right under outdoor sodium poles.
    float shoulder=abs(roadLat);
    float dx=shoulder-4.22+(surface.r-.5)*.22;
    outgoingLight+=sodiumCol*outdoorWash*(.04+.16*water)*exp2(-2.8*dx*dx)*tooth;
  `,
  stripe:`
    outgoingLight+=xenon*lux*.86+streetWash*.24;
  `,
  sidewalk:`
    outgoingLight+=streetWash*diffuseColor.rgb*.58;
  `,
  shoulder:`
    outgoingLight+=streetWash*.026+xenon*lux*.14;
  `,
  rail:`
    outgoingLight+=diffuseColor.rgb*(streetWash*.50+xenon*lux*.80);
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
    float hit0=mod(row0-ray.z*range+9.,18.)-9.;
    float hit1=mod(row1-ray.z*range+9.,18.)-9.;
    float lateral=abs(hwPos.x-ahead*hwStreet.y+(ray.x+hwStreet.y*ray.z)*range)-4.4;
    float dist2=lateral*lateral+.58*min(hit0*hit0,hit1*hit1);
    float strip=exp2(-6.*dist2)+.18*exp2(-.46*dist2);
    outgoingLight+=sodium*hwStreet.z*smoothstep(.14,.46,ray.y)*strip*(.28+fresnel)*gloss;
    outgoingLight+=fresnel*(hwSky+.045)*smoothstep(-.17,.23,ray.y);
    // Long soft reflections off low guard rails and overhead light strips.
    float belt=exp2(-185.*(ray.y-.105)*(ray.y-.105));
    float sweep=exp2(-.37*min(hit0*hit0,hit1*hit1));
    outgoingLight+=gloss*hwStreet.z*(.1+fresnel)*(
      vec3(.32,.43,.57)*belt+(.29*sodium)*sweep*smoothstep(.15,.55,ray.y));
    outgoingLight+=diffuseColor.rgb*(.29*streetWash+.78*xenon*lux*max(0.,N.z));
  `
};

