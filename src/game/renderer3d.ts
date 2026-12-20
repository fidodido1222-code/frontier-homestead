import * as THREE from 'three';
import {
  BUILDING_MAP,
  CROP_MAP,
  ENEMY_MAP,
  LIVESTOCK_MAP,
  MAP_ZONES,
  RESOURCE_MAP,
  TILE_SIZE,
  WORKER_MAP,
  ZONE_COLS,
  ZONE_ROWS,
} from '../config';
import {
  createBadgeSprite,
  createBuilding3D,
  createCargoStack3D,
  createCashBundle3D,
  createConstructionPad3D,
  createEnemy3D,
  createGuideArrow3D,
  createHpBarSprite,
  createHuman3D,
  createInteractivePad3D,
  createLivestock3D,
  createMarketCounter3D,
  createPlot3D,
  createResourceNode3D,
  HumanRole3D,
  loadTextureCached,
  updateCargoStack3D,
  updatePlotVisual3D,
  updateWallConnections3D,
  WORLD_SCALE,
} from './models3d';
import {
  getConstructionProgress,
  getConstructionRemainingText,
  getInteractivePadStatus,
} from './actions';
import {
  GameState,
  getBuildingCenter,
  getConstructionSiteCenter,
  getCoreBuildProgress,
  getInteractivePadCenter,
  getInventoryCount,
  getPlotCenter,
  getSellPadPosition,
  getWallConnectionMask,
  getZoneBounds,
  getZoneMissingRequirements,
  isTileAreaFree,
  isZoneUnlocked,
  ToolMode,
} from './state';

export interface RenderHoverContext3D {
  mouseWorldX: number | null;
  mouseWorldY: number | null;
  toolMode: ToolMode;
  selectedBuildingId: string;
}

interface TrackedEntity {
  group: THREE.Group;
  lastX: number;
  lastZ: number;
  badge?: THREE.Sprite;
  badgeKey?: string;
}

function animateHumanLimbs(
  group: THREE.Group,
  moving: boolean,
  time: number,
  swingTimer = 0
): void {
  const limbs = group.userData.limbs as
    | {
        leftLeg: THREE.Group;
        rightLeg: THREE.Group;
        leftArm: THREE.Group;
        rightArm: THREE.Group;
        bodyRoot: THREE.Group;
      }
    | undefined;
  if (!limbs) return;
  const phase = time * 11;
  const stride = moving ? Math.sin(phase) * 0.55 : 0;
  limbs.leftLeg.rotation.x = stride;
  limbs.rightLeg.rotation.x = -stride;
  limbs.leftArm.rotation.x = -stride * 0.8;
  if (swingTimer > 0) {
    limbs.rightArm.rotation.x = -1.6 + Math.sin(swingTimer * 28) * 1.1;
  } else {
    limbs.rightArm.rotation.x = stride * 0.8;
  }
  limbs.bodyRoot.position.y = moving ? Math.abs(Math.sin(phase)) * 0.04 : 0;
}

export class HomesteadRenderer3D {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private dirLight: THREE.DirectionalLight;

  private zoneFogOverlays = new Map<
    string,
    { group: THREE.Group; badge: THREE.Sprite; badgeKey: string }
  >();

  private plotMeshes = new Map<string, THREE.Group>();
  private buildingMeshes = new Map<string, THREE.Group>();
  private siteMeshes = new Map<string, TrackedEntity>();
  private interactivePadMeshes = new Map<string, TrackedEntity>();
  private cashMeshes = new Map<string, THREE.Group>();
  private flyingMeshes = new Map<string, THREE.Mesh>();
  private nodeMeshes = new Map<string, THREE.Group>();
  private livestockMeshes = new Map<string, TrackedEntity>();
  private workerMeshes = new Map<string, TrackedEntity>();
  private villagerMeshes = new Map<string, TrackedEntity>();
  private enemyMeshes = new Map<string, TrackedEntity>();
  private projectileMeshes = new Map<string, THREE.Mesh>();
  private floatingSprites = new Map<string, THREE.Sprite>();

  private playerGroup: THREE.Group;
  private respawnAuraMesh: THREE.Mesh;
  private cargoStack: THREE.Group;
  private playerHpSprite: THREE.Sprite | null = null;
  private lastPlayerHpKey = '';
  private guideArrow: THREE.Group;
  private skyDome: THREE.Mesh;
  private hoverPreviewMesh: THREE.Mesh;
  private animTime = 0;

  constructor(canvas: HTMLCanvasElement, width: number, height: number) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#6db4d4');
    this.scene.fog = new THREE.FogExp2('#6db4d4', 0.0042);

    // Scenic 3D Sky Dome using Flow sky_backdrop (sized for 5x5 world)
    const skyTex = loadTextureCached('./assets/sky_backdrop.jpg');
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(280, 32, 20),
      new THREE.MeshBasicMaterial({
        map: skyTex,
        side: THREE.BackSide,
        fog: false,
      })
    );
    this.skyDome.position.set(45, -18, 40);
    this.scene.add(this.skyDome);

    this.camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, width) / Math.max(1, height),
      0.2,
      360
    );

    const hemi = new THREE.HemisphereLight('#fffbeb', '#334155', 0.95);
    this.scene.add(hemi);

    this.dirLight = new THREE.DirectionalLight('#fff7ed', 1.35);
    this.dirLight.position.set(16, 28, 14);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 80;
    const s = 24;
    this.dirLight.shadow.camera.left = -s;
    this.dirLight.shadow.camera.right = s;
    this.dirLight.shadow.camera.top = s;
    this.dirLight.shadow.camera.bottom = -s;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    this.buildZones();

    // Red Market Checkout Counter + SELL Pad
    const sellPos = getSellPadPosition();
    const marketCounter = createMarketCounter3D();
    marketCounter.position.set(sellPos.x * WORLD_SCALE, 0, sellPos.y * WORLD_SCALE);
    this.scene.add(marketCounter);

    // Player full-3D character + physical stacked cargo + floating guide arrow
    this.playerGroup = createHuman3D('player', '#0284c7', '#fde047');
    this.cargoStack = createCargoStack3D();
    this.playerGroup.add(this.cargoStack);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.36, 18),
      new THREE.MeshBasicMaterial({
        color: '#fde047',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    ring.userData.keepOverlay = true;
    this.playerGroup.add(ring);

    this.respawnAuraMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.56, 24),
      new THREE.MeshBasicMaterial({
        color: '#fef08a',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.respawnAuraMesh.rotation.x = -Math.PI / 2;
    this.respawnAuraMesh.position.y = 0.04;
    this.respawnAuraMesh.visible = false;
    this.respawnAuraMesh.userData.keepOverlay = true;
    this.playerGroup.add(this.respawnAuraMesh);
    this.scene.add(this.playerGroup);

    this.guideArrow = createGuideArrow3D();
    this.guideArrow.position.y = 0.28;
    this.scene.add(this.guideArrow);

    // Placement ghost preview box
    this.hoverPreviewMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.25, 1),
      new THREE.MeshBasicMaterial({
        color: '#22c55e',
        transparent: true,
        opacity: 0.45,
      })
    );
    this.hoverPreviewMesh.visible = false;
    this.scene.add(this.hoverPreviewMesh);
  }

  private buildZones(): void {
    const grassTex = loadTextureCached('./assets/terrain_grass.jpg', 3.5, 3);
    const forestTex = loadTextureCached('./assets/terrain_forest.jpg', 3.5, 3);

    for (const zone of MAP_ZONES) {
      const b = getZoneBounds(zone);
      const w = ZONE_COLS;
      const d = ZONE_ROWS;
      const cx = b.tileX + w / 2;
      const cz = b.tileY + d / 2;

      const isForest =
        zone.id === 'near_forest' ||
        zone.id === 'deep_forest' ||
        zone.id === 'ancient_grove' ||
        zone.id === 'whispering_marsh' ||
        zone.id === 'frost_woods' ||
        zone.id === 'wolf_canyon' ||
        zone.id === 'misty_hollow';
      const isQuarry =
        zone.id === 'stone_quarry' ||
        zone.id === 'crystal_peak' ||
        zone.id === 'iron_ridge' ||
        zone.id === 'northern_bastion' ||
        zone.id === 'sunken_ruins';
      const isRiver =
        zone.id === 'river_outpost' ||
        zone.id === 'harbor_market' ||
        zone.id === 'sun_coast';
      const isSteppe =
        zone.id === 'golden_steppe' ||
        zone.id === 'amber_marsh' ||
        zone.id === 'dragon_cape';

      const mat = new THREE.MeshStandardMaterial({
        color: isQuarry
          ? '#94a3b8'
          : isRiver
          ? '#93c5fd'
          : isSteppe
          ? '#fde047'
          : '#ffffff',
        map: isForest || isQuarry ? forestTex : grassTex,
        roughness: 0.92,
        metalness: 0.02,
      });
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(cx, 0, cz);
      ground.receiveShadow = true;
      this.scene.add(ground);

      // Subtle tile grid lines over textured ground
      const tileLines = new THREE.GridHelper(
        Math.max(w, d),
        Math.max(w, d),
        'rgba(255,255,255,0.12)',
        'rgba(255,255,255,0.08)'
      );
      tileLines.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
      tileLines.position.set(cx, 0.01, cz);
      (tileLines.material as THREE.Material).transparent = true;
      (tileLines.material as THREE.Material).opacity = 0.18;
      this.scene.add(tileLines);

      // Subtle zone border frame
      const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.02, d));
      const border = new THREE.LineSegments(
        borderGeo,
        new THREE.LineBasicMaterial({ color: '#94a3b8', transparent: true, opacity: 0.35 })
      );
      border.position.set(cx, 0.02, cz);
      this.scene.add(border);

      // Locked fog overlay
      const fogGroup = new THREE.Group();
      const fogPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({
          color: '#0f172a',
          transparent: true,
          opacity: 0.65,
        })
      );
      fogPlane.rotation.x = -Math.PI / 2;
      fogPlane.position.set(cx, 0.14, cz);
      const lockBadge = createBadgeSprite(`🔒 ${zone.name}`, '#fbbf24');
      lockBadge.position.set(cx, 1.35, cz);
      lockBadge.scale.set(3.8, 0.92, 1);
      fogGroup.add(fogPlane, lockBadge);
      this.scene.add(fogGroup);
      this.zoneFogOverlays.set(zone.id, {
        group: fogGroup,
        badge: lockBadge,
        badgeKey: '',
      });
    }

    // Highlight Golden Perimeter Frame around the Central Core Town (`core_farm`, 18×16) inside the 5x5 world
    const townW = ZONE_COLS;
    const townD = ZONE_ROWS;
    const townCenterX = 2.5 * ZONE_COLS;
    const townCenterZ = 2.5 * ZONE_ROWS;
    const townFrameGeo = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(townW - 0.15, 0.08, townD - 0.15)
    );
    const townFrame = new THREE.LineSegments(
      townFrameGeo,
      new THREE.LineBasicMaterial({
        color: '#fbbf24',
        transparent: true,
        opacity: 0.78,
      })
    );
    townFrame.position.set(townCenterX, 0.05, townCenterZ);
    this.scene.add(townFrame);
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  screenToWorld(
    clientX: number,
    clientY: number,
    rect: DOMRect
  ): { x: number; y: number } | null {
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return {
        x: hit.x / WORLD_SCALE,
        y: hit.z / WORLD_SCALE,
      };
    }
    return null;
  }

  private reconcileTrackedMap<T extends { id: string }>(
    items: T[],
    map: Map<string, TrackedEntity>,
    createFn: (item: T) => THREE.Group,
    updateFn: (item: T, tracked: TrackedEntity) => void
  ): void {
    const activeIds = new Set(items.map((i) => i.id));
    for (const [id, entry] of map) {
      if (!activeIds.has(id)) {
        this.scene.remove(entry.group);
        map.delete(id);
      }
    }
    for (const item of items) {
      let entry = map.get(item.id);
      if (!entry) {
        const group = createFn(item);
        this.scene.add(group);
        entry = { group, lastX: 0, lastZ: 0 };
        map.set(item.id, entry);
      }
      updateFn(item, entry);
    }
  }

  private setBadge(
    tracked: TrackedEntity,
    text: string | null,
    color = '#ffffff',
    height = 1.35
  ): void {
    if (!text) {
      if (tracked.badge) tracked.badge.visible = false;
      return;
    }
    const key = `${text}|${color}`;
    if (!tracked.badge || tracked.badgeKey !== key) {
      if (tracked.badge) tracked.group.remove(tracked.badge);
      const sprite = createBadgeSprite(text, color);
      sprite.position.set(0, height, 0);
      tracked.group.add(sprite);
      tracked.badge = sprite;
      tracked.badgeKey = key;
    }
    tracked.badge.visible = true;
  }

  syncAndRender(
    state: GameState,
    dt: number,
    hover: RenderHoverContext3D
  ): void {
    this.animTime += dt;

    // Sky atmosphere shifts to warm dusk during warnings or active raids
    const isDusk = state.threat.raidActive || state.threat.raidWarningTimer > 0;
    const skyTarget = isDusk ? '#4a2c4a' : '#7dd3fc';
    (this.scene.background as THREE.Color).lerp(new THREE.Color(skyTarget), 0.08);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.scene.background as THREE.Color);
    }
    (this.skyDome.material as THREE.MeshBasicMaterial).color.set(
      isDusk ? '#b76e8a' : '#ffffff'
    );
    this.dirLight.intensity = isDusk ? 0.95 : 1.42;
    this.skyDome.rotation.y += dt * 0.012;

    // Update camera orbit around target (wide panoramic view for monumental buildings)
    const targetX = state.camera.x * WORLD_SCALE;
    const targetZ = state.camera.y * WORLD_SCALE;
    const dist = 17.5 / Math.max(0.5, state.camera.zoom);
    const height = dist * 0.88;
    const yaw = state.camera.yaw ?? 0;

    this.camera.position.set(
      targetX + Math.sin(yaw) * dist,
      height,
      targetZ + Math.cos(yaw) * dist
    );
    this.camera.lookAt(targetX, 0.2, targetZ);

    // Move sun shadow frustum with camera target
    this.dirLight.position.set(targetX + 12, 22, targetZ + 10);
    this.dirLight.target.position.set(targetX, 0, targetZ);

    // Zone fog overlays + live border unlock status label
    for (const [zid, overlay] of this.zoneFogOverlays) {
      const unlocked = isZoneUnlocked(state, zid);
      overlay.group.visible = !unlocked;
      if (!unlocked) {
        const req = getZoneMissingRequirements(state, zid);
        const zoneName = MAP_ZONES.find((z) => z.id === zid)?.name ?? zid;
        const label = !req.isAdjacent
          ? `🔒 ${zoneName}`
          : req.canUnlock
          ? `✅ 靠近自動開啟 ${zoneName}`
          : `🔒 ${zoneName} (${req.missingParts.slice(0, 2).join(' ')})`;
        const color = req.canUnlock ? '#4ade80' : '#fbbf24';
        const key = `${label}|${color}`;
        if (overlay.badgeKey !== key) {
          const fresh = createBadgeSprite(label, color);
          fresh.position.copy(overlay.badge.position);
          fresh.scale.copy(overlay.badge.scale);
          overlay.group.remove(overlay.badge);
          overlay.group.add(fresh);
          overlay.badge = fresh;
          overlay.badgeKey = key;
        }
      }
    }

    // Plots
    const plotIds = new Set(state.plots.map((p) => p.id));
    for (const [id, mesh] of this.plotMeshes) {
      if (!plotIds.has(id)) {
        this.scene.remove(mesh);
        this.plotMeshes.delete(id);
      }
    }
    for (const plot of state.plots) {
      let mesh = this.plotMeshes.get(plot.id);
      if (!mesh) {
        mesh = createPlot3D();
        const pc = getPlotCenter(plot);
        mesh.position.set(pc.x * WORLD_SCALE, 0, pc.y * WORLD_SCALE);
        this.scene.add(mesh);
        this.plotMeshes.set(plot.id, mesh);
      }
      const cropCfg = plot.cropId ? CROP_MAP[plot.cropId] : undefined;
      updatePlotVisual3D(
        mesh,
        plot.cropId,
        plot.growthProgress,
        plot.watered,
        plot.status === 'damaged',
        cropCfg?.sprite.color ?? '#eab308'
      );
    }

    // Resource Nodes
    const nodeIds = new Set(state.resourceNodes.map((n) => n.id));
    for (const [id, mesh] of this.nodeMeshes) {
      if (!nodeIds.has(id)) {
        this.scene.remove(mesh);
        this.nodeMeshes.delete(id);
      }
    }
    for (const node of state.resourceNodes) {
      let mesh = this.nodeMeshes.get(node.id);
      if (!mesh) {
        mesh = createResourceNode3D(node.resourceId, node.color);
        mesh.position.set(node.x * WORLD_SCALE, 0, node.y * WORLD_SCALE);
        this.scene.add(mesh);
        this.nodeMeshes.set(node.id, mesh);
      }
      mesh.visible = isZoneUnlocked(state, node.zoneId);
      mesh.scale.setScalar(node.depleted ? 0.3 : 1);
    }

    // Buildings
    const bldIds = new Set(state.buildings.map((b) => b.id));
    for (const [id, mesh] of this.buildingMeshes) {
      if (!bldIds.has(id)) {
        this.scene.remove(mesh);
        this.buildingMeshes.delete(id);
      }
    }
    for (const b of state.buildings) {
      let mesh = this.buildingMeshes.get(b.id);
      if (!mesh) {
        const cfg = BUILDING_MAP[b.configId];
        mesh = createBuilding3D(
          b.configId,
          cfg?.widthTiles ?? 1,
          cfg?.heightTiles ?? 1,
          cfg?.sprite.color ?? '#8b5a2b',
          cfg?.sprite.accentColor,
          cfg?.sprite.modelUrl,
          cfg?.sprite.modelScale
        );
        const bc = getBuildingCenter(b);
        mesh.position.set(bc.x * WORLD_SCALE, 0, bc.y * WORLD_SCALE);
        this.scene.add(mesh);
        this.buildingMeshes.set(b.id, mesh);
      }

      const intact = mesh.userData.intactGroup as THREE.Group | undefined;
      const ruined = mesh.userData.ruinedGroup as THREE.Group | undefined;
      if (intact && ruined) {
        intact.visible = b.status !== 'ruined';
        ruined.visible = b.status === 'ruined';
      }
      if (b.configId === 'wood_wall' || b.configId === 'stone_wall') {
        const mask = getWallConnectionMask(state.buildings, b);
        if (mesh.userData.wallMask !== mask) {
          updateWallConnections3D(mesh, mask);
          mesh.userData.wallMask = mask;
        }
      }
      if (
        b.configId === 'wood_wall' ||
        b.configId === 'stone_wall' ||
        b.configId === 'watch_tower'
      ) {
        mesh.scale.y = 1 + Math.min(0.7, (b.level - 1) * 0.08);
      }
      const spinner = mesh.userData.spinner as THREE.Group | undefined;
      if (spinner && b.status !== 'ruined') {
        spinner.rotation.y += dt * 3.5;
      }

      // Show repair tag if damaged/ruined, ready eggs/milk count, OR defense level >= 2
      let bBadge = mesh.userData.statusBadge as THREE.Sprite | undefined;
      let tag: string | null = null;
      let tagColor = '#fbbf24';
      if (b.status !== 'active') {
        tag =
          b.status === 'ruined'
            ? '🔧廢墟'
            : `🔧${Math.round((b.hp / b.maxHp) * 100)}%`;
        tagColor = b.status === 'ruined' ? '#f87171' : '#fbbf24';
      } else if (b.configId === 'chicken_coop' || b.configId === 'cow_barn') {
        const readyTotal = state.livestock
          .filter((a) => a.buildingId === b.id)
          .reduce(
            (sum, a) =>
              sum + a.readyProducts.reduce((pSum, st) => pSum + st.amount, 0),
            0
          );
        if (readyTotal > 0) {
          const icon = b.configId === 'chicken_coop' ? '🥚' : '🥛';
          tag = `${icon}×${readyTotal} 靠近收！`;
          tagColor = '#fde047';
        }
      } else if (
        b.level >= 2 &&
        (b.configId === 'watch_tower' ||
          b.configId === 'wood_wall' ||
          b.configId === 'stone_wall')
      ) {
        tag = `${b.configId === 'watch_tower' ? '🗼' : '🧱'}Lv.${b.level}`;
        tagColor = '#c4b5fd';
      }

      if (tag) {
        if (!bBadge || mesh.userData.badgeTag !== tag) {
          if (bBadge) mesh.remove(bBadge);
          bBadge = createBadgeSprite(tag, tagColor);
          bBadge.position.set(0, 1.55, 0);
          mesh.add(bBadge);
          mesh.userData.statusBadge = bBadge;
          mesh.userData.badgeTag = tag;
        }
        bBadge.visible = true;
      } else if (bBadge) {
        bBadge.visible = false;
      }
    }

    // Walk-Onto-Floor-Pad Upgrades & Trades
    this.reconcileTrackedMap(
      state.interactivePads ?? [],
      this.interactivePadMeshes,
      (pad) => {
        const obj = createInteractivePad3D(pad.color);
        const pc = getInteractivePadCenter(pad);
        obj.position.set(pc.x * WORLD_SCALE, 0, pc.y * WORLD_SCALE);
        return obj;
      },
      (pad, tr) => {
        const status = getInteractivePadStatus(state, pad);
        const disc = tr.group.userData.discMesh as THREE.Mesh | undefined;
        const ring = tr.group.userData.ringMesh as THREE.Mesh | undefined;
        const crystal = tr.group.userData.crystalMesh as THREE.Mesh | undefined;
        if (disc) {
          (disc.material as THREE.MeshBasicMaterial).opacity = status.ready
            ? 0.45 + Math.sin(this.animTime * 5) * 0.12
            : 0.22;
        }
        if (ring) {
          (ring.material as THREE.MeshBasicMaterial).color.set(
            status.ready ? '#4ade80' : '#ffffff'
          );
        }
        if (crystal) {
          crystal.rotation.y += dt * 2.4;
          crystal.position.y = 0.24 + Math.sin(this.animTime * 3.5) * 0.06;
        }
        this.setBadge(
          tr,
          status.title,
          status.ready ? '#86efac' : '#fde68a',
          0.95
        );
      }
    );

    // Walk-to-Build Construction Pads
    const coreProg = getCoreBuildProgress(state);
    const activeSites = (state.constructionSites ?? []).filter(
      (s) =>
        !s.completed &&
        s.unlockStage <= state.stage &&
        isZoneUnlocked(state, s.zoneId)
    );
    this.reconcileTrackedMap(
      activeSites,
      this.siteMeshes,
      (site) => {
        const bCfg = BUILDING_MAP[site.buildingConfigId];
        const pad = createConstructionPad3D(
          bCfg?.widthTiles ?? 1,
          bCfg?.heightTiles ?? 1,
          site.buildingConfigId === 'watch_tower'
        );
        const sc = getConstructionSiteCenter(site);
        pad.position.set(sc.x * WORLD_SCALE, 0, sc.y * WORLD_SCALE);
        return pad;
      },
      (site, tr) => {
        const prog = getConstructionProgress(site);
        const fill = tr.group.userData.fillMesh as THREE.Mesh | undefined;
        if (fill) {
          const s = Math.max(0.02, prog);
          fill.scale.set(s, s, 1);
          fill.visible = prog > 0;
        }
        const base = tr.group.userData.baseMesh as THREE.Mesh | undefined;
        if (base) {
          (base.material as THREE.MeshBasicMaterial).opacity =
            0.2 + Math.sin(this.animTime * 4) * 0.08;
        }
        const bCfg = BUILDING_MAP[site.buildingConfigId];
        const remText = getConstructionRemainingText(site);
        const isTowerOrBarn =
          site.buildingConfigId === 'watch_tower' ||
          site.buildingConfigId === 'cow_barn';
        const lockedOuter = Boolean(
          site.requiresCoreComplete && !coreProg.readyForOuter
        );
        const label = lockedOuter
          ? `🔒 先建中央 (${coreProg.completed}/${coreProg.total})`
          : isTowerOrBarn
          ? `${bCfg?.sprite.icon ?? '🏗️'}${site.label} ${remText}`
          : `${bCfg?.sprite.icon ?? '🧱'} ${remText}`;
        this.setBadge(
          tr,
          label,
          lockedOuter
            ? '#f87171'
            : prog > 0
            ? '#86efac'
            : '#fde68a',
          isTowerOrBarn ? 0.92 : 0.72
        );
      }
    );

    // Livestock (Full-3D animated animals)
    this.reconcileTrackedMap(
      state.livestock,
      this.livestockMeshes,
      (a) => {
        const cfg = LIVESTOCK_MAP[a.configId];
        return createLivestock3D(
          a.configId,
          cfg?.sprite.color ?? '#ffffff',
          cfg?.sprite.accentColor
        );
      },
      (a, tr) => {
        const nx = a.x * WORLD_SCALE;
        const nz = a.y * WORLD_SCALE;
        const dx = nx - tr.lastX;
        const dz = nz - tr.lastZ;
        const moving = Math.hypot(dx, dz) > 0.002;
        tr.group.position.set(nx, 0, nz);
        if (moving) tr.group.rotation.y = Math.atan2(dx, dz);
        const wings = tr.group.userData.wings as THREE.Mesh[] | undefined;
        if (wings && wings.length === 2) {
          const flap = Math.sin(this.animTime * 9) * 0.25;
          wings[0].rotation.z = flap;
          wings[1].rotation.z = -flap;
        }
        tr.lastX = nx;
        tr.lastZ = nz;

        if (a.readyProducts.length > 0) {
          const res = RESOURCE_MAP[a.readyProducts[0].resourceId];
          this.setBadge(tr, `${res?.sprite.icon ?? '✨'} 可收`, '#fde047', 0.9);
        } else if (a.hunger < 30) {
          this.setBadge(tr, '💢 飢餓', '#f87171', 0.9);
        } else {
          this.setBadge(tr, null);
        }
      }
    );

    // Workers (Full-3D Living Employees)
    this.reconcileTrackedMap(
      state.workers,
      this.workerMeshes,
      (w) => {
        const cfg = WORKER_MAP[w.configId];
        return createHuman3D(
          (cfg?.aiBehavior ?? 'farmer') as HumanRole3D,
          cfg?.sprite.color ?? '#22c55e',
          cfg?.sprite.accentColor
        );
      },
      (w, tr) => {
        const nx = w.x * WORLD_SCALE;
        const nz = w.y * WORLD_SCALE;
        const dx = nx - tr.lastX;
        const dz = nz - tr.lastZ;
        const moving = Math.hypot(dx, dz) > 0.003;
        tr.group.position.set(nx, 0, nz);
        if (moving) tr.group.rotation.y = Math.atan2(dx, dz);
        animateHumanLimbs(tr.group, moving, this.animTime);
        tr.lastX = nx;
        tr.lastZ = nz;
        this.setBadge(tr, w.stateLabel, '#e2e8f0', 1.48);
      }
    );

    // Ambient Visiting Customers (Villagers with live demands)
    this.reconcileTrackedMap(
      state.ambientVillagers ?? [],
      this.villagerMeshes,
      (v) => {
        const palette: Record<string, [string, string]> = {
          baker: ['#f97316', '#ffffff'],
          blacksmith: ['#475569', '#d97706'],
          merchant: ['#0284c7', '#fde047'],
        };
        const [c1, c2] = palette[v.roleStyle] ?? ['#22c55e', '#fde68a'];
        return createHuman3D(v.roleStyle, c1, c2);
      },
      (v, tr) => {
        const nx = v.x * WORLD_SCALE;
        const nz = v.y * WORLD_SCALE;
        const dx = nx - tr.lastX;
        const dz = nz - tr.lastZ;
        const moving = Math.hypot(dx, dz) > 0.002;
        tr.group.rotation.y = Math.PI / 2 - v.facingAngle;
        tr.group.position.set(nx, 0, nz);
        tr.lastX = nx;
        tr.lastZ = nz;
        animateHumanLimbs(tr.group, moving, this.animTime);

        if (v.status === 'waiting' && v.request) {
          const res = RESOURCE_MAP[v.request.resourceId];
          const ready =
            getInventoryCount(state, v.request.resourceId) >= v.request.amount;
          const reqLabel = `${ready ? '✅' : '💬'} ${res?.sprite.icon ?? ''}×${
            v.request.amount
          } ➜ ${v.rewardGold}G`;
          this.setBadge(tr, reqLabel, ready ? '#86efac' : '#fde68a', 1.42);
        } else if (v.status === 'leaving') {
          this.setBadge(tr, '❤️ 謝謝！', '#f9a8d4', 1.42);
        } else {
          this.setBadge(tr, `🚶 ${v.name}`, '#e2e8f0', 1.38);
        }
      }
    );

    // Enemies (Full-3D animated creatures & raiders)
    this.reconcileTrackedMap(
      state.enemies,
      this.enemyMeshes,
      (e) => {
        const cfg = ENEMY_MAP[e.configId];
        return createEnemy3D(
          e.configId,
          cfg?.sprite.color ?? '#dc2626',
          cfg?.sprite.accentColor,
          Boolean(cfg?.isRaidBoss)
        );
      },
      (e, tr) => {
        const nx = e.x * WORLD_SCALE;
        const nz = e.y * WORLD_SCALE;
        const dx = nx - tr.lastX;
        const dz = nz - tr.lastZ;
        const moving = Math.hypot(dx, dz) > 0.002;
        if (moving) tr.group.rotation.y = Math.atan2(dx, dz);
        const hopY = tr.group.userData.hop
          ? Math.abs(Math.sin(this.animTime * 9)) * 0.14
          : 0;
        tr.group.position.set(nx, hopY, nz);
        animateHumanLimbs(tr.group, moving, this.animTime);
        const bossAura = tr.group.userData.bossAura as THREE.Group | undefined;
        if (bossAura) {
          const pulse = 1 + Math.sin(this.animTime * 6) * 0.1;
          bossAura.scale.setScalar(pulse);
          bossAura.rotation.y += dt * 1.4;
        }
        tr.lastX = nx;
        tr.lastZ = nz;
        const eCfg = ENEMY_MAP[e.configId];
        const isBoss = Boolean(eCfg?.isRaidBoss);
        this.setBadge(
          tr,
          `${isBoss ? '👑 ' : ''}${eCfg?.name ?? ''} ${Math.max(0, Math.round(e.hp))}${isBoss ? `/${Math.round(e.maxHp)}` : ''}`,
          isBoss ? '#fde047' : '#fca5a5',
          isBoss ? 2.55 : 1.28
        );
      }
    );

    // Player
    const px = (Number.isFinite(state.player.x) ? state.player.x : 300) * WORLD_SCALE;
    const pz = (Number.isFinite(state.player.y) ? state.player.y : 352) * WORLD_SCALE;
    const pdx = px - this.playerGroup.position.x;
    const pdz = pz - this.playerGroup.position.z;
    const pMoving = Math.hypot(pdx, pdz) > 0.003;
    this.playerGroup.visible = true;
    this.playerGroup.position.set(px, 0, pz);
    this.playerGroup.rotation.y = Math.PI / 2 - state.player.facingAngle;
    const invuln = state.player.invulnTimer ?? 0;
    this.respawnAuraMesh.visible = invuln > 0;
    if (invuln > 0) {
      const pulse = 1 + Math.sin(this.animTime * 10) * 0.12;
      this.respawnAuraMesh.scale.setScalar(pulse);
    }
    animateHumanLimbs(
      this.playerGroup,
      pMoving,
      this.animTime,
      state.player.attackSwingTimer
    );

    // Update physical carried 3D stack on player's back
    updateCargoStack3D(this.cargoStack, state.inventory);

    // Update overhead 3D player health/level bar
    const heroLv = state.player.level ?? 1;
    const hpKey = `${heroLv}|${Math.round(state.player.hp)}|${Math.round(state.player.maxHp)}`;
    if (this.lastPlayerHpKey !== hpKey) {
      this.lastPlayerHpKey = hpKey;
      if (this.playerHpSprite) {
        this.playerGroup.remove(this.playerHpSprite);
      }
      this.playerHpSprite = createHpBarSprite(
        state.player.hp,
        state.player.maxHp,
        heroLv
      );
      this.playerHpSprite.position.set(0, 1.48, 0);
      this.playerGroup.add(this.playerHpSprite);
    }

    // Update floating 3D guide arrow toward next high-value objective
    let guideTarget: { x: number; y: number } | null = null;
    if ((state.cashPiles ?? []).length > 0) {
      guideTarget = state.cashPiles[0];
    } else if (
      (state.ambientVillagers ?? []).some(
        (v) =>
          v.status === 'waiting' &&
          v.request &&
          getInventoryCount(state, v.request.resourceId) >= v.request.amount
      )
    ) {
      guideTarget = getSellPadPosition();
    } else {
      const affordableSite = activeSites.find((s) => {
        const matsOk = s.requiredMaterials.every(
          (m) =>
            (s.paidMaterials[m.resourceId] ?? 0) +
              getInventoryCount(state, m.resourceId) >=
            m.amount
        );
        return matsOk && s.paidGold + state.gold >= s.requiredGold;
      });
      if (affordableSite) {
        guideTarget = getConstructionSiteCenter(affordableSite);
      } else {
        const openNode = state.resourceNodes.find(
          (n) => !n.depleted && isZoneUnlocked(state, n.zoneId)
        );
        if (openNode) guideTarget = openNode;
      }
    }
    if (guideTarget) {
      const gdx = guideTarget.x * WORLD_SCALE - px;
      const gdz = guideTarget.y * WORLD_SCALE - pz;
      const gdist = Math.hypot(gdx, gdz);
      this.guideArrow.visible = gdist > 1.2;
      this.guideArrow.position.set(
        px,
        0.26 + Math.sin(this.animTime * 4) * 0.05,
        pz
      );
      this.guideArrow.rotation.y = Math.atan2(gdx, gdz);
    } else {
      this.guideArrow.visible = false;
    }

    // Floor Cash Piles
    const cashList = state.cashPiles ?? [];
    const cashIds = new Set(cashList.map((c) => c.id));
    for (const [id, m] of this.cashMeshes) {
      if (!cashIds.has(id)) {
        this.scene.remove(m);
        this.cashMeshes.delete(id);
      }
    }
    for (const c of cashList) {
      let m = this.cashMeshes.get(c.id);
      if (!m) {
        m = createCashBundle3D();
        this.scene.add(m);
        this.cashMeshes.set(c.id, m);
      }
      m.position.set(c.x * WORLD_SCALE, 0, c.y * WORLD_SCALE);
      const tall = Math.min(2.2, 0.8 + c.amount / 35);
      m.scale.set(1, tall, 1);
    }

    // Flying Parabolic Arc Items
    const flyList = state.flyingItems ?? [];
    const flyIds = new Set(flyList.map((f) => f.id));
    for (const [id, m] of this.flyingMeshes) {
      if (!flyIds.has(id)) {
        this.scene.remove(m);
        this.flyingMeshes.delete(id);
      }
    }
    for (const f of flyList) {
      let m = this.flyingMeshes.get(f.id);
      if (!m) {
        m = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.14, 0.18),
          new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.5 })
        );
        this.scene.add(m);
        this.flyingMeshes.set(f.id, m);
      }
      const t = Math.max(0, Math.min(1, f.progress));
      const fx = THREE.MathUtils.lerp(f.fromX * WORLD_SCALE, f.toX * WORLD_SCALE, t);
      const fz = THREE.MathUtils.lerp(f.fromY * WORLD_SCALE, f.toY * WORLD_SCALE, t);
      const fy = 0.38 + Math.sin(t * Math.PI) * 1.35;
      m.position.set(fx, fy, fz);
      m.rotation.y += dt * 7;
    }

    // Projectiles
    const prjIds = new Set(state.projectiles.map((p) => p.id));
    for (const [id, mesh] of this.projectileMeshes) {
      if (!prjIds.has(id)) {
        this.scene.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }
    for (const prj of state.projectiles) {
      let mesh = this.projectileMeshes.get(prj.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          new THREE.MeshBasicMaterial({ color: prj.color })
        );
        this.scene.add(mesh);
        this.projectileMeshes.set(prj.id, mesh);
      }
      mesh.position.set(prj.x * WORLD_SCALE, 0.75, prj.y * WORLD_SCALE);
    }

    // Floating Texts
    const ftIds = new Set(state.floatingTexts.map((f) => f.id));
    for (const [id, sp] of this.floatingSprites) {
      if (!ftIds.has(id)) {
        this.scene.remove(sp);
        this.floatingSprites.delete(id);
      }
    }
    for (const ft of state.floatingTexts) {
      let sp = this.floatingSprites.get(ft.id);
      if (!sp) {
        sp = createBadgeSprite(ft.text, ft.color, 'transparent');
        this.scene.add(sp);
        this.floatingSprites.set(ft.id, sp);
      }
      const rise = (1 - ft.ttl / Math.max(0.1, ft.maxTtl)) * 0.9;
      sp.position.set(ft.x * WORLD_SCALE, 1.35 + rise, ft.y * WORLD_SCALE);
      (sp.material as THREE.SpriteMaterial).opacity = Math.max(
        0,
        Math.min(1, ft.ttl / ft.maxTtl)
      );
    }

    // Hover placement preview
    if (
      hover.mouseWorldX !== null &&
      hover.mouseWorldY !== null &&
      (hover.toolMode === 'build' || hover.toolMode === 'till')
    ) {
      const tx = Math.floor(hover.mouseWorldX / TILE_SIZE);
      const ty = Math.floor(hover.mouseWorldY / TILE_SIZE);
      const cfg =
        hover.toolMode === 'build' ? BUILDING_MAP[hover.selectedBuildingId] : null;
      const wt = cfg?.widthTiles ?? 1;
      const ht = cfg?.heightTiles ?? 1;
      const check = isTileAreaFree(state, tx, ty, wt, ht);
      this.hoverPreviewMesh.visible = true;
      this.hoverPreviewMesh.scale.set(wt * 0.96, 1, ht * 0.96);
      this.hoverPreviewMesh.position.set(tx + wt / 2, 0.14, ty + ht / 2);
      (this.hoverPreviewMesh.material as THREE.MeshBasicMaterial).color.set(
        check.ok ? '#22c55e' : '#ef4444'
      );
    } else {
      this.hoverPreviewMesh.visible = false;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
