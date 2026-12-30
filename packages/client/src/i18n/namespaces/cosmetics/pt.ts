import type { CosmeticsDict } from '../../types.js';

export const cosmeticsPt: CosmeticsDict = {
  rarities: {
    common: 'Comum',
    rare: 'Raro',
    epic: 'Épico',
    legendary: 'Lendário',
    event: 'Evento'
  },
  categories: {
    avatar_preset: 'Avatares',
    frame: 'Molduras',
    tag: 'Títulos',
    turbo: 'Turbo',
    magnus: 'Efeito Magnus',
    explosion: 'Explosões',
    ball: 'Bolas',
    pitch: 'Campos'
  },
  unlockLevel: 'Nível {level}',
  unlockPrestige: 'Prestígio {prestige}',
  unlockEventBeta: 'Evento Inaugural',
  unlockGoals: '{count} Gols',
  unlockAssists: '{count} Assistências',
  unlockSaves: '{count} Defesas',
  unlockWins: '{count} Vitórias',
  byAuthor: 'por {author}',
  items: {
    preset_cyber_01: {
      name: 'Cyber Striker',
      description: 'Visor tático Cyber-Pitch e mira balística de centroavante.'
    },
    preset_cyber_02: {
      name: 'Neon Keeper',
      description: 'Escudo hexagonal blindado e luva eletromagnética de goleiro.'
    },
    preset_cyber_03: {
      name: 'Golden Captain',
      description: 'Emblema real com coroa trifoliada e braçadeira solar de capitão.'
    },
    preset_cyber_04: {
      name: 'Plasma Wing',
      description: 'Aletas supersônicas carmesim feitas para jogadas pelas pontas.'
    },
    preset_cyber_05: {
      name: 'Tactical Droid',
      description: 'Núcleo sintético neural com óptica dupla e matriz de telemetria.'
    },
    preset_cyber_06: {
      name: 'Volt Midfielder',
      description: 'Bobina de arco violeta com nós de alta tensão no meio-campo.'
    },
    preset_cyber_07: {
      name: 'Matrix Phantom',
      description: 'Silhueta espectral esmeralda com visor furtivo e rastro binário.'
    },
    preset_cyber_08: {
      name: 'Apex Hawk',
      description: 'Crista flamejante com asas angulares de pressão ofensiva.'
    },
    preset_cyber_09: {
      name: 'Nova Crest',
      description: 'Estrela binária azul-cobalto com anéis orbitais gravitacionais.'
    },
    preset_cyber_10: {
      name: 'Pitch Legend',
      description: 'Brasão comemorativo dourado com louros de campeão absoluto.'
    },
    frame_default: {
      name: 'Padrão Cyber',
      description: 'Moldura base limpa do circuito Cyber-Pitch.'
    },
    frame_cyan_grid: {
      name: 'Grade Ciano',
      description: 'Moldura tática geométrica de alto contraste.'
    },
    frame_neon_pulse: {
      name: 'Pulso Neon',
      description: 'Anel esmeralda com pulso energético contínuo.'
    },
    frame_solar_flare: {
      name: 'Erupção Solar',
      description: 'Moldura incandescente forjada em finais.'
    },
    frame_gold_crest: {
      name: 'Coroa Dourada',
      description: 'Emblema dourado para veteranos de elite.'
    },
    frame_prestige_prism: {
      name: 'Prisma Prestígio',
      description: 'Halo cromático reservado ao Prestígio 1+.'
    },
    frame_power_striker: { name: 'Artilheiro Letal', description: 'Marque 25 gols oficiais.' },
    frame_curve_master: {
      name: 'Arquiteto Magnus',
      description: 'Registre 15 assistências oficiais.'
    },
    frame_iron_wall: { name: 'Muralha de Ferro', description: 'Complete 50 defesas oficiais.' },
    frame_founder_beta: {
      name: 'Fundador Beta',
      description: 'Moldura comemorativa da temporada inaugural.'
    },
    frame_emerald_circuit: {
      name: 'Circuito Esmeralda',
      description: 'Moldura tática verde-esmeralda com cantos ativos.'
    },
    frame_crimson_blaze: {
      name: 'Chama Carmesim',
      description: 'Aro competitivo vermelho plasma de alta intensidade.'
    },
    tag_novato: { name: 'Novato', description: 'Título inicial de estreia no LegacyX-GO.' },
    tag_veterano: { name: 'Veterano', description: 'Alcance o Nível 20.' },
    tag_elite: { name: 'Elite', description: 'Alcance o Nível 50.' },
    tag_leyenda: { name: 'Lenda', description: 'Alcance o Prestígio 1.' },
    tag_francotirador: { name: 'Atirador', description: 'Conquista: 25 gols oficiais.' },
    tag_mago_curva: { name: 'Mago da Curva', description: 'Conquista: 15 assistências oficiais.' },
    tag_guante_oro: { name: 'Luva de Ouro', description: 'Conquista: 50 defesas oficiais.' },
    tag_imparable: { name: 'Imparável', description: 'Conquista: 20 vitórias oficiais.' },
    tag_fundador_beta: { name: 'Fundador Beta', description: 'Emblema da temporada inaugural.' },
    tag_estratega: { name: 'Estrategista', description: 'Título da Loja para armadores de jogo.' },
    tag_galactico: { name: 'Galáctico', description: 'Título lendário da Loja Legacy.' },
    turbo_classic: { name: 'Turbo Clássico', description: 'Rastro ciano padrão de propulsão.' },
    turbo_lightning: {
      name: 'Relâmpago Plasma',
      description: 'Descargas elétricas ciano-violeta ao acelerar.'
    },
    turbo_solar_fire: {
      name: 'Fogo Solar',
      description: 'Propulsão de magma e incandescência laranja.'
    },
    turbo_cyber_glitch: {
      name: 'Cyber Glitch',
      description: 'Blocos digitais RGB e rastro fragmentado.'
    },
    turbo_frost: { name: 'Geada Ártica', description: 'Cristais hexagonais e névoa glacial.' },
    turbo_prismatic: {
      name: 'Holográfico Prismático',
      description: 'Rastro espectral multicolorido de alto nível.'
    },
    magnus_cyan: { name: 'Rastro Ciano', description: 'Rastro luminoso padrão de efeito Magnus.' },
    magnus_helix: {
      name: 'Dupla Hélice DNA',
      description: 'Onda dupla trançada na trajetória curva.'
    },
    magnus_arc_lightning: {
      name: 'Raio Curvo',
      description: 'Segmentos elétricos envolvendo a bola.'
    },
    magnus_golden_comet: {
      name: 'Cometa Dourado',
      description: 'Poeira estelar dourada e núcleo luminoso.'
    },
    magnus_tactical_laser: {
      name: 'Faixa Tática Laser',
      description: 'Fita vetorial de precisão calibrada.'
    },
    magnus_violet_flame: { name: 'Chama Violeta', description: 'Labareda dragão roxa e magenta.' },
    explosion_cyber_wave: {
      name: 'Onda Cyber',
      description: 'Onda expansiva radial padrão ao marcar.'
    },
    explosion_supernova: {
      name: 'Implosão Supernova',
      description: 'Atrai discos por 1.5s e os expulsa em explosão radial.'
    },
    explosion_storm: {
      name: 'Tempestade Elétrica',
      description: 'Raios radiais e onda expansiva elétrica.'
    },
    explosion_champion_confetti: {
      name: 'Confete Campeão',
      description: 'Explosão festiva multicolorida com impulso radial.'
    },
    explosion_holo_emblem: {
      name: 'Emblema Sísmico',
      description: 'Pulso sísmico hexagonal duplo espaçado.'
    },
    explosion_pixel_shatter: {
      name: 'Pixel Shatter',
      description: 'Fragmentação retrô em blocos voxelizados.'
    },
    ball_classic: { name: 'Clássica', description: 'Bola clássica LegacyX.' },
    ball_retro: { name: 'Retrô', description: 'Bola de couro costurado clássico.' },
    ball_neon: { name: 'Neon', description: 'Bola neon Cyber-Pitch.' },
    ball_cyber: { name: 'Cyber', description: 'Bola circuito esmeralda.' },
    ball_gold: { name: 'Ouro', description: 'Bola dourada de campeonato.' },
    ball_solid: { name: 'Cor Sólida', description: 'Bola minimalista personalizável.' },
    ball_champions: { name: 'Champions Starball', description: 'Bola estelar europeia.' },
    ball_wc2006: { name: 'Teamgeist 2006', description: 'Edição Alemanha 2006.' },
    ball_wc2010: { name: 'Jabulani 2010', description: 'Edição África do Sul 2010.' },
    ball_wc2014: { name: 'Brazuca 2014', description: 'Edição Brasil 2014.' },
    ball_wc2018: { name: 'Telstar 2018', description: 'Edição Rússia 2018.' },
    ball_wc2022: { name: 'Al Rihla 2022', description: 'Edição Catar 2022.' },
    ball_wc2026: { name: 'Trionda 2026', description: 'Edição América do Norte 2026.' },
    ball_plasma_orb: {
      name: 'Orbe de Plasma',
      description: 'Esfera energética ciano-roxa da loja.'
    },
    ball_obsidian_pro: {
      name: 'Obsidiana Pro',
      description: 'Couro preto fosco com costuras douradas.'
    },
    ball_solar_core: {
      name: 'Núcleo Solar',
      description: 'Faixas incandescentes de magma estelar.'
    },
    ball_prismatic_star: {
      name: 'Estrela Prismática',
      description: 'Geometria holográfica edição Loja.'
    },
    pitch_cyber_default: {
      name: 'Cyber-Pitch Clássico',
      description: 'Superfície tática noturna com grade Cyber-Aero e marcação holográfica ciano.'
    },
    pitch_botanical_garden: {
      name: 'Jardim Botânico',
      description:
        'Grama diagonal esmeralda com arbustos floridos nos cantos, vegetação silvestre e redes brancas.'
    },
    pitch_urban_street: {
      name: 'Quadra de Rua Urbana',
      description:
        'Asfalto urbano com grelhas metálicas, calçadas de concreto, áreas pintadas e estêncil LX.'
    },
    pitch_world_stadium: {
      name: 'Estádio Mundial Pro',
      description:
        'Gramado bicolor de campeonato, pista olímpica, painéis LED, bancos e refletores.'
    },
    pitch_arctic_ice: {
      name: 'Palácio de Gelo Ártico',
      description:
        'Geleira polida com reflexos diagonais, mandala de floco central e cristais hexagonais.'
    },
    pitch_volcanic_magma: {
      name: 'Arena Vulcânica Magma',
      description:
        'Caldeira de basalto escuro com poços de magma nos cantos, fissuras ardentes e linhas incandescentes.'
    },
    pitch_imperial_gold: {
      name: 'Coliseu Dourado Imperial',
      description:
        'Mármore esmeralda-obsidiana com filigrana Art Déco dourada, coroa de louros e joias nos cantos.'
    },
    pitch_cosmic_galaxy: {
      name: 'Galáxia Nebulosa Espacial',
      description:
        'Campo astral suspenso no vácuo com nebulosas vibrantes, estrelas, constelações e planetas.'
    }
  }
};
