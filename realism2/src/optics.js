import {photo} from './photo.js';
import * as THREE from 'three';

// Copy the resolved, antialiased frame once. All light diffusion happens
// on small buffers. The HTML controls remain outside the lens treatment.
const vertexShader=`
varying vec2 coord;
void main(){
  coord=position.xy*.5+.5;
  gl_Position=vec4(position.xy,0.,1.);
}`;
function pass(uniforms,source){
  return new THREE.ShaderMaterial({uniforms,vertexShader,depthTest:false,depthWrite:false,
    fragmentShader:'varying vec2 coord; uniform sampler2D frame; uniform vec2 stepUV;\n'+source});
}

export class Optics{
  constructor(){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
    this.camera=new THREE.Camera();
    this.screen=new THREE.Mesh(geo,null);
    this.screen.frustumCulled=false;
    const buffer=()=>new THREE.WebGLRenderTarget(1,1,{depthBuffer:false});
    this.halo=buffer();
    this.scatter=buffer();
    const frame={value:null},stepUV={value:new THREE.Vector2()};
    this.extract=pass({frame,stepUV},`
      vec3 bright(vec2 offset){
        vec3 c=texture2D(frame,coord+offset*stepUV).rgb;
        float peak=max(max(c.r,c.g),c.b);
        return c*c*smoothstep(.55,1.,peak);
      }
      void main(){
        gl_FragColor=vec4(.25*(bright(vec2(1.,1.))+bright(vec2(-1.,1.))
                          +bright(vec2(1.,-1.))+bright(vec2(-1.,-1.))),1.);
      }`);
    this.diffuse=pass({frame:{value:this.halo.texture},stepUV},`
      void main(){
        vec3 c=vec3(0.);
        for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
          vec2 offset=vec2(float(i),float(j));
          c+=texture2D(frame,coord+offset*stepUV*6.).rgb*(3.-abs(offset.x))*(3.-abs(offset.y));
        }
        gl_FragColor=vec4(c/81.,1.);
      }`);
    this.finish=pass({frame,stepUV,gt:{value:photo.night?1:0},glow:{value:this.scatter.texture},night:{value:0},mist:{value:0}},`
      uniform sampler2D glow;
      uniform float night,mist,gt;
      void main(){
        vec3 c=texture2D(frame,coord).rgb;
        vec2 tap=stepUV*6.;
        vec3 bloom=.25*(texture2D(glow,coord+tap).rgb+texture2D(glow,coord-tap).rgb+
          texture2D(glow,coord+vec2(tap.x,-tap.y)).rgb+texture2D(glow,coord+vec2(-tap.x,tap.y)).rgb);
        float luma=dot(c,vec3(.2126,.7152,.0722));
        c=mix(c,vec3(luma),.09+.07*night);
        c=mix(c,c*c*(3.-2.*c),.16);
        c*=mix(vec3(.94,1.015,1.04),vec3(1.055,1.015,.955),smoothstep(.15,.83,luma));
        c+=bloom*(.18+.28*night+.35*mist)*(1.-c*.77);
        vec2 uv=coord*2.-1.;
        c*=1.-.145*smoothstep(.22,1.8,dot(uv,uv));
        // Cool pooled shadows, warmer highlights and restrained sensor grain.
        float strength=gt*night;
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        vec3 film=mix(c,vec3(dot(c,vec3(.23,.68,.09))),.15);
        film=film*mix(vec3(.85,.94,1.02),vec3(1.10,1.028,.93),smoothstep(.16,.76,luma));
        film+=vec3(.009,.015,.022)*(1.-smoothstep(.02,.4,luma));
        film+=bloom*mist*.38*(1.-c)+grain*.019;
        gl_FragColor=vec4(mix(c,film,strength),1.);
      }`);
  }
  apply(renderer,s){
    const {width:w,height:h}=renderer.domElement;
    if(!w||!h)return;
    const {frame,stepUV,night,mist}=this.finish.uniforms;
    if(frame.value?.image.width!==w||frame.value.image.height!==h){
      frame.value?.dispose();
      frame.value=new THREE.FramebufferTexture(w,h);
      frame.value.magFilter=frame.value.minFilter=THREE.LinearFilter;
      this.halo.setSize(Math.ceil(w/4),Math.ceil(h/4));
      this.scatter.setSize(Math.ceil(w/8),Math.ceil(h/8));
      stepUV.value.set(1/w,1/h);
    }
    night.value=s.night;
    mist.value=s.rain;
    renderer.copyFramebufferToTexture(frame.value);
    this.screen.material=this.extract;
    renderer.setRenderTarget(this.halo);
    renderer.render(this.screen,this.camera);
    this.screen.material=this.diffuse;
    renderer.setRenderTarget(this.scatter);
    renderer.render(this.screen,this.camera);
    this.screen.material=this.finish;
    renderer.setRenderTarget(null);
    renderer.render(this.screen,this.camera);
  }
  dispose(){
    this.finish.uniforms.frame.value?.dispose();
    this.screen.geometry.dispose();
    for(const item of [this.halo,this.scatter,this.extract,this.diffuse,this.finish])item.dispose();
  }
}
