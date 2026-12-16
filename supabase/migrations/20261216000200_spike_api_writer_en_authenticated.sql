-- Spike T-02: postgres no puede conceder USAGE en el esquema auth (es de supabase_admin).
-- api_writer hereda de authenticated, que ya lo tiene, y así puede usar auth.uid() y auth.jwt().
grant authenticated to api_writer;
