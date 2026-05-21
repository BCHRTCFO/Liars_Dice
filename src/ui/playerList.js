export function renderPlayerList(container, room, selfPlayerId) {
  if (!container) return;
  if (!room) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = room.players
    .map((player) => {
      const isHost = player.playerId === room.hostPlayerId;
      const isSelf = player.playerId === selfPlayerId;
      const initial = player.name?.[0] ?? 'G';
      const status = formatStatus(player.status);
      return `
        <div class="mp-player-card">
          <div class="mp-avatar">${escapeHtml(initial)}</div>
          <div>
            <div class="mp-player-name-line">${escapeHtml(player.name)}${isSelf ? ' (You)' : ''}</div>
            <div class="mp-player-sub">${escapeHtml(player.avatar)} · ${status}</div>
          </div>
          ${isHost ? '<span class="mp-badge">HOST</span>' : '<span class="mp-badge">GUEST</span>'}
        </div>
      `;
    })
    .join('');
}

function formatStatus(status) {
  if (status === 'ready') return 'Ready';
  if (status === 'playing') return 'Playing';
  if (status === 'disconnected') return 'Disconnected';
  return 'Connected';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
