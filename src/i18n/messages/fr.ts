/**
 * French (Canada) messages. Same keys and {placeholders} as en.ts.
 *
 * Style: vouvoiement; "courriel", "mot de passe", "se connecter",
 * "téléverser". Typography: a no-break space (U+00A0) before : ; ? ! » and
 * after «, added by frenchSpacing() below (write ordinary spaces here);
 * numbers are formatted with a narrow no-break space (src/i18n/format.ts);
 * month names are lower case. "mois" is invariable; "restant(s)" agrees
 * with the number.
 *
 * Glossary (IRCC's French terms, canada.ca/fr/immigration-refugies-citoyennete):
 *   IRCC                      IRCC (Immigration, Réfugiés et Citoyenneté Canada); "d'IRCC"
 *   AOR                       accusé de réception (AR)
 *   biometrics                données biométriques (biométrie)
 *   medical exam              examen médical
 *   eligibility               admissibilité
 *   background check          vérification des antécédents
 *   P1 / P2 (portal emails)   P1 / P2, courriels du Portail de résidence permanente (Portail de RP)
 *   eCOPR                     confirmation de résidence permanente (CRP) électronique,
 *                             short form « CRP électronique » (IRCC does not use "eCRP")
 *   PR card                   carte de résident permanent, « carte RP »
 *   permanent resident        résident permanent
 *   Express Entry             Entrée express
 *   CEC                       catégorie de l'expérience canadienne
 *   FSW                       travailleurs qualifiés (fédéral)
 *   FST                       travailleurs de métiers spécialisés (fédéral)
 *   PNP                       Programme des candidats des provinces; « candidat d'une province »
 *   QSW                       travailleurs qualifiés sélectionnés par le Québec
 *   AIP                       Programme d'immigration au Canada atlantique
 *   caregivers                aides familiaux
 *   spousal sponsorship       parrainage d'un époux ou d'un conjoint; « époux ou conjoint »
 *   parents and grandparents  parents ou grands-parents
 *   processing times          délais de traitement
 *   Check processing times    Vérifier les délais de traitement
 *   application status        état de la demande
 *   people ahead of you       personnes devant vous (IRCC's French file)
 *   people waiting            personnes en attente
 *   Not enough data           Données insuffisantes
 *   community statistics      statistiques de la communauté
 *   timeline                  chronologie (tab: Accueil)
 *   UCI                       IUC (identificateur unique de client)
 *
 * Neutrality (tested): no verdicts or predictions, never « retard », « en
 * retard », « lent », « rapide », « devrait », « sera ».
 */
import type { Dictionary, Plural } from '../types';

const NBSP = '\u00a0';

/** Placeholders that hold a number: the word after them stays on its line */
const NUMBER_PLACEHOLDER = /(\{(?:count|p25|p75|min|max|minutes)\}) (?=[a-zà-ÿ]{2})/gi;

/**
 * No-break spaces for French punctuation: before ; ? ! » (added when
 * missing), before : (only where a space is written, so "0:45" stays) and
 * after «. "mois : 6" becomes "mois\u00a0: 6". Also between a number and
 * the word it counts ("{count} personnes", "{p75} jours") and in "la RP", so
 * they are not split across lines.
 */
export function frenchSpacing(text: string): string {
  return text
    .replace(/[ \u00a0]?([;?!»])/g, `${NBSP}$1`)
    .replace(/ :/g, `${NBSP}:`)
    .replace(/«[ \u00a0]?/g, `«${NBSP}`)
    .replace(NUMBER_PLACEHOLDER, `$1${NBSP}`)
    .replace(/\b([Ll]a) RP\b/g, `$1${NBSP}RP`);
}

function withFrenchSpacing<T extends Record<string, string | Plural>>(messages: T): T {
  const result: Record<string, string | Plural> = {};
  for (const [key, value] of Object.entries(messages)) {
    result[key] =
      typeof value === 'string'
        ? frenchSpacing(value)
        : { one: frenchSpacing(value.one), other: frenchSpacing(value.other) };
  }
  return result as T;
}

export const fr: Dictionary = withFrenchSpacing<Dictionary>({
  // Common
  'common.cancel': 'Annuler',
  'discard.title': 'Abandonner vos modifications ?',
  'discard.keep': 'Continuer à modifier',
  'discard.discard': 'Abandonner',
  'common.close': 'Fermer',
  'common.continue': 'Continuer',
  'common.delete': 'Supprimer',
  'common.done': 'OK',
  'common.error': 'Erreur',
  'common.ok': 'OK',
  'common.save': 'Enregistrer',
  'common.tryAgain': 'Réessayer',
  'common.pleaseWait': 'Veuillez patienter…',
  'common.checkConnection': 'Vérifiez votre connexion et réessayez.',
  'common.setUpApplication': 'Configurer ma demande',
  'common.officialDataUnavailable':
    'Les délais de traitement d’IRCC ne sont pas disponibles pour le moment. Veuillez réessayer plus tard.',
  'common.mayBeOutOfDatePlural':
    'Ces chiffres ne sont peut-être plus à jour. La page d’IRCC présente les plus récents.',
  'common.mayBeOutOfDateSingle':
    'Ce chiffre n’est peut-être plus à jour. La page d’IRCC présente le plus récent.',
  'common.datePlaceholder': 'AAAA-MM-JJ',
  'common.labelValue': '{label} : {value}',
  'common.labelDescription': '{label}, {description}',
  'common.quoted': '« {text} »',
  'common.sendNewCode': 'Envoyer un nouveau code',
  'common.confirmYourEmail': 'Confirmer votre adresse courriel',
  'common.peopleAhead': {
    one: 'Environ {count} personne devant vous',
    other: 'Environ {count} personnes devant vous',
  },
  'common.peopleAheadOfMonth': {
    one: 'Environ {count} personne devant ces demandes',
    other: 'Environ {count} personnes devant ces demandes',
  },
  'common.peopleWaitingScope': {
    one: 'Environ {count} personne en attente {scope}',
    other: 'Environ {count} personnes en attente {scope}',
  },

  // Units
  'units.days': { one: '{count} jour', other: '{count} jours' },

  // Errors
  'errors.generic': 'Une erreur s’est produite. Veuillez réessayer.',
  'errors.network': 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.',
  'errors.rateLimited': 'Trop de tentatives. Veuillez réessayer plus tard.',
  'errors.sessionExpired': 'Votre session a pris fin. Veuillez vous reconnecter.',
  'errors.invalidInput':
    'Certains renseignements envoyés ne sont pas valides. Vérifiez-les et réessayez.',
  'errors.notFound': 'Cet élément n’existe plus. Actualisez et réessayez.',

  // Navigation
  'nav.home': 'Accueil',
  'nav.statistics': 'Statistiques',
  'nav.settings': 'Paramètres',
  'nav.addEntry': 'Ajouter une étape',
  'nav.confirmEmail': 'Confirmer l’adresse courriel',

  // Sign in, sign up, password reset
  'login.subtitle.signin': 'Suivez votre demande de résidence permanente',
  'login.subtitle.signup': 'Créez un compte pour enregistrer votre chronologie',
  'login.subtitle.reset':
    'Entrez votre adresse courriel et nous vous enverrons un code de réinitialisation',
  'login.subtitle.resetConfirm':
    'Entrez le code à 6 chiffres reçu par courriel et un nouveau mot de passe',
  'login.button.signin': 'Se connecter',
  'login.button.signup': 'Créer un compte',
  'login.button.reset': 'Envoyer le code',
  'login.button.resetConfirm': 'Définir le mot de passe',
  'login.error.invalidCredentials': 'Adresse courriel ou mot de passe incorrect.',
  'login.error.emailTaken':
    'Un compte existe déjà avec cette adresse courriel. Essayez de vous connecter.',
  'login.error.invalidEmail': 'Veuillez entrer une adresse courriel valide.',
  'login.error.weakPassword': 'Le mot de passe doit compter de {min} à {max} caractères.',
  'login.error.invalidCode': 'Ce code est incorrect ou a expiré. Demandez-en un nouveau.',
  'login.error.emailRequired': 'Veuillez entrer votre adresse courriel',
  'login.error.passwordRequired': 'Veuillez entrer votre mot de passe',
  'login.error.passwordTooShort': 'Le mot de passe doit compter au moins {min} caractères',
  'login.error.passwordTooLong': 'Le mot de passe doit compter au plus {max} caractères',
  'login.error.codeRequired': 'Entrez le code à 6 chiffres reçu par courriel',
  'login.resetSent.title': 'Consultez vos courriels',
  'login.resetSent.message':
    'Si un compte existe pour cette adresse, nous avons envoyé un code à 6 chiffres à cette adresse. Il est valide pendant {minutes} minutes.',
  'login.notConfigured':
    'Cette version de l’application n’est pas configurée correctement. Veuillez installer la dernière version.',
  'login.email': 'Adresse courriel',
  'login.password': 'Mot de passe',
  'login.newPassword': 'Nouveau mot de passe',
  'login.link.createAccount': 'Créer un compte',
  'login.link.forgotPassword': 'Mot de passe oublié ?',
  'login.link.backToSignIn': 'Retour à la connexion',
  'login.logoA11y': 'Icône de l’application {app}',
  'login.accountDeleted': 'Votre compte et vos données ont été supprimés.',

  // 6-digit code field
  'codeInput.placeholder': 'Code à 6 chiffres',
  'codeInput.a11y': 'Code à 6 chiffres reçu par courriel',

  // Confirm your email
  'confirm.error.codeRequired': 'Entrez le code à 6 chiffres reçu par courriel.',
  'confirm.error.invalidCode': 'Ce code n’est pas le bon. Vérifiez le courriel et réessayez.',
  'confirm.error.expired': 'Ce code a expiré. Demandez un nouveau code et entrez-le.',
  'confirm.error.tooManyAttempts':
    'Trop de codes incorrects. Demandez un nouveau code et entrez-le.',
  'confirm.error.rateLimitedWait':
    'Vous avez demandé plusieurs codes. Vous pourrez en demander un autre dans {wait}.',
  'confirm.error.tooManyAttemptsWait': 'Trop de tentatives. Réessayez dans {wait}.',
  'confirm.codeSent.title': 'Code envoyé',
  'confirm.codeSent.message':
    'Nous avons envoyé un nouveau code à {email}. Il est valide pendant {minutes} minutes et remplace tout code précédent.',
  'confirm.yourEmailAddress': 'votre adresse courriel',
  'confirm.done.title': 'Votre adresse courriel est confirmée',
  'confirm.done.message': 'Vous n’avez rien d’autre à faire.',
  'confirm.intro':
    'Nous avons envoyé un code à 6 chiffres à {email}. Entrez-le ci-dessous. Le code est valide pendant {minutes} minutes.',
  'confirm.introNoCode':
    'Si vous avez un code à 6 chiffres de notre part pour {email}, entrez-le ci-dessous. Sinon, demandez un nouveau code. Un code est valide pendant {minutes} minutes.',
  'confirm.button': 'Confirmer',
  'confirm.sending': 'Envoi…',
  'confirm.resendIn': 'Nouveau code dans {wait}',
  'confirm.later': 'Confirmer plus tard',
  'confirm.noEmail':
    'Pas de courriel ? Vérifiez votre dossier de courrier indésirable, puis demandez un nouveau code. Vous pouvez aussi confirmer plus tard dans les Paramètres.',
  'confirm.why':
    'Confirmer votre adresse courriel permet de vous assurer de recevoir les codes de réinitialisation du mot de passe. Si vous partagez vos dates, elles ne sont incluses dans les statistiques de la communauté qu’une fois votre adresse confirmée.',
  'confirm.sharingNeedsConfirmation':
    'Vos dates ne sont incluses dans les statistiques de la communauté qu’une fois votre adresse courriel confirmée.',

  // Home
  'home.loading': 'Chargement de votre parcours…',
  'home.loadFailed': 'Impossible de charger votre chronologie',
  'home.refreshFailed': 'Impossible d’actualiser.',
  'home.estimatesFailed':
    'Les estimations ne peuvent pas être chargées pour le moment. Votre chronologie est affichée ci-dessous.',
  'home.notice.body':
    'Confirmez votre adresse courriel pour que les courriels de réinitialisation du mot de passe vous parviennent et, si vous partagez vos dates, pour qu’elles comptent dans les statistiques de la communauté.',
  'home.notice.sendCode': 'M’envoyer un code',
  'home.notice.hide': 'Masquer cet avis',
  'home.finalised.ecopr':
    'Votre chronologie contient votre CRP électronique : l’estimation d’IRCC pour la file d’attente (temps restant et personnes devant vous) ne s’applique donc plus à vous.',
  'home.finalised.prCard':
    'Votre chronologie contient votre carte RP : l’estimation d’IRCC pour la file d’attente (temps restant et personnes devant vous) ne s’applique donc plus à vous.',
  'home.finalised.onHome':
    'L’onglet Statistiques présente toujours l’évolution des estimations d’IRCC pour votre programme.',
  'home.finalised.onStatistics':
    'Les chiffres ci-dessous présentent toujours l’évolution des estimations d’IRCC pour votre programme.',

  // Home: official estimate card
  'estimateCard.setup.title': 'Combien de temps allez-vous attendre ?',
  'estimateCard.setup.body':
    'Indiquez votre programme et la date à laquelle IRCC a reçu votre demande pour voir l’estimation du délai de traitement qu’IRCC publie pour les demandes comme la vôtre.',
  'estimateCard.yourApplication': 'Votre demande',
  'estimateCard.editA11y': 'Modifier les détails de la demande',
  'estimateCard.finalised': 'Demande finalisée',
  'estimateCard.officialEstimate': 'Estimation publiée par IRCC',
  'estimateCard.daysSinceReceived': {
    one: 'jour depuis la réception',
    other: 'jours depuis la réception',
  },
  'estimateCard.inSameProgram': 'dans le même programme',
  'scope.program': 'dans ce programme',
  'scope.quebec': 'dans ce programme pour le Québec',
  'scope.roc': 'dans ce programme hors du Québec',
  'estimateCard.region.roc':
    'Chiffre d’IRCC pour les personnes qui comptent s’établir hors du Québec',
  'estimateCard.region.quebec':
    'Chiffre d’IRCC pour les personnes qui comptent s’établir au Québec',
  'estimateCard.trendLine':
    '{line} L’onglet Statistiques présente les mises à jour d’IRCC conservées ici.',
  'estimateCard.asOf': '{line}. Il s’agit d’une estimation, pas d’une garantie.',

  // Home: current step card
  'currentStep.eyebrow': 'Votre étape actuelle',
  'currentStep.waitingFor.submission': 'En attente de la présentation de votre demande',
  'currentStep.waitingFor.aor': 'En attente de votre accusé de réception (AR)',
  'currentStep.waitingFor.biometricsRequest': 'En attente de votre demande de données biométriques',
  'currentStep.waitingFor.biometricsComplete': 'En attente de la prise de vos données biométriques',
  'currentStep.waitingFor.biometricsStage': 'En attente de l’étape de la biométrie',
  'currentStep.waitingFor.medicalsRequest': 'En attente de votre demande d’examen médical',
  'currentStep.waitingFor.medicalsComplete': 'En attente des résultats de votre examen médical',
  'currentStep.waitingFor.medicalsStage': 'En attente de l’étape de l’examen médical',
  'currentStep.waitingFor.backgroundStart':
    'En attente du début de votre vérification des antécédents',
  'currentStep.waitingFor.backgroundComplete':
    'En attente de la fin de votre vérification des antécédents',
  'currentStep.waitingFor.backgroundStage':
    'En attente de l’étape de la vérification des antécédents',
  'currentStep.waitingFor.additionalDocs': 'En attente de l’envoi de documents supplémentaires',
  'currentStep.waitingFor.p1': 'En attente de votre premier courriel du portail RP (P1)',
  'currentStep.waitingFor.p2': 'En attente de votre deuxième courriel du portail RP (P2)',
  'currentStep.waitingFor.ecopr': 'En attente de votre CRP électronique',
  'currentStep.waitingFor.prCard': 'En attente de votre carte RP',
  'currentStep.span':
    'Les chiffres ci-dessous portent sur la période de votre {from} à votre {to}.',
  'currentStep.daysSince': {
    one: 'jour depuis votre {milestone}',
    other: 'jours depuis votre {milestone}',
  },
  'currentStep.typicalValue': 'environ {days}',
  'currentStep.typicalLabel': {
    one: 'jour, en général, chez les autres utilisateurs',
    other: 'jours, en général, chez les autres utilisateurs',
  },
  'currentStep.figures': {
    one: 'Vous : {count} jour. Moitié centrale des déclarations récentes d’utilisateurs de l’application qui ont partagé leurs dates : de {p25} à {p75} jours.',
    other:
      'Vous : {count} jours. Moitié centrale des déclarations récentes d’utilisateurs de l’application qui ont partagé leurs dates : de {p25} à {p75} jours.',
  },
  'currentStep.basedOn': {
    one: 'Selon {count} déclaration d’utilisateurs de l’application. Pas une estimation officielle.',
    other:
      'Selon {count} déclarations d’utilisateurs de l’application. Pas une estimation officielle.',
  },
  'currentStep.notEnough':
    'Trop peu d’utilisateurs de l’application ont encore déclaré la période de votre {from} à votre {to} pour indiquer une durée typique.',

  // Home: timeline
  'progress.title': 'Votre parcours vers la RP',
  'progress.step': 'Étape {current} sur {total}',
  'progress.status.addSubmissionOrAor':
    'Ajoutez la date de présentation de votre demande ou de votre AR pour suivre votre progression.',
  'progress.status.addFirst': 'Ajoutez votre première étape pour commencer votre chronologie.',
  'progress.status.submission':
    'Demande présentée. L’étape suivante est habituellement l’accusé de réception (AR).',
  'progress.status.aor': 'AR reçu. Votre demande est en traitement.',
  'progress.status.biometricsRequest': 'Données biométriques demandées. Prenez votre rendez-vous.',
  'progress.status.biometricsComplete':
    'Données biométriques fournies. Votre demande est en traitement.',
  'progress.status.medicalsComplete': 'Examen médical réussi. Votre demande est en traitement.',
  'progress.status.backgroundComplete':
    'Vérification des antécédents terminée. En attente des courriels du Portail de RP.',
  'progress.status.p1': 'P1 reçu. En attente du courriel P2 du Portail de RP.',
  'progress.status.p2': 'P2 reçu. En attente de votre CRP électronique.',
  'progress.status.ecopr':
    'CRP électronique reçue. Vous êtes résident permanent. En attente de votre carte RP.',
  'progress.status.prCard': 'Carte RP reçue. Votre parcours est terminé.',
  'progress.motivation.start': 'Commencez votre parcours vers la RP !',
  'progress.motivation.quarter': 'Bon départ ! Continuez !',
  'progress.motivation.half': 'Vous progressez bien !',
  'progress.motivation.threeQuarters': 'Vous y êtes presque ! Continuez !',
  'progress.motivation.almost': 'La ligne d’arrivée est en vue !',
  'progress.motivation.done': 'Félicitations, votre parcours vers la RP est terminé !',
  'progress.completed': 'Terminé',
  'progress.nextStep': 'Prochaine étape',
  'progress.notRecorded': 'Non inscrit',
  'progress.pending': 'À venir',
  'progress.daysAfter': {
    one: '{count} jour après l’étape {milestone}',
    other: '{count} jours après l’étape {milestone}',
  },
  'progress.daysAgo': { one: 'il y a {count} jour', other: 'il y a {count} jours' },
  'progress.daysAgoLabel': { one: 'jour', other: 'jours' },
  'progress.edit': 'Modifier',
  'progress.editA11y': 'Modifier : {milestone}',
  'progress.add': 'Ajouter',
  'progress.addA11y': 'Ajouter : {milestone}',
  'progress.exitEditMode': 'Terminer les modifications',
  'progress.editMilestones': 'Modifier les étapes',

  // Milestones
  'milestone.submission': 'Présentation de la demande',
  'milestone.aor': 'AR',
  'milestone.biometricsRequest': 'Demande de biométrie',
  'milestone.biometricsComplete': 'Biométrie fournie',
  'milestone.medicalsRequest': 'Demande d’examen médical',
  'milestone.medicalsComplete': 'Examen médical réussi',
  'milestone.backgroundStart': 'Vérification des antécédents',
  'milestone.backgroundComplete': 'Antécédents vérifiés',
  'milestone.additionalDocs': 'Documents supplémentaires',
  'milestone.p1': 'P1',
  'milestone.p2': 'P2',
  'milestone.ecopr': 'CRP électronique',
  'milestone.prCard': 'Carte RP',
  'milestone.description.submission': 'Date de présentation de la demande',
  'milestone.description.aor': 'Accusé de réception',
  'milestone.description.biometricsRequest': 'Demande de données biométriques reçue',
  'milestone.description.biometricsComplete': 'Rendez-vous de biométrie terminé',
  'milestone.description.medicalsRequest': 'Demande d’examen médical',
  'milestone.description.medicalsComplete': 'Examen médical réussi',
  'milestone.description.backgroundStart': 'Vérification des antécédents commencée',
  'milestone.description.backgroundComplete': 'Vérification des antécédents terminée',
  'milestone.description.additionalDocs': 'Documents supplémentaires envoyés',
  'milestone.description.p1':
    'Premier courriel du Portail de RP : confirmer que vous êtes au Canada',
  'milestone.description.p2':
    'Deuxième courriel du Portail de RP : téléverser la photo et l’adresse',
  'milestone.description.ecopr': 'Confirmation de résidence permanente électronique',
  'milestone.description.prCard': 'Carte de résident permanent reçue',

  // Community statistics steps
  'transition.aorP2': 'AR → P2',
  'transition.p2Ecopr': 'P2 → CRP électronique',
  'transition.ecoprPrCard': 'CRP électronique → carte RP',

  // Programs and regions
  'program.cec': 'Catégorie de l’expérience canadienne',
  'program.fsw': 'Travailleurs qualifiés (fédéral)',
  'program.fst': 'Travailleurs de métiers spécialisés (fédéral)',
  'program.pnp': 'Candidat d’une province',
  'program.qsw': 'Travailleurs qualifiés sélectionnés par le Québec',
  'program.aip': 'Programme d’immigration au Canada atlantique',
  'program.caregiver': 'Aides familiaux',
  'program.spousal': 'Époux ou conjoint',
  'program.pgp': 'Parents ou grands-parents',
  'program.other': 'Autre programme',
  'program.description.expressEntry': 'Entrée express',
  'program.description.noEstimate': 'Aucune estimation officielle',
  'program.description.throughExpressEntry': 'Par Entrée express',
  'program.description.notThroughExpressEntry': 'Hors Entrée express',
  'program.description.quebecSelected': 'Sélection par le Québec',
  'program.description.insideCanada': 'Vivant au Canada',
  'program.description.outsideCanada': 'Vivant à l’extérieur du Canada',
  'program.withDescription': '{label} ({description})',
  // The people in a program, with « » around its name: « Époux ou conjoint »
  'program.group': 'du programme « {label} »',
  'program.group.aip': 'du Programme d’immigration au Canada atlantique',
  'program.group.other': 'du groupe « Autre programme »',
  'region.roc': 'Hors Québec',
  'region.quebec': 'Québec',

  // Add or edit a timeline entry
  'entry.error.notFound': 'Impossible de trouver l’étape à modifier',
  'entry.order.before': 'L’étape « {later} » ne peut pas précéder l’étape « {earlier} » ({date}).',
  'entry.order.after': 'L’étape « {earlier} » ne peut pas suivre l’étape « {later} » ({date}).',
  'entry.order.title': 'Vérifiez la date',
  'entry.duplicate.title': 'Étape déjà inscrite',
  'entry.duplicate.useExisting':
    'Vous avez déjà inscrit l’étape « {milestone} ». Modifiez plutôt cette inscription.',
  'entry.duplicate.editOrDelete':
    'Vous avez déjà inscrit l’étape « {milestone} ». Modifiez-la ou supprimez-la d’abord.',
  'entry.discard.message': 'Les modifications apportées à cette étape n’ont pas été enregistrées.',
  'entry.saveFailed':
    'Un problème est survenu lors de l’enregistrement de l’étape. Veuillez réessayer.',
  'entry.invalidDate.title': 'Date non valide',
  'entry.invalidDate.message': 'Veuillez entrer une date valide au format AAAA-MM-JJ',
  'entry.future.title': 'Date future',
  'entry.future.message': 'La date ne peut pas être dans le futur',
  'entry.year.message': 'Veuillez vérifier l’année de cette date',
  'entry.replace.title': 'Remplacer l’étape existante ?',
  'entry.replace.message':
    'Vous avez déjà inscrit l’étape « {milestone} » le {date}. Remplacer sa date et ses notes ?',
  'entry.replace.button': 'Remplacer',
  'entry.delete.title': 'Supprimer l’étape ?',
  'entry.delete.message':
    'L’étape « {milestone} » sera supprimée de votre chronologie. Cette action est irréversible.',
  'entry.deleteFailed':
    'Un problème est survenu lors de la suppression de l’étape. Veuillez réessayer.',
  'entry.title.edit': 'Modifier une étape',
  'entry.title.add': 'Ajouter une étape',
  'entry.subtitle': 'Inscrivez les étapes de votre parcours vers la RP',
  'entry.type': 'Type d’étape',
  'entry.typeA11y': 'Type d’étape',
  'entry.date': 'Date',
  'entry.dateA11y': 'Date, année, mois, jour',
  'entry.calendarA11y': 'Choisir la date dans le calendrier',
  'entry.notes': 'Notes (facultatif)',
  'entry.notesPlaceholder': 'Ajoutez des précisions…',
  'entry.deleteA11y': 'Supprimer cette étape',
  'entry.save': 'Enregistrer',
  'entry.add': 'Ajouter',
  'entry.picker.title': 'Choisir la date',

  // Application profile
  'profile.title': 'Votre demande',
  'profile.subtitle':
    'Sert à afficher l’estimation qu’IRCC publie pour les demandes comme la vôtre.',
  'profile.loadFailed': 'Impossible de charger votre demande',
  'profile.saveFailed':
    'Un problème est survenu lors de l’enregistrement de votre demande. Veuillez réessayer.',
  'profile.program': 'Programme',
  'profile.region.title': 'Où prévoyez-vous vivre ?',
  'profile.region.note':
    'Pour certains programmes, IRCC publie des estimations distinctes pour le Québec.',
  'profile.region.qswHint':
    'Le programme des travailleurs qualifiés sélectionnés par le Québec s’adresse aux personnes qui prévoient vivre au Québec. Si c’est votre cas, choisissez « Québec ».',
  'profile.date.title': 'Date à laquelle IRCC a reçu votre demande',
  'profile.date.a11y': 'Date à laquelle IRCC a reçu votre demande, année, mois, jour',
  'profile.date.note':
    'Habituellement la date de votre accusé de réception (AR). Facultatif, mais nécessaire pour l’estimation de votre mois.',
  'profile.sharing.title': 'Statistiques de la communauté',
  'profile.sharing.question':
    'Inclure les dates de vos étapes dans les statistiques de la communauté ?',
  'profile.sharing.note':
    'Seuls des chiffres combinés sont affichés, comme le nombre habituel de jours pour une étape, et seulement pour des groupes d’au moins 5 personnes. Vos notes et votre adresse courriel ne sont jamais partagées. Vous pouvez changer ce choix à tout moment.',
  'profile.sharing.yes': 'Oui, inclure mes dates',
  'profile.sharing.yesDescription':
    'Les dates de vos étapes comptent dans les chiffres combinés que voient les autres utilisateurs.',
  'profile.sharing.no': 'Non, les exclure',
  'profile.sharing.noDescription':
    'Vos dates servent uniquement à votre propre chronologie et à vos estimations.',
  'profile.error.program.title': 'Choisissez un programme',
  'profile.error.program.message':
    'Sélectionnez le programme au titre duquel vous avez présenté votre demande.',
  'profile.error.region.title': 'Indiquez où vous prévoyez vivre',
  'profile.error.region.message':
    'Sous « Où prévoyez-vous vivre ? », choisissez « Hors Québec » ou « Québec ». Pour certains programmes, IRCC publie des estimations distinctes pour le Québec.',
  'profile.error.sharing.title': 'Indiquez si vous partagez vos dates',
  'profile.error.sharing.message':
    'Sous « Statistiques de la communauté », choisissez « Oui, inclure mes dates » ou « Non, les exclure ». Vous pourrez changer ce choix plus tard.',
  'profile.error.invalidDate.title': 'Date non valide',
  'profile.error.invalidDate.message':
    'Entrez la date au format AAAA-MM-JJ, ou laissez le champ vide.',
  'profile.error.future.title': 'Date future',
  'profile.error.future.message': 'La date ne peut pas être dans le futur.',
  'profile.error.year.message': 'Veuillez vérifier l’année de cette date.',
  'profile.discard.message':
    'Les modifications apportées aux détails de votre demande n’ont pas été enregistrées.',

  // Settings
  'settings.title': 'Paramètres',
  'settings.account': 'Compte',
  'settings.applicationDetails': 'Détails de la demande',
  'settings.signOut': 'Se déconnecter',
  'settings.signOut.message': 'Voulez-vous vraiment vous déconnecter ?',
  'settings.signOut.failed': 'La déconnexion a échoué. Veuillez réessayer.',
  'settings.deleting': 'Suppression de votre compte…',
  'settings.deleteAccount': 'Supprimer le compte et les données',
  'settings.delete.title': 'Supprimer le compte ?',
  'settings.delete.message':
    'Votre compte, votre chronologie et vos notes seront supprimés définitivement. Vos dates seront aussi retirées des statistiques de la communauté. Cette action est irréversible.',
  'settings.delete.confirmTitle': 'Confirmer la suppression ?',
  'settings.delete.confirmMessage':
    'Votre compte et toutes vos données seront supprimés maintenant.',
  'settings.delete.button': 'Supprimer mon compte',
  'settings.delete.failedTitle': 'Impossible de supprimer le compte',
  'settings.delete.failedMessage':
    'Une erreur s’est produite et votre compte n’a pas été supprimé. Veuillez réessayer.',
  'settings.help': 'Aide, confidentialité et sources',
  'settings.support': 'Aide et soutien',
  'settings.privacy': 'Politique de confidentialité',
  'settings.openFailed': 'Impossible d’ouvrir le lien',
  'settings.about': 'À propos',
  'settings.notesWarning':
    'N’inscrivez pas de numéro de demande, d’IUC ni d’autres renseignements permettant de vous identifier dans les notes.',
  'settings.language': 'Language / Langue',
  'settings.language.system': 'Système',
  'settings.language.systemDetail': 'Suit la langue de l’appareil ({language})',
  'settings.version': 'Version {version}',
  'settings.versionBuild': 'Version {version} ({build})',
  'settings.versionUpdate': '{version} · mise à jour {update}',

  // Legal and sources
  'legal.nonAffiliation':
    'Cette application n’est pas affiliée à Immigration, Réfugiés et Citoyenneté Canada (IRCC) ni au gouvernement du Canada, n’est pas approuvée par eux et n’a aucun lien avec eux.',
  'legal.attribution':
    'Délais de traitement : « Vérifier les délais de traitement », par Immigration, Réfugiés et Citoyenneté Canada (IRCC). Les chiffres sont une reproduction de la version disponible au {url}. Les publications antérieures proviennent de copies des mêmes fichiers d’IRCC conservées par l’Internet Archive. Reproduit à des fins non commerciales, sans affiliation avec IRCC ou le gouvernement du Canada ni approbation de leur part.',
  'legal.estimatesNotice':
    'Les délais de traitement sont des estimations, pas des garanties, et ne constituent pas des conseils juridiques ou en immigration. Fiez-vous toujours à votre propre compte d’IRCC pour connaître l’état de votre demande.',
  'legal.communityNotice':
    'Les statistiques de la communauté sont calculées à partir des dates saisies par d’autres utilisateurs de cette application. Elles sont déclarées par les utilisateurs eux-mêmes et peuvent ne pas correspondre à votre situation.',
  'legal.source.processingTimes': 'IRCC : Vérifier les délais de traitement',
  'legal.source.applicationStatus': 'IRCC : Vérifier l’état de votre demande',

  // Error screen
  'errorBoundary.title': 'Une erreur s’est produite.',
  'errorBoundary.body':
    'L’application a rencontré un problème inattendu. Votre chronologie enregistrée n’est pas touchée.',

  // Charts
  'chart.you': 'Vous',
  'chart.yourMonth': '{label}, votre mois',

  // IRCC's official estimate
  'estimate.months.lessThanOne': 'moins d’un mois',
  'estimate.months.about': { one: 'environ {count} mois', other: 'environ {count} mois' },
  'estimate.headline.about': {
    one: 'Environ {count} mois restant',
    other: 'Environ {count} mois restants',
  },
  'estimate.headline.lessThanOne': 'Moins d’un mois restant',
  'estimate.headline.needMoreTime': 'IRCC indique avoir besoin de plus de temps',
  'estimate.headline.over10y': 'Plus de 10 ans',
  'estimate.headline.none': 'Aucune estimation officielle',
  'estimate.explanation.estimate.month':
    'Estimation d’IRCC du temps restant avant une décision finale pour les demandes reçues en {month}.',
  'estimate.explanation.estimate.noMonth':
    'Estimation d’IRCC du temps restant avant une décision finale pour votre demande.',
  'estimate.explanation.needMoreTime.month':
    'IRCC indique avoir besoin de plus de temps pour les demandes reçues en {month} et ne donne aucune estimation.',
  'estimate.explanation.needMoreTime.noMonth':
    'IRCC indique avoir besoin de plus de temps pour votre demande et ne donne aucune estimation.',
  'estimate.explanation.over10y.month':
    'Estimation actuelle d’IRCC pour les demandes reçues en {month}.',
  'estimate.explanation.over10y.noMonth': 'Estimation actuelle d’IRCC pour votre demande.',
  'estimate.explanation.applyingToday.addDate':
    'Estimation d’IRCC pour une personne qui présente sa demande aujourd’hui. Ajoutez la date à laquelle IRCC a reçu votre demande pour voir l’estimation de votre mois.',
  'estimate.explanation.applyingToday.noMonthEstimate':
    'Estimation d’IRCC pour une personne qui présente sa demande aujourd’hui. Aucune estimation n’est publiée pour le mois de votre demande.',
  'estimate.explanation.none':
    'IRCC ne publie pas d’estimation du délai de traitement pour ce programme.',
  'estimate.explanation.programWide':
    'IRCC publie la même estimation pour les demandes reçues chaque mois {from} à {to}, y compris le vôtre. C’est un chiffre pour toutes les personnes en attente {scope}, et non votre place dans la file d’attente.',
  'estimate.explanation.programWideListed':
    'IRCC publie la même estimation pour les demandes reçues en {months}, y compris votre mois de demande. C’est un chiffre pour toutes les personnes en attente {scope}, et non votre place dans la file d’attente.',
  'estimate.explanation.programWideOlder':
    'IRCC publie pour {month}, le mois de votre demande, la même estimation que pour chaque mois de demande qu’il indique pour ce programme. C’est un chiffre pour toutes les personnes en attente {scope}, et non votre place dans la file d’attente.',
  'estimate.addReceivedDateHint':
    'Ajoutez la date à laquelle IRCC a reçu votre demande pour voir l’estimation de votre mois.',
  'estimate.value.about': {
    one: 'environ {count} mois restant',
    other: 'environ {count} mois restants',
  },
  'estimate.value.lessThanOne': 'moins d’un mois restant',
  'estimate.value.noEstimate': 'aucune estimation',
  'estimate.value.over10y': 'plus de 10 ans',
  'estimate.value.noData': 'aucune donnée',
  'estimate.value.notPublished': 'non publié',
  'estimate.asOf': 'Données d’IRCC mises à jour le {date}',
  'estimate.asOfWithFreshness': 'Données d’IRCC mises à jour le {date}; {freshness}',
  'estimate.freshnessOnly': 'Données d’IRCC : {freshness}',
  'freshness.today': 'dernière vérification aujourd’hui',
  'freshness.yesterday': 'dernière vérification hier',
  'freshness.daysAgo': {
    one: 'dernière vérification il y a {count} jour',
    other: 'dernière vérification il y a {count} jours',
  },
  'freshness.notSince': 'aucune vérification depuis le {date}',
  'freshness.unverifiedArchive': 'copie archivée, pas encore comparée au fichier actuel d’IRCC',

  // How IRCC's estimate changed
  'history.unknownDate': 'Date inconnue',
  'history.applyingToday': 'Demande présentée aujourd’hui : {value}',
  'history.month.stayed':
    'Estimation d’IRCC pour les demandes reçues en {month} : {value} du {from} au {to}, sans changement.',
  'history.month.changed':
    'Estimation d’IRCC pour les demandes reçues en {month} : {fromValue} le {from}, {toValue} le {to}.',
  'history.month.description':
    'Estimation d’IRCC du temps restant pour les demandes reçues en {month}, telle que publiée à chaque mise à jour. Les plus récentes en premier.',
  'history.month.a11y':
    'Estimation d’IRCC du temps restant pour les demandes reçues en {month}, à chaque mise à jour d’IRCC, les plus récentes en premier',
  'history.today.stayed':
    'Estimation d’IRCC pour une demande présentée aujourd’hui : {value} du {from} au {to}, sans changement.',
  'history.today.changed':
    'Estimation d’IRCC pour une demande présentée aujourd’hui : {fromValue} le {from}, {toValue} le {to}.',
  'history.today.description':
    'Estimation du délai de traitement d’IRCC pour une demande présentée aujourd’hui, telle que publiée à chaque mise à jour. Les plus récentes en premier.',
  'history.today.a11y':
    'Estimation du délai de traitement d’IRCC pour une demande présentée aujourd’hui, à chaque mise à jour d’IRCC, les plus récentes en premier',
  'history.onlyOne':
    'Une seule mise à jour d’IRCC ({date}) a été enregistrée jusqu’ici. IRCC met à jour ces estimations environ une fois par mois; les changements s’afficheront ici après la prochaine mise à jour.',

  // IRCC's PR card figure
  'prCard.officialLabel': 'Délai de traitement publié par IRCC pour une première carte RP',
  'prCard.sentence.days':
    'Le délai de traitement publié par IRCC pour une première carte RP est de {days}.',
  'prCard.sentence.daysUpdated':
    'Le délai de traitement publié par IRCC pour une première carte RP est de {days} (mis à jour par IRCC le {date}).',
  'prCard.sentence.noNumber':
    'IRCC ne publie pas de chiffre pour une première carte RP en ce moment; il indique « {text} ».',
  'prCard.sentence.noNumberUpdated':
    'IRCC ne publie pas de chiffre pour une première carte RP en ce moment; il indique « {text} » (mis à jour par IRCC le {date}).',
  'prCard.updatedLine': 'Mis à jour par IRCC le {date}',
  'prCard.updatedLineWithFreshness': 'Mis à jour par IRCC le {date}; {freshness}',
  'prCard.freshnessOnly': 'Chiffre d’IRCC : {freshness}',
  'prCard.caveat':
    'IRCC ne précise pas à partir de quel jour il compte : les deux décomptes ne commencent donc peut-être pas le même jour.',

  // Trends
  'trend.source.allLive':
    'Toutes les mises à jour affichées ont été téléchargées du fichier d’IRCC par la vérification quotidienne de cette application.',
  'trend.source.allArchive':
    'Toutes les mises à jour affichées proviennent de copies du fichier d’IRCC conservées par l’Internet Archive.',
  'trend.source.archiveBefore':
    'Les mises à jour antérieures au {date} proviennent de copies du fichier d’IRCC conservées par l’Internet Archive; les suivantes ont été téléchargées par la vérification quotidienne de cette application.',
  'trend.source.marked':
    'Les mises à jour marquées « copie archivée » proviennent de copies du fichier d’IRCC conservées par l’Internet Archive; les autres ont été téléchargées par la vérification quotidienne de cette application.',
  'trend.note.earliestStored': 'la plus ancienne mise à jour d’IRCC conservée ici',
  'trend.note.earliestOfLast': 'la plus ancienne des {count} dernières mises à jour d’IRCC',
  'trend.note.firstToInclude': 'la première mise à jour d’IRCC à inclure {month}',
  'trend.cohort.needMoreTime': 'aucune estimation (IRCC a indiqué avoir besoin de plus de temps)',
  'trend.moved.first.estimate':
    'En {when} ({note}), IRCC estimait le temps restant à {value} pour les demandes reçues en {month}.',
  'trend.moved.first.over10y':
    'En {when} ({note}), IRCC estimait le temps restant à plus de 10 ans pour les demandes reçues en {month}.',
  'trend.moved.first.needMoreTime':
    'En {when} ({note}), IRCC ne donnait aucune estimation pour les demandes reçues en {month}; il indiquait avoir besoin de plus de temps.',
  'trend.moved.first.none':
    'En {when} ({note}), IRCC ne publiait aucun chiffre pour les demandes reçues en {month}.',
  'trend.moved.nextUpdate':
    'Les changements s’afficheront ici après la prochaine mise à jour d’IRCC.',
  'trend.moved.last.same': 'En {when}, IRCC donne la même estimation : {value}.',
  'trend.moved.last.estimate': 'En {when}, IRCC estime le temps restant à {value}.',
  'trend.moved.last.over10y': 'En {when}, IRCC estime le temps restant à plus de 10 ans.',
  'trend.moved.last.over10yStill':
    'En {when}, IRCC estime toujours le temps restant à plus de 10 ans.',
  'trend.moved.last.needMoreTime':
    'En {when}, IRCC ne donne aucune estimation; il indique avoir besoin de plus de temps.',
  'trend.moved.last.needMoreTimeStill':
    'En {when}, IRCC ne donne toujours aucune estimation; il indique avoir besoin de plus de temps.',
  'trend.moved.last.none': 'En {when}, IRCC ne publie aucun chiffre pour ce mois.',
  'trend.moved.last.noneStill': 'En {when}, IRCC ne publie toujours aucun chiffre pour ce mois.',
  'trend.moved.peopleAhead':
    'Personnes devant les demandes de ce mois : environ {first} en {firstWhen}, environ {last} en {lastWhen}.',
  'trend.moved.count':
    'Chiffre d’IRCC pour ce mois : environ {first} en {firstWhen}, environ {last} en {lastWhen}.',
  'trend.row.sameFigures': 'mêmes chiffres qu’à la mise à jour précédente',
  'trend.row.samePeople':
    'même nombre de personnes devant ces demandes qu’à la mise à jour précédente',
  'trend.row.sameCount': 'même chiffre qu’à la mise à jour précédente',
  'trend.row.count': 'Chiffre d’IRCC : environ {count}',
  'trend.row.peopleAhead': {
    one: 'Environ {count} personne devant ces demandes',
    other: 'Environ {count} personnes devant ces demandes',
  },
  'trend.row.archived': 'copie archivée',
  'trend.peopleChart.value': 'environ {count}',
  'trend.countChart.value': 'environ {count}',
  'trend.repeat.same':
    'La mise à jour d’IRCC du {later} reprend les chiffres de celle du {earlier}.',
  'trend.repeat.samePeople':
    'La mise à jour d’IRCC du {later} indique le même nombre de personnes devant ces demandes que celle du {earlier} (environ {count}).',
  'trend.repeat.sameCount':
    'La mise à jour d’IRCC du {later} indique le même chiffre que celle du {earlier} (environ {count}).',
  'trend.monthsChart.one':
    'Estimation d’IRCC du nombre de mois restants pour les demandes reçues en {month}, à la mise à jour d’IRCC du {date}. Dernière : {latest}.',
  'trend.monthsChart.many':
    'Estimation d’IRCC du nombre de mois restants pour les demandes reçues en {month}, à chaque mise à jour d’IRCC du {from} au {to}. Dernière : {latest}.',
  'trend.peopleChart.one':
    'Personnes devant les demandes reçues en {month}, à la mise à jour d’IRCC du {date}.',
  'trend.peopleChart.many':
    'Personnes devant les demandes reçues en {month}, à chaque mise à jour d’IRCC du {from} au {to}.',
  'trend.peopleChart.oneLatest':
    'Personnes devant les demandes reçues en {month}, à la mise à jour d’IRCC du {date}. Dernier chiffre : environ {count}.',
  'trend.peopleChart.manyLatest':
    'Personnes devant les demandes reçues en {month}, à chaque mise à jour d’IRCC du {from} au {to}. Dernier chiffre : environ {count}.',
  'trend.countChart.one':
    'Chiffre d’IRCC pour les demandes reçues en {month}, à la mise à jour d’IRCC du {date}.',
  'trend.countChart.many':
    'Chiffre d’IRCC pour les demandes reçues en {month}, à chaque mise à jour d’IRCC du {from} au {to}.',
  'trend.countChart.oneLatest':
    'Chiffre d’IRCC pour les demandes reçues en {month}, à la mise à jour d’IRCC du {date}. Dernier chiffre : environ {count}, soit toutes les personnes en attente {scope}.',
  'trend.countChart.manyLatest':
    'Chiffre d’IRCC pour les demandes reçues en {month}, à chaque mise à jour d’IRCC du {from} au {to}. Dernier chiffre : environ {count}, soit toutes les personnes en attente {scope}.',
  'trend.home.firstEstimate':
    'Pour les demandes reçues en {month}, la première estimation d’IRCC (publiée en {when}) indiquait : {value}.',
  'trend.home.firstUpdate':
    'Pour les demandes reçues en {month}, la première mise à jour d’IRCC à les inclure (publiée en {when}) indiquait : {value}.',
  'trend.home.earliestStored':
    'Pour les demandes reçues en {month}, la plus ancienne mise à jour d’IRCC conservée ici (publiée en {when}) indiquait : {value}.',
  'trend.home.earliestOfLast':
    'Pour les demandes reçues en {month}, la plus ancienne des {count} dernières mises à jour d’IRCC (publiée en {when}) indiquait : {value}.',
  'trend.step.yearValue': '{value} ({month})',
  'trend.step.one': 'IRCC indiquait {value} lors de sa mise à jour du {when}.',
  'trend.step.year':
    'Dernier chiffre conservé ici pour {year}, en {startWhen} : {startValue}. IRCC indiquait {lastValue} lors de sa mise à jour du {lastWhen}.',
  'trend.step.yearMiddle':
    'Dernier chiffre conservé ici pour {year}, en {startWhen} : {startValue}. IRCC indiquait {middleValue} en {middleWhen} et {lastValue} lors de sa mise à jour du {lastWhen}.',
  'trend.step.month':
    'IRCC indiquait {startValue} en {startWhen} et {lastValue} lors de sa mise à jour du {lastWhen}.',
  'trend.step.monthMiddle':
    'IRCC indiquait {startValue} en {startWhen}, {middleValue} en {middleWhen} et {lastValue} lors de sa mise à jour du {lastWhen}.',
  'trend.step.chart.year':
    'Délai de traitement publié par IRCC pour une première carte RP, dernier chiffre conservé ici pour chaque année, {from} à {to}. Dernier : {latest}.',
  'trend.step.chart.month':
    'Délai de traitement publié par IRCC pour une première carte RP, un point par mois, {from} à {to}. Dernier : {latest}.',
  'trend.step.chart.single':
    'Délai de traitement publié par IRCC pour une première carte RP, un point par mois, {when}. Dernier : {latest}.',

  // Community statistics
  'community.quarter.headline': {
    one: '{period}, personnes {group} ayant partagé leurs dates : médiane de {median} ({count} personne)',
    other:
      '{period}, personnes {group} ayant partagé leurs dates : médiane de {median} ({count} personnes)',
  },
  'community.quarter.detail':
    'Ne compte que les personnes qui ont commencé cette étape en {period} et l’ont déjà terminée : le chiffre penche donc vers des durées plus courtes que celles que l’étape peut prendre.',
  'community.quarter.range': 'La moitié a pris de {p25} à {p75} jours.',
  'community.eyebrow': 'Déclaré par les utilisateurs',
  'community.title': 'Durée de chaque étape',
  'community.needProgram':
    'Ajoutez votre programme dans les détails de votre demande pour voir combien de temps chaque étape a pris pour les autres utilisateurs du même programme.',
  'community.addProgram': 'Ajouter mon programme',
  'community.halfTook': 'La moitié : de {p25} à {p75} jours',
  'community.reports': { one: '{count} déclaration', other: '{count} déclarations' },
  'community.stillWaiting': {
    one: '{count} toujours en attente',
    other: '{count} toujours en attente',
  },
  'community.notOfficial':
    'Déclaré par les utilisateurs de l’application, pas un chiffre officiel.',
  'community.onlyPooled':
    'Aucun mois ne compte encore {min} déclarations d’étape terminée de personnes {group}; seul le chiffre combiné pour {period} est donc affiché. Garder votre chronologie à jour aide les autres demandeurs.',
  'community.notEnough.title': 'Pas encore assez de déclarations',
  'community.notEnough.body':
    'Les durées de l’étape {step} s’affichent dès qu’au moins {min} personnes {group} qui ont commencé cette étape le même mois ou le même trimestre ont déclaré l’avoir terminée. Garder votre chronologie à jour aide les autres demandeurs.',
  'community.median.ranges':
    'Nombre médian de jours pour l’étape {step}, selon le mois où l’étape a commencé. La bande plus foncée représente la moitié centrale des déclarations (affichée à partir de 10 déclarations).',
  'community.median.noRanges':
    'Nombre médian de jours pour l’étape {step}, selon le mois où l’étape a commencé. La moitié centrale des déclarations s’affiche quand un mois compte 10 déclarations.',
  'community.median.a11y':
    'Nombre médian de jours pour l’étape {step}, {program}, selon le mois où l’étape a commencé',
  'community.recentNote':
    'Les mois récents ne comptent que les personnes qui ont déjà terminé l’étape : leurs durées peuvent donc paraître plus courtes que les durées réelles.',

  // Statistics screen
  'stats.title': 'Statistiques',
  'stats.loading': 'Chargement des statistiques…',
  'stats.loadFailed': 'Impossible de charger les statistiques',
  'stats.setup.title': 'Voir l’estimation pour votre demande',
  'stats.setup.body':
    'Choisissez votre programme et la date à laquelle IRCC a reçu votre demande pour voir les estimations des délais de traitement qu’IRCC publie.',
  'stats.applyingToday': 'Demande présentée aujourd’hui : {value}',
  'stats.inQueue': 'Au total : {value}',
  'stats.byMonth.title': 'Temps restant selon le mois de la demande',
  'stats.byMonth.note':
    'Estimation d’IRCC du nombre de mois restants avant une décision finale, selon le mois où la demande a été reçue.',
  'stats.byMonth.a11y':
    'Estimation d’IRCC du nombre de mois restants avant une décision finale, selon le mois de la demande',
  'stats.byMonth.programWide':
    'IRCC publie le même chiffre pour les demandes reçues chaque mois {from} à {to} : {value}, et environ {count} personnes en attente {scope}. Il n’indique pas de place distincte dans la file d’attente pour ces mois.',
  'stats.byMonth.programWideListed':
    'IRCC publie le même chiffre pour les demandes reçues en {months} : {value}, et environ {count} personnes en attente {scope}. Il n’indique pas de place distincte dans la file d’attente pour ces mois.',
  'stats.byMonth.programWideYours': 'Cela comprend {month}, le mois de votre demande.',
  'stats.byMonth.programWideOlder':
    'IRCC publie le même chiffre pour {month}, le mois de votre demande.',
  'stats.cohort.title': 'Le mois de votre demande au fil du temps',
  'stats.cohort.note':
    'Estimation publiée par IRCC pour les demandes reçues en {month}, à chaque mise à jour d’IRCC conservée ici qui inclut ce mois. Les plus anciennes à gauche.',
  'stats.monthsLeft': 'Mois restants',
  'stats.peopleAhead': 'Personnes devant les demandes de ce mois',
  'stats.peopleCount': 'Chiffre d’IRCC pour votre mois de demande',
  'stats.peopleCountNote':
    'Le dernier chiffre correspond à toutes les personnes en attente {scope}. IRCC n’indique pas si c’était le cas des chiffres précédents.',
  'stats.hideList': 'Masquer la liste des mises à jour',
  'stats.showList': 'Afficher ces mises à jour en liste ({count})',
  'stats.list.a11y':
    'Estimation d’IRCC pour les demandes reçues en {month}, à chaque mise à jour d’IRCC conservée ici, les plus récentes en premier',
  'stats.moved.title': 'Évolution de l’estimation d’IRCC',
  'stats.changed.title': 'Évolution de l’estimation d’IRCC',
  'stats.asOf': '{line}. Ce sont des estimations, pas des garanties.',
  'stats.source': 'Source : gouvernement du Canada, délais de traitement d’IRCC',
  'stats.changeProfile': 'Changer de programme ou de date',
  'stats.prCard.eyebrow': 'Délai de traitement publié par IRCC',
  'stats.prCard.title': 'Carte RP d’un nouveau résident permanent',
  'stats.prCard.note':
    'Délai publié par IRCC pour délivrer une première carte RP à un nouveau résident permanent. Il ne s’applique pas au renouvellement ni au remplacement d’une carte.',
  'stats.prCard.trendTitle': 'Délai de la carte RP au fil du temps',
  'stats.prCard.trendNoteYear':
    'Délai publié par IRCC pour une première carte RP, une colonne par année : le dernier chiffre conservé ici pour l’année (surtout des copies archivées, qui n’incluent pas toutes les mises à jour d’IRCC). Les plus anciennes à gauche.',
  'stats.prCard.trendNoteMonth':
    'Délai publié par IRCC pour une première carte RP, un point par mois. Les plus anciens à gauche.',
  'stats.prCard.showList': 'Afficher les mises à jour récentes en liste ({count})',
  'stats.prCard.list.a11y':
    'Délai de traitement publié par IRCC pour une première carte RP, par mise à jour, les plus récentes en premier',

  // IRCC's own wording, rebuilt from its structure
  'ircc.days': { one: '{count} jour', other: '{count} jours' },
  'ircc.weeks': { one: '{count} semaine', other: '{count} semaines' },
  'ircc.months': { one: '{count} mois', other: '{count} mois' },
  'ircc.years': { one: '{count} an', other: '{count} ans' },
  'ircc.about': 'environ {value}',
  'ircc.lessThan': 'moins de {value}',
  'ircc.moreThan': 'plus de {value}',
  'ircc.lessThanOneDay': 'moins d’un jour',
  'ircc.lessThanOneWeek': 'moins d’une semaine',
  'ircc.lessThanOneMonth': 'moins d’un mois',
  'ircc.lessThanOneYear': 'moins d’un an',
  'ircc.left': { one: '{value} restant', other: '{value} restants' },
  'ircc.peopleAhead': {
    one: '{count} personne devant vous',
    other: '{count} personnes devant vous',
  },
  'ircc.people': { one: '{count} personne', other: '{count} personnes' },
  'ircc.peopleWaiting': {
    one: '{count} personne en attente',
    other: '{count} personnes en attente',
  },
  'ircc.needMoreTime': 'Nous avons besoin de plus de temps pour traiter votre demande',
  'ircc.notEnoughData': 'Données insuffisantes',
  'ircc.noData': 'Aucune donnée disponible',
});
