import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CLIENT_ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(CLIENT_ROOT, 'src', 'content', 'editorialData.json');
const DIST_DIR = path.join(CLIENT_ROOT, 'dist');
const OUT_PATH = path.join(DIST_DIR, 'ssr-bodies.json');

const DISCORD_URL = 'https://discord.gg/VBg4fqdY4N';
const SUPPORT_EMAIL = 'soporte@legacyxgo.com';

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripTagsAndCountWords(html) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return 0;
  return text.split(' ').length;
}

function renderHeader(locale) {
  const home = locale === 'en' ? '/en/' : locale === 'pt' ? '/pt/' : '/';
  const haxball =
    locale === 'en'
      ? '/en/games-like-haxball'
      : locale === 'pt'
        ? '/pt/jogos-como-haxball'
        : '/juegos-como-haxball';
  const howto = locale === 'en' ? '/en/how-to-play' : '/como-jugar';
  const about = locale === 'en' ? '/en/about' : '/acerca-de';
  const contact = locale === 'en' ? '/en/contact' : '/contacto';

  return `<header class="ssr-header">
  <a href="${home}" class="ssr-brand">LegacyX-GO</a>
  <nav class="ssr-nav" aria-label="Navegación principal">
    <a href="${haxball}">${locale === 'en' ? 'Like HaxBall' : locale === 'pt' ? 'Como HaxBall' : 'Como HaxBall'}</a>
    <a href="${howto}">${locale === 'en' ? 'How to play' : locale === 'pt' ? 'Como jogar' : 'Cómo jugar'}</a>
    <a href="/novedades">${locale === 'en' ? 'Devlog' : locale === 'pt' ? 'Novidades' : 'Novedades'}</a>
    <a href="${about}">${locale === 'en' ? 'About' : locale === 'pt' ? 'Sobre' : 'Acerca de'}</a>
    <a href="${contact}">${locale === 'en' ? 'Contact' : locale === 'pt' ? 'Contato' : 'Contacto'}</a>
    <a href="/play" class="ssr-cta">${locale === 'en' ? 'Play' : locale === 'pt' ? 'Jogar' : 'Jugar'}</a>
  </nav>
</header>`;
}

function renderFooter(locale) {
  const about = locale === 'en' ? '/en/about' : '/acerca-de';
  const contact = locale === 'en' ? '/en/contact' : '/contacto';

  return `<footer class="ssr-footer">
  <nav aria-label="Enlaces legales y comunidad">
    <a href="${about}">${locale === 'en' ? 'About' : locale === 'pt' ? 'Sobre' : 'Acerca de'}</a>
    <a href="${contact}">${locale === 'en' ? 'Contact' : locale === 'pt' ? 'Contato' : 'Contacto'}</a>
    <a href="/novedades">${locale === 'en' ? 'Devlog' : locale === 'pt' ? 'Novidades' : 'Novedades'}</a>
    <a href="/legal/privacy">${locale === 'en' ? 'Privacy Policy' : locale === 'pt' ? 'Política de Privacidade' : 'Política de Privacidad'}</a>
    <a href="/legal/terms">${locale === 'en' ? 'Terms of Service' : locale === 'pt' ? 'Termos de Serviço' : 'Condiciones del Servicio'}</a>
    <a href="/legal/cookies">Cookies</a>
    <a href="/delete-account">${locale === 'en' ? 'Delete Account' : locale === 'pt' ? 'Excluir conta' : 'Eliminar cuenta'}</a>
    <a href="${DISCORD_URL}" rel="noopener noreferrer">Discord</a>
    <a href="https://www.youtube.com/@LegacyX-GO" rel="noopener noreferrer">YouTube</a>
    <a href="https://www.instagram.com/legacyxgo/" rel="noopener noreferrer">Instagram</a>
    <a href="https://www.tiktok.com/@legacyxgo" rel="noopener noreferrer">TikTok</a>
    <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>
  </nav>
  <p>© 2026 LegacyX-GO · https://www.legacyxgo.com</p>
</footer>`;
}

function renderSections(sections) {
  return sections
    .map((sec) => {
      const ps = (sec.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join('\n    ');
      const bullets =
        sec.bullets && sec.bullets.length
          ? `<ul>\n      ${sec.bullets.map((b) => `<li>${esc(b)}</li>`).join('\n      ')}\n    </ul>`
          : '';
      return `<section>
    <h2>${esc(sec.heading)}</h2>
    ${ps}
    ${bullets}
  </section>`;
    })
    .join('\n  ');
}

function renderRelatedLinks(relatedSlugs, locale, data) {
  if (!relatedSlugs || !relatedSlugs.length) return '';
  const items = relatedSlugs
    .map((slug) => {
      const bucket = data.guides[slug];
      if (!bucket) return '';
      const art = bucket[locale] || bucket.es || bucket.en;
      if (!art) return '';
      return `<li><a href="${esc(art.path)}">${esc(art.title)}</a></li>`;
    })
    .filter(Boolean)
    .join('\n      ');
  if (!items) return '';
  const heading =
    locale === 'en'
      ? 'Related guides'
      : locale === 'pt'
        ? 'Guias relacionados'
        : 'Guías relacionadas';
  return `<section>
    <h2>${heading}</h2>
    <ul>
      ${items}
      <li><a href="/novedades">${locale === 'en' ? 'LegacyX-GO Engineering Devlog' : 'Novedades y Devlog de Ingeniería'}</a></li>
    </ul>
  </section>`;
}

function renderGuideBody(article, locale, data) {
  const diagramNote =
    article.diagramKind === 'magnus'
      ? `<p><em>${locale === 'en' ? 'Interactive trajectory illustration: straight strike vs. clockwise and counter-clockwise Magnus curve shots.' : 'Diagrama táctico: comparación entre disparo recto y trayectorias curvas con efecto Magnus lateral.'}</em></p>`
      : article.diagramKind === 'formation'
        ? `<p><em>${locale === 'en' ? 'Tactical 3v3 formation diagram: Anchor (GK/DEF), Pivot (MID), and Striker (FWD) spacing zones.' : 'Diagrama táctico 3v3: cobertura escalonada de Cierre/Portero, Pivote y Delantero.'}</em></p>`
        : '';

  const tableHtml = article.table
    ? `<div class="ssr-table-wrap"><table>
    <caption>${esc(article.table.caption)}</caption>
    <thead><tr>${article.table.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>
      ${article.table.rows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('\n      ')}
    </tbody>
  </table></div>`
    : '';

  const faqsHtml =
    article.faqs && article.faqs.length
      ? `<section>
    <h2>${locale === 'en' ? 'Frequently asked questions' : locale === 'pt' ? 'Perguntas frequentes' : 'Preguntas frecuentes'}</h2>
    ${article.faqs.map((f) => `<details open><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n    ')}
  </section>`
      : '';

  const ctaLabel =
    locale === 'en'
      ? 'PLAY NOW — Free in 1 click'
      : locale === 'pt'
        ? 'JOGAR AGORA — Grátis em 1 clique'
        : 'JUGAR AHORA — Gratis en 1 clic';

  return `<div class="ssr-shell">
${renderHeader(locale)}
<main class="ssr-main">
  <article>
    <p class="ssr-badge">${esc(article.badge)} · ${esc(article.updatedAt)}</p>
    <h1>${esc(article.title)}</h1>
    <p class="ssr-lead">${esc(article.lead)}</p>
    <p><a href="/play" class="ssr-cta">${ctaLabel}</a></p>
    ${diagramNote}
    ${tableHtml}
    ${renderSections(article.sections)}
    ${faqsHtml}
    ${renderRelatedLinks(article.related, locale, data)}
  </article>
</main>
${renderFooter(locale)}
</div>`;
}

function renderDevlogHubBody(posts) {
  const cards = posts
    .map(
      (p) => `<article class="ssr-card">
    <p class="ssr-badge">${esc(p.category)} · ${esc(p.date)} · ${esc(p.readingMinutes)} min</p>
    <h2><a href="/novedades/${esc(p.slug)}">${esc(p.title)}</a></h2>
    <p>${esc(p.summary)}</p>
    <p>${esc(p.callout)}</p>
    <p><a href="/novedades/${esc(p.slug)}">Leer artículo completo →</a></p>
  </article>`
    )
    .join('\n  ');

  return `<div class="ssr-shell">
${renderHeader('es')}
<main class="ssr-main">
  <p class="ssr-badge">DEVLOG E INGENIERÍA</p>
  <h1>Novedades y Diario de Desarrollo de LegacyX-GO</h1>
  <p class="ssr-lead">Notas técnicas, actualizaciones de versión y arquitectura detrás del motor determinista a 60 Hz, la red P2P WebRTC, el efecto Magnus y los controles móviles nativos de LegacyX-GO.</p>
  ${cards}
  <section>
    <h2>Explora las guías del juego</h2>
    <ul>
      <li><a href="/juegos-como-haxball">Juegos como HaxBall en PC y Móvil</a></li>
      <li><a href="/futbol-online-con-amigos">Fútbol online con amigos en salas privadas</a></li>
      <li><a href="/como-jugar">Cómo jugar y controles completos</a></li>
      <li><a href="/guias/efecto-magnus">Guía técnica del efecto Magnus</a></li>
      <li><a href="/guias/estrategia-y-posiciones">Estrategia y posiciones en 3v3</a></li>
    </ul>
  </section>
</main>
${renderFooter('es')}
</div>`;
}

function renderDevlogPostBody(post, allPosts) {
  const others = allPosts
    .filter((p) => p.slug !== post.slug)
    .map((p) => `<li><a href="/novedades/${esc(p.slug)}">${esc(p.title)}</a> (${esc(p.date)})</li>`)
    .join('\n      ');

  return `<div class="ssr-shell">
${renderHeader('es')}
<main class="ssr-main">
  <article>
    <p class="ssr-badge">${esc(post.category)} · ${esc(post.date)} · ${esc(post.author)} · ${esc(post.readingMinutes)} min</p>
    <h1>${esc(post.title)}</h1>
    <p class="ssr-lead">${esc(post.summary)}</p>
    <blockquote>${esc(post.callout)}</blockquote>
    ${renderSections(post.sections)}
    <p><a href="/play" class="ssr-cta">Probar en la cancha ahora</a></p>
    <section>
      <h2>Más artículos en Novedades</h2>
      <ul>
        ${others}
        <li><a href="/novedades">Ver todos los artículos del devlog</a></li>
      </ul>
    </section>
  </article>
</main>
${renderFooter('es')}
</div>`;
}

function renderTrustBody(page, locale) {
  const hl = (page.highlights || [])
    .map((h) => `<li><strong>${esc(h.label)}:</strong> ${esc(h.value)}</li>`)
    .join('\n      ');

  return `<div class="ssr-shell">
${renderHeader(locale)}
<main class="ssr-main">
  <article>
    <p class="ssr-badge">${esc(page.badge)} · ${esc(page.updatedAt)}</p>
    <h1>${esc(page.title)}</h1>
    <p class="ssr-lead">${esc(page.lead)}</p>
    <ul>
      ${hl}
    </ul>
    ${renderSections(page.sections)}
    <p><a href="/play" class="ssr-cta">${locale === 'en' ? 'Play LegacyX-GO' : 'Jugar a LegacyX-GO'}</a></p>
  </article>
</main>
${renderFooter(locale)}
</div>`;
}

function renderLegalBody(key, entry) {
  return `<div class="ssr-shell">
${renderHeader('es')}
<main class="ssr-main">
  <article>
    <p class="ssr-badge">CENTRO LEGAL · ${esc(key.toUpperCase())}</p>
    <h1>${esc(entry.title)}</h1>
    <p class="ssr-lead">${esc(entry.summary)}</p>
    ${entry.sections && entry.sections.length ? renderSections(entry.sections) : ''}
    <p>Para solicitudes formales, consultas de privacidad o ejercicio de derechos ARCO/GDPR puedes escribir a <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> o gestionar tu cuenta en <a href="/delete-account">/delete-account</a>.</p>
    <section>
      <h2>Documentación legal disponible</h2>
      <ul>
        <li><a href="/legal">Centro Legal</a></li>
        <li><a href="/legal/privacy">Política de Privacidad</a></li>
        <li><a href="/legal/terms">Condiciones del Servicio</a></li>
        <li><a href="/legal/cookies">Política de Cookies</a></li>
        <li><a href="/legal/legal">Aviso Legal</a></li>
        <li><a href="/legal/rights">Derechos de Usuario</a></li>
      </ul>
    </section>
  </article>
</main>
${renderFooter('es')}
</div>`;
}

function renderLegalHubBody(legalSsr) {
  const cards = Object.entries(legalSsr)
    .map(
      ([k, entry]) => `<section class="ssr-card">
    <h2><a href="/legal/${esc(k)}">${esc(entry.title)}</a></h2>
    <p>${esc(entry.summary)}</p>
    <p><a href="/legal/${esc(k)}">Leer documento completo →</a></p>
  </section>`
    )
    .join('\n  ');

  return `<div class="ssr-shell">
${renderHeader('es')}
<main class="ssr-main">
  <p class="ssr-badge">DOCUMENTACIÓN OFICIAL</p>
  <h1>Centro Legal y Documentación — LegacyX-GO</h1>
  <p class="ssr-lead">Índice centralizado de las políticas oficiales de privacidad, uso, cookies, titularidad y derechos de los jugadores de LegacyX-GO en Web y Android.</p>
  ${cards}
  <section>
    <h2>Gestión directa de tu cuenta</h2>
    <p>Si deseas borrar permanentemente tu cuenta y todos tus datos en la nube, accede a <a href="/delete-account">/delete-account</a> o escribe a <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>
  </section>
</main>
${renderFooter('es')}
</div>`;
}

function renderDeleteAccountBody() {
  return `<div class="ssr-shell">
${renderHeader('es')}
<main class="ssr-main">
  <article>
    <p class="ssr-badge">AUTOSERVICIO GDPR · GOOGLE PLAY</p>
    <h1>Eliminar Cuenta y Datos — LegacyX-GO</h1>
    <p class="ssr-lead">En LegacyX-GO tienes control total sobre tu información personal. Puedes solicitar y completar la eliminación permanente de tu cuenta oficial en cualquier momento sin costes ni esperas innecesarias.</p>
    <section>
      <h2>Qué datos se eliminan de forma permanente</h2>
      <ul>
        <li>Credenciales y usuario de autenticación en Supabase Auth.</li>
        <li>Perfil de jugador, apodo registrado, rol competitivo y calificación ELO.</li>
        <li>Estadísticas acumuladas (goles, asistencias, atajadas, MVPs) y cosméticos vinculados.</li>
        <li>Archivos de repetición (replays) almacenados en la nube asociados a tu cuenta.</li>
      </ul>
    </section>
    <section>
      <h2>Cómo eliminar tu cuenta paso a paso</h2>
      <ul>
        <li>Opción 1 (autoservicio web): inicia sesión en esta página y confirma la eliminación definitiva en un clic.</li>
        <li>Opción 2 (dentro del juego o app Android): ve a Ajustes &gt; Cuenta &gt; Eliminar mi cuenta.</li>
        <li>Opción 3 (asistencia manual): si perdiste acceso a tu correo, escríbenos a <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</li>
      </ul>
    </section>
    <p>Consulta también nuestra <a href="/legal/privacy">Política de Privacidad</a> y la sección de <a href="/legal/rights">Derechos de Usuario (ARCO y GDPR)</a>.</p>
  </article>
</main>
${renderFooter('es')}
</div>`;
}

function renderLandingBody(locale) {
  if (locale === 'en') {
    return `<div class="ssr-shell">
${renderHeader('en')}
<main class="ssr-main">
  <section>
    <p class="ssr-badge">2D ARCADE SOCCER · WEB &amp; MOBILE</p>
    <h1>LegacyX-GO</h1>
    <p class="ssr-lead">Play free 2D multiplayer soccer right in your browser — no download required. Built with a deterministic 60 Hz physics engine, real Magnus curve shots, turbo and stamina-based dash, low-latency WebRTC P2P rooms, smart bots, cloud replays, and native mobile touch controls for PC and Android.</p>
    <p><a href="/play" class="ssr-cta">PLAY NOW — Free in 1 click</a> · <a href="${DISCORD_URL}" rel="noopener noreferrer">Official Discord</a></p>
  </section>
  <section>
    <h2>Game Modes for Every Squad</h2>
    <p>Whether you want a quick duel during a break or an organized evening league with friends, every mode shares the exact same deterministic 60 Hz simulation so ball bounces and curve angles stay consistent across desktop and mobile.</p>
    <ul>
      <li><strong>1v1 Tactical Duel:</strong> Head-to-head matchups decided by dash timing, stamina efficiency, and Magnus spin placement.</li>
      <li><strong>3v3 Competitive &amp; 24/7 Bots:</strong> Jump into active rooms instantly against smart bots that yield their slot automatically when human players arrive.</li>
      <li><strong>Private Rooms up to 11v11:</strong> Host password-protected lobbies, pick stadium size, score limit and clock, and share your invite link on Discord or WhatsApp.</li>
      <li><strong>ELO Ranked Ladder &amp; Clubs:</strong> Compete in seasonal rankings tracking ELO, goals, assists, and saves alongside custom kits and daily missions.</li>
    </ul>
  </section>
  <section>
    <h2>Key Technical Features</h2>
    <ul>
      <li><strong>Real-time P2P WebRTC Netcode:</strong> Direct unordered DataChannels reduce jitter and keep shots responsive across desktop and mobile players.</li>
      <li><strong>Native Mobile Touch HUD:</strong> Landscape mobile controls with responsive joystick and dedicated kick, turbo, and dash buttons, plus keyboard, 360° mouse aim, and Gamepad support.</li>
      <li><strong>Magnus Curve, Turbo &amp; Dash:</strong> Bend shots around defenders with spin, manage your stamina bar carefully, and break through pressure with timed dashes.</li>
      <li><strong>Cloud Replays &amp; 9:16 Export:</strong> Save matches and export crisp 16:9 highlights or vertical 9:16 clips formatted for TikTok, Reels, and Shorts.</li>
    </ul>
  </section>
  <section>
    <h2>Guides, Tactics &amp; Engineering Devlog</h2>
    <ul>
      <li><a href="/en/games-like-haxball">Games Like HaxBall on PC &amp; Mobile (Full Comparison)</a></li>
      <li><a href="/en/soccer-with-friends">How to Play Soccer Online With Friends in 3 Steps</a></li>
      <li><a href="/en/how-to-play">How to Play &amp; Complete Controls Guide</a></li>
      <li><a href="/en/guides/magnus-effect">Magnus Effect Curve Physics Guide</a></li>
      <li><a href="/en/guides/tactics-and-positions">3v3 Tactics, Rotations &amp; Positions</a></li>
      <li><a href="/novedades">Engineering Devlog &amp; Release Notes</a></li>
    </ul>
  </section>
  <section>
    <h2>Frequently Asked Questions</h2>
    <details open><summary>Is LegacyX-GO free and browser-based?</summary><p>Yes. Play 100% free in any modern browser on PC or mobile with no downloads required, plus an installable Android app.</p></details>
    <details open><summary>Do I need an account to play?</summary><p>No. Enter as a guest in 1 click with an editable nickname. Google Sign-In or email registration is completely optional to store ELO, cosmetics, and cloud replays.</p></details>
    <details open><summary>How is LegacyX-GO different from HaxBall?</summary><p>It adds native mobile touch controls, deterministic 60 Hz physics with Magnus curve, stamina-based turbo and dash, 16:9 and 9:16 replay export, smart bots, and ELO ranked ladders.</p></details>
    <details open><summary>Can mobile players join PC friends?</summary><p>Yes. WebRTC P2P rooms are cross-platform across desktop browsers, mobile web, and Android devices.</p></details>
  </section>
  <section id="about">
    <h2>Google Sign-In (OAuth) Transparency</h2>
    <p>You can play in Guest Mode without signing up. If you choose to sign in with Google, LegacyX-GO requests only your basic identity and verified email address for account authentication, player profile management, ELO statistics, and cloud replays. We never access contacts, files, or calendars. Delete your account anytime at <a href="/delete-account">/delete-account</a> or review our <a href="/legal/privacy">Privacy Policy</a>.</p>
  </section>
</main>
${renderFooter('en')}
</div>`;
  }

  if (locale === 'pt') {
    return `<div class="ssr-shell">
${renderHeader('pt')}
<main class="ssr-main">
  <section>
    <p class="ssr-badge">FUTEBOL ARCADE 2D · WEB E CELULAR</p>
    <h1>LegacyX-GO</h1>
    <p class="ssr-lead">Jogue futebol 2D multiplayer grátis direto no navegador sem baixar nada. Física determinista a 60 Hz, chutes com efeito Magnus, turbo, dash com stamina, salas P2P WebRTC de baixa latência, bots inteligentes, replays na nuvem e controles táteis nativos para celular e Android.</p>
    <p><a href="/play" class="ssr-cta">JOGAR AGORA — Grátis em 1 clique</a> · <a href="${DISCORD_URL}" rel="noopener noreferrer">Discord Oficial</a></p>
  </section>
  <section>
    <h2>Modos de jogo para cada partida</h2>
    <ul>
      <li><strong>1v1 Duelo Tático:</strong> Confrontos diretos decididos por tempo de dash, gestão de stamina e curva Magnus.</li>
      <li><strong>3v3 Competitivo e Bots 24/7:</strong> Entre direto em salas ativas contra bots que cedem vaga automaticamente para jogadores humanos.</li>
      <li><strong>Salas Privadas até 11v11:</strong> Crie lobbies com senha, escolha estádio e regras, e compartilhe o link no Discord ou WhatsApp.</li>
      <li><strong>Ranking ELO e Clubes:</strong> Suba na tabela global de ELO, gols, assistências e defesas com missões diárias.</li>
    </ul>
  </section>
  <section>
    <h2>Recursos principais</h2>
    <ul>
      <li><strong>Salas P2P WebRTC em tempo real:</strong> Conexão direta de baixa latência entre jogadores de PC e celular.</li>
      <li><strong>Controles táteis nativos:</strong> HUD horizontal responsivo com joystick e botões dedicados, além de teclado, mouse 360° e Gamepad.</li>
      <li><strong>Efeito Magnus, turbo e dash:</strong> Faça golaços com curva, proteja sua stamina e supere marcadores com dashes precisos.</li>
      <li><strong>Replays na nuvem e exportação 9:16:</strong> Grave partidas e exporte clipes verticais para TikTok, Reels e Shorts.</li>
    </ul>
  </section>
  <section>
    <h2>Guias e comparativos</h2>
    <ul>
      <li><a href="/pt/jogos-como-haxball">Jogos Parecidos com HaxBall (PC e Celular)</a></li>
      <li><a href="/futbol-online-con-amigos">Futebol online com amigos em salas privadas</a></li>
      <li><a href="/como-jugar">Como jogar e controles completos</a></li>
      <li><a href="/guias/efecto-magnus">Guia do efeito Magnus</a></li>
      <li><a href="/guias/estrategia-y-posiciones">Estratégia e posições 3v3</a></li>
      <li><a href="/novedades">Novidades e Devlog técnico</a></li>
    </ul>
  </section>
  <section>
    <h2>Perguntas frequentes</h2>
    <details open><summary>LegacyX-GO é grátis e roda sem baixar?</summary><p>Sim! É 100% gratuito direto no navegador no PC ou celular, além de contar com app Android.</p></details>
    <details open><summary>Preciso criar conta para jogar?</summary><p>Não. Entre como convidado em 1 clique. O login com Google ou e-mail é opcional para salvar ELO, cosméticos e replays.</p></details>
    <details open><summary>Qual a diferença entre LegacyX-GO e HaxBall?</summary><p>Controles táteis nativos no celular, física 60 Hz com efeito Magnus, turbo e dash com stamina, exportação de replays 16:9 e 9:16, bots e ranking ELO.</p></details>
    <details open><summary>Quem joga no celular pode jogar com amigos no PC?</summary><p>Sim, as salas P2P WebRTC são multiplataforma entre PC, mobile web e Android.</p></details>
  </section>
  <section id="about">
    <h2>Transparência de Login com Google (OAuth)</h2>
    <p>Você pode jogar como convidado sem cadastro. Se optar por entrar com Google, solicitamos apenas identidade básica e e-mail verificado para autenticação, perfil, ranking ELO e replays na nuvem. Exclua sua conta quando quiser em <a href="/delete-account">/delete-account</a> e consulte nossa <a href="/legal/privacy">Política de Privacidade</a>.</p>
  </section>
</main>
${renderFooter('pt')}
</div>`;
  }

  return `<div class="ssr-shell">
${renderHeader('es')}
<main class="ssr-main">
  <section>
    <p class="ssr-badge">FÚTBOL ARCADE 2D · WEB Y MÓVIL</p>
    <h1>LegacyX-GO</h1>
    <p class="ssr-lead">LegacyX-GO es un juego de fútbol multijugador 2D gratis y sin descargar para PC y móvil. Construido sobre un motor de física determinista a 60 Hz con detección continua de colisiones, añade tiros curvos con efecto Magnus, turbo, dash con gestión de estamina, salas P2P WebRTC de baja latencia, bots inteligentes 24/7, replays en la nube con exportación 9:16 y controles táctiles nativos.</p>
    <p><a href="/play" class="ssr-cta">JUGAR AHORA — Gratis en 1 clic</a> · <a href="${DISCORD_URL}" rel="noopener noreferrer">Discord Oficial</a></p>
  </section>
  <section>
    <h2>Modos de juego para cada partida</h2>
    <p>Desde duelos tácticos 1v1 hasta ligas organizadas en salas privadas de hasta 11v11, todos los modos corren sobre exactamente la misma simulación física a 60 Hz. Eso garantiza que la potencia de disparo, el rebote en postes y la curva Magnus se sientan idénticos en cualquier navegador o teléfono Android.</p>
    <ul>
      <li><strong>1v1 Duelo Táctico:</strong> Enfrentamientos directos donde el timing del dash, la gestión de estamina y el efecto Magnus deciden cada gol.</li>
      <li><strong>3v3 Competitivo y Bots 24/7:</strong> El formato favorito de la comunidad. Entra al instante contra bots inteligentes que ceden su plaza cuando llegan jugadores humanos.</li>
      <li><strong>Salas Privadas hasta 11v11:</strong> Crea lobbies con contraseña, elige tamaño de estadio, límite de goles y tiempo, y comparte el enlace por Discord o WhatsApp en un clic.</li>
      <li><strong>Ranking ELO y Clubes:</strong> Suma puntos de temporada, consulta tus goles, asistencias y atajadas, y compite en tablas globales junto a tu club con uniformes personalizados.</li>
    </ul>
  </section>
  <section>
    <h2>Hecho para jugar competitivo al instante</h2>
    <p>El proyecto nace para resolver las limitaciones históricas del fútbol 2D de navegador: soporte móvil inexistente, lobbies vacíos en horarios valle y falta de herramientas modernas para creadores y equipos competitivos.</p>
    <ul>
      <li><strong>Salas multijugador P2P en tiempo real:</strong> Conexión directa WebRTC sobre DataChannels no ordenados para mantener respuestas rápidas sin bloqueo Head-of-Line.</li>
      <li><strong>Controles táctiles nativos en móvil:</strong> HUD horizontal optimizado con joystick y botones dedicados para móvil, además de teclado, ratón 360° y mando Gamepad.</li>
      <li><strong>Efecto Magnus, turbo y dash:</strong> Mete goles al ángulo con disparos curvos, dosifica tu barra de estamina y rompe líneas rivales con dashes precisos.</li>
      <li><strong>Bots y práctica instantánea:</strong> Entrena disparos con efecto, salidas desde portería o juega 3v3 vs bots desde el primer segundo.</li>
      <li><strong>Replays en la nube y exportación 9:16:</strong> Guarda partidos y expórtalos en video 16:9 o vertical 9:16 listo para TikTok, Reels y Shorts con marca de agua limpia.</li>
      <li><strong>Ranking ELO, clubes y temporadas:</strong> Progreso persistente opcional, misiones diarias, recompensas estéticas y clasificación global por categorías.</li>
    </ul>
  </section>
  <section>
    <h2>Guías, tácticas y devlog de ingeniería</h2>
    <p>Además del juego, mantenemos documentación técnica y guías estratégicas originales para ayudarte a mejorar tu nivel y comprender cómo funciona cada sistema.</p>
    <ul>
      <li><a href="/juegos-como-haxball">Juegos como HaxBall en PC y Móvil — Comparativa detallada</a></li>
      <li><a href="/futbol-online-con-amigos">Fútbol online con amigos — Cómo crear sala privada en 3 pasos</a></li>
      <li><a href="/como-jugar">Cómo jugar LegacyX-GO — Controles de teclado, ratón, mando y móvil</a></li>
      <li><a href="/guias/efecto-magnus">Guía del efecto Magnus — Física de giro, ángulos y tiros con comba</a></li>
      <li><a href="/guias/estrategia-y-posiciones">Estrategia y posiciones 3v3 — Rotaciones, cobertura y presión</a></li>
      <li><a href="/novedades">Novedades y Devlog — Ingeniería de 60 Hz, WebRTC P2P y versión v1.1</a></li>
    </ul>
  </section>
  <section>
    <h2>Preguntas frecuentes</h2>
    <details open><summary>¿LegacyX-GO es gratis y funciona sin descargar?</summary><p>Sí. Es 100% gratuito y se juega directamente desde el navegador en PC o móvil. También cuenta con versión Android instalable.</p></details>
    <details open><summary>¿Necesito crear cuenta para jugar?</summary><p>No. Puedes entrar como invitado en 1 clic con un apodo editable. Crear cuenta con Google o correo es opcional para guardar ELO, cosméticos y replays en la nube.</p></details>
    <details open><summary>¿Qué diferencia a LegacyX-GO de HaxBall?</summary><p>Añade controles táctiles nativos para móvil, física determinista a 60 Hz con efecto Magnus, turbo y dash con estamina, exportación de replays 16:9 y 9:16, bots inteligentes y ranking ELO.</p></details>
    <details open><summary>¿Puedo jugar en celular con amigos de PC?</summary><p>Sí, las salas P2P WebRTC son multiplataforma entre navegador de escritorio, móvil y Android sin descargas adicionales.</p></details>
  </section>
  <section id="about">
    <h2>Transparencia de acceso con Google (OAuth)</h2>
    <p>Puedes jugar en Modo Invitado sin registrarte. Si decides iniciar sesión con Google, LegacyX-GO solicita únicamente tu identidad básica y correo electrónico verificado para autenticar tu cuenta oficial, gestionar tu perfil, registrar estadísticas y ranking ELO, y almacenar replays en la nube. No accedemos a tus contactos, archivos ni calendario. Puedes eliminar tu cuenta en <a href="/delete-account">/delete-account</a> o consultar nuestra <a href="/legal/privacy">Política de Privacidad</a>.</p>
  </section>
</main>
${renderFooter('es')}
</div>`;
}

function main() {
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const bodies = {};

  // Landing routes
  bodies['/'] = renderLandingBody('es');
  bodies['/en'] = renderLandingBody('en');
  bodies['/pt'] = renderLandingBody('pt');

  // Guide routes (ES / EN / PT)
  for (const [slug, localeMap] of Object.entries(data.guides)) {
    for (const [locale, article] of Object.entries(localeMap)) {
      const html = renderGuideBody(article, locale, data);
      const key = article.path.replace(/\/+$/, '').toLowerCase() || '/';
      bodies[key] = html;

      if (locale === 'es') {
        const words = stripTagsAndCountWords(html);
        if (words < 600) {
          throw new Error(
            `Guide ${slug} (${locale}) has only ${words} rendered SSR words (< 600).`
          );
        }
        console.log(`[SSR] Guide ${key}: ${words} words`);
      }
    }
  }

  // Devlog hub + articles
  bodies['/novedades'] = renderDevlogHubBody(data.devlogPosts);
  console.log(`[SSR] Devlog hub /novedades: ${stripTagsAndCountWords(bodies['/novedades'])} words`);

  for (const post of data.devlogPosts) {
    const key = `/novedades/${post.slug}`.toLowerCase();
    const html = renderDevlogPostBody(post, data.devlogPosts);
    bodies[key] = html;
    const words = stripTagsAndCountWords(html);
    if (words < 600) {
      throw new Error(`Devlog post ${key} has only ${words} rendered SSR words (< 600).`);
    }
    console.log(`[SSR] Devlog ${key}: ${words} words`);
  }

  // Trust pages
  for (const [, localeMap] of Object.entries(data.trustPages)) {
    for (const [locale, page] of Object.entries(localeMap)) {
      const key = page.path.replace(/\/+$/, '').toLowerCase() || '/';
      bodies[key] = renderTrustBody(page, locale);
      console.log(`[SSR] Trust ${key}: ${stripTagsAndCountWords(bodies[key])} words`);
    }
  }

  // Legal hub, individual legal documents & account deletion
  for (const [legalKey, entry] of Object.entries(data.legalSsr)) {
    bodies[`/legal/${legalKey}`] = renderLegalBody(legalKey, entry);
  }
  bodies['/legal'] = renderLegalHubBody(data.legalSsr);
  bodies['/delete-account'] = renderDeleteAccountBody();
  bodies['/eliminar-cuenta'] = renderDeleteAccountBody();

  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(bodies), 'utf8');
  console.log(`[SSR] Wrote ${Object.keys(bodies).length} pre-rendered bodies to ${OUT_PATH}`);
}

main();
