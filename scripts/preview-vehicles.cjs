/* global __dirname */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const sourceFiles = new Set(['vehicle-model', 'vehicle-detail', 'trail-models', 'vehicles', 'visual-theme', 'procedural-textures', 'emissive', 'ghost-visual', 'respawn-rules', 'surface-atlas','cart-model','steam-model','ambulance-model','roadster-model','tram-model','wagon-model','bike-model','boat-model','formula-model','suv-model','spy-model','truck-model','police-model','noise-displacement']);
const port = 4174;

// Local-only studio: render the exact same procedural models used by the game.
const html = `<!doctype html>
<html lang="pt"><meta charset="utf-8"><title>Ramp Rivals · Studio</title>
<style>body{background:#1d2225;color:#f2f3ef;font:15px system-ui;margin:20px}button{padding:10px;margin:4px}canvas{display:block;max-width:100%;height:auto;background:#b9c3c0}</style>
<h1>Ramp Rivals · Studio</h1>
<p>Seleciona um veículo e guarda a imagem PNG transparente para a garagem.</p>
<div id="cars"></div><button id="save">Guardar PNG</button><div id="view"></div>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/":"/three/"}}</script>
<script type="module">
import * as THREE from 'three';
import { createVehicleModel } from '/model/vehicle-model.js';
import { vehicles } from '/model/vehicles.js';
import { createProceduralTextures } from '/model/procedural-textures.js';
const textures=createProceduralTextures();
// Transparent PNG compositing uses the emissive lenses, not additive screen-space halos.
textures.setGlowEnabled(false);

const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true, preserveDrawingBuffer:true });
renderer.setSize(900,600);
renderer.setClearColor(0,0);
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.2;
document.querySelector('#view').append(renderer.domElement);
const scene=new THREE.Scene();
scene.add(new THREE.HemisphereLight('#f1f8ff','#7c8c75',2.4));
const key=new THREE.DirectionalLight('#fff0cb',3.1); key.position.set(-5,7,-4); scene.add(key);
const fill=new THREE.DirectionalLight('#cae5ff',1.8); fill.position.set(6,4,5); scene.add(fill);
const camera=new THREE.OrthographicCamera(-3,3,2,-2,.1,80);
let modelRoot;
let selected;
function render(id,view){
 if(modelRoot){
   scene.remove(modelRoot);
   const geometries=new Set(),materials=new Set();
   modelRoot.traverse(part=>{if(part.isMesh){geometries.add(part.geometry);(Array.isArray(part.material)?part.material:[part.material]).forEach(m=>materials.add(m))}else if(part.isSprite){materials.add(part.material)}});
   geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
 }
 selected=id;
 const spec=vehicles[id]; const model=createVehicleModel(spec,textures);
 modelRoot=new THREE.Group();
 modelRoot.add(model.body,...model.wheels);
 const suspension=spec.suspensionRest-9.81/(4*spec.suspensionStiffness);
 const axles=[[-spec.track,-1.12],[spec.track,-1.12],[-spec.track,1.15],[spec.track,1.15]];
 model.wheels.forEach((wheel,i)=>wheel.position.set(axles[i][0],-suspension,axles[i][1]*spec.lengthScale));
 model.syncWheelVisuals?.();
 scene.add(modelRoot);
 const bounds=new THREE.Box3().setFromObject(modelRoot);
 const centre=bounds.getCenter(new THREE.Vector3());
 camera.position.copy(centre).add(view==="underside"?new THREE.Vector3(3,-7,4):view==="rear"?new THREE.Vector3(3,2.4,7):new THREE.Vector3(5,3.4,-7));camera.lookAt(centre);camera.updateMatrixWorld(true);
 let x=0,y=0;
 for(const a of [bounds.min.x,bounds.max.x])for(const b of [bounds.min.y,bounds.max.y])for(const c of [bounds.min.z,bounds.max.z]){
  const p=new THREE.Vector3(a,b,c).applyMatrix4(camera.matrixWorldInverse);
  x=Math.max(x,Math.abs(p.x)); y=Math.max(y,Math.abs(p.y));
 }
 const halfHeight=Math.max(y,x/1.5)*1.04;
 camera.left=-halfHeight*1.5;camera.right=halfHeight*1.5;camera.top=halfHeight;camera.bottom=-halfHeight;camera.updateProjectionMatrix();
 renderer.render(scene,camera);
 return renderer.domElement.toDataURL('image/png');
}
window.renderVehicle=render;
for(const spec of Object.values(vehicles)){const button=document.createElement('button');button.textContent=spec.name;button.onclick=()=>render(spec.id);document.querySelector('#cars').append(button)}
document.querySelector('#save').onclick=()=>{const link=document.createElement('a');link.download=selected+'.png';link.href=renderer.domElement.toDataURL('image/png');link.click()};
render('rally');
</script></html>`;

http.createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname === '/') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); response.end(html); return;
  }
  const model = /^\/model\/([\w-]+)\.js$/.exec(url.pathname);
  if (model && sourceFiles.has(model[1])) {
    const source = fs.readFileSync(path.join(root, 'src', 'game', model[1] + '.ts'), 'utf8');
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText
      .replace(/from '(\.\/[\w-]+)'/g, "from '$1.js'");
    response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }); response.end(js); return;
  }
  if (url.pathname.startsWith('/three/') && url.pathname.endsWith('.js')) {
    const directory = path.join(root, 'node_modules', 'three');
    const target = path.resolve(directory, url.pathname.slice('/three/'.length));
    if (target.startsWith(directory + path.sep) && fs.existsSync(target)) {
      response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }); fs.createReadStream(target).pipe(response); return;
    }
  }
  response.writeHead(404); response.end();
}).listen(port, '127.0.0.1', () => console.log('Studio: http://127.0.0.1:' + port));
