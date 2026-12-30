import { i18nState } from './locale.svelte.js';
import { gatekeeperEs } from './namespaces/gatekeeper/es.js';
import { lobbyEs } from './namespaces/lobby/es.js';
import { hudEs } from './namespaces/hud/es.js';
import { settingsEs } from './namespaces/settings/es.js';
import { cosmeticsEs } from './namespaces/cosmetics/es.js';
import { legalEs } from './namespaces/legal/es.js';
import { errorsEs } from './namespaces/errors/es.js';

let bootstrapped = false;

export function bootstrapGameplayI18n(): void {
  if (!bootstrapped) {
    bootstrapped = true;
    i18nState.registerNamespaceFallback('gatekeeper', gatekeeperEs);
    i18nState.registerNamespaceFallback('lobby', lobbyEs);
    i18nState.registerNamespaceFallback('hud', hudEs);
    i18nState.registerNamespaceFallback('settings', settingsEs);
    i18nState.registerNamespaceFallback('cosmetics', cosmeticsEs);
    i18nState.registerNamespaceFallback('legal', legalEs);
    i18nState.registerNamespaceFallback('errors', errorsEs);
  }
  void i18nState.loadGameplayNamespaces();
  void i18nState.loadNamespace('legal');
}

export function getPortraitRotateCopy(locale: string): {
  title: string;
  desc: string;
  btn: string;
} {
  if (locale === 'en') {
    return {
      title: 'Rotate your device to landscape',
      desc: 'LegacyX-GO plays best in landscape orientation.',
      btn: 'Lock Landscape'
    };
  }
  if (locale === 'pt') {
    return {
      title: 'Gire seu dispositivo para horizontal',
      desc: 'LegacyX-GO funciona melhor na orientação horizontal.',
      btn: 'Bloquear Horizontal'
    };
  }
  return {
    title: 'Gira tu dispositivo a horizontal',
    desc: 'LegacyX-GO funciona en orientación horizontal (landscape).',
    btn: 'Bloquear Horizontal'
  };
}
