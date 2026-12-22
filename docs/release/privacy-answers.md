# Privacy answers for both stores

Based on the code on 22 December 2026. If the app starts to collect something else, change these
answers, `ios.privacyManifests` in `app.json` and the privacy policy together.

- Privacy policy: `https://prcanada.northedge.app/privacy` (French: `/fr/privacy`)
- Account deletion: `https://prcanada.northedge.app/delete-account` (French: `/fr/delete-account`)

## What leaves the device

| Data | Goes to | Tied to the account |
| --- | --- | --- |
| Email, password (stored as a hash) | our API | yes |
| Program, region, received date, milestones, notes, sharing choice | our API | yes |
| Account ID (random, created by our server) | our API and its logs | yes |
| Crash reports: error, stack trace, device model, OS and app version; for native crashes also memory, storage, locale, time zone and a random install ID | Sentry | no |
| Update check: app version, platform, update IDs, a random install ID | Expo | no |

No advertising ID, location, contacts, analytics or tracking.

## App Store: App Privacy

"Do you or your third-party partners collect data from this app?" **Yes.** For every type:
purpose **App Functionality** only; used for tracking **No**.

| Apple category | Type | Linked to the user |
| --- | --- | --- |
| Contact Info | Email Address | Yes |
| Identifiers | User ID | Yes |
| User Content | Other User Content (dates, application details, notes) | Yes |
| Identifiers | Device ID (the install IDs above) | No |
| Diagnostics | Crash Data | No |
| Diagnostics | Other Diagnostic Data | No |

The install IDs are per installation, not hardware IDs; they are declared as Device ID to be on the
safe side. Sentry's own SDK manifest also lists Performance Data. The app turns performance
monitoring off, so do not declare it.

The same list is in `app.json`. The required-reason API codes there are the union of those declared
by the installed SDKs (React Native, AsyncStorage, Expo modules, Sentry); a unit test compares them
with the packages in `node_modules`. Sentry's manifest ships with its native pod, not in npm, so it
was checked against the SDK's published file: its three codes are included.

## Google Play: Data safety

- Collects or shares required user data types: **Yes**
- All data encrypted in transit: **Yes** (HTTPS only)
- Account creation: **Username and password** (the username is the email)
- Users can delete their account in the app and at the deletion URL above: **Yes**
- Users can ask to delete some data without deleting the account: **Yes** (single entries, in the app)

| Google category | Type | Collected | Shared | Required or optional | Purpose |
| --- | --- | --- | --- | --- | --- |
| Personal info | Email address | Yes | No | Required | App functionality, Account management |
| Personal info | User IDs | Yes | No | Required | App functionality, Account management |
| Personal info | Other info (program, region, received date) | Yes | No | Optional | App functionality |
| App activity | Other user-generated content (milestones, notes) | Yes | No | Optional | App functionality |
| App info and performance | Crash logs | Yes | No | Required | App functionality |
| App info and performance | Diagnostics | Yes | No | Required | App functionality |
| Device or other IDs | Device or other IDs | Yes | No | Required | App functionality |

None is processed only ephemerally. "Shared" is No because Sentry, Expo, the hosting and backup
providers and the mail provider process data on our behalf, which Google does not count as sharing.
Community statistics show only combined figures, from people who chose to take part.

**Advertising ID declaration:** the app does not use one.
