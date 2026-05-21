import { ROOM_VISIBILITY, ROOM_STATUS } from '../../shared/roomTypes.js';

export function findJoinablePublicRoom(store, preferredSettings = {}) {
  return store
    .listRooms()
    .filter((room) => room.visibility === ROOM_VISIBILITY.PUBLIC)
    .filter((room) => room.status === ROOM_STATUS.LOBBY)
    .filter((room) => room.players.size < room.settings.maxPlayers)
    .filter((room) => matchesPreferredSettings(room, preferredSettings))
    .sort((a, b) => b.players.size - a.players.size || a.createdAt - b.createdAt)[0] ?? null;
}

function matchesPreferredSettings(room, preferredSettings) {
  if (preferredSettings.dicePerPlayer && Number(preferredSettings.dicePerPlayer) !== room.settings.dicePerPlayer) {
    return false;
  }
  if (preferredSettings.lives && Number(preferredSettings.lives) !== room.settings.lives) {
    return false;
  }
  return true;
}
