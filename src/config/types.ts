export interface SpriteSpec {
  icon: string;
  color: string;
  accentColor?: string;
  spriteUrl?: string;
  modelUrl?: string;
  modelScale?: number;
  modelStyle?: string;
}

export interface ResourceStack {
  resourceId: string;
  amount: number;
}

export type ResourceCategory =
  | 'material'
  | 'crop'
  | 'livestock_product'
  | 'hunt_drop';

export interface ResourceConfig {
  id: string;
  name: string;
  category: ResourceCategory;
  baseValue: number;
  isFeed?: boolean;
  description: string;
  sprite: SpriteSpec;
}

export interface CropConfig {
  id: string;
  name: string;
  harvestResourceId: string;
  harvestAmount: number;
  seedCost: number;
  growthTimeSec: number;
  unlockStage: number;
  isLivestockFeed: boolean;
  description: string;
  sprite: SpriteSpec;
}

export interface LivestockConfig {
  id: string;
  name: string;
  requiredBuildingId: string;
  buyCost: number;
  maxHp: number;
  feedResourceIds: string[];
  hungerDecayPerSec: number;
  feedRestoreAmount: number;
  productionIntervalSec: number;
  primaryProduct: ResourceStack;
  bonusProduct?: {
    resourceId: string;
    amount: number;
    chance: number;
  };
  processedOutput?: {
    inputResourceId: string;
    outputResourceId: string;
    ratio: number;
  };
  unlockStage: number;
  threatValue: number;
  description: string;
  sprite: SpriteSpec;
}

export type WorkerAIBehavior =
  | 'farmer'
  | 'rancher'
  | 'gatherer'
  | 'guard'
  | 'artisan';

export interface WorkerGearTier {
  tier: number;
  name: string;
  upgradeCostGold: number;
  upgradeCostMaterials: ResourceStack[];
  speedMultiplier: number;
  efficiencyMultiplier: number;
  damageMultiplier: number;
}

export interface WorkerConfig {
  id: string;
  name: string;
  aiBehavior: WorkerAIBehavior;
  hireCost: number;
  wagePerCycle: number;
  baseMoveSpeed: number;
  baseWorkPower: number;
  baseAttackDamage: number;
  attackRange: number;
  attackCooldownSec: number;
  maxHp: number;
  unlockStage: number;
  gatherResourceIds?: string[];
  gearTiers: WorkerGearTier[];
  description: string;
  sprite: SpriteSpec;
}

export type BuildingCategory =
  | 'storage'
  | 'civic'
  | 'livestock'
  | 'defense'
  | 'utility';

export interface BuildingConfig {
  id: string;
  name: string;
  category: BuildingCategory;
  widthTiles: number;
  heightTiles: number;
  costGold: number;
  costMaterials: ResourceStack[];
  maxHp: number;
  armor: number;
  repairCostRatio: number;
  upgradeCostMult: number;
  maxLevel: number;
  infiniteUpgrade?: boolean;
  unlockStage: number;
  threatValue: number;
  description: string;
  housingCapacity?: number;
  allowedLivestockIds?: string[];
  storageBonus?: number;
  workerCapBonus?: number;
  sprinklerRadiusPx?: number;
  turretStats?: {
    rangePx: number;
    damage: number;
    fireIntervalSec: number;
    projectileColor: string;
  };
  processorStats?: {
    intervalSec: number;
    inputResourceIds: string[];
    outputResourceId: string;
  };
  sprite: SpriteSpec;
}

export type EnemyTargetPriority =
  | 'livestock'
  | 'crops'
  | 'buildings'
  | 'walls'
  | 'workers'
  | 'player';

export interface EnemyDropConfig {
  resourceId: string;
  minAmount: number;
  maxAmount: number;
  chance: number;
}

export interface EnemyConfig {
  id: string;
  name: string;
  maxHp: number;
  moveSpeed: number;
  attackDamage: number;
  attackCooldownSec: number;
  attackRangePx: number;
  structureDamageMultiplier: number;
  targetPriorities: EnemyTargetPriority[];
  preferredLivestockIds?: string[];
  drops: EnemyDropConfig[];
  bountyGold: number;
  bountyRep: number;
  isRaidBoss?: boolean;
  description: string;
  sprite: SpriteSpec;
}

export interface StageConfig {
  stage: number;
  name: string;
  description: string;
  requiredGold: number;
  requiredReputation: number;
  requiredMaterials: ResourceStack[];
  requiredWallCount?: number;
  requiredWallLevel?: number;
  requiredTowerCount?: number;
  requiredTowerLevel?: number;
  playerDamageBonus: number;
  playerGatherSpeedMult: number;
  baseStorageBonus: number;
  baseWorkerCapBonus: number;
  wallHpMultiplier: number;
  raidTriggerThreat: number;
  raidWaveComposition: { enemyId: string; count: number }[];
  unlocksSummary: string[];
}

export interface MapZoneNodePool {
  resourceId: string;
  count: number;
  respawnSec: number;
  gatherAmount: number;
  icon: string;
  color: string;
}

export interface MapZoneConfig {
  id: string;
  name: string;
  ring?: 'core' | 'inner' | 'outer';
  gridX: number;
  gridY: number;
  unlockedByDefault: boolean;
  requiredStage: number;
  unlockCostGold: number;
  unlockCostMaterials: ResourceStack[];
  allowBuilding: boolean;
  groundColor: string;
  gridTint: string;
  tradeRewardBonus?: number;
  resourceNodes: MapZoneNodePool[];
  wildlifePool: { enemyId: string; maxActive: number; spawnIntervalSec: number }[];
  description: string;
  sprite: SpriteSpec;
}

export interface ConstructionSiteConfig {
  id: string;
  label: string;
  kind?: 'building' | 'worker';
  workerConfigId?: string;
  zoneId: string;
  offsetTileX: number;
  offsetTileY: number;
  buildingConfigId: string;
  unlockStage: number;
  requiresCoreComplete?: boolean;
  requiresWallExpand?: boolean;
  overrideGold?: number;
  overrideMaterials?: ResourceStack[];
}
