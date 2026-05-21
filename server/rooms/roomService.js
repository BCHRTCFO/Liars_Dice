import { randomInt, randomUUID } from 'node:crypto';
import { ROOM_ERROR_CODES } from '../../shared/socketEvents.js';
import {
  normalizeRoomCode,
  normalizeRoomSettings,
  GAME_PHASE,
  PLAYER_STATUS,
  ROOM_STATUS,
  ROOM_VISIBILITY,
} from '../../shared/roomTypes.js';
import { createGuestPlayer } from '../players/guestPlayerFactory.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

export function createRoomService(store) {
  function createRoom({ socketId, sessionToken, settings, visibility, playerName, avatar }) {
    const normalizedSettings = normalizeRoomSettings(settings);
    const normalizedVisibility =
      visibility === ROOM_VISIBILITY.PRIVATE ? ROOM_VISIBILITY.PRIVATE : ROOM_VISIBILITY.PUBLIC;
    const code = generateUniqueRoomCode(store);
    const player = createGuestPlayer({ socketId, sessionToken, name: playerName, avatar, seatIndex: 0 });
    player.lives = normalizedSettings.lives;
    player.diceCount = normalizedSettings.dicePerPlayer;

    const room = {
      id: randomUUID(),
      code,
      visibility: normalizedVisibility,
      status: ROOM_STATUS.LOBBY,
      hostPlayerId: player.playerId,
      settings: normalizedSettings,
      players: new Map([[player.playerId, player]]),
      gameState: createWaitingGameState(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    store.addRoom(room);
    store.registerPlayer(code, player);
    return { room, player };
  }

  function joinRoom({ socketId, sessionToken, roomCode, playerName, avatar }) {
    const code = normalizeRoomCode(roomCode);
    if (!code) return error(ROOM_ERROR_CODES.INVALID_ROOM_CODE, 'Enter a valid room code.');

    const room = store.getRoom(code);
    if (!room) return error(ROOM_ERROR_CODES.ROOM_NOT_FOUND, 'Room not found.');
    if (room.status !== ROOM_STATUS.LOBBY) {
      return error(ROOM_ERROR_CODES.ROOM_ALREADY_STARTED, 'This room has already started.');
    }
    if (room.players.size >= room.settings.maxPlayers) {
      return error(ROOM_ERROR_CODES.ROOM_FULL, 'This room is full.');
    }

    const player = createGuestPlayer({
      socketId,
      sessionToken,
      name: playerName,
      avatar,
      seatIndex: getNextSeatIndex(room),
    });
    player.lives = room.settings.lives;
    player.diceCount = room.settings.dicePerPlayer;

    room.players.set(player.playerId, player);
    room.updatedAt = Date.now();
    store.registerPlayer(code, player);
    return { room, player };
  }

  function reconnectRoom({ socketId, roomCode, sessionToken }) {
    const code = normalizeRoomCode(roomCode);
    if (!code || !sessionToken) return error(ROOM_ERROR_CODES.INVALID_ROOM_CODE, 'Reconnect data is invalid.');

    const result = store.findRoomBySession(code, sessionToken);
    if (!result) return error(ROOM_ERROR_CODES.ROOM_NOT_FOUND, 'Previous room session was not found.');

    const player = result.room.players.get(result.playerId);
    store.updatePlayerSocket(player, socketId);
    player.status = result.room.status === ROOM_STATUS.PLAYING ? PLAYER_STATUS.PLAYING : PLAYER_STATUS.CONNECTED;
    result.room.updatedAt = Date.now();
    return { room: result.room, player };
  }

  function leaveRoomBySocket(socketId) {
    const result = store.findRoomBySocket(socketId);
    if (!result) return null;

    const { room, playerId } = result;
    const player = room.players.get(playerId);
    if (!player) return null;

    room.players.delete(playerId);
    store.unregisterPlayer(player);
    room.updatedAt = Date.now();

    let newHostPlayerId = null;
    if (room.players.size === 0) {
      store.deleteRoom(room.code);
      return { room, player, deleted: true, newHostPlayerId };
    }

    if (room.hostPlayerId === playerId) {
      const nextHost = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt)[0];
      room.hostPlayerId = nextHost.playerId;
      newHostPlayerId = nextHost.playerId;
    }

    repairGameStateAfterPlayerLeave(room, playerId);

    return { room, player, deleted: false, newHostPlayerId };
  }

  function disconnectBySocket(socketId) {
    const result = store.findRoomBySocket(socketId);
    if (!result) return null;
    const player = result.room.players.get(result.playerId);
    if (!player) return null;

    player.status = PLAYER_STATUS.DISCONNECTED;
    store.unregisterSocket(socketId);
    result.room.updatedAt = Date.now();
    return { room: result.room, player };
  }

  function setPlayerReady({ socketId, ready }) {
    const result = store.findRoomBySocket(socketId);
    if (!result) return error(ROOM_ERROR_CODES.ROOM_NOT_FOUND, 'Room not found.');

    const player = result.room.players.get(result.playerId);
    player.status = ready ? PLAYER_STATUS.READY : PLAYER_STATUS.CONNECTED;
    result.room.updatedAt = Date.now();
    return { room: result.room, player };
  }

  function startGame({ socketId }) {
    const result = store.findRoomBySocket(socketId);
    if (!result) return error(ROOM_ERROR_CODES.ROOM_NOT_FOUND, 'Room not found.');
    const { room, playerId } = result;
    if (room.hostPlayerId !== playerId) {
      return error(ROOM_ERROR_CODES.NOT_HOST, 'Only the host can start the game.');
    }
    if (room.status !== ROOM_STATUS.LOBBY) {
      return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'Game cannot be started from this state.');
    }
    if (room.players.size < 2) {
      return error(ROOM_ERROR_CODES.NOT_ENOUGH_PLAYERS, 'At least 2 players are required to start.');
    }
    const allGuestsReady = Array.from(room.players.values())
      .filter((player) => player.playerId !== room.hostPlayerId)
      .every((player) => player.status === PLAYER_STATUS.READY);
    if (!allGuestsReady) {
      return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'All non-host players must be ready.');
    }

    room.status = ROOM_STATUS.PLAYING;
    room.players.forEach((player) => {
      player.status = PLAYER_STATUS.PLAYING;
      player.lives = room.settings.lives;
      player.diceCount = room.settings.dicePerPlayer;
    });
    room.gameState = createRouletteGameState(room);
    room.updatedAt = Date.now();

    return {
      room,
      initialGameState: room.gameState,
    };
  }

  function completeRoulette(roomCode) {
    const room = store.getRoom(roomCode);
    if (!room || room.status !== ROOM_STATUS.PLAYING) return null;
    if (room.gameState?.phase !== GAME_PHASE.ROULETTE_SPINNING) return { room, changed: false };

    room.gameState = {
      ...room.gameState,
      phase: GAME_PHASE.BETTING,
      roulette: {
        ...room.gameState.roulette,
        completedAt: Date.now(),
      },
      turnOwnerPlayerId: room.gameState.roulette.winnerPlayerId,
      currentTurnPlayerId: room.gameState.roulette.winnerPlayerId,
      updatedAt: Date.now(),
    };
    room.updatedAt = Date.now();
    return { room, changed: true };
  }

  function applyGameAction({ socketId, action }) {
    const result = store.findRoomBySocket(socketId);
    if (!result) return error(ROOM_ERROR_CODES.ROOM_NOT_FOUND, 'Room not found.');

    const { room, playerId } = result;
    if (room.status !== ROOM_STATUS.PLAYING || !room.gameState) {
      return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'Game is not active.');
    }
    if (action?.type === 'bid') {
      if (room.gameState.phase !== GAME_PHASE.BETTING) {
        return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'Actions are locked until betting starts.');
      }
      if (room.gameState.turnOwnerPlayerId !== playerId) {
        return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'It is not your turn.');
      }

      const bid = normalizeBid(action.payload);
      if (!bid) return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'Invalid bid.');
      if (!isHigherBid(bid, room.gameState.currentBid)) {
        return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'Bid must be higher than the current bid.');
      }

      const player = room.players.get(playerId);
      const nextTurnOwner = getNextTurnOwner(room, playerId);
      room.gameState = {
        ...room.gameState,
        currentBid: {
          quantity: bid.quantity,
          faceValue: bid.faceValue,
          playerId,
          playerName: player.name,
        },
        turnOwnerPlayerId: nextTurnOwner,
        currentTurnPlayerId: nextTurnOwner,
        actionVersion: room.gameState.actionVersion + 1,
        updatedAt: Date.now(),
      };
      room.updatedAt = Date.now();
      return { room, gameState: room.gameState };
    }

    if (action?.type === 'challenge') {
      if (room.gameState.phase !== GAME_PHASE.BETTING) {
        return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'Actions are locked until betting starts.');
      }
      if (room.gameState.turnOwnerPlayerId !== playerId) {
        return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'It is not your turn.');
      }
      if (!room.gameState.currentBid) {
        return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'No bid exists to challenge.');
      }
      room.gameState = {
        ...room.gameState,
        phase: GAME_PHASE.ROUND_END,
        challengerPlayerId: playerId,
        actionVersion: room.gameState.actionVersion + 1,
        updatedAt: Date.now(),
      };
      room.updatedAt = Date.now();
      return { room, gameState: room.gameState };
    }

    if (action?.type === 'nextRound') {
      if (room.gameState.phase !== GAME_PHASE.ROUND_END) {
        return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'Can only start next round from round end phase.');
      }

      const loserId = action.payload?.loserPlayerId;
      const loser = room.players.get(loserId);
      
      let nextTurnPlayerId = loserId;

      if (loser) {
        loser.lives = Math.max(0, loser.lives - 1);
        if (loser.lives === 0) {
           nextTurnPlayerId = getNextTurnOwner(room, loserId);
        }
      } else {
        nextTurnPlayerId = getNextTurnOwner(room, room.gameState.turnOwnerPlayerId);
      }

      const playerDice = rollDiceForPlayers(room);

      room.gameState = {
        ...room.gameState,
        phase: GAME_PHASE.BETTING,
        roundNumber: room.gameState.roundNumber + 1,
        turnOwnerPlayerId: nextTurnPlayerId,
        currentTurnPlayerId: nextTurnPlayerId,
        currentBid: null,
        challengerPlayerId: null,
        playerDice,
        actionVersion: room.gameState.actionVersion + 1,
        updatedAt: Date.now(),
      };
      room.updatedAt = Date.now();
      return { room, gameState: room.gameState };
    }

    return error(ROOM_ERROR_CODES.ACTION_NOT_ALLOWED, 'Unsupported game action.');
  }

  return {
    createRoom,
    joinRoom,
    reconnectRoom,
    leaveRoomBySocket,
    disconnectBySocket,
    setPlayerReady,
    startGame,
    completeRoulette,
    applyGameAction,
  };
}

export function serializeRoom(room) {
  return {
    ...room,
    players: Array.from(room.players.values()).map((player) => ({ ...player })),
  };
}

function generateUniqueRoomCode(store) {
  let code = '';
  do {
    code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
  } while (store.getRoom(code));
  return code;
}

function getNextSeatIndex(room) {
  const usedSeats = new Set(Array.from(room.players.values()).map((player) => player.seatIndex));
  for (let seatIndex = 0; seatIndex < room.settings.maxPlayers; seatIndex += 1) {
    if (!usedSeats.has(seatIndex)) return seatIndex;
  }
  return room.players.size;
}

function error(code, message) {
  return { error: { code, message } };
}

function createWaitingGameState() {
  return {
    mode: 'multiplayer',
    phase: GAME_PHASE.WAITING,
    roundNumber: 1,
    turnOwnerPlayerId: null,
    currentTurnPlayerId: null,
    currentBid: null,
    actionVersion: 0,
    roulette: null,
    updatedAt: Date.now(),
  };
}

function createRouletteGameState(room) {
  const players = Array.from(room.players.values()).sort((a, b) => a.seatIndex - b.seatIndex);
  const winner = players[randomInt(players.length)];
  const durationMs = 5200;
  const startedAt = Date.now() + 350;
  const segmentAngle = 360 / players.length;
  const finalAngleDeg = 360 * 7 + winner.seatIndex * segmentAngle;

  return {
    mode: 'multiplayer',
    phase: GAME_PHASE.ROULETTE_SPINNING,
    roundNumber: 1,
    turnOwnerPlayerId: null,
    currentTurnPlayerId: null,
    currentBid: null,
    actionVersion: 0,
    playerDice: rollDiceForPlayers(room),
    roulette: {
      startedAt,
      durationMs,
      winnerPlayerId: winner.playerId,
      winnerSeatIndex: winner.seatIndex,
      winnerName: winner.name,
      playerCount: players.length,
      finalAngleDeg,
      completedAt: null,
    },
    updatedAt: Date.now(),
  };
}

function normalizeBid(payload = {}) {
  const quantity = Number.parseInt(payload.quantity, 10);
  const faceValue = Number.parseInt(payload.faceValue, 10);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return null;
  if (!Number.isInteger(faceValue) || faceValue < 1 || faceValue > 6) return null;
  return { quantity, faceValue };
}

function isHigherBid(nextBid, currentBid) {
  if (!currentBid) return true;
  if (nextBid.quantity < currentBid.quantity) return false;
  if (nextBid.quantity === currentBid.quantity && nextBid.faceValue <= currentBid.faceValue) return false;
  return true;
}

function getNextTurnOwner(room, currentPlayerId) {
  const players = Array.from(room.players.values()).sort((a, b) => a.seatIndex - b.seatIndex);
  const currentIndex = players.findIndex((player) => player.playerId === currentPlayerId);
  
  for (let i = 1; i <= players.length; i++) {
    const nextIndex = (currentIndex + i) % players.length;
    const nextPlayer = players[nextIndex];
    if (nextPlayer.lives > 0) {
      return nextPlayer.playerId;
    }
  }
  return currentPlayerId;
}

function rollDiceForPlayers(room) {
  const playerDice = {};
  for (const [playerId, player] of room.players) {
    if (player.lives > 0 && player.diceCount > 0) {
      const dice = [];
      for (let i = 0; i < player.diceCount; i++) {
        dice.push(randomInt(1, 7)); // 1~6
      }
      dice.sort((a, b) => a - b);
      playerDice[playerId] = dice;
    }
  }
  return playerDice;
}

function repairGameStateAfterPlayerLeave(room, leftPlayerId) {
  if (room.status !== ROOM_STATUS.PLAYING || !room.gameState) return;

  const remainingPlayers = Array.from(room.players.values()).sort((a, b) => a.seatIndex - b.seatIndex);
  if (remainingPlayers.length <= 1) {
    room.gameState = {
      ...room.gameState,
      phase: GAME_PHASE.ROUND_END,
      winnerPlayerId: remainingPlayers[0]?.playerId ?? null,
      turnOwnerPlayerId: null,
      currentTurnPlayerId: null,
      actionVersion: room.gameState.actionVersion + 1,
      updatedAt: Date.now(),
    };
    return;
  }

  if (room.gameState.phase === GAME_PHASE.ROULETTE_SPINNING && room.gameState.roulette?.winnerPlayerId === leftPlayerId) {
    const nextWinner = remainingPlayers[0];
    const segmentAngle = 360 / remainingPlayers.length;
    room.gameState = {
      ...room.gameState,
      roulette: {
        ...room.gameState.roulette,
        winnerPlayerId: nextWinner.playerId,
        winnerSeatIndex: nextWinner.seatIndex,
        winnerName: nextWinner.name,
        playerCount: remainingPlayers.length,
        finalAngleDeg: 360 * 7 + nextWinner.seatIndex * segmentAngle,
      },
      updatedAt: Date.now(),
    };
  }

  if (room.gameState.turnOwnerPlayerId === leftPlayerId) {
    room.gameState = {
      ...room.gameState,
      turnOwnerPlayerId: remainingPlayers[0].playerId,
      currentTurnPlayerId: remainingPlayers[0].playerId,
      actionVersion: room.gameState.actionVersion + 1,
      updatedAt: Date.now(),
    };
  }
}
