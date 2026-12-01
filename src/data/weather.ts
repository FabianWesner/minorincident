/** E28 authored weather. Campaign is one late-summer day; snow is replay-only. */
export const weatherKinds = ['clear', 'clouds', 'overcast', 'haze', 'fog', 'rain', 'thunderstorm', 'wind', 'snow', 'ash', 'none'] as const;
export type WeatherKind = (typeof weatherKinds)[number];
export interface WeatherPreset {
  rain: number;
  flakes: number;
  fog: number;
  wind: number;
  clouds: number;
}
export const weatherPresets: Record<WeatherKind, WeatherPreset> = {
  clear: { rain: 0, flakes: 0, fog: 0, wind: 0.12, clouds: 0 },
  clouds: { rain: 0, flakes: 0, fog: 0, wind: 0.2, clouds: 0.4 },
  overcast: { rain: 0, flakes: 0, fog: 0.08, wind: 0.25, clouds: 1 },
  haze: { rain: 0, flakes: 0, fog: 0.25, wind: 0.4, clouds: 0.15 },
  fog: { rain: 0, flakes: 0, fog: 1, wind: 0.05, clouds: 0.5 },
  rain: { rain: 1, flakes: 0, fog: 0.18, wind: 0.35, clouds: 0.85 },
  thunderstorm: { rain: 1, flakes: 0, fog: 0.22, wind: 0.8, clouds: 1 },
  wind: { rain: 0, flakes: 0, fog: 0, wind: 0.9, clouds: 0.3 },
  snow: { rain: 0, flakes: 1, fog: 0.15, wind: 0.25, clouds: 0.65 },
  ash: { rain: 0, flakes: 0.35, fog: 0.12, wind: 0.04, clouds: 0.1 },
  none: { rain: 0, flakes: 0, fog: 0.08, wind: 0, clouds: 0 },
};
export interface WeatherKey {
  tick: number;
  kind: WeatherKind;
  /** Seconds, smoothstep from the preceding key. */ blend?: number;
  preset?: Partial<WeatherPreset>;
}
/** Weather timelines of the sandbox scenarios (a level's own timeline is `LevelRules.weather.timeline`). */
export const weatherTimelines: Record<string, readonly WeatherKey[]> = {
  'weather-lab': weatherKinds.filter(k => k !== 'none').map((kind, i) => ({ tick: i * 600, kind })),
  'storm-street': [{ tick: 0, kind: 'thunderstorm' }],
};
export const weatherLabels: Record<WeatherKind, string> = {
  clear: '☀ Clear',
  clouds: '☁ Clouds',
  overcast: '☁ Overcast',
  haze: '◌ Haze',
  fog: '≋ Fog',
  rain: '☂ Rain',
  thunderstorm: 'ϟ Thunderstorm',
  wind: '≈ Wind',
  snow: '❄ Snow',
  ash: '⁙ Ash fall',
  none: 'Underground',
};
