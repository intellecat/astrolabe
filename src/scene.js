// Renderer, cameras, lights, plinth, central column and Earth.
import * as THREE from 'three';
import { DIAL } from './mech/dial.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function createStage(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.025).texture;
  room.dispose();
  pmrem.dispose();
  // Seen straight down, flat brass mirrors the room's ceiling lamp and turns
  // white; in the top view the environment is tilted so it mirrors a wall.
  const ENV = { '3d': [0.46, 0.04], top: [0.44, 1.2] }; // a dim study, not a showroom
  const applyEnv = (v) => { scene.environmentIntensity = ENV[v][0]; scene.environmentRotation.set(ENV[v][1], 0, 0); };
  applyEnv('3d');

  const key = new THREE.DirectionalLight('#ffe9c9', 3.65); // warm lamplight
  key.position.set(-17, 15, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  Object.assign(key.shadow.camera, { left: -13.5, right: 13.5, top: 13.5, bottom: -13.5, near: 1, far: 70 });
  key.shadow.bias = -0.00014;
  key.shadow.radius = 1.6;
  key.shadow.normalBias = 0.009;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#dae4e6', 1.13);
  rim.position.set(11, 3, -14);
  scene.add(rim);
  const fill = new THREE.DirectionalLight('#ffe3b6', 0.29);
  fill.position.set(-13, 10, -4);
  scene.add(fill);
  scene.add(new THREE.HemisphereLight('#d9cbb0', '#2a1a0c', 0.19));

  const aspect = container.clientWidth / container.clientHeight;
  const persp = new THREE.PerspectiveCamera(34, aspect, 0.1, 200);
  // Keep the mouldings and the globe inside the frame. Scale the lens on
  // narrow screens without resetting the user's orbit on resize.
  persp.position.set(17.45, 15.8, 28.7);
  const fitLens = () => {
    persp.zoom = Math.min(1, persp.aspect / 1.11);
    persp.updateProjectionMatrix();
  };
  fitLens();
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  ortho.position.set(0, 40, 0);
  ortho.up.set(0, 0, -1); // λ = 0° to the right, increasing counter-clockwise
  ortho.lookAt(0, 0, 0);

  const orbit = new OrbitControls(persp, renderer.domElement);
  orbit.target.set(0, .18, 0);
  orbit.enableDamping = true;
  orbit.maxPolarAngle = Math.PI * 0.49;
  orbit.minDistance = 4;
  orbit.maxDistance = 60;
  const pan = new OrbitControls(ortho, renderer.domElement);
  pan.enableRotate = false;
  pan.screenSpacePanning = true;
  pan.enabled = false;

  const stage = { renderer, scene, key, persp, ortho, orbit, pan, camera: persp, view: '3d', viewRadius: 12.45, onResize: [] };

  // Orthographic view along the Moon's arm: its lit fraction in projection
  // depends on longitude separation alone. Retain both user cameras intact.
  const lunar = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 2);
  // Orbit the stationary globe independently of the instrument camera.
  const lens = new THREE.OrthographicCamera(-1,1,1,-1,.1,4);
  const inspect = new OrbitControls(lens,renderer.domElement);
  stage.controls = [orbit,pan,inspect];
  inspect.enabled = false;
  inspect.enablePan = false;
  inspect.minZoom = .82;
  inspect.maxZoom = 3.5;
  inspect.rotateSpeed = .52;
  inspect.minPolarAngle = .43;
  inspect.maxPolarAngle = Math.PI - .63;
  const centre = new THREE.Vector3();
  const close = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 60);
  const target = new THREE.Vector3();
  let focus = null, detail = null;
  function fitDetails() {
    if (!focus) return;
    const a = container.clientWidth / container.clientHeight;
    close.near = .1;
    if (detail === 'earth') {
      const h = .515 / Math.min(1,a);
      Object.assign(lens,{left:-a*h,right:a*h,top:h,bottom:-h});
      lens.updateProjectionMatrix();
      return;
    }
    const portrait = detail.startsWith('body:');
    const radius = focus.geometry.parameters?.radius || .34;
    const frame = detail === 'dial' ? Math.max(1.42,3.48/a) :
      detail === 'shadows' ? Math.max(3.7, 5.45 / a) :
      portrait ? radius * (detail === 'body:saturn' ? 2.12 : 1.81) / Math.min(1,a/1.12) :
      Math.max(detail === 'base' ? .94 : 1.16, 1.66 / a);
    Object.assign(close, { left: -a * frame, right: a * frame, top: frame, bottom: -frame });
    close.updateProjectionMatrix();
    const h = radius * 1.6 / Math.min(1, a);
    Object.assign(lunar, { left: -a * h, right: a * h, top: h, bottom: -h });
    lunar.updateProjectionMatrix();
  }

  stage.setDetail = (mode, ball) => {
    if (detail === 'body:sun' && focus) {
      focus.material.envMap = null;
      focus.material.needsUpdate = true;
    }
    detail = mode;
    focus = mode ? ball : null;
    stage.camera = focus ? (mode === 'phase' ? lunar : close) : (stage.view === 'top' ? ortho : persp);
    inspect.enabled = mode === 'earth';
    if (inspect.enabled) {
      stage.camera = lens;
      focus.getWorldPosition(inspect.target);
      lens.position.set(.68, .18, -2.45).add(inspect.target);
      lens.zoom = 1;
      inspect.update();
    }
    orbit.enabled = !focus && stage.view !== 'top';
    pan.enabled = !focus && stage.view === 'top';
    applyEnv(detail?.startsWith('body:') ? 'top' : focus ? '3d' : stage.view);
    fitDetails();
  };

  function fitOrtho() {
    const a = container.clientWidth / container.clientHeight;
    const r = stage.viewRadius;
    const h = a >= 1 ? r : r / a;
    Object.assign(ortho, { left: -h * a, right: h * a, top: h, bottom: -h });
    ortho.updateProjectionMatrix();
  }
  fitOrtho();

  orbit.update();
  orbit.saveState();
  pan.saveState();
  stage.resetView = () => {
    if(stage.view==='top')pan.reset();
    else { orbit.reset();fitLens(); }
  };
  stage.setView = (v) => {
    stage.view = v;
    stage.setDetail(null);
  };

  window.addEventListener('resize', () => {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    persp.aspect = w / h;
    fitLens();
    fitOrtho();
    fitDetails();
    stage.onResize.forEach((f) => f(w, h));
  });

  stage.dialSign = 0;
  const overview = new THREE.Vector3(.4,11,6);
  const portraitEye = new THREE.Vector3(.92,.59,1.4);
  const ringEye = new THREE.Vector3(-1.35,.18,-1.82);
  // Only the macro lens resolves the mechanism reflected in the gilt ball.
  // Use a local cube probe here, with the gallery environment behind the model.
  // The room PMREM still handles the small highlight in the wide view.
  let probe;
  function reflectSun(ball) {
    if (!renderer.extensions.has('EXT_color_buffer_float')) return;
    if (!probe) {
      const map = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
      probe = new THREE.CubeCamera(.018,60,map);
    }
    ball.getWorldPosition(probe.position);
    const old = scene.background;
    const shadows = renderer.shadowMap.autoUpdate;
    const env = scene.environment;
    scene.background = env;
    ball.visible = false;
    renderer.shadowMap.autoUpdate = false;
    try {
      probe.update(renderer,scene);
      if (ball.material.envMap !== probe.renderTarget.texture) {
        ball.material.envMap = probe.renderTarget.texture;
        ball.material.needsUpdate = true;
      }
    } finally {
      renderer.shadowMap.autoUpdate = shadows;
      scene.background = old;
      ball.visible = true;
    }
  }
  stage.render = () => {
    if (detail === 'earth') {
      inspect.update();
    } else if (detail === 'dial') {
      const a=(stage.dialSign*30+15)*Math.PI/180;
      const x=Math.cos(a), z=-Math.sin(a);
      target.set(9.91*x,0,9.91*z);
      close.position.set(13.3*x,7.4,13.3*z);
      close.lookAt(target);
    } else if (detail === 'shadows') {
      // Follow the open spaces between the spokes and their moving penumbrae.
      focus.getWorldPosition(centre);
      target.set(.72*centre.x+1.22,-.82,.72*centre.z-.24);
      close.position.copy(target).add(overview);
      close.lookAt(target);
    } else if (detail?.startsWith('body:')) {
      focus.getWorldPosition(centre);
      const r = focus.geometry.parameters.radius;
      target.copy(centre);
      const saturn = detail === 'body:saturn';
      target.y -= saturn ? .05 : .32*r;
      close.position.copy(target).addScaledVector(saturn ? ringEye : portraitEye, 3.5*r);
      close.lookAt(target);
      close.near = saturn ? .04 : close.position.distanceTo(target) - r * 1.4;
      close.updateProjectionMatrix();
      if (detail === 'body:sun') reflectSun(focus);
    } else if (detail === 'base') {
      close.position.set(1.1, 1.05, 5);
      close.lookAt(.7, -.52, 0);
    } else if (detail === 'train') {
      // Ride on the carrier so the viewer can follow both gear meshes.
      focus.getWorldPosition(centre);
      target.set(.5 * centre.x, centre.y + .052, .5 * centre.z);
      close.position.set(target.x - 2.5 * centre.z, target.y + 2.6, target.z + 2.5 * centre.x);
      close.lookAt(target);
    } else if (focus) {
      focus.getWorldPosition(centre);
      // Clip the spindle and other decks while keeping the small brass post.
      const radius = focus.geometry.parameters.radius;
      const distance = Math.hypot(centre.x, centre.z);
      lunar.position.set(0, centre.y, 0);
      lunar.lookAt(centre);
      if (Math.abs(lunar.near - (distance - 1.3 * radius)) > 1e-6) {
        lunar.near = distance - 1.3 * radius;
        lunar.far = distance + 1.3 * radius;
        lunar.updateProjectionMatrix();
      }
    } else {
      (stage.view === 'top' ? pan : orbit).update();
    }
    renderer.render(scene, stage.camera);
  };
  return stage;
}

// Fixed open frame. Nothing here belongs to the train: the two relay
// spindles end in sockets on the chart and turn independently of this frame.
export function buildPlinth(mats, radius = DIAL.plinthR) {
  const g = new THREE.Group();
  const floor = -2.15;
  const brass = mats.bright, dark = mats.brassDark;
  function part(geometry, material, y, casts = true) {
    const m = new THREE.Mesh(geometry, material);
    m.position.y = y;
    m.castShadow = casts;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }
  const lathe = (profile,n=128) => new THREE.LatheGeometry(
    profile.map(([r,y]) => new THREE.Vector2(r,y)), n);
  function bead(r,y,w,mat) {
    const m = part(new THREE.TorusGeometry(r,w,12,256),mat,y);
    m.rotation.x = Math.PI/2;
  }
  function repeat(geometry, material, count, r, y, offset=0) {
    const m = new THREE.InstancedMesh(geometry,material,count);
    for (let i=0; i<count; i++) {
      const a = i * Math.PI * 2/count + offset;
      const matrix = new THREE.Matrix4().makeRotationY(a);
      matrix.setPosition(r*Math.cos(a),y,-r*Math.sin(a));
      m.setMatrixAt(i,matrix);
    }
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  }
  // Walnut ogee with a very narrow stained red fillet at the paper edge.
  const lip = radius - .53;
  part(lathe([[0,-.65],[radius,-.65],[radius+.06,-.60],[radius+.06,-.52],
    [radius,-.47],[radius-.18,-.43],[radius-.21,-.37],[radius-.21,-.23],
    [radius-.12,-.17],[radius-.09,-.10],[radius-.09,-.04],[radius-.16,.018],
    [lip,.018],[lip,-.018],[0,-.018]],256),mats.wood,floor);
  bead(radius+.025,floor-.52,.028,dark);
  bead(radius-.19,floor-.25,.024,brass);
  bead(radius-.1,floor-.065,.027,dark);
  bead(lip,floor+.01,.031,brass);
  const paper = part(new THREE.CircleGeometry(lip,256),mats.inlay(lip),floor,false);
  paper.rotation.x = -Math.PI/2;
  paper.name = '黄经分度承影盘';
  const foot = lathe([[0,0],[.365,0],[.39,.035],[.39,.088],[.34,.12],
    [.24,.14],[.29,.20],[.30,.25],[.25,.30],[.36,.34],[.36,.39],[0,.39]],48);
  repeat(foot,dark,6,9.97,floor-1.04,.18);
  // Eight turned pillars carry the narrow calendar annulus.
  const r = 10.08, start = Math.PI/8;
  const baluster = lathe([[0,0],[.32,0],[.32,.065],[.29,.1],[.235,.11],[.235,.16],
    [.246,.18],[.246,.21],[.18,.225],[.136,.27],[.126,.31],[.159,.33],[.159,.37],
    [.115,.41],[.092,.68],[.088,1.40],[.108,1.62],[.15,1.67],[.15,1.71],[.115,1.73],
    [.141,1.80],[.215,1.86],[.25,1.87],[.25,1.93],[.226,1.95],[.226,1.98],
    [.31,2.01],[.31,2.07],[0,2.07]],48);
  repeat(baluster,mats.brassLinear,8,r,floor,start).name = '八柱';
  for (const h of [.15,.38,1.685,1.94]) {
    repeat(new THREE.CylinderGeometry(h < .2 || h>1.9 ? .246 : .157,
      h < .2 || h>1.9 ? .246 : .157,.032,40),dark,8,r,floor+h,start);
  }
  const {rIn,rOut} = DIAL.zodiac;
  part(lathe([[rIn,-.08],[rOut,-.08],[rOut,-.04],[rOut-.025,0],[rIn,0],[rIn,-.08]],256),dark,-.001);
  for (const edge of [rIn,rOut]) bead(edge,-.068,.027,brass);
  // Lower journals and column bracket. Radius .75 is swept by both wheels.
  const bearing = lathe([[0,0],[.5,0],[.51,.06],[.445,.11],[.34,.15],[.34,.20],
    [.29,.235],[.25,.37],[.204,.71],[.233,.81],[.275,.85],[.275,.95],
    [.195,.985],[.195,1.01],[.091,1.01],[.091,.91],[0,.91]],64);
  part(bearing,mats.brassLinear,floor);
  part(bearing,dark,floor).position.x = 1.4;
  // A small fixed bushing reaches the central spindle, which ends at y=-1.
  part(lathe([[.091,0],[.16,0],[.16,.18],[.091,.18],[.091,0]],64),brass,floor+1.01);
  part(lathe([[.066,0],[.133,0],[.133,.09],[.066,.09],[.066,0]],64),brass,floor+.955).position.x = 1.4;
  const brace = lathe([[0,0],[.105,0],[.105,.065],[.066,.1],[.055,1.94],
    [.09,1.98],[.09,2.05],[0,2.05]],24);
  repeat(brace,dark,3,1.02,floor,Math.PI);
  part(lathe([[.835,-.1],[1.135,-.1],[1.135,-.025],[1.105,.02],[1.075,.046],
    [.835,.046],[.835,-.1]]),mats.brassLinear,0);
  repeat(new THREE.CylinderGeometry(.051,.051,.022,24),mats.steel,6,1.02,.057,0);
  const shadow = part(new THREE.PlaneGeometry(32,32),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader: 'varying vec2 p; void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 p; void main(){gl_FragColor=vec4(0.,0.,0.,.87*(1.-smoothstep(9.,15.,length(p))));}'
  }),floor-1.045,false);
  shadow.rotation.x = -Math.PI/2;
  return g;
}
/** Coaxial tube (open look via a darker end ring) from y0 to y1. */
export function tube(r, y0, y1, mat) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, 48), mat);
  m.position.y = (y0 + y1) / 2;
  m.castShadow = m.receiveShadow = true;
  return m;
}
