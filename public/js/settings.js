/**
 * Jobryt AI - Search Engine Settings, Recruiter Intel & Multi-Country Board Gateway
 */

let showAllBoardsState = false;

function toggleShowAllBoards() {
  showAllBoardsState = !showAllBoardsState;
  const btn = document.getElementById('btn-toggle-all-boards');
  if (btn) btn.innerText = showAllBoardsState ? 'Show Only Market Boards' : 'Show All Global Sources';
  renderSettingsBoards();
}

function onCountryScopeChange() {
  renderSettingsBoards();
  const scopeEl = document.getElementById('cfg-scope');
  const scope = scopeEl ? scopeEl.value : 'AUTO';
  if (typeof initGlobalCities === 'function') {
    initGlobalCities(scope);
  }
}

function isBoardKeyConfigured(boardId) {
  const env = window.currentEnv || {};
  if (boardId === 'adzuna') {
    return Boolean(env.ADZUNA_APP_ID && env.ADZUNA_APP_KEY);
  }
  if (boardId === 'usajobs') {
    return Boolean(env.USAJOBS_API_KEY);
  }
  return true;
}

let activeKeyModalBoardId = null;
let activeKeyModalCheckbox = null;
let wasBoardEnabledBeforeModal = false;

function toggleInputVisibility(inputId) {
  const el = document.getElementById(inputId);
  if (el) el.type = el.type === 'password' ? 'text' : 'password';
}
window.toggleInputVisibility = toggleInputVisibility;

function handleBoardCheckboxChange(event, boardId) {
  const checkbox = event.target;
  const boardMeta = (window.allBoardsRegistryMap || {})[boardId];

  // If user unchecks, allow disabling freely
  if (!checkbox.checked) {
    if (currentSettings && currentSettings.boards_enabled) {
      currentSettings.boards_enabled[boardId] = false;
    }
    if (typeof triggerSettingsAutoSave === 'function') triggerSettingsAutoSave();
    return;
  }

  // If checking and board requires an API key:
  if (boardMeta && boardMeta.requires_api_key) {
    // Keep unchecked until tested & validated in popup
    checkbox.checked = false;
    openApiKeyPromptModal(boardId, checkbox);
    return;
  }

  // If not requiring API key, mark enabled
  if (currentSettings && currentSettings.boards_enabled) {
    currentSettings.boards_enabled[boardId] = true;
  }
  if (typeof triggerSettingsAutoSave === 'function') triggerSettingsAutoSave();
}

function openApiKeyPromptModal(boardId, checkboxEl) {
  const boardMeta = (window.allBoardsRegistryMap || {})[boardId] || { id: boardId, name: boardId };
  activeKeyModalBoardId = boardId;
  activeKeyModalCheckbox = checkboxEl || document.getElementById(`board-${boardId}`);
  wasBoardEnabledBeforeModal = Boolean(currentSettings?.boards_enabled?.[boardId]);

  const modal = document.getElementById('api-key-prompt-modal');
  if (!modal) return;

  const titleEl = document.getElementById('api-key-modal-title');
  const subEl = document.getElementById('api-key-modal-subtitle');
  const helpLink = document.getElementById('api-key-help-link');
  const helpText = document.getElementById('api-key-help-text');
  const fieldsContainer = document.getElementById('api-key-fields-container');
  const feedbackEl = document.getElementById('api-key-feedback');

  if (titleEl) titleEl.innerText = `${boardMeta.name || 'Job Board'} — API Key Required`;
  if (subEl) subEl.innerText = `Enter and validate your credentials to activate ${boardMeta.name}`;

  if (helpLink) {
    if (boardMeta.key_help_url) {
      helpLink.href = boardMeta.key_help_url;
      helpLink.classList.remove('hidden');
    } else {
      helpLink.classList.add('hidden');
    }
  }

  if (helpText) {
    helpText.innerText = boardMeta.key_help_text || 'Enter your API credentials to search this job board. Keys are stored locally in your secure .env file.';
  }

  if (feedbackEl) {
    feedbackEl.className = 'hidden p-3 rounded-md text-xs font-medium border';
    feedbackEl.innerHTML = '';
  }

  const fields = boardMeta.key_fields || [
    { id: `${boardId.toUpperCase()}_API_KEY`, label: 'API Key / Token', placeholder: 'Enter API key...' }
  ];

  const env = window.currentEnv || {};

  fieldsContainer.innerHTML = fields.map(f => {
    const existingVal = env[f.id] || '';
    const isMasked = existingVal.includes('••') || existingVal.includes('...');
    const isSecret = /key|token|secret|password/i.test(f.id);

    return `
      <div>
        <div class="flex items-center justify-between mb-1">
          <label for="input-${f.id}" class="text-xs font-medium text-[#CBD5E1]">
            ${f.label} <span class="text-rose-400">*</span>
          </label>
          ${isSecret ? `<button type="button" onclick="toggleInputVisibility('input-${f.id}')" class="text-[10px] text-[#9AA0A6] hover:text-[#E8E6E1] font-mono cursor-pointer transition">Show / Hide</button>` : ''}
        </div>
        <div class="relative">
          <input
            type="${isSecret ? 'password' : 'text'}"
            id="input-${f.id}"
            data-key="${f.id}"
            value="${isMasked ? '' : existingVal}"
            placeholder="${isMasked ? 'Current key configured (' + existingVal + ')' : f.placeholder}"
            class="w-full px-3 py-2 rounded-md bg-[#111317] border border-[#2B3036] focus:border-[#D9A441] focus:outline-none text-[#E8E6E1] text-xs font-mono placeholder-[#64748B]"
            autocomplete="off"
            spellcheck="false"
          />
        </div>
      </div>
    `;
  }).join('');

  modal.classList.remove('hidden');
  setTimeout(() => {
    const firstInput = fieldsContainer.querySelector('input');
    if (firstInput) firstInput.focus();
  }, 100);
}

function closeApiKeyPromptModal(keepChecked = false) {
  const modal = document.getElementById('api-key-prompt-modal');
  if (modal) modal.classList.add('hidden');

  if (!keepChecked) {
    if (activeKeyModalCheckbox) {
      activeKeyModalCheckbox.checked = false;
    }
    if (activeKeyModalBoardId && currentSettings?.boards_enabled) {
      currentSettings.boards_enabled[activeKeyModalBoardId] = false;
    }
  }
  activeKeyModalBoardId = null;
  activeKeyModalCheckbox = null;
}

async function validateAndSaveApiKey() {
  if (!activeKeyModalBoardId) return;

  const boardId = activeKeyModalBoardId;
  const boardMeta = (window.allBoardsRegistryMap || {})[boardId] || { id: boardId };
  const fields = boardMeta.key_fields || [{ id: `${boardId.toUpperCase()}_API_KEY` }];

  const credentials = {};
  let hasMissing = false;

  for (const f of fields) {
    const input = document.getElementById(`input-${f.id}`);
    const val = input ? input.value.trim() : '';
    if (!val) {
      if (window.currentEnv && window.currentEnv[f.id]) {
        credentials[f.id] = window.currentEnv[f.id];
      } else {
        hasMissing = true;
      }
    } else {
      credentials[f.id] = val;
    }
  }

  const feedbackEl = document.getElementById('api-key-feedback');
  const btn = document.getElementById('btn-validate-key');
  const btnText = document.getElementById('btn-validate-text');
  const spinner = document.getElementById('api-key-spinner');

  if (hasMissing) {
    if (feedbackEl) {
      feedbackEl.className = 'p-3 rounded-md text-xs font-medium border bg-rose-500/10 text-rose-300 border-rose-500/20';
      feedbackEl.innerText = '❌ Please enter all required API credentials to test and validate.';
    }
    if (activeKeyModalCheckbox) activeKeyModalCheckbox.checked = false;
    return;
  }

  if (btn) btn.disabled = true;
  if (spinner) spinner.classList.remove('hidden');
  if (btnText) btnText.innerText = 'Testing & Validating API Key...';
  if (feedbackEl) {
    feedbackEl.className = 'p-3 rounded-md text-xs font-medium border bg-amber-500/10 text-amber-300 border-amber-500/20 flex items-center gap-2';
    feedbackEl.innerHTML = `<svg class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg> <span>Testing credentials against live endpoint...</span>`;
  }

  try {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const res = await fetcher('/api/settings/validate-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ board: boardId, credentials })
    }, { timeoutMs: 25000, retries: 0 });
    const data = await res.json();

    if (data.success) {
      window.currentEnv = window.currentEnv || {};
      for (const [k, v] of Object.entries(credentials)) {
        const s = String(v || '').trim();
        window.currentEnv[k] = /key|token|secret|password|app_id/i.test(k) && s.length > 8
          ? `${s.slice(0, 4)}...${s.slice(-4)}`
          : (s ? '••••••••' : '');
      }

      if (feedbackEl) {
        feedbackEl.className = 'p-3 rounded-md text-xs font-medium border bg-emerald-500/10 text-emerald-300 border-emerald-500/20';
        feedbackEl.innerText = `✓ ${data.message || 'API key tested & validated successfully!'}`;
      }

      if (activeKeyModalCheckbox) activeKeyModalCheckbox.checked = true;
      const cb = document.getElementById(`board-${boardId}`);
      if (cb) cb.checked = true;

      currentSettings = currentSettings || {};
      currentSettings.boards_enabled = currentSettings.boards_enabled || {};
      currentSettings.boards_enabled[boardId] = true;

      showToast(`🔑 ${boardMeta.name || boardId} validated and activated!`);

      await renderSettingsBoards();

      setTimeout(() => {
        closeApiKeyPromptModal(true);
      }, 750);
    } else {
      if (feedbackEl) {
        feedbackEl.className = 'p-3 rounded-md text-xs font-medium border bg-rose-500/10 text-rose-300 border-rose-500/20';
        feedbackEl.innerText = `❌ Error: ${data.error || 'API validation failed. Check your credentials.'}`;
      }
      if (activeKeyModalCheckbox) activeKeyModalCheckbox.checked = false;
      if (currentSettings && currentSettings.boards_enabled) {
        currentSettings.boards_enabled[boardId] = false;
      }
    }
  } catch (err) {
    if (feedbackEl) {
      feedbackEl.className = 'p-3 rounded-md text-xs font-medium border bg-rose-500/10 text-rose-300 border-rose-500/20';
      feedbackEl.innerText = `❌ Network Error: ${err.message}`;
    }
    if (activeKeyModalCheckbox) activeKeyModalCheckbox.checked = false;
    if (currentSettings && currentSettings.boards_enabled) {
      currentSettings.boards_enabled[boardId] = false;
    }
  } finally {
    if (btn) btn.disabled = false;
    if (spinner) spinner.classList.add('hidden');
    if (btnText) btnText.innerText = 'Test & Validate API Key';
  }
}

window.isBoardKeyConfigured = isBoardKeyConfigured;
window.handleBoardCheckboxChange = handleBoardCheckboxChange;
window.openApiKeyPromptModal = openApiKeyPromptModal;
window.closeApiKeyPromptModal = closeApiKeyPromptModal;
window.validateAndSaveApiKey = validateAndSaveApiKey;

async function renderSettingsBoards() {
  const container = document.getElementById('boards-toggles');
  if (!container) return;
  const scopeEl = document.getElementById('cfg-scope');
  const scope = (scopeEl ? scopeEl.value : 'AUTO');
  const filterBadge = document.getElementById('boards-filter-badge');

  try {
    const url = showAllBoardsState ? '/api/settings/boards?country=GLOBAL' : `/api/settings/boards?country=${encodeURIComponent(scope)}`;
    const res = await fetch(url);
    const data = await res.json();
    if (!data.success) return;

    window.allBoardsRegistryMap = window.allBoardsRegistryMap || {};
    if (data.all_boards) {
      data.all_boards.forEach(b => { window.allBoardsRegistryMap[b.id] = b; });
    }
    if (data.boards) {
      data.boards.forEach(b => { window.allBoardsRegistryMap[b.id] = b; });
    }

    if (filterBadge) {
      filterBadge.innerText = showAllBoardsState
        ? 'Displaying all 18+ worldwide sources'
        : `Showing verified sources for: ${scope}`;
    }

    const boards = showAllBoardsState ? data.all_boards : data.boards;
    const currentEnabled = currentSettings?.boards_enabled || {};

    container.innerHTML = boards.map(b => {
      const isKeySet = isBoardKeyConfigured(b.id);
      const isChecked = b.requires_api_key
        ? (isKeySet && currentEnabled[b.id] === true)
        : (currentEnabled[b.id] !== false);

      const tierBadge = b.tier === 'primary'
        ? '<span class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">Market Leader</span>'
        : (b.official_gov
          ? '<span class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Gov Verified</span>'
          : (b.tier === 'tech_specialist'
            ? '<span class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">Tech Specialist</span>'
            : '<span class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">Worldwide Remote</span>'));

      const apiBadge = b.requires_api_key
        ? `<button type="button" onclick="event.preventDefault(); event.stopPropagation(); openApiKeyPromptModal('${b.id}');" class="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded ${isKeySet ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'} hover:opacity-80 transition cursor-pointer flex items-center gap-1" title="${isKeySet ? 'API Key Configured — Click to update/test' : 'API Key Required — Click to configure and validate'}">
            <span>🔑 API Required</span>
            ${isKeySet ? '<span class="text-[8px] text-emerald-400 font-bold">✓ Active</span>' : ''}
          </button>`
        : '';

      const fakeBadge = b.fake_risk
        ? `<span class="text-[9px] text-[#9AA0A6] font-mono">🛡️ ${b.fake_risk}</span>`
        : '';

      return `
        <label class="flex items-start gap-2.5 p-3 rounded-md bg-[#111317] border border-[#2B3036] hover:border-[#3D444D] cursor-pointer transition-colors group">
          <input type="checkbox" id="board-${b.id}" ${isChecked ? 'checked' : ''}
            onchange="handleBoardCheckboxChange(event, '${b.id}')"
            class="w-4 h-4 mt-0.5 rounded bg-[#1C1F24] border-[#2B3036] accent-[#D9A441] shrink-0 cursor-pointer">
          <div class="flex-1 min-w-0">
            <div class="flex items-center justify-between gap-1.5 flex-wrap">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-xs font-semibold text-[#E8E6E1] group-hover:text-[#D9A441] transition-colors">${b.name}</span>
                ${apiBadge}
              </div>
              ${tierBadge}
            </div>
            <p class="text-[10px] text-[#9AA0A6] mt-0.5 line-clamp-2">${b.description || ''}</p>
            <div class="mt-1 flex items-center gap-2">
              ${fakeBadge}
            </div>
          </div>
        </label>
      `;
    }).join('');
  } catch (err) {
    console.error('renderSettingsBoards error:', err);
  }
}

window.targetRolesList = [];
window.targetLocationsList = [];
window.canadaCitiesList = [];
window.globalCitiesList = [];
window.allGlobalCitiesDataset = [];
let activeComboboxIndex = -1;
let comboboxDebounceTimer = null;
let liveGeocodingDebounceTimer = null;
let liveGeocodingAbortController = null;
let currentLiveResults = [];
let previousCountryScope = null;

const COUNTRY_METADATA = {
  US: { name: 'United States', flag: '🇺🇸', sampleCity: 'Austin, TX' },
  CA: { name: 'Canada', flag: '🇨🇦', sampleCity: 'Toronto, ON' },
  GB: { name: 'United Kingdom', flag: '🇬🇧', sampleCity: 'London' },
  DE: { name: 'Germany', flag: '🇩🇪', sampleCity: 'Berlin' },
  AU: { name: 'Australia', flag: '🇦🇺', sampleCity: 'Sydney' },
  FR: { name: 'France', flag: '🇫🇷', sampleCity: 'Paris' },
  IN: { name: 'India', flag: '🇮🇳', sampleCity: 'Bengaluru' },
  NL: { name: 'Netherlands', flag: '🇳🇱', sampleCity: 'Amsterdam' },
  AE: { name: 'UAE & Gulf', flag: '🇦🇪', sampleCity: 'Dubai' },
  SG: { name: 'Singapore', flag: '🇸🇬', sampleCity: 'Singapore' },
  JP: { name: 'Japan', flag: '🇯🇵', sampleCity: 'Tokyo' },
  BR: { name: 'Brazil', flag: '🇧🇷', sampleCity: 'São Paulo' },
  IT: { name: 'Italy', flag: '🇮🇹', sampleCity: 'Milan' },
  PL: { name: 'Poland', flag: '🇵🇱', sampleCity: 'Warsaw' },
  ZA: { name: 'South Africa', flag: '🇿🇦', sampleCity: 'Cape Town' },
  AT: { name: 'Austria', flag: '🇦🇹', sampleCity: 'Vienna' },
  NZ: { name: 'New Zealand', flag: '🇳🇿', sampleCity: 'Auckland' },
  MX: { name: 'Mexico', flag: '🇲🇽', sampleCity: 'Mexico City' },
  US_CA: { name: 'North America (US & Canada)', flag: '🌎', sampleCity: 'New York / Toronto' },
  GLOBAL: { name: 'Worldwide / Global Remote', flag: '🌐', sampleCity: 'Remote' },
  AUTO: { name: 'Auto (Profile Detected)', flag: '🤖', sampleCity: 'Remote' }
};

function getCountryMeta(code) {
  if (!code) return null;
  return COUNTRY_METADATA[code.toUpperCase()] || { name: code, flag: getFlagEmoji(code), sampleCity: 'Capital' };
}

function updateLocationSuggestionsForCountry(scope, hubs) {
  const container = document.getElementById('settings-location-suggestions');
  if (!container) return;

  const defaultHubs = ['Remote', 'New York, NY', 'Toronto, ON', 'London, UK', 'Bengaluru, KA', 'Berlin, Germany'];
  const activeHubs = Array.isArray(hubs) && hubs.length ? hubs : defaultHubs;
  const meta = getCountryMeta(scope);
  const labelScope = meta ? `${meta.flag} ${meta.name}` : ((scope && scope !== 'ALL' && scope !== 'AUTO') ? scope : 'Global');

  container.innerHTML = `
    <span class="text-[11px] text-[#9AA0A6] font-medium">Top Hubs (${escapeHtml(labelScope)}):</span>
    ${activeHubs.slice(0, 6).map(hub => {
      const shortName = hub.split(',')[0].trim();
      return `<button type="button" onclick="addLocationTag('${escapeHtml(hub)}')" class="text-[11px] px-2 py-0.5 rounded bg-[#242830] hover:bg-[#2B3036] text-[#E8E6E1] border border-[#2B3036] hover:border-[#5FA8A0] transition-colors cursor-pointer active:scale-95">+ ${escapeHtml(shortName)}</button>`;
    }).join('')}
  `;
}

async function initGlobalCities(countryCode) {
  try {
    const scope = countryCode || (document.getElementById('cfg-scope') ? document.getElementById('cfg-scope').value : 'AUTO');
    
    // 1. Fetch full cities dataset if not already in memory
    if (!window.allGlobalCitiesDataset || window.allGlobalCitiesDataset.length === 0) {
      try {
        const fullRes = await fetch('/data/global-cities.json');
        if (fullRes.ok) {
          const fullData = await fullRes.json();
          window.rawGlobalCitiesJson = fullData;
          const flatList = [];
          if (fullData.by_country) {
            for (const [cCode, cMeta] of Object.entries(fullData.by_country)) {
              if (Array.isArray(cMeta.cities)) {
                cMeta.cities.forEach(item => {
                  flatList.push(typeof item === 'string' ? {
                    city: item.split(',')[0],
                    formatted: item,
                    country_code: cCode,
                    country_name: cMeta.name,
                    flag: cMeta.flag,
                    tier: 2
                  } : item);
                });
              }
            }
          }
          window.allGlobalCitiesDataset = flatList;
        }
      } catch (err) {
        console.warn('Could not load global cities json directly:', err);
      }
    }

    // 2. Fetch scoped city list for suggestions & hubs
    let url = `/api/settings/cities?country=${encodeURIComponent(scope || 'ALL')}`;
    let res = await fetch(url);
    let data;
    if (res.ok) {
      data = await res.json();
    } else if (window.rawGlobalCitiesJson) {
      const countryEntry = window.rawGlobalCitiesJson.by_country && window.rawGlobalCitiesJson.by_country[scope];
      data = {
        success: true,
        cities: countryEntry ? countryEntry.cities : (window.rawGlobalCitiesJson.all || []),
        popular_hubs: countryEntry ? countryEntry.popular_hubs : ["Remote", "New York, NY", "London, UK", "Toronto, ON", "Bengaluru, KA", "Berlin, Germany"]
      };
    }

    if (data && data.success) {
      window.globalCitiesList = data.cities || [];
      window.canadaCitiesList = window.globalCitiesList;
      updateLocationSuggestionsForCountry(scope, data.popular_hubs);
    }
  } catch (e) {
    console.warn('Could not load global cities:', e);
  }
}

async function initCanadaCities() {
  return initGlobalCities('CA');
}

function isLocationInCountryScope(locStr, countryScope) {
  if (!locStr || !countryScope) return false;
  const lower = locStr.toLowerCase().trim();
  if (lower.includes('remote') || lower.includes('worldwide') || lower.includes('anywhere')) return true;
  if (countryScope === 'GLOBAL' || countryScope === 'ALL' || countryScope === 'AUTO') return true;
  if (countryScope === 'US_CA') {
    return isLocationInCountryScope(locStr, 'US') || isLocationInCountryScope(locStr, 'CA');
  }
  if (Array.isArray(window.allGlobalCitiesDataset) && window.allGlobalCitiesDataset.length) {
    const match = window.allGlobalCitiesDataset.find(c =>
      c.formatted.toLowerCase() === lower || c.city.toLowerCase() === lower || lower.includes(c.city.toLowerCase())
    );
    if (match) return match.country_code === countryScope;
  }
  const COUNTRY_MATCHERS = {
    CA: () => lower.includes('canada') || /,\s*(on|bc|qc|ab|mb|sk|ns|nb|nl|pe|nt|nu|yt)\b/i.test(lower) || /\b(ontario|quebec|british columbia|alberta)\b/i.test(lower),
    US: () => lower.includes('usa') || lower.includes('united states') || /,\s*(al|ak|az|ar|ca|co|ct|de|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy|dc)\b/i.test(lower),
    GB: () => lower.includes('uk') || lower.includes('united kingdom') || lower.includes('great britain') || lower.includes('england') || lower.includes('scotland') || lower.includes('wales') || /\b(london|manchester|birmingham|leeds|edinburgh|glasgow)\b/i.test(lower),
    DE: () => lower.includes('germany') || lower.includes('deutschland') || /\b(berlin|munich|münchen|frankfurt|hamburg|cologne|köln|stuttgart)\b/i.test(lower),
    AU: () => lower.includes('australia') || /,\s*(nsw|vic|qld|wa|sa|tas|act|nt)\b/i.test(lower) || /\b(sydney|melbourne|brisbane|perth|adelaide)\b/i.test(lower),
    FR: () => lower.includes('france') || /\b(paris|lyon|marseille|toulouse|bordeaux|nantes|lille|nice)\b/i.test(lower),
    IN: () => lower.includes('india') || /\b(bengaluru|bangalore|delhi|mumbai|hyderabad|pune|chennai|noida|gurgaon)\b/i.test(lower),
    NL: () => lower.includes('netherlands') || lower.includes('nederland') || lower.includes('holland') || /\b(amsterdam|rotterdam|utrecht|the hague|den haag)\b/i.test(lower),
    AE: () => lower.includes('uae') || lower.includes('united arab emirates') || lower.includes('gulf') || /\b(dubai|abu dhabi|sharjah)\b/i.test(lower),
    SG: () => lower.includes('singapore'),
    JP: () => lower.includes('japan') || /\b(tokyo|osaka|kyoto|yokohama|nagoya|fukuoka)\b/i.test(lower),
    BR: () => lower.includes('brazil') || lower.includes('brasil') || /\b(são paulo|sao paulo|rio de janeiro|curitiba|belo horizonte)\b/i.test(lower),
    IT: () => lower.includes('italy') || lower.includes('italia') || /\b(rome|roma|milan|milano|turin|torino|florence|firenze|naples)\b/i.test(lower),
    PL: () => lower.includes('poland') || lower.includes('polska') || /\b(warsaw|warszawa|krakow|kraków|wroclaw|wrocław|gdansk)\b/i.test(lower),
    ZA: () => lower.includes('south africa') || /\b(johannesburg|cape town|durban|pretoria)\b/i.test(lower),
    AT: () => lower.includes('austria') || lower.includes('österreich') || /\b(vienna|wien|graz|linz|salzburg)\b/i.test(lower),
    NZ: () => lower.includes('new zealand') || /\b(auckland|wellington|christchurch)\b/i.test(lower),
    MX: () => lower.includes('mexico') || lower.includes('méxico') || /\b(cdmx|mexico city|guadalajara|monterrey|puebla|querétaro)\b/i.test(lower)
  };
  if (COUNTRY_MATCHERS[countryScope]) {
    return COUNTRY_MATCHERS[countryScope]();
  }
  return false;
}
window.isLocationInCountryScope = isLocationInCountryScope;

function onCountryScopeChange() {
  const scopeSelect = document.getElementById('cfg-scope');
  const locInput = document.getElementById('input-add-location');
  const countryStatus = document.getElementById('settings-country-status');
  const citiesBadge = document.getElementById('settings-cities-badge');
  const suggestionsContainer = document.getElementById('settings-location-suggestions');

  const scope = scopeSelect ? scopeSelect.value.trim() : '';
  const effectiveScope = (scope === 'AUTO' && window.detectedProfileCountry) ? window.detectedProfileCountry : scope;
  const meta = getCountryMeta(effectiveScope || scope);

  if (!scope) {
    // Disabled state until country selected
    if (locInput) {
      locInput.disabled = true;
      locInput.value = '';
      locInput.placeholder = 'Select a country above to enable city search...';
    }
    if (countryStatus) {
      countryStatus.innerText = 'Select country first';
      countryStatus.className = 'text-[10px] text-[#D9A441] font-mono';
    }
    if (citiesBadge) {
      citiesBadge.innerText = 'Waiting for country selection';
      citiesBadge.className = 'text-[10px] text-[#9AA0A6] font-mono';
    }
    if (suggestionsContainer) suggestionsContainer.innerHTML = '';
    closeComboboxDropdown();
    previousCountryScope = scope;
    return;
  }

  // Reset previously selected cities if country changed to avoid lingering out-of-scope locations
  if (previousCountryScope !== null && previousCountryScope !== scope && Array.isArray(window.targetLocationsList) && window.targetLocationsList.length > 0) {
    const targetCheckScope = (effectiveScope && effectiveScope !== 'AUTO') ? effectiveScope : scope;
    if (targetCheckScope && targetCheckScope !== 'GLOBAL' && targetCheckScope !== 'AUTO') {
      const keptLocations = window.targetLocationsList.filter(loc => isLocationInCountryScope(loc, targetCheckScope));
      if (keptLocations.length !== window.targetLocationsList.length) {
        const removedCount = window.targetLocationsList.length - keptLocations.length;
        window.targetLocationsList = keptLocations;
        renderLocationTags();
        const newCountryName = meta ? meta.name : scope;
        if (typeof showToast === 'function') {
          showToast(`Target country changed to ${newCountryName}. ${removedCount} previous cities cleared — please select cities in ${newCountryName}.`, 'warning');
        }
      }
    }
  }
  previousCountryScope = scope;

  // Country selected: Enable city input and restrict scope
  if (locInput) {
    locInput.disabled = false;
    locInput.placeholder = `Search cities in ${meta ? meta.name : (effectiveScope || scope)} (e.g. ${meta ? meta.sampleCity : 'Remote'})...`;
  }

  // Count available cities in selected country
  let availableCount = 0;
  if (Array.isArray(window.allGlobalCitiesDataset)) {
    if (effectiveScope === 'GLOBAL' || (effectiveScope === 'AUTO' && !window.detectedProfileCountry)) {
      availableCount = window.allGlobalCitiesDataset.length;
    } else if (effectiveScope === 'US_CA') {
      availableCount = window.allGlobalCitiesDataset.filter(c => c.country_code === 'US' || c.country_code === 'CA').length;
    } else {
      availableCount = window.allGlobalCitiesDataset.filter(c => c.country_code === effectiveScope).length;
    }
  }

  if (countryStatus && meta) {
    if (scope === 'AUTO' && window.detectedProfileCountry) {
      countryStatus.innerHTML = `<span class="text-emerald-400 font-semibold">✓ 🤖 Auto (${escapeHtml(meta.flag)} ${escapeHtml(meta.name)})</span>`;
    } else {
      countryStatus.innerHTML = `<span class="text-emerald-400 font-semibold">✓ ${escapeHtml(meta.flag)} ${escapeHtml(meta.name)}</span>`;
    }
  }
  if (citiesBadge && meta) {
    citiesBadge.innerText = `${meta.flag} ${availableCount} Cities Available`;
    citiesBadge.className = 'text-[10px] text-[#5FA8A0] font-mono font-medium';
  }

  initGlobalCities(effectiveScope || scope);

  if (typeof renderSettingsBoards === 'function') {
    renderSettingsBoards();
  }

  if (typeof triggerSettingsAutoSave === 'function') {
    triggerSettingsAutoSave();
  }
}
window.onCountryScopeChange = onCountryScopeChange;

// Google Maps-Grade Hybrid Combobox with Live Edge Geocoding & Custom Fallback
function filterAndRenderLocationSuggestions(query, liveResults = null, isSearchingLive = false) {
  const dropdown = document.getElementById('location-combobox-dropdown');
  const input = document.getElementById('input-add-location');
  if (!dropdown || !input || input.disabled) return;

  const rawQuery = (query || '').trim();
  const trimmed = rawQuery.toLowerCase();
  const scopeSelect = document.getElementById('cfg-scope');
  const scope = (scopeSelect ? scopeSelect.value.trim() : '').toUpperCase();

  if (!scope) {
    dropdown.innerHTML = `
      <div class="combobox-header text-amber-400">Step 1 Required</div>
      <div class="p-3 text-xs text-[#9AA0A6]">Please select a target country above before choosing cities.</div>
    `;
    dropdown.classList.remove('hidden');
    input.setAttribute('aria-expanded', 'true');
    return;
  }

  const meta = getCountryMeta(scope);
  const countryName = meta ? meta.name : scope;
  const flag = meta ? meta.flag : '📍';

  let results = [];

  // Scoped presets for the selected country
  if (scope === 'GLOBAL') {
    results.push(
      { formatted: 'Remote / Anywhere (Worldwide)', flag: '🌐', country_code: 'GLOBAL', tierLabel: 'Universal' },
      { formatted: 'Remote', flag: '🌐', country_code: 'GLOBAL', tierLabel: 'Workplace' },
      { formatted: 'Hybrid / Flexible', flag: '🏢', country_code: 'GLOBAL', tierLabel: 'Workplace' }
    );
  } else {
    results.push(
      { formatted: `Remote (${countryName})`, flag: flag, country_code: scope, tierLabel: 'Country Remote' },
      { formatted: `Hybrid (${countryName})`, flag: '🏢', country_code: scope, tierLabel: 'Flexible' }
    );
  }

  if (trimmed) {
    results = results.filter(p => p.formatted.toLowerCase().includes(trimmed));
  }

  // Tier 1 (Instant 0ms): Local major cities dataset
  if (Array.isArray(window.allGlobalCitiesDataset) && window.allGlobalCitiesDataset.length > 0) {
    const scopedPool = window.allGlobalCitiesDataset.filter(c => {
      if (scope === 'GLOBAL' || scope === 'AUTO') return true;
      if (scope === 'US_CA') return c.country_code === 'US' || c.country_code === 'CA';
      return c.country_code === scope;
    });

    const scored = [];
    for (const c of scopedPool) {
      const fmt = (c.formatted || c.city || '').toLowerCase();
      const city = (c.city || '').toLowerCase();
      const region = (c.region || '').toLowerCase();

      let matchScore = 0;
      if (city === trimmed) matchScore = 100;
      else if (city.startsWith(trimmed)) matchScore = 80;
      else if (fmt.startsWith(trimmed)) matchScore = 70;
      else if (fmt.includes(trimmed)) matchScore = 50;
      else if (region === trimmed) matchScore = 40;

      if (matchScore > 0 || !trimmed) {
        scored.push({ city: c, score: matchScore });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    const topCities = scored.slice(0, trimmed ? 10 : 8).map(s => s.city);
    results.push(...topCities);
  }

  // Tier 2: Merge live geocoding results if available
  const activeLiveList = Array.isArray(liveResults) ? liveResults : currentLiveResults;
  if (Array.isArray(activeLiveList) && activeLiveList.length > 0) {
    for (const item of activeLiveList) {
      if (!results.some(r => (r.city || '').toLowerCase() === (item.city || '').toLowerCase() && (r.region || '').toLowerCase() === (item.region || '').toLowerCase())) {
        results.push(item);
      }
    }
  }

  // Deduplicate results
  const seen = new Set();
  results = results.filter(item => {
    const key = (item.formatted || item.city || '').toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Tier 3: Guaranteed custom fallback if user typed something
  if (trimmed.length > 0) {
    const hasExactCity = results.some(r => (r.city || '').toLowerCase() === trimmed);
    if (!hasExactCity) {
      results.push({
        city: rawQuery,
        formatted: `${rawQuery}, ${countryName}`,
        country_code: scope,
        isCustomAdd: true
      });
    }
  }

  if (results.length === 0) {
    dropdown.classList.add('hidden');
    input.setAttribute('aria-expanded', 'false');
    activeComboboxIndex = -1;
    return;
  }

  // Build header with live status indication
  const liveIndicator = isSearchingLive
    ? `<span class="text-[9px] text-[#5FA8A0] font-mono animate-pulse">🌐 searching live cities...</span>`
    : `<span class="font-mono text-[9px] lowercase text-[#D9A441]">↑↓ arrows · enter to select</span>`;

  let html = `<div class="combobox-header flex items-center justify-between">
    <span>${trimmed ? `Cities in ${escapeHtml(countryName)}` : `Top Cities & Presets (${escapeHtml(countryName)})`}</span>
    ${liveIndicator}
  </div>`;

  results.forEach((item, idx) => {
    if (item.isCustomAdd) {
      html += `
        <div class="combobox-item add-custom-option" data-index="${idx}" onclick="selectComboboxLocation('${escapeHtml(item.formatted)}', '${escapeHtml(item.country_code)}')">
          <div class="flex items-center gap-2 text-[#D9A441]">
            <span class="text-sm">➕</span>
            <span class="text-xs font-semibold">Add custom location: "<b>${escapeHtml(item.city)}</b>" (${escapeHtml(countryName)})</span>
          </div>
          <span class="text-[10px] text-[#9AA0A6] font-mono">Press Enter to add</span>
        </div>
      `;
      return;
    }

    const fmt = item.formatted || item.city || '';
    const itemFlag = item.flag || (item.country_code ? getFlagEmoji(item.country_code) : flag);
    const itemCountryCode = item.country_code || scope;
    let badgeHtml = '';

    if (item.source === 'live_geocoding') {
      badgeHtml = '<span class="text-[9px] font-mono font-semibold px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-400 border border-sky-500/25">📍 Live Geocoding</span>';
    } else if (item.tier === 1) {
      badgeHtml = '<span class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">Hub</span>';
    } else if (item.tierLabel) {
      badgeHtml = `<span class="text-[9px] font-medium px-1.5 py-0.2 rounded bg-[#242830] text-[#9AA0A6]">${escapeHtml(item.tierLabel)}</span>`;
    }

    html += `
      <div class="combobox-item" data-index="${idx}" onclick="selectComboboxLocation('${escapeHtml(fmt)}', '${escapeHtml(itemCountryCode)}')">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="text-base shrink-0">${itemFlag}</span>
          <div class="truncate">
            <span class="font-medium text-xs text-[#E8E6E1]">${highlightComboboxMatch(fmt, trimmed)}</span>
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0 ml-2">
          ${itemCountryCode ? `<span class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[#242830] text-[#9AA0A6] border border-[#2B3036]">${escapeHtml(itemCountryCode)}</span>` : ''}
          ${badgeHtml}
        </div>
      </div>
    `;
  });

  dropdown.innerHTML = html;
  dropdown.classList.remove('hidden');
  input.setAttribute('aria-expanded', 'true');
  activeComboboxIndex = -1;

  // Trigger debounced live search if query >= 2 and not already rendered with live results
  if (trimmed.length >= 2 && liveResults === null) {
    triggerLiveGeocodingSearch(trimmed, scope);
  }
}

function triggerLiveGeocodingSearch(trimmedQuery, scope) {
  clearTimeout(liveGeocodingDebounceTimer);
  if (liveGeocodingAbortController) {
    liveGeocodingAbortController.abort();
  }
  liveGeocodingAbortController = new AbortController();

  liveGeocodingDebounceTimer = setTimeout(async () => {
    try {
      const input = document.getElementById('input-add-location');
      if (!input || input.value.trim().toLowerCase() !== trimmedQuery) return;

      // Update header with micro-loader
      filterAndRenderLocationSuggestions(input.value, currentLiveResults, true);

      const url = `/api/settings/cities/live-search?q=${encodeURIComponent(trimmedQuery)}&country=${encodeURIComponent(scope)}`;
      const res = await fetch(url, { signal: liveGeocodingAbortController.signal });
      if (!res.ok) return;
      const data = await res.json();

      if (input.value.trim().toLowerCase() === trimmedQuery && Array.isArray(data.cities)) {
        currentLiveResults = data.cities;
        filterAndRenderLocationSuggestions(input.value, currentLiveResults, false);
      }
    } catch (err) {
      // Abort or network failure — keep current suggestions
    }
  }, 220);
}

function getFlagEmoji(countryCode) {
  if (!countryCode || countryCode === 'GLOBAL') return '🌐';
  const codePoints = countryCode
    .toUpperCase()
    .split('')
    .map(char => 127397 + char.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

function highlightComboboxMatch(text, query) {
  if (!query) return escapeHtml(text);
  const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  return escapeHtml(text).replace(regex, '<span class="text-[#D9A441] font-semibold underline">$1</span>');
}

function selectComboboxLocation(locationString, countryCode) {
  if (locationString) {
    addLocationTag(locationString);
  }
  closeComboboxDropdown();

  // Smart country-scope alignment hint:
  if (countryCode && countryCode !== 'GLOBAL') {
    const scopeSelect = document.getElementById('cfg-scope');
    if (scopeSelect && scopeSelect.value === 'AUTO') {
      scopeSelect.value = countryCode;
      onCountryScopeChange();
    }
  }
}

function closeComboboxDropdown() {
  const dropdown = document.getElementById('location-combobox-dropdown');
  const input = document.getElementById('input-add-location');
  if (dropdown) dropdown.classList.add('hidden');
  if (input) {
    input.value = '';
    input.setAttribute('aria-expanded', 'false');
  }
  activeComboboxIndex = -1;
  currentLiveResults = [];
  clearTimeout(liveGeocodingDebounceTimer);
  if (liveGeocodingAbortController) {
    liveGeocodingAbortController.abort();
    liveGeocodingAbortController = null;
  }
}

const MAX_ROLES = 10;

function renderRoleTags() {
  const container = document.getElementById('roles-badges-list');
  const hiddenInput = document.getElementById('cfg-roles');
  const countLabel = document.getElementById('settings-roles-count-label');
  const roleCount = (window.targetRolesList || []).length;

  if (countLabel) {
    countLabel.innerText = `(${roleCount}/${MAX_ROLES})`;
    countLabel.className = roleCount >= MAX_ROLES ? 'text-amber-400 font-mono text-[10px] font-bold' : 'text-[#5FA8A0] font-mono text-[10px]';
  }

  const roleInput = document.getElementById('input-add-role');
  if (roleInput) {
    if (roleCount >= MAX_ROLES) {
      roleInput.placeholder = 'Maximum 10 roles reached';
    } else {
      roleInput.placeholder = 'e.g. Registered Nurse, Financial Analyst, Project Manager, Software Engineer...';
    }
  }

  if (hiddenInput) hiddenInput.value = (window.targetRolesList || []).join(', ');
  if (!container) return;
  container.innerHTML = (window.targetRolesList || []).map((role, idx) => `
    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#242830] text-[#D9A441] border border-[#2B3036] shadow-xs">
      <span>${escapeHtml(role)}</span>
      <button type="button" onclick="removeRoleTag(${idx})" class="text-[#9AA0A6] hover:text-rose-400 focus:outline-none cursor-pointer" title="Remove role">✕</button>
    </span>
  `).join('');
}

function addRoleTag(rawRole) {
  const role = (rawRole || '').trim().replace(/^,+|,+$/g, '');
  if (!role) return;
  if (!window.targetRolesList) window.targetRolesList = [];
  if (window.targetRolesList.length >= MAX_ROLES) {
    if (typeof showToast === 'function') {
      showToast(`Maximum ${MAX_ROLES} job roles allowed to maintain optimal search relevance.`, 'warning');
    }
    return;
  }
  if (!window.targetRolesList.some(r => r.toLowerCase() === role.toLowerCase())) {
    window.targetRolesList.push(role);
    renderRoleTags();
    if (typeof triggerSettingsAutoSave === 'function') triggerSettingsAutoSave();
  }
}

function removeRoleTag(idx) {
  if (window.targetRolesList) {
    window.targetRolesList.splice(idx, 1);
    renderRoleTags();
    if (typeof triggerSettingsAutoSave === 'function') triggerSettingsAutoSave();
  }
}

const MAX_LOCATIONS = 5;

function detectLocationFlag(locStr) {
  const lower = (locStr || '').toLowerCase();
  if (lower.includes('remote') || lower.includes('worldwide')) return '🌐';
  if (Array.isArray(window.allGlobalCitiesDataset)) {
    const match = window.allGlobalCitiesDataset.find(c =>
      c.formatted.toLowerCase() === lower || c.city.toLowerCase() === lower || lower.includes(c.city.toLowerCase())
    );
    if (match && match.flag) return match.flag;
  }
  if (lower.includes('canada') || /,\s*(on|bc|qc|ab|mb|sk|ns|nb|nl|pe|nt|nu|yt)\b/i.test(lower)) return '🇨🇦';
  if (lower.includes('usa') || lower.includes('united states') || /,\s*(al|ak|az|ar|ca|co|ct|de|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy|dc)\b/i.test(lower)) return '🇺🇸';
  if (lower.includes('uk') || lower.includes('united kingdom') || lower.includes('london')) return '🇬🇧';
  if (lower.includes('germany') || lower.includes('deutschland') || lower.includes('berlin')) return '🇩🇪';
  if (lower.includes('india') || lower.includes('bengaluru') || lower.includes('delhi')) return '🇮🇳';
  if (lower.includes('australia') || lower.includes('sydney')) return '🇦🇺';
  if (lower.includes('france') || lower.includes('paris')) return '🇫🇷';
  return '📍';
}

function renderLocationTags() {
  const container = document.getElementById('locations-badges-list');
  const hiddenInput = document.getElementById('cfg-locations');
  const countLabel = document.getElementById('settings-cities-count-label');
  const locCount = (window.targetLocationsList || []).length;

  if (countLabel) {
    countLabel.innerText = `(${locCount}/${MAX_LOCATIONS})`;
    countLabel.className = locCount >= MAX_LOCATIONS ? 'text-amber-400 font-mono text-[10px] font-bold' : 'text-[#5FA8A0] font-mono text-[10px]';
  }

  const locInput = document.getElementById('input-add-location');
  if (locInput && locCount >= MAX_LOCATIONS) {
    locInput.placeholder = 'Maximum 5 cities reached';
  }

  if (hiddenInput) hiddenInput.value = (window.targetLocationsList || []).join(', ');
  if (!container) return;
  container.innerHTML = (window.targetLocationsList || []).map((loc, idx) => {
    const flag = detectLocationFlag(loc);
    return `
      <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#242830] text-[#5FA8A0] border border-[#2B3036] shadow-xs">
        <span class="text-xs">${flag}</span>
        <span>${escapeHtml(loc)}</span>
        <button type="button" onclick="removeLocationTag(${idx})" class="text-[#9AA0A6] hover:text-rose-400 focus:outline-none cursor-pointer" title="Remove location">✕</button>
      </span>
    `;
  }).join('');
}

function addLocationTag(rawLoc) {
  const loc = (rawLoc || '').trim().replace(/^,+|,+$/g, '');
  if (!loc) return;
  if (!window.targetLocationsList) window.targetLocationsList = [];
  if (window.targetLocationsList.length >= MAX_LOCATIONS) {
    if (typeof showToast === 'function') {
      showToast(`Maximum ${MAX_LOCATIONS} cities allowed to prevent exceeding free API scoring limits.`, 'warning');
    }
    return;
  }
  if (!window.targetLocationsList.some(l => l.toLowerCase() === loc.toLowerCase())) {
    window.targetLocationsList.push(loc);
    renderLocationTags();
    if (typeof triggerSettingsAutoSave === 'function') triggerSettingsAutoSave();
  }
}

function removeLocationTag(idx) {
  if (window.targetLocationsList) {
    window.targetLocationsList.splice(idx, 1);
    renderLocationTags();
    if (typeof triggerSettingsAutoSave === 'function') triggerSettingsAutoSave();
    const locInput = document.getElementById('input-add-location');
    if (locInput && (window.targetLocationsList.length < MAX_LOCATIONS)) {
      onCountryScopeChange();
    }
  }
}

function setupTagInputListeners() {
  const roleInput = document.getElementById('input-add-role');
  if (roleInput && !roleInput.dataset.listenerAttached) {
    roleInput.dataset.listenerAttached = 'true';
    roleInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        addRoleTag(roleInput.value);
        roleInput.value = '';
      }
    });
    roleInput.addEventListener('blur', () => {
      if (roleInput.value.trim()) {
        addRoleTag(roleInput.value);
        roleInput.value = '';
      }
    });
  }

  const locInput = document.getElementById('input-add-location');
  const dropdown = document.getElementById('location-combobox-dropdown');

  if (locInput && !locInput.dataset.listenerAttached) {
    locInput.dataset.listenerAttached = 'true';

    // Focus opens top suggestions
    locInput.addEventListener('focus', () => {
      filterAndRenderLocationSuggestions(locInput.value);
    });

    // Input with debouncing
    locInput.addEventListener('input', () => {
      clearTimeout(comboboxDebounceTimer);
      comboboxDebounceTimer = setTimeout(() => {
        filterAndRenderLocationSuggestions(locInput.value);
      }, 100);
    });

    // Keyboard navigation (ArrowDown, ArrowUp, Enter, Escape)
    locInput.addEventListener('keydown', (e) => {
      const items = dropdown ? dropdown.querySelectorAll('.combobox-item') : [];
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (dropdown.classList.contains('hidden')) {
          filterAndRenderLocationSuggestions(locInput.value);
          return;
        }
        activeComboboxIndex = (activeComboboxIndex + 1) % items.length;
        items.forEach((it, i) => it.classList.toggle('combobox-item-active', i === activeComboboxIndex));
        if (items[activeComboboxIndex]) items[activeComboboxIndex].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (dropdown.classList.contains('hidden')) return;
        activeComboboxIndex = (activeComboboxIndex - 1 + items.length) % items.length;
        items.forEach((it, i) => it.classList.toggle('combobox-item-active', i === activeComboboxIndex));
        if (items[activeComboboxIndex]) items[activeComboboxIndex].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        if (!dropdown.classList.contains('hidden') && activeComboboxIndex >= 0 && items[activeComboboxIndex]) {
          items[activeComboboxIndex].click();
        } else if (locInput.value.trim()) {
          addLocationTag(locInput.value);
          closeComboboxDropdown();
        }
      } else if (e.key === 'Escape') {
        closeComboboxDropdown();
      }
    });

    // Close when clicking outside
    document.addEventListener('click', (e) => {
      const wrapper = document.getElementById('location-combobox-wrapper');
      if (wrapper && !wrapper.contains(e.target)) {
        closeComboboxDropdown();
      }
    });
  }

  // Attach auto-save triggers to settings sliders and dropdowns
  const scoreInput = document.getElementById('cfg-score');
  if (scoreInput && !scoreInput.dataset.autoSaveAttached) {
    scoreInput.dataset.autoSaveAttached = 'true';
    scoreInput.addEventListener('input', () => {
      if (typeof triggerSettingsAutoSave === 'function') triggerSettingsAutoSave();
    });
  }
  const freshInput = document.getElementById('cfg-freshness');
  if (freshInput && !freshInput.dataset.autoSaveAttached) {
    freshInput.dataset.autoSaveAttached = 'true';
    freshInput.addEventListener('change', () => {
      if (typeof triggerSettingsAutoSave === 'function') triggerSettingsAutoSave();
    });
  }
  const radiusInput = document.getElementById('cfg-radius');
  if (radiusInput && !radiusInput.dataset.autoSaveAttached) {
    radiusInput.dataset.autoSaveAttached = 'true';
    radiusInput.addEventListener('input', () => {
      if (typeof triggerSettingsAutoSave === 'function') triggerSettingsAutoSave();
    });
  }
  const worktypeInput = document.getElementById('cfg-worktype');
  if (worktypeInput && !worktypeInput.dataset.autoSaveAttached) {
    worktypeInput.dataset.autoSaveAttached = 'true';
    worktypeInput.addEventListener('change', () => {
      if (typeof triggerSettingsAutoSave === 'function') triggerSettingsAutoSave();
    });
  }
}

window.addRoleTag = addRoleTag;
window.removeRoleTag = removeRoleTag;
window.addLocationTag = addLocationTag;
window.removeLocationTag = removeLocationTag;
window.renderRoleTags = renderRoleTags;
window.renderLocationTags = renderLocationTags;
window.initGlobalCities = initGlobalCities;
window.initCanadaCities = initCanadaCities;
window.updateLocationSuggestionsForCountry = updateLocationSuggestionsForCountry;
window.onCountryScopeChange = onCountryScopeChange;
window.selectComboboxLocation = selectComboboxLocation;
window.filterAndRenderLocationSuggestions = filterAndRenderLocationSuggestions;
window.closeComboboxDropdown = closeComboboxDropdown;

function hydrateFromCachedSettings() {
  try {
    const raw = localStorage.getItem('jobryt_cached_settings');
    if (!raw) return;
    const cached = JSON.parse(raw);
    if (cached && typeof cached === 'object') {
      window.currentSettings = cached;
      currentSettings = cached;
      if (Array.isArray(cached.target_titles) && cached.target_titles.length > 0) {
        window.targetRolesList = [...cached.target_titles];
      } else if (Array.isArray(cached.target_roles) && cached.target_roles.length > 0) {
        window.targetRolesList = [...cached.target_roles];
      }
      if (Array.isArray(cached.locations) && cached.locations.length > 0) {
        window.targetLocationsList = [...cached.locations];
      } else if (Array.isArray(cached.target_locations) && cached.target_locations.length > 0) {
        window.targetLocationsList = [...cached.target_locations];
      }
    }
  } catch (_) {}
}
window.hydrateFromCachedSettings = hydrateFromCachedSettings;

async function loadSettings(preloadedSettings = null) {
  window._isLoadingSettings = true;
  try {
    if (preloadedSettings && typeof preloadedSettings === 'object') {
      currentSettings = preloadedSettings;
    } else {
      const res = await fetch('/api/settings');
      currentSettings = await res.json();
    }
    window.currentSettings = currentSettings;
    try {
      localStorage.setItem('jobryt_cached_settings', JSON.stringify(currentSettings));
    } catch (_) {}
    const cfgScore = document.getElementById('cfg-score');
    if (cfgScore) cfgScore.value = currentSettings.score_threshold || 60;
    const lblScore = document.getElementById('lbl-score');
    if (lblScore) lblScore.innerText = currentSettings.score_threshold || 60;
    const cfgFreshness = document.getElementById('cfg-freshness');
    if (cfgFreshness) cfgFreshness.value = currentSettings.freshness_hours !== undefined ? currentSettings.freshness_hours : 24;
    const cfgRadius = document.getElementById('cfg-radius');
    if (cfgRadius) cfgRadius.value = currentSettings.commute_radius_km !== undefined ? currentSettings.commute_radius_km : 50;
    const lblRadius = document.getElementById('lbl-radius');
    if (lblRadius) lblRadius.innerText = currentSettings.commute_radius_km !== undefined ? currentSettings.commute_radius_km : 50;
    const cfgScope = document.getElementById('cfg-scope');
    const cfgWorktype = document.getElementById('cfg-worktype');
    if (cfgWorktype) cfgWorktype.value = currentSettings.work_type || 'Open to All';
    if (currentSettings.notifications && typeof syncNotificationCheckboxes === 'function') {
      syncNotificationCheckboxes(currentSettings.notifications);
    }

    if (!preloadedSettings) {
      try {
        const envRes = await fetch('/api/env');
        const envData = await envRes.json();
        if (envData.success && envData.env) {
          window.currentEnv = envData.env;
        }
      } catch (_) {}
    } else if (typeof activeTab !== 'undefined' && activeTab === 'config') {
      // Non-blocking background sync of masked env map only when Settings is active
      fetch('/api/env').then(r => r.json()).then(envData => {
        if (envData && envData.success && envData.env) window.currentEnv = envData.env;
      }).catch(() => {});
    }

    setupTagInputListeners();

    // 1. Target Roles: Populate directly from search settings first (case-insensitive dedupe)
    const _dedupeList = (arr, cap) => {
      const seen = new Set();
      const out = [];
      for (const item of (Array.isArray(arr) ? arr : [])) {
        const clean = String(item || '').trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
        if (out.length >= cap) break;
      }
      return out;
    };
    if (Array.isArray(currentSettings.target_titles) && currentSettings.target_titles.length > 0) {
      window.targetRolesList = _dedupeList(currentSettings.target_titles, 10);
    } else if (Array.isArray(currentSettings.target_roles) && currentSettings.target_roles.length > 0) {
      window.targetRolesList = _dedupeList(currentSettings.target_roles, 10);
    } else {
      window.targetRolesList = [];
    }

    // 2. Target Locations: Populate directly from search settings first (case-insensitive dedupe)
    if (Array.isArray(currentSettings.locations) && currentSettings.locations.length > 0) {
      window.targetLocationsList = _dedupeList(currentSettings.locations, 5);
    } else if (Array.isArray(currentSettings.target_locations) && currentSettings.target_locations.length > 0) {
      window.targetLocationsList = _dedupeList(currentSettings.target_locations, 5);
    } else {
      window.targetLocationsList = [];
    }
    window.targetCompaniesList = Array.isArray(currentSettings.target_companies) ? [...currentSettings.target_companies] : [];
    if (typeof renderTargetCompaniesWatchlist === 'function') renderTargetCompaniesWatchlist();

    // 3. Fallback to profile ONLY on initial cold start if settings lists are completely empty
    let detectedProfileCountry = null;
    try {
      const profRes = await fetch('/api/profile');
      const profData = await profRes.json();

      if (window.targetRolesList.length === 0) {
        if (Array.isArray(profData.target_titles) && profData.target_titles.length > 0) {
          window.targetRolesList = [...profData.target_titles];
        } else if (profData.role) {
          window.targetRolesList = [profData.role];
        }
      }

      if (window.targetLocationsList.length === 0) {
        if (Array.isArray(profData.locations) && profData.locations.length > 0) {
          window.targetLocationsList = [...profData.locations];
        } else if (profData.contact?.location) {
          window.targetLocationsList = [profData.contact.location];
        }
      }

      detectedProfileCountry = profData.country_code || null;
      if (!detectedProfileCountry) {
        const locStr = [profData.contact?.location, ...(window.targetLocationsList || [])].filter(Boolean).join(' ').toLowerCase();
        if (/\b(canada|toronto|vancouver|montreal|calgary|ottawa|edmonton|ontario|quebec|alberta|british columbia|\bon\b|\bbc\b|\bab\b|\bqc\b)\b/i.test(locStr)) detectedProfileCountry = 'CA';
        else if (/\b(usa|united states|new york|california|texas|san francisco|austin|seattle|chicago|los angeles|boston|\bny\b|\btx\b|\bwa\b|\bil\b)\b/i.test(locStr)) detectedProfileCountry = 'US';
        else if (/\b(uk|united kingdom|great britain|london|manchester|birmingham|scotland|england)\b/i.test(locStr)) detectedProfileCountry = 'GB';
        else if (/\b(germany|deutschland|berlin|munich|frankfurt|hamburg)\b/i.test(locStr)) detectedProfileCountry = 'DE';
        else if (/\b(india|delhi|mumbai|bangalore|bengaluru|hyderabad|pune|chennai)\b/i.test(locStr)) detectedProfileCountry = 'IN';
        else if (/\b(australia|sydney|melbourne|brisbane|perth)\b/i.test(locStr)) detectedProfileCountry = 'AU';
      }
      window.detectedProfileCountry = detectedProfileCountry;
    } catch (_) {}

    renderRoleTags();
    renderLocationTags();

    // Populate country scope dropdown: preserve user's explicit choice
    let targetScope = currentSettings.country_scope;
    if (!targetScope || targetScope === 'AUTO') {
      if (detectedProfileCountry) targetScope = detectedProfileCountry;
      else targetScope = 'AUTO';
    }

    if (cfgScope) {
      cfgScope.value = targetScope;
      previousCountryScope = targetScope;
    }

    // Trigger onCountryScopeChange to automatically unlock city input, update badge & placeholders
    onCountryScopeChange();

    await renderSettingsBoards();
    await loadSchedulerSettings();

    // Restore active sub-menu section from URL hash or sessionStorage
    const hashSec = getSettingsSectionFromHash();
    const activeSec = hashSec || (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('activeSettingsSection')) || 'targeting';
    switchSettingsSection(activeSec, { updateHash: Boolean(hashSec) });
    window._settingsLoadedOnce = true;
    window._schedDirty = false;
    window._mainDirty = false;
    updateSettingsSaveIndicator('clean');
    updateSettingsTabBadges();
  } catch (e) {
    console.error('loadSettings error:', e);
  } finally {
    setTimeout(() => {
      window._isLoadingSettings = false;
    }, 300);
  }
}

async function runManualScanWithOverrides() {
  const targetTitles = (window.targetRolesList && window.targetRolesList.length)
    ? [...window.targetRolesList]
    : (document.getElementById('cfg-roles')?.value || '').split(',').map(s => s.trim()).filter(Boolean);
  const targetLocations = (window.targetLocationsList && window.targetLocationsList.length)
    ? [...window.targetLocationsList]
    : (document.getElementById('cfg-locations')?.value || '').split(',').map(s => s.trim()).filter(Boolean);
  const minScore = parseInt(document.getElementById('cfg-score')?.value || '60', 10);
  const freshness = parseInt(document.getElementById('cfg-freshness')?.value || '24', 10);
  const scope = document.getElementById('cfg-scope')?.value || 'AUTO';

  const modal = document.getElementById('scan-modal');
  const logs = document.getElementById('scan-logs');
  if (modal) modal.classList.remove('hidden');
  if (logs) {
    logs.innerHTML = `
      <div class="text-indigo-400">> Launching MANUAL SCAN with custom parameters...</div>
      <div class="text-slate-300">> Target Roles: ${targetTitles.join(' | ')}</div>
      <div class="text-slate-300">> Target Locations: ${targetLocations.join(' | ')}</div>
      <div class="text-slate-300">> Target Country Scope: ${scope}</div>
      <div class="text-slate-300">> Minimum Score Threshold: ${minScore}+ | Freshness: ${freshness}h</div>
    `;
  }

  try {
    const res = await fetch('/api/pipeline/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetTitles, targetLocations, countryScope: scope, minScore, freshnessHours: freshness })
    });
    const data = await res.json();
    if (data.success && logs) {
      logs.innerHTML += `
        <div class="text-emerald-400">> Query evaluated ${data.stats.totalFetched} raw listings.</div>
        <div class="text-blue-300">> Gated and evaluated ${data.stats.scoredCount} positions.</div>
        <div class="text-emerald-400 font-bold">> Success: Found ${data.stats.qualifiedCount} matching jobs!</div>
      `;
      const stepElem = document.getElementById('scan-modal-step');
      if (stepElem) stepElem.innerText = 'Manual Scan Complete!';
      await loadStatus();
      switchTab('feed');
    } else if (logs) {
      logs.innerHTML += `<div class="text-rose-400">> Error: ${escapeHtml(data.error)}</div>`;
    }
  } catch (e) {
    if (logs) logs.innerHTML += `<div class="text-rose-400">> Network error: ${escapeHtml(e.message)}</div>`;
  }
}

// Settings Auto-Save Engine & Dirty State Indicators
let settingsAutoSaveTimer = null;
let isSettingsSaving = false;
let hasPendingSettingsSave = false;

function updateSettingsSaveIndicator(status) {
  if (status === 'saved' && window._schedDirty) status = 'dirty';
  window.settingsDirtyState = (status === 'dirty' || status === 'saving') ? status : 'clean';
  const saveBtn = document.getElementById('btn-save-settings');
  if (saveBtn) saveBtn.disabled = window.settingsDirtyState !== 'dirty';
  if (typeof updateSettingsTabBadges === 'function') updateSettingsTabBadges();
  const el = document.getElementById('settings-autosave-indicator');
  if (!el) return;

  if (status === 'dirty') {
    el.className = 'text-[11px] font-mono px-2 py-0.5 rounded items-center gap-1.5 inline-flex text-[#D9A441] bg-[#D9A441]/10 border border-[#D9A441]/20';
    el.innerHTML = '<span class="inline-block w-1.5 h-1.5 rounded-full bg-[#D9A441] animate-pulse"></span> Unsaved changes';
  } else if (status === 'saving') {
    el.className = 'text-[11px] font-mono px-2 py-0.5 rounded items-center gap-1.5 inline-flex text-[#D9A441] bg-[#D9A441]/10 border border-[#D9A441]/25';
    el.innerHTML = '<span class="inline-block animate-spin">⟳</span> Saving...';
  } else if (status === 'saved') {
    el.className = 'text-[11px] font-mono px-2 py-0.5 rounded items-center gap-1.5 inline-flex text-[#34D399] bg-[#34D399]/10 border border-[#34D399]/20 transition-opacity duration-1000';
    el.innerHTML = '<span>✓</span> Saved';
    clearTimeout(window._settingsSavedFadeTimer);
    window._settingsSavedFadeTimer = setTimeout(() => {
      if (el && el.innerText.includes('Saved')) {
        el.className = 'hidden text-[11px] font-mono px-2 py-0.5 rounded items-center gap-1.5 transition-all';
      }
    }, 3000);
  } else {
    el.className = 'hidden text-[11px] font-mono px-2 py-0.5 rounded items-center gap-1.5 transition-all';
  }
}

async function executeSettingsAutoSave() {
  if (window._isLoadingSettings) return;
  if (isSettingsSaving) {
    hasPendingSettingsSave = true;
    return;
  }
  isSettingsSaving = true;
  updateSettingsSaveIndicator('saving');

  try {
    const minScore = parseInt(document.getElementById('cfg-score')?.value || '60', 10);
    const freshness = parseInt(document.getElementById('cfg-freshness')?.value || '24', 10);
    const radius = parseInt(document.getElementById('cfg-radius')?.value || '50', 10);
    const scope = document.getElementById('cfg-scope')?.value || 'AUTO';
    const worktype = document.getElementById('cfg-worktype')?.value || 'Open to All';

    const boards = { ...(currentSettings?.boards_enabled || {}) };
    const boardInputs = document.querySelectorAll('#boards-toggles input[type="checkbox"]');
    boardInputs.forEach(input => {
      const boardKey = input.id.replace(/^board-/, '');
      boards[boardKey] = input.checked;
    });

    const payload = {
      score_threshold: minScore,
      freshness_hours: freshness,
      commute_radius_km: isNaN(radius) ? 50 : radius,
      country_scope: scope,
      work_type: worktype,
      boards_enabled: boards,
      target_titles: window.targetRolesList || [],
      target_roles: window.targetRolesList || [],
      locations: window.targetLocationsList || [],
      target_locations: window.targetLocationsList || []
    };

    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success && data.settings) {
      currentSettings = data.settings;
      updateSettingsSaveIndicator('saved');
      if (typeof window.refreshReadinessNow === 'function') {
        window.refreshReadinessNow();
      }
    } else {
      updateSettingsSaveIndicator('dirty');
    }
  } catch (err) {
    console.warn('Settings auto-save error:', err);
    updateSettingsSaveIndicator('dirty');
  } finally {
    isSettingsSaving = false;
    if (hasPendingSettingsSave) {
      hasPendingSettingsSave = false;
      executeSettingsAutoSave();
    }
  }
}

function triggerSettingsAutoSave(delay = 1500) {
  if (window._isLoadingSettings) return;
  clearTimeout(settingsAutoSaveTimer);
  window._mainDirty = true;
  updateSettingsSaveIndicator('dirty');
  settingsAutoSaveTimer = setTimeout(() => {
    executeSettingsAutoSave();
  }, delay);
}

// Flush pending settings on beforeunload
window.addEventListener('beforeunload', (e) => {
  if (window.settingsDirtyState === 'dirty' || window.settingsDirtyState === 'saving') {
    e.preventDefault();
    e.returnValue = '';
  }
  if (isSettingsSaving || settingsAutoSaveTimer) {
    try {
      const minScore = parseInt(document.getElementById('cfg-score')?.value || '60', 10);
      const freshness = parseInt(document.getElementById('cfg-freshness')?.value || '24', 10);
      const radius = parseInt(document.getElementById('cfg-radius')?.value || '50', 10);
      const scope = document.getElementById('cfg-scope')?.value || 'AUTO';
      const worktype = document.getElementById('cfg-worktype')?.value || 'Open to All';
      const boards = { ...(currentSettings?.boards_enabled || {}) };
      const boardInputs = document.querySelectorAll('#boards-toggles input[type="checkbox"]');
      boardInputs.forEach(input => {
        const boardKey = input.id.replace(/^board-/, '');
        boards[boardKey] = input.checked;
      });
      const payload = {
        score_threshold: minScore,
        freshness_hours: freshness,
        commute_radius_km: isNaN(radius) ? 50 : radius,
        country_scope: scope,
        work_type: worktype,
        boards_enabled: boards,
        target_titles: window.targetRolesList || [],
        target_roles: window.targetRolesList || [],
        locations: window.targetLocationsList || [],
        target_locations: window.targetLocationsList || []
      };
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      navigator.sendBeacon('/api/settings', blob);
    } catch (_) {}
  }
});

async function saveAllSettings() {
  clearTimeout(settingsAutoSaveTimer);
  if (typeof validateFormFields === 'function') {
    const isValid = validateFormFields([
      {
        field: 'input-add-role',
        container: '#roles-tags-container',
        type: 'list_min',
        min: 1,
        getValue: () => window.targetRolesList || [],
        message: 'Please specify at least 1 target job title.'
      },
      {
        field: 'cfg-scope',
        type: 'required',
        message: 'Please select a target country scope.'
      },
      {
        field: 'input-add-location',
        container: '#locations-tags-container',
        type: 'list_min',
        min: 1,
        getValue: () => window.targetLocationsList || [],
        message: 'Please add at least 1 target city or location.'
      }
    ]);
    if (!isValid) {
      showToast('Please complete the required settings fields.', 'error');
      return;
    }
  }

  const minScore = parseInt(document.getElementById('cfg-score')?.value || '60', 10);
  const freshness = parseInt(document.getElementById('cfg-freshness')?.value || '24', 10);
  const radius = parseInt(document.getElementById('cfg-radius')?.value || '50', 10);
  const scope = document.getElementById('cfg-scope')?.value || 'AUTO';
  const worktype = document.getElementById('cfg-worktype')?.value || 'Open to All';

  const boards = { ...(currentSettings?.boards_enabled || {}) };
  const boardInputs = document.querySelectorAll('#boards-toggles input[type="checkbox"]');
  boardInputs.forEach(input => {
    const boardKey = input.id.replace(/^board-/, '');
    boards[boardKey] = input.checked;
  });

  try {
    updateSettingsSaveIndicator('saving');
    const payload = {
      score_threshold: minScore,
      freshness_hours: freshness,
      commute_radius_km: isNaN(radius) ? 50 : radius,
      country_scope: scope,
      work_type: worktype,
      boards_enabled: boards,
      target_titles: window.targetRolesList || [],
      target_roles: window.targetRolesList || [],
      locations: window.targetLocationsList || [],
      target_locations: window.targetLocationsList || []
    };
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success && data.settings) {
      currentSettings = data.settings;
      window._mainDirty = false;
      if (window._schedDirty) {
        await saveSchedulerSettings();
      }
      updateSettingsSaveIndicator('saved');
    } else {
      updateSettingsSaveIndicator('dirty');
    }
    showToast('✅ Preferences & settings saved successfully!');
    await loadStatus();
  } catch (e) {
    updateSettingsSaveIndicator('dirty');
    showToast('Could not save settings: ' + e.message, 'error');
  }
}

window.triggerSettingsAutoSave = triggerSettingsAutoSave;
window.executeSettingsAutoSave = executeSettingsAutoSave;
window.updateSettingsSaveIndicator = updateSettingsSaveIndicator;

// Recruiter search & outreach UI is owned exclusively by public/js/recruiters.js

async function loadTelegramStatus() {
  try {
    const res = await fetch('/api/telegram/status');
    if (!res.ok) return;
    const cType = res.headers.get('content-type') || '';
    if (!cType.includes('application/json')) return;
    const data = await res.json();
    if (data.bot) {
      const userElem = document.getElementById('tg-info-username');
      if (userElem) userElem.innerText = `@${data.bot.username}`;
      const headerMetric = document.getElementById('metric-telegram');
      if (headerMetric) headerMetric.innerText = `@${data.bot.username}`;
    }
    if (data.targetChatId) {
      const chatElem = document.getElementById('tg-info-chat');
      if (chatElem) chatElem.innerText = data.targetChatId;
      const customChatDisplay = document.getElementById('tg-custom-chat-display');
      if (customChatDisplay) customChatDisplay.innerText = `Recipient: Chat ${data.targetChatId}`;
    }
    const badge = document.getElementById('tg-bridge-badge');
    const pidElem = document.getElementById('tg-info-pid');
    const tabBadge = document.getElementById('tab-tg-status');
    const sideBadge = document.getElementById('side-tg-status');
    const tabDot = document.getElementById('tab-tg-status-dot');

    if (data.bridge?.running) {
      if (badge) {
        badge.className = 'px-2.5 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5 font-mono';
        badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span> Bridge Active';
      }
      if (pidElem) pidElem.innerText = `PID: ${data.bridge.pid}`;
      if (tabBadge) {
        tabBadge.innerText = 'Active';
        tabBadge.className = 'text-emerald-400 font-mono';
      }
      if (sideBadge) {
        sideBadge.innerText = 'Active';
        sideBadge.className = 'text-[10px] font-mono text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10';
      }
      if (tabDot) {
        tabDot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-400';
      }
    } else {
      if (badge) {
        badge.className = 'px-2.5 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1.5 font-mono';
        badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-amber-400"></span> Bridge Standby';
      }
      if (pidElem) pidElem.innerText = 'Offline';
      if (tabBadge) {
        tabBadge.innerText = 'Standby';
        tabBadge.className = 'text-amber-400 font-mono';
      }
      if (sideBadge) {
        sideBadge.innerText = 'Standby';
        sideBadge.className = 'text-[10px] font-mono text-amber-400 font-semibold px-1.5 py-0.5 rounded bg-amber-500/10';
      }
      if (tabDot) {
        tabDot.className = 'w-1.5 h-1.5 rounded-full bg-amber-400';
      }
    }
  } catch (err) {
    console.error('loadTelegramStatus error:', err);
  }
}

async function sendTelegramTestPing() {
  const btn1 = document.getElementById('btn-tg-ping');
  const btn2 = document.getElementById('btn-tg-custom-ping');
  const customMsg = document.getElementById('tg-custom-msg')?.value.trim();
  const resBox = document.getElementById('tg-ping-result');

  const setButtonsLoading = (loading) => {
    if (btn1) {
      btn1.disabled = loading;
      btn1.innerHTML = loading
        ? `<svg class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg> Dispatching...`
        : `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg> <span>Send Test Ping</span>`;
    }
    if (btn2) {
      btn2.disabled = loading;
      btn2.innerHTML = loading
        ? `<svg class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg> Dispatching...`
        : `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/></svg> <span>Send Ping Now</span>`;
    }
  };

  setButtonsLoading(true);

  try {
    const payload = {};
    if (customMsg) payload.message = customMsg;
    const res = await fetch('/api/telegram/test-ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      showToast(`Telegram message delivered to @${data.bot?.username || 'bot'} (Chat ${data.targetChatId})!`);
      if (resBox) {
        resBox.classList.remove('hidden');
        resBox.className = 'p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs flex items-center gap-2';
        resBox.innerHTML = `<span>✓ Sent successfully! Check your Telegram app for the instant alert.</span>`;
      }
    } else {
      showToast(`⚠️ Telegram error: ${data.error}`, 'error');
      if (resBox) {
        resBox.classList.remove('hidden');
        resBox.className = 'p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs';
        resBox.innerHTML = `<span>Failed: ${escapeHtml(data.error)}</span>`;
      }
    }
  } catch (err) {
    showToast(`⚠️ Connection error: ${err.message}`, 'error');
  } finally {
    setButtonsLoading(false);
  }
}

async function restartTelegramBridge() {
  const btn = document.getElementById('btn-tg-restart');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<svg class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg> Restarting...`;
  }
  try {
    await fetch('/api/telegram/bridge/stop', { method: 'POST' });
    await new Promise(r => setTimeout(r, 1000));
    await fetch('/api/telegram/bridge/start', { method: 'POST' });
    await new Promise(r => setTimeout(r, 1500));
    await loadTelegramStatus();
    showToast('🔄 Telegram Bridge restarted successfully!');
  } catch (err) {
    showToast(`Restart failed: ${err.message}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg> <span>Restart Bridge</span>`;
    }
  }
}

// ── Settings Sub-Menu Tabs Navigation (Segmented Pill Rail) ─────────────────
const SETTINGS_SECTION_SLUGS = {
  targeting: 'job-location',
  boards: 'job-boards',
  automation: 'schedule',
  ai: 'ai-connection',
  hygiene: 'reset'
};
const SETTINGS_SECTIONS = Object.keys(SETTINGS_SECTION_SLUGS);

function getSettingsSectionFromHash() {
  const hash = (window.location.hash || '').toLowerCase();
  const m = /^#settings\/([a-z0-9_-]+)$/.exec(hash);
  if (!m) return null;
  const slug = m[1].replace(/_/g, '-');
  if (slug === 'what-where' || slug === 'job-location' || slug === 'targeting') return 'targeting';
  if (slug === 'job-boards' || slug === 'boards') return 'boards';
  if (slug === 'schedule' || slug === 'automation') return 'automation';
  if (slug === 'ai-connection' || slug === 'ai') return 'ai';
  if (slug === 'reset' || slug === 'clean-slate' || slug === 'hygiene') return 'hygiene';
  const found = SETTINGS_SECTIONS.find(id => SETTINGS_SECTION_SLUGS[id] === slug);
  return found || null;
}

function switchSettingsSection(sectionId, opts = {}) {
  if (!SETTINGS_SECTIONS.includes(sectionId)) sectionId = 'targeting';
  const { focus = false, updateHash = true } = opts;

  SETTINGS_SECTIONS.forEach(sec => {
    const el = document.getElementById(`settings-sec-${sec}`);
    const tabBtn = document.getElementById(`tab-btn-${sec}`);
    const isActive = sec === sectionId;
    if (el) el.classList.toggle('hidden', !isActive);
    if (tabBtn) {
      tabBtn.classList.toggle('active', isActive);
      tabBtn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      tabBtn.setAttribute('tabindex', isActive ? '0' : '-1');
    }
  });

  const activeBtn = document.getElementById(`tab-btn-${sectionId}`);
  if (activeBtn) {
    try { activeBtn.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (_) {}
    if (focus) activeBtn.focus();
  }

  try {
    sessionStorage.setItem('activeSettingsSection', sectionId);
  } catch (_) {}

  if (updateHash && window.history && window.history.replaceState) {
    const hash = '#settings/' + SETTINGS_SECTION_SLUGS[sectionId];
    if (window.location.hash !== hash) {
      window.history.replaceState(null, '', hash);
    }
  }

  if (sectionId === 'llm' || sectionId === 'ai-connection') {
    if (typeof loadGeminiKeyPool === 'function') loadGeminiKeyPool();
    if (typeof loadGeminiModelsWaterfall === 'function') loadGeminiModelsWaterfall();
  }
}

function navigateToSettingsSubmenu(sectionId) {
  if (typeof selectNavTab === 'function') {
    selectNavTab('config');
  }
  setTimeout(() => {
    switchSettingsSection(sectionId, { focus: true });
  }, 50);
  if (typeof closeAllDropdowns === 'function') {
    closeAllDropdowns();
  }
  if (typeof closeMobileDrawer === 'function') {
    closeMobileDrawer();
  }
}

window.switchSettingsSection = switchSettingsSection;
window.navigateToSettingsSubmenu = navigateToSettingsSubmenu;
window.getSettingsSectionFromHash = getSettingsSectionFromHash;

// Arrow-key / Home / End navigation for the segmented pill rail tab list
document.addEventListener('keydown', (e) => {
  const nav = e.target && e.target.closest ? e.target.closest('#settings-subtabs-nav') : null;
  if (!nav) return;
  const tabs = SETTINGS_SECTIONS;
  const current = tabs.findIndex(id => document.getElementById(`tab-btn-${id}`) === document.activeElement);
  if (current < 0) return;
  let next = null;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (current + 1) % tabs.length;
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (current - 1 + tabs.length) % tabs.length;
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = tabs.length - 1;
  if (next === null) return;
  e.preventDefault();
  switchSettingsSection(tabs[next], { focus: true });
});

// Deep linking hash listener
window.addEventListener('hashchange', () => {
  const sec = getSettingsSectionFromHash();
  if (sec) switchSettingsSection(sec, { updateHash: false });
});

// Any change inside the Schedule tab marks the schedule as dirty
function markSchedulerDirty() {
  if (window._isLoadingSettings) return;
  window._schedDirty = true;
  updateSettingsSaveIndicator('dirty');
}
window.markSchedulerDirty = markSchedulerDirty;
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t && t.closest && t.closest('#settings-sec-automation') && t.id !== 'btn-save-scheduler') {
    markSchedulerDirty();
  }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t && t.id === 'sched-cron-input') markSchedulerDirty();
});

// Status badges on tabs + "setup incomplete" banner
function hasConnectedAiKey() {
  if (window._llmKeyConnected) return true;
  try {
    const localKey = localStorage.getItem('jobryt_llm_api_key');
    if (localKey && localKey.trim() !== '') return true;
  } catch (_) {}
  if (window.currentStatus && window.currentStatus.llm && window.currentStatus.llm.hasKey) return true;
  if (window.currentSettings && window.currentSettings.api_keys && (window.currentSettings.api_keys.llm?.hasKey || window.currentSettings.api_keys.llm?.key || window.currentSettings.api_keys.gemini || (Array.isArray(window.currentSettings.api_keys.gemini_keys) && window.currentSettings.api_keys.gemini_keys.length > 0))) {
    return true;
  }
  const env = window.currentEnv || {};
  const aiKeys = [
    'GEMINI_API_KEY',
    'GOOGLE_API_KEY',
    'OPENAI_API_KEY',
    'ANTHROPIC_API_KEY',
    'DEEPSEEK_API_KEY',
    'GROQ_API_KEY',
    'OPENROUTER_API_KEY'
  ];
  if (aiKeys.some(k => Boolean(env[k]))) return true;
  const modelElem = document.getElementById('metric-model');
  if (modelElem && modelElem.innerText) {
    const t = modelElem.innerText.trim();
    if (t !== '' && t !== '-' && t !== '—' && t !== 'Loading...' && t !== 'Not Configured') {
      return true;
    }
  }
  return false;
}
window.hasConnectedAiKey = hasConnectedAiKey;

function updateSettingsTabBadges() {
  const globalBanner = document.getElementById('global-setup-banner');
  const banner = document.getElementById('settings-setup-banner');

  // Guard against cold-boot FOUC (suppress banner ONLY during active bootstrap if data not yet in memory)
  if (window._bootstrapComplete === false) {
    const hasData = Boolean(
      (window.currentSettings && Object.keys(window.currentSettings).length > 0) ||
      (window.targetRolesList && window.targetRolesList.length > 0)
    );
    if (!hasData) {
      if (globalBanner && globalBanner.classList) {
        if (typeof globalBanner.classList.add === 'function') globalBanner.classList.add('hidden');
        else if (typeof globalBanner.classList.toggle === 'function') globalBanner.classList.toggle('hidden', true);
      }
      if (banner && banner.classList) {
        if (typeof banner.classList.add === 'function') banner.classList.add('hidden');
        else if (typeof banner.classList.toggle === 'function') banner.classList.toggle('hidden', true);
      }
      return;
    }
  }

  const boardsBadge = document.getElementById('tab-badge-boards');
  if (boardsBadge) {
    const boxes = document.querySelectorAll('#boards-toggles input[type="checkbox"]');
    let count = 0;
    if (boxes.length) {
      boxes.forEach(b => { if (b.checked) count++; });
    } else if (currentSettings && currentSettings.boards_enabled) {
      count = Object.values(currentSettings.boards_enabled).filter(Boolean).length;
    }
    boardsBadge.textContent = boxes.length || (currentSettings && currentSettings.boards_enabled) ? String(count) : '';
    boardsBadge.title = count + ' job boards turned on';
  }

  const schedBadge = document.getElementById('tab-badge-automation');
  if (schedBadge) {
    const toggle = document.getElementById('sched-enabled');
    if (toggle) {
      const n = Array.isArray(currentCustomTimes) ? currentCustomTimes.length : 0;
      schedBadge.textContent = toggle.checked && n > 0 ? `${n}×/day` : 'Off';
    }
  }

  const connected = hasConnectedAiKey();
  const navSettingsDot = document.getElementById('tab-tg-status-dot');
  if (navSettingsDot) {
    navSettingsDot.className = connected
      ? 'w-1.5 h-1.5 rounded-full bg-emerald-400'
      : 'w-1.5 h-1.5 rounded-full bg-amber-400';
    navSettingsDot.title = connected ? 'AI engine connected' : 'Setup needed: connect AI key';
  }
  const aiBadge = document.getElementById('tab-badge-ai');
  if (aiBadge) {
    aiBadge.classList.toggle('is-warn', !connected);
    aiBadge.title = connected ? '' : 'AI key not connected';
    aiBadge.setAttribute('aria-label', connected ? '' : 'AI key not connected');
  }

  const llmStatusBadge = document.getElementById('llm-active-status-badge');
  if (llmStatusBadge) {
    if (connected) {
      llmStatusBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/25';
      const provider = (window.currentSettings?.llm_provider || window.currentStatus?.llm?.provider || 'AI').toUpperCase();
      llmStatusBadge.textContent = `● ${provider} Connected`;
    } else {
      llmStatusBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-amber-500/10 text-amber-400 border border-amber-500/25';
      llmStatusBadge.innerHTML = `○ Not Connected`;
    }
  }

  function getMissingSetupRequirements() {
    const roles = (window.targetRolesList && window.targetRolesList.length)
      ? window.targetRolesList
      : (window.currentSettings?.target_roles || window.currentProfile?.target_titles || []);
    const locs = (window.targetLocationsList && window.targetLocationsList.length)
      ? window.targetLocationsList
      : (window.currentSettings?.target_locations || window.currentProfile?.locations || []);
    const scopeEl = document.getElementById('cfg-scope');
    const scope = (scopeEl && scopeEl.value !== undefined ? scopeEl.value : null)
      || (window.currentSettings && window.currentSettings.country_scope);
    const connected = hasConnectedAiKey();

    const missing = [];
    if (!roles || !roles.length) missing.push('job titles');
    if (!locs || !locs.length) missing.push('target locations');
    if (!scope) missing.push('country scope');
    if (!connected) missing.push('AI API key');
    return missing;
  }
  window.getMissingSetupRequirements = getMissingSetupRequirements;

  function isSetupIncomplete() {
    return getMissingSetupRequirements().length > 0;
  }
  window.isSetupIncomplete = isSetupIncomplete;

  const missingItems = getMissingSetupRequirements();
  const incomplete = missingItems.length > 0;
  const missingText = document.getElementById('global-setup-missing-text');
  const wizardBtn = document.getElementById('btn-setup-wizard');
  const freshStartBanner = document.getElementById('fresh-start-banner');

  // Toggle global setup banner across all pages/tabs with single authoritative readiness stepper
  if (globalBanner) {
    if (window.currentStatus && window.currentStatus.readiness && typeof window.renderAppJourneyStepper === 'function') {
      window.renderAppJourneyStepper(window.currentStatus.readiness);
    } else {
      globalBanner.classList.toggle('hidden', !incomplete);
      if (missingText && incomplete) {
        missingText.textContent = `Finish setup to start getting matches. Missing: ${missingItems.join(', ')}.`;
      }
    }
  }

  // Prevent duplicate banners on Opportunities page: hide fresh-start banner when global setup banner is active
  if (freshStartBanner && incomplete) {
    freshStartBanner.classList.add('hidden');
  }

  // Settings tab banner handling (kept hidden to ensure single banner rule across app)
  if (banner && banner.classList) {
    if (typeof banner.classList.add === 'function') banner.classList.add('hidden');
    else if (typeof banner.classList.toggle === 'function') banner.classList.toggle('hidden', true);
    if (wizardBtn && wizardBtn.classList) wizardBtn.classList.toggle('hidden', incomplete);
  }
}
window.updateSettingsTabBadges = updateSettingsTabBadges;
document.addEventListener('change', (e) => {
  if (e.target && e.target.closest && e.target.closest('#boards-toggles')) updateSettingsTabBadges();
});

// Reset sub-menu helpers
function openSettingsResetModal() {
  switchSettingsSection('hygiene', { focus: true });
}
function closeSettingsResetModal() {
  switchSettingsSection('targeting');
}
window.openSettingsResetModal = openSettingsResetModal;
window.closeSettingsResetModal = closeSettingsResetModal;

// ── Autonomous Background Scanner & Multi-Time Daily Scheduler ──────────────
const SCHEDULER_PRESETS = {
  FIRST_APPLICANT: {
    cron: '*/30 8-19 * * 1-5',
    times: [],
    label: 'Early Applicant (Every 30 min, 8 AM–7 PM Mon–Fri)',
    desc: 'Scanning every 30 min during weekday hiring hours (8 AM – 7 PM)'
  },
  DAILY: {
    cron: '30 8 * * *',
    times: ['08:30'],
    label: 'Daily Digest (8:30 AM)',
    desc: 'Scanning once daily at 8:30 AM local'
  },
  TWICE: {
    cron: '30 8,17 * * *',
    times: ['08:30', '17:30'],
    label: '2x Morning & Evening (8:30 AM & 5:30 PM)',
    desc: 'Scanning 2x daily at 8:30 AM & 5:30 PM'
  },
  '3X': {
    cron: '30 8,13,17 * * *',
    times: ['08:30', '13:00', '17:30'],
    label: 'Balanced (8:30 AM, 1:00 PM, 5:30 PM)',
    desc: 'Scanning 3x daily during active recruiter posting hours'
  },
  '5X': {
    cron: '30 8,11,14,17,20 * * *',
    times: ['08:30', '11:30', '14:30', '17:30', '20:30'],
    label: '5x Peak Coverage',
    desc: 'Scanning 5x daily across the day'
  },
  '4H': {
    cron: '0 */4 * * *',
    times: [],
    label: 'Every 4 Hours',
    desc: 'Scanning every 4 hours (0 */4 * * *)'
  },
  CUSTOM: {
    cron: '30 8 * * *',
    times: ['08:30'],
    label: 'Custom Daily Schedule',
    desc: 'Scanning on custom daily schedule'
  }
};

let currentSchedulerData = null;
let currentCustomTimes = ['08:30'];

function formatTimeAmPm(timeStr) {
  if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return timeStr;
  const [hStr, mStr] = timeStr.split(':');
  let h = parseInt(hStr, 10);
  const m = mStr.padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${m} ${ampm}`;
}
window.formatTimeAmPm = formatTimeAmPm;

function renderScheduleTimeSlots(timesArray) {
  if (Array.isArray(timesArray) && timesArray.length > 0) {
    currentCustomTimes = timesArray.slice(0, 5);
  } else if (!currentCustomTimes || currentCustomTimes.length === 0) {
    currentCustomTimes = ['08:30'];
  }

  const container = document.getElementById('sched-time-slots-container');
  const badge = document.getElementById('sched-slots-count-badge');
  const addBtn = document.getElementById('btn-add-time-slot');
  const humanSummary = document.getElementById('sched-human-summary');

  if (badge) {
    badge.innerText = `${currentCustomTimes.length} of 5 Slots Active`;
  }

  if (addBtn) {
    if (currentCustomTimes.length >= 5) {
      addBtn.disabled = true;
      addBtn.classList.add('opacity-40', 'cursor-not-allowed');
      addBtn.classList.remove('cursor-pointer', 'active:scale-95');
      addBtn.innerHTML = `<span>Max 5 Slots Reached</span>`;
    } else {
      addBtn.disabled = false;
      addBtn.classList.remove('opacity-40', 'cursor-not-allowed');
      addBtn.classList.add('cursor-pointer', 'active:scale-95');
      addBtn.innerHTML = `<span>+ Add Scan Time</span>`;
    }
  }

  if (container) {
    container.innerHTML = currentCustomTimes.map((t, idx) => {
      return `
        <div class="sched-time-slot p-2.5 rounded-lg bg-[#16191E] border border-[#2B3036] flex items-center justify-between gap-2 transition-all" data-slot-index="${idx}">
          <div class="flex-1 min-w-0">
            <div class="flex items-center justify-between text-[10px] font-mono text-[#9AA0A6] mb-1">
              <span class="font-semibold text-[#D9A441]">Scan ${idx + 1}</span>
              <span class="text-[#5FA8A0] font-semibold">${formatTimeAmPm(t)}</span>
            </div>
            <input type="time" value="${t}" onchange="onScheduleTimeSlotChange(${idx}, this.value)"
              class="sched-time-input w-full px-2 py-1 rounded bg-[#111317] border border-[#2B3036] focus:border-[#D9A441] text-xs font-mono text-[#E8E6E1] outline-none">
          </div>
          ${currentCustomTimes.length > 1 ? `
            <button type="button" onclick="removeScheduleTimeSlot(${idx})"
              class="w-6 h-6 rounded flex items-center justify-center text-[#9AA0A6] hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0 cursor-pointer text-xs"
              title="Remove this scan time">✕</button>
          ` : ''}
        </div>
      `;
    }).join('');
  }

  // Update summary text
  if (humanSummary) {
    const formattedList = currentCustomTimes.map(formatTimeAmPm).join(', ');
    const count = currentCustomTimes.length;
    humanSummary.innerText = `⏰ Scanning: ${count} time${count > 1 ? 's' : ''} daily (${formattedList})`;
  }

  updateCronFromCustomTimes();
}
window.renderScheduleTimeSlots = renderScheduleTimeSlots;

function addScheduleTimeSlot() {
  if (currentCustomTimes.length >= 5) {
    if (typeof showToast === 'function') showToast('Maximum 5 scan times reached per day.');
    return;
  }
  const lastTime = currentCustomTimes[currentCustomTimes.length - 1] || '08:30';
  const [hStr] = lastTime.split(':');
  let nextHour = (parseInt(hStr, 10) + 4) % 24;
  let nextHourStr = String(nextHour).padStart(2, '0') + ':00';
  while (currentCustomTimes.includes(nextHourStr)) {
    nextHour = (nextHour + 1) % 24;
    nextHourStr = String(nextHour).padStart(2, '0') + ':00';
  }
  currentCustomTimes.push(nextHourStr);
  currentCustomTimes.sort();

  highlightActivePresetCard(null);
  renderScheduleTimeSlots(currentCustomTimes);
  markSchedulerDirty();
}
window.addScheduleTimeSlot = addScheduleTimeSlot;

function removeScheduleTimeSlot(index) {
  if (currentCustomTimes.length <= 1) {
    if (typeof showToast === 'function') showToast('At least 1 scan time is required.');
    return;
  }
  currentCustomTimes.splice(index, 1);
  highlightActivePresetCard(null);
  renderScheduleTimeSlots(currentCustomTimes);
  markSchedulerDirty();
}
window.removeScheduleTimeSlot = removeScheduleTimeSlot;

function onScheduleTimeSlotChange(index, value) {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return;
  currentCustomTimes[index] = value;
  currentCustomTimes.sort();
  highlightActivePresetCard(null);
  renderScheduleTimeSlots(currentCustomTimes);
  markSchedulerDirty();
}
window.onScheduleTimeSlotChange = onScheduleTimeSlotChange;

function updateCronFromCustomTimes() {
  const cronInput = document.getElementById('sched-cron-input');
  if (!cronInput || !currentCustomTimes || currentCustomTimes.length === 0) return;

  const minutes = [...new Set(currentCustomTimes.map(t => parseInt(t.split(':')[1], 10)))];
  const hours = [...new Set(currentCustomTimes.map(t => parseInt(t.split(':')[0], 10)))].sort((a, b) => a - b);

  if (minutes.length === 1) {
    cronInput.value = `${minutes[0]} ${hours.join(',')} * * *`;
  } else {
    cronInput.value = `${minutes.join(',')} ${hours.join(',')} * * *`;
  }
}

function highlightActivePresetCard(preset) {
  document.querySelectorAll('.sched-preset-card').forEach(card => {
    card.classList.remove('border-[#D9A441]', 'ring-1', 'ring-[#D9A441]/30', 'jr-cadence-active');
    card.classList.add('border-[#2B3036]');
    card.setAttribute('aria-pressed', 'false');
    const badge = card.querySelector('.sched-selected-badge');
    if (badge) badge.classList.add('hidden');
    const icon = card.querySelector('.sched-card-icon');
    if (icon) {
      icon.classList.remove('text-[#D9A441]');
      icon.classList.add('text-[#9AA0A6]');
    }
  });
  if (preset) {
    const activeCard = document.getElementById(`sched-card-${preset}`);
    if (activeCard) {
      activeCard.classList.remove('border-[#2B3036]');
      activeCard.classList.add('border-[#D9A441]', 'ring-1', 'ring-[#D9A441]/30', 'jr-cadence-active');
      activeCard.setAttribute('aria-pressed', 'true');
      const badge = activeCard.querySelector('.sched-selected-badge');
      if (badge) badge.classList.remove('hidden');
      const icon = activeCard.querySelector('.sched-card-icon');
      if (icon) {
        icon.classList.remove('text-[#9AA0A6]');
        icon.classList.add('text-[#D9A441]');
      }
    }
  }
}

let _schedAutoSaveTimer = null;
let _schedSaving = false;
let _schedUserRevision = 0;
function triggerSchedulerAutoSave(delay = 700, { force = false } = {}) {
  if (!force && window._isLoadingSettings) return;
  clearTimeout(_schedAutoSaveTimer);
  _schedAutoSaveTimer = setTimeout(() => {
    _schedAutoSaveTimer = null;
    if (typeof saveSchedulerSettings === 'function') saveSchedulerSettings();
  }, delay);
}
window.triggerSchedulerAutoSave = triggerSchedulerAutoSave;

function selectSchedulerPreset(preset) {
  _schedUserRevision++;
  const cfg = SCHEDULER_PRESETS[preset] || SCHEDULER_PRESETS.DAILY;
  const hiddenPreset = document.getElementById('sched-preset-select');
  if (hiddenPreset) hiddenPreset.value = preset;
  const cronInput = document.getElementById('sched-cron-input');

  if (preset === '4H' || preset === 'FIRST_APPLICANT') {
    currentCustomTimes = [];
    if (cronInput) cronInput.value = cfg.cron;
  } else if (cfg.times && cfg.times.length > 0) {
    currentCustomTimes = [...cfg.times];
  }

  highlightActivePresetCard(preset);
  if (currentCustomTimes.length > 0) {
    renderScheduleTimeSlots(currentCustomTimes);
  } else if (cronInput) {
    cronInput.value = cfg.cron;
  }
  markSchedulerDirty();
  triggerSchedulerAutoSave(250, { force: true });
}
window.selectSchedulerPreset = selectSchedulerPreset;

function onSchedulerToggleChange(userInitiated = false) {
  const toggle = document.getElementById('sched-enabled');
  const track = document.getElementById('sched-toggle-track');
  const thumb = document.getElementById('sched-toggle-thumb');
  const badge = document.getElementById('sched-badge-status');
  const label = document.getElementById('sched-enabled-label');
  const configPanel = document.getElementById('scheduler-config-panel');
  const disabledNotice = document.getElementById('scheduler-disabled-notice');
  if (!toggle) return;

  const isEnabled = toggle.checked;
  if (label) label.innerText = isEnabled ? 'On' : 'Paused';

  if (track && thumb) {
    if (isEnabled) {
      track.classList.remove('sched-track-inactive');
      track.classList.add('sched-track-active');
      thumb.classList.remove('translate-x-0');
      thumb.classList.add('translate-x-5');
    } else {
      track.classList.remove('sched-track-active');
      track.classList.add('sched-track-inactive');
      thumb.classList.remove('translate-x-5');
      thumb.classList.add('translate-x-0');
    }
  }

  if (badge) {
    badge.innerHTML = isEnabled ? 'Active' : 'Paused';
  }

  if (configPanel) {
    configPanel.classList.toggle('hidden', !isEnabled);
  }
  if (disabledNotice) {
    disabledNotice.classList.toggle('hidden', isEnabled);
  }
  if (userInitiated) {
    triggerSchedulerAutoSave(200, { force: true });
  }
}
window.onSchedulerToggleChange = onSchedulerToggleChange;

function onSchedulerTimezoneChange(tz, userInitiated = false) {
  const helper = document.getElementById('sched-tz-helper');
  if (helper) {
    if (tz === 'AUTO') {
      helper.innerText = 'Auto-detecting from location country & city';
    } else {
      helper.innerText = `Synchronized to ${tz}`;
    }
  }
  if (userInitiated) {
    triggerSchedulerAutoSave(250, { force: true });
  }
}
window.onSchedulerTimezoneChange = onSchedulerTimezoneChange;

async function loadSchedulerSettings({ allowDuringSave = false } = {}) {
  if (!allowDuringSave && (_schedAutoSaveTimer || _schedSaving)) return;
  const startRev = _schedUserRevision;
  try {
    const res = await fetch('/api/scheduler');
    const data = await res.json();
    if (!allowDuringSave && (_schedAutoSaveTimer || _schedSaving || _schedUserRevision !== startRev)) return;
    currentSchedulerData = data;

    const toggle = document.getElementById('sched-enabled');
    const badge = document.getElementById('sched-badge-status');
    const label = document.getElementById('sched-enabled-label');
    const cronInput = document.getElementById('sched-cron-input');
    const lastRunLabel = document.getElementById('sched-last-run-label');
    const foundLabel = document.getElementById('sched-found-label');
    const tzSelect = document.getElementById('sched-timezone');

    if (toggle) toggle.checked = Boolean(data.enabled);
    if (label) label.innerText = data.enabled ? 'Automatic Scanning Active' : 'Automatic Scanning Paused';

    if (badge) {
      if (data.isRunning) {
        badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-amber-500/10 text-amber-400 border border-amber-500/25 flex items-center gap-1';
        badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping"></span> Scanning Now';
      } else if (data.enabled) {
        badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/25';
        badge.innerHTML = '● Active';
      } else {
        badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-slate-500/10 text-slate-400 border border-slate-500/25';
        badge.innerHTML = '○ Paused';
      }
    }

    if (tzSelect) {
      const tzVal = data.timezone === 'AUTO' ? 'AUTO' : (data.timezoneExplicit ? data.timezone : 'AUTO');
      tzSelect.value = tzVal;
      onSchedulerTimezoneChange(tzVal);
      if (tzVal === 'AUTO' && data.effectiveTimezone) {
        const helper = document.getElementById('sched-tz-helper');
        if (helper) helper.innerText = `Auto-detected: ${data.effectiveTimezone}`;
      }
    }

    if (cronInput && data.schedule) {
      cronInput.value = data.schedule;
    }

    if (Array.isArray(data.custom_times) && data.custom_times.length > 0) {
      currentCustomTimes = [...data.custom_times];
    } else if (data.preset && SCHEDULER_PRESETS[data.preset]?.times && SCHEDULER_PRESETS[data.preset].times.length > 0) {
      currentCustomTimes = [...SCHEDULER_PRESETS[data.preset].times];
    } else {
      currentCustomTimes = ['08:30', '13:00', '17:30'];
    }

    let activePreset = data.preset || '3X';
    if (data.schedule === '*/30 8-19 * * 1-5') {
      activePreset = 'FIRST_APPLICANT';
    } else if (data.schedule === '0 */4 * * *') {
      activePreset = '4H';
    } else if (data.schedule === '30 8,17 * * *' || data.schedule === '0 9,17 * * *') {
      activePreset = 'TWICE';
    } else if (data.schedule === '30 8,13,17 * * *' || data.schedule === '0 8,13,18 * * *') {
      activePreset = '3X';
    } else if (data.schedule === '30 8,11,14,17,20 * * *') {
      activePreset = '5X';
    } else if (data.schedule === '30 8 * * *' || data.schedule === '0 9 * * *') {
      activePreset = 'DAILY';
    }
    const hiddenPreset = document.getElementById('sched-preset-select');
    if (hiddenPreset) hiddenPreset.value = activePreset;
    highlightActivePresetCard(activePreset);
    renderScheduleTimeSlots(currentCustomTimes);

    // Update compact timezone pill in header
    const tzPill = document.getElementById('sched-tz-pill');
    if (tzPill && data.effectiveTimezone) {
      tzPill.textContent = data.timezoneExplicit ? data.effectiveTimezone : `${data.effectiveTimezone} · Auto`;
    }

    // Apply visibility state & toggle pill styling
    onSchedulerToggleChange(false);

    // Sync opt-in Scan Alerts UI
    if (typeof loadNotificationSettings === 'function') {
      loadNotificationSettings();
    }

    // Update live scheduler telemetry strip (Armed / Next Run / Last Run)
    const armedPill = document.getElementById('sched-armed-pill');
    const nextRunEl = document.getElementById('sched-next-run-label');
    const lastSummaryEl = document.getElementById('sched-last-run-summary');
    if (armedPill) {
      if (data.enabled && (data.armedJobsCount || 0) > 0) {
        armedPill.textContent = `● Armed (${data.armedJobsCount} job${data.armedJobsCount === 1 ? '' : 's'})`;
        armedPill.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#5FA8A0]/15 text-[#5FA8A0] border border-[#5FA8A0]/30';
      } else {
        armedPill.textContent = '○ Paused';
        armedPill.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[var(--jr-subtle)] text-[var(--jr-ink-muted)] border border-[var(--jr-hairline)]';
      }
    }
    if (nextRunEl) {
      nextRunEl.textContent = data.nextRunLocal || (data.enabled ? `Scheduled (${data.effectiveTimezone || 'UTC'})` : 'Paused');
    }
    if (lastSummaryEl) {
      if (data.lastRun) {
        const d = new Date(data.lastRun);
        const statusTxt = data.lastRunStatus === 'success' ? `${data.lastRunQualifiedCount || 0} matches` : (data.lastRunStatus || 'done');
        lastSummaryEl.textContent = `${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (${statusTxt})`;
      } else {
        lastSummaryEl.textContent = 'Not run yet';
      }
    }

    if (lastRunLabel) {
      if (data.lastRun) {
        const d = new Date(data.lastRun);
        lastRunLabel.innerText = `Last scan: ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      } else {
        lastRunLabel.innerText = 'Last scan: Idle';
      }
    }

    if (foundLabel) {
      foundLabel.innerText = `${data.lastRunQualifiedCount || 0} qualified found`;
    }
  } catch (err) {
    console.error('Failed to load scheduler settings:', err);
  }
}

function onSchedulePresetChange() {
  const presetSelect = document.getElementById('sched-preset-select');
  if (presetSelect) {
    selectSchedulerPreset(presetSelect.value);
  }
}

async function saveSchedulerSettings() {
  const btn = document.getElementById('btn-save-scheduler');
  const toggle = document.getElementById('sched-enabled');
  const presetSelect = document.getElementById('sched-preset-select');
  const cronInput = document.getElementById('sched-cron-input');
  const tzSelect = document.getElementById('sched-timezone');
  const humanSummary = document.getElementById('sched-human-summary');
  const presetKey = presetSelect ? presetSelect.value : 'DAILY';
  const presetInfo = SCHEDULER_PRESETS[presetKey] || SCHEDULER_PRESETS.DAILY;

  const description = (presetKey !== 'CUSTOM' && presetInfo?.label)
    ? presetInfo.label
    : (humanSummary ? humanSummary.innerText.replace(/^⏰\s*Scanning:\s*/, '') : presetInfo.label);

  const payload = {
    enabled: toggle ? toggle.checked : true,
    preset: presetKey,
    schedule: cronInput ? cronInput.value.trim() : presetInfo.cron,
    description,
    timezone: tzSelect ? tzSelect.value : 'AUTO',
    custom_times: currentCustomTimes
  };

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span>Saving...</span>`;
  }

  _schedSaving = true;
  try {
    const res = await fetch('/api/scheduler', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      showToast('⏰ Background schedule saved & activated!');
      window._schedDirty = false;
      await loadSchedulerSettings({ allowDuringSave: true });
      if (window.settingsDirtyState === 'dirty' && !window._mainDirty) {
        updateSettingsSaveIndicator('saved');
      }
      updateSettingsTabBadges();
    } else {
      showToast(`⚠️ Error: ${data.error}`, 'error');
    }
  } catch (err) {
    showToast(`Failed to save scheduler: ${err.message}`, 'error');
  } finally {
    _schedSaving = false;
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" /></svg> <span>Save Schedule</span>`;
    }
  }
}

async function triggerBackgroundScanNow() {
  const btn = document.getElementById('btn-trigger-scheduler');
  const badge = document.getElementById('sched-badge-status');

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<svg class="w-3.5 h-3.5 animate-spin text-[#D9A441]" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg> <span>Scanning...</span>`;
  }
  if (badge) {
    badge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-amber-500/10 text-amber-400 border border-amber-500/25 flex items-center gap-1';
    badge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping"></span> Scanning Now';
  }

  showToast('🔍 Triggering autonomous background sweep...');

  try {
    const res = await fetch('/api/scheduler/trigger', { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      const count = data.result?.stats?.qualifiedCount || 0;
      showToast(`✅ Scan finished: ${count} qualified opportunities discovered!`);
      await loadSchedulerSettings();
      if (typeof loadPendingJobs === 'function') loadPendingJobs();
    } else {
      showToast(`⚠️ ${data.error}`, 'error');
    }
  } catch (err) {
    showToast(`Scan error: ${err.message}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<svg class="w-3.5 h-3.5 text-[#5FA8A0]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" /><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg> <span>Trigger Now</span>`;
    }
    await loadSchedulerSettings();
  }
}

// ── Phase 218: Scan Alerts Settings UI (Delegates to window.JobrytAlerts) ──
function updateBrowserNotifStatusPill() {
  const pill = document.getElementById('notif-browser-status');
  if (!pill) return;
  if (typeof Notification === 'undefined') {
    pill.textContent = 'Unsupported';
    return;
  }
  if (Notification.permission === 'granted') {
    pill.textContent = 'Allowed';
    pill.className = 'text-[10px] font-mono text-[#5FA8A0]';
  } else if (Notification.permission === 'denied') {
    pill.textContent = 'Blocked in browser';
    pill.className = 'text-[10px] font-mono text-rose-400';
  } else {
    pill.textContent = '';
  }
}

function syncNotificationCheckboxes(prefs) {
  const p = (typeof window.JobrytAlerts !== 'undefined')
    ? window.JobrytAlerts.setPrefs(prefs)
    : {
        sound_enabled: Boolean(prefs?.sound_enabled),
        browser_push_enabled: Boolean(prefs?.browser_push_enabled),
        only_if_matches: prefs?.only_if_matches !== undefined ? Boolean(prefs.only_if_matches) : true
      };
  const sEl = document.getElementById('notif-sound-enabled');
  const bEl = document.getElementById('notif-browser-enabled');
  const mEl = document.getElementById('notif-only-matches');
  if (sEl) sEl.checked = p.sound_enabled;
  if (bEl) bEl.checked = p.browser_push_enabled;
  if (mEl) mEl.checked = p.only_if_matches;
  updateBrowserNotifStatusPill();
}

async function loadNotificationSettings() {
  if (typeof window.JobrytAlerts !== 'undefined') {
    syncNotificationCheckboxes(window.JobrytAlerts.getPrefs());
  }
  try {
    const res = await fetch('/api/settings');
    if (!res.ok) return;
    const data = await res.json();
    if (data && data.notifications) {
      syncNotificationCheckboxes(data.notifications);
    }
  } catch (_) {}
}
window.loadNotificationSettings = loadNotificationSettings;

async function saveNotificationSettings() {
  const sEl = document.getElementById('notif-sound-enabled');
  const bEl = document.getElementById('notif-browser-enabled');
  const mEl = document.getElementById('notif-only-matches');
  const notifications = (typeof window.JobrytAlerts !== 'undefined')
    ? window.JobrytAlerts.setPrefs({
        sound_enabled: Boolean(sEl && sEl.checked),
        browser_push_enabled: Boolean(bEl && bEl.checked),
        only_if_matches: mEl ? Boolean(mEl.checked) : true
      })
    : {
        sound_enabled: Boolean(sEl && sEl.checked),
        browser_push_enabled: Boolean(bEl && bEl.checked),
        only_if_matches: mEl ? Boolean(mEl.checked) : true
      };
  try {
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notifications })
    });
  } catch (_) {}
}
window.saveNotificationSettings = saveNotificationSettings;

async function onNotifSoundToggle(enabled) {
  if (enabled && typeof window.playScanCompleteSound === 'function') {
    window.playScanCompleteSound(1);
  }
  await saveNotificationSettings();
  showToast(enabled ? 'Scan sound chime enabled' : 'Scan sound chime muted');
}
window.onNotifSoundToggle = onNotifSoundToggle;

async function onNotifBrowserToggle(enabled) {
  const bEl = document.getElementById('notif-browser-enabled');
  if (enabled) {
    if (typeof Notification === 'undefined') {
      if (bEl) bEl.checked = false;
      showToast('Browser notifications are not supported in this browser.', 'warning');
      updateBrowserNotifStatusPill();
      return;
    }
    if (Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        updateBrowserNotifStatusPill();
        if (perm !== 'granted') {
          if (bEl) bEl.checked = false;
          showToast('Browser notification permission was not granted.', 'warning');
          await saveNotificationSettings();
          return;
        }
      } catch (_) {
        if (bEl) bEl.checked = false;
        return;
      }
    } else if (Notification.permission === 'denied') {
      if (bEl) bEl.checked = false;
      updateBrowserNotifStatusPill();
      showToast('Notifications are blocked in your browser site settings.', 'warning');
      await saveNotificationSettings();
      return;
    }
  }
  updateBrowserNotifStatusPill();
  await saveNotificationSettings();
  showToast(enabled ? 'Browser scan notifications enabled' : 'Browser scan notifications disabled');
}
window.onNotifBrowserToggle = onNotifBrowserToggle;

function testScanAlertSound() {
  if (typeof window.playScanCompleteSound === 'function') {
    window.playScanCompleteSound(3);
  }
  showToast('Played test scan chime');
}
window.testScanAlertSound = testScanAlertSound;

async function testBrowserScanAlert() {
  if (typeof Notification === 'undefined') {
    showToast('Browser notifications are not supported here.', 'warning');
    return;
  }
  if (Notification.permission === 'default') {
    await Notification.requestPermission();
    updateBrowserNotifStatusPill();
  }
  if (Notification.permission !== 'granted') {
    showToast('Allow browser notifications first to preview an alert.', 'warning');
    return;
  }
  if (typeof window.showBrowserScanNotification === 'function') {
    await window.showBrowserScanNotification({
      qualifiedCount: 3,
      totalFetched: 42,
      topRole: 'Sample Fresh Role'
    });
  }
}
window.testBrowserScanAlert = testBrowserScanAlert;

// ── Maintenance & Reset Handlers ──────────────────────────────────────────
async function executeSettingsReset(action) {
  if (action === 'clear_queue' || action === 'clear_and_rescan') {
    const ok = window.confirm('Purge active unapplied opportunities and unblock recent jobs?\n\n(Your candidate profile, resumes, settings, and tracked applications will remain untouched.)');
    if (!ok) return;
  } else if (action === 'reset_resume_and_opportunities') {
    const ok = window.confirm(
      '⚠️ Reset Resume & Search Opportunities\n\n' +
      'This will erase your candidate profile, uploaded resumes, and current opportunities so you can start a fresh search with a new resume.\n\n' +
      'Your tracked job applications, interview notes, and API keys will remain completely intact.\n\n' +
      'Do you want to proceed?'
    );
    if (!ok) return;
  } else if (action === 'reset_preferences') {
    const ok = window.confirm('Restore default settings (60% match score, 25 km commute radius, 24h freshness, all boards enabled)? Your master resume and profile will remain unchanged.');
    if (!ok) return;
  } else if (action === 'fresh_start') {
    // Stage 1: Explicit Warning
    const warnOk = window.confirm(
      '⚠️ DANGER: Wipe All & Start Fresh (Factory Reset)\n\n' +
      'This will permanently delete:\n' +
      '• Candidate profile & uploaded resumes\n' +
      '• All job tracking (seen, pending, applied, rejected, interview notes)\n' +
      '• Custom search preferences & saved locations\n' +
      '• All configured API keys in .env\n\n' +
      'Are you sure you want to proceed with a complete factory reset?'
    );
    if (!warnOk) return;

    // Stage 2: Final Proceed Confirmation Guard
    const proceedOk = window.confirm(
      '🚨 Final Confirmation: This action CANNOT be undone.\n\nProceed with Full Factory Reset?'
    );
    if (!proceedOk) return;
  }

  const btnMap = {
    'clear_queue': document.getElementById('btn-reset-queue'),
    'clear_and_rescan': document.getElementById('btn-reset-queue') || document.getElementById('btn-reset-rescan'),
    'reset_resume_and_opportunities': document.getElementById('btn-reset-resume-opps'),
    'reset_preferences': document.getElementById('btn-reset-prefs'),
    'fresh_start': document.getElementById('btn-reset-fresh')
  };
  const activeBtn = btnMap[action];
  const origHtml = activeBtn ? activeBtn.innerHTML : '';
  if (activeBtn) {
    activeBtn.disabled = true;
    activeBtn.innerHTML = `<span class="animate-spin text-xs">⏳</span> <span>Working...</span>`;
  }

  try {
    const res = await fetch('/api/settings/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(`Server returned non-JSON response (${res.status} ${res.statusText}).`);
    }
    const data = await res.json();
    if (data.success) {
      showToast(`✅ ${data.message}`);
      if (action === 'fresh_start' || action === 'reset_resume_and_opportunities' || action === 'clear_queue' || action === 'clear_and_rescan') {
        if (typeof window.clearPendingSelectionState === 'function') window.clearPendingSelectionState();
        if (typeof window.closeAppliedDetailDrawer === 'function') window.closeAppliedDetailDrawer();
        window.allLoadedPendingJobs = [];
        window._allPendingJobs = [];
      }
      if (action === 'fresh_start' || action === 'reset_resume_and_opportunities') {
        window.targetRolesList = [];
        window.targetLocationsList = [];
        try { localStorage.removeItem('jobryt_cached_pending_jobs'); } catch (_) {}
        if (action === 'fresh_start') {
          window._llmKeyConnected = false;
          window.currentEnv = {};
          try {
            localStorage.removeItem('jobryt_llm_api_key');
            localStorage.removeItem('jobryt_cached_status');
            localStorage.removeItem('jobryt_cached_applied_jobs');
          } catch (_) {}
        }
        if (typeof renderRoleTags === 'function') renderRoleTags();
        if (typeof renderLocationTags === 'function') renderLocationTags();
        if (typeof loadProfileData === 'function') await loadProfileData();
        if (typeof showFreshStartBanner === 'function' && action === 'fresh_start') showFreshStartBanner();
        if (action === 'fresh_start' && typeof loadAppliedJobs === 'function') await loadAppliedJobs();
        if (action === 'fresh_start' && typeof loadGeminiKeyPool === 'function') await loadGeminiKeyPool();
      }
      if (typeof loadSettings === 'function') await loadSettings();
      if (typeof loadStatus === 'function') await loadStatus();
      if (typeof loadPendingJobs === 'function') await loadPendingJobs(true);
      if (action === 'clear_and_rescan') {
        setTimeout(() => {
          if (typeof loadPendingJobs === 'function') loadPendingJobs();
        }, 3000);
      }
    } else {
      showToast(`⚠️ Reset failed: ${data.error}`, 'error');
    }
  } catch (err) {
    showToast(`Reset error: ${err.message}`, 'error');
  } finally {
    if (activeBtn) {
      activeBtn.disabled = false;
      activeBtn.innerHTML = origHtml;
    }
  }
}

async function handleClearAndRescan() {
  await executeSettingsReset('clear_queue');
}
function showFreshStartBanner() {
  const incomplete = typeof window.isSetupIncomplete === 'function' ? window.isSetupIncomplete() : false;
  if (incomplete) return; // Do not show duplicate banner if global setup banner is active
  const banner = document.getElementById('fresh-start-banner');
  if (banner) {
    banner.classList.remove('hidden');
    banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

window.executeSettingsReset = executeSettingsReset;
window.handleClearAndRescan = handleClearAndRescan;
window.showFreshStartBanner = showFreshStartBanner;

// ── Gemini Multi-Key Pool API Key Management Handlers ────────────────────────
async function safeParseApiResponse(res) {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      return await res.json();
    } catch (e) {
      return { success: false, error: `Malformed JSON response from server (HTTP ${res.status}).` };
    }
  }
  return {
    success: false,
    error: `Server returned non-JSON response (HTTP ${res.status}). If the service was recently restarted, please refresh.`
  };
}

function toggleLlmKeyVisibility() {
  const input = document.getElementById('llm-api-key-input');
  if (!input) return;
  input.type = input.type === 'password' ? 'text' : 'password';
}
window.toggleLlmKeyVisibility = toggleLlmKeyVisibility;

async function loadGeminiKeyPool(preloadedAiKeys = null) {
  const tbody = document.getElementById('gemini-keys-table-body');
  const countEl = document.getElementById('gemini-pool-count');
  const capEl = document.getElementById('gemini-pool-capacity-badge');
  const statusBadge = document.getElementById('llm-active-status-badge');
  const currentModelBadge = document.getElementById('llm-current-model-badge');
  const topModelEl = document.getElementById('gemini-top-model-label');

  try {
    let data;
    if (preloadedAiKeys && typeof preloadedAiKeys === 'object' && Array.isArray(preloadedAiKeys.keys)) {
      data = preloadedAiKeys;
      window._aiKeysBootHydrated = true;
    } else {
      const res = await fetch('/api/settings/ai-keys');
      data = await safeParseApiResponse(res);
    }

    if (!data.success || !Array.isArray(data.keys)) {
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="4" class="py-4 text-center text-[#9AA0A6]">Could not load key pool.</td></tr>`;
      }
      return;
    }

    const keys = data.keys;
    const activeKeys = keys.filter(k => k.is_active && !k.needs_reentry);

    if (countEl) countEl.innerText = String(keys.length);
    if (capEl) {
      capEl.innerText = `${activeKeys.length} Active Key${activeKeys.length === 1 ? '' : 's'}`;
    }

    if (currentModelBadge) {
      currentModelBadge.classList.add('hidden');
    }

    if (statusBadge) {
      if (activeKeys.length > 0) {
        statusBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/25';
        statusBadge.textContent = `● ${activeKeys.length} Account${activeKeys.length > 1 ? 's' : ''} Connected`;
        window._llmKeyConnected = true;
      } else {
        statusBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-amber-500/10 text-amber-400 border border-amber-500/25';
        statusBadge.innerHTML = `○ No Active Keys`;
        window._llmKeyConnected = false;
      }
    }

    if (typeof updateSettingsTabBadges === 'function') {
      updateSettingsTabBadges();
    }

    // Defensive sync: if active pool state disagrees with global readiness banner, refresh status immediately
    const bannerAiReady = Boolean(window.currentStatus?.readiness?.aiConnected);
    if (Boolean(activeKeys.length > 0) !== bannerAiReady && typeof window.refreshReadinessNow === 'function') {
      window.refreshReadinessNow();
    }

    if (!tbody) return;

    if (keys.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="4" class="py-4 text-center text-[#9AA0A6] text-xs">
            No keys in pool. Add your first Gemini API key above to start scanning & tailoring.
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = keys.map(k => {
      let statusHtml = '';
      if (k.needs_reentry) {
        statusHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-rose-500/15 text-rose-400 border border-rose-500/30" title="Click Edit to re-enter your API key">⚠ RE-ENTER KEY</span>`;
      } else if (!k.is_active) {
        statusHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-[#222] text-[#777] border border-[#333]">PAUSED</span>`;
      } else if (k.is_cooling) {
        statusHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30">COOLDOWN (${k.cooldown_seconds}s)</span>`;
      } else {
        statusHtml = `<span class="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">● ACTIVE</span>`;
      }

      const primaryLabel = k.label || k.email || 'Gemini Key';
      const emailDisplay = `<span class="font-medium text-[#E8E6E1]">${escapeHtml(primaryLabel)}</span>`;
      const verifiedMeta = typeof k.models_count === 'number' && k.models_count > 0
        ? `<div class="text-[10px] text-emerald-400/90 font-mono">✓ Verified · ${k.models_count} models</div>`
        : (k.email && k.label && k.label !== k.email ? `<div class="text-[10px] text-[#9AA0A6]">${escapeHtml(k.email)}</div>` : '');

      return `
        <tr class="hover:bg-[#14161A]/50 transition-colors">
          <td class="py-2.5 px-3">
            ${emailDisplay}
            ${verifiedMeta}
          </td>
          <td class="py-2.5 px-3 font-mono text-[#D9A441] text-xs">
            ${escapeHtml(k.masked)}
          </td>
          <td class="py-2.5 px-3">
            ${statusHtml}
          </td>
          <td class="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
            <button type="button" onclick="openEditGeminiKeyModal('${k.id}', '${escapeHtml(k.email || '')}', '${escapeHtml(k.label || '')}', '${escapeHtml(k.masked)}')"
              class="px-2 py-1 text-[11px] rounded border border-[#2B3036] hover:bg-[#1C2024] text-[#D9A441] hover:text-[#F3C363] cursor-pointer">
              Edit
            </button>
            <button type="button" onclick="toggleGeminiKey('${k.id}', ${!k.is_active})"
              class="px-2 py-1 text-[11px] rounded border border-[#2B3036] hover:bg-[#1C2024] text-[#9AA0A6] hover:text-[#E8E6E1] cursor-pointer">
              ${k.is_active ? 'Pause' : 'Enable'}
            </button>
            <button type="button" onclick="deleteGeminiKey('${k.id}')"
              class="px-2 py-1 text-[11px] rounded border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 cursor-pointer">
              Delete
            </button>
          </td>
        </tr>
      `;
    }).join('');

    if (typeof window.loadWizardGeminiKeyPool === 'function') {
      const wizModal = document.getElementById('onboarding-wizard-modal');
      if (wizModal && !wizModal.classList.contains('hidden')) {
        window.loadWizardGeminiKeyPool();
      }
    }
  } catch (err) {
    console.warn('[Settings] Error loading Gemini key pool:', err.message);
  }
}
window.loadGeminiKeyPool = loadGeminiKeyPool;

async function verifyAndSaveLlmKey() {
  const emailInput = document.getElementById('gemini-account-email-input');
  const keyInput = document.getElementById('llm-api-key-input');
  const btn = document.getElementById('btn-save-llm-key');
  const feedback = document.getElementById('llm-key-feedback');

  const apiKey = keyInput ? keyInput.value.trim() : '';
  const email = emailInput ? emailInput.value.trim() : '';

  if (!apiKey) {
    if (feedback) {
      feedback.className = 'text-xs p-2.5 rounded-md border font-medium bg-rose-500/10 border-rose-500/30 text-rose-400 block';
      feedback.innerText = '⚠️ Please paste a Gemini API key (AIzaSy...).';
    }
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="animate-spin text-xs">⏳</span> <span>Validating...</span>`;
  }
  if (feedback) {
    feedback.className = 'hidden';
  }

  try {
    const res = await fetch('/api/settings/ai-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey, email, label: email || 'Google Account' })
    });
    const data = await safeParseApiResponse(res);

    if (data.success) {
      if (feedback) {
        feedback.className = 'text-xs p-2.5 rounded-md border font-medium bg-emerald-500/10 border-emerald-500/30 text-emerald-400 block';
        feedback.innerHTML = `✅ ${escapeHtml(data.message)} Connected key: <code class="font-mono text-emerald-300">${escapeHtml(data.maskedKey)}</code>`;
      }
      showToast(`🎉 Gemini key added to pool successfully!`);
      if (keyInput) keyInput.value = '';
      if (emailInput) emailInput.value = '';
      await loadGeminiKeyPool();
      if (typeof window.refreshReadinessNow === 'function') await window.refreshReadinessNow();
    } else {
      if (feedback) {
        feedback.className = 'text-xs p-2.5 rounded-md border font-medium bg-rose-500/10 border-rose-500/30 text-rose-400 block';
        feedback.innerText = `❌ ${data.error || 'Failed to verify Gemini API key.'}`;
      }
      showToast('Gemini API key validation failed', 'error');
    }
  } catch (err) {
    if (feedback) {
      feedback.className = 'text-xs p-2.5 rounded-md border font-medium bg-rose-500/10 border-rose-500/30 text-rose-400 block';
      feedback.innerText = `❌ Network error: ${err.message}`;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<span>Add to Pool</span>`;
    }
  }
}
window.verifyAndSaveLlmKey = verifyAndSaveLlmKey;

async function deleteGeminiKey(keyId) {
  if (!confirm('Are you sure you want to remove this Gemini API key from the pool?')) return;
  try {
    const res = await fetch(`/api/settings/ai-keys/${encodeURIComponent(keyId)}`, { method: 'DELETE' });
    const data = await safeParseApiResponse(res);
    if (data.success) {
      showToast('Key removed from pool.');
      await loadGeminiKeyPool();
      if (typeof window.refreshReadinessNow === 'function') await window.refreshReadinessNow();
    } else {
      showToast(data.error || 'Failed to delete key', 'error');
    }
  } catch (err) {
    showToast(`Error: ${err.message}`, 'error');
  }
}
window.deleteGeminiKey = deleteGeminiKey;

async function toggleGeminiKey(keyId, isActive) {
  try {
    const res = await fetch(`/api/settings/ai-keys/${encodeURIComponent(keyId)}/toggle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive })
    });
    const data = await safeParseApiResponse(res);
    if (data.success) {
      await loadGeminiKeyPool();
      if (typeof window.refreshReadinessNow === 'function') await window.refreshReadinessNow();
    }
  } catch (err) {
    showToast(`Error: ${err.message}`, 'error');
  }
}
window.toggleGeminiKey = toggleGeminiKey;

function openEditGeminiKeyModal(keyId, email, label, masked) {
  const modal = document.getElementById('edit-gemini-key-modal');
  const idInput = document.getElementById('edit-gemini-key-id');
  const emailInput = document.getElementById('edit-gemini-email-input');
  const keyInput = document.getElementById('edit-gemini-key-input');
  const maskedSpan = document.getElementById('edit-gemini-current-masked');
  const feedback = document.getElementById('edit-gemini-feedback');

  if (idInput) idInput.value = keyId;
  if (emailInput) emailInput.value = email || label || '';
  if (keyInput) keyInput.value = '';
  if (maskedSpan) maskedSpan.innerText = masked || '••••••••';
  if (feedback) feedback.className = 'hidden';

  if (modal) modal.classList.remove('hidden');
}
window.openEditGeminiKeyModal = openEditGeminiKeyModal;

function closeEditGeminiKeyModal() {
  const modal = document.getElementById('edit-gemini-key-modal');
  if (modal) modal.classList.add('hidden');
}
window.closeEditGeminiKeyModal = closeEditGeminiKeyModal;

function toggleEditKeyVisibility() {
  const input = document.getElementById('edit-gemini-key-input');
  if (!input) return;
  input.type = input.type === 'password' ? 'text' : 'password';
}
window.toggleEditKeyVisibility = toggleEditKeyVisibility;

async function saveEditedGeminiKey() {
  const id = document.getElementById('edit-gemini-key-id')?.value;
  const email = (document.getElementById('edit-gemini-email-input')?.value || '').trim();
  const apiKey = (document.getElementById('edit-gemini-key-input')?.value || '').trim();
  const feedback = document.getElementById('edit-gemini-feedback');
  const btn = document.getElementById('btn-save-edit-gemini-key');

  if (!id) return;

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="animate-spin text-xs">⏳</span> <span>Saving...</span>`;
  }
  if (feedback) feedback.className = 'hidden';

  try {
    const res = await fetch(`/api/settings/ai-keys/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, label: email, apiKey: apiKey || undefined })
    });
    const data = await safeParseApiResponse(res);

    if (data.success) {
      showToast('Gemini account updated successfully!');
      closeEditGeminiKeyModal();
      await loadGeminiKeyPool();
      if (typeof window.refreshReadinessNow === 'function') await window.refreshReadinessNow();
    } else {
      if (feedback) {
        feedback.className = 'text-xs p-2.5 rounded-md border font-medium bg-rose-500/10 border-rose-500/30 text-rose-400 block';
        feedback.innerText = `❌ ${data.error || 'Failed to update key.'}`;
      }
      showToast(data.error || 'Failed to update key', 'error');
    }
  } catch (err) {
    if (feedback) {
      feedback.className = 'text-xs p-2.5 rounded-md border font-medium bg-rose-500/10 border-rose-500/30 text-rose-400 block';
      feedback.innerText = `❌ Network error: ${err.message}`;
    }
    showToast(`Error: ${err.message}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<span>Save Changes</span>`;
    }
  }
}
window.saveEditedGeminiKey = saveEditedGeminiKey;

// ── Live Top-10 Free-Tier Gemini Model Waterfall UI ─────────────────────────
function formatRelativeModelSyncTime(isoStr) {
  if (!isoStr) return 'Built-in defaults (click Update Latest Models to sync live)';
  const ts = Date.parse(isoStr);
  if (isNaN(ts)) return 'Synced';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Synced just now';
  if (diffMin < 60) return `Synced ${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `Synced ${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `Synced ${diffDay}d ago`;
}

function renderGeminiModelsWaterfall(payload) {
  const listEl = document.getElementById('gemini-models-list');
  const countBadge = document.getElementById('gemini-models-count-badge');
  const sourceBadge = document.getElementById('gemini-models-source-badge');
  const updatedLabel = document.getElementById('gemini-models-updated-label');
  if (!listEl) return;

  const models = Array.isArray(payload?.models) ? payload.models : [];
  if (countBadge) {
    countBadge.textContent = `Top ${models.length}`;
  }
  if (sourceBadge) {
    if (payload?.source === 'live_api_verified' || payload?.verifiedFreeTier) {
      sourceBadge.textContent = '● Live Verified Free';
      sourceBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/25';
    } else if (payload?.source === 'live_api' || payload?.source === 'cache') {
      sourceBadge.textContent = '● Live Discovered';
      sourceBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/25';
    } else {
      sourceBadge.textContent = 'Seed Defaults';
      sourceBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-[#242830] text-[#9AA0A6] border border-[#2B3036]';
    }
  }
  if (updatedLabel) {
    const reserveNote = payload?.reserveCount > 0 ? ` · +${payload.reserveCount} reserve` : '';
    let nextSyncNote = '';
    if (payload?.expiresAt && Number(payload.expiresAt) > Date.now()) {
      const remHrs = Math.max(1, Math.round((Number(payload.expiresAt) - Date.now()) / 3600000));
      nextSyncNote = ` · Next auto-sync in ${remHrs}h`;
    }
    updatedLabel.textContent = `Auto-syncs daily · ${formatRelativeModelSyncTime(payload?.updatedAt)}${nextSyncNote}${reserveNote}`;
  }

  if (models.length === 0) {
    listEl.innerHTML = `<div class="col-span-full py-3 text-center text-xs text-[#9AA0A6]">No models loaded yet. Add a Gemini key and click Update Latest Models.</div>`;
    return;
  }

  const esc = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');
  listEl.innerHTML = models.map((m, idx) => {
    const id = m.modelId || m.id || 'unknown';
    const role = (m.role || 'flagship').toLowerCase();
    const roleBadge = role === 'workhorse'
      ? '<span class="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">Workhorse</span>'
      : (role === 'gemma'
        ? '<span class="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-[#242830] text-[#9AA0A6] border border-[#2B3036]">High-RPD</span>'
        : '<span class="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-[#D9A441]/10 text-[#D9A441] border border-[#D9A441]/25">Flagship</span>');
    const rpdLabel = m.rpd >= 1000 ? `${(m.rpd / 1000).toFixed(1).replace(/\.0$/, '')}k/d` : `${m.rpd || 20}/d`;
    const limitLabel = `${m.rpm || 5} RPM · ${rpdLabel}`;

    return `
      <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#111317] border border-[#2B3036]">
        <div class="flex items-center gap-2 min-w-0">
          <span class="text-[10px] font-mono font-bold text-[#9AA0A6] w-5 shrink-0">#${idx + 1}</span>
          <div class="min-w-0">
            <div class="text-xs font-mono font-medium text-[#E8E6E1] truncate" title="${esc(id)}">${esc(id)}</div>
            <div class="text-[10px] text-[#9AA0A6] font-mono">${esc(limitLabel)}</div>
          </div>
        </div>
        <div class="shrink-0">${roleBadge}</div>
      </div>
    `;
  }).join('');
}

async function loadGeminiModelsWaterfall() {
  try {
    const res = await fetch('/api/settings/models');
    const data = await safeParseApiResponse(res);
    if (data && data.success) {
      renderGeminiModelsWaterfall(data);
    }
  } catch (err) {
    console.warn('[Settings] Error loading Gemini models waterfall:', err.message);
  }
}
window.loadGeminiModelsWaterfall = loadGeminiModelsWaterfall;

async function refreshLatestGeminiModels() {
  const btn = document.getElementById('btn-refresh-gemini-models');
  const feedback = document.getElementById('gemini-models-feedback');
  const origHtml = btn ? btn.innerHTML : '';

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="animate-spin text-xs">⏳</span> <span>Syncing Top 10...</span>`;
  }
  if (feedback) {
    feedback.className = 'text-xs p-2.5 rounded-md border font-medium bg-[#D9A441]/10 border-[#D9A441]/30 text-[#D9A441] block';
    feedback.textContent = 'Querying Google AI Studio and probing live free-tier availability...';
  }

  try {
    const res = await fetch('/api/settings/models/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const data = await safeParseApiResponse(res);
    if (data && data.success) {
      renderGeminiModelsWaterfall(data);
      const count = Array.isArray(data.models) ? data.models.length : 0;
      const probedNote = data.probedCount ? ` (probed ${data.probedCount} live candidates)` : '';
      if (feedback) {
        feedback.className = 'text-xs p-2.5 rounded-md border font-medium bg-emerald-500/10 border-emerald-500/30 text-emerald-400 block';
        feedback.textContent = `✓ Updated Top ${count} free-tier Gemini models from Google AI Studio${probedNote}.`;
      }
      if (typeof showToast === 'function') {
        showToast(`✨ Updated Top ${count} free Gemini models!`);
      }
    } else {
      if (feedback) {
        feedback.className = 'text-xs p-2.5 rounded-md border font-medium bg-rose-500/10 border-rose-500/30 text-rose-400 block';
        feedback.textContent = `❌ ${data?.error || 'Could not refresh Gemini models.'}`;
      }
      if (typeof showToast === 'function') {
        showToast(data?.error || 'Failed to sync latest models', 'error');
      }
    }
  } catch (err) {
    if (feedback) {
      feedback.className = 'text-xs p-2.5 rounded-md border font-medium bg-rose-500/10 border-rose-500/30 text-rose-400 block';
      feedback.textContent = `❌ Network error: ${err.message}`;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}
window.refreshLatestGeminiModels = refreshLatestGeminiModels;

// Auto-hydrate key pool & model waterfall on load
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    if (!window._aiKeysBootHydrated) {
      loadGeminiKeyPool();
    }
    loadGeminiModelsWaterfall();
  });
  // Also hook if settings sub-tab is clicked
  const aiTabBtn = document.getElementById('tab-btn-llm');
  if (aiTabBtn) {
    aiTabBtn.addEventListener('click', () => {
      loadGeminiKeyPool();
      loadGeminiModelsWaterfall();
    });
  }
}

function renderTargetCompaniesWatchlist() {
  const listEl = document.getElementById('target-companies-list');
  const countEl = document.getElementById('target-companies-count');
  const items = Array.isArray(window.targetCompaniesList) ? window.targetCompaniesList : [];
  if (countEl) countEl.textContent = `${items.length} / 25`;
  if (!listEl) return;
  if (items.length === 0) {
    listEl.innerHTML = `<span class="text-[11px] text-[#9AA0A6]">No target companies added yet. Your scan searches enabled job boards automatically.</span>`;
    return;
  }
  const esc = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  listEl.innerHTML = items.map((c) => `
    <div class="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#111317] border border-[#2B3036] text-xs">
      <span class="font-semibold text-[#E8E6E1]">${esc(c.company || 'Company')}</span>
      <span class="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase bg-[#242830] text-[#D9A441]">${esc(c.ats || 'ats')}</span>
      <button type="button" data-remove-tc="${esc(c.id || '')}" onclick="removeTargetCompanyWatchlist(this.getAttribute('data-remove-tc'))"
        class="text-[#9AA0A6] hover:text-rose-400 cursor-pointer ml-0.5" title="Remove company" aria-label="Remove company">✕</button>
    </div>
  `).join('');
}
window.renderTargetCompaniesWatchlist = renderTargetCompaniesWatchlist;

async function persistTargetCompaniesWatchlist(nextList) {
  const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
  const res = await fetcher('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target_companies: nextList })
  }, { timeoutMs: 15000, retries: 0 });
  const data = await res.json();
  if (data.success) {
    window.targetCompaniesList = Array.isArray(data.target_companies) ? data.target_companies : nextList;
    if (window.currentSettings) window.currentSettings.target_companies = window.targetCompaniesList;
    renderTargetCompaniesWatchlist();
    return true;
  }
  return false;
}

async function addTargetCompanyWatchlist() {
  const input = document.getElementById('target-company-url-input');
  const btn = document.getElementById('btn-add-target-company');
  const helperEl = document.getElementById('target-company-helper');
  const query = input ? input.value.trim() : '';
  if (!query || query.length < 2) {
    if (typeof showToast === 'function') showToast('Enter at least 2 characters for a company name or paste a valid https:// URL.', 'error');
    return;
  }
  if (query.length > 500 || /^(?:javascript|data|file|vbscript):/i.test(query)) {
    if (typeof showToast === 'function') showToast('Please enter a valid company name or https:// careers URL.', 'error');
    return;
  }
  const current = Array.isArray(window.targetCompaniesList) ? window.targetCompaniesList : [];
  if (current.length >= 25) {
    if (typeof showToast === 'function') showToast('Maximum 25 target companies reached.', 'error');
    return;
  }
  const orig = btn ? btn.textContent : '+ Add Company';
  if (btn) { btn.disabled = true; btn.textContent = 'Verifying...'; }
  if (helperEl) { helperEl.classList.add('hidden'); helperEl.innerHTML = ''; }
  try {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const dRes = await fetcher('/api/settings/target-companies/detect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query })
    }, { timeoutMs: 15000, retries: 0 });
    const d = await dRes.json();
    if (!d.success) {
      if (helperEl && d.findCareersSearchUrl) {
        const esc = typeof escapeHtml === 'function' ? escapeHtml : (s) => String(s || '');
        helperEl.innerHTML = `
          <span>${esc(d.error || 'Not auto-detected.')}</span>
          <a href="${esc(d.findCareersSearchUrl)}" target="_blank" rel="noopener noreferrer"
            class="ml-1.5 text-[#D9A441] hover:underline font-semibold">Find ${esc(d.company || query)} Careers URL ↗</a>
        `;
        helperEl.classList.remove('hidden');
      } else if (typeof showToast === 'function') {
        showToast(d.error || 'Could not verify careers portal.', 'error');
      }
      return;
    }
    if (d.alreadyFollowed) {
      if (input) input.value = '';
      if (typeof showToast === 'function') showToast(`${d.company} is already in your Target Companies list.`, 'info');
      return;
    }
    const nextList = [...current, {
      id: `tc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      company: d.company,
      url: d.url,
      ats: d.ats,
      added_at: new Date().toISOString()
    }];
    const ok = await persistTargetCompaniesWatchlist(nextList);
    if (ok) {
      if (input) input.value = '';
      const countNote = d.openRolesCount ? ` · ${d.openRolesCount} open roles` : '';
      if (typeof showToast === 'function') showToast(`Verified & added ${d.company} (${d.ats}${countNote})!`, 'success');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast(err.message || 'Could not add company.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = orig; }
  }
}
window.addTargetCompanyWatchlist = addTargetCompanyWatchlist;

async function removeTargetCompanyWatchlist(id) {
  if (!id) return;
  const current = Array.isArray(window.targetCompaniesList) ? window.targetCompaniesList : [];
  const nextList = current.filter(c => String(c.id) !== String(id));
  const ok = await persistTargetCompaniesWatchlist(nextList);
  if (ok && typeof showToast === 'function') showToast('Removed company from Target Companies Watchlist.');
}
window.removeTargetCompanyWatchlist = removeTargetCompanyWatchlist;


