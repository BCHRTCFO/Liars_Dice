export function appendGameLog(message, type = 'turn') {
  const eventLog = document.getElementById('event-log');
  if (!eventLog) return;

  const entry = document.createElement('div');
  entry.className = `log-entry ${type}`;
  entry.textContent = message;
  eventLog.appendChild(entry);
  eventLog.scrollTop = eventLog.scrollHeight;
  if (eventLog.children.length > 6) eventLog.removeChild(eventLog.firstChild);
}

export function showMultiplayerHud(room) {
  document.getElementById('main-menu')?.classList.add('hidden');
  document.getElementById('round-result-screen')?.classList.add('hidden');
  document.getElementById('game-over-screen')?.classList.add('hidden');
  document.getElementById('pause-screen')?.classList.add('hidden');
  document.getElementById('game-hud')?.classList.remove('hidden');

  const gameInfo = document.getElementById('game-info');
  if (gameInfo) {
    gameInfo.textContent = `Multiplayer Room ${room.code} | ${room.players.length}/${room.settings.maxPlayers}`;
  }
  appendGameLog('Multiplayer room started. Gameplay sync layer is ready.', 'turn');
}
