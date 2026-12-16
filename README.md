# Portfolio-Website---GitHub

## Strava authorization and maps

The production map now uses one server-side Strava OAuth application with persistent, per-slug connections. A user authorizes once; later visits check `GET /api/user/:slug/status`, load cached activities immediately, and synchronize in the background. Existing slugs and legacy redirect pages remain unchanged.

See [Shared Strava OAuth Operations Guide](docs/strava-multi-user-oauth.md) for the OAuth flow, endpoints, database fields, migration notes, Railway variables, Strava dashboard setup, and Tim acceptance run.

## Intervals.icu maps and onboarding

The standalone onboarding page is available at `intervals_new_user.html`. A friend can attach Intervals.icu to an existing Make Your Map slug or create a new slug from their first and last name. The server verifies the supplied Athlete ID and personal API key, encrypts the key, and returns an owner link for `icu_map.html?user=<slug>`. Existing Strava credentials, maps, and the `activities` collection are not migrated or modified by ICU synchronization.

See the [Intervals.icu Map Operations Guide](docs/intervals-icu-poc.md) for onboarding, the optional administrative fallback, owner links, key rotation, security behavior, API routes, and smoke tests. The legacy Connor-only OAuth path remains available but is not required for personal API-key onboarding.

An authorized ICU-map owner can also use **Import Strava ZIP** to add historical workouts from a Strava account export. The importer reads `activities.csv` and linked FIT/GPX/TCX files into the separate `intervals_activities` collection. It never modifies or deletes the existing Strava `activities` collection; duplicate source records are retained in MongoDB while the richer copy is displayed on the ICU map.

## Static workout widgets

Two full-viewport, animation-free pages render one indexed workout route and a top KPI strip for screenshot-based home-screen or dashboard widgets:

- Strava: `sMap_Widget.html?user=<slug>&index=0`
- Intervals.icu: `iMap_Widget.html?user=<slug>&index=0`

`index` is optional and zero-based: `0` selects the newest workout, `1` the second newest, and so on. The selected activity must contain route data. A parser-blocking backend payload selects and supplies that one activity before the page can finish opening. Nothing is rendered while the polyline is created, the map is fitted without animation, and the initial map tiles load (or their bounded wait elapses), so screenshot widgets receive the finished map as the first visible frame.

## Full stack setup

1. Run `npm ci`
2. Copy `.env.example` to `.env`
3. Configure the variables in `.env.example`
4. Set `MONGODB_URI` for persistent OAuth, sync progress, and webhook retry data
5. Run `npm start`
6. Set `window.STRAVA_CONFIG = { apiBase: 'http://localhost:3000' };` before loading the Strava pages if you want them to use the backend sync mode

If `MONGODB_URI` and legacy `MONGO_URI` are blank, the backend still runs for local development using the in-memory store in `server/db.js`. Production OAuth must use MongoDB so connections survive restarts.

## File Map

### New frontend files

- `js/strava_shared.js`: shared browser library for auth, fetch, polyline decode, charts, tooltips, map rendering, filters, and optional backend helpers
- `js/strava_animated.js`: recent-route animation for the unified user page
- `strava_user.html`: unified per-user map page driven by `?user=slug`
- `strava_compare.html`: multi-user comparison map and analytics page
- `strava_competitions.html`: competition creation and listing page

### New backend files

- `server/db.js`
- `server/models/user.js`
- `server/models/activity.js`
- `server/models/competition.js`
- `server/services/sync.js`
- `server/routes/auth.js`
- `server/routes/activities.js`
- `server/routes/competitions.js`
- `server/index.js`
- `server/migrate_users.js`
- `package.json`
- `.env.example`

### Map deployment

Use Node.js 20.19 or newer and run `npm ci` before starting the server. Legacy user links redirect to the shared map. The old scripts containing browser credentials have been retired. Revoke exposed grants and rotate affected client secrets before relying on new credentials. Keep credentials on the server.

Set FRONTEND_BASE_URL or ALLOWED_FRONTEND_ORIGINS to include any additional trusted frontend origins, separated by commas. See [map startup and imagery](docs/activity-map-recovery.md).

## How Sync Works

- Sync is triggered by page load.
- There are no cron jobs.
- Backend mode calls `POST /api/sync/:slug` first, then reads normalized data from the API.

## API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/users` | List configured users |
| `GET` | `/api/users/:slug` | Get one user |
| `POST` | `/api/users` | Create a user |
| `PUT` | `/api/users/:slug` | Update or upsert a user |
| `POST` | `/api/sync/:slug` | Refresh Strava token and sync activities for one user |
| `GET` | `/api/activities` | Read a cursor-paginated page of lightweight Strava activity summaries |
| `GET` | `/api/activities/stats` | Aggregate stats over filtered activities |
| `GET` | `/api/activities/types` | List detected activity types |
| `GET` | `/api/activities/:id/streams` | Read one Strava activity's canonical full telemetry |
| `GET` | `/api/intervals/activities` | Read a cursor-paginated page of lightweight Intervals activity summaries |
| `GET` | `/api/intervals/activities/:id/streams` | Read one Intervals activity's canonical full telemetry |
| `GET` | `/api/widget/activity-script` | Supply one parser-blocking activity payload for a screenshot widget |
| `GET` | `/api/competitions` | List competitions |
| `POST` | `/api/competitions` | Create a competition |
| `GET` | `/api/competitions/:id` | Read one competition |
| `GET` | `/api/competitions/:id/leaderboard` | Build a leaderboard for one competition |
| `PUT` | `/api/competitions/:id` | Update a competition |
| `DELETE` | `/api/competitions/:id` | Delete a competition |

Version 2 activity-list responses use `{ activities, pagination: { limit, has_more, next_cursor } }`.
The current map clients request this contract with `activity_list_version=2`; unversioned legacy clients
continue receiving a bare array until the global rollout switch is enabled.
Pass the opaque `next_cursor` back as `cursor`; `limit` defaults to 50 and is capped at 100.
The existing user, date, location, and workout-type filters remain provider-specific. `ids` accepts
up to 100 comma-separated provider activity IDs for bounded shared-collection lookups. Full stream
arrays are never included in list or detail responses. `include_preview=1` adds only the bounded,
downsampled telemetry preview needed for initial animation; full-resolution arrays are returned once,
under `streams`, by the provider-specific stream endpoint.

Full telemetry is stored separately in `activity_streams` for Strava and
`intervals_activity_streams` for Intervals.icu and Strava ZIP imports. Existing databases can be
migrated safely with `npm run migrate:activity-streams`, which is a read-only dry run by default.
Review its counts, then run `npm run migrate:activity-streams -- --apply`; each canonical stream
copy is verified and compact preview fields are populated while legacy arrays remain available for
rollback. After the new deployment is verified, run
`npm run migrate:activity-streams -- --apply --cleanup` to remove the duplicate/full arrays. The
cleanup pass recounts legacy candidates and exits unsuccessfully if live writes reintroduce any. Both
passes are idempotent and can be restricted with `--provider=strava` or `--provider=intervals`.
The dry run is safe against the current database and performs no writes; it also reports whether the
four required indexes are present. Every apply pass creates and re-verifies the provider's unique
stream-identity index and compound pagination index before copying telemetry. The command aborts
before stream writes if an index cannot be established. Cleanup also stops on equal-length conflicting
stream arrays instead of guessing which copy is authoritative. Copy and cleanup writes use bounded
optimistic retries against both the activity and canonical stream timestamps, so a concurrent sync or
import cannot be overwritten by a stale migration snapshot.

For production rollout, deploy this server with `ACTIVITY_LIST_V2_ENABLED` unset or `false`; that
keeps the existing bare-array activity-list contract for old clients while making the migration
available. Run and verify the copy-only migration, then deploy the compatible frontend; it explicitly
opts into lightweight pagination per request. Once that frontend is cache-verified, set
`ACTIVITY_LIST_V2_ENABLED=true` and redeploy the server to make V2 the unversioned default. Run
`--cleanup` only after both providers and widgets have been smoke-tested and the rollback window has
passed.

## Add a New User

Use `new_user.html` for Strava or `intervals_new_user.html` for Intervals.icu. Keep secrets and refresh tokens out of frontend configuration.

## MongoDB Atlas Free Tier

1. Create a MongoDB Atlas account.
2. Create a free shared cluster.
3. Create a database user.
4. Add your IP address or use temporary open access while testing.
5. Copy the connection string.
6. Put that string in `MONGO_URI` in `.env`.
7. Run `node server/migrate_users.js` once if you want to seed the current hardcoded users into MongoDB.

## Linking From Existing Pages

Use the new unified page for individual users:

```html
<a href="strava_user.html?user=connor">Connor's Map</a>
<a href="strava_user.html?user=tim">Tim's Map</a>
<a href="strava_compare.html">Compare Users</a>
<a href="strava_competitions.html">Competitions</a>
```
