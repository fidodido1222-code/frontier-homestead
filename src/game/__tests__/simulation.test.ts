import { describe, expect, it } from 'vitest';
import {
  BUILDING_MAP,
  CONSTRUCTION_SITES,
  CROPS,
  CROP_MAP,
  ENEMIES,
  ENEMY_MAP,
  LIVESTOCK,
  LIVESTOCK_MAP,
  MAP_ZONES,
  RESOURCE_MAP,
  STAGES,
  STAGE_MAP,
  TILE_SIZE,
  WORKERS,
  WORKER_MAP,
} from '../../config';
import {
  advanceStage,
  BOSS_MIN_COOLDOWN_SEC,
  buyLivestock,
  collectLivestock,
  feedLivestock,
  fulfillOrder,
  getBuildingUpgradeCost,
  getStageDefenseProgress,
  harvestPlot,
  hireWorker,
  placeBuilding,
  plantCrop,
  RAID_PEACE_COOLDOWN_SEC,
  repairBuilding,
  spawnRaidWave,
  tillPlot,
  triggerBossRaid,
  triggerTestRaid,
  unlockZone,
  upgradeBuilding,
  waterPlot,
} from '../actions';
import {
  addInventory,
  computeDerivedStats,
  createInitialState,
  generateVillagerOrder,
  getBuildingCenter,
  getCollectableResourceIds,
  getConstructionSiteCenter,
  getInteractivePadCenter,
  getPlotCenter,
  getSellPadPosition,
  getTownWallBoundsTiles,
  getWallConnectionMask,
  getZoneBounds,
  isTileInsideTownWalls,
  spawnVisitingCustomer,
  WALL_MASK_E,
  WALL_MASK_N,
  WALL_MASK_S,
  WALL_MASK_W,
} from '../state';
import { exportSaveJson, importSaveJson } from '../storage';
import { tickGameState } from '../systems';

const IDLE_INPUT = { up: false, down: false, left: false, right: false };

describe('Config-driven integrity', () => {
  it('all config cross-references resolve cleanly', () => {
    for (const c of CROPS) {
      expect(RESOURCE_MAP[c.harvestResourceId]).toBeDefined();
    }
    for (const l of LIVESTOCK) {
      expect(BUILDING_MAP[l.requiredBuildingId]).toBeDefined();
      expect(RESOURCE_MAP[l.primaryProduct.resourceId]).toBeDefined();
      if (l.bonusProduct) {
        expect(RESOURCE_MAP[l.bonusProduct.resourceId]).toBeDefined();
      }
      if (l.processedOutput) {
        expect(RESOURCE_MAP[l.processedOutput.inputResourceId]).toBeDefined();
        expect(RESOURCE_MAP[l.processedOutput.outputResourceId]).toBeDefined();
      }
      for (const feedId of l.feedResourceIds) {
        expect(RESOURCE_MAP[feedId]).toBeDefined();
      }
    }
    for (const w of WORKERS) {
      expect(w.gearTiers.length).toBeGreaterThanOrEqual(1);
    }
    for (const e of ENEMIES) {
      for (const d of e.drops) {
        expect(RESOURCE_MAP[d.resourceId]).toBeDefined();
      }
    }
    for (const s of STAGES) {
      for (const wave of s.raidWaveComposition) {
        expect(ENEMY_MAP[wave.enemyId]).toBeDefined();
      }
    }
    for (const z of MAP_ZONES) {
      for (const rn of z.resourceNodes) {
        expect(RESOURCE_MAP[rn.resourceId]).toBeDefined();
      }
      for (const wp of z.wildlifePool) {
        expect(ENEMY_MAP[wp.enemyId]).toBeDefined();
      }
    }
  });
});

describe('Core gameplay simulation', () => {
  it('completes farming lifecycle: till -> plant -> water -> grow -> harvest', () => {
    const state = createInitialState();
    const coreZone = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const bounds = getZoneBounds(coreZone);
    const tx = bounds.tileX + 12;
    const ty = bounds.tileY + 10;

    expect(tillPlot(state, tx, ty).ok).toBe(true);
    const plot = state.plots.find((p) => p.tileX === tx && p.tileY === ty)!;
    expect(plot).toBeDefined();

    expect(plantCrop(state, plot.id, 'wheat').ok).toBe(true);
    expect(waterPlot(state, plot.id).ok).toBe(true);

    const wheat = CROP_MAP['wheat'];
    const beforeWheat = state.inventory['wheat'];
    // Tick enough seconds to fully grow
    for (let i = 0; i < 160; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }
    expect(plot.growthProgress).toBe(1);
    expect(harvestPlot(state, plot.id).ok).toBe(true);
    expect(state.inventory['wheat']).toBe(beforeWheat + wheat.harvestAmount);
  });

  it('completes livestock lifecycle: build cow barn -> buy cow -> feed -> produce -> collect', () => {
    const state = createInitialState();
    const coreZone = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const bounds = getZoneBounds(coreZone);
    state.gold += 300;
    state.inventory['wood'] += 50;
    state.inventory['stone'] += 30;

    const barnPlace = placeBuilding(
      state,
      'cow_barn',
      bounds.tileX + 9,
      bounds.tileY + 9
    );
    expect(barnPlace.ok).toBe(true);

    expect(buyLivestock(state, 'cow').ok).toBe(true);
    const cow = state.livestock.find((a) => a.configId === 'cow')!;
    expect(cow).toBeDefined();

    cow.hunger = 30;
    expect(feedLivestock(state, cow.id).ok).toBe(true);
    expect(cow.hunger).toBeGreaterThan(80);

    // Tick long enough for productionIntervalSec
    for (let i = 0; i < 250; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }
    expect(cow.readyProducts.length).toBeGreaterThan(0);
    const milkBefore = state.inventory['milk'];
    expect(collectLivestock(state, cow.id).ok).toBe(true);
    expect(state.inventory['milk']).toBeGreaterThan(milkBefore);
  });

  it('worker AI executes tasks automatically (farmer, rancher, gatherer, artisan)', () => {
    const state = createInitialState();
    state.stage = 2; // unlock artisan too
    state.gold = 1000;
    state.inventory['wood'] += 50;
    state.inventory['stone'] += 50;

    // Raise worker cap
    const core = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const cb = getZoneBounds(core);
    expect(placeBuilding(state, 'tavern', cb.tileX + 11, cb.tileY + 2).ok).toBe(
      true
    );

    expect(hireWorker(state, 'farmer').ok).toBe(true);
    expect(hireWorker(state, 'rancher').ok).toBe(true);
    expect(hireWorker(state, 'gatherer').ok).toBe(true);
    expect(hireWorker(state, 'artisan').ok).toBe(true);
    expect(state.workers.length).toBe(4);

    // Prepare a mature crop near farmer & damaged wall near artisan
    const plot = state.plots[0];
    plot.cropId = 'wheat';
    plot.growthProgress = 1;
    const farmer = state.workers.find((w) => w.configId === 'farmer')!;
    const pc = getPlotCenter(plot);
    farmer.x = pc.x;
    farmer.y = pc.y;

    const wall = state.buildings.find((b) => b.configId === 'wood_wall')!;
    wall.hp = 40;
    wall.status = 'damaged';
    const artisan = state.workers.find((w) => w.configId === 'artisan')!;
    const wc = getBuildingCenter(wall);
    artisan.x = wc.x;
    artisan.y = wc.y;

    const wheatBefore = state.inventory['wheat'];
    for (let i = 0; i < 25; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }

    expect(state.inventory['wheat']).toBeGreaterThan(wheatBefore);
    expect(wall.status).toBe('active');
    expect(wall.hp).toBe(wall.maxHp);
  });

  it('handles orders, stage advancement, and adjacent map zone unlocking', () => {
    const state = createInitialState();
    state.gold = 800;
    state.reputation = 20;
    state.inventory['wood'] = 80;
    state.inventory['stone'] = 60;

    // Cannot unlock deep_forest (0,0) at stage 1
    expect(unlockZone(state, 'deep_forest').ok).toBe(false);
    // Can unlock adjacent fertile_meadow (2,1)
    expect(unlockZone(state, 'fertile_meadow').ok).toBe(true);
    expect(state.unlockedZoneIds).toContain('fertile_meadow');

    // Fulfill an order
    const order = state.orders[0];
    for (const req of order.requirements) {
      state.inventory[req.resourceId] = Math.max(
        state.inventory[req.resourceId] ?? 0,
        req.amount + 5
      );
    }
    const goldBefore = state.gold;
    expect(fulfillOrder(state, order.id).ok).toBe(true);
    expect(state.gold).toBeGreaterThan(goldBefore);

    // Cannot advance stage 1 -> 2 until walls & arrow tower meet Stage 2 defense prerequisite
    expect(advanceStage(state).ok).toBe(false);
    const coreZone = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const cb = getZoneBounds(coreZone);
    state.inventory['wood'] = 200;
    state.inventory['stone'] = 200;
    expect(placeBuilding(state, 'watch_tower', cb.tileX + 10, cb.tileY + 10).ok).toBe(true);
    const s1Tower = state.buildings.find((b) => b.configId === 'watch_tower')!;
    expect(upgradeBuilding(state, s1Tower.id).ok).toBe(true);
    const walls = state.buildings.filter((b) => b.configId === 'wood_wall').slice(0, 4);
    for (const w of walls) expect(upgradeBuilding(state, w.id).ok).toBe(true);

    // Advance stage 1 -> 2 once defense prerequisites are satisfied
    expect(advanceStage(state).ok).toBe(true);
    expect(state.stage).toBe(2);
    // Now deep_forest (adjacent to near_forest) can be unlocked
    state.inventory['pelt'] = 10;
    expect(unlockZone(state, 'deep_forest').ok).toBe(true);
  });

  it('triggers test raid, damages/ruins buildings without deleting them, and repairs them', () => {
    const state = createInitialState();
    // First click starts 3s countdown, second spawns wave immediately
    expect(triggerTestRaid(state).ok).toBe(true);
    expect(state.threat.raidWarningTimer).toBe(3);
    expect(triggerTestRaid(state).ok).toBe(true);
    expect(state.threat.raidActive).toBe(true);
    expect(state.enemies.some((e) => e.isRaidEnemy)).toBe(true);

    // Position a raider at a wood_wall and simulate attacks until ruined
    const wall = state.buildings.find((b) => b.configId === 'wood_wall')!;
    const wc = getBuildingCenter(wall);
    const raider = state.enemies.find((e) => e.configId === 'raider')!;
    raider.x = wc.x;
    raider.y = wc.y;
    wall.hp = 15;

    for (let i = 0; i < 20; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }

    // Building stays in buildings array in 'ruined' state
    expect(state.buildings.find((b) => b.id === wall.id)).toBeDefined();
    expect(wall.status).toBe('ruined');
    expect(wall.hp).toBe(0);

    // Repair restores it
    state.gold += 100;
    state.inventory['wood'] += 20;
    expect(repairBuilding(state, wall.id).ok).toBe(true);
    expect(wall.status).toBe('active');
    expect(wall.hp).toBe(wall.maxHp);
  });

  it('exports and imports JSON save cleanly', () => {
    const state = createInitialState();
    state.gold = 777;
    state.reputation = 42;
    const json = exportSaveJson(state);
    const imported = importSaveJson(json);
    expect(imported.ok).toBe(true);
    expect(imported.state?.gold).toBe(777);
    expect(imported.state?.reputation).toBe(42);
    expect(imported.state?.buildings.length).toBe(state.buildings.length);

    void TILE_SIZE;
    void WORKER_MAP;
    void LIVESTOCK_MAP;
  });

  it('supports analog joystick movement rotated by 3D camera yaw and ambient villagers strolling', () => {
    const state = createInitialState();
    expect(state.ambientVillagers.length).toBeGreaterThanOrEqual(3);

    const startX = state.player.x;
    const startY = state.player.y;

    // Move right (moveX = 1) with camera rotated +90 deg (yaw = PI/2) -> world -Y
    tickGameState(state, 0.1, {
      up: false,
      down: false,
      left: false,
      right: false,
      moveX: 1,
      moveY: 0,
      cameraYaw: Math.PI / 2,
    });

    expect(Math.abs(state.player.x - startX)).toBeLessThan(0.05);
    expect(state.player.y).toBeLessThan(startY);

    // Tick ambient villagers for several seconds
    for (let i = 0; i < 60; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }
    expect(state.ambientVillagers.every((v) => Number.isFinite(v.x) && Number.isFinite(v.y))).toBe(true);

    // Optional modelUrl field compatibility check on SpriteSpec
    const sampleSpec = {
      ...LIVESTOCK_MAP['chicken'].sprite,
      modelUrl: '/models/chicken.glb',
      modelScale: 1.2,
    };
    expect(sampleSpec.modelUrl).toBe('/models/chicken.glb');
  });

  it('auto-gathers resources when player walks near without clicking', () => {
    const state = createInitialState();
    state.gold = 0; // isolate from auto-build / border unlock spending
    state.constructionSites = [];
    const node = state.resourceNodes.find(
      (n) => n.zoneId === 'core_farm' && n.resourceId === 'wood' && !n.depleted
    )!;
    expect(node).toBeDefined();
    const woodBefore = state.inventory['wood'];

    state.player.x = node.x;
    state.player.y = node.y;
    tickGameState(state, 0.05, IDLE_INPUT);

    expect(node.depleted).toBe(true);
    expect(state.inventory['wood']).toBe(woodBefore + node.gatherAmount);
  });

  it('auto-builds outer walls and arrow towers when player walks onto construction pads', () => {
    const state = createInitialState();
    state.gold = 300;
    state.inventory['wood'] = 40;
    state.inventory['stone'] = 25;

    const towerSite = state.constructionSites.find(
      (s) => s.buildingConfigId === 'watch_tower' && !s.completed
    )!;
    expect(towerSite).toBeDefined();
    const center = getConstructionSiteCenter(towerSite);
    const buildingsBefore = state.buildings.length;

    state.player.x = center.x;
    state.player.y = center.y;
    // Tick until all wood, stone & gold stream in
    for (let i = 0; i < 80; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }

    expect(towerSite.completed).toBe(true);
    expect(state.buildings.length).toBeGreaterThanOrEqual(buildingsBefore + 1);
    expect(
      state.buildings.some(
        (b) =>
          b.configId === 'watch_tower' &&
          b.tileX === towerSite.tileX &&
          b.tileY === towerSite.tileY
      )
    ).toBe(true);
  });

  it('auto-attacks nearby enemies without clicking', () => {
    const state = createInitialState();
    state.enemies.push({
      id: 'auto_combat_wolf',
      configId: 'rabbit',
      zoneId: 'core_farm',
      x: state.player.x + 25,
      y: state.player.y,
      hp: 35,
      maxHp: 35,
      attackCooldown: 5,
      isRaidEnemy: false,
      targetLabel: '測試',
    });

    tickGameState(state, 0.05, IDLE_INPUT);
    const enemy = state.enemies.find((e) => e.id === 'auto_combat_wolf');
    expect(!enemy || enemy.hp < 35).toBe(true);
  });

  it('auto-delivers resources to waiting villagers and spawns new customers continuously', () => {
    const state = createInitialState();
    const customer = state.ambientVillagers.find(
      (v) => v.status === 'waiting' && v.request !== null
    )!;
    expect(customer).toBeDefined();
    const req = customer.request!;
    state.inventory[req.resourceId] = req.amount + 2;
    const goldBefore = state.gold;

    // Walk player near waiting customer
    state.player.x = customer.x;
    state.player.y = customer.y;
    tickGameState(state, 0.05, IDLE_INPUT);

    expect(state.gold).toBeGreaterThan(goldBefore);
    expect(customer.status).toBe('leaving');

    // Tick enough time for customer to exit and a new customer to arrive
    for (let i = 0; i < 120; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }
    expect(state.ambientVillagers.some((v) => v.request !== null)).toBe(true);
  });

  it('serves customers from SELL pad, spawns floor cash piles, and vacuums cash when walked over', () => {
    const state = createInitialState();
    const customer = state.ambientVillagers.find(
      (v) => v.status === 'waiting' && v.request !== null
    )!;
    // Isolate a single waiting customer for exact gold math check
    for (const v of state.ambientVillagers) {
      if (v.id !== customer.id) v.request = null;
    }
    const req = customer.request!;
    state.inventory[req.resourceId] = req.amount + 5;

    const sellPad = getSellPadPosition();
    state.player.x = sellPad.x;
    state.player.y = sellPad.y;
    const goldBefore = state.gold;

    tickGameState(state, 0.1, IDLE_INPUT);
    expect(state.gold).toBeGreaterThan(goldBefore);
    expect(state.cashPiles.length).toBeGreaterThanOrEqual(1);

    const cashPile = state.cashPiles[0];
    const cashAmt = cashPile.amount;
    const goldAfterSale = state.gold;

    // Walk over the cash pile to vacuum it
    state.player.x = cashPile.x;
    state.player.y = cashPile.y;
    tickGameState(state, 0.05, IDLE_INPUT);

    expect(state.gold).toBe(goldAfterSale + cashAmt);
    expect(state.cashPiles.length).toBe(0);
  });

  it('hires a worker automatically when stepping onto a walk-to-hire pad', () => {
    const state = createInitialState();
    state.gold = 300;
    const hireSite = state.constructionSites.find(
      (s) => s.kind === 'worker' && s.workerConfigId === 'farmer'
    )!;
    expect(hireSite).toBeDefined();
    const hc = getConstructionSiteCenter(hireSite);
    const workersBefore = state.workers.length;

    state.player.x = hc.x;
    state.player.y = hc.y;
    for (let i = 0; i < 30; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }

    expect(hireSite.completed).toBe(true);
    expect(state.workers.length).toBe(workersBefore + 1);
    expect(state.workers.some((w) => w.configId === 'farmer')).toBe(true);
  });

  it('packing_machine processes raw produce into cheese and spawns bonus cash piles', () => {
    const state = createInitialState();
    const core = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const cb = getZoneBounds(core);
    state.gold = 200;
    state.inventory['wood'] = 30;
    state.inventory['stone'] = 20;
    state.inventory['wheat'] = 10;

    expect(placeBuilding(state, 'packing_machine', cb.tileX + 7, cb.tileY + 6).ok).toBe(
      true
    );
    const cheeseBefore = state.inventory['cheese'];
    const cashBefore = state.cashPiles.length;

    for (let i = 0; i < 70; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }

    expect(state.inventory['cheese']).toBeGreaterThan(cheeseBefore);
    expect(state.cashPiles.length).toBeGreaterThan(cashBefore);
  });

  it('expands world to 25 zones and non-patrolling worker professions with abundant resource nodes', () => {
    const state = createInitialState();
    expect(MAP_ZONES.length).toBe(25);
    expect(WORKERS.length).toBeGreaterThanOrEqual(5);
    expect(WORKERS.some((w) => w.aiBehavior === 'guard')).toBe(false);
    expect(state.resourceNodes.length).toBeGreaterThanOrEqual(45);
  });

  it('warns missing resources when approaching locked border, then auto-unlocks once affordable and tracks recent gains', () => {
    const state = createInitialState();
    const meadow = MAP_ZONES.find((z) => z.id === 'fertile_meadow')!;
    const mb = getZoneBounds(meadow);

    // Shortage case: not enough gold -> borderPrompt reminds what is missing
    state.gold = 30;
    state.inventory['wood'] = 4;
    state.player.x = mb.x - 10; // right along core_farm / fertile_meadow border
    state.player.y = mb.y + mb.height * 0.5;
    tickGameState(state, 0.1, IDLE_INPUT);

    expect(state.unlockedZoneIds).not.toContain('fertile_meadow');
    expect(state.borderPrompt).not.toBeNull();
    expect(state.borderPrompt?.zoneId).toBe('fertile_meadow');
    expect(state.borderPrompt?.missingText).toContain('金幣缺');
    expect(state.borderPrompt?.missingText).toContain('木材缺');

    // Affordable case: auto-unlocks without any click!
    state.gold = 200;
    state.inventory['wood'] = 30;
    tickGameState(state, 0.1, IDLE_INPUT);

    expect(state.unlockedZoneIds).toContain('fertile_meadow');
    expect(state.borderPrompt).toBeNull();

    // Recent resource gain tracking on auto-gather
    const node = state.resourceNodes.find(
      (n) => !n.depleted && n.zoneId === 'core_farm'
    )!;
    state.player.x = node.x;
    state.player.y = node.y;
    state.player.gatherCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.recentResourceGains[node.resourceId]?.amount).toBeGreaterThan(0);
  });

  it('allows unlimited resource carrying without storage cap rejection', () => {
    const state = createInitialState();
    const before = state.inventory['wood'];
    const added = addInventory(state, 'wood', 1500);
    expect(added).toBe(1500);
    expect(state.inventory['wood']).toBe(before + 1500);
  });

  it('populates dense edge-to-edge resource nodes across maps', () => {
    const state = createInitialState();
    const nearForestNodes = state.resourceNodes.filter(
      (n) => n.zoneId === 'near_forest'
    );
    expect(nearForestNodes.length).toBeGreaterThanOrEqual(50);
    expect(state.resourceNodes.length).toBeGreaterThanOrEqual(75);
  });

  it('player loses HP when attacked, respawns at village halving all resources on 0 HP, and passively regenerates HP', () => {
    const state = createInitialState();
    state.inventory['wood'] = 41;
    state.inventory['stone'] = 18;
    state.inventory['wheat'] = 9;

    // Place a strong wolf right next to player with low HP
    state.player.hp = 15;
    state.player.attackCooldown = 5; // prevent player counter-killing before enemy swings
    state.enemies.push({
      id: 'lethal_wolf',
      configId: 'wolf',
      zoneId: 'core_farm',
      x: state.player.x + 15,
      y: state.player.y,
      hp: 140,
      maxHp: 140,
      attackCooldown: 0,
      isRaidEnemy: false,
      targetLabel: '追擊',
    });

    tickGameState(state, 0.05, IDLE_INPUT);

    // Respawned at village with full HP and all resources halved (Math.floor)
    expect(state.player.hp).toBe(state.player.maxHp);
    expect(state.inventory['wood']).toBe(20);
    expect(state.inventory['stone']).toBe(9);
    expect(state.inventory['wheat']).toBe(4);

    // Passive HP regeneration works even while enemies remain on map
    state.player.hp = 80;
    state.player.regenDelayTimer = 0;
    // Move wolf far away so it doesn't hit during regen check
    const wolf = state.enemies.find((e) => e.id === 'lethal_wolf')!;
    wolf.x = 40;
    wolf.y = 40;
    for (let i = 0; i < 30; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }
    expect(state.player.hp).toBeGreaterThan(85);
  });

  it('reliably produces and auto-collects eggs and milk near coops and barns with auto-grazing', () => {
    const state = createInitialState();
    const coop = state.buildings.find((b) => b.configId === 'chicken_coop')!;
    const cc = getBuildingCenter(coop);

    // Starter chicken starts with 1 egg ready; walking near the coop auto-collects it
    const eggBefore = state.inventory['egg'];
    state.player.x = cc.x - 85; // within 105px pen radius
    state.player.y = cc.y;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.inventory['egg']).toBeGreaterThan(eggBefore);

    // Building a cow_barn auto-spawns a cow that produces milk & auto-grazes when hungry
    const core = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const cb = getZoneBounds(core);
    state.gold = 500;
    state.inventory['wood'] = 40;
    state.inventory['stone'] = 30;
    state.inventory['pasture_grass'] = 10;
    expect(placeBuilding(state, 'cow_barn', cb.tileX + 9, cb.tileY + 9).ok).toBe(true);

    const cow = state.livestock.find((a) => a.configId === 'cow')!;
    expect(cow).toBeDefined();
    cow.hunger = 15; // trigger auto-graze
    const grassBefore = state.inventory['pasture_grass'];

    // Move player away while cow auto-grazes and produces milk
    state.player.x = cb.x + 7.5 * TILE_SIZE;
    state.player.y = cb.y + 8.8 * TILE_SIZE;
    for (let i = 0; i < 180; i++) {
      tickGameState(state, 0.1, IDLE_INPUT);
    }
    expect(state.inventory['pasture_grass']).toBeLessThan(grassBefore);
    expect(cow.readyProducts.some((p) => p.resourceId === 'milk')).toBe(true);

    // Walk near the cow barn to auto-collect milk
    const barn = state.buildings.find((b) => b.configId === 'cow_barn')!;
    const bc = getBuildingCenter(barn);
    const milkBefore = state.inventory['milk'];
    state.player.x = bc.x;
    state.player.y = bc.y;
    state.player.interactCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.inventory['milk']).toBeGreaterThan(milkBefore);
  });

  it('triggers stage, building, worker gear, and livestock purchases when stepping onto floor pads', () => {
    const state = createInitialState();

    // Missing resources reminder on stage pad when poor
    state.gold = 10;
    const stagePad = state.interactivePads.find((p) => p.kind === 'stage_upgrade')!;
    const sc = getInteractivePadCenter(stagePad);
    state.player.x = sc.x;
    state.player.y = sc.y;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.stage).toBe(1);
    expect(state.borderPrompt?.zoneId).toBe(stagePad.id);

    // Satisfy Stage 2 defense prerequisite (4 Lv.2 walls + 1 Lv.2 tower), then step on stage pad
    state.gold = 800;
    state.reputation = 25;
    state.inventory['wood'] = 200;
    state.inventory['stone'] = 150;
    const coreZone22 = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const cb22 = getZoneBounds(coreZone22);
    expect(placeBuilding(state, 'watch_tower', cb22.tileX + 10, cb22.tileY + 10).ok).toBe(true);
    const tw22 = state.buildings.find((b) => b.configId === 'watch_tower')!;
    expect(upgradeBuilding(state, tw22.id).ok).toBe(true);
    for (const w of state.buildings.filter((b) => b.configId === 'wood_wall').slice(0, 4)) {
      expect(upgradeBuilding(state, w.id).ok).toBe(true);
    }
    state.padCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.stage).toBe(2);

    // Building upgrade pad
    const bldPad = state.interactivePads.find((p) => p.kind === 'building_upgrade')!;
    const bc = getInteractivePadCenter(bldPad);
    state.player.x = bc.x;
    state.player.y = bc.y;
    state.padCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.buildings.some((b) => b.level >= 2)).toBe(true);

    // Worker gear upgrade pad
    expect(hireWorker(state, 'farmer').ok).toBe(true);
    const wrkPad = state.interactivePads.find((p) => p.kind === 'worker_gear_upgrade')!;
    const wc = getInteractivePadCenter(wrkPad);
    state.player.x = wc.x;
    state.player.y = wc.y;
    state.padCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.workers[0].gearTier).toBe(2);

    // Buy chicken pad
    const chkPad = state.interactivePads.find((p) => p.kind === 'buy_chicken')!;
    const cc = getInteractivePadCenter(chkPad);
    const chickensBefore = state.livestock.filter((a) => a.configId === 'chicken').length;
    state.player.x = cc.x;
    state.player.y = cc.y;
    state.padCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.livestock.filter((a) => a.configId === 'chicken').length).toBe(
      chickensBefore + 1
    );
  });

  it('fulfills orders and quick-sells surplus produce when stepping onto trade floor pads', () => {
    const state = createInitialState();
    const order = state.orders[0];
    for (const req of order.requirements) {
      state.inventory[req.resourceId] = req.amount + 2;
    }
    const orderPad = state.interactivePads.find((p) => p.kind === 'order_trade')!;
    const oc = getInteractivePadCenter(orderPad);
    const goldBefore = state.gold;
    const repBefore = state.reputation;

    state.player.x = oc.x;
    state.player.y = oc.y;
    state.padCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);

    expect(state.gold).toBeGreaterThan(goldBefore);
    expect(state.reputation).toBeGreaterThan(repBefore);

    // Quick sell pad
    state.inventory['cheese'] = 3;
    const sellPad = state.interactivePads.find((p) => p.kind === 'quick_sell')!;
    const spc = getInteractivePadCenter(sellPad);
    const goldBeforeQuick = state.gold;
    state.player.x = spc.x;
    state.player.y = spc.y;
    state.padCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);

    expect(state.gold).toBeGreaterThan(goldBeforeQuick);
    expect(state.inventory['cheese']).toBe(0);
  });

  it('respawns player visibly at village center without camera double-offset and grants temporary invulnerability', () => {
    const state = createInitialState();
    const core = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const cb = getZoneBounds(core);
    const safeX = cb.x + 7.5 * TILE_SIZE;
    const safeY = cb.y + 8.8 * TILE_SIZE;

    // Move player far away from village center
    state.player.x = cb.x + 2 * TILE_SIZE;
    state.player.y = cb.y + 2 * TILE_SIZE;
    state.camera.x = state.player.x;
    state.camera.y = state.player.y;
    state.player.hp = 5;
    state.player.attackCooldown = 5;
    state.player.gatherCooldown = 5;
    state.inventory['wood'] = 21;

    state.enemies.push({
      id: 'far_wolf',
      configId: 'wolf',
      zoneId: 'core_farm',
      x: state.player.x + 12,
      y: state.player.y,
      hp: 150,
      maxHp: 150,
      attackCooldown: 0,
      isRaidEnemy: false,
      targetLabel: '追擊',
    });

    const prevPx = state.player.x;
    const prevPy = state.player.y;
    tickGameState(state, 0.05, IDLE_INPUT);

    // Mirror App.tsx teleport-aware camera follow rule (must never double-offset)
    const dx = state.player.x - prevPx;
    const dy = state.player.y - prevPy;
    if (Math.hypot(dx, dy) > 80) {
      state.camera.x = state.player.x;
      state.camera.y = state.player.y;
    } else if (dx !== 0 || dy !== 0) {
      state.camera.x += dx;
      state.camera.y += dy;
    }

    expect(state.player.hp).toBe(state.player.maxHp);
    expect(state.player.x).toBe(safeX);
    expect(state.player.y).toBe(safeY);
    expect(state.camera.x).toBe(safeX);
    expect(state.camera.y).toBe(safeY);
    expect(state.player.invulnTimer).toBeGreaterThan(0);
    expect(state.inventory['wood']).toBe(10);

    // Enemy hitting immediately during invuln window cannot drain HP
    state.enemies.push({
      id: 'spawn_camper',
      configId: 'wolf',
      zoneId: 'core_farm',
      x: safeX + 10,
      y: safeY,
      hp: 150,
      maxHp: 150,
      attackCooldown: 0,
      isRaidEnemy: false,
      targetLabel: '埋伏',
    });
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.player.hp).toBe(state.player.maxHp);
  });

  it('computes 4-way N/E/S/W wall connection bitmasks for walls and towers and disconnects ruined neighbors', () => {
    const state = createInitialState();
    const core = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const cb = getZoneBounds(core);

    // NW corner wall connects both East (2,0) and South (1,1)
    const nwCorner = state.buildings.find(
      (b) => b.configId === 'wood_wall' && b.tileX === cb.tileX + 1 && b.tileY === cb.tileY
    )!;
    expect(nwCorner).toBeDefined();
    expect(getWallConnectionMask(state.buildings, nwCorner)).toBe(WALL_MASK_E | WALL_MASK_S);

    // Straight vertical span (1,2) connects North (1,1) and South (1,3)
    const midWall = state.buildings.find(
      (b) => b.configId === 'wood_wall' && b.tileX === cb.tileX + 1 && b.tileY === cb.tileY + 2
    )!;
    expect(getWallConnectionMask(state.buildings, midWall)).toBe(WALL_MASK_N | WALL_MASK_S);

    // Placing an adjacent watch_tower at (2,2) connects East side of (1,2) too
    state.gold = 500;
    state.inventory['wood'] = 50;
    state.inventory['stone'] = 50;
    expect(placeBuilding(state, 'watch_tower', cb.tileX + 2, cb.tileY + 2).ok).toBe(true);
    expect(getWallConnectionMask(state.buildings, midWall)).toBe(
      WALL_MASK_N | WALL_MASK_E | WALL_MASK_S
    );

    // Ruining neighbor (1,1) disconnects North side of (1,2)
    const northNeighbor = state.buildings.find(
      (b) => b.configId === 'wood_wall' && b.tileX === cb.tileX + 1 && b.tileY === cb.tileY + 1
    )!;
    northNeighbor.status = 'ruined';
    northNeighbor.hp = 0;
    expect(getWallConnectionMask(state.buildings, midWall)).toBe(WALL_MASK_E | WALL_MASK_S);
    expect(getWallConnectionMask(state.buildings, northNeighbor)).toBe(0);
    void WALL_MASK_W;
  });

  it('visiting customers and villager orders never request uncollectable resources like corn and sanitize legacy saves', () => {
    const state = createInitialState();
    state.stage = 4; // even in late game, unplanted/unowned crops must not appear
    const collectable = getCollectableResourceIds(state);
    expect(collectable).not.toContain('corn');
    expect(collectable).not.toContain('pumpkin');
    expect(collectable).not.toContain('ore');
    expect(collectable).not.toContain('milk');
    expect(collectable).not.toContain('cheese');

    for (let i = 0; i < 30; i++) {
      const cust = spawnVisitingCustomer(state, i % 4, true);
      expect(cust.request).not.toBeNull();
      expect(collectable).toContain(cust.request!.resourceId);
      expect(cust.request!.resourceId).not.toBe('corn');

      const order = generateVillagerOrder(state);
      for (const req of order.requirements) {
        expect(collectable).toContain(req.resourceId);
        expect(req.resourceId).not.toBe('corn');
      }
    }

    // Legacy save with 'corn' shopper and 'guard' worker gets sanitized automatically
    state.ambientVillagers[0].request = { resourceId: 'corn', amount: 3 };
    state.workers.push({
      id: 'legacy_guard',
      configId: 'guard',
      name: '舊守衛',
      hp: 100,
      maxHp: 100,
      x: state.player.x,
      y: state.player.y,
      patrolIndex: 0,
      actionCooldown: 0,
      targetId: null,
      gearTier: 1,
      morale: 100,
      stateLabel: '巡邏',
    });
    const reimported = importSaveJson(exportSaveJson(state));
    expect(reimported.ok).toBe(true);
    expect(reimported.state!.ambientVillagers[0].request?.resourceId).not.toBe('corn');
    expect(reimported.state!.workers.some((w) => w.configId === 'guard')).toBe(false);
  });

  it('allows infinite upgrading of walls and watch_towers beyond Lv.3 via actions and floor pads', () => {
    const state = createInitialState();
    const core = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const cb = getZoneBounds(core);
    state.gold = 50000;
    state.inventory['wood'] = 5000;
    state.inventory['stone'] = 5000;
    state.inventory['ore'] = 500;

    // Place a watch_tower and reinforce both wall & tower past Lv.3 -> Lv.6
    expect(placeBuilding(state, 'watch_tower', cb.tileX + 10, cb.tileY + 10).ok).toBe(true);
    const tower = state.buildings.find((b) => b.configId === 'watch_tower')!;
    const wall = state.buildings.find((b) => b.configId === 'wood_wall')!;
    const baseWallHp = wall.maxHp;
    const baseTowerHp = tower.maxHp;

    for (let lv = 1; lv < 6; lv++) {
      expect(getBuildingUpgradeCost(wall)).not.toBeNull();
      expect(upgradeBuilding(state, wall.id).ok).toBe(true);
      expect(getBuildingUpgradeCost(tower)).not.toBeNull();
      expect(upgradeBuilding(state, tower.id).ok).toBe(true);
    }

    expect(wall.level).toBe(6);
    expect(wall.maxHp).toBeGreaterThan(baseWallHp * 2);
    expect(tower.level).toBe(6);
    expect(tower.maxHp).toBeGreaterThan(baseTowerHp * 2);

    // Walk onto tower upgrade pad to upgrade tower Lv.6 -> Lv.7 seamlessly
    const towerPad = state.interactivePads.find((p) => p.kind === 'tower_upgrade')!;
    const tpPos = getInteractivePadCenter(towerPad);
    state.player.x = tpPos.x;
    state.player.y = tpPos.y;
    state.padCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(tower.level).toBe(7);

    // Walk onto wall upgrade pad to upgrade lowest-level wall
    const wallPad = state.interactivePads.find((p) => p.kind === 'wall_upgrade')!;
    const wpPos = getInteractivePadCenter(wallPad);
    state.player.x = wpPos.x;
    state.player.y = wpPos.y;
    state.padCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.buildings.filter((b) => b.configId === 'wood_wall' && b.level >= 2).length).toBeGreaterThanOrEqual(2);
  });

  it('player gains combat EXP from defeating enemies and levels up indefinitely with uncapped maxHp growth', () => {
    const state = createInitialState();
    const initialMaxHp = state.player.maxHp;
    expect(state.player.level).toBe(1);

    // Defeat multiple raiders/wolves next to player across many levels (no level cap)
    for (let i = 0; i < 18; i++) {
      state.enemies.push({
        id: `exp_wolf_${i}`,
        configId: 'wolf',
        zoneId: 'core_farm',
        x: state.player.x + 15,
        y: state.player.y,
        hp: 10,
        maxHp: 90,
        attackCooldown: 10,
        isRaidEnemy: true,
        targetLabel: '挑戰',
      });
      state.player.attackCooldown = 0;
      tickGameState(state, 0.05, IDLE_INPUT);
    }

    expect(state.player.kills).toBeGreaterThanOrEqual(18);
    expect(state.player.level).toBeGreaterThanOrEqual(6);
    expect(state.player.maxHp).toBeGreaterThanOrEqual(initialMaxHp + (state.player.level - 1) * 25);
  });

  it('wall and arrow tower upgrades strictly require resources (wood/stone/ore) and fail with gold alone', () => {
    const state = createInitialState();
    const core = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const cb = getZoneBounds(core);
    state.gold = 5000;
    state.inventory['wood'] = 50;
    state.inventory['stone'] = 50;
    expect(placeBuilding(state, 'watch_tower', cb.tileX + 10, cb.tileY + 10).ok).toBe(true);

    const wall = state.buildings.find((b) => b.configId === 'wood_wall')!;
    const tower = state.buildings.find((b) => b.configId === 'watch_tower')!;

    // Zero resources -> even 5000G cannot upgrade walls or towers
    state.inventory['wood'] = 0;
    state.inventory['stone'] = 0;
    state.inventory['ore'] = 0;
    expect(upgradeBuilding(state, wall.id).ok).toBe(false);
    expect(upgradeBuilding(state, tower.id).ok).toBe(false);

    // Give resources -> upgrades consume wood & stone cleanly while leaving gold untouched
    state.inventory['wood'] = 100;
    state.inventory['stone'] = 100;
    const goldBefore = state.gold;
    expect(upgradeBuilding(state, wall.id).ok).toBe(true);
    expect(upgradeBuilding(state, tower.id).ok).toBe(true);
    expect(state.gold).toBe(goldBefore);
    expect(state.inventory['wood']).toBeLessThan(100);
    expect(state.inventory['stone']).toBeLessThan(100);
  });

  it('enforces generous spacing between all interactive floor circles and tight 26px trigger radius', () => {
    const state = createInitialState();
    const pads = state.interactivePads;
    expect(pads.length).toBe(9);

    for (let i = 0; i < pads.length; i++) {
      for (let j = i + 1; j < pads.length; j++) {
        const a = getInteractivePadCenter(pads[i]);
        const b = getInteractivePadCenter(pads[j]);
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        expect(dist).toBeGreaterThanOrEqual(110);
      }
    }

    // Walking past 34px outside quick_sell circle does NOT trigger it accidentally
    state.inventory['egg'] = 4;
    const sellPad = pads.find((p) => p.kind === 'quick_sell')!;
    const sp = getInteractivePadCenter(sellPad);
    const goldBefore = state.gold;
    state.player.x = sp.x + 34;
    state.player.y = sp.y;
    state.padCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.gold).toBe(goldBefore);
    expect(state.inventory['egg']).toBe(4);

    // Stepping inside the circle (8px) triggers it cleanly
    state.player.x = sp.x + 8;
    state.player.y = sp.y;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.gold).toBeGreaterThan(goldBefore);
  });

  it('centers all walls, arrow towers, and construction sites strictly in core_farm and migrates legacy Tier-2 saves back to center', () => {
    const state = createInitialState();
    expect(MAP_ZONES.length).toBe(25);
    expect(MAP_ZONES.filter((z) => z.ring === 'core').length).toBe(1);
    expect(MAP_ZONES.filter((z) => z.ring === 'inner').length).toBe(8);
    expect(MAP_ZONES.filter((z) => z.ring === 'outer').length).toBe(16);

    // ALL construction sites belong exclusively to core_farm (including 6 arrow towers)
    expect(CONSTRUCTION_SITES.every((s) => s.zoneId === 'core_farm')).toBe(true);
    const towerSites = CONSTRUCTION_SITES.filter((s) => s.buildingConfigId === 'watch_tower');
    expect(towerSites.length).toBe(6);

    // Building walls, towers, or supply buildings outside core_farm is rejected
    state.gold = 2000;
    state.inventory['wood'] = 500;
    state.inventory['stone'] = 500;
    expect(unlockZone(state, 'fertile_meadow').ok).toBe(true);
    expect(unlockZone(state, 'west_frontier').ok).toBe(true);
    const fmBounds = getZoneBounds(MAP_ZONES.find((z) => z.id === 'fertile_meadow')!);
    const nfBounds = getZoneBounds(MAP_ZONES.find((z) => z.id === 'near_forest')!);
    const wfBounds = getZoneBounds(MAP_ZONES.find((z) => z.id === 'west_frontier')!);
    expect(state.wallRingTier).toBe(1);
    expect(isTileInsideTownWalls(state, fmBounds.tileX + 5, fmBounds.tileY + 5, 2, 2, false)).toBe(false);
    expect(placeBuilding(state, 'warehouse', fmBounds.tileX + 5, fmBounds.tileY + 5).ok).toBe(false);
    expect(placeBuilding(state, 'wood_wall', nfBounds.tileX + 5, nfBounds.tileY + 5).ok).toBe(false);
    expect(placeBuilding(state, 'watch_tower', wfBounds.tileX + 5, wfBounds.tileY + 5).ok).toBe(false);

    // Building inside core_farm succeeds
    const coreBounds = getZoneBounds(MAP_ZONES.find((z) => z.id === 'core_farm')!);
    expect(placeBuilding(state, 'watch_tower', coreBounds.tileX + 10, coreBounds.tileY + 10).ok).toBe(true);

    // Importing a legacy wallRingTier: 2 save with walls moved out to the 9-block perimeter automatically migrates back to central core_farm!
    const nb = getTownWallBoundsTiles(2);
    const legacy = createInitialState();
    legacy.wallRingTier = 2;
    legacy.buildings = legacy.buildings.filter(
      (b) => b.configId !== 'wood_wall' && b.configId !== 'stone_wall'
    );
    legacy.buildings.push({
      id: 'legacy_outer_wall',
      configId: 'wood_wall',
      tileX: nb.minX,
      tileY: nb.minY,
      level: 3,
      hp: 300,
      maxHp: 300,
      status: 'active',
      fireCooldown: 0,
    });
    for (const s of legacy.constructionSites) {
      if (s.buildingConfigId === 'wood_wall') s.completed = true;
    }

    const migrated = importSaveJson(exportSaveJson(legacy));
    expect(migrated.ok).toBe(true);
    const mState = migrated.state!;
    expect(mState.wallRingTier).toBe(1);
    expect(mState.buildings.some((b) => b.id === 'legacy_outer_wall')).toBe(false);
    const restoredCoreWalls = mState.buildings.filter(
      (b) => b.configId === 'wood_wall' || b.configId === 'stone_wall'
    );
    expect(restoredCoreWalls.length).toBeGreaterThanOrEqual(18);
    expect(restoredCoreWalls.every((b) => b.level === 3)).toBe(true);
    expect(
      restoredCoreWalls.some(
        (b) => b.tileX === coreBounds.tileX + 1 && b.tileY === coreBounds.tileY + 2
      )
    ).toBe(true);
    // Missing core perimeter wall pads are reopened for rebuilding
    expect(
      mState.constructionSites.some(
        (s) => s.configId === 'wall_n_4' && !s.completed
      )
    ).toBe(true);
  });

  it('gates Stage 2/3/4 tech upgrades progressively behind wall & arrow tower level milestones', () => {
    const state = createInitialState();
    const core = MAP_ZONES.find((z) => z.id === 'core_farm')!;
    const cb = getZoneBounds(core);
    state.gold = 5000;
    state.reputation = 200;
    state.inventory['wood'] = 1000;
    state.inventory['stone'] = 1000;
    state.inventory['ore'] = 300;
    state.inventory['pelt'] = 50;

    // Even with infinite gold/materials, Stage 2 is blocked until 4 Lv.2 walls + 1 Lv.2 tower exist
    expect(getStageDefenseProgress(state, STAGE_MAP[2]).satisfied).toBe(false);
    expect(advanceStage(state).ok).toBe(false);

    // Build 2 watch_towers and upgrade 8 walls to Lv.2 (4 first for S2)
    expect(placeBuilding(state, 'watch_tower', cb.tileX + 10, cb.tileY + 10).ok).toBe(true);
    expect(placeBuilding(state, 'watch_tower', cb.tileX + 10, cb.tileY + 12).ok).toBe(true);
    const towers = state.buildings.filter((b) => b.configId === 'watch_tower');
    expect(upgradeBuilding(state, towers[0].id).ok).toBe(true);
    const walls = state.buildings.filter((b) => b.configId === 'wood_wall').slice(0, 8);
    for (let i = 0; i < 4; i++) expect(upgradeBuilding(state, walls[i].id).ok).toBe(true);

    expect(getStageDefenseProgress(state, STAGE_MAP[2]).satisfied).toBe(true);
    expect(advanceStage(state).ok).toBe(true);
    expect(state.stage).toBe(2);

    // Stage 3 blocked until 8 Lv.3 walls + 2 Lv.3 towers
    expect(getStageDefenseProgress(state, STAGE_MAP[3]).satisfied).toBe(false);
    expect(advanceStage(state).ok).toBe(false);

    expect(upgradeBuilding(state, towers[0].id).ok).toBe(true); // Lv.3
    expect(upgradeBuilding(state, towers[1].id).ok).toBe(true); // Lv.2
    expect(upgradeBuilding(state, towers[1].id).ok).toBe(true); // Lv.3
    for (let i = 0; i < 8; i++) {
      while (walls[i].level < 3) expect(upgradeBuilding(state, walls[i].id).ok).toBe(true);
    }
    expect(getStageDefenseProgress(state, STAGE_MAP[3]).satisfied).toBe(true);
    expect(advanceStage(state).ok).toBe(true);
    expect(state.stage).toBe(3);
  });

  it('core_farm is the sole buildable central town while all other 24 zones of the 5x5 world remain open frontiers', () => {
    expect(MAP_ZONES.length).toBe(25);
    const buildableZones = MAP_ZONES.filter((z) => z.allowBuilding);
    expect(buildableZones.map((z) => z.id)).toEqual(['core_farm']);
    const nonCore = MAP_ZONES.filter((z) => z.id !== 'core_farm');
    expect(nonCore.length).toBe(24);
    expect(nonCore.every((z) => !z.allowBuilding)).toBe(true);
  });

  it('triggers escalating Giant Boss Assaults with Boss AoE smash and massive Boss defeat rewards', () => {
    const state = createInitialState();
    const res = triggerBossRaid(state);
    expect(res.ok).toBe(true);
    const boss = state.enemies.find((e) => Boolean(ENEMY_MAP[e.configId]?.isRaidBoss))!;
    expect(boss).toBeDefined();
    expect(state.threat.raidActive).toBe(true);

    // Verify Boss AoE smash damages multiple nearby walls simultaneously
    const wallPair = state.buildings.filter((b) => b.configId === 'wood_wall').slice(0, 2);
    const w0c = getBuildingCenter(wallPair[0]);
    const hp0Before = wallPair[0].hp;
    const hp1Before = wallPair[1].hp;
    boss.x = w0c.x;
    boss.y = w0c.y;
    boss.attackCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(wallPair[0].hp).toBeLessThan(hp0Before);
    expect(wallPair[1].hp).toBeLessThan(hp1Before);

    // Clear escort wolves out of range so hero hits Boss directly at 95px (within 105px reach, outside 68px cash vacuum)
    for (const e of state.enemies) {
      if (e.id !== boss.id) {
        e.x = 50;
        e.y = 50;
      }
    }
    const cashBefore = state.cashPiles.length;
    boss.hp = 5;
    boss.x = state.player.x + 95;
    boss.y = state.player.y;
    state.player.attackCooldown = 0;
    tickGameState(state, 0.05, IDLE_INPUT);

    expect(state.cashPiles.length).toBeGreaterThanOrEqual(cashBefore + 3);
    expect(state.player.level).toBeGreaterThanOrEqual(2);
    expect(state.player.maxHp).toBeGreaterThan(160);
  });

  it('dedicated lumberjack workers harvest wood exclusively and maps provide abundant wood resource nodes', () => {
    const state = createInitialState();
    const lumberCfg = WORKER_MAP['lumberjack'];
    expect(lumberCfg).toBeDefined();
    expect(lumberCfg.gatherResourceIds).toEqual(['wood']);

    const woodNodes = state.resourceNodes.filter((n) => n.resourceId === 'wood');
    expect(woodNodes.length).toBeGreaterThanOrEqual(65);

    state.gold = 300;
    expect(hireWorker(state, 'lumberjack').ok).toBe(true);
    const jack = state.workers.find((w) => w.configId === 'lumberjack')!;
    const targetTree = woodNodes[0];
    jack.x = targetTree.x;
    jack.y = targetTree.y;
    const woodBefore = state.inventory['wood'];
    tickGameState(state, 0.1, IDLE_INPUT);

    expect(state.inventory['wood']).toBeGreaterThan(woodBefore);
    expect(targetTree.depleted).toBe(true);
  });

  it('dedicated stonecutter workers harvest stone exclusively with abundant hire pads, cap, and stone nodes', () => {
    const state = createInitialState();
    const stonecutterCfg = WORKER_MAP['stonecutter'];
    expect(stonecutterCfg).toBeDefined();
    expect(stonecutterCfg.gatherResourceIds).toEqual(['stone']);
    expect(stonecutterCfg.hireCost).toBe(60);

    const minerCfg = WORKER_MAP['miner'];
    expect(minerCfg).toBeDefined();
    expect(minerCfg.hireCost).toBe(70);

    const stoneHirePads = CONSTRUCTION_SITES.filter(
      (s) =>
        s.zoneId === 'core_farm' &&
        s.kind === 'worker' &&
        (s.workerConfigId === 'stonecutter' || s.workerConfigId === 'miner')
    );
    expect(stoneHirePads.length).toBeGreaterThanOrEqual(4);

    expect(state.baseWorkerCap).toBeGreaterThanOrEqual(14);
    const stoneNodes = state.resourceNodes.filter((n) => n.resourceId === 'stone');
    expect(stoneNodes.length).toBeGreaterThanOrEqual(40);

    state.gold = 300;
    expect(hireWorker(state, 'stonecutter').ok).toBe(true);
    const cutter = state.workers.find((w) => w.configId === 'stonecutter')!;
    const targetRock = stoneNodes[0];
    cutter.x = targetRock.x;
    cutter.y = targetRock.y;
    const stoneBefore = state.inventory['stone'];
    tickGameState(state, 0.1, IDLE_INPUT);

    expect(state.inventory['stone']).toBeGreaterThan(stoneBefore);
    expect(targetRock.depleted).toBe(true);
  });

  it('paces automatic Giant Boss raids to every 3rd wave with 6-minute boss cooldown, 3-minute peace cooldown, and capped wealth threat', () => {
    const state = createInitialState();
    state.gold = 30000;
    state.inventory['wood'] = 2000;
    expect(computeDerivedStats(state).threatScore).toBeLessThan(600);

    // Wave 1 & Wave 2: no automatic Giant Boss
    spawnRaidWave(state);
    expect(state.threat.raidWaveNumber).toBe(1);
    expect(state.enemies.some((e) => Boolean(ENEMY_MAP[e.configId]?.isRaidBoss))).toBe(false);
    state.enemies = [];
    tickGameState(state, 0.05, IDLE_INPUT);
    expect(state.threat.raidActive).toBe(false);
    expect(state.threat.raidCooldownTimer).toBeCloseTo(RAID_PEACE_COOLDOWN_SEC, 1);

    // Even when threat >= threshold, peace cooldown blocks automatic raid warnings
    state.threat.nextRaidThreshold = 10;
    state.threat.raidWarningTimer = 0;
    tickGameState(state, 0.1, IDLE_INPUT);
    expect(state.threat.raidWarningTimer).toBe(0);

    // Wave 2: still no automatic Giant Boss
    spawnRaidWave(state);
    expect(state.threat.raidWaveNumber).toBe(2);
    expect(state.enemies.some((e) => Boolean(ENEMY_MAP[e.configId]?.isRaidBoss))).toBe(false);
    state.enemies = [];

    // Wave 3: spawns 1 Giant Boss and starts 360s boss cooldown
    spawnRaidWave(state);
    expect(state.threat.raidWaveNumber).toBe(3);
    expect(state.enemies.some((e) => Boolean(ENEMY_MAP[e.configId]?.isRaidBoss))).toBe(true);
    expect(state.threat.bossCooldownTimer).toBe(BOSS_MIN_COOLDOWN_SEC);

    // Waves 4, 5, and 6 while bossCooldownTimer > 0 do NOT spawn another Boss
    state.enemies = [];
    spawnRaidWave(state); // Wave 4
    spawnRaidWave(state); // Wave 5
    state.enemies = [];
    state.threat.bossCooldownTimer = 120;
    spawnRaidWave(state); // Wave 6 (blocked by cooldown)
    expect(state.threat.raidWaveNumber).toBe(6);
    expect(state.enemies.some((e) => Boolean(ENEMY_MAP[e.configId]?.isRaidBoss))).toBe(false);

    // Once bossCooldownTimer reaches 0, Wave 9 spawns a Boss again
    state.enemies = [];
    spawnRaidWave(state); // Wave 7
    spawnRaidWave(state); // Wave 8
    state.enemies = [];
    state.threat.bossCooldownTimer = 0;
    spawnRaidWave(state); // Wave 9
    expect(state.threat.raidWaveNumber).toBe(9);
    expect(state.enemies.some((e) => Boolean(ENEMY_MAP[e.configId]?.isRaidBoss))).toBe(true);

    // Manual Boss button still spawns on demand regardless of cooldown
    state.enemies = [];
    state.threat.bossCooldownTimer = 300;
    expect(triggerBossRaid(state).ok).toBe(true);
    expect(state.enemies.some((e) => Boolean(ENEMY_MAP[e.configId]?.isRaidBoss))).toBe(true);
  });
});
