import type { Outcome } from '../core';

const OUTCOMES: Readonly<Record<Outcome, string>> = {
  finished: 'Meta!',
  'flew-off': 'Wywrotka!',
  stalled: 'Utknął',
  timeout: 'Koniec czasu',
};

export const STRINGS = {
  exitHint: 'Naciśnij wstecz jeszcze raz, aby wyjść',
  replay: 'Jeszcze raz',
  build: 'Buduj',
  clearPrompt: 'Wyczyścić cały tor?',
  confirm: 'Wyczyść',
  cancel: 'Anuluj',
  score: 'Wynik',
  topSpeed: 'Maks.',
  speedUnit: 'km/h',
  hopCue: (bonus: number): string => `Hop! +${String(bonus)}`,
  dismountCue: (bonus: number): string => `Na nogi! +${String(bonus)}`,
  pieceCount: (count: number, max: number): string => `${String(count)}/${String(max)}`,
  outcome: OUTCOMES,
} as const;
