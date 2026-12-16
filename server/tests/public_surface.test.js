const test = require('node:test');
const assert = require('node:assert/strict');

process.env.MONGODB_URI = '';
process.env.MONGO_URI = '';
process.env.FRONTEND_BASE_URL = 'https://maps.example.org';
const { createApp } = require('../index');

test('map resources are public and backend files stay private', async t => {
    const app = await createApp();
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await new Promise(resolve => server.once('listening', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const path of ['/', '/strava_user.html', '/icu_map.html', '/js/maps/light.json', '/js/maps/dark.json', '/js/strava_shared.js']) {
        const res = await fetch(base + path, { method: 'HEAD' });
        assert.equal(res.status, 200, path);
        assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
        assert.ok(!res.headers.has('x-powered-by'));
    }
    for (const path of ['/server/index.js', '/.env', '/data/Intervals.txt', '/node_modules/express/package.json', '/package.json', '/js/strava_api.js']) {
        assert.equal((await fetch(base + path, { method: 'HEAD' })).status, 404, path);
    }
    for (const origin of ['https://maps.example.org', 'https://untrusted.example.org']) {
        const res = await fetch(base + '/api/health', { headers: { origin } });
        assert.equal(res.headers.get('access-control-allow-origin'), origin === process.env.FRONTEND_BASE_URL ? origin : null);
        assert.equal(res.headers.get('cache-control'), 'no-store');
    }
});
