import { Server } from 'socket.io';
import { CLIENT_EVENTS, SERVER_EVENTS } from '../shared/socketEvents.js';
import { createRoomStore } from './rooms/roomStore.js';
import { createRoomService, serializeRoom } from './rooms/roomService.js';
import { findJoinablePublicRoom } from './rooms/matchmaking.js';

export function attachSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_ORIGIN
        ? process.env.CLIENT_ORIGIN.split(',').map((origin) => origin.trim())
        : ['http://localhost:5173', 'http://127.0.0.1:5173'],
      methods: ['GET', 'POST'],
    },
  });

  const store = createRoomStore();
  const rooms = createRoomService(store);
  const rouletteTimers = new Map();

  io.on('connection', (socket) => {
    socket.on(CLIENT_EVENTS.CREATE_ROOM, (payload = {}, ack) => {
      const result = rooms.createRoom({ socketId: socket.id, ...payload });
      if (result.error) return respondError(socket, ack, result.error);

      socket.join(result.room.code);
      respondOk(ack, {
        room: serializeRoom(result.room),
        selfPlayerId: result.player.playerId,
      });
      socket.emit(SERVER_EVENTS.ROOM_JOINED, {
        room: serializeRoom(result.room),
        selfPlayerId: result.player.playerId,
      });
      io.to(result.room.code).emit(SERVER_EVENTS.ROOM_UPDATED, { room: serializeRoom(result.room) });
    });

    socket.on(CLIENT_EVENTS.JOIN_ROOM, (payload = {}, ack) => {
      const result = rooms.joinRoom({ socketId: socket.id, ...payload });
      if (result.error) return respondError(socket, ack, result.error);

      socket.join(result.room.code);
      respondOk(ack, {
        room: serializeRoom(result.room),
        selfPlayerId: result.player.playerId,
      });
      socket.emit(SERVER_EVENTS.ROOM_JOINED, {
        room: serializeRoom(result.room),
        selfPlayerId: result.player.playerId,
      });
      socket.to(result.room.code).emit(SERVER_EVENTS.PLAYER_JOINED, { player: result.player });
      io.to(result.room.code).emit(SERVER_EVENTS.ROOM_UPDATED, { room: serializeRoom(result.room) });
    });

    socket.on(CLIENT_EVENTS.RECONNECT_ROOM, (payload = {}, ack) => {
      const result = rooms.reconnectRoom({ socketId: socket.id, ...payload });
      if (result.error) return respondError(socket, ack, result.error);

      socket.join(result.room.code);
      respondOk(ack, {
        room: serializeRoom(result.room),
        selfPlayerId: result.player.playerId,
      });
      socket.emit(SERVER_EVENTS.ROOM_JOINED, {
        room: serializeRoom(result.room),
        selfPlayerId: result.player.playerId,
      });
      io.to(result.room.code).emit(SERVER_EVENTS.ROOM_UPDATED, { room: serializeRoom(result.room) });
      if (result.room.gameState) {
        socket.emit(SERVER_EVENTS.GAME_STATE_UPDATED, {
          room: serializeRoom(result.room),
          gameState: result.room.gameState,
        });
      }
    });

    socket.on(CLIENT_EVENTS.MATCH_ROOM, (payload = {}, ack) => {
      const joinableRoom = findJoinablePublicRoom(store, payload.preferredSettings);
      if (!joinableRoom) {
        return respondOk(ack, { matched: false });
      }

      const result = rooms.joinRoom({ socketId: socket.id, roomCode: joinableRoom.code, ...payload });
      if (result.error) return respondError(socket, ack, result.error);

      socket.join(result.room.code);
      respondOk(ack, {
        room: serializeRoom(result.room),
        selfPlayerId: result.player.playerId,
      });
      socket.emit(SERVER_EVENTS.ROOM_JOINED, {
        room: serializeRoom(result.room),
        selfPlayerId: result.player.playerId,
      });
      socket.to(result.room.code).emit(SERVER_EVENTS.PLAYER_JOINED, { player: result.player });
      io.to(result.room.code).emit(SERVER_EVENTS.ROOM_UPDATED, { room: serializeRoom(result.room) });
    });

    socket.on(CLIENT_EVENTS.LEAVE_ROOM, (_payload, ack) => {
      leaveCurrentRoom(socket, ack);
    });

    socket.on(CLIENT_EVENTS.SET_PLAYER_READY, (payload = {}, ack) => {
      const result = rooms.setPlayerReady({ socketId: socket.id, ready: Boolean(payload.ready) });
      if (result.error) return respondError(socket, ack, result.error);

      respondOk(ack, { room: serializeRoom(result.room) });
      io.to(result.room.code).emit(SERVER_EVENTS.ROOM_UPDATED, { room: serializeRoom(result.room) });
    });

    socket.on(CLIENT_EVENTS.START_GAME, (_payload, ack) => {
      const result = rooms.startGame({ socketId: socket.id });
      if (result.error) return respondError(socket, ack, result.error);

      respondOk(ack, {
        room: serializeRoom(result.room),
        initialGameState: result.initialGameState,
      });
      io.to(result.room.code).emit(SERVER_EVENTS.GAME_STARTED, {
        room: serializeRoom(result.room),
        initialGameState: result.initialGameState,
      });
      io.to(result.room.code).emit(SERVER_EVENTS.ROOM_UPDATED, { room: serializeRoom(result.room) });
      scheduleRouletteCompletion(result.room.code, result.initialGameState.roulette);
    });

    socket.on(CLIENT_EVENTS.GAME_ACTION, (payload = {}, ack) => {
      console.log('[Server] GAME_ACTION received:', payload?.type, 'payload:', JSON.stringify(payload?.payload));
      const result = rooms.applyGameAction({ socketId: socket.id, action: payload });
      if (result.error) {
        console.log('[Server] GAME_ACTION error:', result.error.message);
        return respondError(socket, ack, result.error);
      }

      console.log('[Server] GAME_ACTION success. phase:', result.gameState?.phase, 'round:', result.gameState?.roundNumber);
      respondOk(ack, { accepted: true, room: serializeRoom(result.room), gameState: result.gameState });
      io.to(result.room.code).emit(SERVER_EVENTS.GAME_STATE_UPDATED, {
        room: serializeRoom(result.room),
        gameState: result.gameState,
      });
      io.to(result.room.code).emit(SERVER_EVENTS.ROOM_UPDATED, { room: serializeRoom(result.room) });
    });

    socket.on('disconnect', () => {
      leaveCurrentRoom(socket);
    });
  });

  function leaveCurrentRoom(socket, ack) {
    const result = rooms.leaveRoomBySocket(socket.id);
    if (!result) return respondOk(ack, { left: false });

    socket.leave(result.room.code);
    respondOk(ack, { left: true });
    if (result.deleted) return;

    socket.to(result.room.code).emit(SERVER_EVENTS.PLAYER_LEFT, { playerId: result.player.playerId });
    if (result.newHostPlayerId) {
      io.to(result.room.code).emit(SERVER_EVENTS.HOST_CHANGED, { hostPlayerId: result.newHostPlayerId });
    }
    io.to(result.room.code).emit(SERVER_EVENTS.ROOM_UPDATED, { room: serializeRoom(result.room) });
  }

  function scheduleRouletteCompletion(roomCode, roulette) {
    if (!roulette) return;
    if (rouletteTimers.has(roomCode)) {
      clearTimeout(rouletteTimers.get(roomCode));
    }

    const finishAt = roulette.startedAt + roulette.durationMs;
    const delay = Math.max(0, finishAt - Date.now());
    const timer = setTimeout(() => {
      rouletteTimers.delete(roomCode);
      const result = rooms.completeRoulette(roomCode);
      if (!result?.changed) return;
      io.to(roomCode).emit(SERVER_EVENTS.GAME_STATE_UPDATED, {
        room: serializeRoom(result.room),
        gameState: result.room.gameState,
      });
      io.to(roomCode).emit(SERVER_EVENTS.ROOM_UPDATED, { room: serializeRoom(result.room) });
    }, delay);

    rouletteTimers.set(roomCode, timer);
  }

  return io;
}

function respondOk(ack, payload) {
  if (typeof ack === 'function') ack({ ok: true, ...payload });
}

function respondError(socket, ack, error) {
  if (typeof ack === 'function') ack({ ok: false, error });
  socket.emit(SERVER_EVENTS.ROOM_ERROR, error);
}
