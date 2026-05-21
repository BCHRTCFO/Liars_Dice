export function createClientState() {
  const listeners = new Set();
  const state = {
    connection: {
      status: 'idle',
      socketId: null,
      lastError: null,
    },
    session: {
      playerId: null,
      guestName: null,
      userId: null,
    },
    room: {
      code: null,
      isHost: false,
      hostPlayerId: null,
      status: null,
      visibility: null,
      settings: null,
      players: [],
    },
    game: {
      mode: 'local',
      phase: null,
      roundNumber: 1,
      currentTurnPlayerId: null,
      currentBid: null,
      ownDice: [],
    },
    ui: {
      activeScreen: 'menu',
      activeModal: null,
      pendingAction: null,
      isMatching: false,
    },
  };

  function notify() {
    listeners.forEach((listener) => listener(getSnapshot()));
  }

  function setState(patch) {
    Object.entries(patch).forEach(([key, value]) => {
      state[key] = {
        ...state[key],
        ...value,
      };
    });
    notify();
  }

  function applyRoom(room, selfPlayerId = state.session.playerId) {
    if (!room) return;
    const patch = {
      session: {
        playerId: selfPlayerId,
      },
      room: {
        code: room.code,
        isHost: room.hostPlayerId === selfPlayerId,
        hostPlayerId: room.hostPlayerId,
        status: room.status,
        visibility: room.visibility,
        settings: room.settings,
        players: room.players,
      },
    };

    if (room.gameState) {
      patch.game = {
        ...room.gameState,
        mode: 'multiplayer',
      };
    }

    setState(patch);
  }

  function clearRoom() {
    setState({
      session: {
        playerId: null,
      },
      room: {
        code: null,
        isHost: false,
        hostPlayerId: null,
        status: null,
        visibility: null,
        settings: null,
        players: [],
      },
      game: {
        mode: 'local',
        phase: null,
        roundNumber: 1,
        currentTurnPlayerId: null,
        currentBid: null,
        ownDice: [],
      },
    });
  }

  function subscribe(listener) {
    listeners.add(listener);
    listener(getSnapshot());
    return () => listeners.delete(listener);
  }

  function getSnapshot() {
    return structuredClone(state);
  }

  return {
    setState,
    applyRoom,
    clearRoom,
    subscribe,
    getSnapshot,
  };
}
