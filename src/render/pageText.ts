import { APACHE, APACHE_TEXT, CREDITS, type Credit } from '../content/credits';
import { PRIVACY, type TextSection } from '../content/privacy';
import { getLocale } from './locale';
import { t } from './uiStrings';

const creditSection = ({
  name,
  author,
  licence,
  licenceUrl,
  source,
  components,
  licenceText,
}: Credit): TextSection => ({
  heading: name,
  body: [
    author,
    licence,
    ...(licenceUrl ? [licenceUrl] : []),
    ...(source ? [t('sourceCode', { url: source })] : []),
    ...(components ? [components.join(', ')] : []),
    ...(licenceText ? ['', licenceText.trim()] : []),
  ].join('\n'),
});

export const pageText = (page: 'privacy' | 'licences'): readonly TextSection[] =>
  page === 'privacy'
    ? PRIVACY[getLocale()]
    : [...CREDITS.map(creditSection), { heading: APACHE, body: APACHE_TEXT.trim() }];
