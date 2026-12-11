# Pavithra’s digital home

Astro on Cloudflare Workers serves the portfolio and the shared Sanctuary. Supabase Auth, PostgreSQL and private Storage handle account sessions, editable portfolio content, journals, collections, photos, videos and thumbnails. Site artwork and intentionally public portraits ship as static assets.

## Development

Use Node 26, run `npm ci` and `npm run dev`. The configured project is live. Changes from local development affect the same data as production. For isolated development, use a separate Supabase project and replace the URL and publishable key in `src/lib/supabase.mjs`. Never use a service-role key here.

Email login works directly. For usernames set PAVITHRA_EMAIL and RIYAZ_EMAIL in the ignored .dev.vars file locally and as encrypted production Worker secrets on Cloudflare. Neither passwords nor session tokens belong in the repo.

## Database and access

The existing project has already been initialized in the dashboard. Only on a fresh project, run the SQL in supabase/migrations in order. Create the two accounts through Supabase Auth and disable public registration. In the SQL editor, insert their verified Auth UUIDs into sanctuary_private.owner using the two distinct slot values true and false. Never populate this table automatically from registrations. Both accounts have full shared access. Removing a membership revokes access on the next request.

The Worker checks active membership and session validity. PostgreSQL and Storage also enforce it through RLS. Access tokens use HttpOnly SameSite Strict cookies for up to an hour. Private files stream through /admin/media with no public URLs. Keep the sanctuary bucket private. The system has no end-to-end encryption. Use separate strong passwords.

## Deployment

Cloudflare Worker pavi tracks main. Build with `npm run build` and deploy with `npx wrangler deploy`. Use `npm test` and `npm run deploy -- --dry-run` before pushing. Check that anonymous requests to /admin/api and /admin/media return 401. The original migrations/ folder is historical SQLite DDL and must never be run against Supabase.

## Artwork credits

- Pierre-Joseph Redouté, [Rosa centifolia foliacea](https://commons.wikimedia.org/wiki/File:Redoute_-_Rosa_centifolia_foliacea.jpg), from *Les Roses*, 1824. Public domain.
- Beatrix Potter, [illustration from The Tale of Tom Kitten](https://commons.wikimedia.org/wiki/File:Beatrix_Potter_-_The_Tale_of_Tom_Kitten_-_Illustration_from_p_20.jpg), 1907. Public domain.
