import {test, expect} from '@playwright/test';

test.describe('public application availability', () => {
    test('returns the lightweight application health response', async ({request}) => {
        const response = await request.get('/healthz');
        expect(response.status()).toBe(200);
        expect(await response.text()).toBe('ok');
    });

    test('redirects the users index toward the dashboard flow', async ({request}) => {

        // Observe the actual redirect rather than accepting any final page that
        // happens to contain Login after an arbitrary redirect chain.
        const response = await request.get('/users', {maxRedirects: 0});
        expect(response.status()).toBe(302);
        expect(response.headers().location).toBe('/users/dashboard');
    });
});
