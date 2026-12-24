import { CREDITS } from '../content/credits';
import { PRIVACY, type TextSection } from '../content/privacy';
import { getLocale } from './locale';
import { t } from './uiStrings';

export const pageText = (page: 'privacy' | 'licences'): readonly TextSection[] =>
  page === 'privacy'
    ? PRIVACY[getLocale()]
    : CREDITS.map(({ name, author, licence, source, licenceText }) => ({
        heading: name,
        body: [author, licence, ...(source ? [t('sourceCode', { url: source })] : []), '', licenceText.trim()].join(
          '\n',
        ),
      }));
