import { useSyncExternalStore } from 'react';

/**
 * A short two-note chime for new orders, made in the browser (no sound file).
 * Browsers only allow sound after the person has clicked on the page once, so until then the
 * header button asks for that click.
 */
const KEY = 'mm-admin-sound';
let ctx: AudioContext | null = null;
let ready = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function soundOn() {
  return localStorage.getItem(KEY) !== 'off';
}

export function setSoundOn(on: boolean) {
  localStorage.setItem(KEY, on ? 'on' : 'off');
  if (on) unlockSound();
  emit();
}

function setReady(value: boolean) {
  if (ready !== value) {
    ready = value;
    emit();
  }
}

/** Call from a click or tap: lets the page play sound from now on. */
export function unlockSound() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'running') return setReady(true);
    void ctx.resume().then(() => setReady(ctx?.state === 'running'));
  } catch {
    /* this browser has no sound support */
  }
}

/** 'on' plays the chime, 'blocked' waits for a click, 'off' was turned off. */
export type SoundState = 'on' | 'blocked' | 'off';

export function useSound(): SoundState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (!soundOn() ? 'off' : ready ? 'on' : 'blocked'),
  );
}

export function chime() {
  if (!soundOn() || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  [784, 1175].forEach((freq, i) => {
    const start = t + i * 0.2;
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(start);
    osc.stop(start + 0.65);
  });
}
