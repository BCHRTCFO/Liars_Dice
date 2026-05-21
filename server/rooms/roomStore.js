export function createRoomStore() {
  const roomsByCode = new Map();
  const playerToRoom = new Map();
  const socketToPlayer = new Map();
  const sessionToPlayer = new Map();

  return {
    roomsByCode,
    playerToRoom,
    socketToPlayer,
    sessionToPlayer,

    getRoom(code) {
      return roomsByCode.get(code);
    },

    addRoom(room) {
      roomsByCode.set(room.code, room);
      return room;
    },

    deleteRoom(code) {
      const room = roomsByCode.get(code);
      if (room) {
        room.players.forEach((player) => {
          playerToRoom.delete(player.playerId);
          socketToPlayer.delete(player.socketId);
        });
      }
      roomsByCode.delete(code);
    },

    registerPlayer(roomCode, player) {
      playerToRoom.set(player.playerId, roomCode);
      socketToPlayer.set(player.socketId, player.playerId);
      if (player.sessionToken) sessionToPlayer.set(`${roomCode}:${player.sessionToken}`, player.playerId);
    },

    unregisterPlayer(player) {
      const roomCode = playerToRoom.get(player.playerId);
      playerToRoom.delete(player.playerId);
      socketToPlayer.delete(player.socketId);
      if (player.sessionToken && roomCode) sessionToPlayer.delete(`${roomCode}:${player.sessionToken}`);
    },

    unregisterSocket(socketId) {
      socketToPlayer.delete(socketId);
    },

    updatePlayerSocket(player, socketId) {
      if (player.socketId) socketToPlayer.delete(player.socketId);
      player.socketId = socketId;
      socketToPlayer.set(socketId, player.playerId);
    },

    findRoomBySession(roomCode, sessionToken) {
      const playerId = sessionToPlayer.get(`${roomCode}:${sessionToken}`);
      if (!playerId) return null;
      const room = roomsByCode.get(roomCode);
      if (!room || !room.players.has(playerId)) return null;
      return { room, playerId };
    },

    findRoomBySocket(socketId) {
      const playerId = socketToPlayer.get(socketId);
      if (!playerId) return null;
      const roomCode = playerToRoom.get(playerId);
      if (!roomCode) return null;
      const room = roomsByCode.get(roomCode);
      if (!room) return null;
      return { room, playerId };
    },

    listRooms() {
      return Array.from(roomsByCode.values());
    },
  };
}
