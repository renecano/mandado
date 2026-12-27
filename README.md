# Mandado

**A shared family shopping list for Mexico.** One list per household that everyone edits at once, works without signal inside the supermarket and warns you about what is running out. The app is in Spanish.

**[Try it in your browser](https://mandado-familia.vercel.app)**: two phones side by side, nothing to install and no account. The backend runs inside the page, on a Postgres compiled to WebAssembly with this repo's migrations ([ADR 0012](docs/adr/0012-demo-web.md)).

![Walkthrough of the app in an Android emulator: household, suggestions, store and price, comments and "Voy a una tienda"](docs/capturas/demo.gif)

_Real walkthrough recorded by the E2E test (Maestro, Android 14 emulator), not a mockup._

## At a glance

|                          |                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Problem**              | A family shops at several stores each week (Costco, Sam's, Bodega Aurrerá, Garis, the market). They manage it with notes and WhatsApp: items get duplicated, nobody knows what has already been bought, and inside the store there is sometimes no signal.                                                                                                                                                                |
| **What it does**         | One list per household, in real time and offline · stores and price per store with "Voy a [tienda]" (I'm going to [store]) and an estimated total · comments per item and household history · grouped notifications · receipt scanning with on-device OCR · "se te está acabando" (you're running out) suggestions · delete your account and its data from the app.                                                       |
| **How it is built**      | Expo (React Native, strict TypeScript) → local SQLite with **PowerSync** → **Supabase** (Postgres with RLS, Auth, Edge Functions). It always writes on the phone and syncs later; access rules live in the database, not in the app. The web app swaps both services for a small server on Vercel over **Neon**, with the same migrations ([ADR 0013](docs/adr/0013-app-web-neon.md)). Decisions in [13 ADRs](docs/adr/). |
| **What is measured**     | Latency between two clients p50 0.8 s and p95 ≈ 1 s · 76 offline operations converge in 5.6 s after reconnecting, without losing any · isolation between households 15/15 · more than 500 unit tests, 16 pgTAP files, 3 Android E2E walkthroughs against a backend brought up from scratch and 4 browser walkthroughs of the web demo. Details and limits below.                                                          |
| **What is not measured** | Accuracy of the receipt OCR: the method and tools are ready, but the real photos are missing. **No figure is claimed** until we have them.                                                                                                                                                                                                                                                                                |
| **Status**               | Finished, with a [public web demo](https://mandado-familia.vercel.app). The service itself is **not published** (portfolio project, used by the family as an installable web app). What it would take to publish it: [below](#what-it-would-take-to-publish-it).                                                                                                                                                          |

## Screenshots

<table>
  <tr>
    <td><img src="docs/capturas/lista.png" width="200" alt="Household list with items grouped by category"></td>
    <td><img src="docs/capturas/sugerencias.png" width="200" alt="Running-out suggestions with the last store and price"></td>
    <td><img src="docs/capturas/tiendas-y-precios.png" width="200" alt="Stores and price per store for an item"></td>
    <td><img src="docs/capturas/voy-a-costco.png" width="200" alt="Going to Costco view with the estimated total"></td>
  </tr>
  <tr>
    <td align="center">Shared list</td>
    <td align="center">You're running out</td>
    <td align="center">Stores and prices</td>
    <td align="center">Going to a store</td>
  </tr>
  <tr>
    <td><img src="docs/capturas/comentarios.png" width="200" alt="Comments on an item"></td>
    <td><img src="docs/capturas/historial.png" width="200" alt="Household history"></td>
    <td><img src="docs/capturas/lista-oscuro.png" width="200" alt="List in dark mode"></td>
    <td><img src="docs/capturas/inicio-oscuro.png" width="200" alt="Home in dark mode"></td>
  </tr>
  <tr>
    <td align="center">Comments</td>
    <td align="center">History</td>
    <td align="center">Dark mode</td>
    <td align="center">Dark mode</td>
  </tr>
</table>

The screenshots are generated by the E2E test ([how](docs/TESTING.md)); the script for recording a video with two phones is in [docs/GUION_VIDEO.md](docs/GUION_VIDEO.md).

## Measured results

Measured against real services (on 2026-12-15 from a GitHub Actions runner, over WebSocket, and on 2026-12-13 from a laptop). Method, tables and limits in [docs/RESULTS.md](docs/RESULTS.md); the original JSON files in [docs/results/](docs/results/).

- **Latency between two clients (Actions, WebSocket):** p50 0.79–0.82 s and p95 0.94–0.97 s with isolated writes; p50 0.97 s and p95 1.07 s with consecutive writes (100 samples per row, 0 discarded writes). On the laptop over HTTP it came out almost the same (p50 0.81–0.82 s, p95 0.93–0.98 s). It has yet to be measured on a real phone ([guide](docs/MEDICION_CELULAR.md)).
- **Offline:** 76 offline operations plus 21 online converge to identical rows in 5.6 s after reconnecting (7.8 s on the laptop), with 0 lost additions and no lost concurrent sums (16/16 checks in both runs).
- **Isolation between households:** 15/15 checks in both runs.
- **Database security:** RLS on all 22 tables and function permissions closed by default; audit and fixed findings in [docs/AUDITORIA_SEGURIDAD.md](docs/AUDITORIA_SEGURIDAD.md).
- **Accessibility:** AA text contrast and 3:1 on outlines, roles and labels verified by tests; whatever requires TalkBack remains as a manual checklist ([docs/ACCESIBILIDAD.md](docs/ACCESIBILIDAD.md)).

- **Running-out predictions:** backtest with a year of purchases from 2,469 US households. Once a product has 6 or more past intervals, the app's method has the lowest error of the four compared (9.75 days, against 9.88 for the household median and 11.09 for a fixed interval). With less history a fixed interval beats it, and also overall (13.6 against 14.3 days). "Runs out within 3 days" is right 7.7% of the time against a 6.0% base rate, so it is a reminder, not a forecast. [Method, tables and limits](docs/EVALUACION_PREDICCIONES.md) (in Spanish).

**No figures yet:** the receipt OCR evaluation ([method](docs/EVALUACION_TICKETS.md)). There is also no measured comparison against alternatives such as a group chat.

## How it is tested

| Layer            | What there is                                                                                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit and screens | Jest + Testing Library; measured coverage and known gaps in [docs/TESTING.md](docs/TESTING.md)                                                                                           |
| Data             | Tests with real SQLite (conflicts, upload, repositories) and **pgTAP** against Postgres (RLS, functions, triggers) on every PR                                                           |
| E2E              | Maestro in an emulator, in GitHub Actions, against **local Supabase and self-hosted PowerSync brought up in the same job**, without secrets ([ADR 0011](docs/adr/0011-e2e-hermetico.md)) |
| Web demo         | Playwright on the built demo: sync between the two phones, airplane mode, notification and receipt; plus Node tests of its in-page server                                                |
| Measurements     | Latency, offline and isolation against the real services, in a manual workflow                                                                                                           |

The E2E test found real bugs that the unit tests did not see (the keyboard covered the comment box on Android; a typed price was lost when leaving the screen; the range of the suggestions could come out negative): they were fixed, each with its test.

## How to try it

**Live:** [mandado-familia.vercel.app](https://mandado-familia.vercel.app). The family, prices and receipt are made up, and reloading starts over. To run the demo locally: `npm install`, `npm run demo:build` and `npm run demo:serve`. It needs no accounts.

**The web app (iPhone and Android, no store):** installable from the browser, opens and edits offline, and scans receipts in the page. It runs on Vercel and Neon, free plans on both:

1. Create a Vercel project from this repo with `pwa` as its root directory, and connect a Neon database to it (Storage → Neon).
2. Deploy. The build applies the migrations.
3. Open it, create the first account (later ones need an invitation) and add it to the home screen.

How it works and its limits: [ADR 0013](docs/adr/0013-app-web-neon.md). It has no push notifications.

**The Android app, with your own services:**

1. Requirements: Node 24, a Supabase account and a PowerSync account (free plans) and an Expo account (EAS).
2. `npm install`
3. Copy `.env.example` to `.env` and fill in the three variables.
4. Apply the migrations (`npx supabase link` and `npx supabase db push --remote`) and deploy `powersync/sync-streams.yaml` to your PowerSync instance.
5. Create the build in the cloud: `npx eas-cli@latest build --profile development --platform android`, and install it on the phone (the `preview` profile generates a standalone APK).
6. `npm start` and open the build.

Detailed steps for accounts and services: [docs/SETUP.md](docs/SETUP.md). Test with two phones: [docs/TWO_PHONES.md](docs/TWO_PHONES.md).

## Repo map

| Path            | Contents                                                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`      | Routes (Expo Router)                                                                                                                                |
| `src/features/` | Logic and screens by domain (households, items, stores, comments, receipts, predictions)                                                            |
| `src/data/`     | Writes to local SQLite and upload to Supabase                                                                                                       |
| `src/lib/`      | Supabase, PowerSync, i18n, theme                                                                                                                    |
| `supabase/`     | Migrations, pgTAP tests and Edge Functions                                                                                                          |
| `powersync/`    | Sync Streams and the configuration of the self-hosted PowerSync used in the tests                                                                   |
| `.maestro/`     | E2E walkthroughs                                                                                                                                    |
| `server/`       | Server of the web app: accounts, writes and sync over Neon                                                                                          |
| `pwa/`          | Vercel configuration, service worker and browser test of the web app                                                                                |
| `demo/`         | Web demo: the page with the two phones and the in-page server                                                                                       |
| `docs/`         | [Architecture](docs/ARCHITECTURE.md), [data model](docs/DATA_MODEL.md), [stored data](docs/DATOS.md), [roadmap](docs/ROADMAP.md), [ADRs](docs/adr/) |
| `scripts/`      | Reproducible measurements and evaluations, icon generator                                                                                           |

## Data sources

- **Seed product catalog (~200):** curated by hand for the project; no official source. See [DATA_MODEL.md](docs/DATA_MODEL.md#catálogo-semilla-no-es-tabla).
- **"The Complete Journey" 2.0 (prediction backtest):** US purchases from 84.51°/dunnhumby, taken from the CC0 R package [`completejourney`](https://github.com/bradleyboehmke/completejourney); only aggregates are published. See [DATOS_EXTERNOS.md](docs/DATOS_EXTERNOS.md).
- **Profeco "Quién es Quién en los Precios" (reference prices from Mexico's consumer agency):** yet to be downloaded, and its license and coverage of Toluca and Metepec yet to be confirmed; if there is no coverage we will say so and not simulate it.
- **Per-category values for the predictions:** set by hand as a starting point (assumptions, not measurements); the app blends them with what it learns from each household's history.

## Responsible AI

The receipt OCR runs on the phone, does not store the photos and always asks for confirmation; the suggestions are computed on the phone from the household's own purchases and can be dismissed. What each part touches and its limits: [docs/RESPONSIBLE_AI.md](docs/RESPONSIBLE_AI.md). Until the evaluation with real receipts exists, no accuracy is claimed.

## Limits

- An invitation works for several people until it expires (7 days) or is revoked. The owner can see who joined with each one, but cannot limit how many people use it.
- `mandado://invite/CODE` links only open the Android app if it is already installed. The web app shares https links; on iPhone they open Safari, not the installed app.
- Conflict resolution: see [ADR 0003](docs/adr/0003-conflictos.md) (for example, a deletion beats an edit, and two simultaneous quantity edits are resolved by whichever reaches the server last).
- If the session is revoked, data already downloaded remains visible on that phone. Logging out on the phone does delete it.
- Undoing a deletion is only available for a few seconds; there is no trash.
- PowerSync's free plan allows 50 simultaneous connections and deprovisions the instance after 7 days of inactivity.
- The latency measurements are from Node clients (WebSocket) on a runner or a laptop: they do not use the React Native transport and do not represent two phones on mobile data.
- The E2E test uses self-hosted PowerSync, not the cloud: it shows that the repository's rules and the app work together, not that your cloud instance is configured the same way ([ADR 0011](docs/adr/0011-e2e-hermetico.md)).
- Push notifications are implemented and covered by automated tests, but they require Firebase and have not yet been tried on a real phone.
- The web demo does not measure the network and has no camera, on-device OCR or real push; it reads a made-up receipt.
- The icon is provisional (variant C2, [docs/identidad](docs/identidad/README.md)).
- The manual test with two phones ([docs/TWO_PHONES.md](docs/TWO_PHONES.md)) has not been recorded yet.

## What it would take to publish it

The Mandado service **is not published** (the web demo keeps no data and has no accounts): it is a portfolio project that my family and I use as a web app closed to invited people ([ADR 0010](docs/adr/0010-distribucion-personal.md), [ADR 0013](docs/adr/0013-app-web-neon.md)). It is a decision, not an oversight. If it were ever published, it would need:

- **A public privacy notice** and an email address for ARCO rights requests (access, rectification, cancellation and opposition, under Mexico's LFPDPPP data protection law). The technical inventory behind it already exists in [docs/DATOS.md](docs/DATOS.md).
- **The Google Play data safety form** (what is collected and why), based on that same inventory.
- **App Links** (`assetlinks.json` with the signing fingerprint on a domain) so that invitations open the app from an https link; today `mandado://invite/CODE` and the 6-character code are used.
- **A production environment**: a Supabase project and PowerSync instance separate from `mandado-dev`, a `production` profile in EAS with its variables and a migration pipeline to that environment.
- **Store accounts** (Google Play Console; one-time payment) and a review of the camera and notification permissions policy.
- A review of the name "Mandado" and the identifier `mx.mandado.app`.

## License and attribution

[MIT](LICENSE) © 2026 renecano. Built with Expo, Supabase and PowerSync.
