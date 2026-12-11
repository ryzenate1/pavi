# Pavithra’s digital home

Astro renders Pavithra’s portfolio. The Sanctuary runs only on this Mac, in the local development server. Its SQLite database and media files use the local Workers simulator under `.wrangler/state`. The local Sanctuary needs no cloud account, Supabase project, remote database, or remote media bucket.

## Local setup

Use Node 26.

```sh
npm ci
npm run db:local
npm run setup:sanctuary
npm run dev
```

Open [the Sanctuary sign-in](http://127.0.0.1:4321/admin). The setup command prints the username and a randomly generated password once. It stores a salted verifier in `.dev.vars` with owner-only permissions. Run the command again to rotate the password and invalidate existing sessions. The server listens on the Mac’s loopback interface, so other devices won't be able to open the local address.

Sign-in attempts are rate limited. Sessions use HttpOnly, SameSite cookies and expire after 30 minutes of inactivity or eight hours total. Signing out revokes the session. The media endpoint checks the session even for downloads and video seeking. Keep `.dev.vars` and `.wrangler` out of version control and ordinary cloud sync. For sensitive files, enable FileVault or put the working data on encrypted storage. The application does not encrypt the local database or media files itself.

## Deploy the public portfolio to Cloudflare Workers

Connect the main branch of the repository to the `pavithra-digital-home-production` Worker. In that Worker, connect the repository to Workers Builds. Use Node 26, build command `npm run build` and deploy command `npx wrangler deploy`. For a manual deployment, run `npx wrangler login` and `npm run deploy`. The public Worker uses workers.dev and has no database, media bucket or login. All /admin routes return 404. Do not add local secrets to Workers.

The public copy comes from `initialPortfolio` in `src/lib/portfolio.mjs`. Local editor changes stay local. Transfer only reviewed public edits to that object and redeploy. To change the local password in zsh, run `read -rs 'pass?New password: ' && printf '%s' "$pass" | node scripts/setup-sanctuary.mjs --stdin`, then `unset pass` and restart dev.

## Content and storage

- **Edit portfolio** publishes the homepage headline, introduction, education, skills, projects, achievements and contact details. Skills, project history, achievements and contact links start blank so Pavithra can add her own.
- Uploads are limited to 40 MB per file. Use JPEG, PNG, WebP, GIF, MP4, WebM or MOV. On phones, JPEG photos and H.264 MP4 videos give the broadest playback support.
- Gallery shows photos in a collage-style grid. Clips shows videos with swipe and keyboard navigation in the viewer.
- Highlights and slideshows play the latest 36 matching media entries. A collage takes up to nine of those photos and can be downloaded as a JPEG.
- Stop the local server before backing up `.wrangler/state` to an encrypted destination. Keep the SQLite database and the media files together. The application links each original to its database entry by ID.
- The three supplied portraits are intentionally public, optimized WebP copies with source metadata stripped. Sanctuary uploads go to local private storage outside the public assets folder.
- The Worker serves the new site from `src/pages`.

Run `npm test` for input validation and local session tests. `npm run build` automatically selects the public production environment and checks for private files and media bindings. Run `npm run deploy -- --dry-run` to check the package locally.

## Artwork credits

- Pierre-Joseph Redouté, [Rosa centifolia foliacea](https://commons.wikimedia.org/wiki/File:Redoute_-_Rosa_centifolia_foliacea.jpg), from *Les Roses*, 1824. Public domain.
- Beatrix Potter, [illustration from The Tale of Tom Kitten](https://commons.wikimedia.org/wiki/File:Beatrix_Potter_-_The_Tale_of_Tom_Kitten_-_Illustration_from_p_20.jpg), 1907. Public domain.
