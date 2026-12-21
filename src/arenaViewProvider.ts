import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import {
  ArenaSettings,
  ExtensionToWebviewMessage,
  MoveSequence,
  SpriteAssetUrls,
  SpriteSheetMeta,
  WebviewToExtensionMessage,
} from './protocol';

interface WebviewTarget {
  webview: vscode.Webview;
  visible: boolean;
}

export class ArenaViewProvider
  implements vscode.WebviewViewProvider, vscode.WebviewPanelSerializer
{
  public static readonly sidebarViewType = 'dbzArena.arenaView';
  public static readonly panelViewType = 'dbzArena.panelView';
  public static readonly editorPanelType = 'dbzArena.panel';

  private readonly targets = new Set<WebviewTarget>();
  private readonly gokuMeta: SpriteSheetMeta;
  private readonly vegetaMeta: SpriteSheetMeta;
  private editorPanel: vscode.WebviewPanel | undefined;
  private paused = false;

  constructor(private readonly extensionUri: vscode.Uri) {
    const spritesDir = path.join(extensionUri.fsPath, 'media', 'sprites');
    this.gokuMeta = JSON.parse(
      fs.readFileSync(path.join(spritesDir, 'goku_ssj2.json'), 'utf8')
    ) as SpriteSheetMeta;
    this.vegetaMeta = JSON.parse(
      fs.readFileSync(path.join(spritesDir, 'vegeta_ssj2.json'), 'utf8')
    ) as SpriteSheetMeta;
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    webviewView.webview.options = this.webviewOptions();

    const target: WebviewTarget = {
      webview: webviewView.webview,
      visible: webviewView.visible,
    };
    this.targets.add(target);

    webviewView.webview.html = this.buildHtml(webviewView.webview);

    const msgSub = webviewView.webview.onDidReceiveMessage(
      (msg: WebviewToExtensionMessage) => this.handleMessage(target, msg)
    );

    const visSub = webviewView.onDidChangeVisibility(() => {
      target.visible = webviewView.visible;
      this.postTo(target, { type: 'setVisible', visible: webviewView.visible });
    });

    webviewView.onDidDispose(() => {
      msgSub.dispose();
      visSub.dispose();
      this.targets.delete(target);
    });
  }

  public openEditorTab(beside = false): void {
    if (this.editorPanel) {
      this.editorPanel.reveal(beside ? vscode.ViewColumn.Beside : undefined, false);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      ArenaViewProvider.editorPanelType,
      'DBZ Arena',
      beside
        ? { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }
        : vscode.ViewColumn.Active,
      {
        ...this.webviewOptions(),
        retainContextWhenHidden: true,
      }
    );

    this.attachEditorPanel(panel);
  }

  public async deserializeWebviewPanel(
    webviewPanel: vscode.WebviewPanel,
    _state: unknown
  ): Promise<void> {
    webviewPanel.webview.options = this.webviewOptions();
    this.attachEditorPanel(webviewPanel);
  }

  public triggerMove(move: MoveSequence | 'random'): void {
    this.broadcast({ type: 'triggerMove', move });
  }

  public togglePause(): boolean {
    this.paused = !this.paused;
    this.broadcast({ type: 'setPaused', paused: this.paused });
    return this.paused;
  }

  public pushSettings(): void {
    this.broadcast({ type: 'settings', settings: this.readSettings() });
  }

  public readSettings(): ArenaSettings {
    const cfg = vscode.workspace.getConfiguration('dbzArena');
    const pace = cfg.get<string>('combatPace', 'normal');
    const fps = cfg.get<number>('targetFps', 60);
    const auraOpacity = cfg.get<number>('auraOpacity', 0.85);
    return {
      combatPace: pace === 'calm' || pace === 'intense' ? pace : 'normal',
      targetFps: fps === 30 ? 30 : 60,
      auraOpacity: Math.min(1, Math.max(0.2, auraOpacity)),
      reactToCoding: cfg.get<boolean>('reactToCoding', true),
    };
  }

  private attachEditorPanel(panel: vscode.WebviewPanel): void {
    this.editorPanel = panel;
    panel.title = 'DBZ Arena';
    panel.iconPath = vscode.Uri.joinPath(this.extensionUri, 'media', 'dragonball-icon.svg');

    const target: WebviewTarget = {
      webview: panel.webview,
      visible: panel.visible,
    };
    this.targets.add(target);

    panel.webview.html = this.buildHtml(panel.webview);

    const msgSub = panel.webview.onDidReceiveMessage(
      (msg: WebviewToExtensionMessage) => this.handleMessage(target, msg)
    );

    const visSub = panel.onDidChangeViewState(() => {
      target.visible = panel.visible;
      this.postTo(target, { type: 'setVisible', visible: panel.visible });
    });

    panel.onDidDispose(() => {
      msgSub.dispose();
      visSub.dispose();
      this.targets.delete(target);
      if (this.editorPanel === panel) {
        this.editorPanel = undefined;
      }
    });
  }

  private webviewOptions(): vscode.WebviewOptions {
    return {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.extensionUri, 'dist'),
        vscode.Uri.joinPath(this.extensionUri, 'media'),
      ],
    };
  }

  private handleMessage(target: WebviewTarget, msg: WebviewToExtensionMessage): void {
    if (msg.type === 'ready') {
      this.postTo(target, {
        type: 'init',
        assets: this.buildAssetUrls(target.webview),
        gokuMeta: this.gokuMeta,
        vegetaMeta: this.vegetaMeta,
        settings: this.readSettings(),
        paused: this.paused,
      });
      this.postTo(target, { type: 'setVisible', visible: target.visible });
    } else if (msg.type === 'error') {
      void vscode.window.showErrorMessage(`DBZ Arena: ${msg.message}`);
    }
  }

  private broadcast(msg: ExtensionToWebviewMessage): void {
    for (const target of this.targets) {
      this.postTo(target, msg);
    }
  }

  private postTo(target: WebviewTarget, msg: ExtensionToWebviewMessage): void {
    void target.webview.postMessage(msg);
  }

  private buildAssetUrls(webview: vscode.Webview): SpriteAssetUrls {
    const uri = (file: string) =>
      webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'media', 'sprites', file)).toString();

    return {
      goku: uri('goku_ssj2.png'),
      vegeta: uri('vegeta_ssj2.png'),
      auraDark: uri('ssj2_aura_dark.png'),
      auraLight: uri('ssj2_aura_light.png'),
      kameDark: uri('beam_kame_dark.png'),
      kameLight: uri('beam_kame_light.png'),
      ffDark: uri('beam_ff_dark.png'),
      ffLight: uri('beam_ff_light.png'),
      galickDark: uri('beam_galick_dark.png'),
      galickLight: uri('beam_galick_light.png'),
      clashDark: uri('beam_clash_dark.png'),
      clashLight: uri('beam_clash_light.png'),
    };
  }

  private buildHtml(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('hex');
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'media', 'arena.css')
    );
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview.js')
    );

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';" />
  <link rel="stylesheet" href="${styleUri}" />
  <title>DBZ Arena</title>
</head>
<body>
  <div id="arena-root">
    <canvas id="arena"></canvas>
    <div id="pause-indicator">PAUSED</div>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
