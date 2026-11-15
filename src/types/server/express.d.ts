/**
 * Owns the server-only Express Request and express-session SessionData augmentations used by
 * middleware/controllers.
 * Parameter loaders attach actual resources; API capture keeps its plain actor and the stored-Session
 * observation or unrecognized, cookie-free classification without a lookup.
 * Identity workflows retain account/guest/Profile snapshots, provider exchange state and frontend
 * context/CSRF/return markers in the existing middleware-managed Session.
 * Browser wire projections reference shared contracts rather than importing these ORM records or provider
 * token values.
 * These declarations create no second Session/store, runtime save hook, admission decision or business grant.
 */

/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import 'express';
import type {TokenEndpointResponse} from 'openid-client';
import type {Guest} from '../../backend/modules/database/entities/user/Guest';
import type {Profile} from '../../backend/modules/database/entities/user/Profile';
import type {User} from '../../backend/modules/database/entities/user/User';
import type {ApiActor} from './ApiServerTypes';

/**
 * Extend the public Express Request facade with the existing document parameter-preload map.
 * The configured parameter middleware may attach its selected root and truthy Event relation before
 * independently admitted handlers continue.
 * This declaration describes that request-local legacy cache only; it creates no loader, database snapshot,
 * Session field or access decision.
 */
declare module "express" {

    /**
     * Retain the optional heterogeneous resource map populated by the actual parameter preload owner.
     * The loader sets its feature key to the selected row and updates Event only for a truthy loaded parent;
     * an absent relation does not clear a preexisting Event entry.
     * The map is neither a universal controller source nor evidence that downstream page/method authorization has
     * succeeded.
     */
    interface Request {

        /**
         * Cache the parameter loader's actual rows under its feature-selected string keys for this request.
         * The optional loader can leave the map absent; attaching a root or Event never grants its contents or reuses
         * authority for a command.
         */
        resource?: Record<string, any>;
    }
}

/**
 * Extend the core Request used by versioned API factories with captured admission observations.
 * The API owner attaches a plain current actor and records observed Session presence or its unrecognized,
 * cookie-free candidate classification.
 * These optional request fields remain separate from mutable SessionData and business permission results;
 * declaration merging adds no runtime hook.
 */
declare module "express-serve-static-core" {

    /**
     * Keep API actor capture and the earlier Session admission classification on this one request.
     * Optionality permits the pre-admission stage; actual API admission and identity completion own when these
     * observations are populated or refreshed.
     * Neither field is a stored Session replacement, a client identity claim or authority for a later business
     * command.
     */
    interface Request {

        /**
         * Cache the plain actor produced by current API admission, including explicit hydrated account/guest/Profile
         * control and frontend context.
         * The admission owner keeps it outside the stored Session graph and reuses it within the request; identity
         * completion may explicitly refresh it.
         * This value carries no independent resource or method permission.
         */
        apiActor?: ApiActor;

        /**
         * Record the existing API owner's store-presence observation or its unrecognized, cookie-free Session
         * classification.
         * true means a stored record was observed. false can come from that no-lookup candidate path or an actual
         * absent-store result.
         * An otherwise eligible uninitialized candidate requires false during locked identity completion alongside all
         * other guards; an observed or unknown prior record cannot disappear into that path.
         * The flag is request-local evidence, not a durable row-existence promise or a store write.
         */
        apiSessionStored?: boolean;
    }
}

/**
 * Describe the additional server-owned payload retained by the existing Express Session lifecycle.
 * Identity callbacks stage account/guest/Profile changes, provider protocol state and frontend generation
 * metadata before their established save/adoption boundary.
 * Request.session is a Partial<SessionData> combined with the library Session, so a declared payload member
 * can still be absent on an uninitialized or cleared request.
 * These ORM/provider values are private server state, independently validated for current control and
 * projected through shared wire contracts before browser delivery.
 */
declare module "express-session" {

    /**
     * Retain the selected identity, optional provider exchange and frontend transport markers in the
     * library-managed Session payload.
     * auth keeps its declared shape while actual Request.session may omit it; current source ownership is
     * rechecked before a private actor is adopted for API operations.
     * Explicit identity and provider workflows own field updates and persistence, while read-only frontend
     * metadata can derive missing generation values without saving them.
     */
    interface SessionData {

        /**
         * Retain the selected full-account or Guest ORM snapshot supplied by the identity workflow.
         * Both branch properties remain optional/nullable in this declared object; current API capture rejects
         * contradictory branches and rechecks actual source ownership.
         * The surrounding Request.session can omit auth after initialization/clearing, and serialized display/account
         * fields do not themselves grant business rights.
         */
        auth: {
            user?: User | null;
            guest?: Guest | null;
        },

        /**
         * Retain the optionally selected Profile, with null or omission preserving the absence of an active selection.
         * Identity switching/preparation owns replacement and generation rotation; API admission reloads the Profile
         * and verifies its current account/guest control.
         * This private ORM snapshot is distinct from a browser-safe Profile projection.
         */
        profile?: Profile | null,

        /**
         * Retain the provider callback's selected token-response fields for its existing provider-aware
         * completion/logout path.
         * Successful callback handling stores these only after validated exchange and local identity selection; local
         * logout clears tokens after capturing any needed ID-token hint.
         * Token material stays private server state and is not the frontend context or a permission-link credential.
         */
        tokens?: TokenEndpointResponse;

        /**
         * Keep the pending provider login's PKCE code_verifier and expected state, plus nonce only for the configured
         * compatibility branch.
         * The exchange owner validates the callback against these Session values before selecting a local account;
         * successful identity callback explicitly clears this transient field.
         * It is separate from completed provider tokens and supplies no domain access or alternate Session owner.
         */
        oidc?: { code_verifier: string; state: string; nonce?: string };

        /**
         * Retain the optional stored opaque identity-generation marker used by browser context comparison.
         * Explicit identity transitions rotate it together with the CSRF value; a read-only legacy projection may
         * instead derive metadata without filling this field.
         * The public marker distinguishes generations and grants no account or resource authority.
         */
        frontendContext?: string;

        /**
         * Retain the optional stored CSRF counterpart for this frontend identity generation.
         * Explicit rotation creates a separate random value; legacy read-only derivation uses its own label rather
         * than reusing the public context as CSRF proof.
         * Versioned mutation admission still validates the current stored generation, origin and submitted evidence
         * through the existing owners.
         */
        frontendCsrfToken?: string;

        /**
         * Retain the application-owned safe return destination while a provider login leaves and returns to the
         * application.
         * The start route stores its bounded choice; the callback consumes/revalidates it separately from provider
         * parameters, and local logout also clears it.
         * This is navigation state only, without credential, business permission or provider-selected redirect
         * authority.
         */
        frontendAuthReturn?: string;
    }
}

export {};
