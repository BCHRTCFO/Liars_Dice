export function showScreen(screenName) {
  const screens = {
    menu: document.getElementById('main-menu'),
    hud: document.getElementById('game-hud'),
    result: document.getElementById('round-result-screen'),
    gameOver: document.getElementById('game-over-screen'),
    pause: document.getElementById('pause-screen'),
  };

  Object.values(screens).forEach((screen) => screen?.classList.add('hidden'));
  screens[screenName]?.classList.remove('hidden');
}
