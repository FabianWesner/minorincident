/** Audio captions, noise rings and sound controls, including their DOM lifecycle and screen placement. */
import type { SoundPosition } from '../data/audioEvents';
import type { AudioSettings } from './types';
interface FeedbackHost {
  settings: AudioSettings;
  time(): number;
  available(): boolean;
  project(position: SoundPosition): { x: number; y: number };
  set(patch: Partial<AudioSettings>): void;
  background(): boolean;
  resume(): void;
}
export class AudioFeedback {
  readonly captions: { text: string; expires: number }[] = [];
  constructor(private readonly host: FeedbackHost) {}
  readonly captionElement = document.createElement('output');
  readonly captionStyle = document.createElement('style');
  readonly ringElement = document.createElement('div');
  readonly controls = document.createElement('details');
  readonly pauseElement = document.createElement('div');
  readonly rings: {
    position: SoundPosition;
    radius: number;
    expires: number;
    element: HTMLElement;
  }[] = [];
  mount(): void {
    this.captionElement.dataset.audioCaptions = '';
    this.captionElement.setAttribute('role', 'status');
    this.captionElement.setAttribute('aria-live', 'polite');
    this.captionElement.style.cssText =
      'position:fixed;left:50%;transform:translateX(-50%);color:#fff;background:#182333eb;padding:10px;border-radius:8px;font:16px sans-serif;pointer-events:none;white-space:pre-line';
    this.captionElement.hidden = true;
    this.captionStyle.textContent = `[data-audio-captions]{bottom:max(104px,var(--mission-caption-bottom,0px));width:max-content;max-width:90vw;box-sizing:border-box}
            @media(pointer:coarse){[data-audio-captions]{bottom:max(168px,var(--mission-caption-bottom,0px))}}
            @media(pointer:coarse) and (orientation:landscape){[data-audio-captions]{bottom:max(12px,var(--mission-caption-bottom,0px));max-width:calc(100vw - 360px)}}`;
    document.head.append(this.captionStyle);
    this.ringElement.dataset.noiseRings = '';
    this.ringElement.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden';
    if (__QA_HOOKS__) {
      this.controls.hidden = !new URLSearchParams(location.search).has('debug');
      this.controls.dataset.audioControls = '';
      this.controls.style.cssText =
        'position:fixed;top:96px;left:12px;background:#182333;color:white;padding:8px;font:14px sans-serif;max-width:250px';
      const summary = document.createElement('summary');
      summary.textContent = 'Sound';
      this.controls.append(summary);
      for (const [key, label] of [
        ['muted', 'Mute'],
        ['captions', 'Sound captions'],
        ['noiseRings', 'Noise rings'],
        ['mono', 'Mono audio'],
        ['haptics', 'Haptics'],
        ['tinnitus', 'Tinnitus effect'],
      ] as const) {
        const row = document.createElement('label'),
          input = document.createElement('input');
        row.style.display = 'block';
        input.type = 'checkbox';
        input.name = key;
        input.checked = this.host.settings[key];
        input.addEventListener('change', () => this.host.set({ [key]: input.checked }));
        row.append(input, label);
        this.controls.append(row);
      }
      document.body.append(this.controls);
    }
    this.pauseElement.dataset.audioPause = '';
    this.pauseElement.hidden = true;
    this.pauseElement.style.cssText =
      'position:fixed;inset:35% 20%;padding:24px;background:#182333ef;color:white;text-align:center;font:20px sans-serif;border-radius:12px';
    const text = document.createElement('p');
    text.textContent = 'Game paused';
    const button = document.createElement('button');
    button.textContent = 'Resume';
    button.addEventListener('click', () => {
      if (!this.host.background()) {
        this.host.resume();
        this.pauseElement.hidden = true;
      }
    });
    this.pauseElement.append(text, button);
    document.body.append(this.ringElement, this.captionElement, this.pauseElement);
  }
  caption(text: string, position?: SoundPosition, duration = 2): void {
    if (!this.host.settings.captions || !this.host.available()) return;
    let direction = '';
    if (position) {
      const p = this.host.project(position);
      direction = p.x < 0.4 ? 'left' : p.x > 0.6 ? 'right' : p.y < 0.4 ? 'ahead' : 'behind';
    }
    this.captions.push({ text: `[${text}${direction ? `, ${direction}` : ''}]`, expires: this.host.time() + duration });
    if (this.captions.length > 4) this.captions.shift();
    this.showCaptions();
  }
  showCaptions(): void {
    this.captionElement.textContent = this.captions.map(c => c.text).join('\n');
    this.captionElement.hidden = !this.host.settings.captions || !this.captions.length;
  }
  ring(position: SoundPosition, radius: number): void {
    if (!this.host.settings.noiseRings) return;
    const element = document.createElement('div');
    element.dataset.noiseRing = '';
    element.style.cssText =
      'position:absolute;border:2px solid #ffd670;border-radius:50%;transform:translate(-50%,-50%);box-sizing:border-box';
    this.ringElement.append(element);
    this.rings.push({ position: { ...position, y: 0 }, radius, expires: this.host.time() + 0.8, element });
    this.updateRings();
  }
  updateRings(): void {
    const t = this.host.time();
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      if (t >= r.expires) {
        r.element.remove();
        this.rings.splice(i, 1);
        continue;
      }
      const p = this.host.project(r.position),
        edge = this.host.project({ x: r.position.x + r.radius, z: r.position.z - r.radius });
      const size = Math.abs(edge.x - p.x) * innerWidth * 2;
      r.element.style.left = `${p.x * innerWidth}px`;
      r.element.style.top = `${p.y * innerHeight}px`;
      r.element.style.width = `${size}px`;
      r.element.style.height = `${size * 0.5}px`;
      r.element.style.opacity = String((r.expires - t) / 0.8);
    }
  }
  clearRings(): void {
    for (const r of this.rings) r.element.remove();
    this.rings.length = 0;
  }
  expireCaptions(t: number): void {
    let changed = false;
    for (let i = this.captions.length - 1; i >= 0; i--)
      if (this.captions[i].expires <= t) {
        this.captions.splice(i, 1);
        changed = true;
      }
    if (changed) this.showCaptions();
  }
}
