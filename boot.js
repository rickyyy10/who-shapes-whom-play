// The title screen opens immediately and mounts its live 3D Zelda woodland diorama asynchronously.
(() => {
  import('./title-stage.js?v=58').catch(() => {});
  const title = document.querySelector('#titleView');
  const setup = document.querySelector('#setupView');
  const begin = document.querySelector('#beginGame');
  const keyboardTest = new URLSearchParams(location.search).get('mode') === 'keyboard-test';
  const gamepadSetup = new URLSearchParams(location.search).get('mode') === 'gamepad';
  const watchBridge = !keyboardTest && ['127.0.0.1', 'localhost'].includes(location.hostname)
    && location.pathname.startsWith('/game/');
  const fullscreen = document.querySelector('#titleFullscreen');
  fullscreen.hidden = !document.fullscreenEnabled;
  fullscreen.addEventListener('click', async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  });
  document.addEventListener('fullscreenchange', () => {
    fullscreen.querySelector('span').textContent = document.fullscreenElement ? '退出全屏' : '全屏';
  });

  async function enterSetup() {
    begin.disabled = true;
    title.hidden = true;
    setup.hidden = false;
    const pairing = document.querySelector('#watchPreflight');
    const status = document.querySelector('#startStatus');
    pairing.hidden = true;
    if (keyboardTest) status.textContent = '正在准备键盘体验…';
    else status.textContent = '正在准备游戏…';
    document.documentElement.dataset.gameStartup = 'loading';
    try {
      const game = await import('./app.js?v=83');
      status.textContent = '';
      game.enableStartup({watchBridge,gamepadSetup});
      document.documentElement.dataset.gameStartup = 'ready';
    } catch (error) {
      console.error('Game startup failed:', error);
      document.documentElement.dataset.gameStartup = 'failed';
      pairing.hidden = true;
      status.textContent = '';
      document.querySelector('#startupError').hidden = false;
    }
  }
  if (keyboardTest || gamepadSetup) enterSetup();
  else begin.addEventListener('click', enterSetup, {once:true});
})();
