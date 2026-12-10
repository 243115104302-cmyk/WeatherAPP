const form = document.querySelector("#search-form");
const cityInput = document.querySelector("#city-input");
const searchButton = document.querySelector("#search-button");
const statusMessage = document.querySelector("#status-message");
const weatherContent = document.querySelector("#weather-content");
const mapCoords = document.querySelector("#map-coords");
const radarToggle = document.querySelector("#radar-toggle");
const radarLabel = document.querySelector("#radar-label");
const radarLegend = document.querySelector("#radar-legend");
const worldViewButton = document.querySelector("#world-view-button");
const soundToggle = document.querySelector("#sound-toggle");
const soundIcon = document.querySelector("#sound-icon");
const soundLabel = document.querySelector("#sound-label");

let weatherMap = null;
let weatherMarker = null;
let radarLayer = null;
let radarEnabled = true;

let audioCtx = null;
let soundEnabled = false;
let lastCurrentWeather = null;
let soundNodes = null;

const weatherDescriptions = {
  0: { label: "Clear sky", icon: "☀️" },
  1: { label: "Mainly clear", icon: "🌤️" },
  2: { label: "Partly cloudy", icon: "⛅" },
  3: { label: "Overcast", icon: "☁️" },
  45: { label: "Foggy", icon: "🌫️" },
  48: { label: "Rime fog", icon: "🌫️" },
  51: { label: "Light drizzle", icon: "🌦️" },
  53: { label: "Drizzle", icon: "🌦️" },
  55: { label: "Heavy drizzle", icon: "🌧️" },
  56: { label: "Freezing drizzle", icon: "🌧️" },
  57: { label: "Heavy freezing drizzle", icon: "🌧️" },
  61: { label: "Light rain", icon: "🌦️" },
  63: { label: "Rain", icon: "🌧️" },
  65: { label: "Heavy rain", icon: "🌧️" },
  66: { label: "Freezing rain", icon: "🌧️" },
  67: { label: "Heavy freezing rain", icon: "🌧️" },
  71: { label: "Light snow", icon: "🌨️" },
  73: { label: "Snow", icon: "🌨️" },
  75: { label: "Heavy snow", icon: "❄️" },
  77: { label: "Snow grains", icon: "❄️" },
  80: { label: "Rain showers", icon: "🌦️" },
  81: { label: "Heavy showers", icon: "🌧️" },
  82: { label: "Violent showers", icon: "⛈️" },
  85: { label: "Snow showers", icon: "🌨️" },
  86: { label: "Heavy snow showers", icon: "❄️" },
  95: { label: "Thunderstorm", icon: "⛈️" },
  96: { label: "Thunderstorm with hail", icon: "⛈️" },
  99: { label: "Thunderstorm with heavy hail", icon: "⛈️" }
};

function getWeather(code) {
  return weatherDescriptions[code] || { label: "Weather unavailable", icon: "🌡️" };
}

function setStatus(message, isError) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("is-error", isError);
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Weather data is temporarily unavailable. Please try again.");
  }
  return response.json();
}

function formatNumber(value) {
  return Math.round(value);
}

function renderHourly(hourly, currentTime) {
  const strip = document.querySelector("#hourly-grid");
  strip.replaceChildren();

  if (!hourly || !hourly.time) {
    return;
  }

  const startIndex = Math.max(0, hourly.time.findIndex((t) => t >= currentTime.slice(0, 13)));
  const sliceEnd = Math.min(hourly.time.length, startIndex + 12);

  for (let i = startIndex; i < sliceEnd; i += 1) {
    const isNow = i === startIndex;
    const weather = getWeather(hourly.weather_code[i]);
    const item = document.createElement("div");
    item.className = isNow ? "hourly-item is-now" : "hourly-item";

    const timeEl = document.createElement("span");
    timeEl.className = "hourly-time";
    timeEl.textContent = isNow ? "Now" : hourly.time[i].slice(11, 16);

    const iconEl = document.createElement("span");
    iconEl.className = "hourly-icon";
    iconEl.setAttribute("aria-label", weather.label);
    iconEl.textContent = weather.icon;

    const tempEl = document.createElement("span");
    tempEl.className = "hourly-temp";
    tempEl.textContent = `${formatNumber(hourly.temperature_2m[i])}°`;

    item.append(timeEl, iconEl, tempEl);
    strip.append(item);
  }
}

function renderForecast(daily) {
  const grid = document.querySelector("#forecast-grid");
  grid.replaceChildren();

  const overallMin = Math.min(...daily.temperature_2m_min);
  const overallMax = Math.max(...daily.temperature_2m_max);
  const span = Math.max(1, overallMax - overallMin);

  daily.time.forEach((date, index) => {
    const weather = getWeather(daily.weather_code[index]);
    const minTemp = daily.temperature_2m_min[index];
    const maxTemp = daily.temperature_2m_max[index];

    const row = document.createElement("article");
    row.className = "forecast-row";

    const dayName = document.createElement("span");
    dayName.className = "forecast-name";
    dayName.textContent = index === 0
      ? "Today"
      : new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" })
        .format(new Date(`${date}T12:00:00Z`));

    const icon = document.createElement("span");
    icon.className = "forecast-icon";
    icon.setAttribute("aria-label", weather.label);
    icon.textContent = weather.icon;

    const condition = document.createElement("span");
    condition.className = "forecast-condition";
    condition.textContent = weather.label;

    const low = document.createElement("span");
    low.className = "forecast-low";
    low.textContent = `${formatNumber(minTemp)}°`;

    const barTrack = document.createElement("div");
    barTrack.className = "temp-bar-track";
    const barFill = document.createElement("div");
    barFill.className = "temp-bar-fill";
    const leftPct = ((minTemp - overallMin) / span) * 100;
    const widthPct = Math.max(12, ((maxTemp - minTemp) / span) * 100);
    barFill.style.left = `${leftPct}%`;
    barFill.style.width = `${Math.min(100 - leftPct, widthPct)}%`;
    barTrack.append(barFill);

    const high = document.createElement("span");
    high.className = "forecast-high";
    high.textContent = `${formatNumber(maxTemp)}°`;

    row.append(dayName, icon, condition, low, barTrack, high);
    grid.append(row);
  });
}

async function syncRadarLayer() {
  if (!weatherMap) {
    return;
  }

  if (!radarEnabled) {
    if (radarLayer && weatherMap.hasLayer(radarLayer)) {
      weatherMap.removeLayer(radarLayer);
    }
    radarLabel.textContent = "Radar off";
    radarLegend.classList.add("is-dimmed");
    return;
  }

  try {
    const data = await fetchJson("https://api.rainviewer.com/public/weather-maps.json");
    const frames = data.radar && data.radar.past;
    const latest = frames && frames[frames.length - 1];
    if (!latest || !data.host) {
      throw new Error("No radar frames");
    }

    const tileUrl = `${data.host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`;
    if (radarLayer) {
      radarLayer.setUrl(tileUrl);
    } else {
      radarLayer = L.tileLayer(tileUrl, {
        opacity: 0.65,
        maxNativeZoom: 7,
        maxZoom: 16,
        attribution: "Radar &copy; RainViewer"
      });
    }

    if (!weatherMap.hasLayer(radarLayer)) {
      radarLayer.addTo(weatherMap);
    }
    radarLabel.textContent = "Live radar";
    radarLegend.classList.remove("is-dimmed");
  } catch {
    radarLabel.textContent = "Radar unavailable";
    radarLegend.classList.add("is-dimmed");
  }
}

radarToggle.addEventListener("click", () => {
  radarEnabled = !radarEnabled;
  radarToggle.classList.toggle("is-active", radarEnabled);
  radarToggle.setAttribute("aria-pressed", String(radarEnabled));
  syncRadarLayer();
});

function createWeatherPin(icon, temp) {
  return L.divIcon({
    className: "weather-map-pin",
    html: `<span class="map-pin-pill"><span>${icon}</span><span>${temp}°</span></span>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -18]
  });
}

function initWorldMap() {
  if (typeof L === "undefined" || weatherMap) {
    return;
  }

  weatherMap = L.map("weather-map", {
    zoomControl: true,
    scrollWheelZoom: false,
    worldCopyJump: true
  }).setView([20, 0], 2);

  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    {
      attribution: "Tiles &copy; Esri",
      maxZoom: 16
    }
  ).addTo(weatherMap);

  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    {
      maxZoom: 16
    }
  ).addTo(weatherMap);

  weatherMap.on("click", (event) => {
    const { lat, lng } = event.latlng;
    const normalizedLon = ((((lng + 180) % 360) + 360) % 360) - 180;
    showWeatherByCoords(lat, normalizedLon);
  });

  syncRadarLayer();
}

worldViewButton.addEventListener("click", () => {
  initWorldMap();
  if (weatherMap) {
    weatherMap.setView([20, 0], 2);
  }
});

function updateWeatherMap(location, forecast, currentWeather, zoomLevel = 8) {
  const lat = location.latitude;
  const lon = location.longitude;
  const temp = formatNumber(forecast.current.temperature_2m);
  mapCoords.textContent = `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`;

  initWorldMap();
  if (!weatherMap) {
    return;
  }

  weatherMap.setView([lat, lon], zoomLevel);

  const popupContent = document.createElement("div");
  popupContent.className = "map-popup-card";

  const iconEl = document.createElement("span");
  iconEl.className = "map-popup-icon";
  iconEl.textContent = currentWeather.icon;

  const infoEl = document.createElement("div");
  const cityEl = document.createElement("div");
  cityEl.className = "map-popup-city";
  cityEl.textContent = location.name;

  const metaEl = document.createElement("div");
  metaEl.className = "map-popup-meta";
  metaEl.textContent = `${temp}°C · ${currentWeather.label} · Wind ${formatNumber(forecast.current.wind_speed_10m)} km/h`;

  infoEl.append(cityEl, metaEl);
  popupContent.append(iconEl, infoEl);

  const pinIcon = createWeatherPin(currentWeather.icon, temp);
  if (weatherMarker) {
    weatherMarker.setLatLng([lat, lon]).setIcon(pinIcon);
  } else {
    weatherMarker = L.marker([lat, lon], { icon: pinIcon }).addTo(weatherMap);
  }

  weatherMarker.bindPopup(popupContent, { className: "weather-map-popup" }).openPopup();
  syncRadarLayer();
  requestAnimationFrame(() => {
    weatherMap.invalidateSize();
  });
}

async function reverseGeocode(lat, lon) {
  try {
    const url = new URL("https://api.bigdatacloud.net/data/reverse-geocode-client");
    url.search = new URLSearchParams({
      latitude: lat.toFixed(4),
      longitude: lon.toFixed(4),
      localityLanguage: "en"
    });
    const data = await fetchJson(url);
    const name = data.city || data.locality || data.principalSubdivision || data.countryName;
    if (name) {
      return {
        name,
        admin1: data.principalSubdivision && data.principalSubdivision !== name ? data.principalSubdivision : "",
        country: data.countryName && data.countryName !== name ? data.countryName : "",
        latitude: lat,
        longitude: lon
      };
    }
  } catch {
    // Fall back to coordinate label when offline/ocean
  }

  return {
    name: `Selected location (${lat.toFixed(2)}°, ${lon.toFixed(2)}°)`,
    admin1: "",
    country: "",
    latitude: lat,
    longitude: lon
  };
}

function renderDayPlanner(current, hourly) {
  const bestWindowEl = document.querySelector("#best-window");
  const bestWindowDetailEl = document.querySelector("#best-window-detail");
  const umbrellaEl = document.querySelector("#umbrella-check");
  const umbrellaDetailEl = document.querySelector("#umbrella-detail");
  const wearEl = document.querySelector("#wear-advice");
  const wearDetailEl = document.querySelector("#wear-detail");

  const startIndex = Math.max(0, hourly.time.findIndex((t) => t >= current.time.slice(0, 13)));
  const endIndex = Math.min(hourly.time.length, startIndex + 12);

  let bestScore = Infinity;
  let bestIdx = startIndex;

  for (let i = startIndex; i < endIndex - 1; i += 1) {
    const rainProb = ((hourly.precipitation_probability[i] || 0) + (hourly.precipitation_probability[i + 1] || 0)) / 2;
    const temp = (hourly.temperature_2m[i] + hourly.temperature_2m[i + 1]) / 2;
    const wind = ((hourly.wind_speed_10m[i] || 0) + (hourly.wind_speed_10m[i + 1] || 0)) / 2;
    const score = rainProb * 3 + Math.abs(temp - 21) * 1.5 + wind * 0.5;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  const winStart = hourly.time[bestIdx]?.slice(11, 16) || "Now";
  const winEnd = hourly.time[Math.min(bestIdx + 2, hourly.time.length - 1)]?.slice(11, 16) || "";
  const winTemp = formatNumber(hourly.temperature_2m[bestIdx] ?? current.temperature_2m);
  const winRain = hourly.precipitation_probability[bestIdx] ?? 0;

  bestWindowEl.textContent = winEnd ? `${winStart} – ${winEnd}` : winStart;
  bestWindowDetailEl.textContent = `Around ${winTemp}°C · ${winRain}% rain chance`;

  let rainHourIdx = -1;
  let maxRainProb = 0;
  for (let i = startIndex; i < endIndex; i += 1) {
    const prob = hourly.precipitation_probability[i] || 0;
    if (prob > maxRainProb) {
      maxRainProb = prob;
    }
    if (rainHourIdx === -1 && prob >= 40) {
      rainHourIdx = i;
    }
  }

  if (current.precipitation > 0) {
    umbrellaEl.textContent = "Bring an umbrella";
    umbrellaDetailEl.textContent = `Currently raining (${current.precipitation} mm/h)`;
  } else if (rainHourIdx !== -1) {
    umbrellaEl.textContent = "Pack an umbrella";
    umbrellaDetailEl.textContent = `Rain likely around ${hourly.time[rainHourIdx].slice(11, 16)} (${hourly.precipitation_probability[rainHourIdx]}%)`;
  } else {
    umbrellaEl.textContent = "No umbrella needed";
    umbrellaDetailEl.textContent = `Peak rain chance ${maxRainProb}% next 12h`;
  }

  const feels = current.apparent_temperature;
  if (feels <= 5) {
    wearEl.textContent = "Heavy coat & layers";
  } else if (feels <= 14) {
    wearEl.textContent = "Jacket or sweater";
  } else if (feels <= 22) {
    wearEl.textContent = "Light layers";
  } else if (feels <= 29) {
    wearEl.textContent = "Breathable t-shirt";
  } else {
    wearEl.textContent = "Lightest clothing & water";
  }

  const windNote = current.wind_speed_10m >= 25 ? "Breezy wind — windbreaker helps" : "Calm to light breeze";
  wearDetailEl.textContent = `Feels like ${formatNumber(feels)}°C · ${windNote}`;
}

async function renderWeatherForLocation(location, zoomLevel = 8) {
  const forecastUrl = new URL("https://api.open-meteo.com/v1/forecast");
  forecastUrl.search = new URLSearchParams({
    latitude: location.latitude,
    longitude: location.longitude,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m",
    hourly: "temperature_2m,precipitation_probability,weather_code,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min",
    temperature_unit: "celsius",
    wind_speed_unit: "kmh",
    precipitation_unit: "mm",
    timezone: "auto",
    forecast_days: "5"
  });
  const forecast = await fetchJson(forecastUrl);
  const currentWeather = getWeather(forecast.current.weather_code);

  document.querySelector("#city-name").textContent = [location.name, location.admin1, location.country]
    .filter((part, index, parts) => part && parts.indexOf(part) === index)
    .join(", ");
  document.querySelector("#local-date").textContent = new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: forecast.timezone
  }).format(new Date());
  document.querySelector("#current-icon").textContent = currentWeather.icon;
  document.querySelector("#current-temperature").textContent = `${formatNumber(forecast.current.temperature_2m)}°`;
  document.querySelector("#current-condition").textContent = currentWeather.label;
  document.querySelector("#high-low").textContent =
    `H: ${formatNumber(forecast.daily.temperature_2m_max[0])}°  ·  L: ${formatNumber(forecast.daily.temperature_2m_min[0])}°`;
  document.querySelector("#feels-like").textContent = `${formatNumber(forecast.current.apparent_temperature)}°`;
  document.querySelector("#humidity").textContent = `${forecast.current.relative_humidity_2m}%`;
  document.querySelector("#wind").textContent = `${formatNumber(forecast.current.wind_speed_10m)} km/h`;
  document.querySelector("#rain").textContent = `${forecast.current.precipitation} mm`;
  renderDayPlanner(forecast.current, forecast.hourly);
  renderHourly(forecast.hourly, forecast.current.time);
  renderForecast(forecast.daily);
  weatherContent.hidden = false;
  updateWeatherMap(location, forecast, currentWeather, zoomLevel);
  lastCurrentWeather = forecast.current;
  if (soundEnabled) {
    updateSoundscape(lastCurrentWeather);
  }
  setStatus(`Showing live weather for ${location.name}.`, false);
}

function createNoiseBuffer(ctx) {
  const bufferSize = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < bufferSize; i += 1) {
    const white = Math.random() * 2 - 1;
    data[i] = (lastOut + 0.04 * white) / 1.04;
    lastOut = data[i];
  }
  return buffer;
}

function ensureAudioGraph() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  if (soundNodes) {
    return;
  }

  const masterGain = audioCtx.createGain();
  masterGain.gain.value = 0;
  masterGain.connect(audioCtx.destination);

  const noiseBuffer = createNoiseBuffer(audioCtx);

  const windSource = audioCtx.createBufferSource();
  windSource.buffer = noiseBuffer;
  windSource.loop = true;
  const windFilter = audioCtx.createBiquadFilter();
  windFilter.type = "bandpass";
  windFilter.frequency.value = 320;
  windFilter.Q.value = 1.6;
  const windGain = audioCtx.createGain();
  windGain.gain.value = 0.08;
  windSource.connect(windFilter).connect(windGain).connect(masterGain);
  windSource.start();

  const rainSource = audioCtx.createBufferSource();
  rainSource.buffer = noiseBuffer;
  rainSource.loop = true;
  const rainFilter = audioCtx.createBiquadFilter();
  rainFilter.type = "highpass";
  rainFilter.frequency.value = 1200;
  const rainGain = audioCtx.createGain();
  rainGain.gain.value = 0;
  rainSource.connect(rainFilter).connect(rainGain).connect(masterGain);
  rainSource.start();

  const padOsc1 = audioCtx.createOscillator();
  const padOsc2 = audioCtx.createOscillator();
  padOsc1.type = "sine";
  padOsc2.type = "sine";
  padOsc1.frequency.value = 261.63;
  padOsc2.frequency.value = 329.63;
  const padGain = audioCtx.createGain();
  padGain.gain.value = 0;
  padOsc1.connect(padGain);
  padOsc2.connect(padGain);
  padGain.connect(masterGain);
  padOsc1.start();
  padOsc2.start();

  soundNodes = { masterGain, windFilter, windGain, rainGain, padGain };
}

function updateSoundscape(current) {
  ensureAudioGraph();
  const now = audioCtx.currentTime;
  const code = current ? current.weather_code : 0;
  const windSpeed = current ? current.wind_speed_10m : 10;
  const isRainy = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(code)
    || (current && current.precipitation > 0);
  const isStorm = [82, 95, 96, 99].includes(code);

  const windLevel = Math.min(0.45, 0.06 + (windSpeed / 60) * 0.35);
  const windFreq = Math.min(750, 220 + windSpeed * 9);
  const rainLevel = isStorm ? 0.32 : isRainy ? 0.2 : 0;
  const padLevel = isRainy ? 0.008 : 0.025;

  soundNodes.masterGain.gain.setTargetAtTime(0.65, now, 0.4);
  soundNodes.windGain.gain.setTargetAtTime(windLevel, now, 0.5);
  soundNodes.windFilter.frequency.setTargetAtTime(windFreq, now, 0.5);
  soundNodes.rainGain.gain.setTargetAtTime(rainLevel, now, 0.5);
  soundNodes.padGain.gain.setTargetAtTime(padLevel, now, 0.5);

  soundIcon.textContent = "🔊";
  soundLabel.textContent = isStorm
    ? "Storm audio"
    : isRainy
      ? "Rain & wind"
      : windSpeed > 25
        ? "Breezy wind"
        : "Ambient sky";
}

function stopSoundscape() {
  if (audioCtx && soundNodes) {
    soundNodes.masterGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.25);
  }
  soundIcon.textContent = "🔇";
  soundLabel.textContent = "Soundscape";
}

soundToggle.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundToggle.classList.toggle("is-playing", soundEnabled);
  soundToggle.setAttribute("aria-pressed", String(soundEnabled));
  if (soundEnabled) {
    updateSoundscape(lastCurrentWeather);
  } else {
    stopSoundscape();
  }
});

async function showWeather(city) {
  const geocodingUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
  geocodingUrl.search = new URLSearchParams({
    name: city,
    count: "1",
    language: "en",
    format: "json"
  });
  const locations = await fetchJson(geocodingUrl);
  const location = locations.results && locations.results[0];
  if (!location) {
    throw new Error(`We couldn't find "${city}". Check the spelling and try again.`);
  }

  await renderWeatherForLocation(location, 8);
}

async function showWeatherByCoords(lat, lon) {
  setStatus("Checking weather at selected location…", false);
  try {
    const location = await reverseGeocode(lat, lon);
    const zoomLevel = weatherMap ? Math.max(weatherMap.getZoom(), 6) : 6;
    await renderWeatherForLocation(location, zoomLevel);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Something went wrong. Please try again.", true);
  }
}

initWorldMap();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const city = cityInput.value.trim();
  if (!city) {
    setStatus("Enter a city name to see its weather.", true);
    cityInput.focus();
    return;
  }

  searchButton.disabled = true;
  searchButton.querySelector("span").textContent = "Searching…";
  setStatus("Looking outside…", false);
  try {
    await showWeather(city);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Something went wrong. Please try again.", true);
  } finally {
    searchButton.disabled = false;
    searchButton.querySelector("span").textContent = "Search";
  }
});
