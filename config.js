// Paste your Supabase project credentials here to make the wall shared online.
// See README.md for the 2-minute setup guide.
//
// Leave these blank to run in local preview mode (saved in this browser via IndexedDB).

window.MEMORY_WALL_CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  // Must match the bucket and table names created by setup.sql
  STORAGE_BUCKET: "memories",
  TABLE_NAME: "memories",
  // Max voice recording length in seconds
  MAX_AUDIO_SECONDS: 120,
  // Site heading (feel free to personalize!)
  WALL_TITLE: "Friends Memory Wall",
  WALL_SUBTITLE: "little photos, sweet notes & voices from our favorite people",
};
