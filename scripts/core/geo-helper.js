/**
 * geo-helper.js — Unified Data-Driven Geography Engine
 *
 * PURPOSE:
 *   Provides agnostic geography validation, region detection, and title filtering.
 *   Dynamically loads from `data/config/geo-hierarchy.json` with zero hardcoding,
 *   supporting smart expansion of cities, provinces, states, and global scopes.
 *
 * EXPORTS:
 *   - loadGeoHierarchy: Caches and returns the underlying JSON hierarchy.
 *   - detectTargetCountryScope: Derives 'CA', 'US', 'US_CA', or 'GLOBAL'.
 *   - isJobLocationEligible: Evaluates if a job location falls within candidate bounds.
 *   - isJobWorkplaceEligible: Checks remote/hybrid/onsite settings.
 *   - isJobRoleRelevant: Core tokenized evaluation for roles vs target titles.
 *   - calculateExperienceYears & generateSmartRoleSuggestions: Utility heuristics.
 */

const fs = require('fs');
const path = require('path');
const { getDataDir } = require('./common-utils');

function getSystemTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch (_) {
    return 'UTC';
  }
}

function deaccent(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// ── 1. Caching & Setup ──────────────────────────────────────────────────────
let cachedGeo = null;
let cachedGeoMtime = 0;

function loadGeoHierarchy() {
  const geoPath = path.join(__dirname, '..', '..', 'data', 'config', 'geo-hierarchy.json');

  try {
    if (fs.existsSync(geoPath)) {
      const stats = fs.statSync(geoPath);
      if (cachedGeo && stats.mtimeMs === cachedGeoMtime) {
        return cachedGeo;
      }
      
      const data = JSON.parse(fs.readFileSync(geoPath, 'utf8'));
      cachedGeoMtime = stats.mtimeMs;

      // Compile O(1) lookup sets for high-speed location parsing
      const caProvs = new Set();
      const usStates = new Set();
      const caTokens = new Set(['canada', 'ca']);
      const usTokens = new Set(['usa', 'us', 'united states']);
      const countryRegions = new Map(); // Map<countryCode, Set<regionNamesAndCodes>>
      const countryTokens = new Map();  // Map<countryCode, Set<tokens>>
      const allKnownAcronyms = new Set(['CA', 'US', 'USA', 'UK', 'Remote', 'GTA', 'NYC', 'NSW', 'VIC', 'QLD', 'WA', 'SA', 'ACT', 'TAS', 'CDMX', 'SP', 'RJ']);

      // Initialize sets for all supported countries
      for (const sc of SUPPORTED_COUNTRIES) {
        if (sc.code && sc.code !== 'AUTO' && sc.code !== 'GLOBAL' && sc.code !== 'US_CA') {
          countryRegions.set(sc.code, new Set());
          countryTokens.set(sc.code, new Set([sc.code.toLowerCase(), sc.name.toLowerCase()]));
        }
      }

      if (Array.isArray(data.canadian_provinces)) {
        const caSet = countryRegions.get('CA') || new Set();
        countryRegions.set('CA', caSet);
        for (const p of data.canadian_provinces) {
          if (p.name) {
            const nl = p.name.toLowerCase();
            caProvs.add(nl);
            caTokens.add(nl);
            caSet.add(nl);
          }
          if (p.code) {
            const cl = p.code.toLowerCase();
            caProvs.add(cl);
            caTokens.add(cl);
            caSet.add(cl);
            allKnownAcronyms.add(p.code.toUpperCase());
          }
        }
      }

      if (Array.isArray(data.us_states)) {
        const usSet = countryRegions.get('US') || new Set();
        countryRegions.set('US', usSet);
        for (const s of data.us_states) {
          if (s.name) {
            const nl = s.name.toLowerCase();
            usStates.add(nl);
            usTokens.add(nl);
            usSet.add(nl);
          }
          if (s.code) {
            const cl = s.code.toLowerCase();
            usStates.add(cl);
            usTokens.add(cl);
            usSet.add(cl);
            allKnownAcronyms.add(s.code.toUpperCase());
          }
        }
      }

      if (Array.isArray(data.cities)) {
        for (const c of data.cities) {
          const code = c.country_code ? c.country_code.toUpperCase() : null;
          const isCa = code === 'CA';
          const isUs = code === 'US';
          
          if (code && !countryRegions.has(code)) countryRegions.set(code, new Set());
          if (code && !countryTokens.has(code)) countryTokens.set(code, new Set());
          const regSet = code ? countryRegions.get(code) : null;
          const tokSet = code ? countryTokens.get(code) : null;

          if (c.region && regSet) {
            regSet.add(c.region.toLowerCase());
            regSet.add(deaccent(c.region.toLowerCase()));
          }

          if (Array.isArray(c.names)) {
            for (const n of c.names) {
              const lower = n.toLowerCase();
              const lowerDeacc = deaccent(lower);
              if (isCa) caTokens.add(lower);
              if (isUs) usTokens.add(lower);
              if (tokSet) {
                tokSet.add(lower);
                tokSet.add(lowerDeacc);
              }
              if (/^[A-Z]{2,5}$/i.test(n) && n.length <= 4) allKnownAcronyms.add(n.toUpperCase());
            }
          }
        }
      }

      cachedGeo = { data, caProvs, usStates, caTokens, usTokens, countryRegions, countryTokens, allKnownAcronyms };
      return cachedGeo;
    }
  } catch (e) {
    console.error('❌ Error loading geo hierarchy:', e.message);
  }

  // Fallback structure to prevent crashes
  return {
    data: { canadian_provinces: [], us_states: [], cities: [] },
    caProvs: new Set(), usStates: new Set(),
    caTokens: new Set(), usTokens: new Set(),
    countryRegions: new Map(), countryTokens: new Map(),
    allKnownAcronyms: new Set()
  };
}

// ── 2. Location Formatting & Parsing ────────────────────────────────────────
function formatLocationName(loc) {
  if (!loc || typeof loc !== 'string') return '';
  const geo = loadGeoHierarchy();

  return loc.split(',').map(part => {
    const trimmed = part.trim();
    const upper = trimmed.toUpperCase();
    if (geo.allKnownAcronyms.has(upper) || /^[A-Z]{2}$/.test(upper)) return upper;
    return trimmed.replace(/\b\w+/g, w => /^(and|or|of|the|in|at)$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  }).join(', ');
}

const COUNTRY_PATTERNS = Object.freeze({
  US: /\b(usa|united states|u\.s\.|u\.s\.a\.)\b/i,
  CA: /\b(canada|canadian)\b/i,
  GB: /\b(uk|united kingdom|great britain|england|scotland|wales|london|manchester|birmingham|leeds|edinburgh|glasgow)\b/i,
  UK: /\b(uk|united kingdom|great britain|england|scotland|wales|london|manchester|birmingham|leeds|edinburgh|glasgow)\b/i,
  DE: /\b(germany|deutschland|berlin|munich|münchen|frankfurt|hamburg|cologne|köln|stuttgart|düsseldorf)\b/i,
  AU: /\b(australia|sydney|melbourne|brisbane|perth|adelaide|canberra)\b/i,
  FR: /\b(france|paris|lyon|marseille|toulouse|bordeaux|nantes|lille)\b/i,
  IN: /\b(india|delhi|mumbai|bangalore|bengaluru|hyderabad|pune|chennai|kolkata|noida|gurgaon|gurugram|ahmedabad)\b/i,
  NL: /\b(netherlands|holland|amsterdam|rotterdam|the hague|den haag|utrecht|eindhoven)\b/i,
  SG: /\b(singapore)\b/i,
  BR: /\b(brazil|brasil|são paulo|sao paulo|rio de janeiro|curitiba|belo horizonte)\b/i,
  IT: /\b(italy|italia|milan|milano|rome|roma|turin|torino|florence|firenze)\b/i,
  PL: /\b(poland|polska|warsaw|warszawa|krakow|kraków|wrocław|wroclaw|gdańsk|gdansk)\b/i,
  ZA: /\b(south africa|johannesburg|cape town|durban|pretoria)\b/i,
  AT: /\b(austria|österreich|vienna|wien|salzburg|graz|linz)\b/i,
  NZ: /\b(new zealand|auckland|wellington|christchurch)\b/i,
  MX: /\b(mexico|méxico|mexico city|cdmx|guadalajara|monterrey)\b/i,
  AE: /\b(uae|united arab emirates|dubai|abu dhabi|sharjah|gulf|gcc)\b/i,
  JP: /\b(japan|tokyo|osaka|kyoto|yokohama|fukuoka|nagoya)\b/i,
  ES: /\b(spain|españa|madrid|barcelona|valencia|seville|sevilla|malaga|málaga)\b/i,
  CH: /\b(switzerland|schweiz|suisse|zurich|zürich|geneva|genève|basel|lausanne|bern)\b/i,
  IE: /\b(ireland|dublin|cork|galway|limerick)\b/i,
  SE: /\b(sweden|sverige|stockholm|gothenburg|göteborg|malmö)\b/i
});

const SUPPORTED_COUNTRIES = Object.freeze([
  { id: 'AUTO', code: 'AUTO', name: 'Auto-Detect from Master Profile', flag: '🤖', scope: 'AUTO', adzuna: 'auto' },
  { id: 'US', code: 'US', name: 'United States', flag: '🇺🇸', scope: 'US', adzuna: 'us' },
  { id: 'GB', code: 'GB', name: 'United Kingdom', flag: '🇬🇧', scope: 'GB', adzuna: 'gb' },
  { id: 'CA', code: 'CA', name: 'Canada', flag: '🇨🇦', scope: 'CA', adzuna: 'ca' },
  { id: 'DE', code: 'DE', name: 'Germany (DACH)', flag: '🇩🇪', scope: 'DE', adzuna: 'de' },
  { id: 'AU', code: 'AU', name: 'Australia', flag: '🇦🇺', scope: 'AU', adzuna: 'au' },
  { id: 'FR', code: 'FR', name: 'France', flag: '🇫🇷', scope: 'FR', adzuna: 'fr' },
  { id: 'IN', code: 'IN', name: 'India', flag: '🇮🇳', scope: 'IN', adzuna: 'in' },
  { id: 'NL', code: 'NL', name: 'Netherlands', flag: '🇳🇱', scope: 'NL', adzuna: 'nl' },
  { id: 'AE', code: 'AE', name: 'UAE & Gulf (Middle East)', flag: '🇦🇪', scope: 'AE', adzuna: 'us' },
  { id: 'SG', code: 'SG', name: 'Singapore', flag: '🇸🇬', scope: 'SG', adzuna: 'sg' },
  { id: 'JP', code: 'JP', name: 'Japan', flag: '🇯🇵', scope: 'JP', adzuna: 'us' },
  { id: 'BR', code: 'BR', name: 'Brazil', flag: '🇧🇷', scope: 'BR', adzuna: 'br' },
  { id: 'IT', code: 'IT', name: 'Italy', flag: '🇮🇹', scope: 'IT', adzuna: 'it' },
  { id: 'PL', code: 'PL', name: 'Poland', flag: '🇵🇱', scope: 'PL', adzuna: 'pl' },
  { id: 'ZA', code: 'ZA', name: 'South Africa', flag: '🇿🇦', scope: 'ZA', adzuna: 'za' },
  { id: 'AT', code: 'AT', name: 'Austria', flag: '🇦🇹', scope: 'AT', adzuna: 'at' },
  { id: 'NZ', code: 'NZ', name: 'New Zealand', flag: '🇳🇿', scope: 'NZ', adzuna: 'nz' },
  { id: 'MX', code: 'MX', name: 'Mexico', flag: '🇲🇽', scope: 'MX', adzuna: 'mx' },
  { id: 'PT', code: 'PT', name: 'Portugal', flag: '🇵🇹', scope: 'PT', adzuna: 'es' },
  { id: 'US_CA', code: 'US_CA', name: 'North America (USA & Canada)', flag: '🌎', scope: 'US_CA', adzuna: 'us' },
  { id: 'GLOBAL', code: 'GLOBAL', name: 'Worldwide / Global Remote', flag: '🌐', scope: 'GLOBAL', adzuna: 'us' }
]);

// Lazy-loaded O(1) global city -> ISO country code lookup built dynamically from public/data/global-cities.json
let _globalCityCountryIndex = null;
function getGlobalCityCountryIndex() {
  if (_globalCityCountryIndex) return _globalCityCountryIndex;
  _globalCityCountryIndex = new Map();
  try {
    const citiesPath = path.resolve(__dirname, '../../public/data/global-cities.json');
    if (fs.existsSync(citiesPath)) {
      const raw = JSON.parse(fs.readFileSync(citiesPath, 'utf8'));
      const entries = Array.isArray(raw) ? raw : Object.entries(raw || {}).flatMap(([cc, arr]) =>
        (Array.isArray(arr) ? arr : []).map(item => (typeof item === 'string' ? { name: item, country: cc } : { ...item, country: item.country || cc }))
      );
      const cityCount = new Map();
      const cityCountry = new Map();
      for (const item of entries) {
        const cc = String(item.country || item.countryCode || '').toUpperCase().trim();
        const rawName = String(item.name || item.city || '').split(',')[0].trim();
        if (!cc || cc.length !== 2 || rawName.length < 4) continue;
        const norm = rawName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        if (!norm || norm.length < 4) continue;
        const prev = cityCountry.get(norm);
        if (!prev) {
          cityCountry.set(norm, cc);
          cityCount.set(norm, 1);
        } else if (prev !== cc) {
          cityCount.set(norm, (cityCount.get(norm) || 1) + 1);
        }
      }
      // Only index unambiguous city names (belonging to 1 country) to avoid cross-country collisions (e.g. London ON vs London UK)
      for (const [norm, cc] of cityCountry.entries()) {
        if (cityCount.get(norm) === 1) _globalCityCountryIndex.set(norm, cc);
      }
    }
  } catch (_) {}
  return _globalCityCountryIndex;
}

const E164_COUNTRY_PREFIXES = [
  ['+971', 'AE'], ['+351', 'PT'], ['+353', 'IE'], ['+64', 'NZ'], ['+65', 'SG'],
  ['+61', 'AU'], ['+44', 'GB'], ['+49', 'DE'], ['+33', 'FR'], ['+91', 'IN'],
  ['+31', 'NL'], ['+81', 'JP'], ['+55', 'BR'], ['+39', 'IT'], ['+48', 'PL'],
  ['+27', 'ZA'], ['+43', 'AT'], ['+52', 'MX'], ['+41', 'CH'], ['+34', 'ES']
];

function detectCountryFromPhoneOrEmail(phone = '', email = '') {
  const cleanPhone = String(phone || '').replace(/[\s().-]/g, '');
  for (const [prefix, cc] of E164_COUNTRY_PREFIXES) {
    if (cleanPhone.startsWith(prefix)) return cc;
  }
  const cleanEmail = String(email || '').trim().toLowerCase();
  const tldMatch = cleanEmail.match(/\.([a-z]{2})$/);
  if (tldMatch) {
    const tld = tldMatch[1].toUpperCase();
    const valid = new Set(['UK', 'GB', 'DE', 'AU', 'FR', 'IN', 'NL', 'AE', 'SG', 'JP', 'BR', 'IT', 'PL', 'ZA', 'AT', 'NZ', 'MX', 'PT', 'CA', 'IE', 'CH', 'ES']);
    if (valid.has(tld)) return tld === 'UK' ? 'GB' : tld;
  }
  return null;
}

function detectTargetCountryScope(locations) {
  if (!locations) return 'GLOBAL';
  const geo = loadGeoHierarchy();
  const rawText = (Array.isArray(locations) ? locations : [locations]).join(' ');
  // Strip bare URLs/social handles so e.g. linkedin.com/in/... never triggers a false country match
  const cleanedText = rawText.replace(/(?:https?:\/\/)?(?:www\.)?(?:linkedin|github|gitlab)\.com\/[^\s|,;]+/gi, ' ');
  const text = cleanedText.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  const isCrossBorder = /us\s*(&|\band\b|\/)\s*canada|cross[- ]border|north america/i.test(text);
  if (isCrossBorder) return 'US_CA';

  // Check explicit country names first (diacritic-normalized)
  if (/\b(uk|united kingdom|great britain|england|scotland|wales|london)\b/i.test(text)) return 'GB';
  if (/\b(germany|deutschland|berlin|munich|munchen|frankfurt|hamburg|stuttgart)\b/i.test(text)) return 'DE';
  if (/\b(australia|sydney|melbourne|brisbane|perth)\b/i.test(text)) return 'AU';
  if (/\b(india|delhi|mumbai|bangalore|bengaluru|hyderabad|pune|chennai)\b/i.test(text)) return 'IN';
  if (/\b(france|paris|lyon|marseille)\b/i.test(text)) return 'FR';
  if (/\b(netherlands|holland|amsterdam|rotterdam|utrecht)\b/i.test(text)) return 'NL';
  if (/\b(uae|united arab emirates|dubai|abu dhabi|sharjah|gulf)\b/i.test(text)) return 'AE';
  if (/\b(singapore|jurong)\b/i.test(text)) return 'SG';
  if (/\b(japan|tokyo|osaka|kyoto|yokohama)\b/i.test(text)) return 'JP';
  if (/\b(brazil|brasil|sao paulo|rio de janeiro|curitiba)\b/i.test(text)) return 'BR';
  if (/\b(italy|italia|milan|milano|rome|roma|bologna)\b/i.test(text)) return 'IT';
  if (/\b(poland|polska|warsaw|warszawa|krakow)\b/i.test(text)) return 'PL';
  if (/\b(south africa|johannesburg|cape town|durban)\b/i.test(text)) return 'ZA';
  if (/\b(austria|osterreich|vienna|wien|graz)\b/i.test(text)) return 'AT';
  if (/\b(new zealand|auckland|wellington|christchurch)\b/i.test(text)) return 'NZ';
  if (/\b(mexico|mexico city|guadalajara|monterrey)\b/i.test(text)) return 'MX';
  if (/\b(portugal|lisbon|lisboa|porto)\b/i.test(text)) return 'PT';
  if (/\b(ireland|dublin|cork)\b/i.test(text)) return 'IE';
  if (/\b(switzerland|schweiz|suisse|zurich|geneva)\b/i.test(text)) return 'CH';
  if (/\b(spain|espana|madrid|barcelona)\b/i.test(text)) return 'ES';

  // Explicit country disambiguation (prevents ", CA, USA" California from colliding with Canada "CA")
  if (/\b(usa|united states|u\.s\.a\.?)\b/i.test(text) && !/\bcanada\b/i.test(text)) return 'US';
  if (/\bcanada\b/i.test(text) && !/\b(usa|united states|u\.s\.a\.?)\b/i.test(text)) return 'CA';

  // Dynamic O(1) global city lookup from public/data/global-cities.json (universal zero-hardcoding coverage)
  const cityIdx = getGlobalCityCountryIndex();
  if (cityIdx.size > 0) {
    const segments = text.split(/[,;|/\n]+/).map(s => s.replace(/\b[a-z]?\d[a-z0-9\s-]{1,8}\b/gi, '').trim()).filter(s => s.length >= 4);
    for (const seg of segments) {
      if (cityIdx.has(seg)) return cityIdx.get(seg);
    }
  }

  let hasCaMatch = false;
  for (const token of geo.caTokens) {
    if (token.length <= 2 ? new RegExp(`\\b${token}\\b`, 'i').test(text) : text.includes(token)) {
      hasCaMatch = true; break;
    }
  }

  let hasUsMatch = false;
  for (const token of geo.usTokens) {
    if (token.length <= 2 ? new RegExp(`\\b${token}\\b`, 'i').test(text) : text.includes(token)) {
      hasUsMatch = true; break;
    }
  }

  if (hasCaMatch && hasUsMatch) return 'US_CA';
  if (hasUsMatch && !hasCaMatch) return 'US';
  if (hasCaMatch && !hasUsMatch) return 'CA';
  if (/worldwide|anywhere|global/i.test(text)) return 'GLOBAL';
  return 'GLOBAL';
}

function detectCandidateTimezone(profileObj) {
  const defaultFallback = process.env.TIMEZONE || getSystemTimezone();
  if (!profileObj || typeof profileObj !== 'object') {
    return defaultFallback;
  }

  // 1. Explicit timezone property in master-profile.json
  if (profileObj.timezone && typeof profileObj.timezone === 'string' && profileObj.timezone.trim()) {
    const rawTz = profileObj.timezone.trim();
    try {
      Intl.DateTimeFormat(undefined, { timeZone: rawTz });
      return rawTz;
    } catch (_) {}
  }

  // 2. Derive from candidate locations or contact location
  const locList = [];
  if (Array.isArray(profileObj.locations)) locList.push(...profileObj.locations);
  if (profileObj.contact?.location) locList.push(profileObj.contact.location);

  const locText = locList.join(' ').toLowerCase();
  if (!locText) {
    return defaultFallback;
  }

  // International checks (checked first to prevent collisions like London, UK vs London, ON)
  if (/\b(uk|united kingdom|england|great britain|london,?\s*uk)\b/i.test(locText) || (/london/i.test(locText) && !/\b(on|ontario|canada)\b/i.test(locText))) {
    return 'Europe/London';
  }
  if (/\b(germany|deutschland|berlin|munich|frankfurt|hamburg|france|paris|amsterdam|netherlands|spain|madrid|italy|rome)\b/i.test(locText)) {
    return 'Europe/Berlin';
  }
  if (/\b(india|delhi|mumbai|bangalore|hyderabad|bengaluru|pune|chennai)\b/i.test(locText)) {
    return 'Asia/Kolkata';
  }
  if (/\b(singapore|tokyo|japan|hong kong|seoul|korea)\b/i.test(locText)) {
    return /\b(tokyo|japan|seoul|korea)\b/i.test(locText) ? 'Asia/Tokyo' : 'Asia/Singapore';
  }
  if (/\b(uae|dubai|abu dhabi|qatar|doha|saudi|riyadh)\b/i.test(locText)) {
    return 'Asia/Dubai';
  }
  if (/\b(sydney|melbourne|brisbane|australia)\b/i.test(locText)) {
    return 'Australia/Sydney';
  }

  // Newfoundland (NST/NDT: UTC-3:30)
  if (/\b(nl|newfoundland|st\.?\s*john'?s?)\b/i.test(locText)) {
    return 'America/St_Johns';
  }

  // Atlantic (AST/ADT: UTC-4)
  if (/\b(ns|nova scotia|halifax|nb|new brunswick|moncton|fredericton|pe|pei|prince edward island|charlottetown)\b/i.test(locText)) {
    return 'America/Halifax';
  }

  // Pacific (PST/PDT: UTC-8) - BC, Washington, California, Oregon, Nevada
  if (/\b(bc|british columbia|vancouver|victoria|surrey|burnaby|kelowna|richmond|yt|yukon|whitehorse|seattle|wa|washington|portland|or|oregon|california|los angeles|san francisco|san diego|san jose|sacramento|nv|nevada|las vegas)\b/i.test(locText) && !/\b(ontario|toronto|ottawa)\b/i.test(locText)) {
    return (locText.includes('canada') || /\b(bc|vancouver|victoria)\b/i.test(locText)) ? 'America/Vancouver' : 'America/Los_Angeles';
  }

  // Mountain (MST/MDT: UTC-7) - Alberta, Colorado, Utah, Arizona, etc.
  if (/\b(ab|alberta|calgary|edmonton|red deer|nt|northwest territories|nu|nunavut|denver|co|colorado|utah|salt lake|phoenix|az|arizona|idaho|wyoming|montana)\b/i.test(locText)) {
    return /\b(phoenix|arizona|az)\b/i.test(locText) ? 'America/Phoenix' : ((locText.includes('canada') || /\b(ab|calgary|edmonton)\b/i.test(locText)) ? 'America/Edmonton' : 'America/Denver');
  }

  // Central (CST/CDT: UTC-6) - Manitoba, Saskatchewan, Texas, Illinois, etc.
  if (/\b(mb|manitoba|winnipeg|sk|saskatchewan|regina|saskatoon|texas|tx|austin|dallas|houston|san antonio|chicago|il|illinois|minnesota|minneapolis|missouri|st\.?\s*louis|kansas|wisconsin|iowa|tennessee|nashville|memphis|louisiana|new orleans)\b/i.test(locText)) {
    return (locText.includes('canada') || /\b(mb|winnipeg|sk|saskatchewan)\b/i.test(locText)) ? 'America/Winnipeg' : 'America/Chicago';
  }

  // Eastern (EST/EDT: UTC-5) - Ontario, Quebec, New York, Florida, etc.
  if (/\b(on|ontario|toronto|gta|mississauga|brampton|markham|vaughan|ottawa|hamilton|london|kitchener|waterloo|windsor|qc|quebec|montreal|laval|gatineau|ny|new york|nyc|boston|ma|massachusetts|miami|fl|florida|dc|washington dc|atlanta|ga|georgia|pa|philadelphia|pittsburgh|nc|charlotte|raleigh|va|virginia|ohio|columbus|cleveland|detroit|mi|michigan)\b/i.test(locText)) {
    return (locText.includes('canada') || /\b(on|ontario|toronto|ottawa|qc|quebec|montreal)\b/i.test(locText)) ? 'America/Toronto' : 'America/New_York';
  }

  // Default fallback based on country scope
  const countryScope = detectTargetCountryScope(locList);
  const COUNTRY_TIMEZONES = {
    US: 'America/New_York',
    CA: 'America/Toronto',
    GB: 'Europe/London',
    DE: 'Europe/Berlin',
    FR: 'Europe/Paris',
    NL: 'Europe/Amsterdam',
    IT: 'Europe/Rome',
    PL: 'Europe/Warsaw',
    AT: 'Europe/Vienna',
    IN: 'Asia/Kolkata',
    AE: 'Asia/Dubai',
    SG: 'Asia/Singapore',
    JP: 'Asia/Tokyo',
    AU: 'Australia/Sydney',
    NZ: 'Pacific/Auckland',
    BR: 'America/Sao_Paulo',
    MX: 'America/Mexico_City',
    ZA: 'Africa/Johannesburg'
  };
  return COUNTRY_TIMEZONES[countryScope] || defaultFallback;
}

function getSearchLocationQuery(targetLoc) {
  if (!targetLoc || typeof targetLoc !== 'string') return '';
  const geo = loadGeoHierarchy();
  const lower = targetLoc.toLowerCase().trim();

  if (Array.isArray(geo.data?.cities)) {
    for (const c of geo.data.cities) {
      if (Array.isArray(c.names) && c.names.some(n => lower === n.toLowerCase() || lower.includes(n.toLowerCase()))) {
        const countryLabel = c.country || (c.country_code === 'CA' ? 'Canada' : (c.country_code === 'US' ? 'United States' : ''));
        const baseCity = c.display_city || formatLocationName(targetLoc);
        return (countryLabel && !baseCity.toLowerCase().includes(countryLabel.toLowerCase())) ? `${baseCity}, ${countryLabel}` : baseCity;
      }
    }
  }
  return formatLocationName(targetLoc);
}

const NATIONWIDE_PATTERNS = Object.freeze({
  CA: /^(canada|ca|canada wide|nationwide|all canada|across canada)$/i,
  US: /^(united states|usa|us|u\.s\.|nationwide|all us|all usa|across the us|across us)$/i,
  GB: /^(united kingdom|uk|great britain|uk wide|nationwide|across the uk|across uk)$/i,
  DE: /^(germany|deutschland|bundesweit|deutschlandweit|nationwide)$/i,
  AU: /^(australia|australia wide|nationwide|across australia)$/i,
  IN: /^(india|pan india|india wide|nationwide|all india)$/i,
  FR: /^(france|toute la france|france entière|france entiere|nationwide)$/i,
  NL: /^(netherlands|nederland|landelijk|heel nederland|nationwide)$/i,
  AE: /^(uae|united arab emirates|gulf|all uae|nationwide)$/i,
  SG: /^(singapore|islandwide|whole island|nationwide)$/i,
  JP: /^(japan|all japan|全国|nationwide)$/i,
  BR: /^(brazil|brasil|todo brasil|nacional|nationwide)$/i,
  IT: /^(italy|italia|tutta italia|nazionale|nationwide)$/i,
  PL: /^(poland|polska|cała polska|cala polska|ogólnopolski|ogolnopolski|nationwide)$/i,
  ZA: /^(south africa|nationwide|across south africa)$/i,
  AT: /^(austria|österreich|oesterreich|bundesweit|österreichweit|nationwide)$/i,
  NZ: /^(new zealand|nationwide|all new zealand)$/i,
  MX: /^(mexico|méxico|república mexicana|republica mexicana|todo méxico|todo mexico|nacional|nationwide)$/i
});

const COUNTRY_NAME_STRIP_REGEX = /,\s*(canada|united states|usa|u\.s\.|us|united kingdom|uk|great britain|england|scotland|wales|germany|deutschland|australia|india|france|netherlands|nederland|uae|united arab emirates|singapore|japan|brazil|brasil|italy|italia|poland|polska|south africa|austria|österreich|new zealand|mexico|méxico)\b/i;

function stripCountryNames(locStr) {
  if (!locStr) return '';
  return locStr.replace(COUNTRY_NAME_STRIP_REGEX, '').trim();
}

function isCountryNationwide(clean, countryScope) {
  if (!clean) return false;
  const c = clean.trim();
  if (/^(nationwide|entire country|all regions|all provinces|all states|all cities)$/i.test(c)) return true;
  if (countryScope && NATIONWIDE_PATTERNS[countryScope]) {
    return NATIONWIDE_PATTERNS[countryScope].test(c);
  }
  for (const pattern of Object.values(NATIONWIDE_PATTERNS)) {
    if (pattern.test(c)) return true;
  }
  return false;
}

function isCountryPureRegion(clean, countryScope, geo) {
  if (!clean) return false;
  const cleanLower = deaccent(String(clean).toLowerCase().trim());
  const lowerWithoutCountry = deaccent(stripCountryNames(cleanLower).toLowerCase().trim());
  const geoObj = geo || loadGeoHierarchy();

  // If a specific countryScope is given
  if (countryScope && geoObj.countryRegions && geoObj.countryRegions.has(countryScope)) {
    const regSet = geoObj.countryRegions.get(countryScope);
    if (regSet.has(cleanLower) || regSet.has(lowerWithoutCountry)) return true;
  }

  // Cross-check all country regions
  if (geoObj.countryRegions) {
    for (const [, regSet] of geoObj.countryRegions.entries()) {
      if (regSet.has(cleanLower) || regSet.has(lowerWithoutCountry)) return true;
    }
  }

  // Backward compatibility with caProvs and usStates sets
  if (geoObj.caProvs && (geoObj.caProvs.has(cleanLower) || geoObj.caProvs.has(lowerWithoutCountry))) return true;
  if (geoObj.usStates && (geoObj.usStates.has(cleanLower) || geoObj.usStates.has(lowerWithoutCountry))) return true;

  return false;
}

function detectCountryFromLocation(locStr, geo) {
  if (!locStr || typeof locStr !== 'string') return null;
  const raw = locStr.trim().toLowerCase();
  const clean = deaccent(raw).replace(/^(location|lieu)\s*[:\-]?\s*/i, '').trim();
  if (!clean || /^(worldwide|global|anywhere|remote|work from home|wfh|unspecified)$/i.test(clean)) {
    return null; // Global / unrestricted
  }

  // Check direct country nationwide regexes
  for (const [code, pattern] of Object.entries(NATIONWIDE_PATTERNS)) {
    if (pattern.test(clean)) return code;
  }

  // Check comma-separated country suffixes
  const parts = clean.split(/[,|\/]/).map(p => p.trim()).filter(Boolean);
  for (const p of parts) {
    for (const [code, pattern] of Object.entries(NATIONWIDE_PATTERNS)) {
      if (pattern.test(p)) return code;
    }
    if (/^(usa|united states|u\.s\.|u\.s\.a\.)$/i.test(p)) return 'US';
    if (/^(canada|ca)$/i.test(p)) return 'CA';
    if (/^(uk|united kingdom|great britain|england|scotland|wales)$/i.test(p)) return 'GB';
    if (/^(germany|deutschland)$/i.test(p)) return 'DE';
    if (/^(australia)$/i.test(p)) return 'AU';
    if (/^(india)$/i.test(p)) return 'IN';
    if (/^(france)$/i.test(p)) return 'FR';
    if (/^(netherlands|nederland)$/i.test(p)) return 'NL';
    if (/^(uae|united arab emirates|dubai)$/i.test(p)) return 'AE';
    if (/^(singapore)$/i.test(p)) return 'SG';
    if (/^(japan)$/i.test(p)) return 'JP';
    if (/^(brazil|brasil)$/i.test(p)) return 'BR';
    if (/^(italy|italia)$/i.test(p)) return 'IT';
    if (/^(poland|polska)$/i.test(p)) return 'PL';
    if (/^(south africa)$/i.test(p)) return 'ZA';
    if (/^(austria|österreich|oesterreich)$/i.test(p)) return 'AT';
    if (/^(new zealand)$/i.test(p)) return 'NZ';
    if (/^(mexico|méxico)$/i.test(p)) return 'MX';
  }

  // Check province/state / region lookup
  const geoObj = geo || loadGeoHierarchy();
  if (geoObj.caProvs && (geoObj.caProvs.has(clean) || parts.some(p => geoObj.caProvs.has(p)))) return 'CA';
  if (geoObj.usStates && (geoObj.usStates.has(clean) || parts.some(p => geoObj.usStates.has(p)))) return 'US';
  if (geoObj.countryRegions) {
    for (const [code, regSet] of geoObj.countryRegions.entries()) {
      if (regSet.has(clean) || parts.some(p => regSet.has(p))) return code;
    }
  }

  return null;
}

function getCandidateAllowedCountries(candLocations = [], countryScope = 'AUTO', geo) {
  const allowed = new Set();
  const cScope = String(countryScope || '').toUpperCase().trim();

  if (cScope === 'GLOBAL' || cScope === 'WORLDWIDE') {
    return 'ALL';
  }

  const candList = Array.isArray(candLocations) ? candLocations.filter(Boolean) : (candLocations ? [candLocations] : []);
  if (candList.some(c => /worldwide|global|anywhere/i.test(String(c)))) {
    return 'ALL';
  }

  if (cScope && cScope !== 'AUTO' && cScope !== 'GLOBAL') {
    if (cScope === 'US_CA') {
      allowed.add('US');
      allowed.add('CA');
    } else {
      allowed.add(cScope);
    }
  }

  for (const candLoc of candList) {
    const c = detectCountryFromLocation(String(candLoc), geo);
    if (c) allowed.add(c);
  }

  if (allowed.size === 0) return 'ALL';
  return allowed;
}

// ── 3. Candidate Matching Logic ─────────────────────────────────────────────
function isExplicitlyNegativeRemote(text = '') {
  if (!text || typeof text !== 'string') return false;
  return /\b(no remote|not remote|non-remote|not a remote|remote:\s*no|100%\s*on-site|100%\s*in-office|strictly in-office|strictly on-site|on-site only|in-person only|no work from home|no wfh)\b/i.test(text) ||
    /\bremote(\s+work)?\s+(is\s+)?(not\s+(available|permitted|offered|allowed|an option)|unavailable)\b/i.test(text) ||
    /\bnot\s+(available|eligible)\s+for\s+remote\b/i.test(text);
}

const BOARD_JURISDICTIONS = Object.freeze({
  canada_job_bank: 'CA',
  job_bank: 'CA',
  usajobs: 'US',
  arbeitsagentur: 'DE',
  bundesagentur: 'DE',
  mycareersfuture: 'SG',
  reed: 'GB',
  reed_co_uk: 'GB',
  naukri: 'IN',
  naukri_com: 'IN',
  bayt: 'AE',
  bayt_com: 'AE',
  seek: 'AU',
  seek_com_au: 'AU',
  wttj: 'FR',
  welcome_to_the_jungle: 'FR',
  daijob: 'JP',
  gaijinpot: 'JP',
  vagas: 'BR',
  vagas_com_br: 'BR'
});

const REMOTE_BOARDS = new Set([
  'jobicy',
  'remotive',
  'himalayas',
  'arbeitnow_remote'
]);

/**
 * Resolves job location progressively across 5 hierarchical levels:
 * Level 1 (Exact): City + Province/State -> Exact GPS Haversine calculation.
 * Level 2 (Metro Cluster): Region/Metro (GTA, Bay Area, Tri-State, Greater London) -> Metro center GPS.
 * Level 3 (Nationwide / Province / State): Ontario, California, Canada Wide -> In-country regional pass (score 85).
 * Level 4 (Board Jurisdiction): Canada Job Bank, USAJobs, Arbeitsagentur -> In-country pass (score 85).
 * Level 5 (Remote Board Provenance): Jobicy, Remotive, Himalayas -> 100% remote pass.
 */
function resolveHierarchicalGeo(jobLoc, candidateLocations = [], countryScope = 'CA', jobDesc = '', boardSource = '', isJobRemote = false, commuteRadiusKm = 50) {
  if (typeof jobLoc === 'object' && jobLoc !== null && !Array.isArray(jobLoc)) {
    const jobObj = jobLoc;
    const candObj = (typeof candidateLocations === 'object' && candidateLocations !== null && !Array.isArray(candidateLocations))
      ? candidateLocations
      : {};
    jobLoc = jobObj.location || jobObj.loc || '';
    candidateLocations = candObj.locations || candObj.candidateLocations || (Array.isArray(candidateLocations) ? candidateLocations : []);
    countryScope = candObj.countryScope || countryScope || 'CA';
    jobDesc = jobObj.description || jobObj.desc || jobDesc || '';
    boardSource = jobObj.source || jobObj.board || boardSource || '';
    isJobRemote = jobObj.isRemote !== undefined ? jobObj.isRemote : isJobRemote;
    commuteRadiusKm = candObj.commuteRadiusKm !== undefined ? candObj.commuteRadiusKm : commuteRadiusKm;
  }

  const normSource = String(boardSource || '').toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const lower = String(jobLoc || '').toLowerCase().trim();
  const rawClean = lower.replace(/^(location|lieu)\s*[:\-]?\s*/i, '').trim();
  const clean = deaccent(rawClean);
  const desc = deaccent(String(jobDesc || '').toLowerCase().trim());
  const geo = loadGeoHierarchy();

  // Candidate locations list
  const candList = Array.isArray(candidateLocations) ? candidateLocations.filter(Boolean) : (candidateLocations ? [candidateLocations] : []);

  // ── 1. Remote Check (Level 5 & Verified Remote Text) ──
  let isRemoteBoard = false;
  for (const rb of REMOTE_BOARDS) {
    if (normSource.includes(rb)) {
      isRemoteBoard = true;
      break;
    }
  }

  const hasNegativeRemote = isExplicitlyNegativeRemote(lower) || isExplicitlyNegativeRemote(desc);
  const isDetectedRemote = !hasNegativeRemote && (
    isJobRemote ||
    isRemoteBoard ||
    /^(worldwide|global|remote|anywhere)$/i.test(clean) ||
    /\b(remote|work from home|wfh|telecommute|virtual|anywhere)\b/i.test(clean) ||
    /\(remote\)|-\s*remote|remote\s*in\b|canada\s*wide\s*remote|remote\s*across/i.test(clean) ||
    /\b(100% remote|fully remote|remote work available across|remote across canada|remote anywhere in canada)\b/i.test(desc)
  );

  if (isDetectedRemote) {
    // Country restriction check for remote positions:
    // If the remote job carries an explicit country restriction (e.g. "United States", "US Only"),
    // verify against the candidate's allowed countries.
    const jobCountry = detectCountryFromLocation(clean, geo) || detectCountryFromLocation(rawClean, geo);
    const candAllowedCountries = getCandidateAllowedCountries(candList, countryScope, geo);

    if (jobCountry && candAllowedCountries !== 'ALL' && !candAllowedCountries.has(jobCountry)) {
      return {
        level: 5,
        pass: false,
        score: 15,
        isRemote: true,
        reason: `Remote role country restriction mismatch (${jobCountry} not in candidate countries: ${Array.from(candAllowedCountries).join(', ')})`
      };
    }

    return { level: 5, pass: true, score: 100, isRemote: true, reason: `Remote Role / Board (${normSource || 'verified remote'})` };
  }

  // ── 2. Check Candidate Global / Nationwide Allowance ──
  const candidateAllowsWorldwide = candList.length === 0 || candList.some(c => /worldwide|global|anywhere/i.test(String(c)));
  const candidateAllowsNationwide = candList.some(c => /all provinces|all states|all cities|nationwide|entire country|canada wide|all us/i.test(String(c)));

  if (candidateAllowsWorldwide || candidateAllowsNationwide) {
    return { level: 3, pass: true, score: 85, isRemote: false, reason: 'Candidate accepts nationwide / worldwide' };
  }

  // ── 3. Strict Physical Municipal Commute Check (Level 1 & Level 2) ──
  // Check exact municipal GPS coordinates first (Level 1)
  const jCoords = resolveCoordinates(clean);
  if (jCoords) {
    let minDist = 999;
    for (const candLoc of candList) {
      const cCoords = resolveCoordinates(candLoc);
      if (cCoords) {
        const d = calculateHaversineDistanceKm(cCoords.lat, cCoords.lon, jCoords.lat, jCoords.lon);
        if (d < minDist) minDist = d;
      }
    }

    const hasExplicitRadius = commuteRadiusKm !== undefined && commuteRadiusKm !== null && commuteRadiusKm !== '';
    const rawRadius = hasExplicitRadius ? Number(commuteRadiusKm) : 50;
    const radius = Number.isFinite(rawRadius) ? Math.max(0, rawRadius) : 50;
    const effectiveRadius = radius === 0 ? 8 : radius; // 0 km = exact city only (<= 8km city-center tolerance)
    if (minDist <= effectiveRadius) {
      const score = Math.round(100 - (minDist / effectiveRadius) * 20);
      return { level: 1, pass: true, score, distance: minDist, isRemote: false, reason: `Level 1: Municipal GPS (${minDist}km <= ${radius}km)` };
    } else {
      // Mapped municipal coordinates outside commute radius -> HARD REJECT!
      return {
        level: 1,
        pass: false,
        score: 15,
        distance: minDist,
        isRemote: false,
        reason: `Outside commute radius (${minDist}km > ${radius}km)`
      };
    }
  }

  // Check metro cluster match (e.g. GTA, Greater London, Bay Area, Tri-State)
  let isSameMetro = false;
  let matchedMetro = '';
  for (const candLoc of candList) {
    const cClean = deaccent(String(candLoc || '').toLowerCase().trim());
    for (const city of (geo.data?.cities || [])) {
      const matchCand = (city.metro && cClean.includes(city.metro.toLowerCase())) ||
                        (city.display_city && cClean.includes(deaccent(city.display_city.toLowerCase()).split(',')[0].trim())) ||
                        (city.names && city.names.some(n => cClean.includes(deaccent(n.toLowerCase()))));
      if (matchCand) {
        const matchJob = (city.metro && clean.includes(city.metro.toLowerCase())) ||
                         (city.names && city.names.some(n => clean.includes(deaccent(n.toLowerCase())))) ||
                         (clean.includes('gta') && (city.names || []).includes('gta')) ||
                         (clean.includes('bay area') && (city.metro || '').toLowerCase().includes('bay area')) ||
                         (clean.includes('tri-state') && (city.metro || '').toLowerCase().includes('tri-state')) ||
                         (clean.includes('greater london') && (city.metro || '').toLowerCase().includes('london'));
        if (matchJob) {
          isSameMetro = true;
          matchedMetro = city.metro;
          break;
        }
      }
    }
    if (isSameMetro) break;
  }

  if (isSameMetro) {
    return { level: 2, pass: true, score: 90, isRemote: false, reason: `Level 2: Metro Cluster Match (${matchedMetro})` };
  }

  // Check if job is a pure province/state/region or nationwide string (without municipal city)
  const isNationwide = isCountryNationwide(clean, countryScope);
  const isPureRegion = isCountryPureRegion(clean, countryScope, geo);
  const isPureProvinceOrNation = isNationwide || isPureRegion;

  // Check Region / State Mismatch for Physical Roles with explicit towns/cities across all countries
  if (!isPureProvinceOrNation) {
    const candidateRegions = new Set();
    for (const candLoc of candList) {
      const cNorm = deaccent(String(candLoc || '')).toLowerCase();
      const cParen = cNorm.match(/\(([a-z]{2,3})\)/i) || cNorm.match(/[,\s]([a-z]{2,3})([,\s]|$)/i);
      if (cParen) candidateRegions.add(cParen[1].toLowerCase());

      // Canadian provinces
      for (const p of (geo.data?.canadian_provinces || [])) {
        if (cNorm.includes(p.name.toLowerCase())) candidateRegions.add(p.name.toLowerCase());
        if (p.code && (cNorm.includes(p.code.toLowerCase()) || (cParen && cParen[1].toLowerCase() === p.code.toLowerCase()))) {
          candidateRegions.add(p.code.toLowerCase());
          if (p.name) candidateRegions.add(p.name.toLowerCase());
        }
      }
      // US states
      for (const s of (geo.data?.us_states || [])) {
        if (cNorm.includes(s.name.toLowerCase())) candidateRegions.add(s.name.toLowerCase());
        if (s.code && (cNorm.includes(s.code.toLowerCase()) || (cParen && cParen[1].toLowerCase() === s.code.toLowerCase()))) {
          candidateRegions.add(s.code.toLowerCase());
          if (s.name) candidateRegions.add(s.name.toLowerCase());
        }
      }
      // Global regions across all 18 countries from geo.countryRegions
      if (geo.countryRegions) {
        for (const [, regSet] of geo.countryRegions.entries()) {
          for (const reg of regSet) {
            if (cNorm.includes(reg)) candidateRegions.add(reg);
          }
        }
      }
    }

    const jobRegions = new Set();
    const jParen = clean.match(/\(([a-z]{2,3})\)/i) || clean.match(/[,\s]([a-z]{2,3})([,\s]|$)/i);
    if (jParen) jobRegions.add(jParen[1].toLowerCase());

    for (const p of (geo.data?.canadian_provinces || [])) {
      if (clean.includes(p.name.toLowerCase())) jobRegions.add(p.name.toLowerCase());
      if (p.code && (clean.includes(p.code.toLowerCase()) || (jParen && jParen[1].toLowerCase() === p.code.toLowerCase()))) {
        jobRegions.add(p.code.toLowerCase());
        if (p.name) jobRegions.add(p.name.toLowerCase());
      }
    }
    for (const s of (geo.data?.us_states || [])) {
      if (clean.includes(s.name.toLowerCase())) jobRegions.add(s.name.toLowerCase());
      if (s.code && (clean.includes(s.code.toLowerCase()) || (jParen && jParen[1].toLowerCase() === s.code.toLowerCase()))) {
        jobRegions.add(s.code.toLowerCase());
        if (s.name) jobRegions.add(s.name.toLowerCase());
      }
    }
    if (geo.countryRegions) {
      for (const [, regSet] of geo.countryRegions.entries()) {
        for (const reg of regSet) {
          if (clean.includes(reg)) jobRegions.add(reg);
        }
      }
    }

    if (candidateRegions.size > 0 && jobRegions.size > 0) {
      let hasOverlap = false;
      for (const r of jobRegions) {
        if (candidateRegions.has(r)) {
          hasOverlap = true;
          break;
        }
      }
      if (!hasOverlap) {
        const radius = Number(commuteRadiusKm) || 50;
        return {
          level: 1,
          pass: false,
          score: 15,
          distance: 999,
          isRemote: false,
          reason: `Outside commute radius (Region/State mismatch > ${radius}km)`
        };
      }
    }
  }

  // If the job specifies an unmapped explicit city name from database, check conflict
  const parts = clean.split(/[\(\),\/]/).map(p => p.trim()).filter(Boolean);
  let hasSpecificCity = false;

  if (Array.isArray(geo.data?.cities)) {
    for (const c of geo.data.cities) {
      if (Array.isArray(c.names)) {
        for (const n of c.names) {
          const nClean = deaccent(n.toLowerCase());
          if (nClean.length >= 3 && (parts.includes(nClean) || clean === nClean || clean.startsWith(nClean + ' ') || clean.includes(' ' + nClean))) {
            hasSpecificCity = true;
            break;
          }
        }
      }
      if (hasSpecificCity) break;
    }
  }

  if (hasSpecificCity) {
    // Unmapped city not in candidate's commute/metro cluster -> HARD REJECT!
    const radius = Number(commuteRadiusKm) || 50;
    return {
      level: 1,
      pass: false,
      score: 15,
      distance: 999,
      isRemote: false,
      reason: `Outside commute radius (unmapped municipal city > ${radius}km)`
    };
  }

  // ── 4. Missing / Sparse Location Fallbacks (Level 3 & Level 4) ──
  // Level 3: Explicit Nationwide In-Country Match across all countries
  if (isNationwide) {
    return { level: 3, pass: true, score: 85, isRemote: false, reason: 'Level 3: Nationwide In-Country Match' };
  }

  // Pure province/state/region strings (e.g. 'Ontario, Canada', 'Bavaria, Germany', 'NSW, Australia' with no municipal city)
  if (isPureProvinceOrNation) {
    return { level: 3, pass: true, score: 85, isRemote: false, reason: 'Level 3: Provincial / Regional Match' };
  }

  // Level 4: Board Jurisdiction Fallback for blank/sparse/unspecified location strings ONLY
  const isBlankOrUnspecified = !clean || /^(remote|unspecified|remote \/ unspecified|nationwide)$/i.test(clean);
  if (isBlankOrUnspecified) {
    for (const [boardKey, jurisdiction] of Object.entries(BOARD_JURISDICTIONS)) {
      if (normSource.includes(boardKey)) {
        if (countryScope === jurisdiction || countryScope === 'GLOBAL' || countryScope === 'AUTO' || !countryScope) {
          return { level: 4, pass: true, score: 85, isRemote: false, reason: `Level 4: Board Jurisdiction Match (${jurisdiction})` };
        }
      }
    }
  }

  // If the listing specifies an unresolvable non-blank physical location that didn't match candidate's commute, reject it
  if (clean && !isBlankOrUnspecified) {
    return {
      level: 1,
      pass: false,
      score: 15,
      distance: 999,
      isRemote: false,
      reason: 'Outside commute radius (unrecognized physical location outside target area)'
    };
  }

  return { level: 0, pass: false, score: 0, isRemote: false, reason: 'Unresolved' };
}

function isJobLocationEligible(jobLoc, candidateLocations = [], countryScope = 'CA', isJobRemote = false, jobDesc = '', boardSource = '', commuteRadiusKm = 50) {
  const ladder = resolveHierarchicalGeo(jobLoc, candidateLocations, countryScope, jobDesc, boardSource, isJobRemote, commuteRadiusKm);
  if (ladder) {
    return ladder.pass;
  }
  return false;
}

// ── Coordinates and Haversine Distance ──────────────────────────────────────
const CITY_COORDINATES = Object.freeze({
  // Greater Toronto Area & Ontario
  'toronto': { lat: 43.6532, lon: -79.3832 },
  'downtown toronto': { lat: 43.6532, lon: -79.3832 },
  'north york': { lat: 43.7615, lon: -79.4111 },
  'east york': { lat: 43.6912, lon: -79.3417 },
  'york': { lat: 43.6957, lon: -79.4504 },
  'etobicoke': { lat: 43.6205, lon: -79.5132 },
  'scarborough': { lat: 43.7764, lon: -79.2318 },
  'mississauga': { lat: 43.5890, lon: -79.6441 },
  'markham': { lat: 43.8561, lon: -79.3370 },
  'vaughan': { lat: 43.8563, lon: -79.5085 },
  'richmond hill': { lat: 43.8828, lon: -79.4403 },
  'brampton': { lat: 43.7315, lon: -79.7624 },
  'oakville': { lat: 43.4675, lon: -79.6877 },
  'pickering': { lat: 43.8384, lon: -79.0868 },
  'ajax': { lat: 43.8509, lon: -79.0204 },
  'whitby': { lat: 43.8971, lon: -78.9429 },
  'oshawa': { lat: 43.8975, lon: -78.8658 },
  'milton': { lat: 43.5183, lon: -79.8774 },
  'newmarket': { lat: 44.0592, lon: -79.4613 },
  'aurora': { lat: 44.0065, lon: -79.4504 },
  'burlington': { lat: 43.3255, lon: -79.7990 },
  'hamilton': { lat: 43.2557, lon: -79.8711 },
  'guelph': { lat: 43.5448, lon: -80.2482 },
  'kitchener': { lat: 43.4516, lon: -80.4925 },
  'waterloo': { lat: 43.4643, lon: -80.5204 },
  'cambridge': { lat: 43.3616, lon: -80.3144 },
  'barrie': { lat: 44.3894, lon: -79.6903 },
  'london': { lat: 42.9849, lon: -81.2453 },
  'windsor': { lat: 42.3149, lon: -83.0364 },
  'kingston': { lat: 44.2312, lon: -76.4860 },
  'ottawa': { lat: 45.4215, lon: -75.6972 },
  'sudbury': { lat: 46.4917, lon: -80.9930 },
  'thunder bay': { lat: 48.3809, lon: -89.2477 },
  'niagara falls': { lat: 43.0896, lon: -79.0849 },
  'st. catharines': { lat: 43.1594, lon: -79.2469 },

  // Quebec
  'montreal': { lat: 45.5017, lon: -73.5673 },
  'laval': { lat: 45.5699, lon: -73.6920 },
  'longueuil': { lat: 45.5312, lon: -73.5181 },
  'brossard': { lat: 45.4667, lon: -73.4500 },
  'quebec city': { lat: 46.8139, lon: -71.2080 },
  'quebec': { lat: 46.8139, lon: -71.2080 },
  'gatineau': { lat: 45.4765, lon: -75.7013 },

  // British Columbia
  'vancouver': { lat: 49.2827, lon: -123.1207 },
  'burnaby': { lat: 49.2488, lon: -122.9805 },
  'surrey': { lat: 49.1913, lon: -122.8490 },
  'richmond': { lat: 49.1666, lon: -123.1336 },
  'coquitlam': { lat: 49.2838, lon: -122.7932 },
  'langley': { lat: 49.1042, lon: -122.6604 },
  'north vancouver': { lat: 49.3163, lon: -123.0688 },
  'victoria': { lat: 48.4284, lon: -123.3656 },
  'kelowna': { lat: 49.8880, lon: -119.4960 },

  // Alberta & Prairie
  'calgary': { lat: 51.0447, lon: -114.0719 },
  'edmonton': { lat: 53.5461, lon: -113.4938 },
  'winnipeg': { lat: 49.8951, lon: -97.1384 },
  'saskatoon': { lat: 52.1332, lon: -106.6700 },
  'regina': { lat: 50.4452, lon: -104.6189 },

  // Atlantic
  'halifax': { lat: 44.6488, lon: -63.5752 },
  'moncton': { lat: 46.0878, lon: -64.7782 },
  'saint john': { lat: 45.2733, lon: -66.0633 },
  'fredericton': { lat: 45.9636, lon: -66.6431 },
  'st. john\'s': { lat: 47.5615, lon: -52.7126 },
  'charlottetown': { lat: 46.2382, lon: -63.1311 },

  // United States Metros
  'new york': { lat: 40.7128, lon: -74.0060 },
  'nyc': { lat: 40.7128, lon: -74.0060 },
  'brooklyn': { lat: 40.6782, lon: -73.9442 },
  'manhattan': { lat: 40.7831, lon: -73.9712 },
  'queens': { lat: 40.7282, lon: -73.7949 },
  'jersey city': { lat: 40.7178, lon: -74.0431 },
  'los angeles': { lat: 34.0522, lon: -118.2437 },
  'san francisco': { lat: 37.7749, lon: -122.4194 },
  'san jose': { lat: 37.3382, lon: -121.8863 },
  'oakland': { lat: 37.8044, lon: -122.2712 },
  'seattle': { lat: 47.6062, lon: -122.3321 },
  'bellevue': { lat: 47.6101, lon: -122.2015 },
  'chicago': { lat: 41.8781, lon: -87.6298 },
  'austin': { lat: 30.2672, lon: -97.7431 },
  'boston': { lat: 42.3601, lon: -71.0589 },
  'cambridge': { lat: 42.3736, lon: -71.1097 },
  'washington': { lat: 38.9072, lon: -77.0369 },
  'dallas': { lat: 32.7767, lon: -96.7970 },
  'houston': { lat: 29.7604, lon: -95.3698 },
  'denver': { lat: 39.7392, lon: -104.9903 },
  'atlanta': { lat: 33.7490, lon: -84.3880 },
  'miami': { lat: 25.7617, lon: -80.1918 },

  // Global Hubs & Metros (All 18 Supported Countries)
  // United Kingdom (GB)
  'london': { lat: 51.5074, lon: -0.1278 },
  'london, uk': { lat: 51.5074, lon: -0.1278 },
  'greater london': { lat: 51.5074, lon: -0.1278 },
  'manchester': { lat: 53.4808, lon: -2.2426 },
  'birmingham': { lat: 52.4862, lon: -1.8904 },
  'leeds': { lat: 53.8008, lon: -1.5491 },
  'glasgow': { lat: 55.8642, lon: -4.2518 },
  'edinburgh': { lat: 55.9533, lon: -3.1883 },
  'bristol': { lat: 51.4545, lon: -2.5879 },
  'liverpool': { lat: 53.4084, lon: -2.9916 },
  'sheffield': { lat: 53.3811, lon: -1.4701 },
  'newcastle': { lat: 54.9783, lon: -1.6178 },
  'nottingham': { lat: 52.9548, lon: -1.1581 },

  // Germany (DE)
  'berlin': { lat: 52.5200, lon: 13.4050 },
  'munich': { lat: 48.1351, lon: 11.5820 },
  'münchen': { lat: 48.1351, lon: 11.5820 },
  'frankfurt': { lat: 50.1109, lon: 8.6821 },
  'hamburg': { lat: 53.5511, lon: 9.9937 },
  'cologne': { lat: 50.9375, lon: 6.9603 },
  'köln': { lat: 50.9375, lon: 6.9603 },
  'stuttgart': { lat: 48.7758, lon: 9.1829 },
  'düsseldorf': { lat: 51.2277, lon: 6.7735 },
  'dusseldorf': { lat: 51.2277, lon: 6.7735 },
  'leipzig': { lat: 51.3397, lon: 12.3731 },
  'dresden': { lat: 51.0504, lon: 13.7373 },
  'hannover': { lat: 52.3759, lon: 9.7320 },
  'nuremberg': { lat: 49.4521, lon: 11.0767 },

  // Australia (AU)
  'sydney': { lat: -33.8688, lon: 151.2093 },
  'melbourne': { lat: -37.8136, lon: 144.9631 },
  'brisbane': { lat: -27.4698, lon: 153.0251 },
  'perth': { lat: -31.9505, lon: 115.8605 },
  'adelaide': { lat: -34.9285, lon: 138.6007 },
  'canberra': { lat: -35.2809, lon: 149.1300 },
  'gold coast': { lat: -28.0167, lon: 153.4000 },
  'newcastle, au': { lat: -32.9283, lon: 151.7817 },

  // France (FR)
  'paris': { lat: 48.8566, lon: 2.3522 },
  'lyon': { lat: 45.7640, lon: 4.8357 },
  'marseille': { lat: 43.2965, lon: 5.3698 },
  'toulouse': { lat: 43.6047, lon: 1.4442 },
  'nice': { lat: 43.7102, lon: 7.2620 },
  'nantes': { lat: 47.2184, lon: -1.5536 },
  'strasbourg': { lat: 48.5734, lon: 7.7521 },
  'bordeaux': { lat: 44.8378, lon: -0.5792 },
  'lille': { lat: 50.6292, lon: 3.0573 },

  // India (IN)
  'bengaluru': { lat: 12.9716, lon: 77.5946 },
  'bangalore': { lat: 12.9716, lon: 77.5946 },
  'mumbai': { lat: 19.0760, lon: 72.8777 },
  'delhi': { lat: 28.7041, lon: 77.1025 },
  'new delhi': { lat: 28.6139, lon: 77.2090 },
  'hyderabad': { lat: 17.3850, lon: 78.4867 },
  'chennai': { lat: 13.0827, lon: 80.2707 },
  'pune': { lat: 18.5204, lon: 73.8567 },
  'kolkata': { lat: 22.5726, lon: 88.3639 },
  'ahmedabad': { lat: 23.0225, lon: 72.5714 },
  'gurgaon': { lat: 28.4595, lon: 77.0266 },
  'gurugram': { lat: 28.4595, lon: 77.0266 },
  'noida': { lat: 28.5355, lon: 77.3910 },

  // Netherlands (NL)
  'amsterdam': { lat: 52.3676, lon: 4.9041 },
  'rotterdam': { lat: 51.9244, lon: 4.4777 },
  'the hague': { lat: 52.0705, lon: 4.3007 },
  'den haag': { lat: 52.0705, lon: 4.3007 },
  'utrecht': { lat: 52.0907, lon: 5.1214 },
  'eindhoven': { lat: 51.4416, lon: 5.4697 },

  // UAE (AE)
  'dubai': { lat: 25.2048, lon: 55.2708 },
  'abu dhabi': { lat: 24.4539, lon: 54.3773 },
  'sharjah': { lat: 25.3463, lon: 55.4209 },

  // Singapore (SG)
  'singapore': { lat: 1.3521, lon: 103.8198 },

  // Japan (JP)
  'tokyo': { lat: 35.6762, lon: 139.6503 },
  'osaka': { lat: 34.6937, lon: 135.5023 },
  'kyoto': { lat: 35.0116, lon: 135.7681 },
  'yokohama': { lat: 35.4437, lon: 139.6380 },
  'nagoya': { lat: 35.1815, lon: 136.9066 },
  'fukuoka': { lat: 33.5904, lon: 130.4017 },

  // Brazil (BR)
  'são paulo': { lat: -23.5505, lon: -46.6333 },
  'sao paulo': { lat: -23.5505, lon: -46.6333 },
  'rio de janeiro': { lat: -22.9068, lon: -43.1729 },
  'belo horizonte': { lat: -19.9167, lon: -43.9345 },
  'brasília': { lat: -15.7975, lon: -47.8919 },
  'brasilia': { lat: -15.7975, lon: -47.8919 },
  'curitiba': { lat: -25.4290, lon: -49.2671 },
  'porto alegre': { lat: -30.0346, lon: -51.2177 },

  // Italy (IT)
  'rome': { lat: 41.9028, lon: 12.4964 },
  'roma': { lat: 41.9028, lon: 12.4964 },
  'milan': { lat: 45.4642, lon: 9.1900 },
  'milano': { lat: 45.4642, lon: 9.1900 },
  'turin': { lat: 45.0703, lon: 7.6869 },
  'torino': { lat: 45.0703, lon: 7.6869 },
  'naples': { lat: 40.8518, lon: 14.2681 },
  'napoli': { lat: 40.8518, lon: 14.2681 },
  'florence': { lat: 43.7696, lon: 11.2558 },
  'firenze': { lat: 43.7696, lon: 11.2558 },
  'bologna': { lat: 44.4949, lon: 11.3426 },

  // Poland (PL)
  'warsaw': { lat: 52.2297, lon: 21.0122 },
  'warszawa': { lat: 52.2297, lon: 21.0122 },
  'krakow': { lat: 50.0647, lon: 19.9450 },
  'kraków': { lat: 50.0647, lon: 19.9450 },
  'wroclaw': { lat: 51.1079, lon: 17.0385 },
  'wrocław': { lat: 51.1079, lon: 17.0385 },
  'gdansk': { lat: 54.3520, lon: 18.6466 },
  'gdańsk': { lat: 54.3520, lon: 18.6466 },
  'poznan': { lat: 52.4064, lon: 16.9252 },
  'poznań': { lat: 52.4064, lon: 16.9252 },

  // South Africa (ZA)
  'johannesburg': { lat: -26.2041, lon: 28.0473 },
  'cape town': { lat: -33.9249, lon: 18.4241 },
  'durban': { lat: -29.8587, lon: 31.0218 },
  'pretoria': { lat: -25.7479, lon: 28.2293 },

  // Netherlands & Switzerland & Extended Global Cities (prevents province/canton homonym leaks like Groningen/Geneva)
  'amsterdam': { lat: 52.3676, lon: 4.9041 },
  'rotterdam': { lat: 51.9244, lon: 4.4777 },
  'utrecht': { lat: 52.0907, lon: 5.1214 },
  'the hague': { lat: 52.0705, lon: 4.3007 },
  'den haag': { lat: 52.0705, lon: 4.3007 },
  'eindhoven': { lat: 51.4416, lon: 5.4697 },
  'groningen': { lat: 53.2194, lon: 6.5665 },
  'zurich': { lat: 47.3769, lon: 8.5417 },
  'zürich': { lat: 47.3769, lon: 8.5417 },
  'geneva': { lat: 46.2044, lon: 6.1432 },
  'genève': { lat: 46.2044, lon: 6.1432 },
  'basel': { lat: 47.5596, lon: 7.5886 },
  'bern': { lat: 46.9480, lon: 7.4474 },
  'lausanne': { lat: 46.5197, lon: 6.6323 },
  'winterthur': { lat: 47.4988, lon: 8.7237 },
  'raleigh': { lat: 35.7796, lon: -78.6382 },
  'durham': { lat: 35.9940, lon: -78.8986 },
  'charlotte': { lat: 35.2271, lon: -80.8431 },
  'philadelphia': { lat: 39.9526, lon: -75.1652 },
  'naperville': { lat: 41.7508, lon: -88.1535 },
  'milwaukee': { lat: 43.0389, lon: -87.9065 },
  'round rock': { lat: 30.5083, lon: -97.6789 },
  'san antonio': { lat: 29.4241, lon: -98.4936 },
  'sacramento': { lat: 38.5816, lon: -121.4944 },
  'reading': { lat: 51.4543, lon: -0.9781 },
  'salford': { lat: 53.4875, lon: -2.2901 },
  'croydon': { lat: 51.3762, lon: -0.0982 },
  'augsburg': { lat: 48.3705, lon: 10.8978 },
  'potsdam': { lat: 52.3906, lon: 13.0645 },
  'mainz': { lat: 49.9929, lon: 8.2473 },
  'versailles': { lat: 48.8014, lon: 2.1301 },
  'villeurbanne': { lat: 45.7667, lon: 4.8833 },
  'grenoble': { lat: 45.1885, lon: 5.7245 },
  'orleans': { lat: 47.9029, lon: 1.9093 },
  'mysuru': { lat: 12.2958, lon: 76.6394 },
  'pimpri-chinchwad': { lat: 18.6298, lon: 73.7997 },
  'parramatta': { lat: -33.8151, lon: 151.0011 },
  'jurong': { lat: 1.3329, lon: 103.7436 },

  // Austria (AT)
  'vienna': { lat: 48.2082, lon: 16.3738 },
  'wien': { lat: 48.2082, lon: 16.3738 },
  'graz': { lat: 47.0707, lon: 15.4395 },
  'linz': { lat: 48.3069, lon: 14.2858 },
  'salzburg': { lat: 47.8095, lon: 13.0550 },
  'innsbruck': { lat: 47.2692, lon: 11.4041 },

  // New Zealand (NZ)
  'auckland': { lat: -36.8485, lon: 174.7633 },
  'wellington': { lat: -41.2865, lon: 174.7762 },
  'christchurch': { lat: -43.5321, lon: 172.6362 },

  // Mexico (MX)
  'mexico city': { lat: 19.4326, lon: -99.1332 },
  'ciudad de méxico': { lat: 19.4326, lon: -99.1332 },
  'cdmx': { lat: 19.4326, lon: -99.1332 },
  'guadalajara': { lat: 20.6597, lon: -103.3496 },
  'monterrey': { lat: 25.6866, lon: -100.3161 },
  'puebla': { lat: 19.0414, lon: -98.2063 },
  'querétaro': { lat: 20.5888, lon: -100.3899 },
  'queretaro': { lat: 20.5888, lon: -100.3899 }
});

function calculateHaversineDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth's mean radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function resolveCoordinates(loc) {
  if (!loc || typeof loc !== 'string') return null;
  const rawClean = loc.toLowerCase().replace(/^(location|lieu)\s*[:\-]?\s*/i, '').trim();
  const clean = deaccent(rawClean);
  const parts = clean.split(/[,\(\)\/]/).map(p => p.trim()).filter(Boolean);
  for (const p of parts) {
    if (CITY_COORDINATES[p]) return CITY_COORDINATES[p];
  }
  for (const [key, coords] of Object.entries(CITY_COORDINATES)) {
    if (clean.includes(key)) return coords;
  }
  return null;
}

function calculateCommuteDistanceKm(jobLoc, candidateLocations = []) {
  if (!jobLoc) return 999;
  const candList = Array.isArray(candidateLocations) ? candidateLocations : [candidateLocations];
  const jCoords = resolveCoordinates(jobLoc);

  let minDistance = 999;

  for (const candLoc of candList) {
    if (!candLoc) continue;
    const cCoords = resolveCoordinates(candLoc);

    if (jCoords && cCoords) {
      const d = calculateHaversineDistanceKm(cCoords.lat, cCoords.lon, jCoords.lat, jCoords.lon);
      if (d < minDistance) minDistance = d;
      continue;
    }

    // Heuristic fallbacks if exact GPS coordinates are unmapped
    const jClean = (jobLoc || '').toLowerCase().replace(/^(location|lieu)\s*[:\-]?\s*/i, '').trim();
    const cClean = (candLoc || '').toLowerCase().trim();
    const cFirst = cClean.split(',')[0].trim();

    if (jClean.includes(cFirst) || cClean.includes(jClean.split(',')[0].trim())) {
      if (0 < minDistance) minDistance = 0;
      continue;
    }

    // Metro cluster estimate
    const geo = loadGeoHierarchy();
    let inSameMetro = false;
    let suburbDistance = 35;
    if (Array.isArray(geo.data?.cities)) {
      for (const city of geo.data.cities) {
        const matchesCand = (city.display_city && cClean.includes(city.display_city.toLowerCase().split(',')[0].trim())) ||
                            (city.names && city.names.some(n => cClean.includes(n.toLowerCase())));
        if (matchesCand) {
          const matchesJob = (city.display_city && jClean.includes(city.display_city.toLowerCase().split(',')[0].trim())) ||
                             (city.names && city.names.some(n => jClean.includes(n.toLowerCase())));
          if (matchesJob) {
            inSameMetro = true;
            // Check borough vs suburb
            if (/\b(north york|east york|york|etobicoke)\b/i.test(jClean)) suburbDistance = 12;
            else if (/\b(mississauga|markham|vaughan|richmond hill)\b/i.test(jClean)) suburbDistance = 23;
            else if (/\b(brampton|oakville|milton|pickering|ajax|whitby|burlington)\b/i.test(jClean)) suburbDistance = 35;
            break;
          }
        }
      }
    }

    if (inSameMetro && suburbDistance < minDistance) {
      minDistance = suburbDistance;
    }
  }

  return minDistance;
}

function calculateLocationFitScore(jobLoc, candidateLocations = [], countryScope = 'GLOBAL', isJobRemote = false, candidateWorkType = 'Open to All', commuteRadiusKm = 50, jobDesc = '', boardSource = '', canonicalMode = '') {
  if (!jobLoc && boardSource) {
    const ladder = resolveHierarchicalGeo(jobLoc, candidateLocations, countryScope, jobDesc, boardSource, isJobRemote, commuteRadiusKm);
    if (ladder.pass) return ladder.score;
  }
  if (!jobLoc || typeof jobLoc !== 'string') return 80;
  const lower = jobLoc.toLowerCase().trim();
  const descText = String(jobDesc || '').toLowerCase();
  const candLocsText = (Array.isArray(candidateLocations) ? candidateLocations.join(' ') : String(candidateLocations || '')).toLowerCase();
  const pref = (candidateWorkType || 'Open to All').toLowerCase().trim();

  // Single-source-of-truth canonical work-mode resolution (zero drift vs Stage 1 & locationGate)
  const { resolveCanonicalWorkMode } = require('../engine/board-requests');
  const resolvedMode = canonicalMode || resolveCanonicalWorkMode({
    location: jobLoc,
    description: jobDesc,
    remote: Boolean(isJobRemote),
    source: boardSource
  }).mode;

  const isHybridJob = resolvedMode === 'hybrid';
  const hasNegativeRemote = resolvedMode === 'onsite' || isExplicitlyNegativeRemote(lower) || isExplicitlyNegativeRemote(descText);
  const isEffectiveRemote = resolvedMode === 'remote' || (resolvedMode === 'unknown' && Boolean(isJobRemote) && !hasNegativeRemote && !isHybridJob);

  // Check Hierarchical Geo Ladder with commute radius bounds
  const ladderRes = resolveHierarchicalGeo(jobLoc, candidateLocations, countryScope, descText, boardSource, isEffectiveRemote, commuteRadiusKm);
  if (!ladderRes.pass) {
    return 15; // Hard rejection for out-of-commute physical cities!
  }
  if (ladderRes.pass && (ladderRes.level >= 3 || ladderRes.isRemote)) {
    // Still enforce workplace mode compatibility even for nationwide/remote ladder hits
    if (pref === 'hybrid only' && !isHybridJob) return 15;
    if ((pref === 'onsite only' || pref === 'onsite' || pref === 'on-site' || pref === 'on-site only' || pref.includes('in-person') || pref.includes('onsite')) && (isEffectiveRemote || isHybridJob)) return 15;
    return ladderRes.score;
  }

  const isDetectedRemote = !hasNegativeRemote && !isHybridJob && (
    isEffectiveRemote ||
    ladderRes.isRemote
  );

  // 1. Check basic country eligibility & city bounds
  const eligible = isJobLocationEligible(jobLoc, candidateLocations, countryScope, isDetectedRemote, descText, boardSource, commuteRadiusKm);
  if (!eligible) return 15;

  // 2. Candidate wants Remote-only but job is strictly onsite, negative-remote, or hybrid
  if (pref === 'remote only' || (pref.includes('remote') && !pref.includes('hybrid') && !pref.includes('all'))) {
    if (hasNegativeRemote || !isDetectedRemote || isHybridJob) return 15;
  }

  // Candidate wants Hybrid Only but job is 100% pure remote or 100% onsite
  if (pref === 'hybrid only') {
    if (!isHybridJob) return 15;
  }

  // Candidate wants Hybrid & Remote but job is confirmed onsite
  if (pref === 'hybrid & remote' || pref === 'hybrid and remote' || (pref.includes('hybrid') && pref.includes('remote'))) {
    if (!isDetectedRemote && !isHybridJob) return 15;
  }

  // Candidate wants Onsite Only but job is remote or hybrid
  if (pref === 'onsite only' || pref === 'onsite' || pref === 'on-site' || pref === 'on-site only' || pref.includes('in-person') || pref.includes('onsite')) {
    if (isDetectedRemote || isHybridJob) return 15;
  }

  // 3. Remote within candidate's country scope -> Always 100% (zero travel required)
  if (isDetectedRemote) {
    return 100;
  }

  // 4. If candidate explicitly specified nationwide or worldwide
  const allowsAll = isCandidateExplicitNationwide(candidateLocations, countryScope) || /worldwide|global|anywhere/i.test(candLocsText);
  if (allowsAll) {
    return 85;
  }

  // Level 2 Metro Cluster Match
  if (ladderRes.pass && ladderRes.level === 2) {
    return ladderRes.score;
  }

  // 5. Dynamic Radial Gradient Scoring for Onsite / Hybrid Positions
  const R = (typeof commuteRadiusKm === 'number' && !isNaN(commuteRadiusKm)) ? Math.max(0, Math.min(100, commuteRadiusKm)) : 25;
  const distanceKm = calculateCommuteDistanceKm(jobLoc, candidateLocations);

  // Exact 0 km / walk distance
  if (distanceKm <= 2) {
    return 100;
  }

  // If user set 0 km radius, require exact city match
  if (R <= 0) {
    return distanceKm <= 2 ? 100 : 15;
  }

  // Bracket Zones:
  // Zone 1: Immediate Core (<= 0.20 * R): 90-100% gradient
  // Zone 2: Inner Commute / Suburbs (<= 0.50 * R or 0.60 * R for R=25): 80-90% gradient
  // Zone 3: Outer Commuter Ring (<= 1.00 * R): 70-80% gradient
  // Zone 4: Beyond Radius (> R): <= 20% (15%)
  const z1 = 0.20 * R;
  const z2 = (R <= 25) ? (0.60 * R) : (0.50 * R);
  const z3 = 1.00 * R;

  if (distanceKm <= z1) {
    return Math.round(100 - 10 * (distanceKm / z1));
  } else if (distanceKm <= z2) {
    return Math.round(90 - 10 * ((distanceKm - z1) / (z2 - z1)));
  } else if (distanceKm <= z3) {
    return Math.round(80 - 10 * ((distanceKm - z2) / (z3 - z2)));
  } else {
    // Outside commute tolerance!
    return 15;
  }
}

function isJobWorkplaceEligible(jobLoc, jobDesc = '', jobTitle = '', candidateWorkType = 'Open to All', isExplicitRemoteSource = false, options = {}) {
  if (!candidateWorkType || candidateWorkType === 'Open to All' || candidateWorkType === 'Any') return true;
  const pref = String(candidateWorkType).toLowerCase().trim();
  const opts = (options && typeof options === 'object') ? options : { workMode: String(options || '') };

  const { resolveCanonicalWorkMode } = require('../engine/board-requests');
  const resolved = opts.resolvedModeOverride
    ? { mode: String(opts.resolvedModeOverride).toLowerCase() }
    : resolveCanonicalWorkMode({
        title: jobTitle,
        location: jobLoc,
        description: jobDesc,
        remote: Boolean(isExplicitRemoteSource),
        work_mode: opts.workMode || '',
        work_mode_from_filter: opts.workModeFromFilter || '',
        work_mode_confidence: opts.workModeConfidence || '',
        source: opts.source || ''
      }, { postHydration: Boolean(opts.postHydration) });
  const mode = resolved.mode; // 'remote' | 'hybrid' | 'onsite' | 'unknown'
  const isPreview = Boolean(opts.isPreview);

  // 1. Remote Only (100% Remote, zero hybrid, zero onsite)
  if (pref === 'remote only' || (pref.includes('remote') && !pref.includes('hybrid') && !pref.includes('all'))) {
    if (mode === 'onsite' || mode === 'hybrid') return false;
    if (mode === 'unknown') return isPreview; // Never prematurely drop unhydrated previews; enforce strictly on full JD
    return mode === 'remote';
  }

  // 2. Hybrid Only (Partial Remote / In-office, zero pure remote, zero pure onsite)
  if (pref === 'hybrid only') {
    if (mode === 'onsite' || mode === 'remote') return false;
    if (mode === 'unknown') return isPreview;
    return mode === 'hybrid';
  }

  // 3. Hybrid & Remote (Allows Remote OR Hybrid, strictly NO confirmed 100% Onsite)
  if (pref === 'hybrid & remote' || pref === 'hybrid and remote' || (pref.includes('hybrid') && pref.includes('remote'))) {
    if (mode === 'onsite') return false;
    if (mode === 'unknown') return isPreview;
    return mode === 'remote' || mode === 'hybrid';
  }

  // 4. Onsite Only / In-person Only (Allows confirmed onsite OR traditional local unknown postings; rejects remote & hybrid)
  if (pref === 'onsite only' || pref === 'onsite' || pref === 'on-site' || pref === 'on-site only' || pref.includes('in-person') || pref.includes('onsite')) {
    return mode !== 'remote' && mode !== 'hybrid';
  }

  // 5. Open to All
  return true;
}

const SENIORITY_MODIFIERS = new Set([
  'senior', 'sr', 'junior', 'jr', 'intermediate', 'lead', 'principal', 'staff', 
  'associate', 'intern', 'internship', 'entry', 'level', 'mid', 'experienced', 
  'trainee', 'apprentice', 'student', 'co-op', 'coop', 'i', 'ii', 'iii', 'iv', 'v'
]);

const GENERIC_ROLE_NOUNS = new Set([
  'developer', 'engineer', 'analyst', 'specialist', 'consultant', 'scientist', 
  'architect', 'designer', 'manager', 'director', 'officer', 'coordinator', 
  'administrator', 'lead', 'assistant', 'practitioner', 'technician', 'expert',
  'representative', 'worker', 'operator', 'owner', 'programmer'
]);

const ROLE_NOUN_FAMILIES = {
  developer: new Set(['developer', 'engineer', 'programmer', 'architect', 'specialist']),
  engineer: new Set(['developer', 'engineer', 'programmer', 'architect', 'specialist']),
  analyst: new Set(['analyst', 'specialist', 'scientist', 'consultant', 'researcher']),
  specialist: new Set(['specialist', 'analyst', 'consultant', 'expert', 'engineer', 'developer']),
  scientist: new Set(['scientist', 'researcher', 'engineer', 'analyst', 'specialist']),
  manager: new Set(['manager', 'director', 'lead', 'head', 'owner']),
  owner: new Set(['owner', 'manager', 'lead']),
  nurse: new Set(['nurse', 'practitioner', 'coordinator']),
  accountant: new Set(['accountant', 'controller', 'auditor', 'analyst']),
  recruiter: new Set(['recruiter', 'sourcer', 'partner']),
  designer: new Set(['designer', 'researcher', 'architect'])
};

const ROLE_STOP_WORDS = new Set([
  'of', 'and', '&', 'the', 'in', 'for', 'at', 'to', 'a', 'an', 'with', 'by', 'on', 'from'
]);

function normalizeRoleToken(token) {
  return token.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function stemRoleToken(token) {
  if (token.startsWith('analy')) return 'analy';
  if (token.startsWith('data') || token.startsWith('databa')) return 'data';
  if (token.startsWith('report')) return 'report';
  if (token.startsWith('program')) return 'program';
  if (token.startsWith('manage')) return 'manage';
  if (token.startsWith('market')) return 'market';
  if (token.startsWith('financ')) return 'financ';
  if (token.startsWith('account')) return 'account';
  if (token.startsWith('nurs')) return 'nurs';
  if (token.startsWith('clinic')) return 'clinic';
  if (token.startsWith('soft')) return 'softwar';
  if (token.startsWith('develop')) return 'develop';
  if (token.startsWith('product')) return 'product';
  if (token.startsWith('secur')) return 'secur';
  if (token.length > 5) {
    if (token.endsWith('ing')) return token.slice(0, -3);
    if (token.endsWith('ies')) return token.slice(0, -3) + 'y';
    if (token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
    if (token.endsWith('tion')) return token.slice(0, -4);
    if (token.endsWith('ment')) return token.slice(0, -4);
  }
  return token;
}

function expandHyphenatedTokens(text) {
  const tokens = [];
  text.toLowerCase().split(/[\s,\/]+/).forEach(chunk => {
    if (chunk.includes('-')) {
      tokens.push(normalizeRoleToken(chunk)); // e.g. "back-end" -> "backend"
      chunk.split('-').forEach(sub => tokens.push(normalizeRoleToken(sub)));
    } else {
      tokens.push(normalizeRoleToken(chunk));
    }
  });
  return tokens.filter(t => t && t.length >= 2);
}

/**
 * Universal Agnostic Role Relevance Evaluator
 * Supports ANY profession (Data, Engineering, Healthcare, Finance, HR, Operations, etc.)
 * Dynamically compares candidate target titles against incoming jobs using linguistic decomposition:
 *   [Seniority Modifier] + [Domain Core] + [Functional Role Noun]
 * Zero hardcoded job titles or industry blacklists.
 */
function isJobRoleRelevant(jobTitle, targetTitles = [], countryScope = 'CA') {
  if (!jobTitle || typeof jobTitle !== 'string') return false;
  if (!Array.isArray(targetTitles) || targetTitles.length === 0) return true;

  const titleLower = jobTitle.toLowerCase().trim();

  // 1. Language Guard: Only filter non-English postings if candidate's country is English-primary (US, GB, AU, NZ)
  // and candidate did not specify multi-lingual / target language.
  const isEnglishOnlyCountry = /^(US|GB|AU|NZ)$/i.test(countryScope);
  const wantsBilingualOrNative = targetTitles.some(t => /french|français|francais|german|deutsch|spanish|español|espanol|bilingual|multilingual/i.test(t));
  if (isEnglishOnlyCountry && !wantsBilingualOrNative) {
    if (/\b(français|francais|\(fr\)|-fr)\b/i.test(titleLower)) {
      return false;
    }
  }

  // 2. Hierarchy & Seniority Alignment (Dynamically derived from candidate intent)
  const wantsExec = targetTitles.some(t => /\b(director|vp|vice president|head of|chief|svp|avp)\b/i.test(t));
  const wantsManager = wantsExec || targetTitles.some(t => /\b(manager|management)\b/i.test(t));
  const wantsLead = targetTitles.some(t => /\b(lead|principal|staff|architect)\b/i.test(t));
  const wantsStudent = targetTitles.some(t => /\b(intern|internship|co-op|student)\b/i.test(t));

  const isExecTitle = /\b(director|vp|vice president|head of|chief|svp|avp)\b/i.test(titleLower);
  const isManagerTitle = (/\b(manager|general manager)\b/i.test(titleLower) || isExecTitle) && !/\b(product manager|project manager)\b/i.test(targetTitles.join(' '));
  const isLeadTitle = /\b(team lead|tech lead|technical lead|lead analyst|lead developer|lead engineer|reporting lead|solutions lead|principal)\b/i.test(titleLower);
  const isStudentTitle = /\b(intern|internship|co-op|coop|\bstudent\b|undergraduate intern)\b/i.test(titleLower);

  // Reject seniority tiers the candidate has not requested
  if (isExecTitle && !wantsExec) return false;
  if (isManagerTitle && !wantsManager && !/\b(manager)\b/i.test(targetTitles.join(' '))) return false;
  if (isStudentTitle && !wantsStudent) return false;
  if (isLeadTitle && !wantsLead && !targetTitles.some(t => /\bsenior\b/i.test(t) && !/\b(principal|staff|head|chief)\b/i.test(titleLower))) return false;

  // 3. Domain Boundary Guards (Filter out cross-industry false positive traps)
  // A. Electrical / Power Grid / Power Engineer trap: e.g. "Power Systems Senior Consultant", "Power Engineer"
  const isPowerGridJob = /\b(power systems?|power grid|power plant|substation|high voltage|electrical utility|transmission lines?|power engineer(?:ing)?|stationary engineer|operating engineer|boiler operator)\b/i.test(titleLower);
  const wantsPowerGrid = targetTitles.some(t => /\b(power systems?|power grid|electrical|substation|utility|power engineer)\b/i.test(t));
  if (isPowerGridJob && !wantsPowerGrid) return false;

  // B. Cybersecurity / Data Loss Prevention (DLP) trap: e.g. "Senior Specialist, Data Loss Prevention"
  const isDlpSecurityJob = /\b(data loss prevention|dlp|cyber\s*threat|soc analyst|penetration test)\b/i.test(titleLower);
  const wantsDlpSecurity = targetTitles.some(t => /\b(data loss prevention|dlp|cyber|security|infosec|soc)\b/i.test(t));
  if (isDlpSecurityJob && !wantsDlpSecurity) return false;

  // C. Enterprise Data Architect trap: (requires 10+ years architecture)
  const isArchitectTitle = /\b(data architect|enterprise architect|solution architect|cloud architect)\b/i.test(titleLower);
  const wantsArchitect = targetTitles.some(t => /\b(architect)\b/i.test(t));
  if (isArchitectTitle && !wantsArchitect) return false;

  // D. Data Scientist trap: (requires ML/statistical research background)
  const isScientistTitle = /\b(data scientist|research scientist|machine learning scientist)\b/i.test(titleLower);
  const wantsScientist = targetTitles.some(t => /\b(scientist|machine learning|data science)\b/i.test(t));
  if (isScientistTitle && !wantsScientist) return false;

  // E. Financial / Banking / Accounting / Tax / Underwriting Analyst trap
  const wantsFinance = targetTitles.some(t => /\b(finance|financial|accounting|accountant|credit|tax|underwriter|underwriting|banking|actuarial|audit|investment|wealth|fraud)\b/i.test(t));
  const isFinanceAnalystTitle = /\b(financial|finance|credit|tax|underwriting|actuarial|investment|wealth|budget|accounting|billing|claims)\b.*?\b(analyst|associate|consultant|specialist)\b/i.test(titleLower);
  if (isFinanceAnalystTitle && !wantsFinance) {
    return false;
  }

  // F. Healthcare / Clinical / Laboratory / Science / Behavior Analyst trap
  const wantsClinicalOrScience = targetTitles.some(t => /\b(clinical|medical|lab|laboratory|healthcare|nursing|pharmacy|behavior|behavioral|chemist|chemistry|biology)\b/i.test(t));
  const isClinicalOrScienceAnalystTitle = /\b(clinical|behavior|applied behavior|lab|laboratory|chemist|chemistry|pharmacy|pathology|wet lab)\b.*?\b(analyst|associate|consultant|specialist)\b/i.test(titleLower);
  if (isClinicalOrScienceAnalystTitle && !wantsClinicalOrScience) {
    return false;
  }

  // G. Administrative / Retail / Driver / Customer Service trap
  const isGenericAdminOrService = /\b(administrative assistant|customer service|customer support|call center|receptionist|cashier|retail associate|warehouse associate|material handler|driver|security guard|truck driver)\b/i.test(titleLower);
  const wantsAdminOrService = targetTitles.some(t => /\b(administrative|customer service|support|receptionist|driver|warehouse|cashier)\b/i.test(t));
  if (isGenericAdminOrService && !wantsAdminOrService) {
    return false;
  }

  // H. Database Administration / Clerical Data Entry trap
  const isDataAdminOrClerk = /\b(database administrator|data administrator|dba\b|data entry|data clerk|records clerk)\b/i.test(titleLower);
  const wantsDataAdmin = targetTitles.some(t => /\b(database administrator|data administrator|dba|administrator|admin|data entry)\b/i.test(t));
  if (isDataAdminOrClerk && !wantsDataAdmin) {
    return false;
  }

  // I. Data Engineering / DataOps trap (infrastructure roles when candidate targets only analyst/developer)
  const wantsDataEngineering = targetTitles.some(t => /\b(data engineer|data engineering|dataops|cloud data engineer|big data engineer)\b/i.test(t));
  const isDataEngineeringRole = /\b(data engineer|data engineering|dataops|cloud data engineer)\b/i.test(titleLower);
  if (isDataEngineeringRole && !wantsDataEngineering) {
    return false;
  }

  // 4. Direct exact or boundary-checked substring match with target titles
  for (const target of targetTitles) {
    if (!target) continue;
    const targetLower = target.toLowerCase().trim();
    const regex = new RegExp('\\b' + targetLower.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') + '\\b', 'i');
    if (regex.test(titleLower)) return true;
  }

  // 5. Universal Dynamic Domain Core & Role Type Extraction
  const targetDomainTokens = new Set();
  const targetDomainStems = new Set();
  const allowedRoleNouns = new Set();

  const targetLowerAll = targetTitles.map(t => t.toLowerCase().trim());
  const hasPowerBiTarget = targetLowerAll.some(t => /\bpower\s*bi\b/i.test(t));

  targetTitles.forEach(t => {
    const tLow = t.toLowerCase().trim();
    const isThisPowerBi = /\bpower\s*bi\b/i.test(tLow);
    const tokens = expandHyphenatedTokens(t);
    tokens.forEach(clean => {
      if (ROLE_STOP_WORDS.has(clean) || SENIORITY_MODIFIERS.has(clean)) return;
      if (clean === 'power' && isThisPowerBi) return; // Do not isolate generic "power" from compound "power bi"
      if (GENERIC_ROLE_NOUNS.has(clean)) {
        allowedRoleNouns.add(clean);
        // Expand compatible role noun family
        if (ROLE_NOUN_FAMILIES[clean]) {
          ROLE_NOUN_FAMILIES[clean].forEach(fam => allowedRoleNouns.add(fam));
        }
      } else {
        targetDomainTokens.add(clean);
        targetDomainStems.add(stemRoleToken(clean));
      }
    });
  });

  const jobTokens = expandHyphenatedTokens(titleLower).filter(w => !ROLE_STOP_WORDS.has(w));
  
  // Count domain matches (excluding seniority modifiers and generic role nouns)
  const matchedDomainTokens = jobTokens.filter(w => 
    !SENIORITY_MODIFIERS.has(w) && 
    !GENERIC_ROLE_NOUNS.has(w) && 
    (targetDomainTokens.has(w) || targetDomainStems.has(stemRoleToken(w)) || ((w === 'data' || w === 'database' || w === 'datasets') && targetDomainTokens.has('data')))
  );

  if (hasPowerBiTarget && /\bpower\s*bi\b/i.test(titleLower)) {
    matchedDomainTokens.push('powerbi');
  }

  const hasRoleNounMatch = jobTokens.some(w => allowedRoleNouns.has(w));

  // Acceptance Rules:
  // Rule A: Matches at least 1 core domain token/stem AND has a compatible role noun
  if (matchedDomainTokens.length >= 1 && hasRoleNounMatch) return true;

  // Rule B: Matches 2 or more distinct domain core tokens
  if (matchedDomainTokens.length >= 2) return true;

  // Rule C: If job title is brief (1-2 words), matches domain core AND has a compatible noun (or no conflicting generic noun)
  if (jobTokens.length <= 2 && matchedDomainTokens.length >= 1 && (hasRoleNounMatch || !jobTokens.some(w => GENERIC_ROLE_NOUNS.has(w)))) return true;

  return false;
}

// ── Universal Multi-Discipline Career & Industry Taxonomy ───────────────────
// Enables category relevance protection across ANY profession, industry, career type, and location.
const UNIVERSAL_CAREER_TAXONOMY = {
  data_analytics: {
    pattern: /\b(data|bi\b|business intelligence|analytics?|power bi|reporting|sql|database|warehouse|etl|dbt|tableau|looker|data engineer|data model)\b/i,
    requiredTokens: ['data', 'bi', 'business intelligence', 'power bi', 'reporting', 'sql', 'database', 'warehouse', 'etl', 'dbt', 'tableau', 'looker', 'analytics', 'analyst', 'developer', 'engineer']
  },
  finance_accounting: {
    pattern: /\b(financ|accounting|accountant|credit|tax|underwriting|actuarial|investment|wealth|budget|audit|billing|claims|banking|cpa|equity|portfolio|treasury)\b/i,
    requiredTokens: ['finance', 'financial', 'accounting', 'accountant', 'credit', 'tax', 'underwriting', 'actuarial', 'investment', 'audit', 'banking', 'cpa', 'budget', 'billing', 'wealth']
  },
  healthcare_medical: {
    pattern: /\b(nurs|clinic|medical|health|hospital|pharmacy|physician|patient|doctor|therap|dental|pathology|behavior|behavioral|radiology|pediatric|oncology|icu|er|surgeon|healthcare)\b/i,
    requiredTokens: ['nurse', 'nursing', 'clinical', 'medical', 'healthcare', 'patient', 'hospital', 'pharmacy', 'physician', 'doctor', 'therapy', 'dental', 'clinic']
  },
  software_it: {
    pattern: /\b(software|full stack|fullstack|frontend|backend|web developer|devops|cloud|cyber|security|infosec|network engineer|systems engineer|programmer|coder|sre|scrum)\b/i,
    requiredTokens: ['software', 'developer', 'frontend', 'backend', 'fullstack', 'devops', 'cloud', 'cyber', 'security', 'systems', 'network', 'engineer', 'programmer']
  },
  mechanical_industrial: {
    pattern: /\b(mechanical|manufacturing|industrial engineer|automotive|robotics|aerospace|machinist|cad|solidworks|hvac|plant engineer|tooling)\b/i,
    requiredTokens: ['mechanical', 'manufacturing', 'industrial', 'automotive', 'robotics', 'aerospace', 'cad', 'solidworks', 'engineer', 'hvac', 'machinist']
  },
  electrical_hardware: {
    pattern: /\b(electrical|electronics|hardware|pcb|embedded|firmware|semiconductor|fpga|microcontroller|power systems?|power grid|high voltage|power engineer)\b/i,
    requiredTokens: ['electrical', 'electronics', 'hardware', 'embedded', 'firmware', 'pcb', 'semiconductor', 'engineer', 'circuits']
  },
  civil_construction: {
    pattern: /\b(civil engineer|structural|construction|surveyor|geotechnical|site engineer|building inspector|estimator|architecture|architectural)\b/i,
    requiredTokens: ['civil', 'structural', 'construction', 'surveyor', 'geotechnical', 'building', 'estimator', 'engineer', 'architectural']
  },
  marketing_creative: {
    pattern: /\b(marketing|seo|sem|content|copywriter|social media|brand|communications?|public relations|pr\b|growth|digital marketing|graphic design|ui\/ux|creative)\b/i,
    requiredTokens: ['marketing', 'seo', 'content', 'social media', 'brand', 'communications', 'growth', 'creative', 'designer', 'copywriter', 'pr']
  },
  human_resources: {
    pattern: /\b(human resources|hr\b|recruiter|recruiting|talent acquisition|people operations|staffing|onboarding|benefits|compensation|hrbp)\b/i,
    requiredTokens: ['human resources', 'hr', 'recruiter', 'recruiting', 'talent', 'people operations', 'staffing', 'hrbp', 'benefits', 'compensation']
  },
  legal_compliance: {
    pattern: /\b(legal|attorney|lawyer|counsel|paralegal|compliance|regulatory|litigation|contracts? manager|privacy officer)\b/i,
    requiredTokens: ['legal', 'attorney', 'lawyer', 'counsel', 'paralegal', 'compliance', 'regulatory', 'contracts', 'litigation']
  },
  sales_business_dev: {
    pattern: /\b(sales|account executive|business development|bdr|sdr|account manager|sales rep|client relationship|revenue)\b/i,
    requiredTokens: ['sales', 'account executive', 'business development', 'bdr', 'sdr', 'account manager', 'revenue', 'quota']
  },
  supply_logistics: {
    pattern: /\b(supply chain|logistics|procurement|inventory|purchasing|buyer|warehouse manager|distribution|freight|shipping|transportation)\b/i,
    requiredTokens: ['supply chain', 'logistics', 'procurement', 'inventory', 'purchasing', 'warehouse', 'distribution', 'freight']
  },
  education_instruction: {
    pattern: /\b(teacher|teaching|instructor|curriculum|instructional design|professor|educator|academic|tutor|special education)\b/i,
    requiredTokens: ['teacher', 'instructor', 'curriculum', 'instructional', 'professor', 'educator', 'academic', 'tutor', 'classroom']
  },
  science_laboratory: {
    pattern: /\b(chemist|chemistry|biologist|biology|biochem|lab analyst|laboratory|assay|chromatography|hplc|molecular|scientist)\b/i,
    requiredTokens: ['chemist', 'chemistry', 'biologist', 'laboratory', 'assay', 'scientist', 'researcher', 'molecular', 'chromatography']
  }
};

/**
 * Universal Strict Role & Category Relevance Gate
 * Evaluates both Title and Job Description to verify domain category congruence for ANY career/industry.
 */
function verifyRoleCategoryRelevance(jobTitle, jobDescription = '', targetTitles = []) {
  if (!jobTitle) return false;
  if (!Array.isArray(targetTitles) || targetTitles.length === 0) return true;

  // 1. Direct title-level check via agnostic decomposition
  const isTitleRelevant = isJobRoleRelevant(jobTitle, targetTitles);
  if (!isTitleRelevant) {
    return false;
  }

  const tLower = (jobTitle || '').toLowerCase();
  const dLower = (jobDescription || '').toLowerCase();

  // 2. Identify candidate's target disciplines from target titles
  const candidateDisciplines = new Set();
  for (const [discKey, discMeta] of Object.entries(UNIVERSAL_CAREER_TAXONOMY)) {
    if (targetTitles.some(t => discMeta.pattern.test(t))) {
      candidateDisciplines.add(discKey);
    }
  }

  // If candidate's target titles belong to known professional disciplines:
  if (candidateDisciplines.size > 0) {
    // Check if the incoming job title belongs to an explicitly conflicting discipline
    const baseTitle = tLower.split(/[([/]/)[0].trim();
    for (const [discKey, discMeta] of Object.entries(UNIVERSAL_CAREER_TAXONOMY)) {
      if (!candidateDisciplines.has(discKey)) {
        if (discMeta.pattern.test(baseTitle)) {
          // Conflicting discipline found in base title (e.g. "Software Engineer" with "(Python/PL-SQL)")
          const baseHasCandidateDiscipline = Array.from(candidateDisciplines).some(cd => 
            UNIVERSAL_CAREER_TAXONOMY[cd].pattern.test(baseTitle)
          );
          if (!baseHasCandidateDiscipline) {
            return false; // Primary role title is in an unrequested discipline
          }
        } else if (discMeta.pattern.test(tLower)) {
          // Conflicting discipline token found anywhere in title
          const hasCandidateDisciplineInTitle = Array.from(candidateDisciplines).some(cd => 
            UNIVERSAL_CAREER_TAXONOMY[cd].pattern.test(tLower)
          );
          if (!hasCandidateDisciplineInTitle) {
            return false; // Cross-domain collision
          }
        }
      }
    }

    // If job title is a generic functional noun (e.g. Analyst, Specialist, Consultant) without strong domain prefix:
    const isGenericFunctionalTitle = /^(senior\s+|lead\s+|associate\s+|junior\s+)?(analyst|specialist|consultant|coordinator|manager|engineer|associate)$/i.test(tLower.trim());
    if (isGenericFunctionalTitle && dLower) {
      // Job description MUST mention at least one token from the candidate's target disciplines
      const hasDisciplineInDesc = Array.from(candidateDisciplines).some(cd => {
        const tokens = UNIVERSAL_CAREER_TAXONOMY[cd].requiredTokens;
        return tokens.some(tok => dLower.includes(tok));
      });
      if (!hasDisciplineInDesc) {
        return false;
      }
    }
  }

  return true;
}


// ── 4. Utilities for Analytics ──────────────────────────────────────────────
function calculateExperienceYears(profile) {
  if (!profile) return 0;
  if (typeof profile.years_of_experience === 'number') return profile.years_of_experience;

  let totalMonths = 0, minStart = new Date().getFullYear(), maxEnd = 1970;
  const experiences = Array.isArray(profile.experience) ? profile.experience : [];
  
  experiences.forEach(exp => {
    const years = String(exp?.dates || '').match(/\b(19\d\d|20\d\d)\b/g);
    if (years && years.length >= 1) {
      const y1 = parseInt(years[0]);
      const y2 = years.length >= 2 ? parseInt(years[1]) : minStart;
      if (y1 < minStart) minStart = y1;
      if (y2 > maxEnd) maxEnd = y2;
    }
  });

  return maxEnd >= minStart ? Math.min(30, Math.max(1, maxEnd - minStart + 1)) : Math.min(20, Math.max(1, experiences.length * 2));
}

function generateSmartRoleSuggestions(profile) {
  const years = calculateExperienceYears(profile);
  let titles = Array.isArray(profile?.target_titles) && profile.target_titles.length > 0 ? profile.target_titles : [];
  if (titles.length === 0 && Array.isArray(profile?.experience) && profile.experience.length > 0) {
    titles = profile.experience.map(e => e.role).filter(Boolean);
  }
  if (titles.length === 0) titles = ['Target Role'];

  const primaryRole = titles[0] || 'Target Role';
  const prefix = years >= 8 ? 'Lead' : (years >= 4 ? 'Senior' : 'Associate');
  const seniorityRole = primaryRole.toLowerCase().startsWith('senior') || primaryRole.toLowerCase().startsWith('lead') || primaryRole.toLowerCase().startsWith('associate')
    ? primaryRole
    : `${prefix} ${primaryRole}`;

  const variationsSet = new Set(titles);
  if (seniorityRole) variationsSet.add(seniorityRole);
  const variations = Array.from(variationsSet);

  return {
    primaryRole,
    yearsOfExp: years,
    seniorityRole,
    suggestedRoles: variations,
    variationsStr: variations.join('; ')
  };
}

// ── 5. Conversational Onboarding Location Helpers ───────────────────────────
function extractLocationOptions(profile) {
  const geo = loadGeoHierarchy();
  const rawLoc = (
    profile?.contact?.location ||
    (Array.isArray(profile?.locations) ? profile.locations.join(' ') : profile?.locations) ||
    ''
  ).toLowerCase();

  let matchedCity = null;
  let matchedProv = null;
  let matchedState = null;

  if (Array.isArray(geo.data?.cities)) {
    for (const c of geo.data.cities) {
      if (Array.isArray(c.names) && c.names.some(n => rawLoc.includes(n.toLowerCase()))) {
        matchedCity = c;
        break;
      }
    }
  }

  if (Array.isArray(geo.data?.canadian_provinces)) {
    for (const p of geo.data.canadian_provinces) {
      if (rawLoc.includes(p.name.toLowerCase()) || (p.code && new RegExp(`\\b${p.code}\\b`, 'i').test(rawLoc))) {
        matchedProv = p;
        break;
      }
    }
  }

  if (Array.isArray(geo.data?.us_states)) {
    for (const s of geo.data.us_states) {
      if (rawLoc.includes(s.name.toLowerCase()) || (s.code && new RegExp(`\\b${s.code}\\b`, 'i').test(rawLoc))) {
        matchedState = s;
        break;
      }
    }
  }

  const options = [];

  if (matchedCity) {
    const cityLabel = matchedCity.metro || matchedCity.display_city;
    options.push(cityLabel);

    if (matchedCity.country_code === 'CA') {
      const provName = matchedCity.region || (matchedProv ? matchedProv.name : 'Ontario');
      options.push(`${provName} (Province-wide)`);
      options.push('Canada (All Provinces / Nationwide)');
      options.push('United States (All States / Nationwide)');
      options.push('North America (US & Canada)');
      options.push('Worldwide / Global Remote');
    } else {
      const stateName = matchedCity.region || (matchedState ? matchedState.name : 'State');
      options.push(`${stateName} (State-wide)`);
      options.push('United States (All States / Nationwide)');
      options.push('Canada (All Provinces / Nationwide)');
      options.push('North America (US & Canada)');
      options.push('Worldwide / Global Remote');
    }
  } else if (matchedProv) {
    options.push(`${matchedProv.name} (Province-wide)`);
    options.push('Canada (All Provinces / Nationwide)');
    options.push('United States (All States / Nationwide)');
    options.push('North America (US & Canada)');
    options.push('Worldwide / Global Remote');
  } else if (matchedState) {
    options.push(`${matchedState.name} (State-wide)`);
    options.push('United States (All States / Nationwide)');
    options.push('Canada (All Provinces / Nationwide)');
    options.push('North America (US & Canada)');
    options.push('Worldwide / Global Remote');
  } else {
    options.push('Canada (All Provinces / Nationwide)');
    options.push('United States (All States / Nationwide)');
    options.push('North America (US & Canada)');
    options.push('Worldwide / Global Remote');
  }

  return [...new Set(options.filter(Boolean))];
}

function parseSmartLocations(inputStr) {
  if (!inputStr || typeof inputStr !== 'string') return [];
  const parts = inputStr.split(/[;,|\r\n]+/).map(s => s.trim()).filter(Boolean);
  return parts.map(formatLocationName).filter(Boolean);
}

function expandCustomLocationsWithGeo(text) {
  const geo = loadGeoHierarchy();
  const parsed = parseSmartLocations(text);
  if (parsed.length === 0) return { locations: ['Worldwide / Global Remote'], note: '' };

  const finalLocs = [];
  let note = '';

  for (const loc of parsed) {
    const lower = loc.toLowerCase();
    let foundCity = null;

    if (Array.isArray(geo.data?.cities)) {
      foundCity = geo.data.cities.find(c =>
        Array.isArray(c.names) && c.names.some(n => lower === n.toLowerCase() || lower.includes(n.toLowerCase()))
      );
    }

    if (foundCity) {
      finalLocs.push(foundCity.metro || foundCity.display_city);
      if (foundCity.metro && !note) {
        note = `💡 Linked to ${foundCity.metro} metropolitan cluster.`;
      }
    } else {
      finalLocs.push(loc);
    }
  }

  return {
    locations: [...new Set(finalLocs.filter(Boolean))],
    note
  };
}

function harmonizeLocationAndWorkType(locations, workType, fallbackDetectedCity = null) {
  let finalLocs = Array.isArray(locations) ? [...locations] : (locations ? [locations] : []);
  if (finalLocs.length === 0 && fallbackDetectedCity) {
    finalLocs.push(fallbackDetectedCity);
  }
  
  const lowerWork = (workType || 'Open to All').toLowerCase();
  const isRemoteOnly = lowerWork.includes('remote only') || lowerWork === 'remote';
  const isHybrid = lowerWork.includes('hybrid');
  const isOnsite = lowerWork.includes('onsite');
  
  let note = '';
  if (isRemoteOnly) {
    note = '🌐 Configured for 100% remote job matching in your target location.';
  } else if (isHybrid) {
    note = '🏢 Configured for hybrid & remote opportunities.';
  } else if (isOnsite) {
    note = '📍 Open to onsite, hybrid, and remote roles.';
  }
  
  return {
    locations: [...new Set(finalLocs.filter(Boolean))],
    work_type: workType || 'Open to All',
    harmonizationNote: note
  };
}

// ── 13. Real-Time Edge Geocoding & Country-Scoped Search ─────────────────────
const liveGeocodingCache = new Map();
const GEOCODING_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

async function searchLiveCities(query, countryCode) {
  const cleanQuery = (query || '').trim().toLowerCase();
  if (!cleanQuery || cleanQuery.length < 2) return [];

  const scope = (countryCode || 'ALL').toUpperCase().trim();
  const cacheKey = `${scope}:${cleanQuery}`;

  const now = Date.now();
  if (liveGeocodingCache.has(cacheKey)) {
    const entry = liveGeocodingCache.get(cacheKey);
    if (entry.expiresAt > now) {
      return entry.data;
    }
    liveGeocodingCache.delete(cacheKey);
  }

  // Country scoping validator
  const isCountryMatch = (code) => {
    if (!code) return false;
    const c = code.toUpperCase();
    if (scope === 'ALL' || scope === 'GLOBAL' || scope === 'AUTO') return true;
    if (scope === 'US_CA') return c === 'US' || c === 'CA';
    return c === scope;
  };

  let results = [];

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);

    const apiUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanQuery)}&count=15&language=en&format=json`;
    const res = await fetch(apiUrl, { signal: controller.signal });
    clearTimeout(timeout);

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.results)) {
        // Fast map of US/CA state/province names to 2-letter codes
        const stateCodeMap = {
          alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO',
          connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID',
          illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA',
          maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN',
          mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV',
          'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY',
          'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR',
          pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD',
          tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA',
          'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY', 'district of columbia': 'DC',
          ontario: 'ON', quebec: 'QC', 'british columbia': 'BC', alberta: 'AB', manitoba: 'MB',
          saskatchewan: 'SK', 'nova scotia': 'NS', 'new brunswick': 'NB', 'newfoundland and labrador': 'NL',
          'prince edward island': 'PE', 'northwest territories': 'NT', nunavut: 'NU', yukon: 'YT'
        };

        for (const r of data.results) {
          const itemCountryCode = (r.country_code || '').toUpperCase();
          if (!isCountryMatch(itemCountryCode)) continue;

          const rawRegion = (r.admin1 || '').trim();
          let region = rawRegion;
          const lowerRegion = rawRegion.toLowerCase();
          if (stateCodeMap[lowerRegion]) {
            region = stateCodeMap[lowerRegion];
          }

          let country = r.country || itemCountryCode;
          if (itemCountryCode === 'US' || /united states|usa/i.test(country)) {
            country = 'USA';
          } else if (itemCountryCode === 'CA' || /canada/i.test(country)) {
            country = 'Canada';
          } else if (itemCountryCode === 'GB' || /united kingdom|uk/i.test(country)) {
            country = 'UK';
          }

          const formatted = `${r.name}, ${region ? region + ', ' : ''}${country}`;

          results.push({
            city: r.name,
            region: region,
            country: country,
            country_code: itemCountryCode,
            formatted: formatted,
            source: 'live_geocoding'
          });
        }
      }
    }
  } catch (err) {
    // Non-fatal: if offline or timed out, fall back gracefully to local dataset
  }

  // Merge with local dataset matches to guarantee coverage
  try {
    const globalCitiesPath = path.join(__dirname, '..', '..', 'public', 'data', 'global-cities.json');
    if (fs.existsSync(globalCitiesPath)) {
      const globalData = JSON.parse(fs.readFileSync(globalCitiesPath, 'utf8'));
      let localPool = [];
      if (scope === 'ALL' || scope === 'GLOBAL' || scope === 'AUTO') {
        for (const meta of Object.values(globalData.by_country || {})) {
          if (Array.isArray(meta.cities)) localPool.push(...meta.cities);
        }
      } else if (scope === 'US_CA') {
        if (globalData.by_country?.US?.cities) localPool.push(...globalData.by_country.US.cities);
        if (globalData.by_country?.CA?.cities) localPool.push(...globalData.by_country.CA.cities);
      } else if (globalData.by_country?.[scope]?.cities) {
        localPool.push(...globalData.by_country[scope].cities);
      }

      const matchingLocal = localPool.filter(c =>
        c.city.toLowerCase().includes(cleanQuery) ||
        (c.formatted && c.formatted.toLowerCase().includes(cleanQuery))
      );

      for (const loc of matchingLocal) {
        if (!results.some(r => r.city.toLowerCase() === loc.city.toLowerCase() && r.country_code === loc.country_code)) {
          results.push({
            city: loc.city,
            region: loc.region || '',
            country: loc.country_name || loc.country_code,
            country_code: loc.country_code,
            formatted: loc.formatted,
            source: 'major_city'
          });
        }
      }
    }
  } catch (_) {}

  // Deduplicate results
  const seen = new Set();
  const uniqueResults = [];
  for (const item of results) {
    const key = `${item.city.toLowerCase()}|${item.region.toLowerCase()}|${item.country_code}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueResults.push(item);
    }
  }

  // Cache results
  if (liveGeocodingCache.size > 500) {
    const oldestKey = liveGeocodingCache.keys().next().value;
    if (oldestKey) liveGeocodingCache.delete(oldestKey);
  }
  liveGeocodingCache.set(cacheKey, { data: uniqueResults, expiresAt: now + GEOCODING_CACHE_TTL_MS });

  return uniqueResults;
}

const GLOBAL_COUNTRY_EXPANSIONS = Object.freeze({
  US: 'united states usa',
  CA: 'canada',
  GB: 'united kingdom uk england scotland wales great britain',
  UK: 'united kingdom uk england scotland wales great britain',
  DE: 'germany deutschland',
  AU: 'australia new south wales nsw victoria queensland western australia south australia',
  FR: 'france',
  IN: 'india karnataka maharashtra telangana tamil nadu delhi',
  NL: 'netherlands holland',
  SG: 'singapore',
  BR: 'brazil brasil sao paulo rio de janeiro',
  IT: 'italy italia',
  PL: 'poland polska',
  ZA: 'south africa',
  AT: 'austria osterreich',
  NZ: 'new zealand',
  MX: 'mexico',
  AE: 'uae united arab emirates dubai abu dhabi',
  JP: 'japan',
  ES: 'spain espana',
  CH: 'switzerland schweiz suisse zurich geneva basel',
  IE: 'ireland dublin cork galway',
  SE: 'sweden sverige'
});

const SCHEDULE_OR_CONTRACT_TAG_RE = /^(?:remote|hybrid|onsite|on-site|wfh|wfo|in-office|full[- ]time|part[- ]time|contract|permanent|temp(?:-to-perm)?|ftc(?:\s+\d+\s*(?:months?|mos?))?|per\s+diem|prn|locum|casual|seasonal|union|non-union|bilingual|(?:\d{1,2}\s*[- ]?(?:hr|hour)s?\s+)?(?:day|night|evening|weekend|rotating|swing)(?:\s+shifts?)?|\d{1,2}\s*[- ]?(?:hr|hour)s?\s*(?:shifts?)?|band\s+\d+[a-z]?|grade\s+\d+|level\s+\d+|mac\s+expert)$/i;

/**
 * Dynamically expands any global location string(s) using geo-hierarchy.json & SUPPORTED_COUNTRIES
 * so cover letter / summary truth gates recognize state, province, and country names worldwide.
 */
function expandLocationHierarchyTokens(locInputs = []) {
  const list = (Array.isArray(locInputs) ? locInputs : [locInputs]).filter(Boolean);
  if (list.length === 0) return '';
  const geo = loadGeoHierarchy();
  const tokens = new Set();

  const addPhrase = (val) => {
    const clean = deaccent(String(val || '').toLowerCase()).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) return;
    tokens.add(clean);
    for (const w of clean.split(' ')) {
      if (w.length >= 2) tokens.add(w);
    }
  };

  for (const rawLoc of list) {
    const rawStr = String(rawLoc || '').trim();
    if (!rawStr) continue;
    addPhrase(rawStr);
    const normLoc = deaccent(rawStr.toLowerCase());
    const parts = normLoc.split(/[,/|()-]+/).map(s => s.trim()).filter(Boolean);

    const countryCode = detectCountryFromLocation(rawStr, geo);
    if (countryCode && GLOBAL_COUNTRY_EXPANSIONS[countryCode]) {
      addPhrase(GLOBAL_COUNTRY_EXPANSIONS[countryCode]);
    }
    if (countryCode) {
      const sc = SUPPORTED_COUNTRIES.find(c => c.code === countryCode);
      if (sc?.name) addPhrase(sc.name);
    }

    for (const p of (geo.data?.canadian_provinces || [])) {
      const pn = deaccent((p.name || '').toLowerCase());
      const pc = (p.code || '').toLowerCase();
      if (parts.includes(pn) || parts.includes(pc) || normLoc.includes(pn)) {
        addPhrase(p.name);
        addPhrase(p.code);
        addPhrase('canada');
      }
    }
    for (const s of (geo.data?.us_states || [])) {
      const sn = deaccent((s.name || '').toLowerCase());
      const sc = (s.code || '').toLowerCase();
      if (parts.includes(sn) || parts.includes(sc) || normLoc.includes(sn)) {
        addPhrase(s.name);
        addPhrase(s.code);
        addPhrase('united states usa');
      }
    }
    for (const cityObj of (geo.data?.cities || [])) {
      const names = (cityObj.names || []).map(n => deaccent(String(n || '').toLowerCase()));
      if (names.some(n => parts.includes(n) || normLoc === n || (n.length >= 4 && normLoc.includes(n)))) {
        names.forEach(addPhrase);
        if (cityObj.region) addPhrase(cityObj.region);
        if (cityObj.country) addPhrase(cityObj.country);
        if (cityObj.country_code && GLOBAL_COUNTRY_EXPANSIONS[cityObj.country_code.toUpperCase()]) {
          addPhrase(GLOBAL_COUNTRY_EXPANSIONS[cityObj.country_code.toUpperCase()]);
        }
      }
    }
  }

  return [...tokens].join(' ');
}

/**
 * Returns true when a title parenthetical or suffix is purely workplace, schedule, contract, or geographic metadata.
 */
function isLocationOrScheduleTag(rawTag = '') {
  const clean = String(rawTag || '').trim();
  if (!clean) return false;
  if (SCHEDULE_OR_CONTRACT_TAG_RE.test(clean) || /\bmac\s+expert\b/i.test(clean)) return true;

  const geo = loadGeoHierarchy();
  const pieces = clean.split(/[,/|&]+/).map(s => s.trim()).filter(Boolean);
  if (pieces.length === 0) return false;

  return pieces.every(piece => {
    if (SCHEDULE_OR_CONTRACT_TAG_RE.test(piece)) return true;
    const pLow = deaccent(piece.toLowerCase());
    if (detectCountryFromLocation(piece, geo)) return true;
    if (geo.caTokens?.has(pLow) || geo.usTokens?.has(pLow)) return true;
    for (const set of (geo.countryTokens?.values() || [])) {
      if (set.has(pLow)) return true;
    }
    for (const set of (geo.countryRegions?.values() || [])) {
      if (set.has(pLow)) return true;
    }
    return false;
  });
}

module.exports = {
  loadGeoHierarchy,
  expandLocationHierarchyTokens,
  isLocationOrScheduleTag,
  formatLocationName,
  detectTargetCountryScope,
  detectCountryFromPhoneOrEmail,
  getSearchLocationQuery,
  isJobLocationEligible,
  isJobWorkplaceEligible,
  isJobRoleRelevant,
  verifyRoleCategoryRelevance,
  calculateExperienceYears,
  generateSmartRoleSuggestions,
  extractLocationOptions,
  parseSmartLocations,
  expandCustomLocationsWithGeo,
  harmonizeLocationAndWorkType,
  detectCandidateTimezone,
  searchLiveCities,
  calculateLocationFitScore,
  resolveHierarchicalGeo,
  BOARD_JURISDICTIONS,
  REMOTE_BOARDS,
  isExplicitlyNegativeRemote,
  calculateHaversineDistanceKm,
  resolveCoordinates,
  calculateCommuteDistanceKm,
  CITY_COORDINATES,
  SUPPORTED_COUNTRIES,
  NATIONWIDE_PATTERNS,
  isCountryNationwide,
  isCountryPureRegion,
  stripCountryNames,
  detectCountryFromLocation,
  getCandidateAllowedCountries
};
