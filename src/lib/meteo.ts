// Meteo del cantiere via Open-Meteo (gratuito, senza API key, CORS-friendly).
export interface MeteoNow { temp: number; code: number; wind: number }
export interface MeteoDay { date: string; code: number; tmax: number; tmin: number }
export interface Meteo { now: MeteoNow; days: MeteoDay[] }

export async function fetchMeteo(lat: number, lon: number): Promise<Meteo | null> {
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
      + `&current=temperature_2m,weather_code,wind_speed_10m`
      + `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=3`;
    const res = await fetch(u);
    if (!res.ok) return null;
    const j = await res.json();
    const time: string[] = j.daily?.time ?? [];
    return {
      now: { temp: j.current?.temperature_2m, code: j.current?.weather_code, wind: j.current?.wind_speed_10m },
      days: time.map((d, i) => ({
        date: d, code: j.daily.weather_code[i], tmax: j.daily.temperature_2m_max[i], tmin: j.daily.temperature_2m_min[i],
      })),
    };
  } catch {
    return null;
  }
}

// Codici WMO → emoji + etichetta italiana.
export function weatherLabel(code: number): { emoji: string; label: string } {
  if (code === 0) return { emoji: '☀️', label: 'Sereno' };
  if (code <= 2) return { emoji: '🌤️', label: 'Poco nuvoloso' };
  if (code === 3) return { emoji: '☁️', label: 'Coperto' };
  if (code === 45 || code === 48) return { emoji: '🌫️', label: 'Nebbia' };
  if (code >= 51 && code <= 57) return { emoji: '🌦️', label: 'Pioviggine' };
  if (code >= 61 && code <= 67) return { emoji: '🌧️', label: 'Pioggia' };
  if (code >= 71 && code <= 77) return { emoji: '🌨️', label: 'Neve' };
  if (code >= 80 && code <= 82) return { emoji: '🌦️', label: 'Rovesci' };
  if (code >= 85 && code <= 86) return { emoji: '🌨️', label: 'Rovesci di neve' };
  if (code >= 95) return { emoji: '⛈️', label: 'Temporale' };
  return { emoji: '🌡️', label: '—' };
}
