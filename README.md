# Good Times

Zeiterfassung für die Agentur. Anforderungen: [docs/PRD.md](docs/PRD.md).

## Stack

- Cloudflare Workers (React Router v8, Framework-Modus, SSR)
- Cloudflare D1 + Drizzle ORM
- Tailwind CSS v4 mit Geist-Design-Tokens (`app/app.css`) und Geist-Schrift

## Lokal entwickeln

```bash
npm install
npm run db:migrate:local   # Migrationen auf die lokale D1 anwenden
npm run db:seed:local      # Beispieldaten laden
npm run dev                # http://localhost:5173
```

## Datenbank

- Schema: `app/db/schema.ts`
- Nach Schema-Änderungen: `npm run db:generate` erzeugt eine neue Migration in `drizzle/`, danach `npm run db:migrate:local`.

## Deployment (noch nicht eingerichtet)

1. D1 in der EU anlegen: `npx wrangler d1 create good-times --jurisdiction eu` und die ID in `wrangler.jsonc` eintragen.
2. `npm run db:migrate:remote`
3. GitHub-Repository mit Cloudflare Workers Builds verbinden.
