import type { SeoGuideSlug, SupportedLocale } from '../routing/appRoutes.js';

export interface GuideCardCopy {
  slug: SeoGuideSlug;
  badge: string;
  title: string;
  summary: string;
  cta: string;
}

export interface FaqEntry {
  q: string;
  a: string;
}

export interface LocaleBundle {
  code: SupportedLocale;
  label: string;
  nav: {
    guides: string;
    haxball: string;
    howto: string;
    devlog: string;
    about: string;
    contact: string;
    legal: string;
    play: string;
  };
  hero: {
    badge: string;
    title: string;
    subtitle: string;
    ctaPrimary: string;
    ctaDiscord: string;
    pills: readonly string[];
    demoLabel: string;
  };
  modes: {
    heading: string;
    intro: string;
    items: ReadonlyArray<{ badge: string; title: string; detail: string }>;
  };
  features: {
    heading: string;
    intro: string;
    items: ReadonlyArray<{ title: string; detail: string }>;
  };
  guidesSection: {
    heading: string;
    subtitle: string;
    cards: readonly GuideCardCopy[];
  };
  faq: {
    heading: string;
    items: readonly FaqEntry[];
  };
  oauth: {
    heading: string;
    summary: string;
    purposes: readonly string[];
    footerBefore: string;
    deleteLink: string;
    footerMid: string;
    privacyLink: string;
  };
  footer: {
    about: string;
    contact: string;
    devlog: string;
    privacy: string;
    terms: string;
    cookies: string;
    legalCenter: string;
    deleteAccount: string;
    community: string;
  };
  gatekeeper: {
    subtitle: string;
    guestTitle: string;
    guestBadge: string;
    guestWarning: string;
    guestNickLabel: string;
    guestPlayPrefix: string;
    accountTitle: string;
    accountTag: string;
    googleBtn: string;
  };
}

export const TRANSLATIONS: Record<SupportedLocale, LocaleBundle> = {
  es: {
    code: 'es',
    label: 'ES',
    nav: {
      guides: 'Guías',
      haxball: 'Como HaxBall',
      howto: 'Cómo jugar',
      devlog: 'Novedades',
      about: 'Acerca de',
      contact: 'Contacto',
      legal: 'Legal',
      play: 'Jugar'
    },
    hero: {
      badge: 'FÚTBOL ARCADE 2D · WEB Y MÓVIL',
      title: 'LegacyX-GO',
      subtitle:
        'Fútbol multijugador 2D gratis y sin descargar. Física determinista a 60 Hz, tiros curvos con efecto Magnus, turbo, dash, salas P2P y controles táctiles nativos para PC y móvil.',
      ctaPrimary: 'JUGAR AHORA — Gratis en 1 clic',
      ctaDiscord: 'Discord Oficial',
      pills: ['60 Hz reales', 'Sin descargas', 'PC y Móvil', 'Efecto Magnus'],
      demoLabel: 'Simulación en vivo · Efecto Magnus'
    },
    modes: {
      heading: 'Modos de juego para cada partida',
      intro:
        'Desde duelos tácticos 1v1 hasta ligas organizadas en salas privadas de hasta 11v11, todos los modos corren sobre el mismo motor determinista a 60 Hz.',
      items: [
        {
          badge: 'DUELO',
          title: '1v1 Duelo Táctico',
          detail:
            'Enfrentamientos directos donde el timing del dash, la gestión de estamina y el efecto Magnus deciden cada gol.'
        },
        {
          badge: 'ESTÁNDAR',
          title: '3v3 Competitivo y Bots 24/7',
          detail:
            'El formato favorito de la comunidad. Entra al instante contra bots inteligentes que ceden su plaza cuando llegan humanos.'
        },
        {
          badge: 'PRIVADO',
          title: 'Salas Privadas hasta 11v11',
          detail:
            'Crea lobbies con contraseña, elige estadio, límite de goles y tiempo, y comparte el enlace por Discord o WhatsApp.'
        },
        {
          badge: 'COMPETITIVO',
          title: 'Ranking ELO y Clubes',
          detail:
            'Suma puntos de temporada, sigue tus goles, asistencias y atajadas, y compite en tablas globales con tu club.'
        }
      ]
    },
    features: {
      heading: 'Hecho para jugar competitivo al instante',
      intro:
        'LegacyX-GO evoluciona el fútbol 2D de navegador con simulación física determinista a 60 Hz, baja latencia P2P WebRTC y herramientas modernas.',
      items: [
        {
          title: 'Salas multijugador P2P en tiempo real',
          detail:
            'Conexión directa WebRTC de baja latencia; crea salas públicas o privadas y comparte el enlace en 1 clic.'
        },
        {
          title: 'Controles táctiles nativos en móvil',
          detail:
            'HUD horizontal optimizado con joystick y botones dedicados para móvil, además de teclado, ratón 360° y mando Gamepad.'
        },
        {
          title: 'Efecto Magnus, turbo y dash',
          detail:
            'Mete goles al ángulo con disparos curvos, controla la estamina y rompe líneas con dashes precisos.'
        },
        {
          title: 'Bots y práctica instantánea',
          detail:
            'Juega 3v3 vs bots o entrena libremente desde el primer segundo sin esperar a que se llene el lobby.'
        },
        {
          title: 'Replays en la nube y exportación 9:16',
          detail:
            'Guarda tus partidos y expórtalos en video 16:9 o vertical 9:16 listo para TikTok, Reels y Shorts.'
        },
        {
          title: 'Ranking ELO, clubes y temporadas',
          detail:
            'Compite por ELO, goles, asistencias y atajadas con perfil personalizable y misiones diarias.'
        }
      ]
    },
    guidesSection: {
      heading: 'Guías y comparativas',
      subtitle: 'Todo lo que necesitas para empezar, invitar amigos y dominar la cancha.',
      cards: [
        {
          slug: 'haxball',
          badge: 'COMPARATIVA',
          title: 'Juegos como HaxBall en PC y Móvil',
          summary:
            'Tabla comparativa frente al clásico: táctil móvil, efecto Magnus, turbo/dash, replays 9:16 y ELO.',
          cta: 'Ver comparativa →'
        },
        {
          slug: 'friends',
          badge: '3 PASOS',
          title: 'Fútbol online con amigos',
          summary:
            'Crea una sala privada con clave y comparte el link por WhatsApp o Discord en segundos.',
          cta: 'Cómo crear sala →'
        },
        {
          slug: 'howto',
          badge: 'CONTROLES',
          title: 'Cómo jugar y controles',
          summary:
            'Teclado, ratón 360°, mando Gamepad y controles táctiles + secretos de efecto Magnus y estamina.',
          cta: 'Dominar controles →'
        },
        {
          slug: 'magnus',
          badge: 'MECÁNICA PRO',
          title: 'Guía del efecto Magnus',
          summary:
            'Aprende cómo funciona la física de giro real, los ángulos de comba y cómo sorprender al portero.',
          cta: 'Leer guía técnica →'
        },
        {
          slug: 'tactics',
          badge: 'ESTRATEGIA',
          title: 'Estrategia y posiciones',
          summary:
            'Rotaciones 3v3, salidas limpias desde portería, presión con estamina y cobertura defensiva.',
          cta: 'Ver tácticas →'
        }
      ]
    },
    faq: {
      heading: 'Preguntas frecuentes',
      items: [
        {
          q: '¿LegacyX-GO es gratis y funciona sin descargar?',
          a: 'Sí. Es 100% gratuito y se juega directamente desde el navegador en PC o móvil. También cuenta con versión Android instalable.'
        },
        {
          q: '¿Necesito crear cuenta para jugar?',
          a: 'No. Puedes entrar como invitado en 1 clic con un apodo editable. Crear cuenta con Google o correo es opcional para guardar ELO, cosméticos y replays.'
        },
        {
          q: '¿Qué diferencia a LegacyX-GO de HaxBall?',
          a: 'Añade controles táctiles nativos para móvil, física determinista a 60 Hz con efecto Magnus, turbo y dash con estamina, exportación de replays 16:9 y 9:16, bots inteligentes y ranking ELO.'
        },
        {
          q: '¿Puedo jugar en celular con amigos de PC?',
          a: 'Sí, las salas P2P WebRTC son multiplataforma entre navegador de escritorio, móvil y Android.'
        }
      ]
    },
    oauth: {
      heading: 'Transparencia de acceso con Google (OAuth)',
      summary:
        'Puedes jugar en Modo Invitado sin registrarte. Si decides iniciar sesión con Google, LegacyX-GO solicita únicamente tu identidad básica y correo electrónico verificado para:',
      purposes: [
        'Autenticación segura de tu cuenta oficial.',
        'Creación y gestión de tu perfil de jugador.',
        'Registro de estadísticas de partido y ranking ELO competitivo.',
        'Almacenamiento y consulta de replays en la nube.'
      ],
      footerBefore:
        'No accedemos a tus contactos, archivos ni calendario. Puedes borrar tu cuenta en cualquier momento desde ',
      deleteLink: 'la página de eliminación de cuenta',
      footerMid: ', en Ajustes > Cuenta o escribiendo a soporte@legacyxgo.com. Más detalles en la ',
      privacyLink: 'Política de Privacidad'
    },
    footer: {
      about: 'Acerca de',
      contact: 'Contacto',
      devlog: 'Novedades',
      privacy: 'Política de Privacidad',
      terms: 'Condiciones del Servicio',
      cookies: 'Cookies',
      legalCenter: 'Centro legal',
      deleteAccount: 'Eliminar cuenta',
      community: 'Comunidad'
    },
    gatekeeper: {
      subtitle: 'FÚTBOL COMPETITIVO 2D · FÍSICA 60 HZ · P2P WEBRTC',
      guestTitle: 'JUGAR AL INSTANTE (INVITADO)',
      guestBadge: '1 CLIC · SIN REGISTRO',
      guestWarning:
        'Entrarás al instante como invitado. No se guarda progreso, ELO ni replays en la nube.',
      guestNickLabel: 'TU APODO EN CANCHA',
      guestPlayPrefix: 'JUGAR AHORA COMO',
      accountTitle: 'ENTRAR CON TU CUENTA',
      accountTag: 'RANKED & ELO',
      googleBtn: 'CONTINUAR CON GOOGLE'
    }
  },
  en: {
    code: 'en',
    label: 'EN',
    nav: {
      guides: 'Guides',
      haxball: 'Like HaxBall',
      howto: 'How to play',
      devlog: 'Devlog',
      about: 'About',
      contact: 'Contact',
      legal: 'Legal',
      play: 'Play'
    },
    hero: {
      badge: '2D ARCADE SOCCER · WEB & MOBILE',
      title: 'LegacyX-GO',
      subtitle:
        'Free 2D multiplayer soccer right in your browser — no download required. Deterministic 60 Hz physics, Magnus curve shots, turbo, dash, P2P rooms, and native mobile touch controls.',
      ctaPrimary: 'PLAY NOW — Free in 1 click',
      ctaDiscord: 'Official Discord',
      pills: ['True 60 Hz', 'No Download', 'PC & Mobile', 'Magnus Curve'],
      demoLabel: 'Live Demo · Magnus Curve Physics'
    },
    modes: {
      heading: 'Game modes for every squad',
      intro:
        'From intense 1v1 duels to custom private lobbies up to 11v11, every mode runs on the same deterministic 60 Hz engine.',
      items: [
        {
          badge: 'DUEL',
          title: '1v1 Tactical Duel',
          detail:
            'Pure head-to-head skill where dash timing, stamina management, and Magnus spin decide every match.'
        },
        {
          badge: 'STANDARD',
          title: '3v3 Competitive & 24/7 Bots',
          detail:
            'The community favorite format. Jump straight into live rooms with smart bots that yield their slot to humans.'
        },
        {
          badge: 'PRIVATE',
          title: 'Private Rooms up to 11v11',
          detail:
            'Host password-protected lobbies, pick stadium, score limit and clock, and share links on Discord or WhatsApp.'
        },
        {
          badge: 'RANKED',
          title: 'ELO Ladder & Clubs',
          detail:
            'Track seasonal ELO, goals, assists, and saves while climbing global leaderboards with your club.'
        }
      ]
    },
    features: {
      heading: 'Built for instant competitive play',
      intro:
        'LegacyX-GO evolves classic browser 2D soccer with 60 Hz deterministic physics, low-latency WebRTC P2P rooms, and modern esports tooling.',
      items: [
        {
          title: 'Real-time P2P multiplayer rooms',
          detail:
            'Direct WebRTC connections for crisp low latency. Create public or password-protected rooms and share a 1-click link.'
        },
        {
          title: 'Native mobile touch controls',
          detail:
            'Landscape mobile HUD with responsive joystick and action buttons, alongside keyboard, 360° mouse aim, and Gamepad.'
        },
        {
          title: 'Magnus curve, turbo & dash',
          detail:
            'Bend shots into the top corner with spin, manage stamina wisely, and win duels with timed dashes.'
        },
        {
          title: 'Smart bots & instant practice',
          detail:
            'Jump straight into 3v3 vs bots or solo free training whenever you want — zero empty lobbies.'
        },
        {
          title: 'Cloud replays & 9:16 video export',
          detail:
            'Save matches in the cloud and export clips in 16:9 or vertical 9:16 ready for TikTok, Reels, and Shorts.'
        },
        {
          title: 'ELO ranked, clubs & seasons',
          detail:
            'Climb global leaderboards for ELO, goals, assists, and saves with custom kits and daily missions.'
        }
      ]
    },
    guidesSection: {
      heading: 'Guides & comparisons',
      subtitle: 'Learn the mechanics, invite your squad, and see how LegacyX-GO compares.',
      cards: [
        {
          slug: 'haxball',
          badge: 'COMPARISON',
          title: 'Games Like HaxBall (PC & Mobile)',
          summary:
            'Side-by-side comparison: mobile touch HUD, Magnus curve, turbo/dash, 9:16 replays, and ELO ranked.',
          cta: 'View comparison →'
        },
        {
          slug: 'friends',
          badge: '3 STEPS',
          title: 'Soccer Online With Friends',
          summary:
            'Create a private room with a password and share your invite link on Discord or WhatsApp.',
          cta: 'Create a room →'
        },
        {
          slug: 'howto',
          badge: 'CONTROLS',
          title: 'How to Play & Controls',
          summary:
            'Keyboard, 360° mouse, Gamepad, and touch controls plus Magnus spin and stamina tips.',
          cta: 'Learn controls →'
        },
        {
          slug: 'magnus',
          badge: 'PRO MECHANIC',
          title: 'Magnus Effect Guide',
          summary:
            'Understand real spin physics, curve trajectories, and how to bend shots past the keeper.',
          cta: 'Read guide →'
        },
        {
          slug: 'tactics',
          badge: 'STRATEGY',
          title: 'Tactics & Positions',
          summary:
            '3v3 rotations, clean build-up play, stamina-smart pressing, and defensive coverage.',
          cta: 'See tactics →'
        }
      ]
    },
    faq: {
      heading: 'Frequently asked questions',
      items: [
        {
          q: 'Is LegacyX-GO free and browser-based?',
          a: 'Yes. Play 100% free in any modern browser on PC or mobile with no downloads, plus an installable Android app.'
        },
        {
          q: 'Do I need an account to play?',
          a: 'No. Jump in as a guest in 1 click with a custom nickname. Signing in with Google or email is optional for ELO, cosmetics, and cloud replays.'
        },
        {
          q: 'How is LegacyX-GO different from HaxBall?',
          a: 'It adds native mobile touch controls, 60 Hz deterministic physics with Magnus curve, stamina-based turbo and dash, 16:9 & 9:16 replay export, bots, and ELO ranked ladders.'
        },
        {
          q: 'Can mobile players join PC friends?',
          a: 'Yes. WebRTC P2P rooms are cross-platform across desktop browsers, mobile web, and Android.'
        }
      ]
    },
    oauth: {
      heading: 'Google Sign-In (OAuth) Transparency',
      summary:
        'You can play in Guest Mode without creating an account. If you choose to sign in with Google, LegacyX-GO requests only your basic identity and verified email address for:',
      purposes: [
        'Secure authentication of your official account.',
        'Creating and managing your player profile.',
        'Tracking match statistics and competitive ELO ranking.',
        'Saving and viewing replays in the cloud.'
      ],
      footerBefore:
        'We do not access your contacts, files, or calendar. You can permanently delete your account anytime from ',
      deleteLink: 'the account deletion page',
      footerMid:
        ', inside Settings > Account, or by emailing soporte@legacyxgo.com. Details in our ',
      privacyLink: 'Privacy Policy'
    },
    footer: {
      about: 'About',
      contact: 'Contact',
      devlog: 'Devlog',
      privacy: 'Privacy Policy',
      terms: 'Terms of Service',
      cookies: 'Cookies',
      legalCenter: 'Legal Center',
      deleteAccount: 'Delete Account',
      community: 'Community'
    },
    gatekeeper: {
      subtitle: '2D COMPETITIVE SOCCER · 60 HZ PHYSICS · P2P WEBRTC',
      guestTitle: 'PLAY INSTANTLY (GUEST)',
      guestBadge: '1 CLICK · NO SIGN-UP',
      guestWarning:
        'You will enter instantly as a guest. Progress, ELO, and cloud replays are not saved.',
      guestNickLabel: 'YOUR PITCH NICKNAME',
      guestPlayPrefix: 'PLAY NOW AS',
      accountTitle: 'SIGN IN WITH ACCOUNT',
      accountTag: 'RANKED & ELO',
      googleBtn: 'CONTINUE WITH GOOGLE'
    }
  },
  pt: {
    code: 'pt',
    label: 'PT',
    nav: {
      guides: 'Guias',
      haxball: 'Como HaxBall',
      howto: 'Como jogar',
      devlog: 'Novidades',
      about: 'Sobre',
      contact: 'Contato',
      legal: 'Legal',
      play: 'Jogar'
    },
    hero: {
      badge: 'FUTEBOL ARCADE 2D · WEB E CELULAR',
      title: 'LegacyX-GO',
      subtitle:
        'Futebol 2D multiplayer grátis e sem baixar. Física determinista 60 Hz, chutes com efeito Magnus, turbo, dash, salas P2P e controles táteis nativos para PC e celular.',
      ctaPrimary: 'JOGAR AGORA — Grátis em 1 clique',
      ctaDiscord: 'Discord Oficial',
      pills: ['60 Hz reais', 'Sem baixar', 'PC e Celular', 'Efeito Magnus'],
      demoLabel: 'Demo ao vivo · Efeito Magnus'
    },
    modes: {
      heading: 'Modos de jogo para cada partida',
      intro:
        'De duelos 1v1 até salas privadas com até 11v11 jogadores, todos os modos usam a mesma física determinista a 60 Hz.',
      items: [
        {
          badge: 'DUELO',
          title: '1v1 Duelo Tático',
          detail:
            'Disputas diretas onde o tempo do dash, a stamina e o efeito Magnus decidem cada gol.'
        },
        {
          badge: 'PADRÃO',
          title: '3v3 Competitivo e Bots 24/7',
          detail:
            'O formato preferido da comunidade. Jogue na hora contra bots que cedem vaga quando entram jogadores.'
        },
        {
          badge: 'PRIVADO',
          title: 'Salas Privadas até 11v11',
          detail:
            'Crie lobbies com senha, escolha estádio e regras, e compartilhe o link no Discord ou WhatsApp.'
        },
        {
          badge: 'RANKED',
          title: 'Ranking ELO e Clubes',
          detail:
            'Evolua seu ELO da temporada, acompanhe gols, assistências e defesas, e dispute o topo com seu clube.'
        }
      ]
    },
    features: {
      heading: 'Feito para jogar competitivo na hora',
      intro:
        'LegacyX-GO evolui o futebol 2D de navegador com simulação física determinista 60 Hz, baixa latência P2P WebRTC e recursos modernos.',
      items: [
        {
          title: 'Salas multiplayer P2P em tempo real',
          detail:
            'Conexão direta WebRTC com baixa latência; crie salas públicas ou privadas e compartilhe o link em 1 clique.'
        },
        {
          title: 'Controles táteis nativos no celular',
          detail:
            'HUD horizontal otimizado com joystick e botões dedicados no mobile, além de teclado, mouse 360° e Gamepad.'
        },
        {
          title: 'Efeito Magnus, turbo e dash',
          detail:
            'Faça golaços com curva, gerencie sua stamina e vença divididas com dashes precisos.'
        },
        {
          title: 'Bots e treino instantâneo',
          detail:
            'Entre direto em um 3v3 contra bots ou treine livremente sem esperar o lobby encher.'
        },
        {
          title: 'Replays na nuvem e exportação 9:16',
          detail:
            'Salve partidas e exporte vídeos em 16:9 ou vertical 9:16 pronto para TikTok, Reels e Shorts.'
        },
        {
          title: 'Ranking ELO, clubes e temporadas',
          detail: 'Suba no ranking global de ELO, gols, assistências e defesas com missões diárias.'
        }
      ]
    },
    guidesSection: {
      heading: 'Guias e comparativos',
      subtitle: 'Aprenda as mecânicas, chame os amigos e compare com o clássico.',
      cards: [
        {
          slug: 'haxball',
          badge: 'COMPARATIVO',
          title: 'Jogos Parecidos com HaxBall',
          summary:
            'Tabela comparativa: controles no celular, efeito Magnus, turbo/dash, replays 9:16 e ELO.',
          cta: 'Ver comparativo →'
        },
        {
          slug: 'friends',
          badge: '3 PASSOS',
          title: 'Futebol online com amigos',
          summary: 'Crie uma sala privada com senha e mande o link no WhatsApp ou Discord.',
          cta: 'Como criar sala →'
        },
        {
          slug: 'howto',
          badge: 'CONTROLES',
          title: 'Como jogar e controles',
          summary:
            'Teclado, mouse 360°, Gamepad e toque na tela + dicas de efeito Magnus e stamina.',
          cta: 'Ver controles →'
        }
      ]
    },
    faq: {
      heading: 'Perguntas frequentes',
      items: [
        {
          q: 'LegacyX-GO é grátis e roda sem baixar?',
          a: 'Sim! É 100% gratuito direto no navegador no PC ou celular, além de contar com app Android.'
        },
        {
          q: 'Preciso criar conta para jogar?',
          a: 'Não. Entre como convidado em 1 clique. O login com Google ou e-mail é opcional para salvar ELO, cosméticos e replays.'
        },
        {
          q: 'Qual a diferença entre LegacyX-GO e HaxBall?',
          a: 'Controles táteis nativos no celular, física 60 Hz com efeito Magnus, turbo e dash com stamina, exportação de replays 16:9 e 9:16, bots e ranking ELO.'
        },
        {
          q: 'Quem joga no celular pode jogar com amigos no PC?',
          a: 'Sim, as salas P2P WebRTC são multiplataforma entre PC, mobile web e Android.'
        }
      ]
    },
    oauth: {
      heading: 'Transparência de Login com Google (OAuth)',
      summary:
        'Você pode jogar no Modo Convidado sem cadastro. Se escolher entrar com Google, o LegacyX-GO solicita apenas sua identidade básica e e-mail verificado para:',
      purposes: [
        'Autenticação segura da sua conta oficial.',
        'Criação e gerenciamento do seu perfil de jogador.',
        'Registro de estatísticas e ranking ELO competitivo.',
        'Armazenamento e consulta de replays na nuvem.'
      ],
      footerBefore:
        'Não acessamos contatos, arquivos nem agenda. Você pode excluir sua conta a qualquer momento em ',
      deleteLink: 'página de exclusão de conta',
      footerMid: ', em Ajustes > Conta ou pelo e-mail soporte@legacyxgo.com. Mais detalhes na ',
      privacyLink: 'Política de Privacidade'
    },
    footer: {
      about: 'Sobre',
      contact: 'Contato',
      devlog: 'Novidades',
      privacy: 'Política de Privacidade',
      terms: 'Termos de Serviço',
      cookies: 'Cookies',
      legalCenter: 'Centro legal',
      deleteAccount: 'Excluir conta',
      community: 'Comunidade'
    },
    gatekeeper: {
      subtitle: 'FUTEBOL COMPETITIVO 2D · FÍSICA 60 HZ · P2P WEBRTC',
      guestTitle: 'JOGAR AGORA (CONVIDADO)',
      guestBadge: '1 CLIQUE · SEM CADASTRO',
      guestWarning:
        'Você entrará como convidado. Progresso, ELO e replays na nuvem não são salvos.',
      guestNickLabel: 'SEU APELIDO EM CAMPO',
      guestPlayPrefix: 'JOGAR AGORA COMO',
      accountTitle: 'ENTRAR COM SUA CONTA',
      accountTag: 'RANKED & ELO',
      googleBtn: 'CONTINUAR COM GOOGLE'
    }
  }
};
