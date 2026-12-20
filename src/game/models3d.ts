import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TILE_SIZE } from '../config';
import {
  WALL_MASK_E,
  WALL_MASK_N,
  WALL_MASK_S,
  WALL_MASK_W,
} from './state';

export const WORLD_SCALE = 1 / TILE_SIZE; // 1 tile = 1.0 3D unit

export type HumanRole3D =
  | 'player'
  | 'farmer'
  | 'rancher'
  | 'gatherer'
  | 'guard'
  | 'artisan'
  | 'raider'
  | 'baker'
  | 'blacksmith'
  | 'merchant';

const gltfLoader = new GLTFLoader();
const gltfCache = new Map<string, Promise<THREE.Group | null>>();
const textureLoader = new THREE.TextureLoader();
const textureCache = new Map<string, THREE.Texture>();

export function loadTextureCached(
  url: string,
  repeatX = 1,
  repeatY = 1
): THREE.Texture {
  const key = `${url}|${repeatX}|${repeatY}`;
  const existing = textureCache.get(key);
  if (existing) return existing;
  const tex = textureLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  textureCache.set(key, tex);
  return tex;
}

/**
 * Creates a camera-facing stylized 3D diorama standee using a transparent Flow PNG.
 */
export function createStandee3D(
  spriteUrl: string,
  displayHeight = 1.25,
  ringColor?: string,
  isBoss = false
): THREE.Group {
  const root = new THREE.Group();
  const tex = loadTextureCached(spriteUrl);

  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(displayHeight, displayHeight),
    new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.04,
    })
  );
  plane.position.y = displayHeight / 2;
  plane.castShadow = true;
  root.add(plane);

  // Soft ground contact shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(displayHeight * 0.28, 16),
    new THREE.MeshBasicMaterial({
      color: '#000000',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.015;
  shadowDisc.userData.keepOverlay = true;
  root.add(shadowDisc);

  if (ringColor) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(
        isBoss ? 0.45 : 0.3,
        isBoss ? 0.58 : 0.38,
        20
      ),
      new THREE.MeshBasicMaterial({
        color: ringColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    ring.userData.keepOverlay = true;
    root.add(ring);
  }

  root.userData.isStandee = true;
  root.userData.standeeMesh = plane;
  root.userData.baseY = displayHeight / 2;
  return root;
}

function loadGltfCached(url: string): Promise<THREE.Group | null> {
  const existing = gltfCache.get(url);
  if (existing) return existing;
  const p = new Promise<THREE.Group | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      () => resolve(null)
    );
  });
  gltfCache.set(url, p);
  return p;
}

export function tryAttachExternalModel(
  container: THREE.Group,
  modelUrl?: string,
  scale = 1
): void {
  if (!modelUrl) return;
  void loadGltfCached(modelUrl).then((scene) => {
    if (!scene) return;
    const cloned = scene.clone(true);
    cloned.scale.setScalar(scale);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    // Replace procedural fallback meshes while keeping helper badges
    const toRemove = container.children.filter(
      (c) => !c.userData.keepOverlay
    );
    for (const c of toRemove) container.remove(c);
    container.add(cloned);
  });
}

const sharedMatCache = new Map<string, THREE.MeshStandardMaterial>();
const sharedGeoCache = new Map<string, THREE.BufferGeometry>();

function makeMat(color: string | number, roughness = 0.72, metalness = 0.08): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  let mat = sharedMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    sharedMatCache.set(key, mat);
  }
  return mat;
}

function getBoxGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `box|${w}|${h}|${d}`;
  let g = sharedGeoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    sharedGeoCache.set(key, g);
  }
  return g;
}

function getCylGeo(rt: number, rb: number, h: number, seg = 7): THREE.BufferGeometry {
  const key = `cyl|${rt}|${rb}|${h}|${seg}`;
  let g = sharedGeoCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg);
    sharedGeoCache.set(key, g);
  }
  return g;
}

function getConeGeo(r: number, h: number, seg = 7): THREE.BufferGeometry {
  const key = `cone|${r}|${h}|${seg}`;
  let g = sharedGeoCache.get(key);
  if (!g) {
    g = new THREE.ConeGeometry(r, h, seg);
    sharedGeoCache.set(key, g);
  }
  return g;
}

function enableShadows(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

/**
 * Stylized articulated 3D humanoid for Player, Workers, Raiders, and Ambient Villagers.
 */
export function createHuman3D(
  role: HumanRole3D,
  primaryColor: string,
  accentColor = '#fde68a',
  modelUrl?: string,
  modelScale?: number,
  spriteUrl?: string
): THREE.Group {
  if (!modelUrl && spriteUrl) {
    return createStandee3D(
      spriteUrl,
      role === 'player' ? 1.32 : 1.24,
      role === 'player' ? '#fde047' : role === 'raider' ? '#ef4444' : undefined
    );
  }
  const root = new THREE.Group();
  const bodyRoot = new THREE.Group();
  root.add(bodyRoot);

  const skinColor = role === 'raider' ? '#d4a373' : '#f6cba7';
  const skinMat = makeMat(skinColor, 0.75, 0.02);
  const outfitMat = makeMat(primaryColor, 0.7, 0.08);
  const accentMat = makeMat(accentColor, 0.6, 0.15);
  const darkMat = makeMat('#1f2937', 0.8, 0.1);
  const woodMat = makeMat('#8b5a2b', 0.85, 0.05);
  const steelMat = makeMat('#cbd5e1', 0.35, 0.65);

  // Legs (pivoted at hip y = 0.34)
  const legGeo = new THREE.BoxGeometry(0.11, 0.32, 0.12);
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.08, 0.34, 0);
  const lLegMesh = new THREE.Mesh(legGeo, darkMat);
  lLegMesh.position.y = -0.16;
  leftLeg.add(lLegMesh);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.08, 0.34, 0);
  const rLegMesh = new THREE.Mesh(legGeo, darkMat);
  rLegMesh.position.y = -0.16;
  rightLeg.add(rLegMesh);

  bodyRoot.add(leftLeg, rightLeg);

  // Torso
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.36, 0.2),
    outfitMat
  );
  torso.position.y = 0.52;
  bodyRoot.add(torso);

  // Apron / Chest strap accent
  const bib = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.24, 0.22),
    accentMat
  );
  bib.position.y = 0.5;
  bodyRoot.add(bib);

  // Head + Eyes
  const head = new THREE.Group();
  head.position.y = 0.84;
  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    skinMat
  );
  head.add(headMesh);

  const eyeGeo = new THREE.SphereGeometry(0.022, 6, 6);
  const lEye = new THREE.Mesh(eyeGeo, darkMat);
  lEye.position.set(-0.055, 0.02, 0.14);
  const rEye = new THREE.Mesh(eyeGeo, darkMat);
  rEye.position.set(0.055, 0.02, 0.14);
  head.add(lEye, rEye);

  // Role-specific hats & headwear
  if (role === 'player' || role === 'farmer' || role === 'rancher') {
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.27, 0.03, 14),
      makeMat(role === 'rancher' ? '#a16207' : '#eab308')
    );
    brim.position.y = 0.11;
    const crown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.16, 0.11, 12),
      makeMat(role === 'rancher' ? '#854d0e' : '#ca8a04')
    );
    crown.position.y = 0.17;
    head.add(brim, crown);
  } else if (role === 'baker') {
    const chefBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.15, 0.12, 12),
      makeMat('#f8fafc')
    );
    chefBase.position.y = 0.14;
    const chefPuff = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 10, 8),
      makeMat('#ffffff')
    );
    chefPuff.position.y = 0.24;
    head.add(chefBase, chefPuff);
  } else if (role === 'guard') {
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.175, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      steelMat
    );
    helmet.position.y = 0.02;
    const plume = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.12, 0.18),
      makeMat('#ef4444')
    );
    plume.position.y = 0.2;
    head.add(helmet, plume);
  } else if (role === 'raider') {
    const hood = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.26, 10),
      makeMat('#7f1d1d')
    );
    hood.position.y = 0.16;
    head.add(hood);
  } else if (role === 'merchant') {
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(0.21, 0.18, 12),
      makeMat('#0369a1')
    );
    cap.position.y = 0.17;
    head.add(cap);
    // Traveler backpack
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.28, 0.14),
      woodMat
    );
    pack.position.set(0, 0.54, -0.15);
    bodyRoot.add(pack);
  } else {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.168, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      accentMat
    );
    cap.position.y = 0.03;
    head.add(cap);
  }

  bodyRoot.add(head);

  // Arms (pivoted at shoulder y = 0.66)
  const armGeo = new THREE.BoxGeometry(0.09, 0.28, 0.09);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.21, 0.66, 0);
  const lArmMesh = new THREE.Mesh(armGeo, outfitMat);
  lArmMesh.position.y = -0.12;
  leftArm.add(lArmMesh);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.21, 0.66, 0);
  const rArmMesh = new THREE.Mesh(armGeo, outfitMat);
  rArmMesh.position.y = -0.12;
  rightArm.add(rArmMesh);

  // Held tools / weapons
  if (role === 'guard') {
    const shield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.04, 12),
      steelMat
    );
    shield.rotation.z = Math.PI / 2;
    shield.position.set(-0.06, -0.14, 0.06);
    leftArm.add(shield);

    const spear = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6),
      woodMat
    );
    spear.rotation.x = Math.PI / 2;
    spear.position.set(0, -0.2, 0.18);
    rightArm.add(spear);
  } else if (role === 'player' || role === 'raider' || role === 'gatherer' || role === 'artisan') {
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6),
      woodMat
    );
    handle.rotation.x = Math.PI / 3;
    handle.position.set(0, -0.18, 0.14);
    const headTool = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.12, 0.14),
      role === 'raider' ? makeMat('#dc2626', 0.4, 0.6) : steelMat
    );
    headTool.position.set(0, -0.1, 0.28);
    rightArm.add(handle, headTool);
  } else if (role === 'rancher') {
    const pail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.055, 0.12, 10),
      steelMat
    );
    pail.position.set(0, -0.26, 0.04);
    rightArm.add(pail);
  }

  bodyRoot.add(leftArm, rightArm);

  enableShadows(bodyRoot);
  root.userData.limbs = { leftLeg, rightLeg, leftArm, rightArm, head, bodyRoot };
  tryAttachExternalModel(root, modelUrl, modelScale ?? 1);
  return root;
}

/**
 * Stylized 3D Livestock (Chicken, Cow, or generic future quadruped/creature).
 */
export function createLivestock3D(
  configId: string,
  color: string,
  accentColor = '#f59e0b',
  modelUrl?: string,
  modelScale?: number,
  spriteUrl?: string
): THREE.Group {
  if (!modelUrl && spriteUrl) {
    return createStandee3D(
      spriteUrl,
      configId === 'chicken' ? 0.78 : 1.05
    );
  }
  const root = new THREE.Group();
  const bodyRoot = new THREE.Group();
  root.add(bodyRoot);

  const mainMat = makeMat(color, 0.8);
  const accMat = makeMat(accentColor, 0.75);
  const darkMat = makeMat('#1e293b');

  if (configId === 'chicken') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mainMat);
    body.scale.set(0.95, 0.9, 1.15);
    body.position.y = 0.2;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), mainMat);
    head.position.set(0, 0.34, 0.12);
    const comb = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.06, 0.08),
      makeMat('#ef4444')
    );
    comb.position.set(0, 0.43, 0.12);
    const beak = new THREE.Mesh(
      new THREE.ConeGeometry(0.035, 0.07, 6),
      makeMat('#f97316')
    );
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.33, 0.22);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, 0.14), accMat);
    wingL.position.set(-0.15, 0.22, 0);
    const wingR = wingL.clone();
    wingR.position.x = 0.15;
    bodyRoot.add(body, head, comb, beak, wingL, wingR);
    root.userData.wings = [wingL, wingR];
  } else {
    // Cow or generic quadruped (sheep/goat/etc.)
    const isCow = configId === 'cow';
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.3, 0.52),
      mainMat
    );
    torso.position.y = 0.34;
    const patch = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.16, 0.22),
      accMat
    );
    patch.position.set(0, 0.36, -0.05);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.22, 0.24),
      mainMat
    );
    head.position.set(0, 0.42, 0.34);
    const snout = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.12, 0.08),
      makeMat('#fda4af')
    );
    snout.position.set(0, 0.37, 0.47);
    bodyRoot.add(torso, patch, head, snout);

    if (isCow) {
      const hornGeo = new THREE.ConeGeometry(0.028, 0.11, 6);
      const hL = new THREE.Mesh(hornGeo, makeMat('#fef3c7'));
      hL.position.set(-0.09, 0.55, 0.34);
      hL.rotation.z = 0.35;
      const hR = hL.clone();
      hR.position.x = 0.09;
      hR.rotation.z = -0.35;
      bodyRoot.add(hL, hR);
    }

    const legGeo = new THREE.BoxGeometry(0.08, 0.22, 0.08);
    const offsets: [number, number][] = [
      [-0.1, 0.16],
      [0.1, 0.16],
      [-0.1, -0.16],
      [0.1, -0.16],
    ];
    for (const [lx, lz] of offsets) {
      const leg = new THREE.Mesh(legGeo, darkMat);
      leg.position.set(lx, 0.11, lz);
      bodyRoot.add(leg);
    }
  }

  enableShadows(bodyRoot);
  tryAttachExternalModel(root, modelUrl, modelScale ?? 1);
  return root;
}

/**
 * Stylized 3D Wildlife & Raid Enemies.
 */
export function createEnemy3D(
  configId: string,
  color: string,
  accentColor = '#fca5a5',
  isBoss = false,
  modelUrl?: string,
  modelScale?: number,
  spriteUrl?: string
): THREE.Group {
  if (!modelUrl && spriteUrl && !isBoss) {
    return createStandee3D(
      spriteUrl,
      configId === 'raider' ? 1.26 : 1.12,
      'rgba(239, 68, 68, 0.7)',
      false
    );
  }
  if (configId === 'raider') {
    return createHuman3D('raider', color, accentColor, modelUrl, modelScale, spriteUrl);
  }

  const root = new THREE.Group();
  const bodyRoot = new THREE.Group();
  root.add(bodyRoot);

  const mainMat = makeMat(color, 0.78);
  const accMat = makeMat(accentColor, 0.65);
  const eyeMat = new THREE.MeshStandardMaterial({
    color: isBoss ? '#ef4444' : '#facc15',
    emissive: isBoss ? '#dc2626' : '#facc15',
    emissiveIntensity: isBoss ? 0.9 : 0.2,
  });

  if (configId === 'warlord_chief' || configId === 'crimson_behemoth') {
    // Towering armored humanoid Warlord or colossal Obsidian/Magma Behemoth Boss
    const isBehemoth = configId === 'crimson_behemoth';
    const scale = isBehemoth ? 2.35 : 1.95;
    const armorMat = makeMat(color, 0.45, 0.45);
    const glowMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: isBehemoth ? 0.85 : 0.45,
    });

    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.46 * scale, 0.48 * scale, 0.32 * scale),
      armorMat
    );
    torso.position.y = 0.56 * scale;
    const chestCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14 * scale, 0),
      glowMat
    );
    chestCore.position.set(0, 0.58 * scale, 0.16 * scale);

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.28 * scale, 0.28 * scale, 0.28 * scale),
      armorMat
    );
    head.position.y = 0.94 * scale;

    // Towering curved Boss horns
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(
        new THREE.ConeGeometry(0.06 * scale, 0.28 * scale, 6),
        glowMat
      );
      horn.position.set(sx * 0.16 * scale, 1.1 * scale, 0);
      horn.rotation.z = -sx * 0.38;
      bodyRoot.add(horn);

      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(0.16 * scale, 8, 8),
        armorMat
      );
      pauldron.position.set(sx * 0.28 * scale, 0.75 * scale, 0);
      bodyRoot.add(pauldron);

      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.15 * scale, 0.32 * scale, 0.15 * scale),
        armorMat
      );
      leg.position.set(sx * 0.13 * scale, 0.16 * scale, 0);
      bodyRoot.add(leg);
    }

    // Glowing eyes & Giant Boss battleaxe / magma club
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.03 * scale, 6, 6), eyeMat);
    eyeL.position.set(-0.07 * scale, 0.95 * scale, 0.14 * scale);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.07 * scale;

    const weaponHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035 * scale, 0.035 * scale, 0.85 * scale, 6),
      makeMat('#451a03')
    );
    weaponHandle.position.set(0.32 * scale, 0.62 * scale, 0.22 * scale);
    weaponHandle.rotation.x = 0.55;
    const weaponBlade = new THREE.Mesh(
      new THREE.BoxGeometry(0.06 * scale, 0.32 * scale, 0.24 * scale),
      glowMat
    );
    weaponBlade.position.set(0.32 * scale, 0.95 * scale, 0.42 * scale);
    bodyRoot.add(torso, chestCore, head, eyeL, eyeR, weaponHandle, weaponBlade);
  } else if (configId === 'rabbit') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mainMat);
    body.scale.set(0.9, 0.85, 1.2);
    body.position.y = 0.14;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mainMat);
    head.position.set(0, 0.24, 0.13);
    const earGeo = new THREE.BoxGeometry(0.035, 0.15, 0.04);
    const eL = new THREE.Mesh(earGeo, accMat);
    eL.position.set(-0.045, 0.35, 0.12);
    const eR = eL.clone();
    eR.position.x = 0.045;
    bodyRoot.add(body, head, eL, eR);
    root.userData.hop = true;
  } else {
    // Fox, Boar, Wolf, Alpha Wolf, Iron Boar King
    const isBoarKing = configId === 'iron_boar_king';
    const scale = isBoarKing ? 1.95 : isBoss ? 1.85 : configId === 'boar' ? 1.08 : 1.0;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.28 * scale, 0.24 * scale, 0.48 * scale),
      mainMat
    );
    body.position.y = 0.26 * scale;
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.2 * scale, 0.18 * scale, 0.22 * scale),
      mainMat
    );
    head.position.set(0, 0.34 * scale, 0.3 * scale);
    const snout = new THREE.Mesh(
      new THREE.BoxGeometry(0.11 * scale, 0.09 * scale, 0.12 * scale),
      accMat
    );
    snout.position.set(0, 0.31 * scale, 0.43 * scale);

    const earGeo = new THREE.ConeGeometry(0.04 * scale, 0.1 * scale, 4);
    const eL = new THREE.Mesh(earGeo, mainMat);
    eL.position.set(-0.07 * scale, 0.46 * scale, 0.28 * scale);
    const eR = eL.clone();
    eR.position.x = 0.07 * scale;

    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(0.08 * scale, 0.08 * scale, 0.24 * scale),
      accMat
    );
    tail.position.set(0, 0.29 * scale, -0.32 * scale);
    tail.rotation.x = 0.45;

    const eyeGeo = new THREE.SphereGeometry(0.022 * scale, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.055 * scale, 0.37 * scale, 0.4 * scale);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.055 * scale;

    const legGeo = new THREE.BoxGeometry(0.07 * scale, 0.18 * scale, 0.07 * scale);
    for (const [lx, lz] of [
      [-0.09 * scale, 0.15 * scale],
      [0.09 * scale, 0.15 * scale],
      [-0.09 * scale, -0.15 * scale],
      [0.09 * scale, -0.15 * scale],
    ]) {
      const leg = new THREE.Mesh(legGeo, mainMat);
      leg.position.set(lx, 0.09 * scale, lz);
      bodyRoot.add(leg);
    }

    if (isBoss) {
      // Boss dorsal crown & golden/ivory tusks or horns
      for (let s = 0; s < 3; s++) {
        const spike = new THREE.Mesh(
          new THREE.ConeGeometry(0.045 * scale, 0.18 * scale, 5),
          accMat
        );
        spike.position.set(0, 0.44 * scale, (0.14 - s * 0.16) * scale);
        bodyRoot.add(spike);
      }
      if (isBoarKing) {
        for (const sx of [-1, 1]) {
          const tusk = new THREE.Mesh(
            new THREE.ConeGeometry(0.035 * scale, 0.22 * scale, 6),
            makeMat('#fef3c7')
          );
          tusk.position.set(sx * 0.09 * scale, 0.34 * scale, 0.46 * scale);
          tusk.rotation.x = 0.85;
          bodyRoot.add(tusk);
        }
      }
    }

    bodyRoot.add(body, head, snout, eL, eR, tail, eyeL, eyeR);
  }

  if (isBoss) {
    const auraGroup = new THREE.Group();
    const aura1 = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.84, 24),
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      })
    );
    aura1.rotation.x = -Math.PI / 2;
    aura1.position.y = 0.04;
    const aura2 = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.04, 24),
      new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      })
    );
    aura2.rotation.x = -Math.PI / 2;
    aura2.position.y = 0.03;
    auraGroup.add(aura1, aura2);
    auraGroup.userData.keepOverlay = true;
    root.add(auraGroup);
    root.userData.bossAura = auraGroup;
  }

  enableShadows(bodyRoot);
  tryAttachExternalModel(root, modelUrl, modelScale ?? 1);
  return root;
}

/**
 * Stylized 3D Buildings with intact & ruined states.
 */
export function createBuilding3D(
  configId: string,
  widthTiles: number,
  heightTiles: number,
  color: string,
  accentColor = '#f5cba7',
  modelUrl?: string,
  modelScale?: number
): THREE.Group {
  const root = new THREE.Group();
  const intact = new THREE.Group();
  const ruined = new THREE.Group();
  root.add(intact, ruined);

  const w = widthTiles * 0.92;
  const d = heightTiles * 0.92;
  const mainMat = makeMat(color, 0.78);
  const accMat = makeMat(accentColor, 0.65);
  const roofMat = makeMat('#9a3412', 0.75);
  const stoneMat = makeMat('#64748b', 0.85);
  const woodMat = makeMat('#78350f', 0.85);

  if (configId === 'wood_wall' || configId === 'stone_wall') {
    const isStone = configId === 'stone_wall';
    const wallHeight = isStone ? 0.96 : 0.86;
    const postMat = isStone ? stoneMat : woodMat;
    const trimMat = makeMat(isStone ? '#94a3b8' : '#57280a', 0.82);

    // Stone foundation footing under central post
    const footing = new THREE.Mesh(
      getBoxGeo(isStone ? 0.56 : 0.5, 0.14, isStone ? 0.56 : 0.5),
      stoneMat
    );
    footing.position.y = 0.07;
    intact.add(footing);

    // Central bastion post (always visible; anchors corners, T-junctions & gates)
    const post = new THREE.Mesh(
      getBoxGeo(isStone ? 0.46 : 0.4, wallHeight, isStone ? 0.46 : 0.4),
      postMat
    );
    post.position.y = wallHeight / 2 + 0.07;
    intact.add(post);

    // Pillar cap (for corners, T-junctions & gate endcaps; hidden on straight spans)
    const pillarCap = new THREE.Group();
    if (isStone) {
      const coping = new THREE.Mesh(getBoxGeo(0.54, 0.1, 0.54), accMat);
      coping.position.y = wallHeight + 0.12;
      pillarCap.add(coping);
      for (const [cx, cz] of [
        [-0.18, -0.18],
        [0.18, -0.18],
        [-0.18, 0.18],
        [0.18, 0.18],
      ]) {
        const merlon = new THREE.Mesh(getBoxGeo(0.14, 0.16, 0.14), accMat);
        merlon.position.set(cx, wallHeight + 0.25, cz);
        pillarCap.add(merlon);
      }
    } else {
      const capCollar = new THREE.Mesh(getBoxGeo(0.48, 0.09, 0.48), trimMat);
      capCollar.position.y = wallHeight + 0.09;
      const finial = new THREE.Mesh(getConeGeo(0.26, 0.28, 4), accMat);
      finial.rotation.y = Math.PI / 4;
      finial.position.y = wallHeight + 0.26;
      pillarCap.add(capCollar, finial);
    }
    intact.add(pillarCap);

    // Build a seamless directional wall span extending toward +Z (0 .. +0.54 units)
    const buildArm = (rotY: number): THREE.Group => {
      const arm = new THREE.Group();
      arm.rotation.y = rotY;
      const armFooting = new THREE.Mesh(
        getBoxGeo(isStone ? 0.48 : 0.4, 0.14, 0.54),
        stoneMat
      );
      armFooting.position.set(0, 0.07, 0.27);
      arm.add(armFooting);

      if (isStone) {
        const body = new THREE.Mesh(getBoxGeo(0.38, 0.88, 0.54), stoneMat);
        body.position.set(0, 0.51, 0.27);
        const ledge = new THREE.Mesh(getBoxGeo(0.46, 0.08, 0.54), accMat);
        ledge.position.set(0, 0.99, 0.27);
        const battlement = new THREE.Mesh(getBoxGeo(0.16, 0.16, 0.24), accMat);
        battlement.position.set(0, 1.11, 0.3);
        arm.add(body, ledge, battlement);
      } else {
        const beamTop = new THREE.Mesh(getBoxGeo(0.26, 0.08, 0.54), trimMat);
        beamTop.position.set(0, 0.68, 0.27);
        const beamMid = new THREE.Mesh(getBoxGeo(0.26, 0.08, 0.54), trimMat);
        beamMid.position.set(0, 0.34, 0.27);
        arm.add(beamTop, beamMid);
        for (const zOff of [0.16, 0.34, 0.49]) {
          const log = new THREE.Mesh(getCylGeo(0.095, 0.105, 0.78, 7), woodMat);
          log.position.set(0, 0.46, zOff);
          const tip = new THREE.Mesh(getConeGeo(0.098, 0.22, 7), accMat);
          tip.position.set(0, 0.95, zOff);
          arm.add(log, tip);
        }
      }
      return arm;
    };

    const armN = buildArm(Math.PI);
    const armE = buildArm(Math.PI / 2);
    const armS = buildArm(0);
    const armW = buildArm(-Math.PI / 2);
    intact.add(armN, armE, armS, armW);

    // Fallback wide barricade when an isolated single wall has no neighbors (mask === 0)
    const standaloneGroup = new THREE.Group();
    if (isStone) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 0.68, 0.34),
        stoneMat
      );
      bar.position.y = 0.38;
      standaloneGroup.add(bar);
      for (const mx of [-0.28, 0.28]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.38), accMat);
        m.position.set(mx, 0.78, 0);
        standaloneGroup.add(m);
      }
    } else {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.86, 0.08, 0.22),
        trimMat
      );
      rail.position.y = 0.46;
      standaloneGroup.add(rail);
      for (const px of [-0.32, -0.16, 0.16, 0.32]) {
        const log = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.09, 0.6, 7),
          woodMat
        );
        log.position.set(px, 0.38, 0);
        const spike = new THREE.Mesh(
          new THREE.ConeGeometry(0.085, 0.18, 7),
          accMat
        );
        spike.position.set(px, 0.76, 0);
        standaloneGroup.add(log, spike);
      }
    }
    intact.add(standaloneGroup);

    root.userData.wallParts = {
      armN,
      armE,
      armS,
      armW,
      standaloneGroup,
      pillarCap,
    };
    updateWallConnections3D(root, 0);
  } else if (configId === 'sprinkler') {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.28, 0.22, 10),
      stoneMat
    );
    base.position.y = 0.11;
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 0.34, 8),
      makeMat('#38bdf8', 0.3, 0.5)
    );
    stem.position.y = 0.35;
    const spinner = new THREE.Group();
    spinner.position.y = 0.52;
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.05, 0.06),
      makeMat('#bae6fd', 0.25, 0.6)
    );
    spinner.add(arm);
    intact.add(base, stem, spinner);
    root.userData.spinner = spinner;
  } else if (configId === 'watch_tower') {
    // Monumental stepped stone & timber fortress watchtower
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.22, 0.92),
      makeMat('#475569', 0.85)
    );
    plinth.position.y = 0.11;
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 1.35, 0.72),
      stoneMat
    );
    shaft.position.y = 0.89;
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.22, 0.98),
      woodMat
    );
    deck.position.y = 1.65;
    for (const [bx, bz] of [
      [-0.42, -0.42],
      [0.42, -0.42],
      [-0.42, 0.42],
      [0.42, 0.42],
    ]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.1), woodMat);
      pillar.position.set(bx, 1.95, bz);
      intact.add(pillar);
    }
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(0.78, 0.72, 4),
      makeMat('#7c2d12')
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 2.45;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.35, 6),
      makeMat('#e2e8f0')
    );
    pole.position.y = 2.92;
    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.14, 0.03),
      makeMat('#fbbf24')
    );
    flag.position.set(0.13, 3.0, 0);
    intact.add(plinth, shaft, deck, roof, pole, flag);
  } else if (configId === 'packing_machine') {
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, 0.16, 0.94),
      stoneMat
    );
    plinth.position.y = 0.08;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 1.0, 0.86),
      makeMat('#7e22ce', 0.55)
    );
    body.position.y = 0.66;
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.18, 0.92),
      makeMat('#ef4444', 0.5)
    );
    trim.position.y = 1.08;
    const hopper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.16, 0.34, 8),
      makeMat('#fde047', 0.35, 0.5)
    );
    hopper.position.y = 1.32;
    const chimney = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.5, 8),
      stoneMat
    );
    chimney.position.set(-0.26, 1.34, -0.24);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      new THREE.MeshStandardMaterial({
        color: '#22c55e',
        emissive: '#22c55e',
        emissiveIntensity: 0.9,
      })
    );
    beacon.position.set(0.3, 1.24, 0.3);
    intact.add(plinth, body, trim, hopper, chimney, beacon);
    root.userData.spinner = hopper;
  } else {
    // Grand Monumental Buildings: Warehouse, Tavern Guildhall, Chicken Coop, Cow Barn + Silo
    const isBarn = configId === 'cow_barn';
    const isTavern = configId === 'tavern';
    const isCoop = configId === 'chicken_coop';
    const gw = w * 0.94;
    const gd = d * 0.88;
    const plinthH = 0.18;
    const wallH = isTavern ? 1.55 : isBarn ? 1.35 : isCoop ? 0.95 : 1.35;

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(gw + 0.18, plinthH, gd + 0.18),
      stoneMat
    );
    plinth.position.y = plinthH / 2;
    intact.add(plinth);

    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(gw, wallH, gd),
      isBarn ? makeMat('#dc2626', 0.65) : mainMat
    );
    walls.position.y = plinthH + wallH / 2;

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(gw, gd) * 0.72, isCoop ? 0.65 : 0.88, 4),
      isBarn ? makeMat('#15803d', 0.65) : isCoop ? accMat : roofMat
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = plinthH + wallH + (isCoop ? 0.3 : 0.42);

    const door = new THREE.Mesh(
      new THREE.BoxGeometry(isBarn ? 0.62 : 0.44, isCoop ? 0.46 : 0.62, 0.08),
      isBarn ? makeMat('#f8fafc', 0.7) : woodMat
    );
    door.position.set(0, plinthH + (isCoop ? 0.23 : 0.31), gd / 2 + 0.03);

    intact.add(walls, roof, door);

    // Timber corner columns for stately framing
    for (const [cx, cz] of [
      [-gw / 2, -gd / 2],
      [gw / 2, -gd / 2],
      [-gw / 2, gd / 2],
      [gw / 2, gd / 2],
    ]) {
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, wallH + 0.04, 0.14),
        woodMat
      );
      col.position.set(cx, plinthH + wallH / 2, cz);
      intact.add(col);
    }

    if (isTavern) {
      // Grand 2-story Guildhall with overhanging timber upper gallery, glowing windows & flag
      const gallery = new THREE.Mesh(
        new THREE.BoxGeometry(gw + 0.22, 0.12, gd + 0.22),
        woodMat
      );
      gallery.position.y = plinthH + wallH * 0.52;
      const glowMat = new THREE.MeshStandardMaterial({
        color: '#fde047',
        emissive: '#f59e0b',
        emissiveIntensity: 0.75,
      });
      for (const wx of [-0.52, 0.52]) {
        const winLow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.06), glowMat);
        winLow.position.set(wx, plinthH + 0.44, gd / 2 + 0.03);
        const winHigh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.06), glowMat);
        winHigh.position.set(wx, plinthH + 1.15, gd / 2 + 0.03);
        intact.add(winLow, winHigh);
      }
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 0.48, 6),
        makeMat('#f8fafc')
      );
      spire.position.y = plinthH + wallH + 0.96;
      const banner = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.18, 0.03),
        makeMat('#f59e0b')
      );
      banner.position.set(0.16, plinthH + wallH + 1.08, 0);
      intact.add(gallery, spire, banner);
    } else if (isBarn) {
      // Towering Grain Silo beside the grand red barn
      const silo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.4, 2.05, 14),
        makeMat('#cbd5e1', 0.5, 0.25)
      );
      silo.position.set(gw / 2 + 0.22, 1.02, -0.2);
      const siloDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.4, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        makeMat('#dc2626', 0.5, 0.3)
      );
      siloDome.position.set(gw / 2 + 0.22, 2.04, -0.2);
      intact.add(silo, siloDome);
    } else if (!isCoop) {
      // Warehouse ridge turret + side cargo crates
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.38, 4),
        accMat
      );
      spire.rotation.y = Math.PI / 4;
      spire.position.y = plinthH + wallH + 0.92;
      const crates = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.34, 0.34),
        woodMat
      );
      crates.position.set(-gw / 2 - 0.16, 0.17, gd / 2 - 0.2);
      intact.add(spire, crates);
    }
  }

  // Ruined debris fallback
  for (let i = 0; i < 4; i++) {
    const chunk = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.16, 0.26),
      makeMat('#334155', 0.95)
    );
    chunk.position.set(
      (i - 1.5) * 0.22,
      0.08,
      ((i % 2) - 0.5) * 0.25
    );
    chunk.rotation.set(0.2 * i, 0.5 * i, 0.15);
    ruined.add(chunk);
  }
  ruined.visible = false;

  enableShadows(intact);
  enableShadows(ruined);
  root.userData.intactGroup = intact;
  root.userData.ruinedGroup = ruined;
  tryAttachExternalModel(intact, modelUrl, modelScale ?? 1);
  return root;
}

/**
 * Updates 4-way N/E/S/W wall arm visibility for seamless fortress walls.
 */
export function updateWallConnections3D(
  mesh: THREE.Group,
  mask: number
): void {
  const parts = mesh.userData.wallParts as
    | {
        armN: THREE.Group;
        armE: THREE.Group;
        armS: THREE.Group;
        armW: THREE.Group;
        standaloneGroup: THREE.Group;
        pillarCap: THREE.Group;
      }
    | undefined;
  if (!parts) return;

  parts.armN.visible = (mask & WALL_MASK_N) !== 0;
  parts.armE.visible = (mask & WALL_MASK_E) !== 0;
  parts.armS.visible = (mask & WALL_MASK_S) !== 0;
  parts.armW.visible = (mask & WALL_MASK_W) !== 0;
  parts.standaloneGroup.visible = mask === 0;
  const isStraight =
    mask === (WALL_MASK_N | WALL_MASK_S) ||
    mask === (WALL_MASK_E | WALL_MASK_W);
  parts.pillarCap.visible = !isStraight;
}

export function createResourceNode3D(resourceId: string, color: string): THREE.Group {
  const g = new THREE.Group();
  if (resourceId === 'wood') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.12, 0.4, 7),
      makeMat('#78350f')
    );
    trunk.position.y = 0.2;
    const crown1 = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.55, 8),
      makeMat(color)
    );
    crown1.position.y = 0.58;
    const crown2 = new THREE.Mesh(
      new THREE.ConeGeometry(0.26, 0.42, 8),
      makeMat('#16a34a')
    );
    crown2.position.y = 0.85;
    g.add(trunk, crown1, crown2);
  } else if (resourceId === 'stone' || resourceId === 'ore') {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.28, 0),
      makeMat(color, 0.85, resourceId === 'ore' ? 0.35 : 0.05)
    );
    rock.scale.set(1.1, 0.8, 1.0);
    rock.position.y = 0.2;
    g.add(rock);
    if (resourceId === 'ore') {
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#0284c7',
          emissiveIntensity: 0.45,
        })
      );
      crystal.position.set(0.1, 0.34, 0.06);
      g.add(crystal);
    }
  } else if (resourceId === 'wild_berry') {
    const bush = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 8, 7),
      makeMat('#15803d')
    );
    bush.position.y = 0.2;
    g.add(bush);
    for (const [bx, bz] of [
      [-0.1, 0.16],
      [0.12, 0.12],
      [0, -0.15],
    ]) {
      const berry = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 6, 6),
        makeMat('#a855f7')
      );
      berry.position.set(bx, 0.3, bz);
      g.add(berry);
    }
  } else {
    // Pasture grass tufts
    for (const gx of [-0.12, 0, 0.12]) {
      const blade = new THREE.Mesh(
        new THREE.ConeGeometry(0.07, 0.34, 5),
        makeMat('#4ade80')
      );
      blade.position.set(gx, 0.17, 0);
      g.add(blade);
    }
  }
  enableShadows(g);
  return g;
}

export function createPlot3D(): THREE.Group {
  const g = new THREE.Group();
  const soil = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.08, 0.88),
    makeMat('#6e4e2a', 0.95)
  );
  soil.position.y = 0.04;
  soil.receiveShadow = true;
  g.add(soil);

  const cropGroup = new THREE.Group();
  cropGroup.position.y = 0.08;
  g.add(cropGroup);

  g.userData.soilMesh = soil;
  g.userData.cropGroup = cropGroup;
  g.userData.cropVisualKey = '';
  return g;
}

export function createConstructionPad3D(
  widthTiles: number,
  heightTiles: number,
  isTower = false
): THREE.Group {
  const g = new THREE.Group();
  const w = widthTiles * 0.92;
  const d = heightTiles * 0.92;

  const base = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({
      color: isTower ? '#a855f7' : '#38bdf8',
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
    })
  );
  base.rotation.x = -Math.PI / 2;
  base.position.y = 0.025;

  const border = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.08, d)),
    new THREE.LineBasicMaterial({
      color: isTower ? '#f4d03f' : '#38bdf8',
      transparent: true,
      opacity: 0.85,
    })
  );
  border.position.y = 0.04;

  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.9, d * 0.9),
    new THREE.MeshBasicMaterial({
      color: '#4ade80',
      transparent: true,
      opacity: 0.6,
      side: THREE.DoubleSide,
    })
  );
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.032;
  fill.scale.set(0.01, 0.01, 1);

  const stakeGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.26, 6);
  const stakeMat = makeMat(isTower ? '#f59e0b' : '#cbd5e1');
  for (const [sx, sz] of [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [-w / 2, d / 2],
    [w / 2, d / 2],
  ]) {
    const stake = new THREE.Mesh(stakeGeo, stakeMat);
    stake.position.set(sx, 0.13, sz);
    g.add(stake);
  }

  g.add(base, border, fill);
  g.userData.baseMesh = base;
  g.userData.fillMesh = fill;
  return g;
}

/**
 * Distinct, high-contrast circular floor pad with dark plinth, colored inner glow & crisp white boundary.
 */
export function createInteractivePad3D(color: string): THREE.Group {
  const g = new THREE.Group();

  const plinth = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 24),
    new THREE.MeshBasicMaterial({
      color: '#0f172a',
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    })
  );
  plinth.rotation.x = -Math.PI / 2;
  plinth.position.y = 0.022;

  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 24),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    })
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.028;

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.52, 0.62, 28),
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.034;

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.13, 0),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.72,
      roughness: 0.25,
    })
  );
  crystal.position.y = 0.3;

  g.add(plinth, disc, ring, crystal);
  g.userData.discMesh = disc;
  g.userData.ringMesh = ring;
  g.userData.crystalMesh = crystal;
  return g;
}

/**
 * Grand colonnaded Market Checkout Pavilion + glowing SELL floor pad + tan customer plaza.
 */
export function createMarketCounter3D(): THREE.Group {
  const g = new THREE.Group();

  // Tan stone/dirt customer plaza in front of counter
  const walkway = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 3.0),
    makeMat('#d6b98c', 0.95)
  );
  walkway.rotation.x = -Math.PI / 2;
  walkway.position.set(0, 0.014, 1.35);
  walkway.receiveShadow = true;

  // Red checkout counter
  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.52, 0.56),
    makeMat('#dc2626', 0.6)
  );
  counter.position.set(0, 0.26, 0.48);
  const topTrim = new THREE.Mesh(
    new THREE.BoxGeometry(2.74, 0.1, 0.64),
    makeMat('#fef2f2', 0.5)
  );
  topTrim.position.set(0, 0.55, 0.48);

  // Grand striped canopy roof supported by 4 corner timber pillars
  const timberMat = makeMat('#78350f', 0.85);
  for (const [px, pz] of [
    [-1.24, 0.16],
    [1.24, 0.16],
    [-1.24, 0.8],
    [1.24, 0.8],
  ]) {
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.07, 1.38, 8),
      timberMat
    );
    col.position.set(px, 0.69, pz);
    g.add(col);
  }
  const awning = new THREE.Mesh(
    new THREE.BoxGeometry(2.9, 0.16, 1.08),
    makeMat('#b91c1c', 0.55)
  );
  awning.position.set(0, 1.42, 0.48);
  const goldTrim = new THREE.Mesh(
    new THREE.BoxGeometry(2.98, 0.08, 1.14),
    makeMat('#fbbf24', 0.45)
  );
  goldTrim.position.set(0, 1.52, 0.48);

  // Glowing SELL pad right behind the counter
  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(1.65, 0.96),
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    })
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, 0.024, -0.28);

  const padBorder = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.7, 0.04, 1.0)),
    new THREE.LineBasicMaterial({ color: '#06b6d4' })
  );
  padBorder.position.set(0, 0.026, -0.28);

  const sellBadge = createBadgeSprite('SELL', '#0284c7', '#ffffff');
  sellBadge.position.set(0, 0.62, -0.28);
  sellBadge.scale.set(1.25, 0.36, 1);

  g.add(walkway, counter, topTrim, awning, goldTrim, pad, padBorder, sellBadge);
  enableShadows(g);
  return g;
}

export function createCashBundle3D(): THREE.Group {
  const g = new THREE.Group();
  const billMat = makeMat('#22c55e', 0.6);
  const bandMat = makeMat('#fde047', 0.4);
  for (let i = 0; i < 3; i++) {
    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.2), billMat);
    bill.position.y = 0.04 + i * 0.09;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.085, 0.21), bandMat);
    band.position.y = bill.position.y;
    g.add(bill, band);
  }
  enableShadows(g);
  return g;
}

export function createGuideArrow3D(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: '#22d3ee',
    emissive: '#06b6d4',
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 4), mat);
  cone.rotation.x = Math.PI / 2;
  cone.position.z = 0.75;
  g.add(cone);
  return g;
}

export function createCargoStack3D(): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0, 0.56, -0.24);
  g.userData.lastKey = '';
  return g;
}

export function updateCargoStack3D(
  stackGroup: THREE.Group,
  inventory: Record<string, number>
): void {
  const items: { color: string; w: number; h: number; d: number }[] = [];
  const pushItems = (
    count: number,
    maxSlots: number,
    color: string,
    w: number,
    h: number,
    d: number
  ) => {
    const n = Math.min(maxSlots, Math.ceil(count / 2));
    for (let i = 0; i < n; i++) items.push({ color, w, h, d });
  };

  pushItems(inventory['wood'] ?? 0, 10, '#92400e', 0.28, 0.08, 0.14);
  pushItems(inventory['stone'] ?? 0, 8, '#94a3b8', 0.22, 0.08, 0.18);
  pushItems(inventory['ore'] ?? 0, 6, '#38bdf8', 0.22, 0.08, 0.18);
  pushItems(inventory['pasture_grass'] ?? 0, 6, '#22c55e', 0.25, 0.07, 0.16);
  pushItems(inventory['wild_berry'] ?? 0, 6, '#a855f7', 0.22, 0.08, 0.16);
  pushItems((inventory['wheat'] ?? 0) + (inventory['corn'] ?? 0) + (inventory['pumpkin'] ?? 0), 8, '#eab308', 0.26, 0.08, 0.18);
  pushItems((inventory['egg'] ?? 0) + (inventory['milk'] ?? 0) + (inventory['cheese'] ?? 0), 8, '#fef3c7', 0.26, 0.08, 0.2);
  pushItems((inventory['meat'] ?? 0) + (inventory['pelt'] ?? 0) + (inventory['fang'] ?? 0), 6, '#ef4444', 0.24, 0.08, 0.18);

  const limited = items.slice(0, 40);
  const key = `${limited.length}|${limited.map((i) => i.color).join(',')}`;
  if (stackGroup.userData.lastKey === key) return;
  stackGroup.userData.lastKey = key;

  while (stackGroup.children.length > 0) {
    stackGroup.remove(stackGroup.children[0]);
  }
  let y = 0;
  for (const it of limited) {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(it.w, it.h, it.d),
      makeMat(it.color, 0.65)
    );
    box.position.y = y + it.h / 2;
    box.castShadow = true;
    stackGroup.add(box);
    y += it.h + 0.01;
  }
}

const hpBarTextureCache = new Map<string, THREE.CanvasTexture>();

export function createHpBarSprite(
  hp: number,
  maxHp: number,
  level = 1
): THREE.Sprite {
  const cur = Math.max(0, Math.round(hp));
  const max = Math.max(1, Math.round(maxHp));
  const lv = Math.max(1, Math.floor(level));
  const pct = Math.max(0, Math.min(1, cur / max));
  const fillColor = pct > 0.6 ? '#22c55e' : pct > 0.3 ? '#f59e0b' : '#ef4444';
  const key = `${lv}|${cur}|${max}|${fillColor}`;

  let tex = hpBarTextureCache.get(key);
  if (!tex) {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 56;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.beginPath();
      ctx.roundRect(10, 8, 220, 40, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Health fill track
      ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
      ctx.beginPath();
      ctx.roundRect(22, 28, 196, 12, 6);
      ctx.fill();

      if (pct > 0) {
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.roundRect(22, 28, Math.max(8, Math.round(196 * pct)), 12, 6);
        ctx.fill();
      }

      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fde047';
      ctx.fillText(`Lv.${lv} ❤️ ${cur}/${max}`, 120, 18);
    }
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (hpBarTextureCache.size > 180) {
      hpBarTextureCache.clear();
    }
    hpBarTextureCache.set(key, tex);
  }

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.42, 0.36, 1);
  sprite.userData.keepOverlay = true;
  return sprite;
}

export function updatePlotVisual3D(
  plotObj: THREE.Group,
  cropId: string | null,
  progress: number,
  watered: boolean,
  damaged: boolean,
  cropColor: string
): void {
  const soil = plotObj.userData.soilMesh as THREE.Mesh;
  const mat = soil.material as THREE.MeshStandardMaterial;
  mat.color.set(damaged ? '#3f2e26' : watered ? '#452c17' : '#6e4e2a');

  const cropGroup = plotObj.userData.cropGroup as THREE.Group;
  const stageBucket = damaged
    ? 'damaged'
    : !cropId
    ? 'empty'
    : progress < 0.35
    ? 's1'
    : progress < 0.99
    ? 's2'
    : 's3';
  const key = `${cropId ?? 'none'}_${stageBucket}`;
  if (plotObj.userData.cropVisualKey !== key) {
    plotObj.userData.cropVisualKey = key;
    while (cropGroup.children.length > 0) {
      cropGroup.remove(cropGroup.children[0]);
    }
    if (stageBucket === 's1') {
      const sprout = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.16, 6),
        makeMat('#86efac')
      );
      sprout.position.y = 0.08;
      cropGroup.add(sprout);
    } else if (stageBucket === 's2') {
      for (const [cx, cz] of [
        [-0.15, -0.15],
        [0.15, 0.15],
        [-0.15, 0.15],
        [0.15, -0.15],
      ]) {
        const stalk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.05, 0.28, 6),
          makeMat('#4ade80')
        );
        stalk.position.set(cx, 0.14, cz);
        cropGroup.add(stalk);
      }
    } else if (stageBucket === 's3') {
      for (const [cx, cz] of [
        [-0.18, -0.16],
        [0.18, 0.16],
        [-0.18, 0.16],
        [0.18, -0.16],
      ]) {
        const ripe = new THREE.Mesh(
          cropId === 'pumpkin'
            ? new THREE.SphereGeometry(0.14, 8, 8)
            : new THREE.CylinderGeometry(0.06, 0.05, 0.42, 6),
          makeMat(cropColor)
        );
        ripe.position.set(cx, cropId === 'pumpkin' ? 0.12 : 0.21, cz);
        cropGroup.add(ripe);
      }
    }
  }
}

const badgeTextureCache = new Map<string, THREE.CanvasTexture>();

export function createBadgeSprite(
  text: string,
  color = '#ffffff',
  bgColor = 'rgba(15, 23, 42, 0.82)'
): THREE.Sprite {
  const key = `${text}|${color}|${bgColor}`;
  let tex = badgeTextureCache.get(key);
  if (!tex) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      if (bgColor !== 'transparent') {
        ctx.fillStyle = bgColor;
        ctx.beginPath();
        ctx.roundRect(12, 8, 232, 48, 14);
        ctx.fill();
      }
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000000';
      ctx.fillText(text, 130, 34);
      ctx.fillStyle = color;
      ctx.fillText(text, 128, 32);
    }
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    badgeTextureCache.set(key, tex);
  }
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.5, 0.38, 1);
  sprite.userData.keepOverlay = true;
  return sprite;
}
