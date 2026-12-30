/* Zugangsdaten des Firebase-Projekts. Diese Werte sind nicht geheim, geschützt wird über die Regeln in Firebase.
   Solange hier null steht, zeigt die Seite nur einen Hinweis. */
window.KZ_CONFIG = {
  apiKey: "AIzaSyCpO9_Plsw7C_9wjPG5W0efTjJ78Yv2R6Q",
  authDomain: "kuechenzettel-28d64.firebaseapp.com",
  projectId: "kuechenzettel-28d64",
  storageBucket: "kuechenzettel-28d64.firebasestorage.app",
  messagingSenderId: "730772634986",
  appId: "1:730772634986:web:670acaebcce338ab83b913"
};
/* Adresse des Dienstes bei Cloudflare für den Link-Import (cloudflare-worker.js). Solange hier null steht, gibt es den Import nicht. */
window.KZ_HOLER = "https://kuechenzettel-import.legendofscoopex.workers.dev";
/* Wer bei Google anders heißt, als er in der App stehen soll: erstes Wort des Google-Namens (klein) → Name */
window.KZ_NAMEN = { nxt: "Max" };
