import { createClientState } from './clientState.js';
import { SERVER_EVENTS } from './events.js';
import { createRoomService } from './roomService.js';
import { createSocketClient } from './socketClient.js';
import { showMultiplayerHud } from '../ui/gameHud.js';
import { mountRoomUi } from '../ui/roomModal.js';

export function initMultiplayerController() {
  const clientState = createClientState();
  const socketClient = createSocketClient();
  const roomService = createRoomService(socketClient);
  const sessionToken = getOrCreateSessionToken();
  window.localStorage.removeItem('boneDice.roomCode');
  let ready = false;
  let autoMatchTimer = null;

  const roomUi = mountRoomUi({
    onCreateRoom: async (payload) => {
      stopAutoMatch();
      await runRoomAction(() => roomService.createRoom({ ...payload, sessionToken }));
    },
    onJoinRoom: async (payload) => {
      stopAutoMatch();
      await runRoomAction(() => roomService.joinRoom({ ...payload, sessionToken }));
    },
    onMatchRoom: async (playerName) => startAutoMatch(playerName),
    onLeaveRoom: async () => {
      stopAutoMatch();
      await runRoomAction(() => roomService.leaveRoom(), { clearOnSuccess: true });
    },
    onReady: async () => {
      ready = !ready;
      await runRoomAction(() => roomService.setReady(ready));
    },
    onStartGame: async () => {
      await runRoomAction(() => roomService.startGame());
    },
  });

  const sendAuthoritativeAction = async (action) => {
    console.log('[MultiCtrl] sendAuthoritativeAction called:', action?.type, action);
    await runRoomAction(() => roomService.sendGameAction(action));
    console.log('[MultiCtrl] sendAuthoritativeAction completed for:', action?.type);
  };
  window.boneDiceLocalGame?.setActionHandler(sendAuthoritativeAction);

  clientState.subscribe((state) => {
    roomUi.render(state);
  });

  const { socket } = socketClient;
  socket.on('connect', () => {
    clientState.setState({ connection: { status: 'connected', socketId: socket.id, lastError: null } });
    roomUi.setConnectionStatus('connected');
  });
  socket.on('disconnect', () => {
    clientState.setState({ connection: { status: 'disconnected', socketId: null } });
    roomUi.setConnectionStatus('disconnected');
  });
  socket.on('connect_error', (error) => {
    clientState.setState({ connection: { status: 'error', lastError: error.message } });
    roomUi.setError('Cannot connect to multiplayer server.');
  });

  socket.on(SERVER_EVENTS.ROOM_JOINED, ({ room, selfPlayerId }) => {
    stopAutoMatch();
    clientState.applyRoom(room, selfPlayerId);
    if (room.status === 'playing') {
      roomUi.hideLobby();
      startLegacyGameFromRoom(room);
      showMultiplayerHud(room);
      applyAuthoritativeGameState(room, room.gameState);
    }
  });
  socket.on(SERVER_EVENTS.ROOM_UPDATED, ({ room }) => {
    clientState.applyRoom(room);
    applyAuthoritativeGameState(room, room.gameState);
  });
  socket.on(SERVER_EVENTS.ROOM_ERROR, (error) => {
    clientState.setState({ connection: { lastError: error.message } });
    roomUi.setError(error.message);
  });
  socket.on(SERVER_EVENTS.HOST_CHANGED, ({ hostPlayerId }) => {
    const state = clientState.getSnapshot();
    clientState.setState({ room: { isHost: state.session.playerId === hostPlayerId } });
  });
  socket.on(SERVER_EVENTS.GAME_STARTED, ({ room, initialGameState }) => {
    stopAutoMatch();
    clientState.applyRoom(room);
    clientState.setState({
      game: {
        ...initialGameState,
        mode: 'multiplayer',
      },
      ui: {
        activeScreen: 'hud',
      },
    });
    roomUi.hideLobby();
    applyAuthoritativeGameState(room, initialGameState);
    startLegacyGameFromRoom(room);
    showMultiplayerHud(room);
  });
  socket.on(SERVER_EVENTS.GAME_STATE_UPDATED, ({ room, gameState }) => {
    console.log('[MultiCtrl] GAME_STATE_UPDATED event received. phase:', gameState?.phase, 'round:', gameState?.roundNumber);
    if (room) clientState.applyRoom(room);
    if (gameState) {
      clientState.setState({ game: { ...gameState, mode: 'multiplayer' } });
      applyAuthoritativeGameState(room ?? clientState.getSnapshot().room, gameState);
    }
  });

  async function runRoomAction(action, options = {}) {
    try {
      clientState.setState({ ui: { pendingAction: true }, connection: { status: socket.connected ? 'connected' : 'connecting' } });
      const response = await action();
      console.log('[MultiCtrl] runRoomAction response:', response?.gameState?.phase, 'round:', response?.gameState?.roundNumber, 'room.gameState:', response?.room?.gameState?.phase);
      if (options.clearOnSuccess) {
        window.boneDiceLocalGame?.exitMultiplayerMode();
        clientState.clearRoom();
      } else if (response.room) {
        clientState.applyRoom(response.room, response.selfPlayerId);
        applyAuthoritativeGameState(response.room, response.room.gameState ?? response.gameState);
      }
      clientState.setState({ ui: { pendingAction: null } });
    } catch (error) {
      console.error('[MultiCtrl] runRoomAction error:', error.message);
      clientState.setState({
        connection: {
          lastError: error.message,
        },
        ui: {
          pendingAction: null,
        },
      });
      roomUi.setError(error.message);
    }
  }

  function startAutoMatch(playerName) {
    if (autoMatchTimer) return;

    clientState.setState({ ui: { isMatching: true, pendingAction: 'match' } });
    roomUi.setStatus('Searching for a public room...');

    const attemptMatch = async () => {
      const state = clientState.getSnapshot();
      if (state.room.code) {
        stopAutoMatch();
        return;
      }

      try {
        const response = await roomService.matchRoom({ playerName, sessionToken });
        if (response.room) {
          stopAutoMatch();
          clientState.applyRoom(response.room, response.selfPlayerId);
          roomUi.setStatus('Matched. Joined public room.');
          return;
        }
        if (response.matched === false) {
          roomUi.setStatus('No public room yet. Still searching...');
        }
      } catch (error) {
        roomUi.setStatus(`${error.message} Retrying...`);
      }
    };

    attemptMatch();
    autoMatchTimer = window.setInterval(attemptMatch, 2500);
  }

  function stopAutoMatch() {
    if (autoMatchTimer) {
      window.clearInterval(autoMatchTimer);
      autoMatchTimer = null;
    }
    clientState.setState({ ui: { isMatching: false, pendingAction: null } });
  }

  function startLegacyGameFromRoom(room) {
    if (!room?.settings) return;
    const selfPlayerId = clientState.getSnapshot().session.playerId;
    if (window.boneDiceLocalGame?.startFromRoom) {
      window.boneDiceLocalGame.setActionHandler(sendAuthoritativeAction);
      window.boneDiceLocalGame.startFromRoom(room, selfPlayerId);
      return;
    }

    setSelectValue('config-players', Math.max(2, Math.min(6, room.players.length)));
    setSelectValue('config-dice', room.settings.dicePerPlayer);
    setSelectValue('config-lives', room.settings.lives);
    document.getElementById('btn-start')?.click();
  }

  function setSelectValue(id, value) {
    const select = document.getElementById(id);
    if (!select) return;
    const normalized = String(value);
    if (Array.from(select.options).some((option) => option.value === normalized)) {
      select.value = normalized;
    }
  }

  function applyAuthoritativeGameState(room, gameState) {
    if (!room || !gameState) return;
    const state = clientState.getSnapshot();
    window.boneDiceLocalGame?.applyServerState?.({
      room,
      gameState,
      selfPlayerId: state.session.playerId,
    });
  }

  function getOrCreateSessionToken() {
    const existing = window.localStorage.getItem('boneDice.sessionToken');
    if (existing) return existing;
    const token = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    window.localStorage.setItem('boneDice.sessionToken', token);
    return token;
  }

  return {
    clientState,
    socketClient,
    roomService,
  };
}
