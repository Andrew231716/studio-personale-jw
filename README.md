# Studio Personale JW

App web per programmare lo studio personale, approfondire argomenti, riflettere con obiettivi/domande/pratiche e prendere decisioni (priorità, pro/contro, conclusione), basandosi su articoli e video di [jw.org](https://www.jw.org/).

## Funzionalità

- **Home «Oggi»**: il prossimo passo concreto (sessione da riprendere, studio programmato, decisione da rivedere, lettura del giorno) e lo stato dei dati in una frase chiara
- **Sessione guidata**: 8 passi (preghiera → obiettivo → materiale → meditazione → pratica) con progresso e serie giorni
- **Calendario Apple**: programma il prossimo studio e scarica un file `.ics` con promemoria
- **Percorso di studio**: tema a tappe settimanali con materiale jw.org collegato e verifica finale gentile
- **Argomenti**: elenco personale + ricerca live su jw.org con suggerimenti
- **Quaderno**: obiettivi, punti di riflessione, domande, pratiche, programma
- **Diario**: tutti gli studi fatti + riepilogo giorno/settimana/mese in PDF, EPUB o pacchetto `.jwlibrary`
- **Letture della Bibbia**: piano di lettura, guida e testo anche offline (download capitoli)
- **Ministero**: preparazione con materiale jw.org e schede conversazione tue (domande frequenti, versetti collegati, appunti per la visita, stampa pulita)
- **Discorso**: appunti a sezioni, registrazioni con microfono, trascrizione, prova con karaoke ed export
- **Video → studio**: trascrizione dei video jw.org con sottotitoli e guida allo studio
- **PDF/JWPUB**: conversione e lettura di pubblicazioni in EPUB
- **Decisioni**: priorità ponderate, pro/contro, materiale jw.org, conclusione automatica dai dati, obiettivi e revisioni
- **Assistente AI**: motori gratuiti (Gemini, Groq, OpenRouter con chiavi personali facoltative, Pollinations) con fallback locale; chiavi solo sul dispositivo, sincronizzazione facoltativa
- **Apertura in JW Library**: link di condivisione `finder?srcid=jwlshare` per articoli e video
- **Backup**: export/import JSON con unione o sostituzione, promemoria se l'ultimo backup è vecchio
- **Ripasso gentile**: punti chiave e versetti degli studi passati tornano in Home dopo 1 giorno, una settimana e un mese («Lo ricordo» / «Da rivedere», nessun punteggio)
- **Cestino**: argomenti, decisioni, discorsi, materiali, studi e schede conversazione eliminati restano ripristinabili per 30 giorni (Impostazioni → Cestino)
- **Impostazioni**: 3 temi curati (Chiaro, Caldo, Scuro) con anteprima, spazio tra le schede, grandezza testo, lettura serale, ordine sezioni, funzionalità on/off; versione dell'app visibile in fondo
- **PWA**: installabile su iPhone/iPad, avviso di nuova versione, sezioni già aperte disponibili offline

I dati restano sul dispositivo (IndexedDB, con copia di sicurezza della migrazione).
In Impostazioni puoi attivare la sincronizzazione cloud con una chiave JWS oppure
iCloud, per usarli anche su altri dispositivi. L'app non è affiliata a jw.org:
contenuti e link restano di jw.org, qui ci sono solo i tuoi appunti.

## Avvio

```bash
npm install
npm run dev
```

Produzione:

```bash
npm run build
npm start
```

Apri `http://localhost:5173` (dev) o `http://localhost:4173` (start).

## Controlli automatici

Prima di pubblicare una modifica, GitHub esegue da solo test, lint e build
a ogni pull request e a ogni push su `main`. In locale gli stessi controlli
sono:

```bash
npm test
npm run lint
npm run build
```

## Deploy su Vercel

La modalità locale funziona senza Supabase. La sincronizzazione con chiave JWS richiede la tabella `jw_studio_snapshots` e le variabili server `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE`.

1. Crea un token su [vercel.com/account/tokens](https://vercel.com/account/tokens)
2. Dalla cartella del progetto:

```bash
npx vercel login
npx vercel --prod --yes
```

Oppure con token:

```bash
npx vercel --prod --yes --token "$VERCEL_TOKEN"
```

Le route in `api/` fanno da proxy verso jw.org e i motori AI; la logica proxy jw.org è una sola, in `shared/jw-proxy.js`, usata anche da `server.mjs` e dal middleware di sviluppo Vite. Gli header di sicurezza (CSP e altri) sono in `vercel.json`.

