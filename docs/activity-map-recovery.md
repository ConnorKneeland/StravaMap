# Activity map controls and rendering

Strava and Intervals.icu open in Dark unless the current tab has a saved style. Every page load starts flat. In the navigation menu, **Map Style** selects the map and **3D view** independently enables elevation and tilt. The switch stays on across supported style changes until turned off or the page is reloaded. OpenStreetMap Standard uses Leaflet and is always flat.

## Sources and coverage

- **Dark and Light** use MapLibre GL JS 5.24.2 and OpenStreetMap Shortbread vectors. The local styles derive from the [CC0 Neutrino style](https://vector.openstreetmap.org/styles/shortbread/neutrino.json). Device fonts avoid cross-origin glyph requests. Building footprints rise to an illustrative 9 m at close zoom only in 3D.
- **Topographic** uses [OpenTopoMap](https://opentopomap.org/) for contour lines and shaded relief even in 2D. Map data comes from OpenStreetMap contributors and SRTM. Cartography is credited to OpenTopoMap under [CC BY-SA](https://creativecommons.org/licenses/by-sa/3.0/).
- **Satellite** uses [EOxCloudless](https://cloudless.eox.at/) by EOX IT Services GmbH, containing modified Copernicus Sentinel data from 2025. This personal project uses the [noncommercial license](https://cloudless.eox.at/documentation/license). Revisit licensing before commercial use. For closer views in the contiguous U.S., [USDA and USGS aerial photography](https://www.usgs.gov/programs/national-geospatial-program/national-map) overlays the satellite mosaic where available. Imagery dates and resolution vary by location.
- **3D view** downloads [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/) only while enabled and exaggerates relief by 1.25×. See [terrain data credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The view starts at a 50° pitch.
- **OpenStreetMap Standard** also serves as the fallback if WebGL fails, a style times out after 15 seconds, or three consecutive base tiles fail. Automatic fallback preserves the user's saved style. Standard uses 256-pixel tiles and native zoom up to 19.

Public tile services are best effort. Follow the OpenStreetMap [vector](https://operations.osmfoundation.org/policies/vector/) and [raster](https://operations.osmfoundation.org/policies/tiles/) policies. Retain attribution and normal browser caching. Avoid bulk downloads and prefetching.

## Performance and verification

MapLibre groups historical routes into batches of up to 128 features. It clips routes to visible tiles and uses per-feature paint state for filtering and highlighting. A single set of map listeners handles hover and selection. Animated routes update separately so their geometry changes do not rebuild history. The opening animation uses cached geometry or previews and lasts at most six seconds.

Run `npm test` for regression coverage. For a browser check, open a large history, switch styles both before and after Show All Workouts, pan, hover and select a route. Toggle 3D on and off and verify the route stays centered. Verify provider availability with the deployed origin because third-party responses can differ on localhost.
