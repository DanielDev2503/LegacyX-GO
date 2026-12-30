import * as path from 'node:path';
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BrowserWindow as ElectronBrowserWindow } from 'electron';
import {
  isSteamDeckEnvironment,
  resolveClientDistPath,
  resolvePreloadPath,
  shouldEnableAutoUpdater
} from './runtime.js';
import { initSteamworks, getSteamClient } from './steam.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

async function checkForDesktopUpdates(isPackaged: boolean): Promise<void> {
  if (!shouldEnableAutoUpdater(isPackaged, process.env)) {
    return;
  }

  try {
    const { autoUpdater } = await import('electron-updater');
    await autoUpdater.checkForUpdatesAndNotify();
  } catch (err) {
    console.error('[Desktop] Auto-updater check failed:', err);
  }
}

// Intentar importar Electron dinámicamente si está presente
async function bootstrap() {
  try {
    const { app, BrowserWindow, ipcMain } = await import('electron');

    // Optimizaciones de Gamepad y Renderizado a alta tasa de refresco
    app.commandLine.appendSwitch('enable-gamepad-button-axis-events');
    app.commandLine.appendSwitch('disable-frame-rate-limit');
    app.commandLine.appendSwitch('disable-gpu-vsync');

    // Handlers IPC para Steamworks (registrados una sola vez)
    ipcMain.handle('steam:getInfo', async () => {
      const steam = getSteamClient();
      return {
        isInitialized: steam.isInitialized,
        steamId: steam.steamId,
        name: steam.name
      };
    });

    ipcMain.handle('steam:unlockAchievement', async (_event, name: string) => {
      const steam = getSteamClient();
      return steam.unlockAchievement(name);
    });

    let mainWindow: ElectronBrowserWindow | null = null;

    async function createWindow() {
      // Inicializar Steamworks en arranque usando STEAM_APP_ID del entorno
      await initSteamworks();

      const isDev = process.env.NODE_ENV === 'development';
      const isSteamDeck = isSteamDeckEnvironment(process.env);

      mainWindow = new BrowserWindow({
        width: 1280,
        height: 720,
        fullscreen: isSteamDeck || !isDev,
        frame: false,
        backgroundColor: '#0b0e14',
        webPreferences: {
          preload: resolvePreloadPath(currentDir),
          nodeIntegration: false,
          contextIsolation: true,
          backgroundThrottling: false // No pausar física en segundo plano
        }
      });

      // Cargar cliente web empaquetado o servidor local Vite
      const clientDist = resolveClientDistPath(currentDir, {
        isPackaged: app.isPackaged,
        resourcesPath: process.resourcesPath
      });
      if (fs.existsSync(clientDist)) {
        await mainWindow.loadFile(clientDist);
      } else {
        await mainWindow.loadURL('http://localhost:5173');
      }

      mainWindow.on('closed', () => {
        mainWindow = null;
      });

      void checkForDesktopUpdates(app.isPackaged);
    }

    app
      .whenReady()
      .then(createWindow)
      .catch((err) => {
        console.error('[Desktop] Failed to create Electron window:', err);
        process.exit(1);
      });

    app.on('window-all-closed', () => {
      getSteamClient().shutdown();
      if (process.platform !== 'darwin') {
        app.quit();
      }
    });

    app.on('activate', () => {
      if (mainWindow === null) {
        void createWindow();
      }
    });
  } catch (err) {
    console.error('[Desktop] Failed to initialize Electron runtime:', err);
    process.exit(1);
  }
}

void bootstrap();
