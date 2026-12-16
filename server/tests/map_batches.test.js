const test = require('node:test');
const assert = require('node:assert/strict');
const createRouteBatches = require('../../js/maps/route_batches');

function harness() {
    const listeners = new Map();
    const sources = new Map();
    const layers = new Map();
    const states = new Map();
    const clicks = [];
    let hits = [];
    const gl = {
        on: (name, listener) => listeners.set(name, listener),
        off: (name, listener) => {
            assert.equal(listeners.get(name), listener);
            listeners.delete(name);
        },
        addSource(id, options) {
            sources.set(id, {
                data: options.data, changes: [],
                setData(data) { this.data = data; },
                updateData(diff) { this.changes.push(diff); }
            });
        },
        getSource: id => sources.get(id),
        addLayer: layer => layers.set(layer.id, layer),
        getLayer: id => layers.get(id),
        setFeatureState: ({ source, id }, state) => states.set(source + '/' + id, state),
        queryRenderedFeatures: () => hits
    };
    const renderer = createRouteBatches(gl, (points, properties) => ({
        type: 'Feature', geometry: { type: 'LineString', coordinates: points }, properties
    }));
    const routes = Array.from({ length: 1700 }, (_, index) => ({
        _visible: true,
        _latLngs: [[0, 0], [1, 1]],
        _routeDisplayCache: { paint: { color: '#f00', weight: 3, opacity: 0.7 } },
        emit(event) { if (event === 'click') clicks.push(index); }
    }));
    function click(...indices) {
        hits = indices.map(index => ({ id: routes[index]._batch.id }));
        listeners.get('click')({ point: { x: 12, y: 14 }, lngLat: { lng: 0, lat: 0 } });
    }
    return { renderer, sources, layers, listeners, states, routes, click, clicks };
}

test('1,700 static workouts use 14 source/layer pairs and four shared listeners', () => {
    const { renderer, routes, sources, layers, listeners } = harness();
    renderer.add(routes);
    assert.equal(sources.size, 14);
    assert.equal(layers.size, 14);
    assert.equal(listeners.size, 4);
    const features = [...sources.values()].flatMap(source => source.data.features);
    assert.equal(new Set(features.map(f => f.id)).size, 1700);
    renderer.destroy();
    assert.equal(listeners.size, 0);
});

test('filters and selection change paint without rebuilding route geometry', () => {
    const { renderer, routes, sources, states, click, clicks } = harness();
    renderer.add(routes);
    routes[0]._visible = false;
    renderer.updatePaint(routes[0]._batch);
    routes[1]._routeAnimationActive = true;
    click(0, 1, 1650);
    assert.deepEqual(clicks, [1650]);
    renderer.bringToFront(routes[1650]._batch);
    assert.equal(sources.get('workout-focus').data.features[0].id, routes[1650]._batch.id);
    renderer.bringToFront(routes[23]._batch);
    assert.equal(states.get('workout-lines-12/1651').hidden, false);
    assert.equal(states.get('workout-lines-0/1').hidden, true);
    assert.ok([...sources.values()].every(source => source.changes.length === 0));
    routes[0]._visible = true;
    renderer.updatePaint(routes[0]._batch);
    click(0);
    assert.deepEqual(clicks, [1650, 0]);
});

test('animated geometry updates never reindex the historical batches', () => {
    const { renderer, routes, sources } = harness();
    renderer.add([routes[0]]);
    renderer.add(routes.slice(1));
    routes[0]._latLngs = [[2, 3], [3, 4]];
    renderer.geometry(routes[0]._batch);
    assert.deepEqual(sources.get('workout-lines-0').changes[0].update[0].newGeometry.coordinates, routes[0]._latLngs);
    assert.ok([...sources.values()].slice(1).every(source => source.changes.length === 0));
});
