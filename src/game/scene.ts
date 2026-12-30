import type { ExpoWebGLRenderingContext } from 'expo-gl';
import * as THREE from 'three';
import { createVehicleModel } from './vehicle-model';
import { Controls, createPhysics, emptyControls, worldBoundary, type Gearing } from './physics';
import { createOrbitCamera, createChaseHeading } from './orbit-camera';
import { createSpeedFov,speedFov } from './speed-fov';
import { terrainHeightAt, terrainHeights, trail } from './terrain';
import { vehicles,defaultVehicleId,sharedVehiclePhysics,type VehicleId } from './vehicles';
import { fitWheelToTerrain } from './wheel-terrain';
import type { InputCommand, PlayerSnapshot, Pose, RoomSnapshot, TestLocation } from './network-types';
import { createRaceTrack } from './race-track-scene';
import { createChallengeScene } from './challenge-scene';
import { createChallengeRun, localCourse, type LocalCourseId } from './challenge-run';
import { createStuntScene,createStuntSceneSteps } from './stunt-scene';
import { createStuntParticles } from './stunt-particles';
import { stuntBakeBounds } from './stunt-course';
import { createCityScene,createCitySceneSteps } from './city-scene';
import { cityBounds } from './city-course';
import { createValleyScene,createValleySceneSteps } from './valley-scene';
import { valleyLost,valleyBakeBounds,valleySunOffset } from './valley-course';
import { createMoonScene,createMoonSceneSteps } from './moon-scene';
import { moonLost,moonBakeBounds,moonSunOffset } from './moon-course';
import { challengeInTunnel, challengeTunnel } from './challenge-course';
import { createPrediction } from './prediction';
import { networkTiming } from './network-config';
import { createCircuitMarkers } from './circuit-race-scene';
import { createEconomyScene } from './economy-scene';
import { economyHeightAt } from './economy-course';
import { graphicQuality } from './interface-config';
import { createLandscape } from './landscape';
import { RallyLook, sunOffset as daylightOffset } from './visual-theme';
import { createSky,applySkyProfile } from './sky';
import { courseWeather } from './course-weather';
import { createHdrEnvironment } from './hdr-sky';
import { createAtmosphereNoise } from './atmosphere-noise';
import { createProceduralTextures, textureMesh,prepareBaseTextures } from './procedural-textures';
import { applyBakedLighting,applyBakedLightingSteps, collectStaticCasters, createBakedLighting,createBakedLightingSteps, markBakedReceiver, type BakedLighting } from './baked-lighting';
import { createPlanarReflection } from './planar-reflection';
import { supportsGPUInstancing } from './gpu-instancing';
import { sectorizeScenery, sectorSize, stuntSectorSize } from './spatial-culling';
import { collectOcclusionCandidates,createOcclusionCulling,terrainOccluders,stuntOccluders } from './occlusion-culling';
import { mountainDetail } from './noise-displacement';
import { createBloom } from './bloom';
import { createMotionBlur } from './motion-blur';
import { createResolutionScaler,renderAdaptiveFrame } from './dynamic-resolution';
import { createNativeFrameTarget } from './native-frame-target';
import { createCourseStreamer } from './course-streamer';
import { loadCourseDetail } from './course-bake-loader';
import { createAdaptiveShadowResolution,applyShadowResolution } from './adaptive-shadows';
import { createAdaptiveLOD } from './adaptive-lod';
import { createAdaptivePostProcessing } from './adaptive-post-processing';
import { finishLoading,finishLoadingAsync,LoadingCancelled,type LoadingOptions } from './loading-steps';
import { compileShaderSteps,linkShaderSteps,shaderObjects,shaderWarmupStats } from './shader-warmup';

type RaceLoadingOptions=LoadingOptions&{takePhysics?:()=>ReturnType<typeof createPhysics>|undefined};
type PreparedLocalCourse={city?:ReturnType<typeof createCityScene>;stunt?:ReturnType<typeof createStuntScene>;valley?:ReturnType<typeof createValleyScene>;moon?:ReturnType<typeof createMoonScene>;model?:ReturnType<typeof createVehicleModel>;physics?:ReturnType<typeof createPhysics>;lighting?:BakedLighting;ownsLighting?:boolean};

const sessionBestTimes: Record<LocalCourseId, Partial<Record<VehicleId, number>>> = {challenge:{},stunt:{},city:{},valley:{},moon:{}};

export function createScene(gl:ExpoWebGLRenderingContext,initialVehicle:VehicleId=defaultVehicleId,native=false,initialCourse?:LocalCourseId){return finishLoading(createSceneSteps(gl,initialVehicle,native,initialCourse));}
export function createSceneAsync(gl:ExpoWebGLRenderingContext,initialVehicle:VehicleId=defaultVehicleId,native=false,initialCourse?:LocalCourseId,options:RaceLoadingOptions={}){return finishLoadingAsync(createSceneSteps(gl,initialVehicle,native,initialCourse,options.takePhysics),options);}
function* createSceneSteps(gl: ExpoWebGLRenderingContext, initialVehicle: VehicleId = defaultVehicleId, native=false, initialCourse?:LocalCourseId,takePhysics?:RaceLoadingOptions['takePhysics']) {
  const cleanup:(()=>void)[]=[];let completed=false;
  try{
  yield 'A iniciar motor gráfico';
  // Native GL has no DOM canvas. Three only needs this small surface adapter.
  const canvas = gl.canvas ?? {
    width: gl.drawingBufferWidth, height: gl.drawingBufferHeight,
    style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {},
    getContext: () => gl,
  };
  // Keep three pinned to r162: Expo Go can expose a WebGLRenderingContext
  // even on GLES 3 devices. r163+ rejects that native context at startup.
  const renderer = new THREE.WebGLRenderer({ canvas: canvas as HTMLCanvasElement, context: gl, antialias: !native });
  cleanup.push(()=>renderer.dispose());
  renderer.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(RallyLook.sky);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();cleanup.push(()=>disposeObjects([scene]));
  yield 'A preparar atmosfera';
  const atmosphere = createAtmosphereNoise();cleanup.push(()=>atmosphere.dispose());
  let hdri:ReturnType<typeof createHdrEnvironment>|undefined;
  if(!initialCourse)hdri=createHdrEnvironment(renderer); scene.environment = hdri?.environment ?? null;cleanup.push(()=>hdri?.dispose());
  let stuntHdri:ReturnType<typeof createHdrEnvironment>|undefined;
  let cityHdri:ReturnType<typeof createHdrEnvironment>|undefined;
  let valleyHdri:ReturnType<typeof createHdrEnvironment>|undefined;
  let moonHdri:ReturnType<typeof createHdrEnvironment>|undefined;
  const sky = createSky(atmosphere, hdri?.image ?? null); scene.add(sky);
  const packed=renderer.capabilities.isWebGL2&&renderer.capabilities.maxTextureSize>=512;
  if(packed)yield* prepareBaseTextures();
  const textures = createProceduralTextures(packed);cleanup.push(()=>textures.dispose());
  const gpuInstancing = supportsGPUInstancing(renderer);
  // Native already uses the single-pass frame target and its own image glow.
  // Do not allocate desktop-only reflection masks or post-processing targets.
  const reflections = native?null:createPlanarReflection(textures);if(reflections){scene.add(reflections.mesh);cleanup.push(()=>{scene.remove(reflections.mesh);reflections.dispose();});}
  const surfaceParticles = createStuntParticles(); scene.add(surfaceParticles.points);cleanup.push(()=>{scene.remove(surfaceParticles.points);surfaceParticles.dispose();});
  const sprayRight = new THREE.Vector3();
  const bloom = reflections?createBloom(renderer, reflections.mesh, atmosphere):null;
  bloom?.resize(gl.drawingBufferWidth, gl.drawingBufferHeight);
  const motionBlur = native?null:createMotionBlur(renderer);
  const nativeFrame=native?createNativeFrameTarget(renderer):null;cleanup.push(()=>{nativeFrame?.dispose();bloom?.dispose();motionBlur?.dispose();});
  motionBlur?.resize(gl.drawingBufferWidth, gl.drawingBufferHeight);
  let challengeScene: ReturnType<typeof createChallengeScene> | ReturnType<typeof createStuntScene> | ReturnType<typeof createCityScene> | ReturnType<typeof createValleyScene> | ReturnType<typeof createMoonScene> | null = null;
  let courseStreamer:ReturnType<typeof createCourseStreamer>|null=null;
  let challenge = createChallengeRun(sessionBestTimes.challenge);
  let reducedGraphics = false;
  let circuitMarkers: ReturnType<typeof createCircuitMarkers> | null = null;
  let economyScene: ReturnType<typeof createEconomyScene> | null = null;
  // Exponential-squared haze adds depth without obscuring the road near the car.
  const fog = new THREE.FogExp2(RallyLook.sky, graphicQuality.normalFogDensity); scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(speedFov.base, gl.drawingBufferWidth / gl.drawingBufferHeight, 0.1, graphicQuality.normalFar);
  const dynamicFov=createSpeedFov();
  surfaceParticles.setViewport(gl.drawingBufferHeight,camera.fov);
  const hemisphere=new THREE.HemisphereLight('#eaf6ff', '#63785c', 1.8);scene.add(hemisphere);
  const sun = new THREE.DirectionalLight('#fff0cb', 3.2);
  sun.position.set(...daylightOffset); sun.castShadow = true;
  const shadowQuality=createAdaptiveShadowResolution(Math.min(graphicQuality.shadowMapSize,renderer.capabilities.maxTextureSize));
  sun.shadow.mapSize.set(shadowQuality.size,shadowQuality.size);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 0.5, far: 70 });
  sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.08;
  scene.add(sun, sun.target);
  // The four standalone races have no dependency on the old free-drive arena.
  // Build that arena only when entering a mode that actually uses it.
  function buildBase(){
  const raceTrack=createRaceTrack(textures,gpuInstancing);scene.add(raceTrack);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), new THREE.MeshStandardMaterial({ color: '#b7b3a5', roughness: 1 }));
  textureMesh(pad, textures, 'concrete', 4);
  pad.rotation.x = -Math.PI / 2; pad.position.y = 0.008; pad.receiveShadow = true; scene.add(pad);
  const grid = new THREE.GridHelper(42, 14, '#b1ad92', '#b1ad92');
  const decoration = new THREE.Group(); scene.add(decoration);
  const generatedLandscape = createLandscape(worldBoundary + 10, textures, gpuInstancing);
  const groundRoot=new THREE.Group();groundRoot.add(generatedLandscape.ground);markBakedReceiver(generatedLandscape.ground);
  const landscape={ground:groundRoot,scenery:generatedLandscape.scenery};
  const baseMountains=landscape.scenery.getObjectByName('Serra facetada') as THREE.Mesh;
  const baseOccluders=terrainOccluders(baseMountains,landscape.scenery,8,mountainDetail.sectors*(2*mountainDetail.rings-1)*3);
  sectorizeScenery(landscape.ground,()=>sectorSize.ground);
  sectorizeScenery(landscape.scenery,()=>sectorSize.landscape);
  sectorizeScenery(raceTrack,()=>sectorSize.track);
  scene.add(landscape.ground, landscape.scenery);
  grid.position.y = 0.014;
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.32; decoration.add(grid);
  // The triangle diagonal matches Cannon's Heightfield, including uneven cells.
  const positions: number[] = []; const colors: number[] = []; const indices: number[] = [];
  const earth = new THREE.Color('#a9926b'); const rock = new THREE.Color('#77877b');
  const moss = new THREE.Color('#75865b');
  const vertexColor = new THREE.Color();
  for (let x = 0; x < trail.columns; x++) {
    for (let z = 0; z < trail.rows; z++) {
      const height = terrainHeights[x][z];
      positions.push(trail.x + x * trail.cellSize, height + 0.006, trail.z - z * trail.cellSize);
      const worldX = trail.x + x * trail.cellSize;
      const worldZ = trail.z - z * trail.cellSize;
      const edge = THREE.MathUtils.smoothstep(Math.abs(worldX + 35), 4, 17);
      vertexColor.copy(earth).lerp(moss, edge * .85).lerp(rock, Math.min(1, height / 8) * .75);
      const track = Math.exp(-((Math.abs(worldX + 35) - 1.7) ** 2) / .95);
      vertexColor.multiplyScalar(.94 + .06 * Math.sin(worldX * .9 + worldZ * .4) - track * .13);
      colors.push(vertexColor.r, vertexColor.g, vertexColor.b);
      if (x < trail.columns - 1 && z < trail.rows - 1) {
        const a = x * trail.rows + z; const b = a + trail.rows;
        indices.push(a, b, a + 1, b + 1, a + 1, b);
      }
    }
  }
  const terrainGeometry = new THREE.BufferGeometry();
  terrainGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  terrainGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  terrainGeometry.setIndex(indices); terrainGeometry.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(terrainGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  textureMesh(terrainMesh, textures, 'dirt', 3.6, 'ground');
  terrainMesh.castShadow = true; terrainMesh.receiveShadow = true; scene.add(terrainMesh);
  baseOccluders.push(...terrainOccluders(terrainMesh,terrainMesh,8));
  const baseOcclusion=createOcclusionCulling(baseOccluders,collectOcclusionCandidates(landscape.scenery));
  // The main two landscape batches remain visible in reduced mode, so their baked shadows still make sense.
  const forestCasters: THREE.Mesh[] = [];
  for (const name of ['Pinheiros low-poly', 'Serra facetada']) {
    landscape.scenery.getObjectByName(name)?.traverse(object => {
      if (object instanceof THREE.Mesh) forestCasters.push(object);
    });
  }
  const baseCasters = [...collectStaticCasters(raceTrack), ...forestCasters];
  const baseLighting = createBakedLighting(baseCasters, 'serra');
  const staticReceivers = [landscape.ground, pad, terrainMesh, raceTrack];
  [pad, terrainMesh].forEach(markBakedReceiver);
  staticReceivers.forEach(root => applyBakedLighting(root, baseLighting));
  // Baked props no longer submit real-time shadows; cars and physical terrain still do.
  baseCasters.forEach(mesh => { mesh.castShadow = false; });
  // Flags mark the entrance and each challenge without invisible collision walls.
  const poleGeometry = new THREE.CylinderGeometry(0.045, 0.045, 2.5, 5);
  const flagGeometry = new THREE.BoxGeometry(0.7, 0.4, 0.06);
  const poleMaterial = new THREE.MeshStandardMaterial({ color: '#4a5145' });
  for (const [z, color] of [[0, '#e6bd6a'], [-44, '#d48b4d'], [-72, '#bb6451']] as const) {
    const flagMaterial = new THREE.MeshStandardMaterial({ color });
    for (const x of [-40, -30]) {
      const pole = new THREE.Mesh(poleGeometry, poleMaterial); pole.position.set(x, 1.25, z);
      const flag = new THREE.Mesh(flagGeometry, flagMaterial); flag.position.set(x + 0.3, 2.15, z);
      decoration.add(pole, flag);
    }
  }
  const border = new THREE.Mesh(new THREE.RingGeometry(23, 23.12, 64), new THREE.MeshBasicMaterial({ color: '#e5dfc0', side: THREE.DoubleSide }));
  border.rotation.x = -Math.PI / 2; border.position.y = 0.02; decoration.add(border);
  return {landscape,raceTrack,pad,terrainMesh,decoration,baseCasters,baseLighting,baseOcclusion,staticReceivers};
  }
  let base:ReturnType<typeof buildBase>|null=null;
  const ensureBase=()=>base??=buildBase();
  function setBaseVisible(visible:boolean){
    const arena=visible?ensureBase():base;if(!arena)return;
    arena.landscape.ground.visible=arena.landscape.scenery.visible=arena.raceTrack.visible=arena.pad.visible=arena.terrainMesh.visible=visible;
    arena.decoration.visible=visible&&!reducedGraphics;
    if(visible){arena.staticReceivers.forEach(root=>applyBakedLighting(root,arena.baseLighting));
      const detail=arena.landscape.scenery.getObjectByName('Vegetação rasteira');if(detail)detail.visible=!reducedGraphics;}
  }
  let refreshChallengeSectors:(()=>void)|null=null;
  let challengeOcclusion:ReturnType<typeof createOcclusionCulling>|null=null;
  let challengeLighting: BakedLighting | null = null; let stuntLighting: BakedLighting | null = null; let valleyLighting:BakedLighting|null=null; let moonLighting:BakedLighting|null=null;
  if(!initialCourse||initialCourse==='challenge'){yield 'A preparar arena';ensureBase();cleanup.push(()=>base?.baseLighting.dispose());}
  yield 'A preparar veículo';
  let carModel = createVehicleModel(vehicles[initialVehicle], textures,native?'mobile':'high'); scene.add(carModel.body, ...carModel.wheels);
  yield 'A preparar colisões';
  let physics = takePhysics?.()??createPhysics(initialVehicle,undefined,initialCourse==='challenge'?true:initialCourse??false);cleanup.push(()=>physics.dispose());
  let pendingInitialCourse=initialCourse;
  let visualVehicle = initialVehicle;
  let localLocation:TestLocation='garage';
  let preferredColor: string | null = null;
  let onlineSession: string | null = null;
  let ownRevision = -1;
  const prediction = createPrediction();
  const snapshots: { state: RoomSnapshot; time: number }[] = [];
  const remoteModels = new Map<string, { model: ReturnType<typeof createVehicleModel>; vehicleId: VehicleId }>();
  const rotationA = new THREE.Quaternion(); const rotationB = new THREE.Quaternion();
  let onlineTelemetry: Pick<PlayerSnapshot, 'speed' | 'longitudinalSpeed' | 'reverse' | 'throttle' | 'gear' | 'shiftGain'> = { speed: 0, reverse: false };
  const target = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const cameraUp = new THREE.Vector3(0, 1, 0);
  const cameraForward = new THREE.Vector3();
  const chaseHeading = createChaseHeading();
  let onlineGrounded = false;
  const sunOffset = new THREE.Vector3(...daylightOffset);
  let cameraMode = 0;
  let cameraHeading = 0;
  const orbit = createOrbitCamera();
  let snapCamera = true;
  let width = gl.drawingBufferWidth;
  let height = gl.drawingBufferHeight;
  const resolution=createResolutionScaler(native);
  const adaptiveLOD=createAdaptiveLOD();
  const postQuality=createAdaptivePostProcessing();
  let renderWidth=width,renderHeight=height;
  let diagnosticMode: 'off'|'baseline'|'no-car'|'scale60'='off';
  let profiledModel:typeof carModel|null=null,profiledCarTriangles=0;
  let simMs=0,prepMs=0,renderMs=0,occMs=0;
  function resizeWorld(size:{width:number;height:number}){
    bloom?.resize(size.width,size.height);
    if(renderWidth===size.width&&renderHeight===size.height)return;
    renderWidth=size.width;renderHeight=size.height;
    motionBlur?.resize(renderWidth,renderHeight);
    surfaceParticles.setViewport(renderHeight,camera.fov);
  }
  let disposed = false;
  let shaderWarmupFailed=false;
  const blockedControls = emptyControls();
  const noInputs: InputCommand[] = [];
  const frameInfo = { ghostRemaining:0,speed: 0, engineSpeed: 0, reverse: false, throttle: false, gear: undefined as number | undefined, shiftGain: undefined as number | undefined, challenge: challenge.status(), networkInputs: noInputs };
  function liftAboveTerrain(position: THREE.Vector3) {
    position.y = Math.max(position.y, (challengeScene ? localCourse(challenge.status().courseId).heightAt(position.x,position.z) : terrainHeightAt(position.x, position.z)) + 1.2);
  }
  function disposeObjects(objects: THREE.Object3D[], extraMaterials: THREE.Material[] = []) {
    const geometries = new Set<THREE.BufferGeometry>(); const materials = new Set<THREE.Material>(extraMaterials);
    objects.forEach(root => root.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
        if (object instanceof THREE.InstancedMesh) object.dispose();
        geometries.add(object.geometry);
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach(material => materials.add(material));
      } else if (object instanceof THREE.Sprite) {
        // Sprite geometry is shared by Three. Only its per-object material is disposed here.
        materials.add(object.material);
      }
    }));
    geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
  }
  function removeModel(model: ReturnType<typeof createVehicleModel>) {
    const objects = [model.body, ...model.wheels]; scene.remove(...objects); disposeObjects(objects);
  }
  function prepareCourseWeather(stunt:boolean|'city'|'valley'|'moon') {
    if(stunt===false&&hdri===undefined)hdri=createHdrEnvironment(renderer);
    if(stunt===true&&stuntHdri===undefined)stuntHdri=createHdrEnvironment(renderer,'stunt');
    if(stunt==='city'&&cityHdri===undefined)cityHdri=createHdrEnvironment(renderer,'city');
    if(stunt==='valley'&&valleyHdri===undefined)valleyHdri=createHdrEnvironment(renderer,'valley');
    if(stunt==='moon'&&moonHdri===undefined)moonHdri=createHdrEnvironment(renderer,'moon');
  }
  function applyCourseWeather(stunt:boolean|'city'|'valley'|'moon') {
    prepareCourseWeather(stunt);
    const selected=stunt==='moon'?moonHdri:stunt==='valley'?valleyHdri:stunt==='city'?cityHdri:stunt?stuntHdri:hdri;
    const weather=courseWeather(stunt,reducedGraphics);
    // Draw the far-depth sky after opaque terrain on the two native courses:
    // early depth rejection avoids shading the sky behind hills and roads.
    sky.renderOrder=native&&(stunt==='valley'||stunt==='moon')?1000:-1000;
    applySkyProfile(sky,stunt==='moon'?'moon':stunt==='valley'?'valley':stunt==='city'?'city':stunt?'stunt':'serra',selected?.image??null,reducedGraphics);
    scene.environment=reducedGraphics?null:selected?.environment??null;
    fog.color.set(weather.fogColor);fog.density=weather.fogDensity;
    renderer.setClearColor(weather.fogColor);
    sun.color.set(weather.sunColor);sun.intensity=weather.sunIntensity;hemisphere.color.set(weather.hemiSky);hemisphere.groundColor.set(weather.hemiGround);hemisphere.intensity=weather.hemiIntensity;
    if(stunt==='moon')sunOffset.set(...moonSunOffset).setLength(48);else if(stunt==='valley')sunOffset.set(...valleySunOffset).setLength(48);else sunOffset.set(...daylightOffset);
    bloom?.setSunDirection(sunOffset,stunt==='valley'?22:0);
    bloom?.setMistScale(weather.mistScale);
    bloom?.setCityMist(stunt==='city'&&challengeScene&&'lighting' in challengeScene?challengeScene.lighting.lightmap:null);
    camera.far=native&&stunt==='city'?Math.min(weather.far,460):weather.far;camera.updateProjectionMatrix();
  }
  function releaseChallenge() {
    courseStreamer?.dispose();courseStreamer=null;
    surfaceParticles.clear();
    if (!challengeScene) return;
    scene.remove(challengeScene.group); disposeObjects([challengeScene.group]); if('lighting' in challengeScene)challengeScene.lighting.dispose(); if('surfaceMaps' in challengeScene)challengeScene.surfaceMaps.dispose(); challengeScene = null;refreshChallengeSectors=null;challengeOcclusion=null;
  }
  function releaseNetworkVisuals() {
    for (const item of [economyScene, circuitMarkers]) if (item) { scene.remove(item.group); disposeObjects([item.group], 'materials' in item ? item.materials : []); }
    economyScene = null; circuitMarkers = null;
  }
  function pose(object: THREE.Object3D, from: Pose, to: Pose, alpha: number) {
    object.position.set(from.position.x, from.position.y, from.position.z).lerp(to.position as THREE.Vector3, alpha);
    rotationA.set(from.quaternion.x, from.quaternion.y, from.quaternion.z, from.quaternion.w);
    rotationB.set(to.quaternion.x, to.quaternion.y, to.quaternion.z, to.quaternion.w);
    object.quaternion.copy(rotationA).slerp(rotationB, alpha);
  }
  function updateModel(model: ReturnType<typeof createVehicleModel>, from: PlayerSnapshot, to: PlayerSnapshot, alpha: number) {
    model.setColor(to.color ?? vehicles[to.vehicleId].color);
    if (from.revision !== to.revision || from.vehicleId !== to.vehicleId) { from = to; alpha = 1; }
    pose(model.body, from.body, to.body, alpha);
    model.setGhostRemaining(THREE.MathUtils.lerp(from.physics?.ghostRemaining??0,to.physics?.ghostRemaining??0,alpha));
    const spec = sharedVehiclePhysics;
    model.wheels.forEach((wheel, i) => {
      if (!from.wheels[i] || !to.wheels[i]) return;
      pose(wheel, from.wheels[i], to.wheels[i], alpha);
      fitWheelToTerrain(wheel.position, wheel.quaternion, model.body.quaternion, spec.wheelRadius, spec.wheelWidth, to.physics?.competitionFuel !== undefined ? economyHeightAt : undefined);
    });
    model.syncWheelVisuals?.();
  }
  function renderOnline() {
    if (!snapshots.length) return onlineTelemetry;
    const latest = snapshots[snapshots.length - 1];
    const targetTime = Date.now() - networkTiming.interpolationMs;
    let before = snapshots[0]; let after = latest;
    for (const item of snapshots) {
      if (item.time <= targetTime) before = item;
      if (item.time >= targetTime) { after = item; break; }
    }
    const alpha = before === after ? 1 : THREE.MathUtils.clamp((targetTime - before.time) / Math.max(1, after.time - before.time), 0, 1);
    for (const player of latest.state.players) {
      let to = after.state.players.find(value => value.id === player.id) ?? player;
      let from = before.state.players.find(value => value.id === player.id) ?? to;
      if (to.revision !== player.revision || to.vehicleId !== player.vehicleId) { from = player; to = player; }
      if (player.id === onlineSession) {
        if (visualVehicle !== player.vehicleId) {
          removeModel(carModel); carModel = createVehicleModel(vehicles[player.vehicleId], textures,native?'mobile':'high'); visualVehicle = player.vehicleId;
          scene.add(carModel.body, ...carModel.wheels);
        }
        if (ownRevision !== player.revision) { snapCamera = true; chaseHeading.reset(); ownRevision = player.revision; }
        carModel.body.visible = true; carModel.wheels.forEach(wheel => { wheel.visible = true; });
        const predicted = prediction.pose();
        if (predicted) {
          const { car, offset } = predicted;
          carModel.setColor(player.color ?? vehicles[player.vehicleId].color);
          carModel.body.position.set(car.chassis.position.x + offset.x, car.chassis.position.y + offset.y, car.chassis.position.z + offset.z);
          carModel.body.quaternion.set(car.chassis.quaternion.x, car.chassis.quaternion.y, car.chassis.quaternion.z, car.chassis.quaternion.w);
          const transforms = car.getWheelTransforms(false);
          carModel.wheels.forEach((wheel, i) => {
            const t = transforms[i]; wheel.position.set(t.position.x + offset.x, t.position.y + offset.y, t.position.z + offset.z);
            wheel.quaternion.set(t.quaternion.x, t.quaternion.y, t.quaternion.z, t.quaternion.w);
          });
          carModel.syncWheelVisuals?.();
          carModel.setGhostRemaining(car.ghostRemaining());frameInfo.ghostRemaining=car.ghostRemaining();
          onlineTelemetry = predicted.telemetry;
          onlineGrounded = car.vehicle.wheelInfos.some(wheel => wheel.isInContact);
        } else {
          updateModel(carModel, from, to, alpha);frameInfo.ghostRemaining=player.physics?.ghostRemaining??0;
          onlineTelemetry = { speed: player.speed, longitudinalSpeed: player.longitudinalSpeed, reverse: player.reverse, throttle: player.throttle, gear: player.gear, shiftGain: player.shiftGain };
          onlineGrounded = player.physics?.wheels.some(wheel => wheel.isInContact) ?? false;
        }
        if (player.controlsEnabled === false) onlineTelemetry.throttle = false;
      } else {
        let entry = remoteModels.get(player.id);
        if (entry && entry.vehicleId !== player.vehicleId) { removeModel(entry.model); remoteModels.delete(player.id); entry = undefined; }
        if (!entry) {
          entry = { model: createVehicleModel(vehicles[player.vehicleId], textures,native?'mobile':'high'), vehicleId: player.vehicleId };
          remoteModels.set(player.id, entry); scene.add(entry.model.body, ...entry.model.wheels);
        }
        updateModel(entry.model, from, to, alpha);
      }
    }
    for (const [id, entry] of remoteModels) {
      if (!latest.state.players.some(player => player.id === id)) { removeModel(entry.model); remoteModels.delete(id); }
    }
    return onlineTelemetry;
  }
  function recoverLocal(location=localLocation){
    const recovery=challenge.recover();
    if(recovery)physics.respawn(recovery);
    else if(challenge.status().phase!=='idle')return false;
    else {
      localLocation=location;
      if(location==='race')physics.startRace();else if(location==='trail')physics.startTrail();else physics.reset();
      physics.beginGhost();
    }
    frameInfo.challenge=challenge.status();frameInfo.ghostRemaining=physics.ghostRemaining();
    carModel.setGhostRemaining(physics.ghostRemaining());surfaceParticles.clear();snapCamera=true;chaseHeading.reset();
    return true;
  }
  function frame(dt: number, controls: Controls, gearing: Gearing = 'high', draw = true, frameInterval=dt) {
    const measuring=diagnosticMode!=='off'&&draw;
    const began=measuring?performance.now():0;
    const networkInputs: InputCommand[] = onlineSession ? prediction.advance(dt, controls, gearing) : noInputs;
    if (!onlineSession) carModel.setColor(preferredColor ?? vehicles[visualVehicle].color);
    const run = frameInfo.challenge;
    const blocked = run.phase === 'countdown' || run.phase === 'finished';
    let telemetry = onlineSession ? renderOnline() : physics.step(dt, blocked ? blockedControls : controls, gearing,false,blocked);
    if(!onlineSession){
      const p=physics.chassis.position;
      const outsideCity=!!challengeScene&&run.courseId==='city'&&(p.x<cityBounds.minX-20||p.x>cityBounds.maxX+20||p.z<cityBounds.minZ-20||p.z>cityBounds.maxZ+20);
      const outsideValley=!!challengeScene&&run.courseId==='valley'&&valleyLost(p.x,p.y,p.z);
      const outsideMoon=!!challengeScene&&run.courseId==='moon'&&moonLost(p.x,p.y,p.z);
      if(!blocked&&(physics.isWrecked()||outsideCity||outsideValley||outsideMoon)&&recoverLocal())telemetry=physics.getTelemetry();
      frameInfo.ghostRemaining=physics.ghostRemaining();carModel.setGhostRemaining(frameInfo.ghostRemaining);
    }
    carModel.setBrakeLights(!blocked && controls.brake);
    const level = challengeScene ? challenge.step(Math.min(dt, .05), physics.chassis.position) : run;
    challengeScene?.update(level.passed);
    if (!onlineSession) {
    const { chassis } = physics;
    carModel.body.position.copy(chassis.interpolatedPosition);
    carModel.body.quaternion.copy(chassis.interpolatedQuaternion);
    const wheelTransforms = physics.getWheelTransforms();
    carModel.wheels.forEach((wheel, i) => {
      const transform = wheelTransforms[i];
      wheel.position.copy(transform.position); wheel.quaternion.copy(transform.quaternion);
    });
    carModel.syncWheelVisuals?.();
    }
    if (challengeScene && (level.courseId === 'stunt'||level.courseId==='moon') && !onlineSession) {
      sprayRight.set(1,0,0).applyQuaternion(carModel.body.quaternion);
      surfaceParticles.update(dt,physics.vehicle.wheelInfos,physics.chassis.velocity,sprayRight,level.phase === 'running',visualVehicle==='bike',level.courseId==='moon');
    }
    const simEnd=measuring?performance.now():0;
    if (width !== gl.drawingBufferWidth || height !== gl.drawingBufferHeight) {
      width = gl.drawingBufferWidth; height = gl.drawingBufferHeight;
      renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
      resolution.pause();shadowQuality.pause();adaptiveLOD.pause();postQuality.pause();resizeWorld({width,height});
    }
    const portrait = width < height;
    const tunnelCamera = cameraMode !== 2 && challengeScene !== null && challenge.status().courseId === 'challenge' && challengeInTunnel(carModel.body.position.x, carModel.body.position.z);
    // The local routes already maintain a steering-only heading in physics.
    // Keep the chase rig independent of any front/back or lateral flip.
    cameraHeading = chaseHeading.update(
      carModel.body.quaternion, dt, cameraMode === 0 ? 1.8 : 2.2, snapCamera,
      onlineSession ? null : physics.getSteeringHeading(),
      onlineSession ? onlineGrounded : physics.vehicle.wheelInfos.some(wheel => wheel.isInContact),
    );
    if (cameraMode === 2) {
      const position = orbit.offset(portrait ? 17 : 13);
      offset.set(position.x, position.y, position.z);
    } else {
      offset.set(0, cameraMode === 0 ? 4.2 : 2.6, cameraMode === 0 ? 9.2 : 5.8);
      if (tunnelCamera) offset.set(0, 1.9, 6.5);
      if (portrait) offset.multiplyScalar(1.25);
      offset.applyAxisAngle(cameraUp, cameraHeading);
    }
    desired.copy(carModel.body.position).add(offset);
    desired.y = Math.max(desired.y, carModel.body.position.y + (cameraMode === 2 ? 1.5 : 3));
    // Lift both the desired and smoothed camera positions above the actual mesh.
    liftAboveTerrain(desired);
    camera.position.lerp(desired, snapCamera ? 1 : 1 - Math.exp(-dt * 4));
    if (tunnelCamera) {
      camera.position.y = Math.min(camera.position.y, challengeTunnel.clearance - .3);
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, challengeTunnel.x - 3.2, challengeTunnel.x + 3.2);
    }
    liftAboveTerrain(camera.position);
    target.copy(carModel.body.position); target.y += cameraMode === 2 || tunnelCamera ? .5 : 1.75;
    if (cameraMode !== 2) {
      cameraForward.set(0, 0, -1).applyAxisAngle(cameraUp, cameraHeading);
      // Aim further up the driving line so the new landscape and upcoming turns are visible.
      const lookAhead = (tunnelCamera ? 0 : cameraMode === 0 ? 4.2 : 2.1)
        + THREE.MathUtils.clamp(telemetry.speed / 55, 0, 1.2);
      target.addScaledVector(cameraForward, lookAhead);
    }
    camera.lookAt(target); const cameraCut = snapCamera || cameraMode === 2;
    // Use horizontal motion, not the accelerator button alone or the
    // vertical speed of a flip/fall. Free orbit and tunnels keep a fixed lens.
    const speedKmh=blocked?0:onlineSession?telemetry.speed:Math.hypot(physics.chassis.velocity.x,physics.chassis.velocity.z)*3.6;
    const newFov=dynamicFov.update(speedKmh,dt,!blocked&&!telemetry.reverse&&!!telemetry.throttle,cameraCut,cameraMode!==2&&!tunnelCamera);
    if(Math.abs(newFov-camera.fov)>.025){
      camera.fov=newFov;camera.updateProjectionMatrix();surfaceParticles.setViewport(renderHeight,camera.fov);
    }
    snapCamera = false;
    sun.position.copy(target).add(sunOffset); sun.target.position.copy(target);
    if (draw) {
      if(nativeFrame ? !nativeFrame.enabled : !motionBlur?.canPresentScaled(width,height))resolution.disable();
      const adaptiveScale=resolution.sample(frameInterval);
      const scale = diagnosticMode==='scale60' && !onlineSession && resolution.enabled ? .6 : adaptiveScale;
      if(!reducedGraphics&&!native)applyShadowResolution(sun.shadow,shadowQuality.sample(frameInterval,scale));
      if(challengeScene && 'updateLandscape' in challengeScene){
        const tier=adaptiveLOD.sample(frameInterval,scale,reducedGraphics||native?0:shadowQuality.size,resolution.enabled);
        challengeScene.updateLandscape(camera.position,reducedGraphics||native,tier);
      }else adaptiveLOD.pause();
      if(!reducedGraphics&&!native){
        const postTier=postQuality.sample(frameInterval,scale,shadowQuality.size,resolution.enabled);
        bloom?.setQuality(postTier);reflections?.setQuality(postTier);
      }else postQuality.pause();
      refreshChallengeSectors?.();
      if(challengeScene&&'updateLights' in challengeScene)challengeScene.updateLights(carModel.body.position,carModel.body.quaternion,reducedGraphics||native,frameInterval);
      if(challengeScene&&'rain' in challengeScene)challengeScene.rain.advance(dt,reducedGraphics||native,adaptiveLOD.tier);
      if(challengeScene&&'advanceWater' in challengeScene)challengeScene.advanceWater(dt);
      atmosphere.advance(dt);
      // Emergency lights are cosmetic and use the same time for all rendering passes.
      const lightTime=Date.now()/1000;
      carModel.setEmergencyTime?.(lightTime,reducedGraphics);
      for(const entry of remoteModels.values())entry.model.setEmergencyTime?.(lightTime,reducedGraphics);
      reflections?.update(carModel.body.position,challengeScene&&challenge.status().courseId==='valley'?'valley':challengeScene&&challenge.status().courseId==='city'?'city':!!challengeScene&&challenge.status().courseId==='stunt',dt);
      const occlusion=challengeOcclusion??base?.baseOcclusion;
      const atlas=challengeScene?('lighting' in challengeScene?challengeScene.lighting.occlusion:challenge.status().courseId==='moon'?moonLighting?.occlusion:challenge.status().courseId==='valley'?valleyLighting?.occlusion:challenge.status().courseId==='stunt'?stuntLighting?.occlusion:challengeLighting?.occlusion)??base?.baseLighting.occlusion:base?.baseLighting.occlusion;
      const hideCar=diagnosticMode==='no-car'&&!onlineSession;
      const diagnosticRoots=hideCar?[carModel.body,...carModel.wheels]:[];
      const previousVisibility=diagnosticRoots.map(root=>root.visible);
      if(diagnosticMode!=='off')renderer.info.reset();
      try {
        diagnosticRoots.forEach(root=>{root.visible=false;});
        const beforeOcclusion=measuring?performance.now():0;
        // Both native maps use cheaper geometry and scene batches. Avoid the
        // extra CPU depth-grid pass; hardware frustum/depth tests remain active.
        if(!(challengeScene&&(challenge.status().courseId==='moon'||challenge.status().courseId==='valley'||native&&(challenge.status().courseId==='city'||challenge.status().courseId==='stunt'))))occlusion?.apply(camera);
        const beforeRender=measuring?performance.now():0;
        if(measuring){simMs=simEnd-began;prepMs=beforeRender-simEnd;occMs=beforeRender-beforeOcclusion;}
        if(nativeFrame){
          nativeFrame.render({width,height},scale,resizeWorld,()=>renderer.render(scene,camera));
          if(!nativeFrame.enabled)resolution.disable();
        }else renderAdaptiveFrame(renderer,{width,height},scale,resizeWorld,
          ()=>bloom!.render(scene,camera,atlas),
          upscale=>motionBlur!.render(camera,carModel.body,blocked?0:telemetry.speed,dt,cameraCut,upscale),
          ()=>resolution.disable());
      } finally {
        occlusion?.restore();
        diagnosticRoots.forEach((root,index)=>{root.visible=previousVisibility[index];});
      }
      gl.endFrameEXP();
      // Stream the next visual sector after drawing, never inside physics.
      if(courseStreamer&&!onlineSession)courseStreamer.tick(physics.chassis.position,physics.chassis.velocity);
      if(measuring)renderMs=Math.max(0,performance.now()-began-simMs-prepMs);
    } else {motionBlur?.reset();resolution.pause();shadowQuality.pause();adaptiveLOD.pause();postQuality.pause();}
    frameInfo.speed = telemetry.speed; frameInfo.reverse = telemetry.reverse;
    frameInfo.engineSpeed = Math.abs(telemetry.longitudinalSpeed ?? telemetry.speed);
    frameInfo.gear = telemetry.gear; frameInfo.shiftGain = telemetry.shiftGain;
    frameInfo.throttle = telemetry.throttle ?? (controls.brake ? telemetry.reverse : controls.throttle !== controls.reverse);
    frameInfo.challenge = level; frameInfo.networkInputs = networkInputs;
    return frameInfo;
  }
  function disposePreparation(p:PreparedLocalCourse){
    const visual=p.city??p.stunt??p.valley??p.moon;
    if(visual)disposeObjects([visual.group]);p.city?.lighting.dispose();p.city?.surfaceMaps.dispose();
    if(p.model)disposeObjects([p.model.body,...p.model.wheels]);p.physics?.dispose();if(p.ownsLighting)p.lighting?.dispose();
  }
  /** Build a lighting-only target for the selected race. Precompile real
   * material instances without attaching or changing the old course. */
  function* prepareCourseShaders(group:THREE.Object3D,model:typeof carModel,courseId:Exclude<LocalCourseId,'challenge'>,onlyCar=false){
    const target=new THREE.Scene();
    target.fog=fog;
    const hdri=courseId==='city'?cityHdri:courseId==='valley'?valleyHdri:courseId==='moon'?moonHdri:stuntHdri;
    target.environment=reducedGraphics?null:hdri?.environment??null;
    target.add(hemisphere.clone(),sun.clone());
    // The light pool's size (not its current intensity/location) is part of
    // the program key. Match the count that the render loop actually uses.
    let points=0,spots=0;
    group.traverse(object=>{
      if(object instanceof THREE.PointLight){
        if(courseId!=='city'||points++<(native||reducedGraphics?2:5))target.add(object.clone());
      }else if(object instanceof THREE.SpotLight){
        if(courseId!=='city'||spots++<(native||reducedGraphics?1:2))target.add(object.clone());
      }else if(object instanceof THREE.Light)target.add(object.clone());
    });
    const carRoots=[model.body,...model.wheels];
    const roots:THREE.Object3D[]=onlyCar?carRoots:[group,sky,...carRoots,surfaceParticles.points];
    if(reflections&&!reducedGraphics&&!onlyCar&&courseId!=='moon')roots.push(reflections.mesh);
    const objects=shaderObjects(roots);
    let reflectionTarget:THREE.WebGLRenderTarget|undefined;
    try{
      yield* compileShaderSteps(renderer,camera,target,objects,nativeFrame?.shaderTarget??null);
      // The desktop mirror renders linear colour into a separate target.
      if(reflections&&!reducedGraphics&&courseId!=='moon'){
        reflectionTarget=new THREE.WebGLRenderTarget(1,1);
        yield* compileShaderSteps(renderer,camera,target,objects,reflectionTarget,'A preparar shaders dos reflexos');
      }
      if(nativeFrame&&!onlyCar)yield* nativeFrame.precompileSteps();
      if(bloom)yield* bloom.precompileSteps(roots,camera,target);
      if(motionBlur&&!onlyCar){yield 'A preparar pós-processamento';motionBlur.precompile();}
      yield* linkShaderSteps(renderer);
      shaderWarmupFailed=false;
    }catch{
      // Some mobile drivers reject specific optional GL paths. The original
      // lazy render remains available rather than turning a warmup into a
      // failed race. No graphics settings are changed here.
      shaderWarmupFailed=true;
    }finally{reflectionTarget?.dispose();}
  }
  function* prepareLocalCourse(id:VehicleId,courseId:Exclude<LocalCourseId,'challenge'>,p:PreparedLocalCourse,takePhysics?:RaceLoadingOptions['takePhysics']){
    if(id!==visualVehicle){yield 'A preparar veículo';p.model=createVehicleModel(vehicles[id],textures,native?'mobile':'high');}
    if(pendingInitialCourse!==courseId||id!==visualVehicle){yield 'A preparar colisões';p.physics=takePhysics?.()??createPhysics(id,undefined,courseId);}
    if(challengeScene&&challenge.status().courseId===courseId){
      if(p.model)yield* prepareCourseShaders(challengeScene.group,p.model,courseId,true);
      return;
    }
    if(courseId==='city')p.city=yield* createCitySceneSteps(textures,gpuInstancing,native);
    else if(courseId==='stunt')p.stunt=yield* createStuntSceneSteps(textures,gpuInstancing,native);
    else if(courseId==='valley')p.valley=yield* createValleySceneSteps(textures,gpuInstancing,native);
    else p.moon=yield* createMoonSceneSteps(textures,gpuInstancing,native);
    const visual=(p.city??p.stunt??p.valley??p.moon)!;
    if(!p.city){
      yield 'A preparar iluminação';const casters=collectStaticCasters(visual.group);
      p.lighting=courseId==='moon'?moonLighting??undefined:courseId==='valley'?valleyLighting??undefined:stuntLighting??undefined;
      if(!p.lighting){p.lighting=yield* createBakedLightingSteps(casters,courseId==='moon'?'moon':courseId==='valley'?'valley':'stunt',courseId==='moon'?moonBakeBounds:courseId==='valley'?valleyBakeBounds:stuntBakeBounds,courseId==='moon'?moonSunOffset:courseId==='valley'?valleySunOffset:daylightOffset);p.ownsLighting=true;}
      casters.forEach(mesh=>{mesh.castShadow=false;});yield* applyBakedLightingSteps(visual.group,p.lighting);
    }
    yield 'A preparar céu';prepareCourseWeather(courseId==='stunt'?true:courseId);
    yield* prepareCourseShaders(visual.group,p.model??carModel,courseId);
    yield 'A finalizar corrida';
  }
  completed=true;
  return {
    frame,
    shaderStatus(){return {...shaderWarmupStats(renderer),fallback:shaderWarmupFailed};},
    pauseResolution(){resolution.pause();shadowQuality.pause();adaptiveLOD.pause();postQuality.pause();},
    resolutionStatus(){return {scale:resolution.scale,width:renderWidth,height:renderHeight,nativeWidth:width,nativeHeight:height,shadowMapSize:reducedGraphics?0:shadowQuality.size,lodTier:adaptiveLOD.tier,postTier:postQuality.tier};},
    setPerformanceMode(mode: typeof diagnosticMode){
      diagnosticMode=mode;renderer.info.autoReset=mode==='off';
    },
    performanceStatus(){
      if(profiledModel!==carModel){
        profiledModel=carModel;profiledCarTriangles=0;
        [carModel.body,...carModel.wheels].forEach(root=>root.traverse(object=>{
          if(object instanceof THREE.Mesh)profiledCarTriangles+=(object.geometry.index?.count??object.geometry.attributes.position.count)/3;
        }));
      }
      return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,carTriangles:profiledCarTriangles,simMs,prepMs,renderMs,occMs,fov:camera.fov,
        width:renderWidth,height:renderHeight,nativeWidth:width,nativeHeight:height,
        scalerEnabled:resolution.enabled,webgl2:renderer.capabilities.isWebGL2,instancing:gpuInstancing,
        shadowSize:reducedGraphics||native?0:shadowQuality.size,lodTier:adaptiveLOD.tier,postTier:reducedGraphics?-1:native?-2:postQuality.tier};
    },
    setReducedGraphics(reduced: boolean) {
      reducedGraphics = reduced;resolution.pause();shadowQuality.pause();adaptiveLOD.pause();postQuality.pause();
      // Only visual detail changes. Track surfaces, barriers, checkpoints,
      // pickups and all vehicle bodies remain visible and physically identical.
      renderer.shadowMap.enabled = !reduced&&!native; sun.castShadow = !reduced&&!native;
      // On native, the world is drawn once. Baked lighting, material highlights,
      // fog and a sampled-image glow replace repeated full-scene passes.
      reflections?.setReduced(reduced); bloom?.setReduced(reduced); motionBlur?.setReduced(reduced);
      nativeFrame?.setGlow(!reduced);
      surfaceParticles.setReduced(reduced);
      if(base)base.decoration.visible = !reduced && !(challengeScene && challenge.status().courseId !== 'challenge');
      if(!pendingInitialCourse)applyCourseWeather(challengeScene&&challenge.status().courseId==='moon'?'moon':challengeScene&&challenge.status().courseId==='valley'?'valley':challengeScene&&challenge.status().courseId==='city'?'city':!!challengeScene&&challenge.status().courseId==='stunt');
      for (const name of ['Vegetação rasteira']) {
        const detail = base?.landscape.scenery.getObjectByName(name); if (detail) detail.visible = !reduced;
      }
      textures.setGlowEnabled(!reduced);
      scene.traverse(object => {
        if (object.userData.isGlow) object.visible = !reduced && object.userData.glowActive !== false;
      });
      if ((reduced||native) && sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    },
    setPreferredColor(color: string | null) { preferredColor = color; },
    clearPredictionInput() { prediction.clearPending(); },
    suspendPrediction() { prediction.suspend(); },
    setVehicle(id: VehicleId, location: TestLocation) {
      frameInfo.challenge = challenge.cancel(); releaseChallenge();pendingInitialCourse=undefined;setBaseVisible(true);applyCourseWeather(false);
      const oldObjects = [carModel.body, ...carModel.wheels];
      scene.remove(...oldObjects); disposeObjects(oldObjects);
      physics.dispose();
      carModel = createVehicleModel(vehicles[id], textures,native?'mobile':'high'); physics = createPhysics(id);
      visualVehicle = id;localLocation=location;frameInfo.ghostRemaining=0;
      scene.add(carModel.body, ...carModel.wheels);
      if (location === 'trail') physics.startTrail();
      if (location === 'race') physics.startRace();
      snapCamera = true; chaseHeading.reset(); orbit.cancel();
    },
    setNetworkSnapshot(snapshot: RoomSnapshot, sessionId: string) {
      if (onlineSession === sessionId && snapshots.length && snapshot.tick <= snapshots[snapshots.length - 1].state.tick) return;
      const round = snapshot.tournament;
      if (snapshot.economy && !economyScene) {
        economyScene = createEconomyScene(textures); scene.add(economyScene.group);
        applyBakedLighting(economyScene.group, ensureBase().baseLighting);
      }
      if (round && !circuitMarkers) { circuitMarkers = createCircuitMarkers(); scene.add(circuitMarkers.group); }
      if (economyScene) {
        economyScene.group.visible = !!snapshot.economy && (round?.phase === 'race' || round?.phase === 'countdown' || round?.phase === 'results');
        economyScene.update(snapshot.economy?.collected ?? []);
      }
      if (circuitMarkers) { circuitMarkers.group.visible = round?.phase === 'race' || round?.phase === 'countdown';
        if (round) circuitMarkers.update(round.members.find(m => m.id === sessionId)?.passed ?? 0); }
      if (challengeScene) { frameInfo.challenge = challenge.cancel(); releaseChallenge();setBaseVisible(true);applyCourseWeather(false); }
      if (onlineSession !== sessionId) {
        onlineSession = sessionId; ownRevision = -1; snapshots.length = 0;
        carModel.body.visible = false; carModel.wheels.forEach(wheel => { wheel.visible = false; });
        snapCamera = true; chaseHeading.reset(); onlineGrounded = false;
      }
      if (snapshots.length && snapshot.tick <= snapshots[snapshots.length - 1].state.tick) return;
      prediction.reconcile(snapshot, sessionId);
      snapshots.push({ state: snapshot, time: Date.now() });
      if (snapshots.length > 8) snapshots.shift();
    },
    leaveNetwork(id: VehicleId) {
      releaseNetworkVisuals();
      prediction.dispose();
      onlineSession = null; snapshots.length = 0; ownRevision = -1;
      for (const entry of remoteModels.values()) removeModel(entry.model);
      remoteModels.clear(); onlineTelemetry = { speed: 0, reverse: false };
      this.setVehicle(id, 'garage');
    },
    reset(location?:TestLocation) { if(!onlineSession)recoverLocal(location); },
    localBestTimes(courseId: LocalCourseId) { return {...sessionBestTimes[courseId]}; },
    async startChallengeAsync(id:VehicleId=visualVehicle,courseId:LocalCourseId='challenge',options:RaceLoadingOptions={}){
      if(disposed||onlineSession)return;
      if(courseId==='challenge'||challengeScene&&challenge.status().courseId===courseId&&id===visualVehicle)return this.startChallenge(id,courseId);
      const p:PreparedLocalCourse={};
      try{await finishLoadingAsync(prepareLocalCourse(id,courseId,p,options.takePhysics),{...options,cancelled:()=>disposed||!!onlineSession||!!options.cancelled?.()});
        if(disposed||onlineSession||options.cancelled?.())throw new LoadingCancelled();
        return this.startChallenge(id,courseId,p);
      }finally{disposePreparation(p);}
    },
    startChallenge(id: VehicleId = visualVehicle, courseId: LocalCourseId = 'challenge',p?:PreparedLocalCourse) {
      if (onlineSession) return;
      const reuseCourse=!!challengeScene&&challenge.status().courseId===courseId;
      if(reuseCourse)surfaceParticles.clear();else releaseChallenge();
      if(id!==visualVehicle){removeModel(carModel);carModel=p?.model??createVehicleModel(vehicles[id],textures,native?'mobile':'high');if(p)p.model=undefined;scene.add(carModel.body,...carModel.wheels);}
      if(pendingInitialCourse!==courseId||id!==visualVehicle){physics.dispose();physics=p?.physics??createPhysics(id,undefined,courseId==='challenge'?true:courseId);if(p)p.physics=undefined;}
      pendingInitialCourse=undefined;visualVehicle=id;localLocation='garage';frameInfo.ghostRemaining=0;carModel.setGhostRemaining(0);chaseHeading.reset();
      challenge = createChallengeRun(sessionBestTimes[courseId], courseId);
      physics.reset(localCourse(courseId).spawn); frameInfo.challenge = challenge.start(id);
      if(reuseCourse&&challengeScene){
        challengeScene.update(0);snapCamera=true;orbit.cancel();
        resolution.pause();shadowQuality.pause();adaptiveLOD.pause();postQuality.pause();
        return challenge.status();
      }
      if(courseId==='challenge')setBaseVisible(true);else setBaseVisible(false);
      const urbanScene=courseId==='city'?(p?.city??createCityScene(textures,gpuInstancing,native)):null;
      const stuntScene=courseId==='stunt'?(p?.stunt??createStuntScene(textures,gpuInstancing,native)):null;
      const valleyScene=courseId==='valley'?(p?.valley??createValleyScene(textures,gpuInstancing,native)):null;
      const moonScene=courseId==='moon'?(p?.moon??createMoonScene(textures,gpuInstancing,native)):null;
      challengeScene = urbanScene ?? stuntScene ?? valleyScene ?? moonScene ?? createChallengeScene(textures);
      if(p){p.city=p.stunt=p.valley=p.moon=undefined;}
      scene.add(challengeScene.group); challengeScene.group.visible = true; challengeScene.update(0);
      if(stuntScene){
        if(stuntScene.refresh)refreshChallengeSectors=stuntScene.refresh;
        else{
          const occluders=stuntOccluders(stuntScene.group);
          refreshChallengeSectors=sectorizeScenery(stuntScene.group,stuntSectorSize).refresh;
          challengeOcclusion=createOcclusionCulling(occluders,collectOcclusionCandidates(stuntScene.group));
        }
      }
      if(valleyScene)refreshChallengeSectors=valleyScene.refresh;
      applyCourseWeather(courseId==='moon'?'moon':courseId==='valley'?'valley':courseId==='city'?'city':courseId==='stunt');
      if(urbanScene){
        challengeOcclusion=urbanScene.cityOcclusion;refreshChallengeSectors=urbanScene.refresh;
        urbanScene.updateLights(carModel.body.position,carModel.body.quaternion,reducedGraphics);
      }else if(p?.lighting){
        if(courseId==='moon')moonLighting=p.lighting;else if(courseId==='valley')valleyLighting=p.lighting;else stuntLighting=p.lighting;
        p.ownsLighting=false;p.lighting=undefined;
      }else{
        const courseCasters = collectStaticCasters(challengeScene.group);
        const lighting = courseId==='moon'?(moonLighting??=createBakedLighting(courseCasters,'moon',moonBakeBounds,moonSunOffset)):courseId==='valley'?(valleyLighting??=createBakedLighting(courseCasters,'valley',valleyBakeBounds,valleySunOffset)):courseId === 'stunt'
          ? (stuntLighting ??= createBakedLighting(courseCasters, 'stunt', stuntBakeBounds))
          : (challengeLighting ??= createBakedLighting([...ensureBase().baseCasters, ...courseCasters], 'challenge'));
        courseCasters.forEach(mesh => { mesh.castShadow = false; });
        if(courseId==='challenge')ensureBase().staticReceivers.forEach(root => applyBakedLighting(root, lighting));
        applyBakedLighting(challengeScene.group, lighting);
      }
      if(native&&courseId!=='challenge')courseStreamer=createCourseStreamer(courseId,challengeScene.group,loadCourseDetail);
      snapCamera = true; orbit.cancel();
      return challenge.status();
    },
    leaveChallenge() { this.setVehicle(visualVehicle, 'garage'); },
    startTrail() {
      if (challengeScene) { this.setVehicle(visualVehicle, 'trail'); return; }
      localLocation='trail';physics.startTrail();snapCamera = true; chaseHeading.reset(); orbit.cancel();
    },
    startRace() {
      if (challengeScene) { this.setVehicle(visualVehicle, 'race'); return; }
      localLocation='race';physics.startRace();snapCamera = true; chaseHeading.reset(); orbit.cancel();
    },
    toggleCamera() { cameraMode = (cameraMode + 1) % 3; snapCamera = true; orbit.cancel(); return cameraMode; },
    beginCameraDrag(id: number, x: number, y: number) { if (cameraMode === 2) orbit.begin(id, x, y); },
    moveCameraDrag(id: number, x: number, y: number) { if (cameraMode === 2) orbit.move(id, x, y); },
    endCameraDrag(id: number) { orbit.end(id); },
    cancelCameraDrag() { orbit.cancel(); },
    dispose() {
      if (disposed) return; disposed = true;
      prediction.dispose();courseStreamer?.dispose();courseStreamer=null;
      nativeFrame?.dispose();motionBlur?.dispose();bloom?.dispose();if(reflections){scene.remove(reflections.mesh);reflections.dispose();}
      scene.remove(surfaceParticles.points);surfaceParticles.dispose();
      refreshChallengeSectors=null;challengeOcclusion=null;disposeObjects([scene], circuitMarkers?.materials);
      sun.shadow.map?.dispose(); sun.shadow.map = null;
      remoteModels.clear(); snapshots.length = 0;
      base?.baseLighting.dispose(); challengeLighting?.dispose(); stuntLighting?.dispose(); valleyLighting?.dispose(); moonLighting?.dispose(); if(challengeScene&&'lighting' in challengeScene)challengeScene.lighting.dispose(); if(challengeScene&&'surfaceMaps' in challengeScene)challengeScene.surfaceMaps.dispose();
      scene.environment = null; hdri?.dispose(); stuntHdri?.dispose(); cityHdri?.dispose(); valleyHdri?.dispose(); moonHdri?.dispose(); atmosphere.dispose(); textures.dispose(); renderer.dispose(); physics.dispose();
    },
  };
  }finally{if(!completed)for(let i=cleanup.length-1;i>=0;i--)cleanup[i]();}
}
