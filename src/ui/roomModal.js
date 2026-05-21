import { renderPlayerList } from './playerList.js';

export function mountRoomUi(callbacks) {
  const localStartButton = document.getElementById('btn-start');
  const uiLayer = document.getElementById('ui-layer');
  if (!localStartButton || !uiLayer) {
    throw new Error('Required lobby DOM nodes are missing.');
  }

  localStartButton.textContent = 'Local Game Start';

  const nameInput = document.createElement('input');
  nameInput.id = 'mp-player-name';
  nameInput.className = 'mp-player-name';
  nameInput.maxLength = 20;
  nameInput.placeholder = 'Guest name';
  nameInput.value = `Guest-${Math.floor(1000 + Math.random() * 9000)}`;
  localStartButton.insertAdjacentElement('beforebegin', nameInput);

  const actions = document.createElement('div');
  actions.className = 'mp-menu-actions';
  actions.innerHTML = `
    <button id="mp-create-room" class="btn mp-secondary-btn" type="button">Create Room</button>
    <button id="mp-join-room" class="btn mp-secondary-btn" type="button">Join Room</button>
    <button id="mp-match-room" class="btn mp-secondary-btn" type="button">Auto Match</button>
  `;
  localStartButton.insertAdjacentElement('afterend', actions);

  uiLayer.insertAdjacentHTML(
    'beforeend',
    `
      <div id="mp-create-modal" class="mp-modal hidden">
        <form id="mp-create-form" class="mp-panel">
          <h2>Create Room</h2>
          <div class="mp-field">
            <label for="mp-max-players">Max players</label>
            <select id="mp-max-players">
              <option value="2">2</option>
              <option value="3">3</option>
              <option value="4" selected>4</option>
              <option value="5">5</option>
              <option value="6">6</option>
            </select>
          </div>
          <div class="mp-field">
            <label for="mp-dice">Dice per player</label>
            <select id="mp-dice">
              <option value="3">3</option>
              <option value="4">4</option>
              <option value="5" selected>5</option>
              <option value="6">6</option>
            </select>
          </div>
          <div class="mp-field">
            <label for="mp-lives">Lives</label>
            <select id="mp-lives">
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3" selected>3</option>
              <option value="4">4</option>
              <option value="5">5</option>
            </select>
          </div>
          <div class="mp-field">
            <label for="mp-visibility">Visibility</label>
            <select id="mp-visibility">
              <option value="public" selected>Public</option>
              <option value="private">Private</option>
            </select>
          </div>
          <div class="mp-actions">
            <button class="btn" type="submit">Create</button>
            <button id="mp-create-cancel" class="btn btn-danger" type="button">Cancel</button>
          </div>
          <div id="mp-create-status" class="mp-status"></div>
        </form>
      </div>

      <div id="mp-join-modal" class="mp-modal hidden">
        <form id="mp-join-form" class="mp-panel">
          <h2>Join Room</h2>
          <div class="mp-field">
            <label for="mp-room-code-input">Room code</label>
            <input id="mp-room-code-input" maxlength="8" autocomplete="off" placeholder="ABC123" />
          </div>
          <div class="mp-actions">
            <button class="btn" type="submit">Join</button>
            <button id="mp-join-cancel" class="btn btn-danger" type="button">Cancel</button>
          </div>
          <div id="mp-join-status" class="mp-status"></div>
        </form>
      </div>

      <div id="mp-lobby-panel" class="mp-lobby-panel hidden">
        <section class="mp-panel">
          <h2>Room Lobby</h2>
          <div>Code <span id="mp-lobby-code" class="mp-room-code"></span></div>
          <div id="mp-room-meta" class="mp-room-meta"></div>
          <div id="mp-player-list" class="mp-player-list"></div>
          <div class="mp-actions">
            <button id="mp-ready" class="btn" type="button">Ready</button>
            <button id="mp-start-game" class="btn" type="button">Start</button>
            <button id="mp-leave-room" class="btn btn-danger" type="button">Leave</button>
          </div>
          <div id="mp-lobby-status" class="mp-status"></div>
        </section>
      </div>
    `,
  );

  const createModal = document.getElementById('mp-create-modal');
  const joinModal = document.getElementById('mp-join-modal');
  const lobbyPanel = document.getElementById('mp-lobby-panel');

  document.getElementById('mp-create-room').addEventListener('click', () => show(createModal));
  document.getElementById('mp-join-room').addEventListener('click', () => show(joinModal));
  const matchButton = document.getElementById('mp-match-room');
  matchButton.addEventListener('click', () => {
    setStatus('Matching public room...');
    callbacks.onMatchRoom(getPlayerName());
  });
  document.getElementById('mp-create-cancel').addEventListener('click', () => hide(createModal));
  document.getElementById('mp-join-cancel').addEventListener('click', () => hide(joinModal));

  document.getElementById('mp-create-form').addEventListener('submit', (event) => {
    event.preventDefault();
    setStatus('Creating room...');
    callbacks.onCreateRoom({
      playerName: getPlayerName(),
      visibility: document.getElementById('mp-visibility').value,
      settings: {
        maxPlayers: document.getElementById('mp-max-players').value,
        dicePerPlayer: document.getElementById('mp-dice').value,
        lives: document.getElementById('mp-lives').value,
      },
    });
  });

  document.getElementById('mp-join-form').addEventListener('submit', (event) => {
    event.preventDefault();
    setStatus('Joining room...');
    callbacks.onJoinRoom({
      playerName: getPlayerName(),
      roomCode: document.getElementById('mp-room-code-input').value,
    });
  });

  document.getElementById('mp-leave-room').addEventListener('click', callbacks.onLeaveRoom);
  document.getElementById('mp-ready').addEventListener('click', () => callbacks.onReady());
  document.getElementById('mp-start-game').addEventListener('click', callbacks.onStartGame);

  return {
    render(state) {
      renderLobby(state, lobbyPanel);
      if (state.room.code && state.room.status === 'lobby') {
        hide(createModal);
        hide(joinModal);
        show(lobbyPanel);
      } else {
        hide(lobbyPanel);
      }
      matchButton.textContent = state.ui.isMatching ? 'Matching...' : 'Auto Match';
      matchButton.disabled = Boolean(state.room.code);
    },
    setError(message) {
      setStatus(message);
    },
    setStatus(message) {
      setStatus(message);
    },
    setConnectionStatus(status) {
      const statusText = status === 'connected' ? '' : `Socket ${status}. Start server on port 3001.`;
      setStatus(statusText);
    },
    hideLobby() {
      hide(lobbyPanel);
    },
  };
}

function renderLobby(state, lobbyPanel) {
  if (!state.room.code || !lobbyPanel) return;

  const room = state.room;
  document.getElementById('mp-lobby-code').textContent = room.code;
  document.getElementById('mp-room-meta').innerHTML = `
    <span>${room.visibility}</span>
    <span>${room.players.length}/${room.settings.maxPlayers} players</span>
    <span>${room.settings.dicePerPlayer} dice · ${room.settings.lives} lives</span>
  `;
  renderPlayerList(document.getElementById('mp-player-list'), room, state.session.playerId);
  const allNonHostReady = room.players
    .filter((player) => player.playerId !== room.hostPlayerId)
    .every((player) => player.status === 'ready');
  const canStart = room.isHost && room.status === 'lobby' && room.players.length >= 2 && allNonHostReady;
  document.getElementById('mp-start-game').disabled = !canStart;
  document.getElementById('mp-lobby-status').textContent = getLobbyStatus(room);
}

function getLobbyStatus(room) {
  if (!room.isHost) return 'Waiting for host.';
  if (room.players.length < 2) return 'Waiting for another player before starting.';
  if (room.players.some((player) => player.playerId !== room.hostPlayerId && player.status !== 'ready')) {
    return 'Waiting for all guests to ready up.';
  }
  return 'You are the host.';
}

function getPlayerName() {
  return document.getElementById('mp-player-name')?.value?.trim() || 'Guest';
}

function show(element) {
  element?.classList.remove('hidden');
}

function hide(element) {
  element?.classList.add('hidden');
}

function setStatus(message) {
  ['mp-create-status', 'mp-join-status', 'mp-lobby-status'].forEach((id) => {
    const element = document.getElementById(id);
    if (element) element.textContent = message ?? '';
  });
}
