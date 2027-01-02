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
    material.customProgramCacheKey=()=> 'highway-light-'+type+(material.scan?'-scan':'');
    material.onBeforeCompile=shader=>{
      if(type==='paint'){
        shader.uniforms.hwFrontage={value:rig.frontage};
        shader.uniforms.hwOffset=rig.offset;
        shader.fragmentShader='uniform sampler2D hwFrontage; uniform float hwOffset;\n'+shader.fragmentShader;
      }
      if(type==='stripe'&&rig.surface){
        shader.uniforms.hwSurface={value:rig.surface};
        shader.fragmentShader='uniform sampler2D hwSurface;\n'+shader.fragmentShader;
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
        vec4 surface4=texture2D(map,vMapUv);
        vec3 surface=surface4.rgb;
        float tarMask=surface4.a;
        diffuseColor.rgb*=vec3(.042,.046,.056);
        diffuseColor.a=1.;
      `);
      if(type==='asphalt'&&material.scan){
        shader.uniforms.hwScan={value:material.scan};
        // Integer repeat over each 14 m segment keeps the scan continuous on wrap.
        shader.fragmentShader='uniform sampler2D hwScan;\n'+shader.fragmentShader
          .replace('diffuseColor.rgb*=vec3(.042,.046,.056);',`
            vec3 gravel=texture2D(hwScan,vMapUv*vec2(3.,4.)).rgb;
            float relief=clamp(dot(gravel,vec3(.21,.72,.07))*16.,.24,2.4);
            diffuseColor.rgb*=mix(vec3(.042,.046,.056),gravel*.81,.82);
            surface.r=clamp(surface.r*(.38+.62*relief),0.,1.);`);
        if(material.normalMap)shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          float mineral=texture2D(normalMap,vNormalMapUv).a;
          roughnessFactor*=.54+.62*mineral;
          surface.g=mix(surface.g,mineral,.46);`);
      }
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
  // Deterministic viaduct shelter masks (168, 504, 840 m; period 336 m).
  float viaDist=abs(mod(sMod-168.+168.,336.)-168.);
  float viaMask=(1.-smoothstep(3.2,8.8,viaDist))*(1.-tunMask)*(1.-bayMask);
  float skyShelter=max(tunMask,viaMask*.85);
  float openMask=max(0.,(1.-bayMask)*(1.-tunMask));
  // Tracked-in tunnel wetness apron: ~28 m wet entry tapering to damp interior,
  // ramping back to full wet over the last ~20 m before exit.
  float tunIn=sMod-216.;
  float tunWetApron=max(1.-smoothstep(2.,28.,tunIn),smoothstep(148.,168.,tunIn));
  float tunDryFactor=mix(1.,mix(.26,1.,tunWetApron),tunMask);
  // Warm threshold luminance bridge at tunnel entry/exit portals.
  float portalBridge=(exp2(-.012*tunIn*tunIn)+exp2(-.016*(tunIn-168.)*(tunIn-168.)))*hwStreet.z;
  // Evaluate the two nearest physical lamp pairs so pools sum smoothly across
  // the 9 m midpoint with zero discontinuity at segment boundaries.
  float row0=mod(ahead+hwStreet.x,18.);
  float row1=row0-18.;
  float wash0=exp2(-.046*row0*row0);
  float wash1=exp2(-.046*row1*row1);
  float outdoorWash=(wash0+wash1)*hwStreet.z*openMask*(1.-.45*viaMask);
  float tunRow=mod(sMod-216.+6.,12.)-6.;
  float tunWash=(.58+.42*exp2(-.12*tunRow*tunRow))*tunMask*max(hwStreet.z,hwStreet.w);
  float bayRow=mod(sMod-540.+4.,8.)-4.;
  float bayPulse=.48+.32*exp2(-.22*bayRow*bayRow);
  vec3 sodiumCol=vec3(1.,.65,.32);
  vec3 tunnelCol=vec3(.50,.78,1.);
  vec3 portalCol=vec3(1.,.86,.64);
  vec3 soffitCol=vec3(1.,.88,.70);
  vec3 bayGlow=mix(vec3(.26,.82,1.),vec3(.56,.46,1.),clamp((hwPos.x-ahead*hwStreet.y)/9.6+.5,0.,1.));
  vec3 sodium=mix(sodiumCol,tunnelCol,tunMask);
  float row=abs(row0)<abs(row1)?row0:row1;
  float wash=outdoorWash+tunWash+portalBridge*.42+viaMask*.26*hwStreet.z+bayMask*bayPulse*hwStreet.z*.38;
  vec3 streetWash=sodiumCol*outdoorWash+tunnelCol*tunWash+portalCol*portalBridge*.42+soffitCol*viaMask*.26*hwStreet.z+bayGlow*bayMask*bayPulse*hwStreet.z*.38;
`;
const effects={
  asphalt:`
    // The texture stores mineral grain (R), repaving/roughness (G), water (B) and tar cracks (A).
    float roadLat=(vMapUv.x-.5)*9.6;
    float nearDetail=1.-smoothstep(14.,54.,ahead);
    float seamFade=1.-smoothstep(20.,74.,ahead);
    // Fade high-frequency grit with distance to prevent high-speed moire flicker.
    float gritRaw=texture2D(map,vMapUv*vec2(4.,6.)).r;
    float grit=mix(.52,gritRaw,nearDetail);
    // Dual polished tire tracks per 2.4 m lane (+/-0.72 m from lane centre).
    float laneLocal=mod(roadLat+4.8,2.4)-1.2;
    float trackDist=abs(abs(laneLocal)-.70);
    float wearMod=.82+.18*sin(sMod*.17+roadLat*.9);
    float wear=(1.-smoothstep(.05,.24,trackDist))*wearMod;
    // Dark subtle oil-drip centre band down the middle of each lane.
    float oilBand=(1.-smoothstep(.08,.34,abs(laneLocal)))*(.55+.45*surface.g);
    // Longitudinal paving joints between lanes & transverse expansion seams.
    float longSeamDist=min(abs(abs(roadLat)-2.4),abs(roadLat));
    float longSeam=(1.-smoothstep(.018,.075,longSeamDist))*seamFade;
    float hwySeamPos=abs(mod(sMod+14.,28.)-14.);
    float baySeamPos=abs(mod(sMod-540.+11.,22.)-11.);
    float hwySeam=(1.-smoothstep(.03,.13,hwySeamPos))*(1.-bayMask)*seamFade;
    float baySeam=(1.-smoothstep(.05,.18,baySeamPos))*bayMask*seamFade;
    float seamMask=clamp(longSeam*.42+hwySeam*.58+baySeam*.88,0.,1.);
    // Tar-sealed micro-cracks & repair patches faded smoothly at speed.
    float crackShade=mix(1.,tarMask,nearDetail*.72);
    float patchRough=.56+.62*surface.g;
    float tooth=.46+.54*surface.r+.38*grit;
    float baseWater=hwBeam.w*smoothstep(.16,.80,surface.b+.22*wear);
    float viaWet=mix(1.,.58,viaMask);
    // Damp tire tracks persist deeper inside the tunnel while outer margins dry out.
    float tunWetTrack=mix(tunDryFactor,max(tunDryFactor,.42),wear);
    float water=baseWater*viaWet*mix(1.,tunWetTrack,tunMask);
    // Tire tracks darken slightly from rubber and polish down macro roughness.
    float aggregate=tooth*patchRough*(1.-.24*wear-.10*oilBand)*crackShade*(1.-.42*seamMask);
    // Subtle glossy tar sheen along bitumen seams and polished tire tracks.
    float polish=clamp(wear*.68+seamMask*.52,0.,1.);
    vec3 eye=normalize(cameraPosition-hwPos);
    float grazing=pow(1.-clamp(eye.y,0.,1.),4.2);
    outgoingLight*=aggregate*(1.-.42*water);
    // Headlight pool on wet & dry mineral grain.
    outgoingLight+=xenon*lux*(.102+.076*grit)*aggregate;
    // Physical dual-pole street wash + tunnel portal bridge + viaduct soffit bounce.
    outgoingLight+=streetWash*.040*aggregate;
    // Heterogeneous grazing sky sheen attenuated smoothly under tunnels and viaduct decks.
    float skySheen=(.04+.24*water+.07*polish*(1.-.45*surface.g))*grazing*tooth*(1.-.88*skyShelter);
    outgoingLight+=hwSky*skySheen;
    // Elongated wet specular reflections anchored to actual lamp heads (+/-4.4, 6.78).
    if(water>.01 && hwStreet.z>.02){
      float micro=(surface.r-.5)*.26*(1.-.4*wear);
      float latL=roadLat+4.4+micro;
      float latR=roadLat-4.4-micro;
      float specWidth=(.70+water*.52+ahead*.006)*(1.-.16*wear);
      float wL=exp2(-latL*latL/(specWidth*specWidth));
      float wR=exp2(-latR*latR/(specWidth*specWidth));
      float rA=row0;
      float rB=row0-18.;
      float rC=row0+18.;
      float streakScale=.018+.016*(1.-water-.15*polish);
      float poolA=exp2(-streakScale*rA*rA);
      float poolB=exp2(-streakScale*rB*rB);
      float poolC=exp2(-streakScale*rC*rC);
      float poleSpec=(wL+wR)*(poolA+poolB+poolC*smoothstep(10.,28.,ahead));
      float distFade=smoothstep(1.2,4.5,ahead)*(1.-smoothstep(95.,165.,ahead));
      outgoingLight+=sodiumCol*openMask*hwStreet.z*water*poleSpec*(.11+.15*grazing+.04*polish)*distFade*tooth;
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
    // World-locked aggregate wear through lane paint (distance-faded against flicker).
    float paintFade=1.-smoothstep(24.,82.,ahead);
    float roadLatS=hwPos.x-ahead*hwStreet.y;
    vec2 paintUv=vec2(fract(roadLatS/9.6+.5),fract(sMod/14.));
    float pGrain=texture2D(hwSurface,paintUv).r;
    float pPatch=texture2D(hwSurface,paintUv*vec2(1.,.5)).g;
    float scuff=smoothstep(.16,.66,pGrain*.62+pPatch*.48);
    // Scuffed/chipped paint darkens where aggregate shows through, stays crisp under beams.
    float paintKeep=mix(1.,.64+.36*scuff,paintFade);
    float wetDim=1.-.18*hwBeam.w*(1.-pPatch*.5);
    outgoingLight*=paintKeep*wetDim;
    // Retroreflective glass-bead response under xenon headlights.
    float bead=.84+.24*mix(.5,pGrain,paintFade);
    outgoingLight+=xenon*lux*.90*paintKeep*bead+streetWash*.24*paintKeep*wetDim;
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

