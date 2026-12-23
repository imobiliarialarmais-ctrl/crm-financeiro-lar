// Cliente da API do Imobzi (https://api.imobzi.app/v1) e utilitários comuns.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

export const admin = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

// Libera a chamada se vier da rotina agendada (service role) ou de um usuário com um dos papéis.
export async function autorizar(req: Request, papeis: string[]): Promise<string | null> {
  const cron = req.headers.get("x-cron-token");
  if (cron) { const { data } = await admin().rpc("cron_token_valido", { t: cron }); return data === true ? null : "token inválido"; }
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return "sem login";
  if (token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return null;
  const sb = admin();
  const { data: u } = await sb.auth.getUser(token);
  if (!u?.user) return "login inválido";
  const { data: p } = await sb.from("perfis").select("papel,ativo").eq("id", u.user.id).single();
  if (!p?.ativo || !papeis.includes(p.papel)) return "sem permissão";
  return null;
}

const BASE = "https://api.imobzi.app";
export async function imobzi(path: string, init: { method?: string; qs?: Record<string, unknown>; body?: unknown } = {}) {
  const key = Deno.env.get("IMOBZI_SECRET");
  if (!key) throw new Error("Chave do Imobzi não configurada (segredo IMOBZI_SECRET no Supabase).");
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(init.qs || {})) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const r = await fetch(url, {
      method: init.method || "GET",
      headers: { "X-Imobzi-Secret": key, "Content-Type": "application/json", Accept: "application/json" },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    if (r.status === 429) { await new Promise((s) => setTimeout(s, 2000 * (tentativa + 1))); continue; } // limite: 120 req/min
    const txt = await r.text();
    let data: any = null;
    try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
    if (!r.ok) throw new Error(`Imobzi ${r.status} em ${path}: ${typeof data === "string" ? data.slice(0, 300) : JSON.stringify(data).slice(0, 300)}`);
    return data;
  }
  throw new Error("Imobzi: limite de requisições excedido");
}

// Lê o primeiro caminho existente num objeto ("a.b.0.c").
export function pick(o: any, ...paths: string[]): any {
  for (const p of paths) {
    let v = o;
    for (const k of p.split(".")) { if (v == null) break; v = v[k]; }
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return null;
}
export const num = (v: any) => { if (v == null || v === "") return null; const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return isFinite(n) ? n : null; };
export const dia = (v: any) => (v ? String(v).slice(0, 10) : null);
