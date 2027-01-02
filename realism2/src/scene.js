import {isPhotoResource} from './photo.js';
import {Optics} from './optics.js';
// The unit of structure, and the scene manager that runs one at a time.
//
// Three.js has no scene lifecycle of its own — it gives you a scene graph and
// a render call, and nothing that says when to build, update or tear down. This
// is that missing piece, kept deliberately small.

import * as THREE from 'three';

/// One screen of the game: a menu, a level, a game-over card.
///
/// Subclass it in src/scenes/ and override what you need. `this.root` is a
/// THREE.Scene — add your objects to it and the manager renders it for you.
export class Scene {
  constructor(game) {
    this.game = game;
    this.root = new THREE.Scene();
  }

  /// Build the world. Called once, before the first frame.
  create() {}

  /// Advance the game. `dt` is seconds since the last frame, already capped.
  update(dt) {}

  /// The panel changed size. The camera has already been updated.
  resize(width, height) {}

  /// Release anything create() allocated outside the scene graph — timers,
  /// listeners, HUD elements. Geometries, materials and textures inside
  /// `this.root` are disposed for you.
  dispose() {}
}

/// Owns the renderer, the camera and the frame loop, and runs one Scene.
export class SceneManager {
  constructor(renderer, camera, stage) {
    this.renderer = renderer;
    this.camera = camera;
    this.stage = stage;
    this.clock = new THREE.Clock();
    this.scene = null;
    this.maxDpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 1.65);
    this.dpr = this.maxDpr;
    this.resetTiming();

    // The panel can be any shape, a phone's or a wide window's, and can change
    // while the game runs, so the canvas follows the element rather than the
    // window.
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(stage);
  }

  /// Replaces the running scene. Pass the class, not an instance.
  start(SceneClass, ...args) {
    const next = new SceneClass(this, ...args);
    if (this.scene) {
      this.scene.dispose();
      // Replay takes ownership of the exact road, city, lights and vehicles.
      if(next.root !== this.scene.root) disposeSceneGraph(this.scene.root);
    }
    this.scene = next;
    this.resetTiming();
    this.scene.create();
    this.resize();
    // Geometry preparation is outside the new run's simulation clock.
    this.clock.getDelta();
    this.firstFrame=true;
    return this.scene;
  }

  resize() {
    const width = this.stage.clientWidth;
    const height = this.stage.clientHeight;
    if (width === 0 || height === 0) return;

    this.lastScene=null;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Without this the new aspect never reaches the projection matrix and the
    // picture stays stretched.
    this.camera.updateProjectionMatrix();
    if (this.scene) this.scene.resize(width, height);
  }

  resetTiming(){
    this.windowTime=this.frames=this.stable=0;
    this.warmup=.45;
  }

  // One controller for every mode. Assess full windows so an isolated
  // shader compile or notification cannot trigger a buffer reallocation.
  adaptDpr(dt){
    if(this.warmup>0){this.warmup-=dt;return}
    this.frames++;
    this.windowTime+=dt;
    if(this.windowTime<1)return;
    const fps=this.frames/this.windowTime;
    this.windowTime=this.frames=0;
    this.stable=fps>=58?this.stable+1:0;
    const floor=Math.min(1,this.maxDpr);
    const step=fps<38?-.25:fps<54?-.12:this.stable>=8?.08:0;
    // On constrained GPUs, release the full-frame copy before sacrificing
    // any more spatial resolution. Avoid switching back and forth mid-run.
    if(this.dpr<=floor&&fps<54&&this.optics){
      this.optics.dispose();
      this.optics=null;
      this.reduceEffects=true;
    }
    const next=Math.max(floor,Math.min(this.maxDpr,Math.round((this.dpr+step)*100)/100));
    if(next===this.dpr||!this.stage.clientWidth||!this.stage.clientHeight)return;
    this.dpr=next;
    // Three already resizes the backing store inside setPixelRatio.
    this.renderer.setPixelRatio(next);
    this.resetTiming();
  }

  draw(){
    const {renderer,scene,camera}=this;
    renderer.render(scene.root,camera);
    const cockpit=scene.cockpit||scene.run?.cockpit;
    if(cockpit&&!this.reduceEffects&&renderer.copyFramebufferToTexture){
      this.optics??=new Optics();
      this.optics.apply(renderer,cockpit.weather.current);
    }
  }

  run() {
    // setAnimationLoop rather than requestAnimationFrame: it pauses when the
    // page is hidden, which rAF does not reliably do in a web view.
    this.renderer.setAnimationLoop(() => {
      // Capped because a backgrounded tab returns one enormous delta, and
      // anything integrating against it teleports through the world.
      const dt = Math.min(this.clock.getDelta(), 0.1);
      if(document.hidden)return;
      const scene=this.scene;
      if(!scene)return;
      if(scene===this.lastScene && (scene.constructor===this.menu || scene.state==='paused' || scene.state==='result' || scene.done || scene.frozen))return;
      const waiting=scene.state==='waiting';
      const unchanged=scene===this.lastScene;
      this.lastScene=scene;
      scene.update(dt);
      // The room still polls and updates its DOM countdown. Its 3D world
      // remains stationary while waiting for the other seat.
      if(waiting&&unchanged&&scene.state==='waiting'&&this.scene===scene)return;
      if(dt>0 && scene===this.scene && typeof this.renderer.setPixelRatio==='function')this.adaptDpr(dt);
      this.draw();
      if(this.firstFrame){
        // Exclude synchronous shader compilation and buffer uploads on entry.
        this.firstFrame=false;
        this.clock.getDelta();
      }
    });
  }
}

/// Frees the GPU memory behind a scene graph.
///
/// Removing a mesh from a scene does not release its geometry or its material —
/// those live on until disposed, and a game that restarts a few times without
/// this will run the device out of memory.
export function disposeSceneGraph(root) {
  const resources=new Set();
  root.traverse(object=>{
    if(object.isInstancedMesh)resources.add(object);
    if(object.geometry)resources.add(object.geometry);
    const materials=Array.isArray(object.material)?object.material:[object.material];
    for(const material of materials){
      if(!material||resources.has(material))continue;
      for(const value of Object.values(material))if(value?.isTexture)resources.add(value);
      resources.add(material);
    }
  });
  for(const resource of resources)if(!isPhotoResource(resource))resource.dispose();
  root.clear();
}
