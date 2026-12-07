/*
 * Calisthenics : envoi des rappels de séance (notifications).
 * Lancé chaque heure par .github/workflows/rappels.yml.
 *
 * Variables d'environnement (secrets GitHub) :
 *   SUPABASE_SERVICE_ROLE_KEY  clé serveur Supabase (jamais dans le site)
 *   VAPID_PRIVATE_KEY          clé privée des notifications
 * Lues dans js/config.js si absentes : SUPABASE_URL, VAPID_PUBLIC_KEY.
 * Les journaux GitHub d'un dépôt public sont visibles de tous : on n'y écrit que des totaux.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DAY = 864e5;

/* Date, heure et jour de la semaine (1 = lundi … 7 = dimanche) dans le fuseau de l'abonné. */
export function localParts(tz, now) {
  let f;
  try {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' });
  } catch (e) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' });
  }
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  const weekday = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday];
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekday };
}

/*
 * Un rappel est dû le bon jour, à partir de l'heure choisie (jusqu'à 22 h, pour rattraper
 * un éventuel retard de GitHub), une seule fois par jour, et pas si la séance est déjà faite.
 */
export function isDue(row, now) {
  const p = localParts(row.tz, now);
  const days = (row.days || []).map(Number);
  if (!days.includes(p.weekday)) return null;
  if (p.hour < Number(row.hour) || p.hour >= 23) return null;
  if (row.last_sent_on === p.date) return null;
  if (row.ctx && row.ctx.last === p.date) return null;
  return p;
}

/* Texte du rappel, selon où en est la personne. */
export function message(row, p) {
  const ctx = row.ctx || {};
  const streak = Number(ctx.streak) || 0, lost = Number(ctx.lastStreak) || 0;
  const left = Math.max(0, (Number(ctx.goal) || 0) - (Number(ctx.weekDone) || 0));
  const daysLeft = 8 - p.weekday; // jours restants dans la semaine, aujourd'hui compris
  const since = ctx.last ? Math.round((Date.parse(p.date) - Date.parse(ctx.last)) / DAY) : null;
  const s = (n) => (n > 1 ? 's' : '');
  // 1. Série en cours mais en danger cette semaine
  if (streak >= 1 && left > 0 && (p.weekday >= 5 || left >= daysLeft - 1)) {
    return { title: 'Ta série est en jeu !', body: `${streak} semaine${s(streak)} d’affilée : encore ${left} séance${s(left)} avant dimanche pour la garder.` };
  }
  // 2. Série cassée : on la relance
  if (streak === 0 && lost >= 1) {
    return { title: 'On relance ta série ?', body: `Ta série s’est arrêtée à ${lost} semaine${s(lost)}. Une séance aujourd’hui, et c’est reparti !` };
  }
  // 3. Longue pause
  if (since !== null && since >= 3) {
    return { title: `${since} jours sans séance`, body: since >= 7 ? 'Tu me manques ! On reprend en douceur, une séance courte suffit.' : 'Reprends ta série aujourd’hui : une séance et c’est reparti.' };
  }
  // 4. Pas encore de série
  if (since === null || streak === 0) {
    return { title: 'Lance ta série !', body: `Tiens ${ctx.goal || 3} séances cette semaine pour démarrer ta première série.` };
  }
  // 5. Série en bonne voie
  return { title: 'Garde ta série en vie', body: `${streak} semaine${s(streak)} d’affilée : ta séance du jour t’attend.` };
}

function fromConfig(name) {
  try {
    const src = readFileSync(new URL('../js/config.js', import.meta.url), 'utf8');
    const m = src.match(new RegExp(name + "\\s*:\\s*'([^']*)'"));
    return m ? m[1] : '';
  } catch (e) { return ''; }
}

async function main() {
  const url = process.env.SUPABASE_URL || fromConfig('supabaseUrl');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const pub = process.env.VAPID_PUBLIC_KEY || fromConfig('vapidPublicKey');
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!url || !key || !pub || !priv) {
    console.log('Rappels non configurés (voir docs/MISE-EN-LIGNE.md) : rien à envoyer.');
    return;
  }
  const { default: webpush } = await import('web-push');
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:rappels@calisthenics.invalid', pub, priv);
  const api = `${url.replace(/\/$/, '')}/rest/v1/push_subscriptions`;
  // Anciennes clés (JWT « eyJ… ») : en-tête apikey + Authorization. Nouvelles clés « sb_secret_… » :
  // seulement l'en-tête apikey (Supabase refuse une clé non JWT dans Authorization).
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;

  const res = await fetch(`${api}?select=endpoint,subscription,days,hour,tz,ctx,last_sent_on`, { headers });
  if (!res.ok) {
    const hint = res.status === 401 || res.status === 403
      ? ' : vérifie que le secret SUPABASE_SERVICE_ROLE_KEY contient la clé secrète (service_role ou sb_secret_…), pas la clé publique.'
      : res.status === 404 ? ' : la table push_subscriptions est absente, exécute supabase/schema.sql.' : '';
    let detail = '';
    try { const j = await res.json(); detail = ` [${j.code || ''} ${String(j.message || j.msg || j.error || '').slice(0, 160)}]`; } catch (e) { /* pas de détail */ }
    throw new Error(`Lecture des abonnements impossible (HTTP ${res.status})${detail}${hint}`);
  }
  const rows = await res.json();
  const now = new Date();
  let sent = 0, gone = 0, failed = 0;
  for (const row of rows) {
    const p = isDue(row, now);
    if (!p) continue;
    const where = `${api}?endpoint=eq.${encodeURIComponent(row.endpoint)}`;
    try {
      await webpush.sendNotification(row.subscription, JSON.stringify({ ...message(row, p), url: './#accueil', tag: 'rappel' }), { TTL: 3 * 3600, urgency: 'normal' });
      await fetch(where, { method: 'PATCH', headers, body: JSON.stringify({ last_sent_on: p.date }) });
      sent++;
    } catch (err) {
      if (err && (err.statusCode === 404 || err.statusCode === 410)) {
        await fetch(where, { method: 'DELETE', headers });
        gone++;
      } else failed++;
    }
  }
  console.log(`${rows.length} abonnement(s) · ${sent} rappel(s) envoyé(s) · ${gone} expiré(s) supprimé(s) · ${failed} échec(s)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
