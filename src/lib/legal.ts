/**
 * Dati legali del portale in UN solo punto (informativa privacy, cookie policy,
 * avviso al primo accesso). I campi marcati DA_COMPLETARE vanno riempiti con i
 * dati societari reali e il testo va fatto rivedere a un consulente privacy.
 */
export const DA_COMPLETARE = '[da completare]';

export const LEGAL = {
  lastUpdate: '28 novembre 2026',
  controller: {
    name: 'Pratelli Rappresentanze S.r.l.', // ragione sociale esatta: DA VERIFICARE
    address: 'Via Livornese Ovest 22/A, 56035 Casciana Terme Lari (PI)',
    vat: DA_COMPLETARE,
    pec: 'farewellsrl@pec.cgn.it',
    privacyEmail: DA_COMPLETARE as string, // es. privacy@… — se vuoto si usa la PEC
  },
};

export const privacyContact = () =>
  LEGAL.controller.privacyEmail !== DA_COMPLETARE ? LEGAL.controller.privacyEmail : LEGAL.controller.pec;

/** Strumenti che il portale salva sul dispositivo. Tutti TECNICI: nessun consenso richiesto. */
export const DEVICE_STORAGE: { name: string; type: string; purpose: string; duration: string }[] = [
  { name: 'sb-…-auth-token', type: 'Local storage', purpose: 'Mantiene l\'accesso all\'account (sessione di login).', duration: 'Fino al logout' },
  { name: 'mm-theme', type: 'Local storage', purpose: 'Ricorda il tema chiaro/scuro scelto.', duration: 'Fino a cancellazione' },
  { name: 'mm-intro-seen', type: 'Local storage', purpose: 'Evita di riproporre il video d\'introduzione.', duration: 'Fino a cancellazione' },
  { name: 'mm-privacy-notice', type: 'Local storage', purpose: 'Ricorda che hai letto l\'avviso privacy.', duration: 'Fino a cancellazione' },
  { name: 'measuremaster-offline', type: 'IndexedDB', purpose: 'Misure e foto salvate senza rete, inviate al ritorno della connessione.', duration: 'Fino all\'invio' },
  { name: 'Cache dell\'app (service worker)', type: 'Cache Storage', purpose: 'Fa funzionare l\'app installata anche offline e la rende più veloce.', duration: 'Max 7 giorni (dati), 30 giorni (mappe)' },
];

/** Fornitori che trattano dati per conto del titolare o ricevono richieste tecniche. */
export const PROCESSORS: { name: string; role: string; data: string; where: string }[] = [
  { name: 'Supabase Inc.', role: 'Database, autenticazione, archivio file, funzioni server', data: 'Tutti i dati del portale', where: 'UE (Irlanda, AWS eu-west-1)' },
  { name: 'Vercel Inc.', role: 'Hosting del sito/app', data: 'Indirizzo IP, log tecnici di accesso', where: 'UE/USA (Data Privacy Framework)' },
  { name: 'Groq Inc.', role: 'Assistente AI "Silvia" (elaborazione delle richieste in chat)', data: 'Testo dei messaggi e dati del portale necessari alla risposta', where: 'USA (Data Privacy Framework / clausole contrattuali)' },
  { name: 'Brevo (Sendinblue SAS)', role: 'Invio email di servizio', data: 'Indirizzo email del destinatario e contenuto della notifica', where: 'UE (Francia)' },
  { name: 'OpenStreetMap Foundation', role: 'Mappe e ricerca indirizzi', data: 'Indirizzo IP (immagini mappa); indirizzi da posizionare (via server, senza dati personali dell\'utente)', where: 'UE/UK' },
  { name: 'Open-Meteo', role: 'Meteo dei cantieri', data: 'Coordinate del cantiere', where: 'UE (Svizzera)' },
  { name: 'Project OSRM', role: 'Calcolo del percorso del giro appuntamenti', data: 'Coordinate delle tappe', where: 'UE (Germania)' },
];
