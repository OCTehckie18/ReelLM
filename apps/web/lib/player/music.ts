"use client";
import type { MusicTrack } from "@reellm/core";

const BASE_GAIN = 0.35;
/** Music drops to 25% under narration: 200 ms attack, 400 ms release (DESIGN §7, FR-4.2). */
const DUCK_RATIO = 0.25;

/**
 * One shared music player for the feed. Created lazily on the first user gesture,
 * because browsers block audio until then (DESIGN §7 "Tap for sound").
 */
export class MusicEngine {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private el: HTMLAudioElement | null = null;
  private current: string | null = null;
  private muted = false;
  private ducked = false;

  async enable(): Promise<void> {
    if (this.ctx) {
      await this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    this.el = new Audio();
    this.el.loop = true;
    this.el.preload = "auto";
    const src = this.ctx.createMediaElementSource(this.el);
    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0;
    src.connect(this.gain).connect(this.ctx.destination);
    await this.ctx.resume();
  }

  get enabled(): boolean {
    return !!this.ctx;
  }

  play(track: MusicTrack | null): void {
    if (!this.el || !track) return this.pause();
    const url = `/music/${encodeURIComponent(track.file)}`;
    if (this.current !== url) {
      this.current = url;
      this.el.src = url;
    }
    void this.el.play().catch(() => {});
    this.apply(0.6);
  }

  pause(): void {
    this.el?.pause();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.apply(0.2);
  }

  duck(on: boolean): void {
    if (this.ducked === on) return;
    this.ducked = on;
    this.apply(on ? 0.2 : 0.4);
  }

  private apply(seconds: number): void {
    if (!this.ctx || !this.gain) return;
    const target = this.muted ? 0 : this.ducked ? BASE_GAIN * DUCK_RATIO : BASE_GAIN;
    const now = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(this.gain.gain.value, now);
    this.gain.gain.linearRampToValueAtTime(target, now + seconds);
  }

  destroy(): void {
    this.el?.pause();
    void this.ctx?.close();
    this.ctx = null;
  }
}
