export interface PreferencesLike {
  get(options: { key: string }): Promise<{ value: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
}

export const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

export const warn = (message: string): void => {
  // eslint-disable-next-line no-console -- failures must not reach the game; payload is never logged
  console.warn(message);
};
