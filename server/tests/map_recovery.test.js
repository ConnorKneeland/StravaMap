const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

function harness() {
    const layers = new Set();
    const map = new EventEmitter();
    map.setView = () => map;
    map.hasLayer = layer => layers.has(layer);
    map.removeLayer = layer => layers.delete(layer);
    const window = {
        innerWidth: 1200,
        StravaActivityTypes: require('../../js/strava_activity_types'),
        addEventListener() {}, removeEventListener() {},
        L: {
            map: () => map,
            tileLayer(url, options) {
                const layer = new EventEmitter();
                Object.assign(layer, { url, options, addTo() { layers.add(layer); return layer; } });
                return layer;
            }
        }
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../js/strava_shared.js'), 'utf8'), { window, console });
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../js/strava_animated.js'), 'utf8'), { window, console });
    return { window, app: window.StravaApp, map, layers };
}

test('map loads OpenStreetMap directly without credentials or Mapbox requests', () => {
    const { app, map } = harness();
    app.initMap('map', [40, -90], 8);
    const layer = map._stravaBaseTileLayer;
    assert.equal(layer.url, 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    assert.equal(layer.options.tileSize, 256);
    assert.equal(layer.options.zoomOffset, 0);
    assert.equal(layer.options.maxNativeZoom, 19);
    assert.equal(layer.options.accessToken, undefined);
    assert.ok(layer.options.attribution.includes('openstreetmap.org/copyright'));
});

test('old theme or custom Mapbox options still select OSM and preserve route layers', () => {
    const { app, map, layers } = harness();
    app.initMap('map', [40, -90], 8, { tileUrl: 'https://api.mapbox.com/old', accessToken: 'expired' });
    const route = { route: true };
    layers.add(route);
    app.setMapTheme(map, 'dark');
    assert.ok(map._stravaBaseTileLayer.url.startsWith('https://tile.openstreetmap.org/'));
    assert.ok(layers.has(route));
    assert.equal(layers.size, 2);
});

test('user map has no Mapbox SDK, token, or selectable Mapbox imagery', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../strava_user.html'), 'utf8');
    assert.ok(!html.includes('https://api.mapbox.com'));
    assert.ok(!html.includes('pk.eyJ'));
    assert.match(html, /const MAP_STYLE_ORDER = \['dark', 'light', 'topo', 'satellite', 'standard'\]/);
    for (const match of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
        new vm.Script(match[1]);
    }
});

test('Dark in 2D is the default unless the session has a valid map preference', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../strava_user.html'), 'utf8');
    assert.match(html, /view3d: false/);
    const config = html.slice(html.indexOf('const DEFAULT_MAP_STYLE_ID'), html.indexOf('const SPEED_SMOOTHING_RADIUS'));
    const reader = html.slice(html.indexOf('function readSessionMapStyleId('), html.indexOf('function syncMapStyleMenuUi('));
    const choose = getItem => vm.runInNewContext(config + reader + 'readSessionMapStyleId()', {
        MAP_STYLE_SESSION_KEY: 'test', window: { sessionStorage: { getItem } }
    });
    assert.equal(choose(() => null), 'dark');
    assert.equal(choose(() => 'unknown'), 'dark');
    assert.equal(choose(() => { throw new Error('Storage blocked'); }), 'dark');
    for (const id of ['dark', 'light', 'topo', 'satellite', 'standard']) assert.equal(choose(() => id), id);
});

test('both vector themes fall back to standard OSM when WebGL fails', async () => {
    const html = fs.readFileSync(path.join(__dirname, '../../strava_user.html'), 'utf8');
    const start = html.indexOf('        async function initializeActiveMap(');
    const end = html.indexOf('        function destroyActiveMap(', start);
    for (const id of ['light', 'dark']) {
        const calls = [];
        const state = { mapStyleId: id };
        const context = {
            state, console: { warn() {} },
            getMapStyleConfig: id => ({ id }),
            syncMapStyleMenuUi() {}, persistMapStyle() { assert.fail('Automatic fallback overwrote user preference'); },
            async initializeMapForStyle(config) {
                calls.push(config.id);
                if (config.id !== 'standard') throw new Error('WebGL unavailable');
                return { fallback: true };
            }
        };
        vm.createContext(context);
        vm.runInContext(html.slice(start, end), context);
        const map = await context.initializeActiveMap([40, -90], 8);
        assert.equal(map.fallback, true);
        assert.equal(state.mapStyleId, 'standard');
        assert.deepEqual(calls, [id, 'standard']);
    }
});

test('both street styles use local fonts and start with buildings flat', () => {
    for (const theme of ['light', 'dark']) {
        const raw = fs.readFileSync(path.join(__dirname, '../../js/maps/' + theme + '.json'), 'utf8');
        const style = JSON.parse(raw);
        assert.ok(!/mapbox:|api\.mapbox|access_token/.test(raw));
        assert.equal(style.glyphs, undefined, 'Map labels must work without cross-origin glyph requests');
        const labels = style.layers.filter(layer => layer.layout?.['text-field']);
        assert.ok(labels.length > 0);
        for (const label of labels) {
            assert.ok(label.layout['text-font'].includes('sans-serif'));
        }
        assert.equal(style.sprite, undefined, 'Unused sprite requests can fail map startup');
        assert.ok(style.sources['versatiles-shortbread'].tiles[0].startsWith('https://vector.openstreetmap.org/'));
        assert.ok(style.sources['versatiles-shortbread'].attribution.includes('OpenStreetMap'));
        assert.equal(style.layers.find(l => l.type === 'fill-extrusion').layout.visibility, 'none');
    }
});

test('isolated tile errors keep the selected theme while sustained outages trigger fallback', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../strava_user.html'), 'utf8');
    const start = html.indexOf('        function createMapErrorTracker(');
    const end = html.indexOf('        function createMapLibreFacade(', start);
    const tracker = vm.runInNewContext(html.slice(start, end) + 'createMapErrorTracker()');
    const tileError = { tile: {}, error: new Error('Failed to fetch') };
    assert.equal(tracker.shouldFallback(tileError), false);
    assert.equal(tracker.shouldFallback({ error: { status: 404, url: 'https://example.org/0/0/0.mvt' } }), false);
    tracker.onData({ sourceId: 'versatiles-shortbread', tile: { state: 'loaded' } });
    assert.equal(tracker.shouldFallback(tileError), false);
    tracker.onData({ sourceId: 'activity', tile: { state: 'loaded' } });
    assert.equal(tracker.shouldFallback(tileError), false);
    assert.equal(tracker.shouldFallback(tileError), true);
    assert.equal(tracker.shouldFallback({ error: new Error('404 style missing') }), true);
});

test('opening animations are bounded on desktop and mobile while replay keeps its timing', () => {
    const { window } = harness();
    const activity = { moving_time: 7200 };
    assert.ok(window.StravaAnimated.getDurationMs(activity) >= 10000);
    assert.ok(window.StravaAnimated.getIntroDurationMs(activity) <= 6000);
    window.innerWidth = 400;
    assert.ok(window.StravaAnimated.getIntroDurationMs(activity) <= 6000);
});

test('an opening route without a telemetry preview draws without a full stream request', async () => {
    const html = fs.readFileSync(path.join(__dirname, '../../strava_user.html'), 'utf8');
    const start = html.indexOf('async function animateDescriptorWithSpeed(');
    const end = html.indexOf('function getLocationLabel(', start);
    let plainAnimations = 0;
    const route = { setStyle() {} };
    const context = vm.createContext({
        isSpeedPaletteEnabled: () => true,
        getActiveStreamColorMetricId: () => 'speed',
        getActivityPreviewStream: () => null,
        createRouteLayer: () => route,
        animateLayerPlain: async (layer) => { plainAnimations++; return layer; },
        fetchSpeedStreamForDescriptor: () => { throw new Error('Opening route must not fetch full telemetry'); }
    });
    vm.runInContext(html.slice(start, end), context);
    const result = await context.animateDescriptorWithSpeed({
        activity: { id: 'cached-workout' }, coordinates: [[40, -90], [40.01, -90.01]]
    }, { performanceMode: 'intro' });
    assert.equal(result, route);
    assert.equal(plainAnimations, 1);
});

test('2D is independent of style and elevation downloads only start on request', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../strava_user.html'), 'utf8');
    const start = html.indexOf('        function applyMapDimension(');
    const end = html.indexOf("        map3dToggle.addEventListener(", start);
    const apply = vm.runInNewContext(html.slice(start, end) + 'applyMapDimension');
    const sources = new Map();
    const map = {
        stop() {}, getCenter: () => [1, 2],
        setMaxPitch(value) { this.max = value; },
        addSource: (id, source) => sources.set(id, source),
        getSource: id => sources.get(id),
        removeSource: id => sources.delete(id),
        setTerrain(value) { this.terrain = value; },
        getTerrain() { return this.terrain; },
        getLayer: () => true,
        setLayoutProperty(id, key, value) { this.visibility = value; },
        jumpTo(opts) { this.pitch = opts.pitch; }
    };
    for (const enabled of [false, true, false]) {
        apply(map, enabled);
        assert.equal(sources.has('elevation'), enabled);
        assert.equal(map.pitch > 0, enabled);
        assert.equal(map.max > 0, enabled);
        assert.equal(map.visibility, enabled ? 'visible' : 'none');
        assert.equal(Boolean(map.terrain), enabled);
    }
});

test('topographic and satellite styles have attributed HTTPS tiles without forced terrain', () => {
    for (const name of ['topo', 'satellite']) {
        const style = require('../../js/maps/' + name + '.json');
        assert.equal(style.terrain, undefined);
        for (const source of Object.values(style.sources)) {
            assert.ok(source.tiles.every(url => url.startsWith('https://')));
            assert.ok(source.attribution);
        }
    }
});
