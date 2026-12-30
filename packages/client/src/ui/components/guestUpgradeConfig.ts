export type GuestUpgradeContext = 'club_create' | 'global_chat' | 'club_chat' | 'dm_chat';

export interface GuestUpgradeContextCopy {
  readonly badge: string;
  readonly registerTitle: string;
  readonly loginTitle: string;
  readonly subtitle: string;
}

export const GUEST_UPGRADE_CONTEXT_COPY: Readonly<
  Record<GuestUpgradeContext, GuestUpgradeContextCopy>
> = {
  club_create: {
    badge: 'ACCESO DE CLUB',
    registerTitle: 'Crea tu cuenta para fundar un Club',
    loginTitle: 'Inicia sesión para fundar un Club',
    subtitle: 'Guarda tu progreso, sube a Nivel 3 y funda tu franquicia sin salir del lobby.'
  },
  global_chat: {
    badge: 'CHAT GLOBAL',
    registerTitle: 'Crea tu cuenta para usar el Chat Global',
    loginTitle: 'Inicia sesión para escribir en Global',
    subtitle: 'Recluta rivales en Canal 1–3 y conserva tu conversación abierta.'
  },
  club_chat: {
    badge: 'CHAT DE CLUB',
    registerTitle: 'Crea tu cuenta para el Chat de Club',
    loginTitle: 'Inicia sesión para entrar al Chat de Club',
    subtitle: 'Únete a un club oficial y coordina partidos en tiempo real con tu plantel.'
  },
  dm_chat: {
    badge: 'MENSAJES PRIVADOS',
    registerTitle: 'Crea tu cuenta para enviar Mensajes Privados',
    loginTitle: 'Inicia sesión para usar Mensajes Privados',
    subtitle: 'Agrega amigos y envía mensajes directos sin abandonar tu sesión actual.'
  }
};
