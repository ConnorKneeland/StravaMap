(function (root) {
    'use strict';

    // Keep large workout histories out of the style graph. Only geometry changes
    // re-index a batch. Highlighting and filters use per-feature paint state.
    function createRouteBatches(gl, makeFeature) {
        const routes = new Map();
        const ids = [];
        let nextId = 1;
        let hovered = null;
        let front = null;
        let pendingMove = null;
        let frame = 0;
        let destroyed = false;
        const frontId = 'workout-focus';

        function addLines(id, features) {
            gl.addSource(id, {
                type: 'geojson', data: { type: 'FeatureCollection', features },
                maxzoom: 15, buffer: 48, tolerance: 0.5
            });
            gl.addLayer({
                id, source: id, type: 'line',
                layout: { 'line-cap': 'round', 'line-join': 'round' },
                paint: {
                    'line-color': ['coalesce', ['feature-state', 'color'], ['get', 'color']],
                    'line-width': ['coalesce', ['feature-state', 'weight'], ['get', 'weight']],
                    'line-opacity': ['case', ['boolean', ['feature-state', 'hidden'], false], 0,
                        ['coalesce', ['feature-state', 'opacity'], ['get', 'opacity']]]
                }
            }, id !== frontId && gl.getLayer(frontId) ? frontId : undefined);
        }

        function asFeature(route) {
            const f = makeFeature(route.layer._latLngs, { ...route.paint });
            if (f.type !== 'Feature') return null;
            f.id = route.id;
            return f;
        }

        function updateFocus() {
            const feature = front && front.layer._visible ? asFeature(front) : null;
            const features = feature ? [feature] : [];
            if (!gl.getSource(frontId)) addLines(frontId, features);
            else gl.getSource(frontId).setData({ type: 'FeatureCollection', features });
        }

        function updatePaint(route) {
            if (destroyed) return;
            gl.setFeatureState({ source: route.source, id: route.id }, {
                ...route.paint, hidden: !route.layer._visible || route === front
            });
            if (front === route) {
                gl.setFeatureState({ source: frontId, id: route.id }, {
                    ...route.paint, hidden: !route.layer._visible
                });
            }
        }

        function add(layers) {
            for (let start = 0; start < layers.length; start += 128) {
                const source = 'workout-lines-' + ids.length;
                ids.push(source);
                const features = [];
                for (const layer of layers.slice(start, start + 128)) {
                    const route = { id: nextId++, layer, source, paint: layer._routeDisplayCache.paint };
                    const initial = asFeature(route);
                    if (initial) features.push(initial);
                    routes.set(route.id, route);
                    layer._batch = route;
                    route.present = Boolean(initial);
                }
                addLines(source, features);
            }
        }

        function geometry(route) {
            if (destroyed) return;
            const f = asFeature(route);
            const source = gl.getSource(route.source);
            if (!f && route.present) source.updateData({ remove: [route.id] });
            else if (f && !route.present) source.updateData({ add: [f] });
            else if (f) source.updateData({ update: [{ id: route.id, newGeometry: f.geometry }] });
            route.present = Boolean(f);
            if (route === front) updateFocus();
        }

        function bringToFront(route) {
            if (destroyed || front === route) return;
            const previous = front;
            front = route;
            if (previous) updatePaint(previous);
            updateFocus();
            updatePaint(route);
        }

        function pick(event) {
            if (!ids.length || destroyed) return null;
            const { x, y } = event.point;
            const radius = root.innerWidth <= 900 ? 11 : 7;
            const layers = front ? [frontId, ...ids] : ids;
            const hits = gl.queryRenderedFeatures([[x - radius, y - radius], [x + radius, y + radius]], { layers });
            for (const hit of hits) {
                const route = routes.get(hit.id);
                if (!route || !route.layer._visible || route.layer._routeAnimationActive || route.layer._suppressRouteInteractions) continue;
                route.layer._lastLngLat = event.lngLat;
                return route.layer;
            }
            return null;
        }

        function emit(layer, name, event) {
            if (layer) layer.emit(name, { originalEvent: event.originalEvent, maplibreEvent: event });
        }
        function hover(layer, event) {
            if (layer === hovered) return;
            emit(hovered, 'mouseout', event);
            hovered = layer;
            gl.getCanvas().style.cursor = layer ? 'pointer' : '';
            emit(layer, 'mouseover', event);
        }
        function move(event) {
            pendingMove = event;
            if (frame) return;
            frame = root.requestAnimationFrame(() => {
                frame = 0;
                if (pendingMove && !destroyed && !gl.isMoving()) hover(pick(pendingMove), pendingMove);
            });
        }
        function leave(event) {
            pendingMove = null;
            hover(null, event);
        }
        function click(event) { emit(pick(event), 'click', event); }
        const listeners = { mousemove: move, mouseout: leave, movestart: leave, click };
        for (const [name, fn] of Object.entries(listeners)) gl.on(name, fn);
        function destroy() {
            destroyed = true;
            if (frame) root.cancelAnimationFrame(frame);
            for (const [name, fn] of Object.entries(listeners)) gl.off(name, fn);
            routes.clear();
        }
        return { add, updatePaint, geometry, bringToFront, destroy };
    }
    if (typeof module !== 'undefined') module.exports = createRouteBatches;
    else root.createRouteBatches = createRouteBatches;
})(typeof window !== 'undefined' ? window : globalThis);
