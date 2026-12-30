/**
 * Detects a user-facing region label from an IANA timezone string.
 * Covers South America, North America, Central America/Caribbean, Western/Central/Northern/Eastern
 * Europe, Africa, Middle East, India/South Asia, Southeast Asia, East Asia, Central Asia, and Oceania.
 * Always falls back to `'Global'` for unknown, empty, UTC, or invalid timezones (never `'SA - Bogotá'`).
 */
export function detectUserRegion(timeZoneOverride?: string): string {
  try {
    const rawTz =
      timeZoneOverride !== undefined
        ? timeZoneOverride
        : Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const tz = String(rawTz || '').trim();
    if (!tz) return 'Global';

    const lower = tz.toLowerCase();
    if (lower === 'utc' || lower === 'gmt' || lower.startsWith('etc/')) {
      return 'Global';
    }

    // South America
    if (lower.includes('bogota') || lower.includes('colombia')) return 'SA - Bogotá';
    if (
      lower.includes('sao_paulo') ||
      lower.includes('brazil') ||
      lower.includes('fortaleza') ||
      lower.includes('recife') ||
      lower.includes('manaus') ||
      lower.includes('belem') ||
      lower.includes('bahia') ||
      lower.includes('cuiaba') ||
      lower.includes('campo_grande') ||
      lower.includes('rio_branco') ||
      lower.includes('porto_velho') ||
      lower.includes('araguaina') ||
      lower.includes('maceio') ||
      lower.includes('noronha')
    ) {
      return 'SA - São Paulo';
    }
    if (
      lower.includes('buenos_aires') ||
      lower.includes('argentina') ||
      lower.includes('cordoba') ||
      lower.includes('mendoza')
    ) {
      return 'SA - Buenos Aires';
    }
    if (lower.includes('santiago') || lower.includes('punta_arenas') || lower.includes('chile')) {
      return 'SA - Santiago';
    }
    if (lower.includes('lima') || lower.includes('peru')) return 'SA - Lima';
    if (lower.includes('caracas') || lower.includes('venezuela')) return 'SA - Caracas';
    if (lower.includes('montevideo') || lower.includes('uruguay')) return 'SA - Montevideo';
    if (lower.includes('asuncion') || lower.includes('paraguay')) return 'SA - Asunción';
    if (lower.includes('la_paz') || lower.includes('bolivia')) return 'SA - La Paz';
    if (lower.includes('guayaquil') || lower.includes('galapagos') || lower.includes('ecuador')) {
      return 'SA - Guayaquil';
    }
    if (lower.includes('paramaribo') || lower.includes('guyana') || lower.includes('cayenne')) {
      return 'SA - Sudamérica';
    }

    // North America & Central America / Caribbean
    if (
      lower.includes('new_york') ||
      lower.includes('toronto') ||
      lower.includes('montreal') ||
      lower.includes('detroit') ||
      lower.includes('indiana') ||
      lower.includes('kentucky') ||
      lower.includes('halifax') ||
      lower.includes('st_johns') ||
      lower.includes('moncton')
    ) {
      return 'US - East';
    }
    if (
      lower.includes('chicago') ||
      lower.includes('mexico') ||
      lower.includes('monterrey') ||
      lower.includes('cancun') ||
      lower.includes('merida') ||
      lower.includes('winnipeg') ||
      lower.includes('houston') ||
      lower.includes('regina') ||
      lower.includes('denver') ||
      lower.includes('edmonton') ||
      lower.includes('boise') ||
      lower.includes('phoenix')
    ) {
      return 'US - Central';
    }
    if (
      lower.includes('los_angeles') ||
      lower.includes('vancouver') ||
      lower.includes('seattle') ||
      lower.includes('san_francisco') ||
      lower.includes('tijuana') ||
      lower.includes('anchorage') ||
      lower.includes('honolulu')
    ) {
      return 'US - West';
    }
    if (
      lower.includes('costa_rica') ||
      lower.includes('panama') ||
      lower.includes('guatemala') ||
      lower.includes('el_salvador') ||
      lower.includes('tegucigalpa') ||
      lower.includes('managua') ||
      lower.includes('belize') ||
      lower.includes('santo_domingo') ||
      lower.includes('puerto_rico') ||
      lower.includes('havana') ||
      lower.includes('jamaica') ||
      lower.includes('port-au-prince') ||
      lower.includes('nassau') ||
      lower.includes('barbados') ||
      lower.includes('port_of_spain') ||
      lower.includes('curacao') ||
      lower.includes('aruba')
    ) {
      return 'LATAM - Central';
    }

    // Europe — Western, Central, Northern, Eastern
    if (lower.includes('london') || lower.includes('dublin') || lower.includes('belfast')) {
      return 'EU - London';
    }
    if (
      lower.includes('madrid') ||
      lower.includes('lisbon') ||
      lower.includes('canary') ||
      lower.includes('azores') ||
      lower.includes('madeira')
    ) {
      return 'EU - Madrid';
    }
    if (lower.includes('paris') || lower.includes('rome') || lower.includes('monaco')) {
      return 'EU - Paris';
    }
    if (
      lower.includes('frankfurt') ||
      lower.includes('berlin') ||
      lower.includes('zurich') ||
      lower.includes('amsterdam') ||
      lower.includes('brussels') ||
      lower.includes('vienna') ||
      lower.includes('luxembourg')
    ) {
      return 'EU - Frankfurt';
    }
    if (
      lower.includes('stockholm') ||
      lower.includes('oslo') ||
      lower.includes('copenhagen') ||
      lower.includes('helsinki') ||
      lower.includes('reykjavik')
    ) {
      return 'EU - North';
    }
    if (
      lower.includes('warsaw') ||
      lower.includes('prague') ||
      lower.includes('budapest') ||
      lower.includes('bucharest') ||
      lower.includes('sofia') ||
      lower.includes('athens') ||
      lower.includes('kyiv') ||
      lower.includes('kiev') ||
      lower.includes('moscow') ||
      lower.includes('minsk') ||
      lower.includes('riga') ||
      lower.includes('tallinn') ||
      lower.includes('vilnius') ||
      lower.includes('belgrade') ||
      lower.includes('zagreb') ||
      lower.includes('bratislava') ||
      lower.includes('ljubljana') ||
      lower.includes('chisinau') ||
      lower.includes('tirane') ||
      lower.includes('sarajevo') ||
      lower.includes('skopje') ||
      lower.includes('podgorica')
    ) {
      return 'EU - East';
    }
    if (lower.includes('istanbul') || lower.includes('turkey')) {
      return 'ME - Istanbul';
    }
    if (lower.startsWith('europe/')) {
      return 'EU - Central';
    }

    // Middle East
    if (
      lower.includes('dubai') ||
      lower.includes('riyadh') ||
      lower.includes('qatar') ||
      lower.includes('kuwait') ||
      lower.includes('bahrain') ||
      lower.includes('muscat') ||
      lower.includes('amman') ||
      lower.includes('beirut') ||
      lower.includes('jerusalem') ||
      lower.includes('tel_aviv') ||
      lower.includes('baghdad') ||
      lower.includes('tehran') ||
      lower.includes('damascus') ||
      lower.includes('aden') ||
      lower.includes('nicosia') ||
      lower.includes('gaza') ||
      lower.includes('hebron')
    ) {
      return 'ME - Middle East';
    }

    // Africa
    if (
      lower.includes('johannesburg') ||
      lower.includes('windhoek') ||
      lower.includes('gaborone') ||
      lower.includes('harare') ||
      lower.includes('maputo') ||
      lower.includes('lusaka') ||
      lower.includes('maseru') ||
      lower.includes('mbabane')
    ) {
      return 'AF - South';
    }
    if (
      lower.includes('cairo') ||
      lower.includes('casablanca') ||
      lower.includes('algiers') ||
      lower.includes('tunis') ||
      lower.includes('tripoli') ||
      lower.includes('khartoum')
    ) {
      return 'AF - North';
    }
    if (
      lower.includes('lagos') ||
      lower.includes('accra') ||
      lower.includes('dakar') ||
      lower.includes('abidjan') ||
      lower.includes('douala') ||
      lower.includes('kinshasa') ||
      lower.includes('luanda')
    ) {
      return 'AF - West';
    }
    if (
      lower.includes('nairobi') ||
      lower.includes('addis_ababa') ||
      lower.includes('kampala') ||
      lower.includes('dar_es_salaam') ||
      lower.includes('kigali') ||
      lower.includes('antananarivo')
    ) {
      return 'AF - East';
    }
    if (lower.startsWith('africa/')) {
      return 'AF - Africa';
    }

    // India & South Asia
    if (
      lower.includes('kolkata') ||
      lower.includes('calcutta') ||
      lower.includes('india') ||
      lower.includes('colombo') ||
      lower.includes('dhaka') ||
      lower.includes('karachi') ||
      lower.includes('kathmandu') ||
      lower.includes('thimphu') ||
      lower.includes('kabul') ||
      lower.includes('maldives')
    ) {
      return 'AS - India';
    }

    // Southeast Asia
    if (lower.includes('singapore')) return 'AS - Singapore';
    if (
      lower.includes('bangkok') ||
      lower.includes('jakarta') ||
      lower.includes('makassar') ||
      lower.includes('jayapura') ||
      lower.includes('manila') ||
      lower.includes('ho_chi_minh') ||
      lower.includes('saigon') ||
      lower.includes('kuala_lumpur') ||
      lower.includes('kuching') ||
      lower.includes('yangon') ||
      lower.includes('rangoon') ||
      lower.includes('phnom_penh') ||
      lower.includes('vientiane') ||
      lower.includes('brunei') ||
      lower.includes('dili')
    ) {
      return 'AS - Southeast';
    }

    // East & Central Asia
    if (lower.includes('tokyo') || lower.includes('japan')) return 'AS - Tokyo';
    if (lower.includes('seoul') || lower.includes('korea')) return 'AS - Seoul';
    if (
      lower.includes('shanghai') ||
      lower.includes('hong_kong') ||
      lower.includes('taipei') ||
      lower.includes('macau') ||
      lower.includes('macao') ||
      lower.includes('ulaanbaatar')
    ) {
      return 'AS - East';
    }
    if (
      lower.includes('almaty') ||
      lower.includes('tashkent') ||
      lower.includes('bishkek') ||
      lower.includes('baku') ||
      lower.includes('tbilisi') ||
      lower.includes('yerevan') ||
      lower.includes('dushanbe') ||
      lower.includes('ashgabat')
    ) {
      return 'AS - Central';
    }
    if (lower.startsWith('asia/')) {
      return 'AS - Asia';
    }

    // Oceania
    if (
      lower.includes('sydney') ||
      lower.includes('melbourne') ||
      lower.includes('brisbane') ||
      lower.includes('perth') ||
      lower.includes('adelaide') ||
      lower.includes('hobart') ||
      lower.includes('darwin') ||
      lower.includes('canberra') ||
      lower.startsWith('australia/')
    ) {
      return 'OC - Sydney';
    }
    if (lower.includes('auckland') || lower.includes('chatham') || lower.startsWith('pacific/')) {
      return 'OC - Oceania';
    }

    if (lower.startsWith('america/')) {
      return 'AM - Americas';
    }

    return 'Global';
  } catch {
    return 'Global';
  }
}
