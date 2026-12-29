import type { LegalDict } from '../../types.js';

export const legalEs: LegalDict = {
  deleteConfirmWord: 'ELIMINAR',
  centerTitle: 'CENTRO LEGAL',
  ownerLabel: 'Titular: {owner}',
  contactLabel: 'Contacto: {email}',
  updatedLabel: 'Actualizado: {date}',
  playCta: 'Jugar',
  homeLink: 'Inicio',
  docsNavAria: 'Documentos legales',
  officialDomainLabel: 'Dominio oficial del servicio:',
  discordSupport: 'Soporte Discord',
  cookiePrefsHeading: 'Preferencias Técnicas y de Almacenamiento Local',
  cookieEssentialLabel: 'Estrictamente necesarias (Sesión, WebRTC y Reglas)',
  cookieFunctionalLabel: 'Funcionales (Equipos, audio, cámara, HUD y mando)',
  cookieAnalyticsLabel: 'Métricas agregadas de rendimiento sin rastreo entre sitios',
  cookieSaveBtn: 'Guardar preferencias',
  cookieSavedBtn: '✓ Preferencias guardadas',
  rightsDeleteHeading: 'Enlace directo de eliminación de cuenta',
  rightsDeleteDesc:
    'Inicia sesión y elimina tu cuenta y datos asociados al instante desde nuestra herramienta oficial.',
  rightsDeleteCta: 'Ir a Eliminar mi cuenta permanentemente →',
  deletePageBrandTitle: 'ELIMINACIÓN DE CUENTA',
  deletePageBrandSub: '/delete-account · Proceso definitivo e inmediato',
  deletePagePrivacyLink: 'Privacidad',
  deletePagePlayLink: 'Ir al juego',
  deletePageBadge: 'AUTOGESTIÓN · GDPR / PLAY STORE / APP STORE',
  deletePageHeading: 'Eliminar mi cuenta de {appName}',
  deletePageLead:
    'Desde esta página puedes eliminar permanentemente tu cuenta oficial y todos los datos asociados en nuestros servidores de forma inmediata.',
  deletePageRemovedHeading: 'Qué se elimina permanentemente',
  deletePageRemovedItems: [
    'Perfil público, apodo único, rol y preferencias de cuenta.',
    'Foto de perfil personalizada (PFP) y cosméticos equipados.',
    'Calificación ELO, estadísticas globales, historial de nivel, XP y prestigio.',
    'Inventario de artículos, Créditos Legacy, misiones y logros.',
    'Replays guardados en la nube, relaciones sociales, mensajes y credencial de acceso en Auth.'
  ],
  deletePageNotesHeading: 'Notas importantes antes de confirmar',
  deletePageNotesItems: [
    'Acción irreversible: una vez eliminada la cuenta, no es posible recuperarla ni restaurar el ELO o cosméticos.',
    'Clubes: si eres presidente de un club con más integrantes, la presidencia se transferirá al capitán o miembro más antiguo; si eras el único miembro, el club se eliminará.',
    'Cuentas invitado (inv_*): no crean cuenta en servidor ni almacenan datos personales; basta con cerrar la sesión en tu navegador.'
  ],
  deletePageSupportBefore:
    '¿Perdiste acceso a tu correo o necesitas asistencia manual? Escríbenos desde tu dirección registrada a',
  deletePageSupportSubject: 'Solicitud de Eliminación de Cuenta - LegacyX-GO',
  deletePageSuccessPill: 'CUENTA ELIMINADA',
  deletePageSuccessHeading: 'Tu cuenta ha sido eliminada permanentemente.',
  deletePageSuccessBody:
    'Hemos revocado tu sesión activa y borrado tu perfil, estadísticas, replays en la nube y credenciales de acceso.',
  deletePageBackHome: 'Volver al inicio',
  deletePageGoPlay: 'Ir a LegacyX-GO',
  deletePageConfirmPill: 'CONFIRMACIÓN REQUERIDA',
  deletePageConfirmHeading: 'Confirmar eliminación definitiva',
  deletePageActiveAccount: 'Cuenta activa',
  deletePageEmailLabel: 'Correo',
  deletePageSwitchAccount: 'Cambiar de cuenta',
  deletePageTypePrompt: 'Escribe {word} para confirmar la eliminación definitiva:',
  deletePageConfirmBtn: 'ELIMINAR MI CUENTA PERMANENTEMENTE',
  deletePageDeletingBtn: 'Eliminando cuenta...',
  deletePageSignInPill: 'AUTENTICACIÓN REQUERIDA',
  deletePageSignInHeading: 'Inicia sesión para eliminar tu cuenta',
  deletePageSignInBody:
    'Por seguridad, verifica tu identidad con Google o con tu correo y contraseña antes de proceder.',
  deletePageOrGoogle: 'o si creaste tu cuenta con Google',
  deletePageGoogleBtn: 'Continuar con Google',
  deletePageIdentifierLabel: 'Correo o usuario',
  deletePagePasswordLabel: 'Contraseña',
  deletePageSignInBtn: 'Iniciar sesión',
  deletePageSigningInBtn: 'Iniciando sesión...',
  devlogNavHome: 'Inicio',
  devlogNavGuides: 'Guías',
  devlogNavDevlog: 'Novedades',
  devlogNavAbout: 'Acerca de',
  devlogNavContact: 'Contacto',
  devlogNavPlay: 'Jugar',
  devlogBadge: 'DEVLOG Y NOTAS DE PARCHE',
  devlogHubTitle: 'Novedades y Diario de Desarrollo de LegacyX-GO',
  devlogHubLead:
    'Documentamos de forma abierta la arquitectura, el motor físico determinista a 60 Hz, el netcode WebRTC P2P y cada actualización de rendimiento y jugabilidad de LegacyX-GO.',
  devlogReadMore: 'Leer artículo →',
  devlogMinRead: '{minutes} min lectura',
  devlogMorePosts: 'Más artículos de ingeniería y parches',
  devlogRecommendedGuides: 'Guías técnicas recomendadas',
  devlogCtaTitle: 'Prueba estos cambios en partida real',
  devlogCtaDesc: 'Entra como invitado en 1 clic a práctica libre, 3v3 vs bots o salas P2P.',
  devlogCtaBtn: 'JUGAR AHORA',
  documents: [
    {
      id: 'privacy',
      shortLabel: 'Privacidad',
      title: 'Política de Privacidad Global',
      summary:
        'Cumplimiento transparente de GDPR (EEE/Reino Unido), CCPA/CPRA (California), LGPD (Brasil) y Ley 1581 de 2012 (Colombia).',
      sections: [
        {
          heading: '1. Responsable del Tratamiento',
          paragraphs: [
            'El responsable del tratamiento de los datos personales asociados a LegacyX-GO es Daniel Sanchez, operador independiente domiciliado en Colombia.',
            'Canal oficial de contacto, soporte y ejercicio de derechos: soporte@legacyxgo.com. Última actualización: 2026-12-28.'
          ]
        },
        {
          heading: '2. Datos Recopilados y Finalidades',
          paragraphs: [
            'Cuentas registradas (Supabase Auth / PostgreSQL): identificador único de usuario, correo electrónico verificado, nombre de usuario, rol competitivo, calificación ELO, estadísticas de partido (goles, asistencias, atajadas, MVPs) y grabaciones/replays (.lxr.gz) almacenadas opcionalmente en la nube.',
            'Modo Invitado (Guest): no requiere correo ni registro en base de datos; el apodo temporal con prefijo "inv_" y las preferencias técnicas locales permanecen exclusivamente en tu dispositivo.',
            'Inicio de sesión con Google (OAuth): únicamente solicitamos tu identidad básica y correo electrónico verificado para autenticar tu cuenta oficial; no accedemos a contactos, archivos ni calendarios.'
          ]
        },
        {
          heading: '3. Red P2P WebRTC y Exposición Temporal de IP',
          paragraphs: [
            'LegacyX-GO utiliza comunicación directa entre pares (WebRTC) para ofrecer baja latencia en partidas en tiempo real, asistida por el servidor de señalización y servidores STUN/TURN (incluyendo relés Metered.ca cuando el entorno de red requiere retransmisión).',
            'AVISO IMPORTANTE: Al conectarte a una sala multijugador P2P sin relé TURN exclusivo, los protocolos estándar ICE/WebRTC pueden intercambiar temporalmente tu dirección IP pública con el anfitrión (Host) u otros participantes de esa misma sala para establecer la ruta directa. Al crear o unirte a una sala aceptas expresamente este funcionamiento técnico inherente a WebRTC.'
          ]
        },
        {
          heading: '4. Menores de Edad y Cumplimiento Internacional',
          paragraphs: [
            'Este servicio está dirigido a personas mayores de 13 años (o mayores de 16 años en jurisdicciones del EEE/Reino Unido donde así lo exija el GDPR, salvo consentimiento verificable de madre, padre o representante legal).',
            'No vendemos ni compartimos datos personales con anunciantes ni intermediarios de datos (no hay "sale" ni "sharing" bajo CCPA/CPRA), ni ejecutamos perfilado publicitario sobre menores.'
          ]
        },
        {
          heading: '5. Derechos del Titular (GDPR, CCPA, LGPD, Ley 1581)',
          paragraphs: [
            'Puedes acceder a tu perfil, rectificar preferencias, solicitar copia portátil o eliminar permanentemente tu cuenta oficial en cualquier momento desde Ajustes > Cuenta > "Eliminar mi cuenta" o escribiendo a soporte@legacyxgo.com.',
            'Conservamos tus datos mientras tu cuenta permanezca activa. Al solicitar la eliminación definitiva, borramos tu usuario de autenticación, perfil, estadísticas en rankings y archivos de replay asociados.'
          ]
        },
        {
          heading: '6. Publicidad de Terceros (Google AdSense y Google AdMob)',
          paragraphs: [
            'Para mantener LegacyX-GO gratuito, podemos mostrar anuncios proporcionados por Google AdSense (versión Web) y Google AdMob (aplicación Android). Nunca mostramos anuncios intrusivos dentro de un partido en curso.',
            'Estos proveedores pueden utilizar cookies, almacenamiento local o identificadores publicitarios del dispositivo (como el Android Advertising ID / AAID) para mostrar anuncios relevantes o no personalizados, limitar la frecuencia y prevenir el fraude. Los anuncios recompensados son 100% opcionales y otorgan Créditos Legacy únicamente tras completar la visualización.',
            'Puedes gestionar o desactivar la personalización de anuncios de Google en https://adssettings.google.com o desde los ajustes de privacidad de tu navegador o dispositivo Android.'
          ]
        },
        {
          heading:
            '7. Analítica y Medición de Rendimiento (Google Analytics 4 y Firebase Analytics)',
          paragraphs: [
            'LegacyX-GO utiliza Google Analytics 4 (en la versión Web) y Google Analytics for Firebase (en la aplicación Android) para recopilar métricas agregadas y anónimas de uso, navegación, retención, eventos discretos de partida y rendimiento técnico.',
            'Estas herramientas pueden procesar pantallas visitadas, interacciones dentro de la app e identificadores técnicos del navegador o dispositivo con la única finalidad de mejorar la jugabilidad, detectar errores y mantener la estabilidad del servicio.',
            'Puedes consultar cómo trata Google estos datos en https://policies.google.com/privacy.'
          ]
        }
      ]
    },
    {
      id: 'terms',
      shortLabel: 'Términos y EULA',
      title: 'Términos de Servicio y Licencia de Uso (EULA)',
      summary:
        'Reglas competitivas, licencia personal de uso, conducta multijugador y condiciones válidas para Web, Android, iOS y PC/Steam.',
      sections: [
        {
          heading: '1. Aceptación y Alcance',
          paragraphs: [
            'Al registrarte, acceder como invitado o ejecutar LegacyX-GO en navegador web, Google Play, Apple App Store o Steam, aceptas estos Términos de Servicio y la Política de Privacidad.',
            'Si utilizas el juego a través de tiendas de terceros (Apple, Google, Valve/Steam), también aplican sus respectivas condiciones de plataforma como terceros beneficiarios en lo relativo a distribución y pagos.'
          ]
        },
        {
          heading: '2. Licencia Limitada de Software',
          paragraphs: [
            'Daniel Sanchez te otorga una licencia personal, mundial, gratuita/no exclusiva, intransferible y revocable para jugar LegacyX-GO con fines de entretenimiento personal o competencia comunitaria.',
            'Queda prohibido descompilar, redistribuir comercialmente sin autorización o explotar vulnerabilidades de red/simulación.'
          ]
        },
        {
          heading: '3. Código de Conducta y Juego Limpio',
          paragraphs: [
            'Están estrictamente prohibidos los bots, macros de automatización, alteración de paquetes binarios, suplantación de identidad, spam masivo, ataques de denegación de servicio (DDoS) contra anfitriones o servidores de señalización, y cualquier contenido ilegal, discriminatorio o de acoso en el chat o apodos.',
            'Nos reservamos el derecho de suspender, reiniciar métricas o cancelar cuentas que infrinjan estas normas o manipulen el ranking competitivo.'
          ]
        },
        {
          heading: '4. Disponibilidad del Servicio y Limitación de Responsabilidad',
          paragraphs: [
            'El servicio se proporciona "tal cual" y "según disponibilidad". La estabilidad de las salas P2P depende también de la conexión del anfitrión (Host) elegido por los jugadores.',
            'En la máxima medida permitida por la ley aplicable, el operador no responde por pérdidas indirectas, cortes de internet de terceros o incompatibilidades de red local, sin afectar los derechos irrenunciables que te correspondan como consumidor en tu país.'
          ]
        },
        {
          heading: '5. Ley Aplicable y Contacto',
          paragraphs: [
            'Estos términos se rigen por las leyes de Colombia, sin perjuicio de las normas imperativas de protección al consumidor del país de residencia habitual del usuario.',
            'Para consultas o notificaciones legales escribe a soporte@legacyxgo.com.'
          ]
        }
      ]
    },
    {
      id: 'legal',
      shortLabel: 'Aviso Legal / IP',
      title: 'Aviso Legal y Propiedad Intelectual',
      summary:
        'Identidad del titular, reserva de derechos de software y declaración explícita de independencia respecto a marcas de terceros.',
      sections: [
        {
          heading: '1. Titular del Proyecto',
          paragraphs: [
            'Nombre comercial / proyecto: LegacyX-GO.',
            'Titular y desarrollador: Daniel Sanchez · País: Colombia · Correo oficial: soporte@legacyxgo.com.'
          ]
        },
        {
          heading: '2. Declaración de No Afiliación',
          paragraphs: [
            'LegacyX-GO es un videojuego independiente original de fútbol 2D con física determinista y mecánicas propias (Turbo, Dash, Efecto Magnus y física elástica de redes).',
            'Este proyecto NO está afiliado, patrocinado, asociado ni respaldado por Haxball, Basro, FIFA, UEFA, CONMEBOL ni ninguna liga, federación o club deportivo profesional.'
          ]
        },
        {
          heading: '3. Propiedad Intelectual y Reclamaciones',
          paragraphs: [
            'El código fuente, arquitectura de red, efectos sonoros procedurales e interfaz gráfica están protegidos por la legislación vigente sobre derechos de autor.',
            'Si consideras que algún contenido vulnera derechos de propiedad intelectual, envía una notificación motivada a soporte@legacyxgo.com para su revisión inmediata.'
          ]
        }
      ]
    },
    {
      id: 'cookies',
      shortLabel: 'Cookies / Storage',
      title: 'Almacenamiento Local y Tecnologías Técnicas',
      summary:
        'Uso de almacenamiento local técnico (localStorage) para sesión y controles, analítica agregada (GA4 / Firebase Analytics) y cookies publicitarias de Google en el Lobby.',
      sections: [
        {
          heading: '1. Almacenamiento Estrictamente Necesario',
          paragraphs: [
            'LegacyX-GO utiliza localStorage del navegador / WebView exclusivamente para recordar preferencias técnicas esenciales del usuario:',
            '• Token/sesión de autenticación local cuando el usuario inicia sesión.\n• Configuración de idioma, audio, controles/keybinds, diseño HUD móvil, vista de cámara, equipación y skin del balón.\n• Registro de aceptación de los Términos y Política de Privacidad.'
          ]
        },
        {
          heading: '2. Cookies y Tecnologías de Publicidad (Lobby)',
          paragraphs: [
            'No ejecutamos rastreadores publicitarios dentro de las partidas activas. En las vistas públicas y en el Lobby, Google Analytics 4 / Firebase Analytics pueden recopilar métricas agregadas de uso y rendimiento, y Google AdSense / Google AdMob pueden emplear cookies o identificadores técnicos publicitarios para entregar anuncios y medir su frecuencia conforme a https://policies.google.com/privacy.',
            'Puedes limpiar estos datos o restringir cookies de terceros en cualquier momento desde la configuración de tu navegador/dispositivo o en https://adssettings.google.com.'
          ]
        }
      ]
    },
    {
      id: 'rights',
      shortLabel: 'Tus Derechos / Borrado',
      title: 'Derechos del Usuario y Eliminación de Cuenta',
      summary:
        'Procedimiento inmediato dentro de la app y por correo para eliminar tu cuenta, replays y perfil competitivo.',
      sections: [
        {
          heading: '1. Eliminación Inmediata Desde la Aplicación',
          paragraphs: [
            'Cualquier jugador autenticado puede eliminar definitivamente su cuenta entrando a Configuración (⚙) → Cuenta → "Eliminar mi cuenta permanentemente".',
            'Esta acción revoca la sesión activa y elimina el perfil de usuario, estadísticas en ranking, replays guardados en la nube y credencial de acceso en Auth de forma irreversible.'
          ]
        },
        {
          heading: '2. Solicitudes por Correo (GDPR / CCPA / LGPD / Ley 1581)',
          paragraphs: [
            'También puedes solicitar acceso, rectificación, copia de datos o borrado manual enviando un correo desde tu dirección registrada a soporte@legacyxgo.com con el asunto "Solicitud de Datos / Eliminación - LegacyX-GO".',
            'Todas las solicitudes verificadas se atienden dentro del plazo legal aplicable (generalmente entre 48 horas y un máximo de 30 días calendario).'
          ]
        }
      ]
    }
  ]
};
