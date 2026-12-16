# Activity Map styles

Strava and Intervals.icu maps open in Dark 3D unless the current tab has a saved choice of Light, Dark 3D, or OpenStreetMap Standard. Light and Dark 3D use MapLibre GL JS 5.24.2 and locally stored styles with OpenStreetMap Shortbread vector tiles. No Mapbox token or account is required. The light style is a recreation, not a recovered copy of the unavailable custom Mapbox style.

The styles in js/maps derive from the CC0 Neutrino style at https://vector.openstreetmap.org/styles/shortbread/neutrino.json. License: https://creativecommons.org/publicdomain/zero/1.0/. Dark uses a navy/cyan palette inspired by the saved previous style, a pitched camera, and stylized 9m building extrusions at close zoom. Shortbread v1 supplies building footprints but no measured heights, so these are approximate rather than real building heights.

If WebGL or a vector style cannot initialize within 15 seconds, the map falls back to standard OSM raster tiles. Existing route drawing and style-switch reconstruction remain in use. Raster tiles use 256-pixel sizing, zero zoom offset, and native zoom up to 19. Attribution stays visible.

MapLibre renders map labels with device fonts. Both styles omit the glyphs URL because the external font server permits localhost but does not grant the deployed site cross-origin access. A single missing tile leaves the map active. Three consecutive tile failures trigger fallback, and an automatic fallback preserves the preferred theme for the next load.

Public OSM tiles are best-effort services. Observe https://operations.osmfoundation.org/policies/vector/ and https://operations.osmfoundation.org/policies/tiles/: normal browser caching and attribution, no bulk downloads or prefetching.

Cached activities load independently of background sync, KPI snapshots and optional collections. The opening animation uses preview or cached route geometry and lasts at most six seconds. Run npm test to exercise startup and fallback behavior.
