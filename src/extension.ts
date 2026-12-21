import * as vscode from 'vscode';
import { ArenaViewProvider } from './arenaViewProvider';
import { MoveSequence } from './protocol';

export function activate(context: vscode.ExtensionContext): void {
  const provider = new ArenaViewProvider(context.extensionUri);

  // Register Explorer Sidebar View, Bottom Panel Tab View, and persistent Editor Tab serializer
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(ArenaViewProvider.sidebarViewType, provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.window.registerWebviewViewProvider(ArenaViewProvider.panelViewType, provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.window.registerWebviewPanelSerializer(ArenaViewProvider.editorPanelType, provider)
  );

  // Quick-launch Status Bar button to open/focus DBZ Arena directly as a VS Code Editor Tab
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.text = '$(flame) DBZ Arena';
  statusBarItem.tooltip = 'Open DBZ Arena (Goku vs Vegeta SSJ2) in a VS Code Tab';
  statusBarItem.command = 'dbzArena.openTab';

  const syncStatusBar = (): void => {
    const show = vscode.workspace
      .getConfiguration('dbzArena')
      .get<boolean>('showStatusBarButton', true);
    if (show) {
      statusBarItem.show();
    } else {
      statusBarItem.hide();
    }
  };
  syncStatusBar();
  context.subscriptions.push(statusBarItem);

  const moveCommands: Array<[string, MoveSequence | 'random']> = [
    ['dbzArena.beamStruggle', 'beam_struggle'],
    ['dbzArena.randomUltimate', 'random'],
    ['dbzArena.superKamehameha', 'kamehameha'],
    ['dbzArena.instantKamehameha', 'instant_kame'],
    ['dbzArena.finalFlash', 'final_flash'],
    ['dbzArena.galickGun', 'galick'],
    ['dbzArena.bigBangAttack', 'big_bang'],
    ['dbzArena.kiBarrage', 'ki_volley'],
    ['dbzArena.zVanishClash', 'z_vanish_duel'],
    ['dbzArena.rushCombo', 'rush_combo'],
    ['dbzArena.aerialChase', 'aerial_chase'],
    ['dbzArena.flurryClash', 'flurry_clash'],
    ['dbzArena.powerUp', 'powerup'],
  ];

  for (const [commandId, move] of moveCommands) {
    context.subscriptions.push(
      vscode.commands.registerCommand(commandId, () => {
        provider.triggerMove(move);
      })
    );
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('dbzArena.togglePause', () => {
      provider.togglePause();
    }),
    vscode.commands.registerCommand('dbzArena.openTab', () => {
      provider.openEditorTab(false);
    }),
    vscode.commands.registerCommand('dbzArena.openTabBeside', () => {
      provider.openEditorTab(true);
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('dbzArena')) {
        provider.pushSettings();
        syncStatusBar();
      }
    })
  );

  // Subtle coding integration: saving a file triggers an energetic SSJ2 exchange (rate-limited)
  let lastSaveReaction = 0;
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(() => {
      const settings = provider.readSettings();
      if (!settings.reactToCoding) {
        return;
      }
      const now = Date.now();
      if (now - lastSaveReaction < 5000) {
        return;
      }
      lastSaveReaction = now;
      provider.triggerMove('random');
    })
  );
}

export function deactivate(): void {
  // All listeners, status bar item & views are disposed automatically via context.subscriptions
}
