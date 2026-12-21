import {
  ExtensionToWebviewMessage,
  SpriteAssetUrls,
  SpriteSheetMeta,
  WebviewToExtensionMessage,
} from '../protocol';
import { DbzArenaEngine } from './engine';
import { LoadedAssets } from './types';

declare function acquireVsCodeApi(): {
  postMessage(message: WebviewToExtensionMessage): void;
};

const vscode = acquireVsCodeApi();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite asset: ${src}`));
    img.src = src;
  });
}

async function loadAllAssets(
  urls: SpriteAssetUrls,
  gokuMeta: SpriteSheetMeta,
  vegetaMeta: SpriteSheetMeta
): Promise<LoadedAssets> {
  const [
    goku,
    vegeta,
    auraDark,
    auraLight,
    kameDark,
    kameLight,
    ffDark,
    ffLight,
    galickDark,
    galickLight,
    clashDark,
    clashLight,
  ] = await Promise.all([
    loadImage(urls.goku),
    loadImage(urls.vegeta),
    loadImage(urls.auraDark),
    loadImage(urls.auraLight),
    loadImage(urls.kameDark),
    loadImage(urls.kameLight),
    loadImage(urls.ffDark),
    loadImage(urls.ffLight),
    loadImage(urls.galickDark),
    loadImage(urls.galickLight),
    loadImage(urls.clashDark),
    loadImage(urls.clashLight),
  ]);

  return {
    goku,
    vegeta,
    gokuMeta,
    vegetaMeta,
    aura: {
      dark: auraDark,
      light: auraLight,
      frames: 4,
      frameW: 112,
      frameH: 128,
    },
    beams: {
      kame: { dark: kameDark, light: kameLight },
      ff: { dark: ffDark, light: ffLight },
      galick: { dark: galickDark, light: galickLight },
      clash: { dark: clashDark, light: clashLight },
    },
  };
}

function detectLightTheme(): boolean {
  const cls = document.body.classList;
  return cls.contains('vscode-light') || cls.contains('vscode-high-contrast-light');
}

function bootstrap(): void {
  const root = document.getElementById('arena-root');
  const canvas = document.getElementById('arena') as HTMLCanvasElement | null;
  const pauseIndicator = document.getElementById('pause-indicator');

  if (!root || !canvas || !pauseIndicator) {
    vscode.postMessage({ type: 'error', message: 'Arena DOM elements missing' });
    return;
  }

  let engine: DbzArenaEngine | null = null;

  const setPauseUI = (paused: boolean): void => {
    pauseIndicator.classList.toggle('visible', paused);
  };

  // Live VS Code Dark/Light theme change watcher
  const themeObserver = new MutationObserver(() => {
    engine?.setTheme(detectLightTheme());
  });
  themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // Live responsive resize watcher (handles narrow Sidebar <-> wide Panel dragging seamlessly)
  const resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    if (!entry || !engine) {
      return;
    }
    const { width, height } = entry.contentRect;
    if (width > 0 && height > 0) {
      engine.resize(width, height);
    }
  });
  resizeObserver.observe(root);

  document.addEventListener('visibilitychange', () => {
    engine?.setVisible(document.visibilityState === 'visible');
  });

  // Tactile click interaction: clicking the arena triggers a random SSJ2 ultimate!
  canvas.addEventListener('click', () => {
    engine?.triggerMove('random');
  });

  window.addEventListener('message', async (event: MessageEvent<ExtensionToWebviewMessage>) => {
    const msg = event.data;
    if (!msg) {
      return;
    }
    if (msg.type === 'init') {
      try {
        const assets = await loadAllAssets(msg.assets, msg.gokuMeta, msg.vegetaMeta);
        engine?.destroy();
        engine = new DbzArenaEngine(canvas, assets, msg.settings);
        engine.setTheme(detectLightTheme());
        engine.resize(root.clientWidth || 280, root.clientHeight || 240);
        engine.setPaused(msg.paused);
        setPauseUI(msg.paused);
        engine.start();
      } catch (err) {
        vscode.postMessage({
          type: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    } else if (msg.type === 'settings') {
      engine?.setSettings(msg.settings);
    } else if (msg.type === 'triggerMove') {
      engine?.triggerMove(msg.move);
    } else if (msg.type === 'setPaused') {
      engine?.setPaused(msg.paused);
      setPauseUI(msg.paused);
    } else if (msg.type === 'setVisible') {
      engine?.setVisible(msg.visible);
    }
  });

  vscode.postMessage({ type: 'ready' });
}

bootstrap();
