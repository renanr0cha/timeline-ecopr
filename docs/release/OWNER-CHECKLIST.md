# Release checklist (owner)

Everything here needs your accounts, a device or a decision. Work from top to bottom.
Related files: [privacy answers](privacy-answers.md), [store listing](store/listing.md),
[store questionnaires](store/questionnaires.md), [screenshots](store/screenshots.md),
[dependency audit](dependency-audit.md).

**Rule for every release: the app stays free, with no ads and no purchases.** IRCC's figures may be
copied for non-commercial use only
([IRCC terms](https://www.canada.ca/en/immigration-refugees-citizenship/corporate/terms-conditions.html)).
Ads, a paid version or a subscription need written permission from IRCC first (Crown copyright
clearance). A unit test fails if a known ad, purchase or analytics package is added.

## 1. Decide before the first upload (cannot be changed later)

- [x] **App ID.** Decided: `app.northedge.prtimeline` on both platforms (`ios.bundleIdentifier` and
      `android.package` in `app.json`), under your own domain. It is permanent once published.
      - It replaces `com.timeline.pr`, used by earlier development and preview builds. Phones treat
        the two as different apps: a build with the new ID installs beside an old one and starts
        without its data (signed out, default settings). Sign in to get your timeline back from the
        server, then delete the old app.
      - Local `ios/` and `android/` folders generated before the change keep the old ID. Run
        `npx expo prebuild --clean` once before the next local build.
- [ ] **Name.** The app is called **Pousar** (it was PR Timeline until 23 December 2026). Before you
      publish, search "Pousar" in the
      [Canadian trademark database](https://ised-isde.canada.ca/cipo/trademark-search/) and check that
      nobody uses it, or something close, for an app or for immigration services. The name can still
      be changed after publishing; the app ID, which keeps the old name, cannot.
- [ ] **Icon.** The icon is now a rising timeline ending in a check mark, white on red, with no leaf.
      The previous one, a white maple leaf on red, was close to the Canadian flag: the flag symbol may
      not be reproduced without written authorization (same IRCC terms), and both stores reject apps
      that look governmental. Confirm you are happy with the new icon before the first upload.
      - Other leaf-free option: `assets/source/alternates/concept-b-vertical-timeline.svg` (a static
        draft). Every `candidate-*` and `previous-*` file in that folder contains the leaf.
      - To go back to the leaf: set `MARK = "leaf"` in `assets/source/generate.py`, run
        `sh assets/source/build.sh` and commit the result. This restores the app icon, splash, favicon,
        website icons and link previews. Expect a possible rejection.

## 2. Accounts

- [ ] [Apple Developer Program](https://developer.apple.com/programs/enroll/) enrolment (yearly fee).
- [ ] [Google Play Console](https://play.google.com/console/signup) account (one-time fee, identity check).
      A **personal** account created after 13 November 2023 must run a closed test (step 8).
- [ ] [Expo account](https://expo.dev/accounts/carlosrenan) with access to the linked EAS project.

## 3. Sentry project settings

Open the [`pr-timeline` security settings](https://cr-m6.sentry.io/settings/projects/pr-timeline/security-and-privacy/).

- [ ] **Prevent Storing of IP Addresses**: on. The app already sends `sendDefaultPii: false`; native
      crash reports do not pass through the app's own filter, so this setting matters.
- [ ] **Data Scrubber** and **Use Default Scrubbers**: on.
- [ ] Create an [organization auth token](https://cr-m6.sentry.io/settings/auth-tokens/) for step 4. Never put it in a file in
      the repository.

## 4. EAS environment variables

These must exist in **both** the `preview` and `production` environments before the first build or
update. Commands and values are in the README ("Before the first update" and "Crash reporting").

| Name | Visibility | Without it |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | plaintext | builds use `eas.json`; an **update** would have no server |
| `EXPO_PUBLIC_PRIVACY_POLICY_URL` | plaintext | an update hides the privacy link |
| `EXPO_PUBLIC_SUPPORT_URL` | plaintext | an update hides the support link |
| `EXPO_PUBLIC_SENTRY_DSN` | plaintext | an update sends no crash reports |
| `SENTRY_AUTH_TOKEN` | sensitive | stack traces are unreadable |
| `SENTRY_ORG` | plaintext | same |
| `SENTRY_PROJECT` | plaintext | same |

- [ ] If you set the privacy and support URLs on expo.dev before 23 December 2026, they have the old
      address. Update both, in both environments: run the README's two commands for them again, or edit
      them on expo.dev (project > **Environment variables**). They must be
      `https://pousar.northedge.app/privacy` and `https://pousar.northedge.app/support`. The API
      address has not changed. The old links still work, through a redirect.
- [ ] Check: `npx eas-cli@latest env:list production` and `npx eas-cli@latest env:list preview`.

## 5. Deploy the server and the site, then create the reviewer account

- [x] Site address (set on 23 December 2026): the site's Coolify application has both domains,
      `https://pousar.northedge.app` and `https://prcanada.northedge.app`. Keep the old one: it
      redirects, and builds made before the rename open it.
- [ ] Deploy the API application from the merged branch. Deploy the **site** only together with the
      email switch below: its privacy page names Cloudflare as the email sender.
- [x] Coolify, API application: `MAIL_FROM` shows the name Pousar (set on 23 December 2026).
- [ ] Email through Cloudflare, so users stop seeing a personal Gmail address. In the Cloudflare
      account that holds `northedge.app` (already set up under Email Service > Email Sending): upgrade to **Workers Paid** and create an API token with
      only Account > **Email Sending: Edit**. In Coolify, API application, set together
      `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_EMAIL_TOKEN` and
      `MAIL_FROM=Pousar <no-reply@northedge.app>`, then redeploy, and deploy the
      **site**. Once a code arrives, delete
      `SMTP_URL` and revoke the Gmail app password.
- [ ] Set up a mailbox or alias `app-review@northedge.app` (the address must start with `app-review`).
- [ ] Coolify, API application, **Terminal**:

      DEMO_ACCOUNT_EMAIL=app-review@northedge.app npm run demo-account -- create

      Save the printed password in your password manager; it is shown once.
- [ ] Sign in with it in the app. "Confirm your email" stays visible in Settings: that is expected,
      and it keeps the sample dates out of community statistics.
- [ ] App Store Connect: your app > version page > **App Review Information** > tick **Sign-in
      required** and enter the email and password. Paste the review notes from
      [questionnaires](store/questionnaires.md#review-notes).
- [ ] Play Console: **Policy and programs > App content > App access** > "All or some functionality
      is restricted" > add the same email and password.
- [ ] Run `create` again before each submission: a reviewer may have deleted the account while
      testing deletion. That makes a new password, so update both consoles (or pass the old one in
      `DEMO_ACCOUNT_PASSWORD`).

## 6. First production builds

- [ ] Run the app's checks: `npm run typecheck && npm run lint && npm test`.
- [ ] The name under the icon is part of the build: phones show "Pousar" only after a new build, not
      after an over-the-air update. For a local build, run `npx expo prebuild --clean` once first.
- [ ] Build:

      npx eas-cli@latest build --platform ios --profile production
      npx eas-cli@latest build --platform android --profile production

      iOS asks for your Apple login and creates the certificates. Android creates the **upload key**
      and an `.aab`. Build numbers increase automatically; `version` in `app.json` does not.
- [ ] **Back up the Android upload key now**: `npx eas-cli@latest credentials --platform android` >
      production > download the credentials. Store the keystore and its passwords in your password
      manager, then delete the local copies. Keep Play App Signing on: Google can then reset a lost
      upload key.
- [ ] In the iOS build, check the privacy report (Xcode > Organizer > archive > Generate Privacy
      Report) lists the types in [privacy answers](privacy-answers.md).

## 7. Create the store entries and submit

- [ ] [App Store Connect](https://appstoreconnect.apple.com/apps): **+ > New App**, name
      `Pousar: PR Timeline`, bundle ID `app.northedge.prtimeline`. Copy the Apple ID number (App
      Information) and your
      [Team ID](https://developer.apple.com/account#MembershipDetailsCard) into `eas.json`,
      replacing the two `REPLACE_WITH_...` values. They are identifiers, not secrets.
- [ ] [Play Console](https://play.google.com/console): **Create app** (free, app). Upload the first
      `.aab` by hand to **Internal testing**; Google's API does not accept the first one
      ([why](https://expo.fyi/first-android-submission)).
- [ ] For later Android submissions, create a
      [service account key](https://expo.fyi/creating-google-service-account) and upload it to EAS
      with `npx eas-cli@latest credentials --platform android`. Do not save it in the repository.
- [ ] Submit:

      npx eas-cli@latest submit --platform ios --profile production --latest
      npx eas-cli@latest submit --platform android --profile production --latest

      iOS goes to TestFlight. Android goes to internal testing as a draft that you release by hand.
- [ ] Fill in the listing, privacy and questionnaire pages from the files linked at the top.

## 8. Test

- [ ] On a real iPhone and a real Android phone, with the **store** build: sign up, confirmation
      email, sign out and in, password reset, add/edit/delete a milestone, the source link on the
      estimate card, French, Statistics, and **Delete account and data**.
- [ ] Play closed test (new personal accounts): at least **12 testers opted in for 14 days in a row**,
      then **Dashboard > Apply for production**
      ([rules](https://support.google.com/googleplay/android-developer/answer/14151465)). Start early:
      this is the longest wait.
- [ ] TestFlight with a few people.
- [ ] First over-the-air update: publish to `preview` first (README, "Shipping an update"). After any
      native change, raise `version` in `app.json` and make a new store build before updating.

## 9. Content to finish

- [ ] French review by a native speaker: the listing, the reworded strings in
      `src/i18n/messages/fr.ts` and the French site pages.
- [ ] Capture the [screenshots](store/screenshots.md) from the release build. Those on the landing
      page are not store screenshots: they were taken in a browser (`site/README.md`).
- [ ] After approval, replace "Coming soon" on the site with the store links (`site/README.md`).

## Handling a deletion request sent by email

The public page promises this for people without the app. After confirming that the request comes
from the account's address, run in the Coolify database terminal (`psql`):

    delete from users where email = 'the-address';

It must report `DELETE 1`; everything else of theirs is deleted with it. Then reply to confirm.
