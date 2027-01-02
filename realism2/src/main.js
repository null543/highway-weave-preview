// Entry point: the renderer, the camera and the frame loop, and nothing else.
// Gameplay lives in scenes under src/scenes/.

import * as THREE from 'three';
import {preparePhoto} from './photo.js';
import { SceneManager } from './scene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { registerIcons } from './icons.js';
import { themeColor } from './theme.js';

const stage = document.getElementById('stage');

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
});

// Phones report a device pixel ratio of 3, which means rendering nine times the
// pixels for a difference nobody can see and a frame rate everybody can.
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
renderer.setClearColor(themeColor('--bg'));
stage.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
camera.position.set(0, 3, 7);
camera.lookAt(0, 0, 0);

// Every symbol the HUD asks for by name, published once as CSS variables.
registerIcons(['camera', 'play', 'pause', 'rotate-ccw', 'flag', 'zap', 'skip-forward']);

const params=new URLSearchParams(location.search);
if(params.get('quality')!=='lite'){
  const status=document.createElement('div');
  status.style.cssText='position:fixed;inset:0;display:grid;place-items:center;background:linear-gradient(#06091188,#060911ee),url(assets/tokyo.webp) center/cover;color:#ffdea3;font:600 14px system-ui;letter-spacing:.13em;z-index:99';
  status.textContent='HIGHWAY WEAVE  /  Загрузка GT…';
  document.body.append(status);
  try{await preparePhoto(renderer)}finally{status.remove()}
}
// On window so the running game can be inspected from outside the module graph.
window.game = new SceneManager(renderer, camera, stage);
// A shareable cabin preview must not overwrite the saved camera.
window.game.cockpitPreview=new URLSearchParams(location.search).get('view')==='cockpit';
window.game.start(MenuScene);
window.game.run();
