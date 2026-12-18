import { createClient } from "npm:@supabase/supabase-js@2";
import { handleConfirmation } from "./handler.mjs";

const url = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !serviceKey) throw new Error("Supabase-konfiguration för e-postbekräftelse saknas.");

const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
});

Deno.serve(request => handleConfirmation(request, admin));
