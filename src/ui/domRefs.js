export function getDomRefs() {
  return {
    uiLayer: document.getElementById('ui-layer'),
    mainMenu: document.getElementById('main-menu'),
    gameHud: document.getElementById('game-hud'),
    eventLog: document.getElementById('event-log'),
    gameInfo: document.getElementById('game-info'),
    localStartButton: document.getElementById('btn-start'),
  };
}
