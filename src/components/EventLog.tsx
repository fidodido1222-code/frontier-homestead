import React from 'react';
import { GameLogEntry } from '../game/state';

interface EventLogProps {
  logs: GameLogEntry[];
}

const TONE_COLOR: Record<GameLogEntry['tone'], string> = {
  info: '#cbd5e1',
  success: '#86efac',
  warn: '#fcd34d',
  danger: '#fca5a5',
};

export const EventLog: React.FC<EventLogProps> = ({ logs }) => {
  return (
    <div className="event-log">
      {logs.slice(0, 8).map((log) => (
        <div key={log.id} style={{ color: TONE_COLOR[log.tone], lineHeight: 1.35 }}>
          <span style={{ opacity: 0.6, marginRight: 4 }}>[{log.timeSec}s]</span>
          <span>{log.text}</span>
        </div>
      ))}
    </div>
  );
};
