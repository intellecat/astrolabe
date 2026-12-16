// Renderer, cameras, lights, plinth, central column and Earth.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function createStage(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  // Seen straight down, flat brass mirrors the room's ceiling lamp and turns
  // white; in the top view the environment is tilted so it mirrors a wall.
  const ENV = { '3d': [0.5, 0], top: [0.42, 1.2] }; // a dim study, not a showroom
  const applyEnv = (v) => { scene.environmentIntensity = ENV[v][0]; scene.environmentRotation.set(ENV[v][1], 0, 0); };
  applyEnv('3d');

  const key = new THREE.DirectionalLight('#ffe2b8', 2.7); // warm lamplight
  key.position.set(10, 20, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  Object.assign(key.shadow.camera, { left: -13.5, right: 13.5, top: 13.5, bottom: -13.5, near: 1, far: 70 });
  key.shadow.bias = -0.0004;
  key.shadow.radius = 3;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  scene.add(new THREE.HemisphereLight('#d9cbb0', '#2a1a0c', 0.3));

  const aspect = container.clientWidth / container.clientHeight;
  const persp = new THREE.PerspectiveCamera(34, aspect, 0.1, 200);
  persp.position.set(16.5, 11.5, 19);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  ortho.position.set(0, 40, 0);
  ortho.up.set(0, 0, -1); // λ = 0° to the right, increasing counter-clockwise
  ortho.lookAt(0, 0, 0);

  const orbit = new OrbitControls(persp, renderer.domElement);
  orbit.target.set(0, 2.2, 0);
  orbit.enableDamping = true;
  orbit.maxPolarAngle = Math.PI * 0.49;
  orbit.minDistance = 4;
  orbit.maxDistance = 60;
  const pan = new OrbitControls(ortho, renderer.domElement);
  pan.enableRotate = false;
  pan.screenSpacePanning = true;
  pan.enabled = false;

  const stage = { renderer, scene, key, persp, ortho, orbit, pan, camera: persp, view: '3d', viewRadius: 11.5, onResize: [] };

  function fitOrtho() {
    const a = container.clientWidth / container.clientHeight;
    const r = stage.viewRadius;
    const h = a >= 1 ? r : r / a;
    Object.assign(ortho, { left: -h * a, right: h * a, top: h, bottom: -h });
    ortho.updateProjectionMatrix();
  }
  fitOrtho();

  stage.setView = (v) => {
    stage.view = v;
    stage.camera = v === 'top' ? ortho : persp;
    orbit.enabled = v !== 'top';
    pan.enabled = v === 'top';
    applyEnv(v);
  };

  window.addEventListener('resize', () => {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    persp.aspect = w / h;
    persp.updateProjectionMatrix();
    fitOrtho();
    stage.onResize.forEach((f) => f(w, h));
  });

  stage.render = () => {
    (stage.view === 'top' ? pan : orbit).update();
    renderer.render(scene, stage.camera);
  };
  return stage;
}

/** Wooden plinth with a brass bezel and bearing plate; the drive lives inside, unseen. */
export function buildPlinth(mats, radius = 9.4) {
  const g = new THREE.Group();
  const h = 0.8;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.25, h, 96), mats.wood);
  body.position.y = -h / 2;
  body.receiveShadow = true;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.45, radius + 0.5, 0.18, 96), mats.wood);
  foot.position.y = -h - 0.09;
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.06, 12, 160), mats.brassLinear);
  bezel.rotation.x = Math.PI / 2;
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.05, 64), mats.brassDisc(0.95));
  plate.position.y = 0.025;
  plate.receiveShadow = true;
  g.add(body, foot, bezel, plate);
  for (let i = 0; i < 8; i++) { // screws on the bearing plate
    const a = (i / 8) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 12), mats.steel);
    s.position.set(Math.cos(a) * 0.78, 0.06, Math.sin(a) * 0.78);
    g.add(s);
  }
  return g;
}

/** Coaxial tube (open look via a darker end ring) from y0 to y1. */
export function tube(r, y0, y1, mat) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, 48), mat);
  m.position.y = (y0 + y1) / 2;
  m.castShadow = m.receiveShadow = true;
  return m;
}
