import { t } from '../../src/i18n';
import { en } from '../../src/i18n/messages/en';
import { fr } from '../../src/i18n/messages/fr';
import { EntryType } from '../../src/types';
import { barItemA11yLabel } from '../../src/utils/a11y';
import { waitingForHeading } from '../../src/utils/insights';
import { CANONICAL_ORDER } from '../../src/utils/timeline-order';

describe('current step headings', () => {
  it('has a whole sentence for every milestone type, in both languages', () => {
    expect(CANONICAL_ORDER).toHaveLength(13);
    const headings = CANONICAL_ORDER.map((type: EntryType) => [
      // Every milestone recorded: the "results" / "to clear" wording
      waitingForHeading(type, CANONICAL_ORDER, 'en'),
      waitingForHeading(type, CANONICAL_ORDER, 'fr'),
    ]);
    expect(Object.fromEntries(CANONICAL_ORDER.map((type, i) => [type, headings[i]]))).toEqual({
      submission: [
        'Waiting to submit your application',
        'En attente de la présentation de votre demande',
      ],
      aor: [
        'Waiting for your acknowledgement of receipt (AOR)',
        'En attente de votre accusé de réception (AR)',
      ],
      biometrics_request: [
        'Waiting for your biometrics request',
        'En attente de votre demande de données biométriques',
      ],
      biometrics_complete: [
        'Waiting for your biometrics to be completed',
        'En attente de la prise de vos données biométriques',
      ],
      medicals_request: [
        'Waiting for your medical exam request',
        'En attente de votre demande d’examen médical',
      ],
      medicals_complete: [
        'Waiting for your medical exam results',
        'En attente des résultats de votre examen médical',
      ],
      background_start: [
        'Waiting for your background check to start',
        'En attente du début de votre vérification des antécédents',
      ],
      background_complete: [
        'Waiting for your background check to clear',
        'En attente de la fin de votre vérification des antécédents',
      ],
      additional_docs: [
        'Waiting to send additional documents',
        'En attente de l’envoi de documents supplémentaires',
      ],
      p1: [
        'Waiting for your first PR portal email (P1)',
        'En attente de votre premier courriel du portail RP (P1)',
      ],
      p2: [
        'Waiting for your second PR portal email (P2)',
        'En attente de votre deuxième courriel du portail RP (P2)',
      ],
      ecopr: ['Waiting for your eCOPR', 'En attente de votre CRP électronique'],
      pr_card: ['Waiting for your PR card', 'En attente de votre carte RP'],
    });
    for (const [english, french] of headings) {
      // Never a milestone label dropped into a template
      expect(english).not.toMatch(/Complete\b|Request\b|Cleared/);
      expect(french).not.toMatch(/fournie|vérifiés|réussi/);
      // French elision: no "de" or "le" before a vowel
      expect(french).not.toMatch(/\b(de|le|la) [aeiouyàâéèêîôûh]/i);
    }
  });

  it('uses one "not enough reports" message, naming the span', () => {
    expect(t('currentStep.notEnough', { from: 'AOR', to: 'P2' }, 'en')).toBe(
      'Not enough app users have reported the time from AOR to P2 yet to show what is typical.'
    );
    expect(t('currentStep.notEnough', { from: 'AR', to: 'P2' }, 'fr')).toBe(
      'Trop peu d’utilisateurs de l’application ont encore déclaré la période de votre AR à votre P2 pour indiquer une durée typique.'
    );
    expect(Object.keys(en)).not.toContain('currentStep.notEnoughToCompare');
  });
});

describe('completion headings depend on the request or start being recorded', () => {
  const cases: [EntryType, EntryType, [string, string], [string, string]][] = [
    [
      'biometrics_complete',
      'biometrics_request',
      ['Waiting for the biometrics stage', 'En attente de l’étape de la biométrie'],
      [
        'Waiting for your biometrics to be completed',
        'En attente de la prise de vos données biométriques',
      ],
    ],
    [
      'medicals_complete',
      'medicals_request',
      ['Waiting for the medical exam stage', 'En attente de l’étape de l’examen médical'],
      ['Waiting for your medical exam results', 'En attente des résultats de votre examen médical'],
    ],
    [
      'background_complete',
      'background_start',
      [
        'Waiting for the background check stage',
        'En attente de l’étape de la vérification des antécédents',
      ],
      [
        'Waiting for your background check to clear',
        'En attente de la fin de votre vérification des antécédents',
      ],
    ],
  ];

  it.each(cases)('%s without and with %s', (type, start, stage, started) => {
    // Biometrics done, nothing about the next step yet (the device case)
    const without: EntryType[] = [
      'submission',
      'aor',
      'biometrics_request',
      'biometrics_complete',
    ].filter((t) => t !== start && t !== type) as EntryType[];
    expect([
      waitingForHeading(type, without, 'en'),
      waitingForHeading(type, without, 'fr'),
    ]).toEqual(stage);
    expect([waitingForHeading(type, [], 'en'), waitingForHeading(type, [], 'fr')]).toEqual(stage);
    const withStart = [...without, start];
    expect([
      waitingForHeading(type, withStart, 'en'),
      waitingForHeading(type, withStart, 'fr'),
    ]).toEqual(started);
  });

  it('does not change the other headings when nothing is recorded', () => {
    for (const type of CANONICAL_ORDER.filter((t) => !cases.some(([c]) => c === t))) {
      expect(waitingForHeading(type, [], 'en')).toBe(
        waitingForHeading(type, CANONICAL_ORDER, 'en')
      );
      expect(waitingForHeading(type, [], 'fr')).toBe(
        waitingForHeading(type, CANONICAL_ORDER, 'fr')
      );
    }
  });
});

describe('small wording fixes', () => {
  it('spells "finalized" the Canadian government way', () => {
    expect(t('estimateCard.finalised', undefined, 'en')).toBe('Application finalized');
    // Values only: key names (estimateCard.finalised) are code identifiers
    const english = JSON.stringify(Object.values(en));
    expect(english).not.toMatch(/finalis(e|ed|ing)\b/i);
  });

  it('ends the community sentences with a complete thought', () => {
    for (const key of ['community.onlyPooled', 'community.notEnough.body'] as const) {
      expect(en[key]).toMatch(/Keeping your timeline up to date helps other applicants\.$/);
      expect(fr[key]).toMatch(/Garder votre chronologie à jour aide les autres demandeurs\.$/);
    }
  });

  it('reads list rows to screen readers without a capital mid-sentence', () => {
    expect(
      barItemA11yLabel(
        {
          label: 'Nov 2026',
          valueText: 'about 5 months left',
          detail: 'About 44,000 people ahead',
        },
        'en'
      )
    ).toBe('Nov 2026: about 5 months left, about 44,000 people ahead');
    expect(
      barItemA11yLabel(
        {
          label: 'nov. 2026',
          valueText: 'environ 5 mois restants',
          detail: 'Environ 44 000 personnes devant ces demandes',
        },
        'fr'
      )
    ).toMatch(/, environ 44 000 personnes devant ces demandes$/);
    expect(
      barItemA11yLabel(
        { label: 'Dec 7, 2026', valueText: '37 days', detail: 'IRCC count: about 10' },
        'en'
      )
    ).toMatch(/, IRCC count: about 10$/);
  });
});
