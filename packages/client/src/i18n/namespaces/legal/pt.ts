import type { LegalDict } from '../../types.js';

export const legalPt: LegalDict = {
  deleteConfirmWord: 'EXCLUIR',
  centerTitle: 'CENTRO LEGAL',
  ownerLabel: 'Titular: {owner}',
  contactLabel: 'Contato: {email}',
  updatedLabel: 'Atualizado: {date}',
  playCta: 'Jogar',
  homeLink: 'Início',
  docsNavAria: 'Documentos legais',
  officialDomainLabel: 'Domínio oficial do serviço:',
  discordSupport: 'Suporte Discord',
  cookiePrefsHeading: 'Preferências Técnicas e de Armazenamento Local',
  cookieEssentialLabel: 'Estritamente necessárias (Sessão, WebRTC e Regras)',
  cookieFunctionalLabel: 'Funcionais (Uniformes, áudio, câmera, HUD e controle)',
  cookieAnalyticsLabel: 'Métricas agregadas de desempenho sem rastreamento entre sites',
  cookieSaveBtn: 'Salvar preferências',
  cookieSavedBtn: '✓ Preferências salvas',
  rightsDeleteHeading: 'Link direto de exclusão de conta',
  rightsDeleteDesc:
    'Entre na sua conta e exclua permanentemente sua conta e dados associados na hora pela nossa ferramenta oficial.',
  rightsDeleteCta: 'Ir para Excluir minha conta permanentemente →',
  deletePageBrandTitle: 'EXCLUSÃO DE CONTA',
  deletePageBrandSub: '/delete-account · Processo definitivo e imediato',
  deletePagePrivacyLink: 'Privacidade',
  deletePagePlayLink: 'Ir para o jogo',
  deletePageBadge: 'AUTOSSERVIÇO · LGPD / GDPR / PLAY STORE / APP STORE',
  deletePageHeading: 'Excluir minha conta do {appName}',
  deletePageLead:
    'Nesta página você pode excluir permanentemente sua conta oficial e todos os dados associados em nossos servidores imediatamente.',
  deletePageRemovedHeading: 'O que é excluído permanentemente',
  deletePageRemovedItems: [
    'Perfil público, nome de usuário único, cargo e preferências da conta.',
    'Foto de perfil personalizada (PFP) e cosméticos equipados.',
    'Pontuação ELO, estatísticas globais, histórico de nível, XP e prestígio.',
    'Inventário de itens, Créditos Legacy, missões e conquistas.',
    'Replays salvos na nuvem, conexões sociais, mensagens e credenciais de acesso no Auth.'
  ],
  deletePageNotesHeading: 'Notas importantes antes de confirmar',
  deletePageNotesItems: [
    'Ação irreversível: após excluída, não é possível recuperar a conta nem restaurar ELO ou cosméticos.',
    'Clubes: se você for presidente de um clube com outros membros, a presidência será transferida ao capitão ou membro mais antigo; se for o único membro, o clube será excluído.',
    'Contas convidado (inv_*): não criam conta no servidor nem armazenam dados pessoais; basta encerrar a sessão no navegador.'
  ],
  deletePageSupportBefore:
    'Perdeu acesso ao seu e-mail ou precisa de assistência manual? Escreva do seu endereço cadastrado para',
  deletePageSupportSubject: 'Solicitação de Exclusão de Conta - LegacyX-GO',
  deletePageSuccessPill: 'CONTA EXCLUÍDA',
  deletePageSuccessHeading: 'Sua conta foi excluída permanentemente.',
  deletePageSuccessBody:
    'Revogamos sua sessão ativa e apagamos seu perfil, estatísticas, replays na nuvem e credenciais de acesso.',
  deletePageBackHome: 'Voltar ao início',
  deletePageGoPlay: 'Ir para o LegacyX-GO',
  deletePageConfirmPill: 'CONFIRMAÇÃO NECESSÁRIA',
  deletePageConfirmHeading: 'Confirmar exclusão definitiva',
  deletePageActiveAccount: 'Conta ativa',
  deletePageEmailLabel: 'E-mail',
  deletePageSwitchAccount: 'Trocar de conta',
  deletePageTypePrompt: 'Digite {word} para confirmar a exclusão definitiva:',
  deletePageConfirmBtn: 'EXCLUIR MINHA CONTA PERMANENTEMENTE',
  deletePageDeletingBtn: 'Excluindo conta...',
  deletePageSignInPill: 'AUTENTICAÇÃO NECESSÁRIA',
  deletePageSignInHeading: 'Entre para excluir sua conta',
  deletePageSignInBody:
    'Por segurança, verifique sua identidade com Google ou com seu e-mail e senha antes de continuar.',
  deletePageOrGoogle: 'ou se criou sua conta com o Google',
  deletePageGoogleBtn: 'Continuar com Google',
  deletePageIdentifierLabel: 'E-mail ou usuário',
  deletePagePasswordLabel: 'Senha',
  deletePageSignInBtn: 'Entrar',
  deletePageSigningInBtn: 'Entrando...',
  devlogNavHome: 'Início',
  devlogNavGuides: 'Guias',
  devlogNavDevlog: 'Novidades',
  devlogNavAbout: 'Sobre',
  devlogNavContact: 'Contato',
  devlogNavPlay: 'Jogar',
  devlogBadge: 'DEVLOG E NOTAS DE ATUALIZAÇÃO',
  devlogHubTitle: 'Novidades e Diário de Desenvolvimento do LegacyX-GO',
  devlogHubLead:
    'Documentamos abertamente a arquitetura, o motor físico determinista a 60 Hz, o netcode WebRTC P2P e cada atualização de desempenho e jogabilidade do LegacyX-GO.',
  devlogReadMore: 'Ler artigo →',
  devlogMinRead: '{minutes} min de leitura',
  devlogMorePosts: 'Mais artigos de engenharia e atualizações',
  devlogRecommendedGuides: 'Guias técnicos recomendados',
  devlogCtaTitle: 'Teste essas novidades em uma partida real',
  devlogCtaDesc: 'Entre como convidado em 1 clique para treino livre, 3v3 vs bots ou salas P2P.',
  devlogCtaBtn: 'JOGAR AGORA',
  documents: [
    {
      id: 'privacy',
      shortLabel: 'Privacidade',
      title: 'Política de Privacidade Global',
      summary:
        'Conformidade transparente com LGPD (Brasil), GDPR (EEE/Reino Unido), CCPA/CPRA (Califórnia) e Lei 1581 de 2012 (Colômbia).',
      sections: [
        {
          heading: '1. Controlador de Dados',
          paragraphs: [
            'O controlador responsável pelos dados pessoais associados ao LegacyX-GO é Daniel Sanchez, operador independente domiciliado na Colômbia.',
            'Canal oficial de contato, suporte e exercício de direitos: soporte@legacyxgo.com. Última atualização: 2026-12-28.'
          ]
        },
        {
          heading: '2. Dados Coletados e Finalidades',
          paragraphs: [
            'Contas registradas (Supabase Auth / PostgreSQL): identificador único de usuário, e-mail verificado, nome de usuário, cargo competitivo, pontuação ELO, estatísticas de partida (gols, assistências, defesas, MVPs) e gravações/replays (.lxr.gz) salvos opcionalmente na nuvem.',
            'Modo Convidado (Guest): não exige e-mail nem cadastro em banco de dados; o apelido temporário com prefixo "inv_" e as preferências técnicas locais permanecem exclusivamente no seu dispositivo.',
            'Login com Google (OAuth): solicitamos apenas sua identidade básica e e-mail verificado para autenticar sua conta oficial; não acessamos contatos, arquivos nem agendas.'
          ]
        },
        {
          heading: '3. Rede P2P WebRTC e Exposição Temporária de IP',
          paragraphs: [
            'O LegacyX-GO utiliza comunicação direta ponto a ponto (WebRTC) para oferecer baixa latência em tempo real, com apoio do servidor de sinalização e servidores STUN/TURN (incluindo relays Metered.ca quando a rede exige retransmissão).',
            'AVISO IMPORTANTE: Ao conectar-se a uma sala multiplayer P2P sem relay TURN exclusivo, os protocolos padrão ICE/WebRTC podem trocar temporariamente seu endereço IP público com o anfitrião (Host) ou outros participantes da mesma sala para estabelecer a rota direta. Ao criar ou entrar em uma sala você aceita esse funcionamento técnico inerente ao WebRTC.'
          ]
        },
        {
          heading: '4. Menores de Idade e Conformidade Internacional',
          paragraphs: [
            'Este serviço destina-se a maiores de 13 anos (ou maiores de 16 anos em jurisdições do EEE/Reino Unido exigidas pelo GDPR, salvo consentimento verificável de pais ou responsáveis legais).',
            'Não vendemos nem compartilhamos dados pessoais com intermediários de dados (sem "sale" ou "sharing" sob CCPA/CPRA), nem realizamos perfilamento publicitário de menores.'
          ]
        },
        {
          heading: '5. Direitos do Titular (LGPD, GDPR, CCPA, Lei 1581)',
          paragraphs: [
            'Você pode acessar seu perfil, corrigir preferências, solicitar cópia portátil ou excluir permanentemente sua conta oficial a qualquer momento em Ajustes > Conta > "Excluir minha conta permanentemente" ou escrevendo para soporte@legacyxgo.com.',
            'Mantemos seus dados enquanto sua conta permanecer ativa. Ao solicitar a exclusão definitiva, apagamos seu usuário de autenticação, perfil, estatísticas de ranking e arquivos de replay associados.'
          ]
        },
        {
          heading: '6. Publicidade de Terceiros (Google AdSense e Google AdMob)',
          paragraphs: [
            'Para manter o LegacyX-GO gratuito, podemos exibir anúncios fornecidos pelo Google AdSense (Web) e Google AdMob (aplicativo Android). Nunca exibimos anúncios intrusivos durante uma partida em andamento.',
            'Esses provedores podem usar cookies, armazenamento local ou identificadores publicitários do dispositivo (como Android Advertising ID / AAID) para exibir anúncios relevantes ou não personalizados, limitar a frequência e prevenir fraudes. Anúncios premiados são 100% opcionais e concedem Créditos Legacy apenas após a conclusão.',
            'Você pode gerenciar ou desativar a personalização de anúncios do Google em https://adssettings.google.com ou nas configurações de privacidade do seu navegador ou dispositivo Android.'
          ]
        },
        {
          heading: '7. Analítica e Medição de Desempenho (GA4 e Firebase Analytics)',
          paragraphs: [
            'O LegacyX-GO utiliza Google Analytics 4 (Web) e Google Analytics for Firebase (Android) para coletar métricas agregadas e anônimas de uso, navegação, retenção, eventos de partida e desempenho técnico.',
            'Essas ferramentas podem processar telas visitadas, interações no app e identificadores técnicos do navegador ou dispositivo com a única finalidade de melhorar a jogabilidade, detectar erros e manter a estabilidade do serviço.',
            'Consulte como o Google trata esses dados em https://policies.google.com/privacy.'
          ]
        }
      ]
    },
    {
      id: 'terms',
      shortLabel: 'Termos e EULA',
      title: 'Termos de Serviço e Licença de Uso (EULA)',
      summary:
        'Regras competitivas, licença pessoal de uso, conduta multiplayer e condições válidas para Web, Android, iOS e PC/Steam.',
      sections: [
        {
          heading: '1. Aceitação e Escopo',
          paragraphs: [
            'Ao registrar-se, entrar como convidado ou executar o LegacyX-GO no navegador, Google Play, Apple App Store ou Steam, você aceita estes Termos de Serviço e a Política de Privacidade.',
            'Ao utilizar o jogo por lojas de terceiros (Apple, Google, Valve/Steam), aplicam-se também os termos dessas plataformas como terceiros beneficiários quanto à distribuição e pagamentos.'
          ]
        },
        {
          heading: '2. Licença Limitada de Software',
          paragraphs: [
            'Daniel Sanchez concede a você uma licença pessoal, mundial, gratuita/não exclusiva, intransferível e revogável para jogar LegacyX-GO para entretenimento pessoal ou competição comunitária.',
            'É proibido descompilar, redistribuir comercialmente sem autorização ou explorar vulnerabilidades de rede ou simulação.'
          ]
        },
        {
          heading: '3. Código de Conduta e Jogo Limpo',
          paragraphs: [
            'São estritamente proibidos bots, macros de automação, alteração de pacotes binários, falsidade ideológica, spam em massa, ataques DDoS contra anfitriões ou servidores de sinalização e qualquer conteúdo ilegal, discriminatório ou de assédio no chat ou apelidos.',
            'Reservamo-nos o direito de suspender, redefinir estatísticas ou encerrar contas que violem estas regras ou manipulem o ranking competitivo.'
          ]
        },
        {
          heading: '4. Disponibilidade do Serviço e Limitação de Responsabilidade',
          paragraphs: [
            'O serviço é fornecido "como está" e "conforme disponibilidade". A estabilidade das salas P2P também depende da conexão do anfitrião (Host) escolhido pelos jogadores.',
            'Na máxima extensão permitida por lei, o operador não se responsabiliza por perdas indiretas, quedas de internet de terceiros ou incompatibilidades de rede local, sem afetar seus direitos irrenunciáveis de consumidor.'
          ]
        },
        {
          heading: '5. Lei Aplicável e Contato',
          paragraphs: [
            'Estes termos são regidos pelas leis da Colômbia, sem prejuízo das normas obrigatórias de proteção ao consumidor do país de residência habitual do usuário.',
            'Para dúvidas ou notificações legais escreva para soporte@legacyxgo.com.'
          ]
        }
      ]
    },
    {
      id: 'legal',
      shortLabel: 'Aviso Legal / PI',
      title: 'Aviso Legal e Propriedade Intelectual',
      summary:
        'Identidade do titular, reserva de direitos de software e declaração explícita de independência em relação a marcas de terceiros.',
      sections: [
        {
          heading: '1. Titular do Projeto',
          paragraphs: [
            'Nome comercial / projeto: LegacyX-GO.',
            'Titular e desenvolvedor: Daniel Sanchez · País: Colômbia · E-mail oficial: soporte@legacyxgo.com.'
          ]
        },
        {
          heading: '2. Declaração de Não Afiliação',
          paragraphs: [
            'O LegacyX-GO é um jogo independente original de futebol 2D com física determinista e mecânicas próprias (Turbo, Dash, Efeito Magnus e física elástica das redes).',
            'Este projeto NÃO é afiliado, patrocinado, associado nem endossado por Haxball, Basro, FIFA, UEFA, CONMEBOL nem por qualquer liga, federação ou clube esportivo profissional.'
          ]
        },
        {
          heading: '3. Propriedade Intelectual e Reclamações',
          paragraphs: [
            'O código-fonte, arquitetura de rede, efeitos sonoros procedurais e interface gráfica são protegidos pela legislação vigente de direitos autorais.',
            'Se considerar que algum conteúdo viola direitos de propriedade intelectual, envie uma notificação fundamentada para soporte@legacyxgo.com para revisão imediata.'
          ]
        }
      ]
    },
    {
      id: 'cookies',
      shortLabel: 'Cookies / Storage',
      title: 'Armazenamento Local e Tecnologias Técnicas',
      summary:
        'Uso de localStorage técnico para sessão e controles, analítica agregada (GA4 / Firebase Analytics) e cookies publicitários do Google no Lobby.',
      sections: [
        {
          heading: '1. Armazenamento Estritamente Necessário',
          paragraphs: [
            'O LegacyX-GO usa localStorage do navegador / WebView exclusivamente para lembrar preferências técnicas essenciais do usuário:',
            '• Token/sessão de autenticação local quando o usuário faz login.\n• Configurações de idioma, áudio, controles/atalhos, layout do HUD mobile, câmera, uniforme e skin da bola.\n• Registro de aceitação dos Termos e Política de Privacidade.'
          ]
        },
        {
          heading: '2. Cookies e Tecnologias de Publicidade (Lobby)',
          paragraphs: [
            'Não executamos rastreadores publicitários durante partidas ativas. Nas páginas públicas e no Lobby, o Google Analytics 4 / Firebase Analytics podem coletar métricas agregadas de uso e desempenho, e o Google AdSense / Google AdMob podem usar cookies ou identificadores publicitários conforme https://policies.google.com/privacy.',
            'Você pode limpar esses dados ou restringir cookies de terceiros a qualquer momento nas configurações do navegador/dispositivo ou em https://adssettings.google.com.'
          ]
        }
      ]
    },
    {
      id: 'rights',
      shortLabel: 'Seus Direitos / Exclusão',
      title: 'Direitos do Usuário e Exclusão de Conta',
      summary:
        'Procedimento imediato no app e por e-mail para excluir sua conta, replays e perfil competitivo.',
      sections: [
        {
          heading: '1. Exclusão Imediata Pelo Aplicativo',
          paragraphs: [
            'Qualquer jogador autenticado pode excluir definitivamente sua conta em Ajustes (⚙) → Conta → "Excluir minha conta permanentemente".',
            'Esta ação revoga a sessão ativa e apaga irreversivelmente o perfil, estatísticas de ranking, replays salvos na nuvem e credenciais de acesso no Auth.'
          ]
        },
        {
          heading: '2. Solicitações por E-mail (LGPD / GDPR / CCPA / Lei 1581)',
          paragraphs: [
            'Você também pode solicitar acesso, retificação, portabilidade ou exclusão manual enviando um e-mail do seu endereço cadastrado para soporte@legacyxgo.com com o assunto "Solicitação de Dados / Exclusão - LegacyX-GO".',
            'Todas as solicitações verificadas são atendidas dentro dos prazos legais aplicáveis (geralmente em 48 horas e no máximo 30 dias corridos).'
          ]
        }
      ]
    }
  ]
};
