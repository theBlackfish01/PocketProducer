<div align="center">
  <img src="apps/web/public/pocket-producer-mark.svg" width="64" alt="" />
  <h1>Pocket Producer</h1>
  <p>Pocket Producer uses AI to turn a text prompt into an editable Audiotool project.<br />You can change individual notes, instruments, effects and automation in Audiotool Studio.</p>
  <p><strong><a href="https://pocketapi-production.up.railway.app/">Open Pocket Producer</a></strong> · <a href="#try-it-locally">Run locally</a></p>
</div>

![Last Table in Pocket Producer. The score shows six parts across five sections, with a drum edit ready to submit for bars 13–18.](docs/assets/listening-room.jpg)

Pocket Producer won the [Ideation category at Audiotool’s 2026 Let’s Build! hackathon](https://www.audiotool.com/LetsBuild/).

## Try an arrangement

Sign in with Audiotool and choose **New session**. Describe the music you want, add a sample or start with one of 14 templates.

| Template preview (MP3) | Style | Tempo |
| --- | --- | ---: |
| [Last Table](https://pocketapi-production.up.railway.app/templates/broken-beat-v4.mp3) | Broken beat | 86 BPM |
| [Counterweight](https://pocketapi-production.up.railway.app/templates/trap-v3.mp3) | Half-time trap | 144 BPM |
| [Velvet Hour](https://pocketapi-production.up.railway.app/templates/soul-v1.mp3) | Neo-soul | 80 BPM |
| [Slipstream](https://pocketapi-production.up.railway.app/templates/liquid-v1.mp3) | Liquid drum & bass | 172 BPM |
| [Night Bus](https://pocketapi-production.up.railway.app/templates/drill-v1.mp3) | UK drill | 142 BPM |
| [Sundial](https://pocketapi-production.up.railway.app/templates/afro-v1.mp3) | Afro house | 121 BPM |
| [The Long Crossing](https://pocketapi-production.up.railway.app/templates/score-v1.mp3) | Cinematic electronic | 94 BPM |
| [Mercury Arcade](https://pocketapi-production.up.railway.app/templates/french-house-v3.mp3) | French house | 118 BPM |

**Build on it** and **Reimagine** fill in a prompt that you can edit before sending. Under **Add sound**, you can audition 40 sound ideas and add them to the prompt. The previews use reference instruments. Listen to the finished project in Audiotool Studio.

To try the edit in the screenshot, open **Choose a template** and click **Use** next to **Last Table**. Leave the prompt blank and click **Create arrangement**.

Select **04 · One more** (bars 13–18) and click **Change this section**. Under **Manage parts**, click **Keep** next to **Felt bass**. Then ask for a drum edit.

> Drop the hi-hats for the first two bars, then bring them back. Keep the bass line.

Click **Make this change**. Each completed edit saves a new version. Open **Versions** to compare it with the original or switch back.

To hear the full arrangement, choose **Copy to Audiotool**, then **Open in Audiotool** and press Play. The previews above use reference instruments, so the Studio mix can sound different.

## How it works

```mermaid
flowchart LR
    Web[React + Vite] <--> API[Fastify API]
    API <--> DB[(PostgreSQL)]
    DB <--> Worker[Worker]
    Worker <--> Agent[Deep Agents / LangGraph]
    Worker -->|Copy via Nexus| Studio[Audiotool Studio]
```

The model proposes edits to a [score](docs/native-text-to-music.md). The worker checks section boundaries, note ranges and locked parts before saving a version in PostgreSQL. When you request a copy, the worker creates the project through the [Audiotool Nexus SDK](docs/nexus-integration.md) and reads it back to verify the result. Instrument parts use editable notes. Recorded samples remain audio clips.

## Try it locally

The local demo uses fixed musical examples and requires no API keys or Audiotool account. You’ll need Node.js (22.x from 22.14 onward, or 24.x), pnpm 11.19.0 and Docker with Compose.

```sh
git clone https://github.com/theBlackfish01/PocketProducer.git
cd PocketProducer
pnpm install --frozen-lockfile
```

Copy `.env.example` to `.env` if you don’t already have one. Then start PostgreSQL and the app.

```sh
pnpm db:up
pnpm db:migrate
pnpm generate:fixtures
pnpm seed:demo
pnpm dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Press `Ctrl+C` to stop the app, then run `pnpm db:down` to stop PostgreSQL and keep the data.

For live generation or Audiotool copies, follow the [setup guide](docs/USER-SETUP.md).

### Tests

`pnpm check` runs lint, type checks, unit tests and the build. The integration and browser tests share a PostgreSQL test database. Start PostgreSQL with `pnpm db:up` and run these commands in order.

```sh
pnpm test:integration
pnpm exec playwright install chromium
pnpm test:e2e
```

[Project walkthrough](docs/PROJECT-WALKTHROUGH.md) · [Architecture](docs/architecture.md) · [Testing](docs/testing.md) · [Railway deployment](docs/RAILWAY-DEPLOYMENT.md)

## License

The original code and documentation use the [Apache 2.0 license](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for dependencies and assets.
