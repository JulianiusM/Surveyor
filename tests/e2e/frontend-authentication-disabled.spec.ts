/**
 * Checks actual document and authored-API identity outcomes with local login and OIDC both disabled.
 * Read the real Session shell flags, inspect first-hop login/register redirects and native denial pages, then require
 * the typed local-login-disabled API problem.
 * A resource-disabled DOM parser reads nested alert text without executing response scripts; the case discovers no
 * real identity provider and creates no account.
 */


import type {SessionViewContract} from '../../src/types/shared/ApiSchemas';
import {test, expect} from '@playwright/test';
import {Window} from 'happy-dom';

import {commandHeadersForE2E} from '../keywords/transport/http';

/**
 * Parse supplied native/Vue HTML in a fresh resource-disabled DOM and read the actual danger notice's nested body
 * text.
 * Return trimmed visible wording or undefined without executing scripts, loading resources or treating markup as
 * prose.
 * Close the owned parser window in finally even for malformed input or unexpected query behavior.
 */
function renderedIdentityError(html: string): string | undefined {
    const window = new Window({settings: {enableJavaScriptEvaluation: false,
            disableJavaScriptFileLoading: true, enableCSSFileLoading: false}});
    try {

        // Match the real nested notice markup without loading scripts or resources from it.
        const document = new window.DOMParser().parseFromString(html, 'text/html');
        const notice = document.querySelector('.alert-danger');
        return (notice?.querySelector('.frontend-notice-body') ?? notice)?.textContent?.trim();
    } finally {

        // Release this parser's DOM even when an assertion's input is malformed.
        window.close();
    }
}

/** Compare disabled shell flags, first-hop document denials and the typed local-login API rejection. */
test('disabled authentication configuration preserves native document outcomes and authored API problems', async ({request}) => {
    const response = await request.get('/api/v1/session');
    expect(response.status()).toBe(200);
    const view = await response.json() as SessionViewContract;
    expect(response.headers()['x-surveyor-context']).toBe(view.context ?? undefined);
    expect(view.shell.localLoginEnabled).toBe(false);
    expect(view.shell.oidcEnabled).toBe(false);
    const options = {headers: {'Accept-Language': 'en', 'X-Surveyor-Locale': 'en'}, maxRedirects: 0};

    // Inspect the first hop without discovering a real provider. Native Login/Register
    // enters OIDC even when that endpoint subsequently reports its disabled setting.
    for (const form of ['login', 'register']) {
        const frontendEntry = await request.get(`/users/${form}`, options);
        expect(frontendEntry.status()).toBe(302);
        expect(new URL(frontendEntry.headers().location, 'http://fixture').pathname).toBe('/users/oidc/login');
        if (!view.shell.oidcEnabled) {
            for (const url of [frontendEntry.headers().location]) {
                const denial = await request.get(url, options);
                expect(denial.status()).toBe(500);
                const html = await denial.text();
                expect(renderedIdentityError(html)).toBe('OIDC provider is not enabled!');
                expect(html).not.toContain('<form');
            }
        }
    }

    for (const suffix of ['forgot-password', 'reset-password/unread-token', 'activate/unread-token']) {
        for (const prefix of ['/users']) {
            const denial = await request.get(`${prefix}/${suffix}`, options);
            expect(denial.status()).toBe(500);
            const html = await denial.text();
            expect(renderedIdentityError(html)).toBe('Login is not enabled!');
            expect(html).not.toContain('<form');
        }
    }

    const api = await request.post('/api/v1/auth/login', {headers: await commandHeadersForE2E(request),
        data: {username: 'configuration-fixture', password: 'unsubmitted password'}});
    expect(api.status()).toBe(403);
    expect(await api.json()).toMatchObject({status: 403, code: 'LOCAL_LOGIN_DISABLED', messageKey: 'api:errors.LOCAL_LOGIN_DISABLED'});
});

