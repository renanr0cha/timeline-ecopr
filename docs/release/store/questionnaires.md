# Store questionnaires

The stores reword these forms from time to time: answer by meaning.

## App Store age rating

- All content questions (violence, profanity, horror, sexual content, alcohol/drugs, medical or
  treatment content, gambling, contests, loot boxes): **None / No**.
- Unrestricted web access: **No** (links open in the phone's browser).
- User-generated content: **No** (notes are private; others only ever see combined figures).
- Messaging or chat: **No**. Advertising: **No**. Parental controls, age checks: **No**.

Expected result: **4+**. The privacy policy says the app is for adults and not directed at children
under 16; you can choose a higher rating on the same page to match it.

## Google Play content rating (IARC)

Category: utility, productivity, communication or other. Violence, sexuality, language, controlled
substances, gambling, purchases, location sharing, users interacting or exchanging content: **No**.
Expected result: suitable for everyone.

## Google Play: App content

| Section | Answer |
| --- | --- |
| Government apps | **No**, the app is not developed by or on behalf of a government. It shows information published by IRCC; the source link and the independence statement are in the description and the app |
| Ads | No |
| App access | Restricted: enter the reviewer account |
| Target audience | 18 and over only |
| News app | No |
| Health apps | None of the listed features |
| Financial features | None |
| Data safety | See [privacy answers](../privacy-answers.md) |

## App Store: other answers

- Export compliance: already answered in the build (`usesNonExemptEncryption: false`; HTTPS only).
- Content rights: the app **does** show third-party content, and you have the right to use it:
  IRCC's terms allow non-commercial reproduction with the attribution the app shows.
- Trader status (EU Digital Services Act): your own legal declaration. If unsure, get advice.

## Review notes

Paste into App Review Information > Notes. Put the password in its own field, not here.

```text
PR Timeline is an independent personal tracker. It is not affiliated with or endorsed by IRCC or the Government of Canada; this is stated on the sign-in screen, in Settings > About and on our website.

Sign in with the account provided. It holds made-up sample data. An account is needed because the app stores the user's own timeline and syncs it between devices.

Source of the processing times (public, reproduced non-commercially under IRCC's terms):
https://www.canada.ca/en/immigration-refugees-citizenship/services/application/check-processing-times.html

- "Confirm your email" in Settings is optional and does not limit the app.
- Community statistics may be empty: a figure appears only when at least 5 people have reported it.
- Account deletion: Settings > Delete account and data. If you delete the provided account, contact support@northedge.app and we will recreate it.
- The app is free, with no ads and no purchases.
```

## Review risks

1. **The icon** no longer has a maple leaf. If you go back to the leaf version, it can look
   governmental. See the checklist, step 1.
2. **Sign-in required.** Apple's guideline 5.1.1(v) asks apps to work without an account when they
   have no significant account features. The timeline is one, but a reviewer may ask why the public
   IRCC estimates also need sign-in. Reply with the notes above; if it is refused, letting signed-out
   users see the estimate is the likely fix.
