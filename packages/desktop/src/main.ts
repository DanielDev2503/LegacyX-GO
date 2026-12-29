import * as path from 'node:path';
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BrowserWindow as ElectronBrowserWindow } from 'electron';
import { isSteamDeckEnvironment, resolveClientDistPath, resolvePreloadPath } from './runtime.js';
import { initSteamworks, getSteamClient } from './steam.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

// Intentar importar Electron dinámicamente si está presente
async function bootstrap() {
  try {
    const { app, BrowserWindow, ipcMain } = await import('electron');

    // Optimizaciones de Gamepad y Renderizado a alta tasa de refresco
    app.commandLine.appendSwitch('enable-gamepad-button-axis-events');
    app.commandLine.appendSwitch('disable-frame-rate-limit');
    app.commandLine.appendSwitch('disable-gpu-vsync');

    let mainWindow: ElectronBrowserWindow | null = null;

    async function createWindow() {
      // Inicializar Steamworks en arranque
      await initSteamworks(480);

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

      // Handlers IPC para Steamworks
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

      // Cargar cliente web empaquetado o servidor local Vite
      const clientDist = resolveClientDistPath(currentDir);
      if (fs.existsSync(clientDist)) {
        mainWindow.loadFile(clientDist);
      } else {
        mainWindow.loadURL('http://localhost:5173');
      }

      mainWindow.on('closed', () => {
        mainWindow = null;
      });
    }

    app
      .whenReady()
      .then(createWindow)
      .catch((err) => {
        console.error('[Desktop] Failed to create Electron window:', err);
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
  }
}

void bootstrap();
