import { CLIENT_EVENTS } from './events.js';

export function createRoomService(socketClient) {
  return {
    createRoom(payload) {
      return socketClient.emitWithAck(CLIENT_EVENTS.CREATE_ROOM, payload);
    },

    joinRoom(payload) {
      return socketClient.emitWithAck(CLIENT_EVENTS.JOIN_ROOM, payload);
    },

    reconnectRoom(payload) {
      return socketClient.emitWithAck(CLIENT_EVENTS.RECONNECT_ROOM, payload);
    },

    matchRoom(payload) {
      return socketClient.emitWithAck(CLIENT_EVENTS.MATCH_ROOM, payload);
    },

    leaveRoom() {
      return socketClient.emitWithAck(CLIENT_EVENTS.LEAVE_ROOM, {});
    },

    setReady(ready) {
      return socketClient.emitWithAck(CLIENT_EVENTS.SET_PLAYER_READY, { ready });
    },

    startGame() {
      return socketClient.emitWithAck(CLIENT_EVENTS.START_GAME, {});
    },

    sendGameAction(action) {
      return socketClient.emitWithAck(CLIENT_EVENTS.GAME_ACTION, action);
    },
  };
}
