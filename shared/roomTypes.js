export const ROOM_VISIBILITY = {
  PUBLIC: 'public',
  PRIVATE: 'private',
};

export const ROOM_STATUS = {
  LOBBY: 'lobby',
  PLAYING: 'playing',
  ENDED: 'ended',
};

export const PLAYER_STATUS = {
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected',
  READY: 'ready',
  PLAYING: 'playing',
};

export const GAME_PHASE = {
  WAITING: 'WAITING',
  ROULETTE_START: 'ROULETTE_START',
  ROULETTE_SPINNING: 'ROULETTE_SPINNING',
  ROULETTE_RESULT: 'ROULETTE_RESULT',
  BETTING: 'BETTING',
  ROUND_END: 'ROUND_END',
};

export const DEFAULT_ROOM_SETTINGS = {
  maxPlayers: 6,
  dicePerPlayer: 5,
  lives: 3,
};

export function normalizeRoomCode(roomCode) {
  return String(roomCode ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function normalizeRoomSettings(settings = {}) {
  const maxPlayers = clampNumber(settings.maxPlayers, 2, 6, DEFAULT_ROOM_SETTINGS.maxPlayers);
  const dicePerPlayer = clampNumber(settings.dicePerPlayer, 1, 6, DEFAULT_ROOM_SETTINGS.dicePerPlayer);
  const lives = clampNumber(settings.lives, 1, 5, DEFAULT_ROOM_SETTINGS.lives);

  return {
    maxPlayers,
    dicePerPlayer,
    lives,
  };
}

function clampNumber(value, min, max, fallback) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}
