# App Store Connect answers (iPhone)

Listing text is in `listing.json`, reviewer notes in `review-notes.md`. Do not name other phone systems in the listing (guideline 2.3.10).

**App Privacy.** Tracking: no. Same as `ios/App/App/PrivacyInfo.xcprivacy`; change both together.

| Data | Linked to the person | Purpose |
|---|---|---|
| Name | Yes | App functionality |
| Email address | Yes | App functionality |
| User ID | Yes | App functionality |
| Other user content (a reminder email names the car and the service) | Yes | App functionality |

Fill-ups, rides and receipts stay on the phone, so they are not collected.

**Export compliance.** Only standard encryption (HTTPS, Keychain): `ITSAppUsesNonExemptEncryption` is `false`.

**Account deletion (5.1.1).** Account tab > Delete account.

**Devices.** iPhone only, portrait, iOS 16 or later. Apple also tries iPhone apps on an iPad.
