/*
 * Comptes en ligne (gratuits) avec Supabase.
 * Laisse ces deux champs vides pour utiliser l'application sans compte :
 * la progression reste alors sur l'appareil.
 * Pour activer les comptes, suis docs/MISE-EN-LIGNE.md puis colle ici :
 *  - l'URL du projet (Project Settings → API → Project URL)
 *  - la clé « anon public » ou « publishable » (Project Settings → API Keys). Elle est publique par conception :
 *    ce sont les règles de sécurité de la base (supabase/schema.sql) qui protègent les données.
 * Les rappels (notifications) utilisent en plus vapidPublicKey ci-dessous.
 */
window.GRAVITE_CONFIG = {
  supabaseUrl: 'https://zeloxipzgdcmrgrkonsn.supabase.co',
  supabaseAnonKey: 'sb_publishable_Y2V4pEDgiMNpsuzb668ORw_655XZQ4K',
  /* Clé publique des notifications (VAPID), à créer avec outils/cles-notifications.html.
     La clé privée correspondante va uniquement dans les secrets GitHub. */
  vapidPublicKey: 'BHy2tpdx33SYhpant-VsKwSd2W4TRy89rRT60zACvw88XoS1ULr40CMdtnmKKEr75Dq1RiJ2do1Am9SgV5xd25Q'
};
