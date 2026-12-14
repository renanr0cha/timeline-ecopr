import {
  irccText,
  irccTextInSentence,
  parseIrccDuration,
  parseIrccPeople,
  valueAfterLabel,
} from '../../src/i18n/ircc-text';
import { localizedSiteUrl } from '../../src/lib/env';

const NNBSP = ' ';

describe("IRCC's own wording", () => {
  it('parses durations and people counts as IRCC writes them', () => {
    expect(parseIrccDuration('About 1 month left')).toEqual({
      qualifier: 'about',
      amount: 1,
      unit: 'month',
      left: true,
    });
    expect(parseIrccDuration('More than 10 years')).toMatchObject({
      qualifier: 'more_than',
      amount: 10,
    });
    expect(parseIrccDuration('37 days')).toMatchObject({
      qualifier: 'exact',
      amount: 37,
      unit: 'day',
    });
    expect(parseIrccDuration('Between 30 and 40 days')).toBeNull();
    expect(parseIrccPeople('About 48,200 people ahead of you')).toEqual({
      qualifier: 'about',
      count: 48200,
      kind: 'ahead',
    });
    expect(parseIrccPeople('About 14,700 people waiting')).toMatchObject({ kind: 'waiting' });
    expect(parseIrccPeople('About 48,200 people')).toMatchObject({ kind: 'count' });
  });

  it('is shown as published in English', () => {
    for (const text of [
      'About 1 month left',
      'About 48,200 people ahead of you',
      'Not enough data',
      'Odd text',
    ]) {
      expect(irccText(text, 'en')).toBe(text);
    }
    expect(irccText(null, 'fr')).toBeNull();
  });

  it.each([
    ['About 1 month left', 'Environ 1\u00a0mois restant'],
    ['About 2 months left', 'Environ 2\u00a0mois restants'],
    ['6 months', '6\u00a0mois'],
    ['6 months left', '6\u00a0mois restants'],
    ['Less than 1 month left', 'Moins d’un mois restant'],
    ['More than 10 years', 'Plus de 10\u00a0ans'],
    ['1 year', '1\u00a0an'],
    ['37 days', '37\u00a0jours'],
    ['1 day', '1\u00a0jour'],
    ['3 weeks', '3\u00a0semaines'],
    ['Less than 1 week', 'Moins d’une semaine'],
    ['About 48,200 people ahead of you', `Environ 48${NNBSP}200\u00a0personnes devant vous`],
    ['Less than 100 people ahead of you', 'Moins de 100\u00a0personnes devant vous'],
    ['About 14,700 people waiting', `Environ 14${NNBSP}700\u00a0personnes en attente`],
    ['About 1 person ahead of you', 'Environ 1\u00a0personne devant vous'],
    ['Not enough data', 'Données insuffisantes'],
    ['No data available', 'Aucune donnée disponible'],
    [
      'We need more time to process your application.',
      'Nous avons besoin de plus de temps pour traiter votre demande',
    ],
  ])('French: %s -> %s', (english, french) => {
    expect(irccText(english, 'fr')).toBe(french);
  });

  it('keeps IRCC English for wording it does not recognise (never guessed)', () => {
    expect(irccText('Between 30 and 40 days', 'fr')).toBe('Between 30 and 40 days');
    expect(irccTextInSentence('Between 30 and 40 days', 'fr')).toBe('Between 30 and 40 days');
  });

  it('lower-cases a recognised value for the middle of a sentence', () => {
    expect(irccTextInSentence('About 6 months', 'fr')).toBe('environ 6\u00a0mois');
    expect(irccTextInSentence('About 6 months', 'en')).toBe('about 6 months');
  });
});

describe('French pages of the website', () => {
  it.each([
    ['https://prcanada.northedge.app/privacy', 'https://prcanada.northedge.app/fr/privacy'],
    ['https://prcanada.northedge.app/support', 'https://prcanada.northedge.app/fr/support'],
    ['https://prcanada.northedge.app', 'https://prcanada.northedge.app/fr'],
    ['https://prcanada.northedge.app/', 'https://prcanada.northedge.app/fr'],
    ['https://example.app/privacy?x=1#top', 'https://example.app/fr/privacy?x=1#top'],
    ['https://example.app/fr/privacy', 'https://example.app/fr/privacy'],
    ['http://localhost:8080/support', 'http://localhost:8080/fr/support'],
  ])('%s -> %s', (english, french) => {
    expect(localizedSiteUrl(english, 'fr')).toBe(french);
  });

  it('leaves English, empty and unusual URLs alone', () => {
    expect(localizedSiteUrl('https://example.app/privacy', 'en')).toBe(
      'https://example.app/privacy'
    );
    expect(localizedSiteUrl('', 'fr')).toBe('');
    expect(localizedSiteUrl('mailto:help@example.app', 'fr')).toBe('mailto:help@example.app');
    expect(localizedSiteUrl('https://example.app/france', 'fr')).toBe(
      'https://example.app/fr/france'
    );
  });
});

describe('a value after a label (Statistics)', () => {
  it('is lower case in French, except IRCC’s English kept as published', () => {
    const published = 'About 48,200 people waiting';
    expect(valueAfterLabel(published, published, 'en')).toBe(published);
    expect(valueAfterLabel(irccText(published, 'fr')!, published, 'fr')).toMatch(/^environ /);
    // Not recognised: IRCC's English text is shown as published, capital included
    const unknown = 'Processing times vary';
    expect(irccText(unknown, 'fr')).toBe(unknown);
    expect(valueAfterLabel(irccText(unknown, 'fr')!, unknown, 'fr')).toBe(unknown);
  });
});
