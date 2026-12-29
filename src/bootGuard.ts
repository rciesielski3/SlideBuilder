// imported before Phaser so that errors thrown while later imports evaluate are caught; uses the DOM and system font only
import { detectLocale, setLocale } from './render/locale';
import { t } from './render/uiStrings';

let armed = true;
let message: HTMLElement | undefined;

const line = (text: string, style: string): HTMLElement => {
  const element = document.createElement('p');
  element.textContent = text;
  element.style.cssText = style;
  return element;
};

export const fail = (error: unknown): void => {
  if (!armed || message) return;
  // eslint-disable-next-line no-console -- a caught boot rejection would otherwise leave no trace for remote debugging
  console.error('the game could not start', error);
  message = document.createElement('div');
  // fixed, not in flow: #game fills the page and the body clips what follows it
  message.style.cssText =
    'position:fixed;top:0;right:0;bottom:0;left:0;z-index:1;display:flex;flex-direction:column;' +
    'align-items:center;justify-content:center;padding:16px;overflow:auto;text-align:center;' +
    'background:#bfe6ff;color:#1b2a4a;font-family:sans-serif';
  message.append(
    line(t('bootError.title'), 'margin:0 0 8px;font-size:22px;font-weight:bold'),
    line(t('bootError.advice'), 'margin:0 0 16px;font-size:16px'),
    line(error instanceof Error ? error.message : String(error), 'margin:0;font-size:12px;overflow-wrap:anywhere'),
    line(t('version', { value: APP_VERSION }), 'margin:4px 0 0;font-size:12px'),
  );
  document.body.append(message);
};

const onError = (event: ErrorEvent): void => {
  // browser notices such as "ResizeObserver loop limit exceeded" carry no error object
  const error: unknown = event.error;
  if (error !== null && error !== undefined) fail(error);
};

const onRejection = (event: PromiseRejectionEvent): void => {
  fail(event.reason);
};

export const disarm = (): void => {
  armed = false;
  window.removeEventListener('error', onError);
  window.removeEventListener('unhandledrejection', onRejection);
};

// the system language until boot() reads the saved one
setLocale(detectLocale(navigator.languages));
window.addEventListener('error', onError);
window.addEventListener('unhandledrejection', onRejection);
