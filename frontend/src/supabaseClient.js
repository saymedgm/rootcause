import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

if (!isSupabaseConfigured) {
  console.warn(
    "Supabase configuration is missing. Make sure to define VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your frontend/.env file."
  );
}

export const supabase = createClient(
  supabaseUrl || 'https://zzcbqdnsqwabhzvgslzf.supabase.co',
  supabaseKey || 'sb_publishable_5nFQsF_HAmSjVlLDqLE5iA_e48Lv6DV',
  {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      persistSession: true,
      flowType: 'implicit'
    }
  }
);
