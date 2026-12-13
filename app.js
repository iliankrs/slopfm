const VOLUME_KEY = "slopfm_volume";
const FAVORITES_KEY = "slopfm_favorites";

const audio = document.getElementById("radioAudio");
const stationList = document.getElementById("stationList");
const stationNameEl = document.getElementById("stationName");
const stationFreqEl = document.getElementById("stationFreq");
const stationGenreEl = document.getElementById("stationGenre");
const statusTextEl = document.getElementById("statusText");
const statusBadgeEl = document.getElementById("statusBadge");
const playBtn = document.getElementById("playBtn");
const stopBtn = document.getElementById("stopBtn");
const volumeSlider = document.getElementById("volumeSlider");
const searchInput = document.getElementById("searchInput");
const footerNowPlayingEl = document.getElementById("footerNowPlaying");
const menuBtn = document.getElementById("menuBtn");
const sideDrawer = document.getElementById("sideDrawer");
const onlyFavsBtn = document.getElementById("onlyFavsBtn");
const reloadStationsBtn = document.getElementById("reloadStationsBtn");
const countryFilter = document.getElementById("countryFilter");
const countryStatus = document.getElementById("countryStatus");
const canvas = document.getElementById("visualizer");
const ctx = canvas.getContext("2d");

let stations = [];
let currentStation = null;
let lastActiveStation = null;
let searchQuery = "";
let onlyFavorites = false;
let favorites = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");

let audioCtx = null;
let analyser = null;
let dataArray = null;
let visualizerReady = false;
let lastVolumeBeforeMute = 0.7;

const savedVolume = localStorage.getItem(VOLUME_KEY);
if (savedVolume !== null) {
  audio.volume = Number(savedVolume);
  volumeSlider.value = savedVolume;
} else {
  audio.volume = Number(volumeSlider.value);
}

// Direkte HTML-Audioausgabe verwenden. Das zusätzliche Web-Audio-Routing kann in
// manchen Browsern/Sitzungen Audio-Ausgabe oder Source-Verbindung blockieren.
visualizerReady = false;

audio.addEventListener("loadstart", () => {
  if (currentStation) {
    statusTextEl.textContent = "Verbinde mit Stream...";
    statusBadgeEl.textContent = "BUFFER";
  }
});

audio.addEventListener("waiting", () => {
  if (currentStation) {
    statusTextEl.textContent = "Stream wird gepuffert...";
    statusBadgeEl.textContent = "BUFFER";
  }
});

audio.addEventListener("playing", () => {
  if (currentStation) {
    statusTextEl.textContent = "Stream läuft live.";
    statusBadgeEl.textContent = "ON AIR";
    updateFooter();
  }
});

audio.addEventListener("pause", () => {
  updateFooter();
});

audio.addEventListener("error", () => {
  if (!currentStation) return;
  const codes = {
    1: "Wiedergabe wurde abgebrochen.",
    2: "Netzwerkfehler beim Laden des Streams.",
    3: "Der Stream konnte nicht dekodiert werden.",
    4: "Das Audioformat wird nicht unterstützt."
  };
  statusTextEl.textContent = codes[audio.error?.code] || "Der Stream konnte nicht geladen werden.";
  statusBadgeEl.textContent = "ERROR";
  footerNowPlayingEl.textContent = `Fehler beim Laden von ${currentStation.name}`;
});

function toggleDrawer(forceState) {
  const nextOpen = typeof forceState === "boolean" ? forceState : sideDrawer.hidden;
  sideDrawer.hidden = !nextOpen;
  menuBtn.setAttribute("aria-expanded", String(nextOpen));
}

function updateOnlyFavsButton() {
  onlyFavsBtn.textContent = onlyFavorites ? "★ Nur Favoriten: AN" : "★ Nur Favoriten: AUS";
  onlyFavsBtn.classList.toggle("is-active", onlyFavorites);
}

function updateFooter() {
  if (!currentStation || audio.paused) {
    footerNowPlayingEl.textContent = "Standby – kein Stream aktiv";
    return;
  }
  const vizMode = visualizerReady ? "Live Audio API" : "Wave Fallback";
  footerNowPlayingEl.textContent = `Läuft: ${currentStation.name} (${currentStation.freq}) • ${vizMode}`;
}

function initVisualizer() {
  if (visualizerReady) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContextClass();
    const source = audioCtx.createMediaElementSource(audio);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 64;
    dataArray = new Uint8Array(analyser.frequencyBinCount);
    source.connect(analyser);
    analyser.connect(audioCtx.destination);
    visualizerReady = true;
  } catch (err) {
    visualizerReady = false;
  }
}

function drawVisualizer() {
  requestAnimationFrame(drawVisualizer);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const barCount = 32;
  const gap = 4;
  const barWidth = (canvas.width - gap * (barCount - 1)) / barCount;

  if (visualizerReady && !audio.paused) {
    analyser.getByteFrequencyData(dataArray);
  }

  for (let i = 0; i < barCount; i++) {
    let value = 0;

    if (!audio.paused) {
      if (visualizerReady && dataArray && dataArray[i] > 0) {
        value = dataArray[i] / 255;
      } else {
        value = (Math.sin(Date.now() / 170 + i * 0.45) + 1) * 0.32 + 0.12;
      }
    }

    const barHeight = Math.max(3, value * (canvas.height - 6));
    const x = i * (barWidth + gap);
    const y = canvas.height - barHeight;

    const grad = ctx.createLinearGradient(0, y, 0, canvas.height);
    grad.addColorStop(0, "#b8ff66");
    grad.addColorStop(0.55, "#29b6e6");
    grad.addColorStop(1, "#1363a6");

    ctx.fillStyle = grad;
    ctx.fillRect(x, y, barWidth, barHeight);
  }
}

function getSortedFilteredStations() {
  const q = searchQuery.trim().toLowerCase();

  return [...stations]
    .filter((s) => {
      if (onlyFavorites && !favorites.includes(s.id)) return false;
      if (countryFilterValue !== "all" && s.country !== countryFilterValue) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.genre.toLowerCase().includes(q) ||
        s.freq.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const aFav = favorites.includes(a.id) ? 1 : 0;
      const bFav = favorites.includes(b.id) ? 1 : 0;
      return bFav - aFav;
    });
}

function toggleFavorite(stationId, event) {
  event.stopPropagation();
  if (favorites.includes(stationId)) {
    favorites = favorites.filter((id) => id !== stationId);
  } else {
    favorites.push(stationId);
  }
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
  renderStations();
}

function renderStations() {
  stationList.innerHTML = "";
  const visible = getSortedFilteredStations();

  if (visible.length === 0) {
    const empty = document.createElement("div");
    empty.className = "slopfm-empty";
    empty.textContent = onlyFavorites
      ? "Keine Favoriten für den aktuellen Filter gefunden."
      : "Kein passender Sender gefunden.";
    stationList.appendChild(empty);
    return;
  }

  visible.forEach((station) => {
    const isFav = favorites.includes(station.id);
    const card = document.createElement("div");
    card.className = "station-card";
    card.dataset.id = station.id;
    if (currentStation && currentStation.id === station.id) {
      card.classList.add("is-active");
    }

    card.innerHTML = `
      <span class="station-card__info">
        <strong class="station-card__name">${station.name}</strong>
        <small class="station-card__genre">${station.genre}</small>
      </span>
      <span class="station-card__right">
        <span class="station-card__freq">${station.freq}</span>
        <button type="button" class="station-card__fav ${isFav ? "is-fav" : ""}" title="Favorit">
          ${isFav ? "★" : "☆"}
        </button>
      </span>
    `;

    card.addEventListener("click", () => selectAndPlay(station));
    card.querySelector(".station-card__fav").addEventListener("click", (e) => toggleFavorite(station.id, e));
    stationList.appendChild(card);
  });
}

async function selectAndPlay(station) {
  currentStation = station;
  lastActiveStation = station;
  renderStations();
  stationNameEl.textContent = station.name;
  stationFreqEl.textContent = station.freq;
  stationGenreEl.textContent = station.genre.toUpperCase();
  statusTextEl.textContent = "Verbinde mit Stream...";
  statusBadgeEl.textContent = "BUFFER";
  updateFooter();

  initVisualizer();

  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  audio.src = station.url;
  audio.muted = false;
  audio.preload = "auto";

  try {
    await audio.play();
  } catch (err) {
    statusTextEl.textContent = err.name === "NotAllowedError"
      ? "Bitte erneut auf Play oder Sender drücken."
      : "Stream konnte nicht gestartet werden.";
    statusBadgeEl.textContent = "ERROR";
    footerNowPlayingEl.textContent = `Fehler beim Laden von ${station.name}`;
  }
}

function stopRadio() {
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  currentStation = null;
  renderStations();
  statusTextEl.textContent = "Wiedergabe gestoppt.";
  statusBadgeEl.textContent = "STANDBY";
  updateFooter();
}

function switchStation(step) {
  const list = getSortedFilteredStations();
  if (list.length === 0) return;

  if (!currentStation) {
    selectAndPlay(list[0]);
    return;
  }

  const idx = list.findIndex((s) => s.id === currentStation.id);
  const nextIdx = idx === -1 ? 0 : (idx + step + list.length) % list.length;
  selectAndPlay(list[nextIdx]);
}

async function loadStations() {
  try {
    const response = await fetch("stations.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const loadedStations = await response.json();
    if (!Array.isArray(loadedStations) || loadedStations.length === 0) throw new Error("Leere Senderliste");
    stations = loadedStations.map((station) => ({ ...station, country: station.country || inferCountry(station) }));
    countryStatus.textContent = `${stations.length} Sender in der lokalen Liste`;
    renderStations();
  } catch (err) {
    stations = FALLBACK_STATIONS.map((station) => ({ ...station }));
    countryStatus.textContent = "Lokale Fallback-Senderliste geladen";
    statusTextEl.textContent = "Senderliste nicht erreichbar – Fallback-Sender werden verwendet.";
    renderStations();
  }
}

function populateCountryFilter() {
  for (const [apiName, label] of EUROPEAN_COUNTRIES) {
    const option = document.createElement("option");
    option.value = apiName;
    option.textContent = label;
    countryFilter.appendChild(option);
  }
}

function inferCountry(station) {
  if (station.country) return station.country;
  const name = station.name.toLowerCase();
  const url = station.url.toLowerCase();
  if (name.includes("polsk") || name.includes("rmf") || name.includes("eska") || name.includes("vox fm") || url.includes(".pl")) return "Poland";
  if (name.includes("ndr") || name.includes("wdr") || name.includes("bayern") || name.includes("swr") || name.includes("radio bob") || name.includes("deutschland") || name.includes("ffh") || name.includes("fritz") || url.includes(".de")) return "Germany";
  return "International";
}

async function loadCountryStations(apiName, label) {
  countryStatus.textContent = `${label}: Sender werden geladen...`;
  try {
    const url = `https://de1.api.radio-browser.info/json/stations/bycountryexact/${encodeURIComponent(apiName)}?limit=50&hidebroken=true&order=clickcount&reverse=true`;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const fetched = await response.json();

    const seen = new Set(stations.map((s) => s.url));
    for (const item of fetched) {
      const streamUrl = item.url_resolved || item.url;
      if (!streamUrl || seen.has(streamUrl)) continue;
      seen.add(streamUrl);

      const idBase = (item.name || streamUrl)
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "");
      stations.push({
        id: `${apiName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${idBase || "station"}`,
        name: item.name || `${label} Sender`,
        freq: "Online",
        genre: (item.tags || "Pop / Radio").split(/[,:]/)[0].trim() || "Radio",
        url: streamUrl,
        country: apiName
      });
      if (stations.filter((s) => s.country === apiName).length >= 50) break;
    }

    const count = stations.filter((s) => s.country === apiName).length;
    countryStatus.textContent = `${label}: ${count} Sender verfügbar`;
    renderStations();
  } catch (error) {
    countryStatus.textContent = `${label}: Senderliste konnte nicht geladen werden`;
  }
}

menuBtn.addEventListener("click", () => toggleDrawer());

onlyFavsBtn.addEventListener("click", () => {
  onlyFavorites = !onlyFavorites;
  updateOnlyFavsButton();
  renderStations();
});

reloadStationsBtn.addEventListener("click", async () => {
  await loadStations();
  statusTextEl.textContent = "Senderliste aktualisiert.";
});

countryFilter.addEventListener("change", async () => {
  countryFilterValue = countryFilter.value;
  if (countryFilterValue === "all") {
    countryStatus.textContent = "Alle Länder werden angezeigt";
    renderStations();
    return;
  }

  const selected = EUROPEAN_COUNTRIES.find(([apiName]) => apiName === countryFilterValue);
  const label = selected ? selected[1] : countryFilterValue;
  await loadCountryStations(countryFilterValue, label);
  countryFilterValue = countryFilterValue;
  renderStations();
});

playBtn.addEventListener("click", () => {
  const target = currentStation || lastActiveStation || getSortedFilteredStations()[0];
  if (target) selectAndPlay(target);
});

stopBtn.addEventListener("click", stopRadio);

volumeSlider.addEventListener("input", (e) => {
  audio.volume = Number(e.target.value);
  if (audio.volume > 0) lastVolumeBeforeMute = audio.volume;
  localStorage.setItem(VOLUME_KEY, String(audio.volume));
});

searchInput.addEventListener("input", (e) => {
  searchQuery = e.target.value;
  renderStations();
});

document.addEventListener("keydown", (e) => {
  const isTyping = document.activeElement === searchInput;

  if (e.key === "Escape") {
    if (isTyping) {
      searchInput.blur();
      return;
    }
    if (!sideDrawer.hidden) {
      toggleDrawer(false);
    }
    return;
  }

  if (isTyping) return;

  if (e.key === "/") {
    e.preventDefault();
    searchInput.focus();
    return;
  }

  if (e.code === "Space") {
    e.preventDefault();
    if (currentStation && !audio.paused) {
      stopRadio();
    } else {
      const target = lastActiveStation || getSortedFilteredStations()[0];
      if (target) selectAndPlay(target);
    }
  } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
    e.preventDefault();
    switchStation(1);
  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
    e.preventDefault();
    switchStation(-1);
  } else if (e.key.toLowerCase() === "m") {
    if (audio.volume > 0) {
      lastVolumeBeforeMute = audio.volume;
      audio.volume = 0;
      volumeSlider.value = "0";
    } else {
      audio.volume = lastVolumeBeforeMute || 0.7;
      volumeSlider.value = String(audio.volume);
    }
    localStorage.setItem(VOLUME_KEY, String(audio.volume));
  }
});

let countryFilterValue = "all";

const EUROPEAN_COUNTRIES = [
  ["Albania", "Albanien"], ["Andorra", "Andorra"], ["Austria", "Österreich"],
  ["Belarus", "Belarus"], ["Belgium", "Belgien"], ["Bosnia and Herzegovina", "Bosnien und Herzegowina"],
  ["Bulgaria", "Bulgarien"], ["Croatia", "Kroatien"], ["Cyprus", "Zypern"],
  ["Czechia", "Tschechien"], ["Denmark", "Dänemark"], ["Estonia", "Estland"],
  ["Finland", "Finnland"], ["France", "Frankreich"], ["Germany", "Deutschland"],
  ["Greece", "Griechenland"], ["Hungary", "Ungarn"], ["Iceland", "Island"],
  ["Ireland", "Irland"], ["Italy", "Italien"], ["Kosovo", "Kosovo"],
  ["Latvia", "Lettland"], ["Liechtenstein", "Liechtenstein"], ["Lithuania", "Litauen"],
  ["Luxembourg", "Luxemburg"], ["Malta", "Malta"], ["The Republic Of Moldova", "Moldau"],
  ["Monaco", "Monaco"], ["Montenegro", "Montenegro"], ["The Netherlands", "Niederlande"],
  ["Republic Of North Macedonia", "Nordmazedonien"], ["Norway", "Norwegen"],
  ["Poland", "Polen"], ["Portugal", "Portugal"], ["Romania", "Rumänien"],
  ["The Russian Federation", "Russland"], ["San Marino", "San Marino"],
  ["Serbia", "Serbien"], ["Slovakia", "Slowakei"], ["Slovenia", "Slowenien"],
  ["Spain", "Spanien"], ["Sweden", "Schweden"], ["Switzerland", "Schweiz"],
  ["Türkiye", "Türkei"], ["Ukraine", "Ukraine"],
  ["The United Kingdom Of Great Britain And Northern Ireland", "Vereinigtes Königreich"]
];

const FALLBACK_STATIONS = [
  { id: "njoy", name: "N-JOY", freq: "94.2 FM", genre: "Pop / Charts", url: "https://icecast.ndr.de/ndr/njoy/live/mp3/128/stream.mp3", country: "Germany" },
  { id: "1live", name: "1LIVE", freq: "106.7 FM", genre: "Pop / Indie", url: "https://wdr-1live-live.icecastssl.wdr.de/wdr/1live/live/mp3/128/stream.mp3", country: "Germany" },
  { id: "groovesalad", name: "SomaFM Groove Salad", freq: "101.5 FM", genre: "Ambient / Chill", url: "https://ice1.somafm.com/groovesalad-128-mp3", country: "International" },
  { id: "deutschlandfunk", name: "Deutschlandfunk", freq: "Online", genre: "Information / Kultur", url: "https://st01.sslstream.dlf.de/dlf/01/128/mp3/stream.mp3?aggregator=web", country: "Germany" }
];

updateOnlyFavsButton();
loadStations();
populateCountryFilter();
drawVisualizer();