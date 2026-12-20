import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActionBar } from './components/ActionBar';
import { EventLog } from './components/EventLog';
import { ResourceHud } from './components/ResourceHud';
import { SaveModal } from './components/SaveModal';
import { SidePanel } from './components/SidePanel';
import { TopBar } from './components/TopBar';
import { ENEMY_MAP } from './config';
import {
  ActionResult,
  advanceStage,
  buyLivestock,
  collectAllLivestock,
  feedAllLivestock,
  fulfillOrder,
  handleCanvasClick,
  hireWorker,
  processLivestockGoods,
  refreshOrders,
  repairAllDamaged,
  repairBuilding,
  sellResource,
  triggerBossRaid,
  triggerTestRaid,
  unlockZone,
  upgradeBuilding,
  upgradeWorkerGear,
} from './game/actions';
import { HomesteadRenderer3D } from './game/renderer3d';
import { soundFx } from './game/sound';
import {
  addLog,
  computeDerivedStats,
  createInitialState,
  GameState,
  ToolMode,
} from './game/state';
import {
  clearSavedGame,
  exportSaveJson,
  importSaveJson,
  loadGame,
  saveGame,
} from './game/storage';
import { InputState, tickGameState } from './game/systems';

interface FloatingStickState {
  pointerId: number;
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
}

export function App() {
  const stateRef = useRef<GameState>(loadGame() ?? createInitialState());
  const [, setTickVersion] = useState(0);

  const [toolMode, setToolMode] = useState<ToolMode>('interact');
  const [selectedCropId, setSelectedCropId] = useState('wheat');
  const [selectedBuildingId, setSelectedBuildingId] = useState('wood_wall');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [showActionBar, setShowActionBar] = useState(false);
  const [muted, setMuted] = useState(false);
  const [floatingStick, setFloatingStick] =
    useState<FloatingStickState | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderer3dRef = useRef<HomesteadRenderer3D | null>(null);
  const inputRef = useRef<InputState>({
    up: false,
    down: false,
    left: false,
    right: false,
    moveX: 0,
    moveY: 0,
    cameraYaw: 0,
  });
  const rotateKeysRef = useRef<{ q: boolean; e: boolean }>({
    q: false,
    e: false,
  });
  const hoverRef = useRef<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });

  const pointersRef = useRef<
    Map<number, { x: number; y: number; startX: number; startY: number; button: number }>
  >(new Map());
  const pinchDistRef = useRef<number | null>(null);
  const draggedRef = useRef<boolean>(false);
  const toolRef = useRef<{
    mode: ToolMode;
    bldId: string;
    cropId: string;
    actionBarOpen: boolean;
  }>({
    mode: toolMode,
    bldId: selectedBuildingId,
    cropId: selectedCropId,
    actionBarOpen: showActionBar,
  });
  toolRef.current = {
    mode: toolMode,
    bldId: selectedBuildingId,
    cropId: selectedCropId,
    actionBarOpen: showActionBar,
  };

  const syncUi = useCallback(() => {
    setTickVersion((v) => v + 1);
  }, []);

  const runAction = useCallback(
    (fn: (s: GameState) => ActionResult) => {
      const res = fn(stateRef.current);
      if (!res.ok && res.message) {
        addLog(stateRef.current, res.message, 'warn');
      } else if (res.ok && res.message) {
        addLog(stateRef.current, res.message, 'success');
      }
      syncUi();
    },
    [syncUi]
  );

  // Keyboard movement + Q/E camera orbit
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') inputRef.current.up = true;
      if (k === 's' || k === 'arrowdown') inputRef.current.down = true;
      if (k === 'a' || k === 'arrowleft') inputRef.current.left = true;
      if (k === 'd' || k === 'arrowright') inputRef.current.right = true;
      if (k === 'q') rotateKeysRef.current.q = true;
      if (k === 'e') rotateKeysRef.current.e = true;
      if (k === 'escape') {
        setToolMode('interact');
        setPanelOpen(false);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') inputRef.current.up = false;
      if (k === 's' || k === 'arrowdown') inputRef.current.down = false;
      if (k === 'a' || k === 'arrowleft') inputRef.current.left = false;
      if (k === 'd' || k === 'arrowright') inputRef.current.right = false;
      if (k === 'q') rotateKeysRef.current.q = false;
      if (k === 'e') rotateKeysRef.current.e = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Initialize Three.js 3D Renderer + ResizeObserver + 60fps Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const renderer3d = new HomesteadRenderer3D(
      canvas,
      rect.width || window.innerWidth,
      rect.height || window.innerHeight
    );
    renderer3dRef.current = renderer3d;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cr = entry.contentRect;
        if (cr.width > 0 && cr.height > 0) {
          renderer3d.resize(cr.width, cr.height);
        }
      }
    });
    ro.observe(canvas);

    let animId = 0;
    let lastTime = performance.now();
    let uiAccum = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const s = stateRef.current;
      if (rotateKeysRef.current.q) s.camera.yaw -= 1.6 * dt;
      if (rotateKeysRef.current.e) s.camera.yaw += 1.6 * dt;
      inputRef.current.cameraYaw = s.camera.yaw;

      const prevPx = s.player.x;
      const prevPy = s.player.y;
      tickGameState(s, dt, inputRef.current);

      const dx = s.player.x - prevPx;
      const dy = s.player.y - prevPy;
      if (Math.hypot(dx, dy) > 80) {
        // Player teleported / respawned at village: snap camera directly onto player (no double-offset!)
        s.camera.x = s.player.x;
        s.camera.y = s.player.y;
      } else if (dx !== 0 || dy !== 0) {
        s.camera.x += dx;
        s.camera.y += dy;
      }

      renderer3d.syncAndRender(s, dt, {
        mouseWorldX: hoverRef.current.x,
        mouseWorldY: hoverRef.current.y,
        toolMode: toolRef.current.mode,
        selectedBuildingId: toolRef.current.bldId,
      });

      uiAccum += dt;
      if (uiAccum >= 0.16) {
        uiAccum = 0;
        syncUi();
      }
      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      renderer3d.dispose();
      renderer3dRef.current = null;
    };
  }, [syncUi]);

  // Auto-save every 15s + beforeunload
  useEffect(() => {
    const timer = window.setInterval(() => {
      saveGame(stateRef.current);
    }, 15000);
    const onUnload = () => saveGame(stateRef.current);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, []);

  const clearFloatingStick = () => {
    inputRef.current.moveX = 0;
    inputRef.current.moveY = 0;
    setFloatingStick(null);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      button: e.button,
    });

    if (pointersRef.current.size === 1) {
      draggedRef.current = false;
      // In default Arcade mode (interact tool), holding touch or left-button spawns anywhere-touch floating joystick
      const isPrimaryInput = e.button === 0 || e.pointerType === 'touch';
      if (isPrimaryInput && toolRef.current.mode === 'interact') {
        setFloatingStick({
          pointerId: e.pointerId,
          originX: e.clientX,
          originY: e.clientY,
          knobX: 0,
          knobY: 0,
        });
      }
    } else if (pointersRef.current.size === 2) {
      clearFloatingStick();
      const pts = Array.from(pointersRef.current.values());
      pinchDistRef.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const renderer3d = renderer3dRef.current;
    if (canvas && renderer3d) {
      const rect = canvas.getBoundingClientRect();
      const world = renderer3d.screenToWorld(e.clientX, e.clientY, rect);
      hoverRef.current = world ? { x: world.x, y: world.y } : { x: null, y: null };
    }

    const tracked = pointersRef.current.get(e.pointerId);
    if (!tracked) return;

    const dx = e.clientX - tracked.x;
    const dy = e.clientY - tracked.y;
    tracked.x = e.clientX;
    tracked.y = e.clientY;

    // Two-finger pinch zoom
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchDistRef.current && pinchDistRef.current > 0) {
        const factor = dist / pinchDistRef.current;
        stateRef.current.camera.zoom = Math.max(
          0.5,
          Math.min(1.85, stateRef.current.camera.zoom * factor)
        );
      }
      pinchDistRef.current = dist;
      draggedRef.current = true;
      return;
    }

    const movedFromStart = Math.hypot(
      e.clientX - tracked.startX,
      e.clientY - tracked.startY
    );

    // Floating anywhere-touch joystick update
    if (
      floatingStick &&
      floatingStick.pointerId === e.pointerId &&
      toolRef.current.mode === 'interact'
    ) {
      if (movedFromStart > 6) draggedRef.current = true;
      const maxR = 40;
      let jx = e.clientX - floatingStick.originX;
      let jy = e.clientY - floatingStick.originY;
      const jdist = Math.hypot(jx, jy);
      if (jdist > maxR) {
        jx = (jx / jdist) * maxR;
        jy = (jy / jdist) * maxR;
      }
      inputRef.current.moveX = jx / maxR;
      inputRef.current.moveY = jy / maxR;
      setFloatingStick((prev) =>
        prev ? { ...prev, knobX: jx, knobY: jy } : null
      );
      return;
    }

    // Right-drag / build-mode drag camera pan
    const isPanInput =
      tracked.button === 2 ||
      tracked.button === 1 ||
      (movedFromStart > 12 && toolRef.current.mode !== 'interact');

    if (isPanInput) {
      draggedRef.current = true;
      const yaw = stateRef.current.camera.yaw;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const scale = 1.15 / stateRef.current.camera.zoom;
      const rx = dx * cosY + dy * sinY;
      const ry = -dx * sinY + dy * cosY;
      stateRef.current.camera.x -= rx * scale;
      stateRef.current.camera.y -= ry * scale;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const tracked = pointersRef.current.get(e.pointerId);
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchDistRef.current = null;

    if (floatingStick && floatingStick.pointerId === e.pointerId) {
      clearFloatingStick();
    }

    if (
      !draggedRef.current &&
      tracked &&
      (tracked.button === 0 || e.pointerType === 'touch') &&
      canvasRef.current &&
      renderer3dRef.current
    ) {
      const rect = canvasRef.current.getBoundingClientRect();
      const world = renderer3dRef.current.screenToWorld(
        e.clientX,
        e.clientY,
        rect
      );
      if (world) {
        runAction((s) =>
          handleCanvasClick(
            s,
            world.x,
            world.y,
            toolRef.current.mode,
            toolRef.current.cropId,
            toolRef.current.bldId
          )
        );
      }
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const cam = stateRef.current.camera;
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    cam.zoom = Math.max(0.5, Math.min(1.85, cam.zoom * factor));
  };

  const state = stateRef.current;
  const derived = computeDerivedStats(state);

  return (
    <div className="app-shell">
      <TopBar
        state={state}
        derived={derived}
        muted={muted}
        showActionBar={showActionBar}
        onSetSpeed={(speed) => {
          state.speedMultiplier = speed;
          syncUi();
        }}
        onTriggerTestRaid={() => runAction((s) => triggerTestRaid(s))}
        onTriggerBossRaid={() => runAction((s) => triggerBossRaid(s))}
        onRepairAll={() => runAction((s) => repairAllDamaged(s))}
        onOpenSaveModal={() => setSaveModalOpen(true)}
        onRotateCamera={() => {
          state.camera.yaw += Math.PI / 4;
          syncUi();
        }}
        onToggleMute={() => {
          const next = !muted;
          soundFx.setMuted(next);
          setMuted(next);
        }}
        onToggleActionBar={() => {
          setShowActionBar((v) => {
            if (v) setToolMode('interact');
            return !v;
          });
        }}
        onTogglePanel={() => setPanelOpen((v) => !v)}
      />

      <ResourceHud state={state} />

      <main className="main-area">
        <div className="canvas-wrap">
          <canvas
            ref={canvasRef}
            className="game-canvas"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={() => {
              hoverRef.current = { x: null, y: null };
              clearFloatingStick();
            }}
            onWheel={handleCanvasWheel}
          />

          <EventLog logs={state.logs} />

          {state.threat.raidWarningTimer > 0 && (
            <div className="raid-banner">
              ⚠️ 獸潮警報！將於 {Math.ceil(state.threat.raidWarningTimer)} 秒後發動進攻！
            </div>
          )}

          {state.threat.raidActive && (
            <div className="raid-banner">
              🚨 第 {state.threat.raidWaveNumber} 波入侵進行中！剩餘敵人：
              {state.enemies.filter((e) => e.isRaidEnemy).length}
            </div>
          )}

          {(() => {
            const activeBoss = state.enemies.find(
              (e) => Boolean(ENEMY_MAP[e.configId]?.isRaidBoss) && e.hp > 0
            );
            if (!activeBoss) return null;
            const bossCfg = ENEMY_MAP[activeBoss.configId];
            const pct = Math.max(
              0,
              Math.min(100, Math.round((activeBoss.hp / Math.max(1, activeBoss.maxHp)) * 100))
            );
            return (
              <div className="boss-hp-banner">
                <div className="boss-hp-head">
                  <span>
                    {bossCfg?.sprite.icon ?? '👹'} 大頭目進攻中：{bossCfg?.name ?? '首領'}
                  </span>
                  <span>
                    HP {Math.max(0, Math.round(activeBoss.hp))}/{Math.round(activeBoss.maxHp)}
                  </span>
                </div>
                <div className="boss-hp-track">
                  <div className="boss-hp-fill" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })()}

          {state.borderPrompt && (
            <div className="border-prompt-banner">
              🔒 靠近【{state.borderPrompt.zoneName}】自動開拓還缺：
              {state.borderPrompt.missingText}
            </div>
          )}

          {floatingStick && (
            <div
              className="floating-joystick"
              style={{
                left: floatingStick.originX,
                top: floatingStick.originY,
              }}
            >
              <div
                className="floating-joystick-knob"
                style={{
                  transform: `translate(${floatingStick.knobX}px, ${floatingStick.knobY}px)`,
                }}
              />
            </div>
          )}

          {showActionBar ? (
            <ActionBar
              stage={state.stage}
              toolMode={toolMode}
              selectedCropId={selectedCropId}
              selectedBuildingId={selectedBuildingId}
              onSelectTool={setToolMode}
              onSelectCrop={setSelectedCropId}
              onSelectBuilding={setSelectedBuildingId}
              onCenterCamera={() => {
                state.camera.x = state.player.x;
                state.camera.y = state.player.y;
                state.camera.zoom = 1;
                state.camera.yaw = 0;
                syncUi();
              }}
            />
          ) : (
            <div className="arcade-hint">
              按住拖曳任意處或 WASD 移動 · 走近自動收割、賣貨、吸鈔票、築牆建塔與反擊
            </div>
          )}
        </div>

        <SidePanel
          state={state}
          derived={derived}
          isMobileOpen={panelOpen}
          onCloseMobile={() => setPanelOpen(false)}
          onSellResource={(id, amt) => runAction((s) => sellResource(s, id, amt))}
          onBuyLivestock={(cid, bid) => runAction((s) => buyLivestock(s, cid, bid))}
          onFeedAll={() => runAction((s) => feedAllLivestock(s))}
          onCollectAll={() => runAction((s) => collectAllLivestock(s))}
          onProcessGoods={(lid) => runAction((s) => processLivestockGoods(s, lid))}
          onHireWorker={(wid) => runAction((s) => hireWorker(s, wid))}
          onUpgradeWorker={(id) => runAction((s) => upgradeWorkerGear(s, id))}
          onFulfillOrder={(oid) => runAction((s) => fulfillOrder(s, oid))}
          onRefreshOrders={() => runAction((s) => refreshOrders(s))}
          onAdvanceStage={() => runAction((s) => advanceStage(s))}
          onUnlockZone={(zid) => runAction((s) => unlockZone(s, zid))}
          onRepairBuilding={(bid) => runAction((s) => repairBuilding(s, bid))}
          onUpgradeBuilding={(bid) => runAction((s) => upgradeBuilding(s, bid))}
        />
      </main>

      {saveModalOpen && (
        <SaveModal
          jsonText={exportSaveJson(state)}
          onClose={() => setSaveModalOpen(false)}
          onSaveNow={() => saveGame(stateRef.current)}
          onImportJson={(raw) => {
            const res = importSaveJson(raw);
            if (res.ok && res.state) {
              stateRef.current = res.state;
              saveGame(res.state);
              syncUi();
            }
            return res;
          }}
          onResetGame={() => {
            clearSavedGame();
            stateRef.current = createInitialState();
            saveGame(stateRef.current);
            syncUi();
          }}
        />
      )}
    </div>
  );
}

export default App;
