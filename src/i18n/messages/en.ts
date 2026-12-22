/**
 * English messages. This object defines the keys: every other language must
 * have exactly the same keys (src/i18n/types.ts) and the same {placeholders}
 * (__tests__/i18n/dictionaries.test.ts).
 *
 * Plain values are for t(key, params); { one, other } values are for
 * tp(key, count, params), where {count} is the formatted count.
 *
 * Wording rules (tests enforce some of them): IRCC's figures are stated, never
 * judged. No verdicts or predictions about the user's application ("late",
 * "delay", "behind", "should", "will be"...).
 */
export const en = {
  // Common
  'common.cancel': 'Cancel',
  'discard.title': 'Discard your changes?',
  'discard.keep': 'Keep editing',
  'discard.discard': 'Discard',
  'common.close': 'Close',
  'common.continue': 'Continue',
  'common.delete': 'Delete',
  'common.done': 'Done',
  'common.error': 'Error',
  'common.ok': 'OK',
  'common.save': 'Save',
  'common.tryAgain': 'Try again',
  'common.pleaseWait': 'Please wait…',
  'common.checkConnection': 'Check your connection and try again.',
  'common.setUpApplication': 'Set up my application',
  'common.officialDataUnavailable':
    "IRCC's processing-time data is not available right now. Please check again later.",
  'common.mayBeOutOfDatePlural':
    "These figures may be out of date. IRCC's own page has the latest.",
  'common.mayBeOutOfDateSingle': "This figure may be out of date. IRCC's own page has the latest.",
  'common.datePlaceholder': 'YYYY-MM-DD',
  'common.labelValue': '{label}: {value}',
  'common.labelDescription': '{label}, {description}',
  'common.quoted': '"{text}"',
  'common.sendNewCode': 'Send a new code',
  'common.confirmYourEmail': 'Confirm your email',
  'common.peopleAhead': { one: 'About {count} person ahead', other: 'About {count} people ahead' },
  'common.peopleAheadOfMonth': {
    one: 'About {count} person ahead',
    other: 'About {count} people ahead',
  },
  'common.peopleWaitingScope': {
    one: 'About {count} person waiting {scope}',
    other: 'About {count} people waiting {scope}',
  },

  // Units
  'units.days': { one: '{count} day', other: '{count} days' },

  // Errors shown for API failures (by error code)
  'errors.generic': 'Something went wrong. Please try again.',
  'errors.network': 'Could not reach the server. Check your connection and try again.',
  'errors.rateLimited': 'Too many attempts. Please try again later.',
  'errors.sessionExpired': 'Your session has ended. Please sign in again.',
  'errors.invalidInput':
    'Some of the information sent was not valid. Please check it and try again.',
  'errors.notFound': 'This item no longer exists. Refresh and try again.',

  // Navigation
  'nav.home': 'Home',
  'nav.statistics': 'Statistics',
  'nav.settings': 'Settings',
  'nav.addEntry': 'Add Entry',
  'nav.confirmEmail': 'Confirm email',

  // Sign in, sign up, password reset
  'login.subtitle.signin': 'Track your permanent residence application',
  'login.subtitle.signup': 'Create an account to save your timeline',
  'login.subtitle.reset': 'Enter your email and we will send you a reset code',
  'login.subtitle.resetConfirm': 'Enter the 6-digit code from the email and a new password',
  'login.button.signin': 'Sign In',
  'login.button.signup': 'Create account',
  'login.button.reset': 'Send reset code',
  'login.button.resetConfirm': 'Set new password',
  'login.error.invalidCredentials': 'Incorrect email or password.',
  'login.error.emailTaken': 'An account with this email already exists. Try signing in.',
  'login.error.invalidEmail': 'Please enter a valid email address.',
  'login.error.weakPassword': 'Password must be {min} to {max} characters.',
  'login.error.invalidCode': 'That code is incorrect or has expired. Request a new one.',
  'login.error.emailRequired': 'Please enter your email',
  'login.error.passwordRequired': 'Please enter your password',
  'login.error.passwordTooShort': 'Password must be at least {min} characters',
  'login.error.passwordTooLong': 'Password must be at most {max} characters',
  'login.error.codeRequired': 'Enter the 6-digit code from the email',
  'login.resetSent.title': 'Check your email',
  'login.resetSent.message':
    'If an account exists for that address, we sent it a 6-digit code. It is valid for {minutes} minutes.',
  'login.notConfigured':
    'This version of the app is not configured correctly. Please update to the latest version.',
  'login.email': 'Email',
  'login.password': 'Password',
  'login.newPassword': 'New password',
  'login.link.createAccount': 'Create an account',
  'login.link.forgotPassword': 'Forgot password?',
  'login.link.backToSignIn': 'Back to sign in',
  'login.logoA11y': '{app} app icon',
  'login.accountDeleted': 'Your account and data were deleted.',

  // 6-digit code field
  'codeInput.placeholder': '6-digit code',
  'codeInput.a11y': '6-digit code from the email',

  // Confirm your email
  'confirm.error.codeRequired': 'Enter the 6-digit code from the email.',
  'confirm.error.invalidCode': 'That code is not correct. Check the email and try again.',
  'confirm.error.expired': 'This code has expired. Send a new code and enter the new one.',
  'confirm.error.tooManyAttempts':
    'Too many incorrect codes. Send a new code and enter the new one.',
  'confirm.error.rateLimitedWait':
    'You have asked for several codes. You can ask for another in {wait}.',
  'confirm.error.tooManyAttemptsWait': 'Too many attempts. Try again in {wait}.',
  'confirm.codeSent.title': 'Code sent',
  'confirm.codeSent.message':
    'We sent a new code to {email}. It is valid for {minutes} minutes and replaces any earlier code.',
  'confirm.yourEmailAddress': 'your email address',
  'confirm.done.title': 'Your email is confirmed',
  'confirm.done.message': 'There is nothing more to do.',
  'confirm.intro':
    'We sent a 6-digit code to {email}. Enter it below. The code is valid for {minutes} minutes.',
  'confirm.introNoCode':
    'If you have a 6-digit code from us for {email}, enter it below. If not, send a new code. A code is valid for {minutes} minutes.',
  'confirm.button': 'Confirm',
  'confirm.sending': 'Sending…',
  'confirm.resendIn': 'Send a new code in {wait}',
  'confirm.later': 'Do this later',
  'confirm.noEmail':
    'No email? Check your spam or junk folder, then send a new code. You can also confirm later from Settings.',
  'confirm.why':
    'Confirming your email makes sure password reset codes reach you. If you share your dates, they are only included in community statistics after you confirm your email.',
  'confirm.sharingNeedsConfirmation':
    'Your dates are only included in community statistics after you confirm your email.',

  // Home
  'home.loading': 'Loading your journey data...',
  'home.loadFailed': "Couldn't load your timeline",
  'home.refreshFailed': "Couldn't refresh.",
  'home.estimatesFailed': 'Estimates could not be loaded right now. Your timeline is shown below.',
  'home.notice.body':
    'Confirm your email address so password reset emails reach you and, if you share your dates, they count in community statistics.',
  'home.notice.sendCode': 'Send me a code',
  'home.notice.hide': 'Hide this notice',
  'home.finalised.ecopr':
    "Your timeline has your eCOPR, so IRCC's queue estimate (time left and people ahead) no longer applies to you.",
  'home.finalised.prCard':
    "Your timeline has your PR card, so IRCC's queue estimate (time left and people ahead) no longer applies to you.",
  'home.finalised.onHome':
    "The Statistics tab still shows IRCC's estimates for your program over time.",
  'home.finalised.onStatistics':
    "The figures below still show IRCC's estimates for your program over time.",

  // Home: official estimate card
  'estimateCard.setup.title': 'How long will you wait?',
  'estimateCard.setup.body':
    'Tell us your program and when IRCC received your application to see the processing-time estimate IRCC publishes for applications like yours.',
  'estimateCard.yourApplication': 'Your application',
  'estimateCard.editA11y': 'Edit application details',
  'estimateCard.finalised': 'Application finalized',
  'estimateCard.officialEstimate': "IRCC's published estimate",
  'estimateCard.daysSinceReceived': { one: 'day since received', other: 'days since received' },
  'estimateCard.inSameProgram': 'in the same program',
  'scope.program': 'in this program',
  'scope.quebec': 'in this program for Quebec',
  'scope.roc': 'in this program outside Quebec',
  'estimateCard.region.roc': 'IRCC figure for applicants who plan to live outside Quebec',
  'estimateCard.region.quebec': 'IRCC figure for applicants who plan to live in Quebec',
  'estimateCard.trendLine': '{line} The Statistics tab shows the IRCC updates stored here.',
  'estimateCard.asOf': '{line}. An estimate, not a guarantee.',

  // Home: current step card
  'currentStep.eyebrow': 'Your current step',
  'currentStep.waitingFor.submission': 'Waiting to submit your application',
  'currentStep.waitingFor.aor': 'Waiting for your acknowledgement of receipt (AOR)',
  'currentStep.waitingFor.biometricsRequest': 'Waiting for your biometrics request',
  'currentStep.waitingFor.biometricsComplete': 'Waiting for your biometrics to be completed',
  'currentStep.waitingFor.biometricsStage': 'Waiting for the biometrics stage',
  'currentStep.waitingFor.medicalsRequest': 'Waiting for your medical exam request',
  'currentStep.waitingFor.medicalsComplete': 'Waiting for your medical exam results',
  'currentStep.waitingFor.medicalsStage': 'Waiting for the medical exam stage',
  'currentStep.waitingFor.backgroundStart': 'Waiting for your background check to start',
  'currentStep.waitingFor.backgroundComplete': 'Waiting for your background check to clear',
  'currentStep.waitingFor.backgroundStage': 'Waiting for the background check stage',
  'currentStep.waitingFor.additionalDocs': 'Waiting to send additional documents',
  'currentStep.waitingFor.p1': 'Waiting for your first PR portal email (P1)',
  'currentStep.waitingFor.p2': 'Waiting for your second PR portal email (P2)',
  'currentStep.waitingFor.ecopr': 'Waiting for your eCOPR',
  'currentStep.waitingFor.prCard': 'Waiting for your PR card',
  'currentStep.span': 'Figures below are for the time from {from} to {to}.',
  'currentStep.daysSince': { one: 'day since {milestone}', other: 'days since {milestone}' },
  'currentStep.typicalValue': 'about {days}',
  'currentStep.typicalLabel': {
    one: 'day is typical for other users',
    other: 'days is typical for other users',
  },
  'currentStep.figures': {
    one: 'You: {count} day. Middle half of recent reports from app users who shared their dates: {p25}–{p75} days.',
    other:
      'You: {count} days. Middle half of recent reports from app users who shared their dates: {p25}–{p75} days.',
  },
  'currentStep.basedOn': {
    one: 'Based on {count} report from app users. Not an official estimate.',
    other: 'Based on {count} reports from app users. Not an official estimate.',
  },
  'currentStep.notEnough':
    'Not enough app users have reported the time from {from} to {to} yet to show what is typical.',

  // Home: timeline
  'progress.title': 'Your PR Journey',
  'progress.step': 'Step {current} of {total}',
  'progress.status.addSubmissionOrAor': 'Add your submission or AOR date to track your progress.',
  'progress.status.addFirst': 'Add your first milestone to start your timeline.',
  'progress.status.submission':
    'Application submitted. Next is usually the acknowledgement of receipt (AOR).',
  'progress.status.aor': 'AOR received. Your application is in processing.',
  'progress.status.biometricsRequest': 'Biometrics requested. Book your appointment.',
  'progress.status.biometricsComplete': 'Biometrics done. Your application is in processing.',
  'progress.status.medicalsComplete': 'Medical exam passed. Your application is in processing.',
  'progress.status.backgroundComplete':
    'Background check completed. Waiting for the PR portal emails.',
  'progress.status.p1': 'P1 received. Waiting for the P2 portal email.',
  'progress.status.p2': 'P2 received. Waiting for your eCOPR.',
  'progress.status.ecopr':
    'eCOPR received. You are a permanent resident. Waiting for your PR card.',
  'progress.status.prCard': 'PR card received. Your journey is complete.',
  'progress.motivation.start': 'Ready to start your PR journey!',
  'progress.motivation.quarter': 'Great start! Keep going!',
  'progress.motivation.half': "You're making good progress!",
  'progress.motivation.threeQuarters': 'Almost there! Keep pushing forward!',
  'progress.motivation.almost': 'The finish line is in sight!',
  'progress.motivation.done': 'Congratulations on completing your PR journey!',
  'progress.completed': 'Completed',
  'progress.nextStep': 'Next step',
  'progress.notRecorded': 'Not recorded',
  'progress.pending': 'Pending',
  'progress.daysAfter': {
    one: '{count} day after {milestone}',
    other: '{count} days after {milestone}',
  },
  'progress.daysAgo': { one: '{count} day ago', other: '{count} days ago' },
  'progress.daysAgoLabel': { one: 'day ago', other: 'days ago' },
  'progress.edit': 'Edit',
  'progress.editA11y': 'Edit {milestone}',
  'progress.add': 'Add',
  'progress.addA11y': 'Add {milestone}',
  'progress.exitEditMode': 'Exit Edit Mode',
  'progress.editMilestones': 'Edit Milestones',

  // Milestones
  'milestone.submission': 'Submission',
  'milestone.aor': 'AOR',
  'milestone.biometricsRequest': 'Biometrics Request',
  'milestone.biometricsComplete': 'Biometrics Complete',
  'milestone.medicalsRequest': 'Medicals Request',
  'milestone.medicalsComplete': 'Medicals Complete',
  'milestone.backgroundStart': 'Background Check',
  'milestone.backgroundComplete': 'Background Cleared',
  'milestone.additionalDocs': 'Additional Docs',
  'milestone.p1': 'P1',
  'milestone.p2': 'P2',
  'milestone.ecopr': 'eCOPR',
  'milestone.prCard': 'PR card',
  'milestone.description.submission': 'Application submission date',
  'milestone.description.aor': 'Acknowledgement of Receipt',
  'milestone.description.biometricsRequest': 'Biometrics request received',
  'milestone.description.biometricsComplete': 'Biometrics appointment completed',
  'milestone.description.medicalsRequest': 'Medical examination request',
  'milestone.description.medicalsComplete': 'Medical examination passed',
  'milestone.description.backgroundStart': 'Background check started',
  'milestone.description.backgroundComplete': 'Background check completed',
  'milestone.description.additionalDocs': 'Additional documents submitted',
  'milestone.description.p1': 'First PR portal email: confirm you are in Canada',
  'milestone.description.p2': 'Second PR portal email: upload photo and address',
  'milestone.description.ecopr': 'Electronic Confirmation of PR',
  'milestone.description.prCard': 'Permanent Resident Card received',

  // Community statistics steps
  'transition.aorP2': 'AOR → P2',
  'transition.p2Ecopr': 'P2 → eCOPR',
  'transition.ecoprPrCard': 'eCOPR → PR card',

  // Programs and regions
  'program.cec': 'Canadian Experience Class',
  'program.fsw': 'Federal Skilled Worker',
  'program.fst': 'Federal Skilled Trades',
  'program.pnp': 'Provincial Nominee',
  'program.qsw': 'Quebec Skilled Worker',
  'program.aip': 'Atlantic Immigration Program',
  'program.caregiver': 'Caregivers',
  'program.spousal': 'Spouse or partner',
  'program.pgp': 'Parents or grandparents',
  'program.other': 'Other program',
  'program.description.expressEntry': 'Express Entry',
  'program.description.noEstimate': 'No official estimate available',
  'program.description.throughExpressEntry': 'Through Express Entry',
  'program.description.notThroughExpressEntry': 'Not through Express Entry',
  'program.description.quebecSelected': 'Quebec-selected',
  'program.description.insideCanada': 'Living inside Canada',
  'program.description.outsideCanada': 'Living outside Canada',
  'program.withDescription': '{label} ({description})',
  'program.group': 'in the {label} program',
  'program.group.aip': 'in the Atlantic Immigration Program',
  'program.group.other': 'in the "Other program" group',
  'region.roc': 'Outside Quebec',
  'region.quebec': 'Quebec',

  // Add or edit a timeline entry
  'entry.error.notFound': 'Could not find the entry to edit',
  'entry.order.before': '{later} cannot be before {earlier} ({date}).',
  'entry.order.after': '{earlier} cannot be after {later} ({date}).',
  'entry.order.title': 'Check the date',
  'entry.duplicate.title': 'Milestone already recorded',
  'entry.duplicate.useExisting': 'You already have a {milestone} entry. Edit that entry instead.',
  'entry.duplicate.editOrDelete':
    'You already have a {milestone} entry. Edit or delete that one first.',
  'entry.discard.message': 'Your changes to this milestone have not been saved.',
  'entry.saveFailed': 'There was a problem saving your entry. Please try again.',
  'entry.invalidDate.title': 'Invalid Date',
  'entry.invalidDate.message': 'Please enter a valid date in YYYY-MM-DD format',
  'entry.future.title': 'Future Date',
  'entry.future.message': 'The date cannot be in the future',
  'entry.year.message': 'Please check the year of this date',
  'entry.replace.title': 'Replace existing entry?',
  'entry.replace.message':
    'You already recorded {milestone} on {date}. Replace its date and notes?',
  'entry.replace.button': 'Replace',
  'entry.delete.title': 'Delete entry?',
  'entry.delete.message': 'This removes your {milestone} entry. This cannot be undone.',
  'entry.deleteFailed': 'There was a problem deleting your entry. Please try again.',
  'entry.title.edit': 'Edit Timeline Entry',
  'entry.title.add': 'Add Timeline Entry',
  'entry.subtitle': 'Record your PR journey milestones',
  'entry.type': 'Milestone Type',
  'entry.typeA11y': 'Milestone type',
  'entry.date': 'Date',
  'entry.dateA11y': 'Date, year month day',
  'entry.calendarA11y': 'Choose date from calendar',
  'entry.notes': 'Notes (Optional)',
  'entry.notesPlaceholder': 'Add any additional details...',
  'entry.deleteA11y': 'Delete this entry',
  'entry.save': 'Save Changes',
  'entry.add': 'Add Entry',
  'entry.picker.title': 'Select Date',

  // Application profile
  'profile.title': 'Your application',
  'profile.subtitle': 'Used to show the estimate IRCC publishes for applications like yours.',
  'profile.loadFailed': "Couldn't load your application",
  'profile.saveFailed': 'There was a problem saving your application. Please try again.',
  'profile.program': 'Program',
  'profile.region.title': 'Where do you plan to live?',
  'profile.region.note': 'IRCC publishes separate estimates for Quebec for some programs.',
  'profile.region.qswHint':
    'Quebec Skilled Worker is for people who plan to live in Quebec. If you do, choose "Quebec".',
  'profile.date.title': 'Date IRCC received your application',
  'profile.date.a11y': 'Date IRCC received your application, year month day',
  'profile.date.note':
    'Usually the date on your acknowledgement of receipt (AOR). Optional, but needed for the estimate for your month.',
  'profile.sharing.title': 'Community statistics',
  'profile.sharing.question': 'Include your milestone dates in community statistics?',
  'profile.sharing.note':
    'Only combined figures are shown, such as the typical number of days for a step, and only for groups of at least 5 people. Your notes and email are never shared. You can change this at any time.',
  'profile.sharing.yes': 'Yes, include my dates',
  'profile.sharing.yesDescription':
    'Your milestone dates count towards the combined figures other users see.',
  'profile.sharing.no': 'No, keep them out',
  'profile.sharing.noDescription': 'Your dates are only used for your own timeline and estimates.',
  'profile.error.program.title': 'Choose a program',
  'profile.error.program.message': 'Select the program you applied under.',
  'profile.error.region.title': 'Choose where you plan to live',
  'profile.error.region.message':
    'Under "Where do you plan to live?", choose "Outside Quebec" or "Quebec". IRCC publishes separate estimates for Quebec for some programs.',
  'profile.error.sharing.title': 'Choose whether to share your dates',
  'profile.error.sharing.message':
    'Under "Community statistics", choose "Yes, include my dates" or "No, keep them out". You can change this later.',
  'profile.error.invalidDate.title': 'Invalid date',
  'profile.error.invalidDate.message': 'Enter the date as YYYY-MM-DD, or leave it empty.',
  'profile.error.future.title': 'Future date',
  'profile.error.future.message': 'The date cannot be in the future.',
  'profile.error.year.message': 'Please check the year of this date.',
  'profile.discard.message': 'Your changes to your application details have not been saved.',

  // Settings
  'settings.title': 'Settings',
  'settings.account': 'Account',
  'settings.applicationDetails': 'Application details',
  'settings.signOut': 'Sign out',
  'settings.signOut.message': 'Are you sure you want to sign out?',
  'settings.signOut.failed': 'Failed to sign out. Please try again.',
  'settings.deleting': 'Deleting your account…',
  'settings.deleteAccount': 'Delete account and data',
  'settings.delete.title': 'Delete account?',
  'settings.delete.message':
    'This permanently deletes your account, your timeline and your notes. Your dates are also removed from community statistics. This cannot be undone.',
  'settings.delete.confirmTitle': 'Are you sure?',
  'settings.delete.confirmMessage': 'Your account and all your data will be deleted now.',
  'settings.delete.button': 'Delete my account',
  'settings.delete.failedTitle': 'Could not delete account',
  'settings.delete.failedMessage':
    'Something went wrong and your account was not deleted. Please try again.',
  'settings.help': 'Help, privacy and sources',
  'settings.support': 'Help and support',
  'settings.privacy': 'Privacy policy',
  'settings.openFailed': 'Could not open link',
  'settings.about': 'About',
  'settings.notesWarning':
    'Do not enter application numbers, UCI numbers or other identifying details in notes.',
  'settings.language': 'Language / Langue',
  'settings.language.system': 'System',
  'settings.language.systemDetail': 'Follows your device ({language})',
  'settings.version': 'Version {version}',
  'settings.versionBuild': 'Version {version} ({build})',
  'settings.versionUpdate': '{version} · update {update}',

  // Legal and sources
  'legal.nonAffiliation':
    'This app is not affiliated with, endorsed by, or connected to Immigration, Refugees and Citizenship Canada (IRCC) or the Government of Canada.',
  'legal.attribution':
    'Processing times: "Check processing times", by Immigration, Refugees and Citizenship Canada (IRCC). The figures are a copy of the version available at {url}. Earlier releases come from copies of the same IRCC files saved by the Internet Archive. Reproduced for non-commercial use, without affiliation with or endorsement by IRCC or the Government of Canada.',
  'legal.estimatesNotice':
    'Processing times are estimates, not guarantees, and are not legal or immigration advice. Always rely on your own IRCC account for the status of your application.',
  'legal.communityNotice':
    'Community statistics are calculated from dates entered by other users of this app. They are self-reported and may not match your situation.',
  'legal.source.processingTimes': 'IRCC: Check processing times',
  'legal.source.applicationStatus': 'IRCC: Check your application status',

  // Error screen
  'errorBoundary.title': 'Something went wrong.',
  'errorBoundary.body':
    'The app ran into an unexpected problem. Your saved timeline is not affected.',

  // Charts
  'chart.you': 'You',
  'chart.yourMonth': '{label}, your month',

  // IRCC's official estimate (estimates.ts)
  'estimate.months.lessThanOne': 'less than a month',
  'estimate.months.about': { one: 'about {count} month', other: 'about {count} months' },
  'estimate.headline.about': {
    one: 'About {count} month left',
    other: 'About {count} months left',
  },
  'estimate.headline.lessThanOne': 'Less than a month left',
  'estimate.headline.needMoreTime': 'IRCC says it needs more time',
  'estimate.headline.over10y': 'More than 10 years',
  'estimate.headline.none': 'No official estimate',
  'estimate.explanation.estimate.month':
    "IRCC's estimate of the time left to a final decision for applications received in {month}.",
  'estimate.explanation.estimate.noMonth':
    "IRCC's estimate of the time left to a final decision for your application.",
  'estimate.explanation.needMoreTime.month':
    'IRCC says it needs more time for applications received in {month} and gives no estimate.',
  'estimate.explanation.needMoreTime.noMonth':
    'IRCC says it needs more time for your application and gives no estimate.',
  'estimate.explanation.over10y.month':
    "IRCC's current estimate for applications received in {month}.",
  'estimate.explanation.over10y.noMonth': "IRCC's current estimate for your application.",
  'estimate.explanation.applyingToday.addDate':
    "IRCC's estimate for someone applying today. Add the date IRCC received your application to see the estimate for your month.",
  'estimate.explanation.applyingToday.noMonthEstimate':
    "IRCC's estimate for someone applying today. No estimate is published for your application month.",
  'estimate.explanation.none': 'IRCC does not publish a processing-time estimate for this program.',
  'estimate.explanation.programWide':
    'IRCC publishes the same estimate for every application month from {from} to {to}, including yours. It is a figure for everyone waiting {scope}, not your place in the queue.',
  'estimate.explanation.programWideListed':
    'IRCC publishes the same estimate for applications received in {months}, including your application month. It is a figure for everyone waiting {scope}, not your place in the queue.',
  'estimate.explanation.programWideOlder':
    'IRCC publishes the same estimate for {month}, your application month, as for every application month it lists for this program. It is a figure for everyone waiting {scope}, not your place in the queue.',
  'estimate.addReceivedDateHint':
    'Add the date IRCC received your application to see the estimate for your month.',
  'estimate.value.about': { one: 'about {count} month left', other: 'about {count} months left' },
  'estimate.value.lessThanOne': 'less than a month left',
  'estimate.value.noEstimate': 'no estimate',
  'estimate.value.over10y': 'over 10 years',
  'estimate.value.noData': 'no data',
  'estimate.value.notPublished': 'not published',
  'estimate.asOf': 'IRCC data updated {date}',
  'estimate.asOfWithFreshness': 'IRCC data updated {date}, {freshness}',
  'estimate.freshnessOnly': 'IRCC data {freshness}',
  'freshness.today': 'checked for updates today',
  'freshness.yesterday': 'checked for updates yesterday',
  'freshness.daysAgo': {
    one: 'checked for updates {count} day ago',
    other: 'checked for updates {count} days ago',
  },
  'freshness.notSince': 'not checked for updates since {date}',
  'freshness.unverifiedArchive':
    "from an archived copy, not yet checked against IRCC's current file",

  // How IRCC's estimate changed (summariseHistory)
  'history.unknownDate': 'Unknown date',
  'history.applyingToday': 'Applying today: {value}',
  'history.month.stayed':
    "From {from} to {to}, IRCC's estimate for applications received in {month} stayed at {value}.",
  'history.month.changed':
    "From {from} to {to}, IRCC's estimate for applications received in {month} went from {fromValue} to {toValue}.",
  'history.month.description':
    "IRCC's estimate of time left for applications received in {month}, as published at each update. Newest first.",
  'history.month.a11y':
    "IRCC's estimate of time left for applications received in {month}, at each IRCC update, newest first",
  'history.today.stayed':
    "From {from} to {to}, IRCC's estimate for someone applying today stayed at {value}.",
  'history.today.changed':
    "From {from} to {to}, IRCC's estimate for someone applying today went from {fromValue} to {toValue}.",
  'history.today.description':
    "IRCC's processing-time estimate for someone applying today, as published at each update. Newest first.",
  'history.today.a11y':
    "IRCC's processing-time estimate for someone applying today, at each IRCC update, newest first",
  'history.onlyOne':
    'Only one IRCC update ({date}) has been recorded so far. IRCC updates these estimates about once a month; changes will show here after the next update.',

  // IRCC's PR card figure
  'prCard.officialLabel': "IRCC's published processing time for new PR cards",
  'prCard.sentence.days': "IRCC's published processing time for new PR cards is {days}.",
  'prCard.sentence.daysUpdated':
    "IRCC's published processing time for new PR cards is {days} (updated by IRCC {date}).",
  'prCard.sentence.noNumber':
    'IRCC does not publish a number for new PR cards at the moment; it shows "{text}".',
  'prCard.sentence.noNumberUpdated':
    'IRCC does not publish a number for new PR cards at the moment; it shows "{text}" (updated by IRCC {date}).',
  'prCard.updatedLine': 'Updated by IRCC {date}',
  'prCard.updatedLineWithFreshness': 'Updated by IRCC {date}, {freshness}',
  'prCard.freshnessOnly': 'IRCC figure {freshness}',
  'prCard.caveat':
    'IRCC does not say which day it counts from, so the two numbers may not start on the same day.',

  // Trends (trends.ts)
  'trend.source.allLive':
    "Every update shown was downloaded from IRCC's file by this app's daily check.",
  'trend.source.allArchive':
    "Every update shown comes from copies of IRCC's file saved by the Internet Archive.",
  'trend.source.archiveBefore':
    "Updates before {date} come from copies of IRCC's file saved by the Internet Archive; later ones were downloaded by this app's daily check.",
  'trend.source.marked':
    'Updates marked "archived copy" come from copies of IRCC\'s file saved by the Internet Archive; the others were downloaded by this app\'s daily check.',
  'trend.note.earliestStored': 'the earliest IRCC update stored here',
  'trend.note.earliestOfLast': 'the earliest of the last {count} IRCC updates',
  'trend.note.firstToInclude': "IRCC's first update to include {month}",
  'trend.cohort.needMoreTime': 'no estimate (IRCC said it needs more time)',
  'trend.moved.first.estimate':
    'In {when} ({note}), IRCC estimated {value} for applications received in {month}.',
  'trend.moved.first.over10y':
    'In {when} ({note}), IRCC estimated over 10 years for applications received in {month}.',
  'trend.moved.first.needMoreTime':
    'In {when} ({note}), IRCC gave no estimate for applications received in {month}; it said it needed more time.',
  'trend.moved.first.none':
    'In {when} ({note}), IRCC published no figure for applications received in {month}.',
  'trend.moved.nextUpdate': "Changes will show here after IRCC's next update.",
  'trend.moved.last.same': 'In {when} it estimates the same: {value}.',
  'trend.moved.last.estimate': 'In {when} it estimates {value}.',
  'trend.moved.last.over10y': 'In {when} it estimates over 10 years.',
  'trend.moved.last.over10yStill': 'In {when} it still estimates over 10 years.',
  'trend.moved.last.needMoreTime': 'In {when} it gives no estimate; it says it needs more time.',
  'trend.moved.last.needMoreTimeStill':
    'In {when} it still gives no estimate; it says it needs more time.',
  'trend.moved.last.none': 'In {when} it publishes no figure for this month.',
  'trend.moved.last.noneStill': 'In {when} it still publishes no figure for this month.',
  'trend.moved.peopleAhead':
    'People ahead: about {first} in {firstWhen}, about {last} in {lastWhen}.',
  'trend.moved.count':
    "IRCC's count for this month: about {first} in {firstWhen}, about {last} in {lastWhen}.",
  'trend.row.sameFigures': 'same figures as the update before',
  'trend.row.samePeople': 'same people-ahead count as the update before',
  'trend.row.sameCount': 'same count as the update before',
  'trend.row.count': 'IRCC count: about {count}',
  'trend.row.peopleAhead': {
    one: 'About {count} person ahead',
    other: 'About {count} people ahead',
  },
  'trend.row.archived': 'archived copy',
  'trend.peopleChart.value': 'about {count} ahead',
  'trend.countChart.value': 'about {count}',
  'trend.repeat.same': "IRCC's {later} update repeats the figures of its {earlier} update.",
  'trend.repeat.samePeople':
    "IRCC's {later} update shows the same number of people ahead as its {earlier} update (about {count}).",
  'trend.repeat.sameCount':
    "IRCC's {later} update shows the same count as its {earlier} update (about {count}).",
  'trend.monthsChart.one':
    "IRCC's estimate of months left for applications received in {month}, at each IRCC update from {date}. Latest: {latest}.",
  'trend.monthsChart.many':
    "IRCC's estimate of months left for applications received in {month}, at each IRCC update from {from} to {to}. Latest: {latest}.",
  'trend.peopleChart.one':
    'People ahead of applications received in {month}, at each IRCC update from {date}.',
  'trend.peopleChart.many':
    'People ahead of applications received in {month}, at each IRCC update from {from} to {to}.',
  'trend.peopleChart.oneLatest':
    'People ahead of applications received in {month}, at each IRCC update from {date}. Latest: about {count}.',
  'trend.peopleChart.manyLatest':
    'People ahead of applications received in {month}, at each IRCC update from {from} to {to}. Latest: about {count}.',
  'trend.countChart.one':
    "IRCC's count for applications received in {month}, at each IRCC update from {date}.",
  'trend.countChart.many':
    "IRCC's count for applications received in {month}, at each IRCC update from {from} to {to}.",
  'trend.countChart.oneLatest':
    "IRCC's count for applications received in {month}, at each IRCC update from {date}. Latest: about {count}, which equals everyone waiting {scope}.",
  'trend.countChart.manyLatest':
    "IRCC's count for applications received in {month}, at each IRCC update from {from} to {to}. Latest: about {count}, which equals everyone waiting {scope}.",
  'trend.home.firstEstimate':
    "For applications received in {month}, IRCC's first estimate (published in {when}) said: {value}.",
  'trend.home.firstUpdate':
    "For applications received in {month}, IRCC's first update to include them (published in {when}) said: {value}.",
  'trend.home.earliestStored':
    'For applications received in {month}, the earliest IRCC update stored here (published in {when}) said: {value}.',
  'trend.home.earliestOfLast':
    'For applications received in {month}, the earliest of the last {count} IRCC updates (published in {when}) said: {value}.',
  'trend.step.yearValue': '{value} ({month})',
  'trend.step.one': 'IRCC published {value} in its {when} update.',
  'trend.step.year':
    'The last figure stored here for {year} is {startValue}, from {startWhen}. IRCC published {lastValue} in its {lastWhen} update.',
  'trend.step.yearMiddle':
    'The last figure stored here for {year} is {startValue}, from {startWhen}. IRCC published {middleValue} in {middleWhen} and {lastValue} in its {lastWhen} update.',
  'trend.step.month':
    'IRCC published {startValue} in {startWhen} and {lastValue} in its {lastWhen} update.',
  'trend.step.monthMiddle':
    'IRCC published {startValue} in {startWhen}, {middleValue} in {middleWhen} and {lastValue} in its {lastWhen} update.',
  'trend.step.chart.year':
    "IRCC's published processing time for new PR cards, the last figure stored here for each year, {from} to {to}. Latest: {latest}.",
  'trend.step.chart.month':
    "IRCC's published processing time for new PR cards, one point per month, {from} to {to}. Latest: {latest}.",
  'trend.step.chart.single':
    "IRCC's published processing time for new PR cards, one point per month, {when}. Latest: {latest}.",

  // Community statistics
  'community.quarter.headline': {
    one: '{period}, everyone {group} who shared their dates: median {median} ({count} person)',
    other: '{period}, everyone {group} who shared their dates: median {median} ({count} people)',
  },
  'community.quarter.detail':
    'Counts only people who started this step in {period} and have already finished it, so it leans towards shorter times than the step may take.',
  'community.quarter.range': 'Half took {p25}–{p75} days.',
  'community.eyebrow': 'Reported by app users',
  'community.title': 'How long each step took',
  'community.needProgram':
    'Add your program in your application details to see how long each step took for other app users in the same program.',
  'community.addProgram': 'Add my program',
  'community.halfTook': 'Half took {p25}–{p75} days',
  'community.reports': { one: '{count} report', other: '{count} reports' },
  'community.stillWaiting': { one: '{count} still waiting', other: '{count} still waiting' },
  'community.notOfficial': 'Reported by app users, not an official figure.',
  'community.onlyPooled':
    'No single month has {min} finished reports from people {group} yet, so only the combined figure for {period} is shown. Keeping your timeline up to date helps other applicants.',
  'community.notEnough.title': 'Not enough reports yet',
  'community.notEnough.body':
    '{step} times appear once at least {min} people {group} who started this step in the same month or quarter have reported finishing it. Keeping your timeline up to date helps other applicants.',
  'community.median.ranges':
    'Median days for {step}, by the month the step started. The darker band is the middle half of reports (shown from 10 reports).',
  'community.median.noRanges':
    'Median days for {step}, by the month the step started. The middle half of reports is shown once a month has 10 reports.',
  'community.median.a11y': 'Median days for {step}, {program}, by the month the step started',
  'community.recentNote':
    'Recent months only count people who have already finished, so they can look faster than they will turn out.',

  // Statistics screen
  'stats.title': 'Statistics',
  'stats.loading': 'Loading statistics...',
  'stats.loadFailed': "Couldn't load statistics",
  'stats.setup.title': 'See the estimate for your application',
  'stats.setup.body':
    'Choose your program and the date IRCC received your application to see the processing-time estimates IRCC publishes.',
  'stats.applyingToday': 'Applying today: {value}',
  'stats.inQueue': 'In total: {value}',
  'stats.byMonth.title': 'Time left by application month',
  'stats.byMonth.note':
    "IRCC's estimate of months left to a final decision, by the month the application was received.",
  'stats.byMonth.a11y': 'IRCC estimate of months left to a final decision, by application month',
  'stats.byMonth.programWide':
    'IRCC publishes the same figure for every application month from {from} to {to}: {value}, and about {count} people waiting {scope}. It shows no separate place in the queue for these months.',
  'stats.byMonth.programWideListed':
    'IRCC publishes the same figure for applications received in {months}: {value}, and about {count} people waiting {scope}. It shows no separate place in the queue for these months.',
  'stats.byMonth.programWideYours': 'This includes {month}, your application month.',
  'stats.byMonth.programWideOlder':
    'IRCC publishes the same figure for {month}, your application month.',
  'stats.cohort.title': 'Your application month over time',
  'stats.cohort.note':
    "IRCC's published estimate for applications received in {month}, at each IRCC update stored here that includes that month. Oldest on the left.",
  'stats.monthsLeft': 'Months left',
  'stats.peopleAhead': 'People ahead',
  'stats.peopleCount': "IRCC's count for your application month",
  'stats.peopleCountNote':
    'The latest count equals everyone waiting {scope}. IRCC does not say whether earlier counts did.',
  'stats.hideList': 'Hide the list of updates',
  'stats.showList': 'Show these updates as a list ({count})',
  'stats.list.a11y':
    "IRCC's estimate for applications received in {month}, at each IRCC update stored here, newest first",
  'stats.moved.title': "How IRCC's estimate has moved",
  'stats.changed.title': "How IRCC's estimate has changed",
  'stats.asOf': '{line}. Estimates, not guarantees.',
  'stats.source': 'Source: Government of Canada, IRCC processing times',
  'stats.changeProfile': 'Change program or date',
  'stats.prCard.eyebrow': "IRCC's published processing time",
  'stats.prCard.title': 'PR card for a new permanent resident',
  'stats.prCard.note':
    "IRCC's published time for issuing a first PR card to a new permanent resident. It does not apply to renewing or replacing a card.",
  'stats.prCard.trendTitle': 'PR card processing time over time',
  'stats.prCard.trendNoteYear':
    "IRCC's published time for a new PR card, one column per year: the last figure stored here for that year (mostly archived copies, which do not include every IRCC update). Oldest on the left.",
  'stats.prCard.trendNoteMonth':
    "IRCC's published time for a new PR card, one point per month. Oldest on the left.",
  'stats.prCard.showList': 'Show recent updates as a list ({count})',
  'stats.prCard.list.a11y':
    "IRCC's published processing time for new PR cards, by update, newest first",

  // IRCC's own wording, rebuilt from its structure (ircc-text.ts)
  'ircc.days': { one: '{count} day', other: '{count} days' },
  'ircc.weeks': { one: '{count} week', other: '{count} weeks' },
  'ircc.months': { one: '{count} month', other: '{count} months' },
  'ircc.years': { one: '{count} year', other: '{count} years' },
  'ircc.about': 'about {value}',
  'ircc.lessThan': 'less than {value}',
  'ircc.moreThan': 'more than {value}',
  'ircc.lessThanOneDay': 'less than a day',
  'ircc.lessThanOneWeek': 'less than a week',
  'ircc.lessThanOneMonth': 'less than a month',
  'ircc.lessThanOneYear': 'less than a year',
  'ircc.left': { one: '{value} left', other: '{value} left' },
  'ircc.peopleAhead': { one: '{count} person ahead of you', other: '{count} people ahead of you' },
  'ircc.people': { one: '{count} person', other: '{count} people' },
  'ircc.peopleWaiting': { one: '{count} person waiting', other: '{count} people waiting' },
  'ircc.needMoreTime': 'We need more time to process your application',
  'ircc.notEnoughData': 'Not enough data',
  'ircc.noData': 'No data available',
} as const;
