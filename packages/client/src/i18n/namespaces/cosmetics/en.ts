import type { CosmeticsDict } from '../../types.js';

export const cosmeticsEn: CosmeticsDict = {
  rarities: {
    common: 'Common',
    rare: 'Rare',
    epic: 'Epic',
    legendary: 'Legendary',
    event: 'Event'
  },
  categories: {
    avatar_preset: 'Avatars',
    frame: 'Frames',
    tag: 'Titles',
    turbo: 'Turbo',
    magnus: 'Magnus Curve',
    explosion: 'Explosions',
    ball: 'Balls',
    pitch: 'Pitches'
  },
  unlockLevel: 'Level {level}',
  unlockPrestige: 'Prestige {prestige}',
  unlockEventBeta: 'Launch Event',
  unlockGoals: '{count} Goals',
  unlockAssists: '{count} Assists',
  unlockSaves: '{count} Saves',
  unlockWins: '{count} Wins',
  byAuthor: 'by {author}',
  items: {
    preset_cyber_01: {
      name: 'Cyber Striker',
      description: 'Cyber-Pitch tactical visor and center-forward ballistic reticle.'
    },
    preset_cyber_02: {
      name: 'Neon Keeper',
      description: 'Armored hexagonal shield and electromagnetic goalkeeper gauntlet.'
    },
    preset_cyber_03: {
      name: 'Golden Captain',
      description: 'Royal emblem with trifoliate crown and solar captain armband.'
    },
    preset_cyber_04: {
      name: 'Plasma Wing',
      description: 'Supersonic crimson winglets built for wing breakthroughs.'
    },
    preset_cyber_05: {
      name: 'Tactical Droid',
      description: 'Neural synthetic core with dual optics and telemetry matrix.'
    },
    preset_cyber_06: {
      name: 'Volt Midfielder',
      description: 'Violet arc coil with high-voltage midfield nodes.'
    },
    preset_cyber_07: {
      name: 'Matrix Phantom',
      description: 'Emerald spectral silhouette with stealth visor and binary trail.'
    },
    preset_cyber_08: {
      name: 'Apex Hawk',
      description: 'Fiery raptor crest with angular offensive-press wings.'
    },
    preset_cyber_09: {
      name: 'Nova Crest',
      description: 'Cobalt binary star framed by gravitational orbital rings.'
    },
    preset_cyber_10: {
      name: 'Pitch Legend',
      description: 'Golden commemorative crest with supreme championship laurels.'
    },
    frame_default: {
      name: 'Cyber Standard',
      description: 'Clean baseline frame from the Cyber-Pitch circuit.'
    },
    frame_cyan_grid: { name: 'Cyan Grid', description: 'High-contrast geometric tactical frame.' },
    frame_neon_pulse: {
      name: 'Neon Pulse',
      description: 'Emerald ring with a continuous energy pulse.'
    },
    frame_solar_flare: {
      name: 'Solar Flare',
      description: 'Incandescent frame forged in championship finals.'
    },
    frame_gold_crest: {
      name: 'Golden Crown',
      description: 'Golden emblem reserved for elite veterans.'
    },
    frame_prestige_prism: {
      name: 'Prestige Prism',
      description: 'Chromatic halo reserved for Prestige 1+.'
    },
    frame_power_striker: { name: 'Lethal Striker', description: 'Score 25 official goals.' },
    frame_curve_master: { name: 'Magnus Architect', description: 'Record 15 official assists.' },
    frame_iron_wall: { name: 'Iron Wall', description: 'Complete 50 official saves.' },
    frame_founder_beta: {
      name: 'Beta Founder',
      description: 'Commemorative frame from the inaugural season.'
    },
    frame_emerald_circuit: {
      name: 'Emerald Circuit',
      description: 'Emerald-green tactical frame with active corners.'
    },
    frame_crimson_blaze: {
      name: 'Crimson Blaze',
      description: 'High-intensity plasma-red competitive ring.'
    },
    tag_novato: { name: 'Rookie', description: 'Starting debut title in LegacyX-GO.' },
    tag_veterano: { name: 'Veteran', description: 'Reach Level 20.' },
    tag_elite: { name: 'Elite', description: 'Reach Level 50.' },
    tag_leyenda: { name: 'Legend', description: 'Reach Prestige 1.' },
    tag_francotirador: { name: 'Sharpshooter', description: 'Achievement: 25 official goals.' },
    tag_mago_curva: { name: 'Curve Wizard', description: 'Achievement: 15 official assists.' },
    tag_guante_oro: { name: 'Golden Glove', description: 'Achievement: 50 official saves.' },
    tag_imparable: { name: 'Unstoppable', description: 'Achievement: 20 official wins.' },
    tag_fundador_beta: { name: 'Beta Founder', description: 'Inaugural season emblem.' },
    tag_estratega: { name: 'Playmaker', description: 'Shop title for tactical orchestrators.' },
    tag_galactico: { name: 'Galactic', description: 'Legendary title from the Legacy Shop.' },
    turbo_classic: { name: 'Classic Turbo', description: 'Standard cyan propulsion trail.' },
    turbo_lightning: {
      name: 'Plasma Lightning',
      description: 'Cyan-violet electrical arcs while sprinting.'
    },
    turbo_solar_fire: {
      name: 'Solar Fire',
      description: 'Molten orange incandescent magma boost.'
    },
    turbo_cyber_glitch: {
      name: 'Cyber Glitch',
      description: 'RGB digital blocks and fragmented trail.'
    },
    turbo_frost: { name: 'Arctic Frost', description: 'Hexagonal ice crystals and glacial mist.' },
    turbo_prismatic: {
      name: 'Prismatic Holo',
      description: 'High-tier multicolor spectral trail.'
    },
    magnus_cyan: { name: 'Cyan Trail', description: 'Standard luminous Magnus curve trail.' },
    magnus_helix: {
      name: 'DNA Double Helix',
      description: 'Braided dual wave along the curved trajectory.'
    },
    magnus_arc_lightning: {
      name: 'Curved Lightning',
      description: 'Jagged electric arcs wrapping the ball.'
    },
    magnus_golden_comet: { name: 'Golden Comet', description: 'Golden stardust and glowing core.' },
    magnus_tactical_laser: {
      name: 'Tactical Laser Band',
      description: 'Precision-calibrated vector ribbon.'
    },
    magnus_violet_flame: { name: 'Violet Flame', description: 'Purple and magenta dragon flare.' },
    explosion_cyber_wave: { name: 'Cyber Wave', description: 'Standard radial shockwave on goal.' },
    explosion_supernova: {
      name: 'Supernova Implosion',
      description: 'Pulls discs inward for 1.5s then blasts them radially.'
    },
    explosion_storm: {
      name: 'Electric Storm',
      description: 'Radial lightning bolts and electric shockwave.'
    },
    explosion_champion_confetti: {
      name: 'Champion Confetti',
      description: 'Festive multicolor burst with radial push.'
    },
    explosion_holo_emblem: {
      name: 'Seismic Emblem',
      description: 'Spaced double hexagonal seismic pulse.'
    },
    explosion_pixel_shatter: {
      name: 'Pixel Shatter',
      description: 'Retro voxelized block shatter.'
    },
    ball_classic: { name: 'Classic', description: 'Classic LegacyX match ball.' },
    ball_retro: { name: 'Retro', description: 'Classic stitched leather ball.' },
    ball_neon: { name: 'Neon', description: 'Cyber-Pitch neon match ball.' },
    ball_cyber: { name: 'Cyber', description: 'Emerald circuit match ball.' },
    ball_gold: { name: 'Gold', description: 'Championship golden ball.' },
    ball_solid: { name: 'Solid Color', description: 'Customizable minimalist ball.' },
    ball_champions: { name: 'Champions Starball', description: 'European star match ball.' },
    ball_wc2006: { name: 'Teamgeist 2006', description: 'Germany 2006 edition.' },
    ball_wc2010: { name: 'Jabulani 2010', description: 'South Africa 2010 edition.' },
    ball_wc2014: { name: 'Brazuca 2014', description: 'Brazil 2014 edition.' },
    ball_wc2018: { name: 'Telstar 2018', description: 'Russia 2018 edition.' },
    ball_wc2022: { name: 'Al Rihla 2022', description: 'Qatar 2022 edition.' },
    ball_wc2026: { name: 'Trionda 2026', description: 'North America 2026 edition.' },
    ball_plasma_orb: { name: 'Plasma Orb', description: 'Shop cyan-purple energy sphere.' },
    ball_obsidian_pro: {
      name: 'Obsidian Pro',
      description: 'Matte black leather with gold stitching.'
    },
    ball_solar_core: { name: 'Solar Core', description: 'Incandescent stellar magma bands.' },
    ball_prismatic_star: {
      name: 'Prismatic Star',
      description: 'Shop-edition holographic geometry.'
    },
    pitch_cyber_default: {
      name: 'Classic Cyber-Pitch',
      description: 'Nocturnal tactical surface with Cyber-Aero grid and cyan holographic markings.'
    },
    pitch_botanical_garden: {
      name: 'Botanical Garden',
      description:
        'Diagonal emerald turf with flowering corner bushes, wild patches, and crisp white nets.'
    },
    pitch_urban_street: {
      name: 'Urban Street Pitch',
      description:
        'City asphalt with metallic grates, concrete curbs, painted zones, and LX stencil.'
    },
    pitch_world_stadium: {
      name: 'World Stadium Pro',
      description:
        'Two-tone championship turf, Olympic track, LED boards, benches, and floodlights.'
    },
    pitch_arctic_ice: {
      name: 'Arctic Ice Palace',
      description:
        'Polished glacier surface with diagonal reflections, center snowflake mandala, and hex crystals.'
    },
    pitch_volcanic_magma: {
      name: 'Volcanic Magma Arena',
      description:
        'Dark basalt caldera with corner magma pools, glowing fissures, and incandescent lines.'
    },
    pitch_imperial_gold: {
      name: 'Imperial Gold Colosseum',
      description:
        'Emerald-obsidian marble with golden Art Deco filigree, laurel crown, and corner jewels.'
    },
    pitch_cosmic_galaxy: {
      name: 'Cosmic Nebula Galaxy',
      description:
        'Astral pitch suspended in deep space with vibrant nebulae, stars, constellations, and planets.'
    }
  }
};
