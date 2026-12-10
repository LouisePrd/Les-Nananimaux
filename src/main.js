import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import '@fontsource/familjen-grotesk/500.css';
import '@fontsource/familjen-grotesk/700.css';
import { createStream, newSeed } from './random.js';
import { createMaterials } from './materials.js';
import { buildBody } from './body.js';
import { addAnimalAttributes } from './attributes.js';
import { drawParams, fromQuery, nanaNumber, toQuery } from './params.js';
import { createPanel } from './panel.js';
import { paintTexture } from './paint.js';
import { buildSocle, SOCLE_THICKNESS } from './socle.js';
import { withDetail } from './geometry.js';
import { coverWithMinis, disposeKit, makeKit } from './swarm.js';
import { createGallery } from './gallery.js';
import './style.css';

// ---------- Scène ----------
const canvas = document.querySelector('#scene');
// fond transparent : l'étoile de la page se voit derrière la sculpture
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();

// Environnement « studio » pour les reflets de la laque
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

const camera = new THREE.PerspectiveCamera(35, 1, 0.02, 100); // près : on peut zoomer sur les mini-Nanas
camera.position.set(0, 2.2, 10);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.05; // pas sous le sol
controls.autoRotateSpeed = 1.2;
controls.addEventListener('start', () => (controls.autoRotate = false));

// Sur écran tactile en une colonne, la scène occupe presque tout l'écran : on laisse
// le glissé vertical faire défiler la page, le glissé horizontal fait tourner la Nana
const touchScroll = window.matchMedia('(max-width: 900px) and (pointer: coarse)');
function updateTouchAction() {
  canvas.style.touchAction = touchScroll.matches ? 'pan-y' : 'none';
}
updateTouchAction();
touchScroll.addEventListener('change', updateTouchAction);
if (window.matchMedia('(pointer: coarse)').matches) {
  document.querySelector('#hint-text').textContent = 'glisser sur le côté pour la faire tourner';
}

const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(3, 7, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = sun.shadow.camera.bottom = -5;
sun.shadow.camera.right = sun.shadow.camera.top = 5;
sun.shadow.bias = -0.0005;
scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xd8cfc0, 0.6));

// sol invisible qui ne garde que l'ombre portée
const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.ShadowMaterial({ opacity: 0.22 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

// ---------- État ----------
// `settings` : réglages du panneau (null = aléatoire). `seed` : graine de la sculpture actuelle.
const fromUrl = fromQuery(location.search);
const settings = fromUrl.settings;
let seed = fromUrl.seed ?? newSeed();

let current = null;
let bornAt = 0;
let swarm = null; // mini-Nanas de la galerie, quand l'essaim est affiché
let pendingBuild = null; // reconstruction demandée, faite à la prochaine image

const panel = createPanel(settings, { onChange: () => requestBuild() });

// Les curseurs envoient beaucoup d'événements : on reconstruit au plus une fois par image
function requestBuild(options = {}) {
  pendingBuild = { reframe: pendingBuild?.reframe || options.reframe || false };
}

function assemble(params, paintFor) {
  const materials = createMaterials(params.bodyColor);
  const body = buildBody(params, materials);
  materials.skin.map = paintFor(body.paintFeatures);
  addAnimalAttributes(params, body, materials);

  const figure = body.figure;
  const root = new THREE.Group();
  root.add(figure);
  figure.updateMatrixWorld(true);
  const figureBox = new THREE.Box3().setFromObject(figure);
  const center = figureBox.getCenter(new THREE.Vector3());
  // centrée, les pieds posés sur le socle
  figure.position.set(-center.x, -figureBox.min.y + SOCLE_THICKNESS, -center.z);
  const feet = body.feet.map((foot) => foot.clone().add(figure.position));
  root.add(buildSocle(feet));
  return root;
}

function build({ reframe }) {
  if (current) {
    scene.remove(current);
    dispose(current);
  }
  const params = drawParams(seed, settings);
  const root = assemble(params, (features) => getPaint(params, features));
  if (swarm) {
    const figure = root.children[0];
    root.add(coverWithMinis(figure, swarm, createStream(seed, 'essaim')));
    figure.visible = false;
  }
  scene.add(root);
  current = root;
  const box = new THREE.Box3().setFromObject(root);

  if (reframe) {
    const size = box.getSize(new THREE.Vector3());
    const height = Math.max(size.y, size.x * 0.8);
    controls.target.set(0, size.y * 0.47, 0);
    const direction = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(direction, height * 2.3);
    controls.autoRotate = true;
    bornAt = performance.now();
    if (!swarm) rememberDraw(seed);
  }

  panel.show(params);
  document.querySelector('#number').textContent = nanaNumber(seed);
  document.querySelector('#favorite').hidden = Boolean(swarm);
  controls.zoomToCursor = Boolean(swarm); // pour aller voir une mini-Nana précise
  if (!swarm) updateUrl();
  gallery.refresh();
  showHistory();
}

// Peindre la texture prend quelques dizaines de millisecondes : on la garde tant que
// la graine, le motif et la palette ne changent pas (bouger un curseur ne la repeint pas)
let paint = { key: null, texture: null };
function getPaint(params, features) {
  const key = `${params.seed}-${params.motif}-${params.palette}`;
  if (paint.key !== key) {
    paint.texture?.dispose();
    paint = { key, texture: paintTexture({ ...params, features }) };
  }
  return paint.texture;
}

function dispose(object) {
  const materials = new Set();
  object.traverse((o) => {
    if (o.isMesh && !o.userData.shared) {
      o.geometry.dispose();
      materials.add(o.material);
    }
  });
  materials.forEach((m) => m.dispose());
}

// ---------- Interface ----------
// L'adresse garde la graine et les réglages fixés : recharger la page redonne la même sculpture
function updateUrl() {
  history.replaceState(null, '', `?${toQuery(seed, settings)}`);
}

// Vignette carrée cadrée sur la sculpture (sa boîte projetée à l'écran)
function captureThumbnail() {
  renderer.render(scene, camera);
  // 720 px : nette dans les cartes de la galerie (300 à 450 px de large) sur écran Retina
  const { x, y, side } = thumbnailFrame();
  const size = Math.round(Math.min(720, side)); // jamais plus grand que la zone capturée
  const thumb = document.createElement('canvas');
  thumb.width = thumb.height = size;
  const ctx = thumb.getContext('2d');
  ctx.fillStyle = '#ffffff'; // le canevas est transparent : fond blanc pour le JPEG
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, x, y, side, side, 0, 0, size, size);
  // WebP : environ deux fois plus léger que le JPEG à qualité égale, la galerie tient
  // plus de Nanas dans le localStorage. Sans WebP, le navigateur renvoie du PNG : on prend du JPEG.
  const webp = thumb.toDataURL('image/webp', 0.82);
  return webp.startsWith('data:image/webp') ? webp : thumb.toDataURL('image/jpeg', 0.85);
}

// Carré (en pixels du canevas) qui contient toute la sculpture, avec une marge
// pour qu'elle tienne dans les vignettes rondes
function thumbnailFrame() {
  const W = canvas.width;
  const H = canvas.height;
  const fallback = { side: Math.min(W, H) * 0.8 };
  if (!current) return { ...fallback, x: (W - fallback.side) / 2, y: (H - fallback.side) / 2 };
  const box = new THREE.Box3().setFromObject(current);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const corner = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    corner.project(camera);
    const px = ((corner.x + 1) / 2) * W;
    const py = ((1 - corner.y) / 2) * H;
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  }
  // la boîte englobante est un peu large : une marge légère suffit pour le cercle
  const side = Math.min(Math.max(maxX - minX, maxY - minY) * 1.12, W, H);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const x = Math.min(Math.max(cx - side / 2, 0), W - side);
  const y = Math.min(Math.max(cy - side / 2, 0), H - side);
  return { x, y, side };
}

// Mini-Nanas : une par Nana de la galerie
const MAX_MINI_SOURCES = 60;
const kits = new Map(); // clé de la galerie
function miniKits(keys) {
  keys = keys.slice(0, MAX_MINI_SOURCES);
  for (const [key, kit] of kits) {
    if (!keys.includes(key)) {
      disposeKit(kit);
      kits.delete(key);
    }
  }
  return keys.map((key) => {
    if (!kits.has(key)) {
      const saved = fromQuery(key);
      const params = drawParams(saved.seed, saved.settings);
      const root = withDetail(0.2, () => assemble(params, (features) => paintTexture({ ...params, features })));
      root.children[1].traverse((o) => o.geometry?.dispose()); // pas de socle pour les mini-Nanas
      kits.set(key, makeKit(root.children[0]));
    }
    return kits.get(key);
  });
}

// Derniers tirages : les 3 dernières Nanas générées, pour revenir en arrière
const HISTORY_SIZE = 3;
const draws = [];
const historyBox = document.querySelector('.history');
const historyList = document.querySelector('#history-list');

// vignette prise une fois l'apparition « pop » finie, si la Nana est toujours affichée
function rememberDraw(drawSeed) {
  if (draws.some((entry) => entry.seed === drawSeed)) return;
  setTimeout(() => {
    if (seed !== drawSeed || swarm) return;
    draws.push({ seed: drawSeed, key: toQuery(seed, settings), thumb: captureThumbnail() });
    if (draws.length > HISTORY_SIZE) draws.shift();
    showHistory();
  }, 500);
}

function showHistory() {
  historyBox.hidden = draws.length === 0;
  historyList.innerHTML = draws
    .map(({ seed: s, thumb }, i) => {
      const current = !swarm && s === seed;
      const label = current ? `Tirage n° ${nanaNumber(s)}, affiché` : `Revenir au tirage n° ${nanaNumber(s)}`;
      return `<button class="history-item" data-index="${i}" aria-label="${label}" ${current ? 'aria-current="true"' : ''}><img src="${thumb}" alt="" /></button>`;
    })
    .join('');
}

historyList.addEventListener('click', (e) => {
  const item = e.target.closest('.history-item');
  if (item) showSaved(draws[Number(item.dataset.index)].key);
});

// Affiche une Nana décrite par sa clé (galerie, derniers tirages)
function showSaved(key) {
  const saved = fromQuery(key);
  seed = saved.seed;
  Object.assign(settings, saved.settings);
  swarm = null;
  requestBuild({ reframe: true });
}

const gallery = createGallery({
  currentKey: () => toQuery(seed, settings),
  capture: captureThumbnail,
  isSwarm: () => Boolean(swarm),
  onAtelier: () => {
    swarm = null;
    requestBuild({ reframe: true });
  },
  // grande Nana recouverte de mini-Nanas de la galerie
  onSwarm: (keys) => {
    swarm = miniKits(keys);
    seed = newSeed();
    requestBuild({ reframe: true });
  },
  onSelect: showSaved,
});

// Les premières versions gardaient des vignettes de 360 px, floues dans la galerie :
// on refait chacune une fois, de face, sans toucher à la Nana affichée.
const SHARP_THUMB = 600;

function captureSaved(key) {
  const saved = fromQuery(key);
  const params = drawParams(saved.seed, saved.settings);
  const root = assemble(params, (features) => paintTexture({ ...params, features }));
  const shown = current;
  const position = camera.position.clone();
  const target = controls.target.clone();

  if (shown) shown.visible = false;
  scene.add(root);
  current = root; // thumbnailFrame cadre sur `current`
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  camera.position.set(0, size.y * 0.47, 0).addScaledVector(new THREE.Vector3(0, 0.12, 1).normalize(), Math.max(size.y, size.x * 0.8) * 2.3);
  camera.lookAt(0, size.y * 0.47, 0);
  const thumb = captureThumbnail();

  scene.remove(root);
  root.traverse((o) => o.material?.map?.dispose());
  dispose(root);
  current = shown;
  if (shown) shown.visible = true;
  camera.position.copy(position);
  camera.lookAt(target);
  return thumb;
}

async function sharpenOldThumbnails() {
  for (const { key, thumb } of gallery.keysAndThumbs()) {
    const img = new Image();
    img.src = thumb;
    await img.decode().catch(() => {});
    if (img.naturalWidth >= SHARP_THUMB) continue;
    // une vignette par image, pour ne pas figer la page ; on attend la fin d'une reconstruction
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (swarm || pendingBuild) {
      setTimeout(sharpenOldThumbnails, 2000);
      return;
    }
    if (!gallery.replaceThumb(key, captureSaved(key))) return; // plus de place : on arrête
  }
}
setTimeout(sharpenOldThumbnails, 1500); // après l'écran de chargement

function generate() {
  seed = newSeed();
  swarm = null;
  requestBuild({ reframe: true });
}

document.querySelector('#generate').addEventListener('click', generate);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault();
    generate();
  }
});

// ---------- Boucle de rendu ----------
function resize() {
  const { clientWidth: w, clientHeight: h } = canvas;
  const ratio = renderer.getPixelRatio();
  if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}

function animate(now) {
  if (pendingBuild) {
    build(pendingBuild);
    pendingBuild = null;
  }
  resize();
  // petite apparition « pop » à chaque nouvelle sculpture
  if (current) {
    const t = Math.min(1, (now - bornAt) / 450);
    current.scale.setScalar(0.85 + 0.15 * (1 - (1 - t) ** 3));
  }
  controls.update();
  renderer.render(scene, camera);
  if (loader) hideLoader(now);
  requestAnimationFrame(animate);
}

// Écran de chargement
const LOADER_MIN = 700;
let loader = document.querySelector('#loader');
function hideLoader(now) {
  if (now < LOADER_MIN) return;
  loader.classList.add('done');
  loader.addEventListener('transitionend', (e) => e.target.remove(), { once: true });
  loader = null;
}

requestBuild({ reframe: true });
requestAnimationFrame(animate);
