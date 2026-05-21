import { randomUUID } from 'node:crypto';
import { PLAYER_STATUS } from '../../shared/roomTypes.js';

const AVATARS = ['skull', 'dice', 'anchor', 'coin', 'moon', 'flame'];

export function createGuestPlayer({ socketId, sessionToken, name, avatar, seatIndex }) {
  const cleanName = String(name ?? '').trim().slice(0, 20);
  return {
    playerId: randomUUID(),
    sessionToken: sessionToken || randomUUID(),
    socketId,
    userId: null,
    isGuest: true,
    name: cleanName || `Guest-${String(socketId).slice(0, 4)}`,
    avatar: avatar || AVATARS[Math.floor(Math.random() * AVATARS.length)],
    status: PLAYER_STATUS.CONNECTED,
    seatIndex,
    lives: 0,
    diceCount: 0,
    joinedAt: Date.now(),
  };
}
