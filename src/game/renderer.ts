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
  GameState,
  getBuildingCenter,
  getGuardPatrolWaypoints,
  getPlotCenter,
  getZoneBounds,
  isTileAreaFree,
  isZoneUnlocked,
  ToolMode,
} from './state';

export interface RenderHoverContext {
  mouseWorldX: number | null;
  mouseWorldY: number | null;
  toolMode: ToolMode;
  selectedBuildingId: string;
}

export function screenToWorld(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  state: GameState
): { x: number; y: number } {
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  return {
    x: (sx - rect.width / 2) / state.camera.zoom + state.camera.x,
    y: (sy - rect.height / 2) / state.camera.zoom + state.camera.y,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  hp: number,
  maxHp: number,
  fillColor: string
): void {
  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fillColor;
  ctx.fillRect(x + 1, y + 1, (w - 2) * ratio, Math.max(1, h - 2));
}

export function renderGame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: GameState,
  hover: RenderHoverContext
): void {
  ctx.save();
  ctx.fillStyle = '#0c1018';
  ctx.fillRect(0, 0, width, height);

  // Camera transform
  ctx.translate(width / 2, height / 2);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);

  // 1. Zones & tile grid
  for (const zone of MAP_ZONES) {
    const b = getZoneBounds(zone);
    const unlocked = isZoneUnlocked(state, zone.id);

    ctx.fillStyle = unlocked ? zone.groundColor : '#151922';
    ctx.fillRect(b.x, b.y, b.width, b.height);

    // Subtle tile lines inside unlocked zones
    if (unlocked) {
      ctx.strokeStyle = zone.gridTint;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 0; c <= ZONE_COLS; c++) {
        const lx = b.x + c * TILE_SIZE;
        ctx.moveTo(lx, b.y);
        ctx.lineTo(lx, b.y + b.height);
      }
      for (let r = 0; r <= ZONE_ROWS; r++) {
        const ly = b.y + r * TILE_SIZE;
        ctx.moveTo(b.x, ly);
        ctx.lineTo(b.x + b.width, ly);
      }
      ctx.stroke();
    }

    // Zone border
    ctx.strokeStyle = unlocked ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x, b.y, b.width, b.height);

    // Zone title pill
    ctx.fillStyle = 'rgba(10, 14, 22, 0.72)';
    drawRoundedRect(ctx, b.x + 8, b.y + 8, 170, 24, 6);
    ctx.fill();
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = unlocked ? '#e5e7eb' : '#9ca3af';
    ctx.fillText(`${zone.sprite.icon} ${zone.name}`, b.x + 15, b.y + 20);

    // Fog of war overlay for locked zones
    if (!unlocked) {
      ctx.fillStyle = 'rgba(10, 13, 20, 0.62)';
      ctx.fillRect(b.x, b.y, b.width, b.height);
      ctx.textAlign = 'center';
      ctx.font = '28px system-ui, sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('🔒', b.x + b.width / 2, b.y + b.height / 2 - 18);
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText(zone.name, b.x + b.width / 2, b.y + b.height / 2 + 12);
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(
        `需階段 ${zone.requiredStage} · ${zone.unlockCostGold}G（於右側「地圖」解鎖）`,
        b.x + b.width / 2,
        b.y + b.height / 2 + 34
      );
    }
  }

  // 2. Guard Patrol Path (dashed perimeter route)
  const patrolPts = getGuardPatrolWaypoints(state);
  if (patrolPts.length >= 2) {
    ctx.save();
    ctx.strokeStyle = 'rgba(93, 173, 226, 0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(patrolPts[0].x, patrolPts[0].y);
    for (let i = 1; i < patrolPts.length; i++) {
      ctx.lineTo(patrolPts[i].x, patrolPts[i].y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // 3. Resource nodes
  for (const node of state.resourceNodes) {
    if (!isZoneUnlocked(state, node.zoneId)) continue;
    ctx.save();
    if (node.depleted) {
      ctx.globalAlpha = 0.28;
    }
    ctx.fillStyle = node.color;
    ctx.beginPath();
    ctx.arc(node.x, node.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.font = '16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(node.icon, node.x, node.y + 1);
    ctx.restore();

    if (node.depleted) {
      const ratio = 1 - node.respawnTimer / Math.max(1, node.respawnSec);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        node.x,
        node.y,
        15,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * ratio
      );
      ctx.stroke();
    }
  }

  // 4. Farm plots
  for (const plot of state.plots) {
    const px = plot.tileX * TILE_SIZE + 2;
    const py = plot.tileY * TILE_SIZE + 2;
    const size = TILE_SIZE - 4;
    const center = getPlotCenter(plot);

    ctx.fillStyle =
      plot.status === 'damaged'
        ? '#4a3228'
        : plot.watered
        ? '#4d361d'
        : '#6e4e2a';
    drawRoundedRect(ctx, px, py, size, size, 5);
    ctx.fill();

    ctx.strokeStyle =
      plot.status === 'damaged'
        ? '#e74c3c'
        : plot.watered
        ? '#3498db'
        : '#8d6e63';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (plot.status === 'damaged') {
      ctx.font = '16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('💥', center.x, center.y);
    } else if (plot.cropId) {
      const crop = CROP_MAP[plot.cropId];
      if (crop) {
        const ready = plot.growthProgress >= 1;
        if (ready) {
          ctx.strokeStyle = '#f4d03f';
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 1, py + 1, size - 2, size - 2);
        }
        ctx.font = ready ? '20px system-ui, sans-serif' : '15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const icon =
          plot.growthProgress < 0.35
            ? '🌱'
            : plot.growthProgress < 0.85
            ? '🌿'
            : crop.sprite.icon;
        ctx.fillText(icon, center.x, center.y - 2);

        if (!ready) {
          drawHealthBar(
            ctx,
            px + 4,
            py + size - 6,
            size - 8,
            4,
            plot.growthProgress,
            1,
            plot.watered ? '#38bdf8' : '#a3e635'
          );
        }
      }
    }
  }

  // 5. Buildings
  for (const b of state.buildings) {
    const cfg = BUILDING_MAP[b.configId];
    if (!cfg) continue;
    const x = b.tileX * TILE_SIZE + 2;
    const y = b.tileY * TILE_SIZE + 2;
    const w = cfg.widthTiles * TILE_SIZE - 4;
    const h = cfg.heightTiles * TILE_SIZE - 4;
    const center = getBuildingCenter(b);

    // Range indicator for sprinklers & turrets
    if (b.status !== 'ruined' && (cfg.sprinklerRadiusPx || cfg.turretStats)) {
      const r = cfg.sprinklerRadiusPx
        ? cfg.sprinklerRadiusPx * (1 + (b.level - 1) * 0.2)
        : (cfg.turretStats?.rangePx ?? 0) * (1 + (b.level - 1) * 0.15);
      ctx.save();
      ctx.strokeStyle = cfg.sprinklerRadiusPx
        ? 'rgba(56, 189, 248, 0.22)'
        : 'rgba(250, 204, 21, 0.16)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(center.x, center.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle =
      b.status === 'ruined'
        ? '#262930'
        : b.status === 'damaged'
        ? '#5b4135'
        : cfg.sprite.color;
    drawRoundedRect(ctx, x, y, w, h, 7);
    ctx.fill();

    ctx.strokeStyle =
      b.status === 'ruined'
        ? '#ef4444'
        : b.status === 'damaged'
        ? '#f59e0b'
        : cfg.sprite.accentColor ?? '#ffffff';
    ctx.lineWidth = b.status === 'active' ? 2 : 2.5;
    ctx.stroke();

    // Icon & label
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font =
      cfg.widthTiles >= 2 ? '24px system-ui, sans-serif' : '18px system-ui, sans-serif';
    ctx.fillText(
      b.status === 'ruined' ? '🏚️' : cfg.sprite.icon,
      center.x,
      center.y - (cfg.widthTiles >= 2 ? 4 : 0)
    );

    if (cfg.widthTiles >= 2) {
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(
        `${cfg.name} Lv.${b.level}`,
        center.x,
        y + h - 11
      );
    } else if (b.level > 1) {
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText(`L${b.level}`, x + w - 9, y + 9);
    }

    if (b.status === 'ruined') {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText('🔧需修復', center.x, y + 10);
    } else if (b.hp < b.maxHp) {
      drawHealthBar(
        ctx,
        x + 4,
        y - 7,
        w - 8,
        5,
        b.hp,
        b.maxHp,
        b.status === 'damaged' ? '#f59e0b' : '#22c55e'
      );
    }
  }

  // 6. Livestock
  for (const animal of state.livestock) {
    const cfg = LIVESTOCK_MAP[animal.configId];
    if (!cfg) continue;

    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(animal.x, animal.y + 10, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cfg.sprite.icon, animal.x, animal.y);

    if (animal.readyProducts.length > 0) {
      const prod = RESOURCE_MAP[animal.readyProducts[0].resourceId];
      ctx.fillStyle = '#fef3c7';
      drawRoundedRect(ctx, animal.x + 6, animal.y - 22, 18, 16, 4);
      ctx.fill();
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(prod?.sprite.icon ?? '✨', animal.x + 15, animal.y - 14);
    } else if (animal.hunger < 30) {
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText('💢', animal.x + 12, animal.y - 13);
    }

    if (animal.hp < animal.maxHp) {
      drawHealthBar(ctx, animal.x - 12, animal.y - 16, 24, 4, animal.hp, animal.maxHp, '#4ade80');
    }
  }

  // 7. Workers
  for (const w of state.workers) {
    const cfg = WORKER_MAP[w.configId];
    if (!cfg) continue;

    ctx.fillStyle = cfg.sprite.color;
    ctx.beginPath();
    ctx.arc(w.x, w.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = w.morale < 80 ? '#f59e0b' : '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cfg.sprite.icon, w.x, w.y + 1);

    // Compact action pill
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    drawRoundedRect(ctx, w.x - 28, w.y + 15, 56, 14, 4);
    ctx.fill();
    ctx.font = '9px system-ui, sans-serif';
    ctx.fillStyle = w.morale < 80 ? '#fbbf24' : '#e2e8f0';
    ctx.fillText(w.stateLabel, w.x, w.y + 22);
  }

  // 8. Enemies
  for (const enemy of state.enemies) {
    const cfg = ENEMY_MAP[enemy.configId];
    if (!cfg) continue;
    const radius = cfg.isRaidBoss ? 19 : 14;

    ctx.fillStyle = cfg.isRaidBoss
      ? 'rgba(185, 28, 28, 0.85)'
      : 'rgba(220, 38, 38, 0.45)';
    ctx.beginPath();
    ctx.arc(enemy.x, enemy.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = cfg.isRaidBoss ? '#fde047' : '#f87171';
    ctx.lineWidth = cfg.isRaidBoss ? 2.5 : 1.5;
    ctx.stroke();

    ctx.font = cfg.isRaidBoss ? '22px system-ui, sans-serif' : '17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cfg.sprite.icon, enemy.x, enemy.y + 1);

    drawHealthBar(
      ctx,
      enemy.x - 16,
      enemy.y - radius - 8,
      32,
      4,
      enemy.hp,
      enemy.maxHp,
      '#ef4444'
    );
  }

  // 9. Player
  const p = state.player;
  if (p.attackSwingTimer > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(
      p.x,
      p.y,
      p.attackRange * 0.7,
      p.facingAngle - 0.7,
      p.facingAngle + 0.7
    );
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.font = '18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🧑‍🌾', p.x, p.y + 1);
  if (p.hp < p.maxHp) {
    drawHealthBar(ctx, p.x - 16, p.y - 24, 32, 5, p.hp, p.maxHp, '#38bdf8');
  }

  // 10. Projectiles
  for (const prj of state.projectiles) {
    ctx.fillStyle = prj.color;
    ctx.beginPath();
    ctx.arc(prj.x, prj.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 11. Placement Ghost Preview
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

    ctx.save();
    ctx.fillStyle = check.ok
      ? 'rgba(34, 197, 94, 0.28)'
      : 'rgba(239, 68, 68, 0.32)';
    ctx.strokeStyle = check.ok ? '#4ade80' : '#f87171';
    ctx.lineWidth = 2;
    ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, wt * TILE_SIZE, ht * TILE_SIZE);
    ctx.strokeRect(tx * TILE_SIZE, ty * TILE_SIZE, wt * TILE_SIZE, ht * TILE_SIZE);
    ctx.restore();
  }

  // 12. Floating Texts
  for (const ft of state.floatingTexts) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, ft.ttl / ft.maxTtl));
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }

  ctx.restore();
}
