import React from 'react';
import { RESOURCES } from '../config';
import { GameState, getInventoryCount } from '../game/state';

interface ResourceHudProps {
  state: GameState;
}

const PINNED_RESOURCE_IDS = new Set([
  'wood',
  'stone',
  'ore',
  'pasture_grass',
  'wild_berry',
  'wheat',
  'egg',
  'milk',
  'cheese',
]);

export const ResourceHud: React.FC<ResourceHudProps> = ({ state }) => {
  const visibleResources = RESOURCES.filter((r) => {
    const count = getInventoryCount(state, r.id);
    const recent = state.recentResourceGains?.[r.id];
    return PINNED_RESOURCE_IDS.has(r.id) || count > 0 || Boolean(recent);
  });

  return (
    <div className="resource-hud" aria-label="即時資源存量列">
      {visibleResources.map((res) => {
        const count = getInventoryCount(state, res.id);
        const gain = state.recentResourceGains?.[res.id];
        return (
          <div
            key={res.id}
            className={`res-chip ${gain ? 'res-chip-gain' : ''}`}
            title={`${res.name}：目前擁有 ${count}`}
          >
            <span>{res.sprite.icon}</span>
            <span className="res-name">{res.name}</span>
            <strong className="res-count">{count}</strong>
            {gain && <span className="res-delta">+{gain.amount}</span>}
          </div>
        );
      })}
    </div>
  );
};
