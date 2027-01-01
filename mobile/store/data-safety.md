# Play Console: Data safety answers (draft)

Taken from what the code does on 1 January 2027. Check them against the form before sending; the owner signs them.

| Question | Answer | Why |
|---|---|---|
| Does the app collect or share user data? | Yes, collects. Not shared for anyone else's use | Supabase, Vercel and Gmail handle it for Safri |
| Encrypted in transit? | Yes | Every address is https, and the app blocks anything else |
| Can people ask for deletion? | Yes | Account > Delete account, and https://safri.vercel.app/delete-account |

| Data | Collected | Required | Purpose |
|---|---|---|---|
| Name | Yes, with an account | Optional | Account management |
| Email address | Yes, with an account | Optional | Account management, app functionality (reminder emails) |
| User IDs (Google or Safri account ID) | Yes, with an account | Optional | Account management |
| Photos: link to the Google profile picture | Yes, with Google sign-in | Optional | Account management |
| Other user content: plate, vehicle name, odometer, parts due | Yes, only to write a reminder email. A copy stays in our Gmail Sent folder | Optional (switch on the Account page) | App functionality |
| Device or other IDs: hashed internet address | Yes, when an account email is asked for; kept about a day | Optional | Fraud prevention, security |
| Fill-ups, services, rides, receipt photos | Not collected by us: they stay on the phone or go to the person's own Google Drive | | |
| Location, contacts, advertising ID, analytics, crash logs | No | | |

Nothing is collected when someone uses "Continue without sign-in".
