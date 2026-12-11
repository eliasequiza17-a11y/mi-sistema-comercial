// Conexión con Supabase

const SUPABASE_URL = "https://xozkswrxegzvukdmdoqx.supabase.co";

const SUPABASE_ANON_KEY = "sb_publishable_YFFkImJiWg5o-xnAux4VFA_YdPoONU8";

// Crear conexión
window.supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

console.log("Conexión con Supabase inicializada");