/* App configuration. Paste your Google OAuth Client ID here (see README, "Google Cloud setup").
   Supabase (optional): records which Google accounts sign in (see README, "Sign-in records").
   The publishable key is safe in the browser; the secret key never goes here (the Edge Function gets it from Supabase). */
const PETROL_CONFIG = {
  GOOGLE_CLIENT_ID: "488491697813-03g8gh1it1bdp66rq0ek5934u8go112h.apps.googleusercontent.com",
  SUPABASE_URL: "https://ffzaaamamplyiiywuwiq.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_AzcZplhntA1cIh6PqhmLHw_QieX4Hco",
  APP_ORIGIN: "https://safri.vercel.app",    /* where the phone app finds our /api functions */
  RIDES: true    /* the Rides page (inDrive, Yango, Other): add rides by hand. ?rides=preview shows it with made-up rides */
};
