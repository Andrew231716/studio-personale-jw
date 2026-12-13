# Studio Personale JW

App web per programmare lo studio personale, approfondire argomenti, riflettere con obiettivi/domande/pratiche e prendere decisioni (priorità, pro/contro, conclusione), basandosi su articoli e video di [jw.org](https://www.jw.org/).

## Funzionalità

- **Sessione guidata**: 8 passi (preghiera → obiettivo → materiale → meditazione → pratica) con progresso e serie giorni
- **Calendario Apple**: programma il prossimo studio e scarica un file `.ics` con promemoria
- **Argomenti**: elenco personale + ricerca live su jw.org con suggerimenti
- **Quaderno**: obiettivi, punti di riflessione, domande, pratiche, programma
- **Diario**: tutti gli studi fatti + riepilogo giorno/settimana/mese in PDF, EPUB o pacchetto `.jwlibrary`
- **Decisioni**: priorità ponderate, pro/contro, materiale jw.org, conclusione automatica dai dati
- **Assistente AI gratuito**: ricerca jw.org + elaborazione pensieri (Pollinations, con fallback locale)
- **Apertura in JW Library**: link di condivisione `finder?srcid=jwlshare` per articoli e video
- **Impostazioni**: colori, font, densità, hero, ordine sezioni, funzionalità on/off

L’app salva i dati nel browser. In Impostazioni puoi attivare la sincronizzazione cloud con una chiave per usarli anche su altri dispositivi. L’app non è affiliata a jw.org.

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

Le route in `api/` fanno da proxy verso jw.org e l’AI gratuita (Pollinations).

