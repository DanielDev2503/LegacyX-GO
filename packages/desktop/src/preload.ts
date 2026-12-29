/**
 * Preload Script seguro para Electron
 * Expone la API de plataforma, mandos y Steam al contexto de la UI en el renderizador.
 */

export interface DesktopAPI {
  platform: string;
  isSteamDeck: boolean;
  getSteamInfo: () => Promise<{ isInitialized: boolean; steamId?: string; name?: string }>;
  unlockAchievement: (name: string) => Promise<boolean>;
}

// Inyección segura en el contexto del navegador
try {
  const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron');

  const isSteamDeck = process.env.SteamAppId !== undefined || process.env.SteamDeck === '1';

  contextBridge.exposeInMainWorld('desktopAPI', {
    platform: process.platform,
    isSteamDeck,
    getSteamInfo: () => ipcRenderer.invoke('steam:getInfo'),
    unlockAchievement: (name: string) => ipcRenderer.invoke('steam:unlockAchievement', name)
  });
} catch (err) {
  console.error('[Desktop Preload] Failed to expose desktopAPI:', err);
}
