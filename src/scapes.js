// Modo Scapes: cenario, luz, camera livre, trajeto de camera, efeitos e captura (foto/video).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { criarPraia, criarBox, criarCidade } from './cenarios.js';
import { lerSkin, FOTO_MAX_LARGURA } from './seguranca.js';

const el = (id) => document.getElementById(id);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const status = (msg, tipo = '') => { el('status').textContent = msg; el('status').className = tipo; };
const deg = THREE.MathUtils.degToRad;

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
el('viewer').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(27, 1, 0.05, 3000);
camera.position.set(4.5, 1.4, -4.5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0.6, 0);
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 1;
controls.maxDistance = 60;

const pmrem = new THREE.PMREMGenerator(renderer);
const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// ---------------------------------------------------------------- luzes
const sol = new THREE.DirectionalLight(0xffffff, 3);
sol.castShadow = true;
sol.shadow.camera.left = -5; sol.shadow.camera.right = 5;
sol.shadow.camera.top = 5; sol.shadow.camera.bottom = -5;
sol.shadow.camera.near = 0.5; sol.shadow.camera.far = 50;
sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.02;
scene.add(sol, sol.target);
const ambiente = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambiente);

// temperatura de cor (K) -> RGB (aproximacao de Tanner Helland)
function kelvin(k) {
  const t = k / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.70 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
  const c = (v) => Math.min(255, Math.max(0, v)) / 255;
  return new THREE.Color().setRGB(c(r), c(g), c(b), THREE.SRGBColorSpace);
}

// ---------------------------------------------------------------- cenario
const chaoGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const chaoEstudio = new THREE.Mesh(new THREE.CircleGeometry(40, 96).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.5, metalness: 0, envMapIntensity: 0.35 }));
const chaoAsfalto = new THREE.Mesh(chaoGeo.clone().scale(800, 1, 800),
  new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 1, envMapIntensity: 0.4 }));
const sombraMat = new THREE.ShadowMaterial({ opacity: 0.6 });
const chaoSombra = new THREE.Mesh(chaoGeo.clone().scale(80, 1, 80), sombraMat);
for (const c of [chaoEstudio, chaoAsfalto, chaoSombra]) { c.receiveShadow = true; c.visible = false; scene.add(c); }

const sky = new Sky();
sky.scale.setScalar(2000);
Object.assign(sky.material.uniforms, {});
sky.material.uniforms.turbidity.value = 6;
sky.material.uniforms.rayleigh.value = 1.6;
sky.material.uniforms.mieCoefficient.value = 0.004;
sky.material.uniforms.mieDirectionalG.value = 0.8;
sky.visible = false;
scene.add(sky);
const skyScene = new THREE.Scene();
const skyEnvMesh = new Sky(); skyEnvMesh.scale.setScalar(100); skyEnvMesh.material = sky.material; skyScene.add(skyEnvMesh);
let skyEnv = null, skyEnvTimer = 0;

let cenario = 'preto';
const PRONTOS = { praia: criarPraia, box: criarBox, cidade: criarCidade };
const cenProntos = {};   // cenarios ja montados (cache)
const envProntos = {};
let cenAtual = null;

function gradiente(c1, c2) {
  const cv = document.createElement('canvas'); cv.width = 2; cv.height = 512;
  const g = cv.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fillRect(0, 0, 2, 512);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let gradTex = null;

const usaCeu = () => cenario === 'ceu' || Boolean(cenAtual && cenAtual.ceu);
function atualizarSkyEnv() {
  clearTimeout(skyEnvTimer);
  skyEnvTimer = setTimeout(() => {
    if (!usaCeu()) return;
    const old = skyEnv; skyEnv = pmrem.fromScene(skyScene).texture;
    if (!(cenAtual && cenAtual.envProprio)) scene.environment = skyEnv;
    if (old) old.dispose();
  }, 120);
}

function montarPronto(nome) {
  if (!cenProntos[nome]) {
    const c = PRONTOS[nome](); cenProntos[nome] = c; c.grupo.visible = false; scene.add(c.grupo);
    if (c.envProprio) {           // reflexos do proprio cenario (paredes, janelas, luzes)
      const tmp = new THREE.Scene(); tmp.background = c.fundo || new THREE.Color(0x87a0b8);
      scene.remove(c.grupo); tmp.add(c.grupo); c.grupo.visible = true;
      envProntos[nome] = pmrem.fromScene(tmp, 0.02, 0.1, 200).texture;
      tmp.remove(c.grupo); scene.add(c.grupo); c.grupo.visible = false;
    }
  }
  return cenProntos[nome];
}

function aplicarCenario(trocou = false) {
  cenario = el('cenario').value;
  $$('[data-cen]').forEach((d) => d.classList.toggle('visivel', d.dataset.cen.split(' ').includes(cenario)));
  Object.values(cenProntos).forEach((c) => { c.grupo.visible = false; });
  cenAtual = PRONTOS[cenario] ? montarPronto(cenario) : null;
  if (cenAtual) cenAtual.grupo.visible = true;
  chaoEstudio.visible = cenario === 'estudio';
  chaoAsfalto.visible = cenario === 'ceu';
  chaoSombra.visible = cenario === 'cor' || cenario === 'preto';
  sky.visible = usaCeu();
  scene.fog = null;
  if (cenario === 'preto') {
    scene.background = new THREE.Color(0x000000); scene.environment = roomEnv;
    if (trocou) aplicarPresetLuz(PRESETS_LUZ.fiel);
  } else if (cenario === 'estudio') {
    scene.background = new THREE.Color(0x0b0b0b);
    scene.fog = new THREE.Fog(0x0b0b0b, 14, 38);
    scene.environment = roomEnv;
  } else if (cenario === 'ceu') {
    scene.background = null; atualizarSkyEnv();
  } else if (cenario === 'cor') {
    if (gradTex) gradTex.dispose();
    gradTex = gradiente(el('cor1').value, el('cor2').value);
    scene.background = gradTex; scene.environment = roomEnv;
  } else if (cenAtual) {
    scene.background = cenAtual.ceu ? null : (cenAtual.fundo || new THREE.Color(0x000000));
    if (cenAtual.neblina) scene.fog = cenAtual.neblina;
    if (cenAtual.envProprio) scene.environment = envProntos[cenario]; else atualizarSkyEnv();
    if (trocou && cenAtual.luz) aplicarPresetLuz(cenAtual.luz);
  }
}

// ---------------------------------------------------------------- luz (sliders)
function aplicarLuz() {
  const az = deg(+el('sol-az').value), elv = deg(+el('sol-el').value);
  const dir = new THREE.Vector3(Math.cos(elv) * Math.sin(az), Math.sin(elv), -Math.cos(elv) * Math.cos(az));
  sol.position.copy(dir).multiplyScalar(20); sol.target.position.set(0, 0, 0);
  sol.intensity = +el('sol-int').value;
  sol.color.copy(kelvin(+el('sol-k').value));
  ambiente.intensity = +el('amb').value;
  scene.environmentIntensity = +el('env').value;
    sky.material.uniforms.sunPosition.value.copy(dir);
  if (cenario === 'ceu' || cenario === 'praia') {
    const t = THREE.MathUtils.clamp(+el('sol-el').value / 30, 0, 1);
    const cor = kelvin(+el('sol-k').value).multiplyScalar(0.85).lerp(new THREE.Color(0xb9c4cd), t);
    scene.fog = new THREE.Fog(cor, 40, 420);
  }
  if (usaCeu()) atualizarSkyEnv();
}

const PRESETS_LUZ = {
  'meio-dia':  { 'sol-az': 30,  'sol-el': 62, 'sol-int': 3.4, 'sol-k': 5800, amb: 0.55, env: 0.8, expo: 1.0 },
  'tarde':     { 'sol-az': 250, 'sol-el': 9,  'sol-int': 3.0, 'sol-k': 3200, amb: 0.35, env: 0.7, expo: 1.1 },
  'amanhecer': { 'sol-az': 110, 'sol-el': 5,  'sol-int': 2.2, 'sol-k': 2700, amb: 0.4,  env: 0.6, expo: 1.15 },
  'estudio':   { 'sol-az': 40,  'sol-el': 55, 'sol-int': 2.2, 'sol-k': 6200, amb: 0.9,  env: 0.9, expo: 1.0 },
  'noite':     { 'sol-az': 200, 'sol-el': 35, 'sol-int': 0.6, 'sol-k': 8500, amb: 0.18, env: 0.25, expo: 1.3 },
  'fiel':      { 'sol-az': 35,  'sol-el': 45, 'sol-int': 0,   'sol-k': 6500, amb: 2.5,  env: 0.15, expo: 1.0, tom: 'neutral' },
};
function aplicarPresetLuz(p) {
  for (const [k, v] of Object.entries(p)) { if (k === 'tom') continue; el(k).value = v; el(k).dispatchEvent(new Event('input')); }
  if (p.tom) { el('tom').value = p.tom; el('tom').dispatchEvent(new Event('change')); }
}
$$('[data-luz]').forEach((b) => b.addEventListener('click', () => aplicarPresetLuz(PRESETS_LUZ[b.dataset.luz])));

// ---------------------------------------------------------------- efeitos
const gradeShader = {
  uniforms: { tDiffuse: { value: null }, contraste: { value: 1 }, saturacao: { value: 1 }, vinheta: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float contraste, saturacao, vinheta; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = (c.rgb - 0.5) * contraste + 0.5;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, saturacao);
      float d = distance(vUv, vec2(0.5));
      col *= 1.0 - vinheta * smoothstep(0.35, 0.85, d);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};
let composer, bokeh, bloom, grade;
function criarComposer(samples) {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bokeh = new BokehPass(scene, camera, { focus: 6, aperture: 0.0002, maxblur: 0.012 });
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0, 0.4, 0.85);
  grade = new ShaderPass(gradeShader);
  composer.addPass(bokeh); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(grade);
  aplicarEfeitos(); resize();
}
function aplicarEfeitos() {
  if (!composer) return;
  renderer.toneMapping = { neutral: THREE.NeutralToneMapping, agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping }[el('tom').value];
  renderer.toneMappingExposure = +el('expo').value;
  grade.uniforms.contraste.value = +el('contraste').value;
  grade.uniforms.saturacao.value = +el('saturacao').value;
  grade.uniforms.vinheta.value = +el('vinheta').value;
  bloom.strength = +el('bloom').value; bloom.enabled = bloom.strength > 0;
  bokeh.enabled = el('dof').checked;
  $$('[data-fx="dof"]').forEach((d) => d.classList.toggle('visivel', el('dof').checked));
  bokeh.uniforms.aperture.value = +el('dof-ab').value * 0.00025;
  el('dof-dist').disabled = el('dof-auto').checked;
}

const QUALIDADE = { leve: { pr: 1, sombra: 1024, samples: 0 }, media: { pr: 1.5, sombra: 2048, samples: 4 }, alta: { pr: 2, sombra: 4096, samples: 4 } };
let qualidade = QUALIDADE.media;
function aplicarQualidade() {
  qualidade = QUALIDADE[el('qualidade').value];
  sol.shadow.mapSize.set(qualidade.sombra, qualidade.sombra);
  if (sol.shadow.map) { sol.shadow.map.dispose(); sol.shadow.map = null; }
  if (composer) composer.dispose();
  criarComposer(qualidade.samples);
}

function resize() {
  const pr = Math.min(devicePixelRatio, qualidade.pr);
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight);
  if (composer) { composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); }
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------------------------------------------------------------- lente
const lenteParaFov = (mm) => THREE.MathUtils.radToDeg(2 * Math.atan(24 / (2 * mm)));
function aplicarLente(mm) {
  camera.fov = lenteParaFov(mm); camera.updateProjectionMatrix();
  el('lente-v').textContent = `${Math.round(mm)} mm`;
}

// ---------------------------------------------------------------- carro
const loader = new GLTFLoader();
const carroGrupo = new THREE.Group(); scene.add(carroGrupo);
let cars = [], atual = null, skinTex = null;
const CENTRO = new THREE.Vector3(0, 0.6, 0);

function aplicarSkin() {
  if (!atual || !skinTex) return;
  for (const m of atual.skinMats) { m.map = skinTex; m.color.set(0xffffff); m.needsUpdate = true; }
}

// agrupa as pecas de cada roda dianteira num pivo no centro da roda, para poder esterçar
function montarEsterco(root) {
  const pivos = [];
  for (const lado of ['LF', 'RF']) {
    const re = new RegExp(`(TYRE|TIRE|WHEEL|RIM|DISC|CALIPER).*_${lado}(_|$)`, 'i');
    const pecas = root.children.filter((n) => re.test(n.name));
    if (!pecas.length) continue;
    const pneus = pecas.filter((n) => /TYRE|TIRE|WHEEL/i.test(n.name));
    const box = new THREE.Box3(); (pneus.length ? pneus : pecas).forEach((n) => box.expandByObject(n));
    const c = box.getCenter(new THREE.Vector3());
    const piv = new THREE.Group(); piv.position.copy(c); root.add(piv);
    for (const n of pecas) { piv.add(n); n.position.sub(c); }
    pivos.push(piv);
  }
  return pivos;
}

async function carregarCarro(car) {
  el('carregando').hidden = false;
  try {
    const gltf = await loader.loadAsync(car.model);
    if (atual) carroGrupo.remove(atual.root);
    const root = gltf.scene, skinMats = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (m.name === car.skinMaterial) skinMats.push(m);
      o.castShadow = !m.transparent; o.receiveShadow = true;
      if (m.transparent) { m.depthWrite = false; o.renderOrder = 1; }
      if (/^WCEXTRA1$|BANNER/i.test(m.name)) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -8; }
    });
    const pivos = montarEsterco(root);
    const box = new THREE.Box3().setFromObject(root);
    root.position.x -= (box.min.x + box.max.x) / 2;
    root.position.z -= (box.min.z + box.max.z) / 2;
    root.position.y -= box.min.y;
    CENTRO.set(0, (box.max.y - box.min.y) * 0.45, 0);
    carroGrupo.add(root);
    atual = { car, root, skinMats, pivos };
    aplicarSkin(); aplicarEsterco();
  } catch (e) {
    console.error(e); status('Não foi possível carregar o modelo.', 'erro');
  } finally { el('carregando').hidden = true; }
}
function aplicarEsterco() {
  const a = deg(-+el('esterco').value);
  if (atual) atual.pivos.forEach((p) => { p.rotation.y = a; });
  el('esterco-v').textContent = `${el('esterco').value}°`;
}

el('carro').addEventListener('change', (e) => { const c = cars.find((x) => x.id === e.target.value); if (c) carregarCarro(c); });
el('skin').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  const { bmp, erro } = await lerSkin(file);
  if (erro) { status(erro, 'erro'); return; }
  try {
    const tex = new THREE.Texture(bmp); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); tex.needsUpdate = true;
    if (skinTex) skinTex.dispose(); skinTex = tex; aplicarSkin();
    status(`Skin aplicada: ${file.name} (${bmp.width}×${bmp.height})`);
  } catch (err) { console.error(err); status('Não foi possível ler a imagem.', 'erro'); }
});

// ---------------------------------------------------------------- camera: orbita / livre / vistas
let modo = 'orbita';
const teclas = new Set();
const olhar = { yaw: 0, pitch: 0, arrastando: false, x: 0, y: 0 };

function frenteCamera() { return new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); }
function sincronizarOlhar() { const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ'); olhar.yaw = e.y; olhar.pitch = e.x; }

function definirModo(m) {
  modo = m;
  $$('[data-modo]').forEach((b) => b.classList.toggle('ativo', b.dataset.modo === m));
  controls.enabled = m === 'orbita';
  if (m === 'livre') sincronizarOlhar();
  else { controls.target.copy(CENTRO); controls.update(); }
  el('dica').textContent = m === 'livre'
    ? 'Livre: arraste para olhar · WASD anda · Q/E desce/sobe · Shift rápido · roda avança · H esconde o painel'
    : 'Órbita: arraste para girar · roda para zoom · botão direito para mover · H esconde o painel';
}
$$('[data-modo]').forEach((b) => b.addEventListener('click', () => definirModo(b.dataset.modo)));

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (modo !== 'livre') return; olhar.arrastando = true; olhar.x = e.clientX; olhar.y = e.clientY;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (modo !== 'livre' || !olhar.arrastando) return;
  olhar.yaw -= (e.clientX - olhar.x) * 0.004; olhar.pitch -= (e.clientY - olhar.y) * 0.004;
  olhar.pitch = Math.max(-1.5, Math.min(1.5, olhar.pitch)); olhar.x = e.clientX; olhar.y = e.clientY;
  camera.quaternion.setFromEuler(new THREE.Euler(olhar.pitch, olhar.yaw, 0, 'YXZ'));
});
renderer.domElement.addEventListener('pointerup', () => { olhar.arrastando = false; });
renderer.domElement.addEventListener('wheel', (e) => {
  if (modo !== 'livre') return; e.preventDefault();
  camera.position.addScaledVector(frenteCamera(), -Math.sign(e.deltaY) * 0.4);
}, { passive: false });

function digitando(e) { const t = e.target; return t && (t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type !== 'range' && t.type !== 'checkbox')); }
addEventListener('keydown', (e) => {
  if (digitando(e)) return;
  const k = e.key.toLowerCase();
  if (k === 'h') { el('painel').classList.toggle('oculto'); document.body.classList.toggle('sem-painel'); return; }
  if (modo === 'livre' && ['w', 'a', 's', 'd', 'q', 'e', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
    teclas.add(k); if (e.target.type === 'range') e.target.blur(); e.preventDefault();
  }
});
addEventListener('keyup', (e) => teclas.delete(e.key.toLowerCase()));
addEventListener('blur', () => teclas.clear());

function moverLivre(dt) {
  if (modo !== 'livre' || !teclas.size) return;
  const v = (teclas.has('shift') ? 9 : 3) * dt;
  const f = frenteCamera(); f.y = 0; f.normalize();
  const r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0));
  if (teclas.has('w') || teclas.has('arrowup')) camera.position.addScaledVector(f, v);
  if (teclas.has('s') || teclas.has('arrowdown')) camera.position.addScaledVector(f, -v);
  if (teclas.has('d') || teclas.has('arrowright')) camera.position.addScaledVector(r, v);
  if (teclas.has('a') || teclas.has('arrowleft')) camera.position.addScaledVector(r, -v);
  if (teclas.has('e')) camera.position.y += v;
  if (teclas.has('q')) camera.position.y -= v;
  camera.position.y = Math.max(0.05, camera.position.y);
}

// vistas prontas (frente do carro = -Z). Distancia acompanha a lente para manter o enquadramento.
const VISTAS = {
  'frente':            [[0, 0.9, -7], [0, 0.55, 0]],
  'tres-quartos':      [[4.6, 1.3, -4.8], [0, 0.55, 0]],
  'lateral':           [[7.2, 0.9, 0], [0, 0.55, 0]],
  'tres-quartos-tras': [[4.6, 1.3, 4.8], [0, 0.55, 0]],
  'traseira':          [[0, 0.9, 7], [0, 0.55, 0]],
  'cima':              [[0.02, 15, 0], [0, 0, 0]],
  'chao':              [[3.4, 0.22, -4.2], [0, 0.5, 0]],
};
function irParaVista(nome) {
  const [p, t] = VISTAS[nome]; const fator = +el('lente').value / 50;
  const alvo = new THREE.Vector3(...t), pos = new THREE.Vector3(...p);
  pos.sub(alvo).multiplyScalar(fator).add(alvo);
  camera.position.copy(pos); camera.lookAt(alvo);
  controls.target.copy(alvo); controls.update(); sincronizarOlhar();
}
$$('[data-vista]').forEach((b) => b.addEventListener('click', () => irParaVista(b.dataset.vista)));

// ---------------------------------------------------------------- trajeto de camera
const pontos = [];   // { pos, alvo, lente }
function alvoAtual() {
  if (modo === 'orbita') return controls.target.clone();
  const d = camera.position.distanceTo(CENTRO);
  return camera.position.clone().addScaledVector(frenteCamera(), Math.max(1, d));
}
function listarPontos() {
  el('kf-lista').innerHTML = pontos.map((p, i) =>
    `<li><span>Ponto ${i + 1} · ${Math.round(p.lente)} mm</span><span><button data-ir="${i}">ir</button> <button data-del="${i}">✕</button></span></li>`).join('');
  const ok = pontos.length >= 2;
  el('kf-play').disabled = !ok; el('kf-rec').disabled = !ok;
}
el('kf-add').addEventListener('click', () => { pontos.push({ pos: camera.position.clone(), alvo: alvoAtual(), lente: +el('lente').value }); listarPontos(); });
el('kf-limpar').addEventListener('click', () => { pontos.length = 0; listarPontos(); });
el('kf-lista').addEventListener('click', (e) => {
  const ir = e.target.dataset.ir, del = e.target.dataset.del;
  if (ir !== undefined) { const p = pontos[+ir]; camera.position.copy(p.pos); camera.lookAt(p.alvo); controls.target.copy(p.alvo); controls.update(); el('lente').value = p.lente; aplicarLente(p.lente); sincronizarOlhar(); }
  if (del !== undefined) { pontos.splice(+del, 1); listarPontos(); }
});

let trajeto = null;   // { t0, dur, curvaPos, curvaAlvo, aoFim }
function tocarTrajeto(aoFim) {
  if (pontos.length < 2) return;
  trajeto = {
    t0: performance.now(), dur: +el('kf-dur').value * 1000, aoFim,
    curvaPos: new THREE.CatmullRomCurve3(pontos.map((p) => p.pos), false, 'centripetal'),
    curvaAlvo: new THREE.CatmullRomCurve3(pontos.map((p) => p.alvo), false, 'centripetal'),
  };
  controls.enabled = false;
}
function atualizarTrajeto() {
  if (!trajeto) return;
  let u = Math.min(1, (performance.now() - trajeto.t0) / trajeto.dur);
  const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;   // acelera e freia suave
  camera.position.copy(trajeto.curvaPos.getPointAt(e));
  const alvo = trajeto.curvaAlvo.getPointAt(e); camera.lookAt(alvo);
  const s = e * (pontos.length - 1), i = Math.min(pontos.length - 2, Math.floor(s));
  const mm = THREE.MathUtils.lerp(pontos[i].lente, pontos[i + 1].lente, s - i);
  camera.fov = lenteParaFov(mm); camera.updateProjectionMatrix();
  if (u >= 1) {
    const fim = trajeto.aoFim; trajeto = null;
    controls.target.copy(alvo); controls.enabled = modo === 'orbita'; controls.update(); sincronizarOlhar();
    el('lente').value = mm; aplicarLente(mm);
    if (fim) fim();
  }
}
el('kf-play').addEventListener('click', () => tocarTrajeto());
el('kf-rec').addEventListener('click', () => { if (gravador) return; iniciarGravacao(); tocarTrajeto(() => setTimeout(pararGravacao, 300)); });

// ---------------------------------------------------------------- captura
function baixar(blob, nome) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const carimbo = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const nomeBase = () => (atual ? atual.car.id : 'carro');

el('tirar-foto').addEventListener('click', () => {
  const escala = +el('foto-escala').value;
  const prAntes = renderer.getPixelRatio();
  let pr = Math.min(devicePixelRatio, qualidade.pr) * escala;
  const max = renderer.capabilities.maxTextureSize;
  pr = Math.min(pr, max / innerWidth, max / innerHeight, FOTO_MAX_LARGURA / innerWidth);
  renderer.setPixelRatio(pr); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  atualizarFoco(); composer.render();
  renderer.domElement.toBlob((b) => {
    if (b) baixar(b, `scapes-${nomeBase()}-${carimbo()}.png`);
    renderer.setPixelRatio(prAntes); composer.setPixelRatio(prAntes); composer.setSize(innerWidth, innerHeight);
    status(b ? `Foto salva (${Math.round(innerWidth * pr)}×${Math.round(innerHeight * pr)}).` : 'Não foi possível salvar a foto.', b ? '' : 'erro');
  }, 'image/png');
});

const MAX_VIDEO_S = 15;   // limite de duracao do video
let gravador = null, partes = [], recInicio = 0, recTimer = 0;
function tipoVideo() {
  const op = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return op.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
}
function iniciarGravacao() {
  const tipo = tipoVideo();
  if (!tipo) { status('Este navegador não grava vídeo. Use Chrome, Edge ou Firefox.', 'erro'); return; }
  const stream = renderer.domElement.captureStream(60);
  gravador = new MediaRecorder(stream, { mimeType: tipo, videoBitsPerSecond: 25_000_000 });
  partes = [];
  gravador.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); };
  gravador.onstop = () => {
    const ext = tipo.startsWith('video/mp4') ? 'mp4' : 'webm';
    baixar(new Blob(partes, { type: tipo }), `scapes-${nomeBase()}-${carimbo()}.${ext}`);
    status(`Vídeo salvo (.${ext}).`); gravador = null;
    el('gravar').textContent = '● Gravar vídeo'; el('gravar').classList.remove('gravando'); el('rec-ind').hidden = true;
  };
  gravador.start(250); recInicio = performance.now();
  clearTimeout(recTimer); recTimer = setTimeout(pararGravacao, MAX_VIDEO_S * 1000);
  el('gravar').textContent = '■ Parar gravação'; el('gravar').classList.add('gravando'); el('rec-ind').hidden = false;
}
function pararGravacao() { clearTimeout(recTimer); if (gravador && gravador.state !== 'inactive') gravador.stop(); }
el('gravar').addEventListener('click', () => (gravador ? pararGravacao() : iniciarGravacao()));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && gravador) { pararGravacao(); status('Gravação parada: a aba saiu da tela.', 'aviso'); }
});

// ---------------------------------------------------------------- ligacoes dos controles
function ligar(id, fmt, fn) {
  const i = el(id), out = el(`${id}-v`);
  const up = () => { if (out) out.textContent = fmt(+i.value); fn && fn(); };
  i.addEventListener('input', up); up();
}
const f2 = (v) => v.toFixed(2), f1 = (v) => v.toFixed(1);
ligar('sol-az', (v) => `${v}°`, aplicarLuz);
ligar('sol-el', (v) => `${v}°`, aplicarLuz);
ligar('sol-int', f1, aplicarLuz);
ligar('sol-k', (v) => `${v} K`, aplicarLuz);
ligar('amb', f2, aplicarLuz);
ligar('env', f2, aplicarLuz);
ligar('expo', f2, aplicarEfeitos);
ligar('contraste', f2, aplicarEfeitos);
ligar('saturacao', f2, aplicarEfeitos);
ligar('bloom', f2, aplicarEfeitos);
ligar('vinheta', f2, aplicarEfeitos);
ligar('dof-ab', f2, aplicarEfeitos);
ligar('dof-dist', (v) => `${v.toFixed(1)} m`);
ligar('sombra', f2, () => { sombraMat.opacity = +el('sombra').value; });
ligar('kf-dur', (v) => `${v} s`);
ligar('esterco', (v) => `${v}°`, aplicarEsterco);
ligar('giro', (v) => (v === 0 ? 'parado' : `${v}°/s`));
ligar('lente', (v) => `${v} mm`, () => aplicarLente(+el('lente').value));
['tom', 'dof', 'dof-auto'].forEach((id) => el(id).addEventListener('change', aplicarEfeitos));
el('cenario').addEventListener('change', () => { aplicarCenario(true); aplicarLuz(); });
['cor1', 'cor2'].forEach((id) => el(id).addEventListener('input', aplicarCenario));
el('qualidade').addEventListener('change', aplicarQualidade);

// ---------------------------------------------------------------- loop
function atualizarFoco() {
  if (!bokeh || !bokeh.enabled) return;
  const d = el('dof-auto').checked ? camera.position.distanceTo(carroGrupo.localToWorld(CENTRO.clone())) : +el('dof-dist').value;
  bokeh.uniforms.focus.value = d;
  if (el('dof-auto').checked) { el('dof-dist').value = d; el('dof-dist-v').textContent = `${d.toFixed(1)} m`; }
}
const relogio = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, relogio.getDelta());
  carroGrupo.rotation.y += deg(+el('giro').value) * dt;
  moverLivre(dt);
  if (cenAtual) cenAtual.update(dt);
  atualizarTrajeto();
  if (modo === 'orbita' && !trajeto) controls.update();
  atualizarFoco();
  if (gravador) { const s = Math.min(MAX_VIDEO_S, Math.floor((performance.now() - recInicio) / 1000)); el('rec-tempo').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  composer.render();
});

// ---------------------------------------------------------------- inicio
aplicarQualidade();
aplicarCenario(true); aplicarLuz(); aplicarLente(+el('lente').value);
listarPontos();
cars = await (await fetch('cars.json')).json();
el('carro').innerHTML = cars.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
await carregarCarro(cars[0]);
irParaVista('tres-quartos');
