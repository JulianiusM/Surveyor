/**
 * Owns canonical cache-key construction and family matching for browser/SSR feature queries.
 * Every family derives from API version, supplied actor context and actual feature/resource ownership;
 * Event intents/independent sections, list editor/creation/discovery keys, standalone Survey, mixed
 * Overview, Help and private identity administration keep distinct lifetimes. Locale appears only
 * where the actual projection carries translated server wording, while machine/user-authored values
 * retain their existing locale-free layout. Constructors return tuples only, performing no read,
 * permission inference or payload retention. Callers use the same families for cancellation, denial
 * retirement and confirmed-read recovery rather than interpreting duplicated tuple offsets.
 */

import {matchQuery} from '@tanstack/vue-query';
import type {EntityEntryRetirementSource, EntityRouteIntent} from '../../../types/browser/FrontendEntityTypes';
import type {FrontendProfileAdministrationView} from '../../../types/shared/IdentityPresentationTypes';
import type {FrontendProfileWorkflow} from '../../../types/shared/FrontendTypes';

/** Event projections have distinct grants and lifetimes. Admission keeps a stable
 * intent prefix so resource denial can retire every cached visit of that intent. */
export const eventKeys = {

    /**
     * Build the versioned Event root family for the supplied actor-context value.
     * All Event resource/section/creation keys derive from this exact tuple, preserving grouped
     * retirement without loading data. The key is cache identity only and never proves a stored
     * Session or grants Event access.
     */
    all: (context: string | null | undefined) => ['v1', context, 'event'] as const,

    /**
     * Extend the Event actor family with the supplied Event ID for resource-wide matching.
     * Independent entry/detail/roster/finance/editor descendants retain their own grants below it.
     * This constructor performs no normalization, query or denial decision; feature owners choose
     * when broad resource retirement is actually justified.
     */
    resource: (context: string | null | undefined, id: string) => [...eventKeys.all(context), id] as const,

    /**
     * Select the Event detail projection for the supplied actor/resource and organizer-audience flag.
     * Default admin false remains distinct from the organizer representation.
     * The tuple contains no locale or permission snapshot, so actual entry/read admission still
     * controls which audience data may enter that cache key.
     */
    detail: (context: string | null | undefined, id: string, admin = false) => [...eventKeys.resource(context, id), 'detail', admin] as const,

    /**
     * Select Event page admission by actor/resource and explicit guest/detail/admin intent.
     * Optional visit adds an opaque ordinal discriminator for distinct contextual entries without
     * placing their secret input in the key. The stable intent prefix supports denial retirement
     * of all its visits; constructing it consumes no registration or identity capability.
     */
    entry: (context: string | null | undefined, id: string, view: EntityRouteIntent, visit?: number) =>
        [...eventKeys.resource(context, id), 'entry', view, ...(visit === undefined ? [] : [{visit}])] as const,

    /**
     * Select the independent Event participant-roster family for the supplied actor/resource.
     * Roster authorization and retirement stay separate from ordinary detail or registration-link
     * reads. This tuple stores no participant rows and starts no query; the roster owner supplies
     * its actual locale/data/lifetime policy.
     */
    participants: (context: string | null | undefined, id: string) => [...eventKeys.resource(context, id), 'participants'] as const,

    /**
     * Select the Event registration/bypass-link management family for the supplied actor/resource.
     * Keep its private discovery lifetime separate from ordinary participants/detail projection.
     * A key contains no issued secret link or grant, and the actual link owner must admit every
     * read and explicit creation/revocation command.
     */
    links: (context: string | null | undefined, id: string) => [...eventKeys.resource(context, id), 'links'] as const,

    /**
     * Select Event attached-things projection by actor/resource and organizer-audience flag.
     * Default ordinary and organizer views occupy distinct descendants of the actual Event family.
     * The constructor reads no child module and infers no cross-resource grant from a warm
     * Event or another intent's cached projection.
     */
    things: (context: string | null | undefined, id: string, admin = false) => [...eventKeys.resource(context, id), 'things', admin] as const,

    /**
     * Build the Event's whole Finance prefix across audience and breakdown descendants.
     * Use this family for caller-selected invalidation/denial and translated-finance matching
     * without independently reproducing its tuple offsets. It admits no invoice/share read or
     * financial command merely by naming a resource.
     */
    financeFamily: (context: string | null | undefined, id: string) => [...eventKeys.resource(context, id), 'finance'] as const,

    /**
     * Select ordinary versus organizer Finance data beneath the supplied actor/Event Finance family.
     * Default admin false keeps participant presentation separate from organizer data.
     * Locale-aware consumers append their actual locale, and server/read owners still decide
     * which saved inputs, shares or history may be returned.
     */
    finance: (context: string | null | undefined, id: string, admin = false) => [...eventKeys.financeFamily(context, id), admin] as const,

    /**
     * Select one saved-share breakdown by actor/Event/audience, pool ID and share ID.
     * The descendant can retire one payer explanation without revoking unrelated Finance rows.
     * It contains identity only, not calculation data or proof of permission to view another
     * payer; the protected breakdown read remains authoritative.
     */
    financeBreakdown: (context: string | null | undefined, id: string, poolId: string, shareId: string, admin = false) =>
        [...eventKeys.finance(context, id, admin), 'breakdown', poolId, shareId] as const,

    /**
     * Select Event's independent public guest-resource projection for the supplied actor/resource.
     * Ordinary detail denial does not automatically own this separate admission family.
     * The key stores no guest identity/token and neither creates a Profile nor consumes a
     * registration bypass context.
     */
    guest: (context: string | null | undefined, id: string) => [...eventKeys.resource(context, id), 'guest'] as const,

    /**
     * Select standalone Event creation admission for the supplied actor family.
     * No source Event ID is inserted, preserving the distinct create versus Duplicate journeys.
     * The tuple contains no field/file draft and does not authorize creation without the
     * actual current entry/preflight read.
     */
    creation: (context: string | null | undefined) => [...eventKeys.all(context), 'creation'] as const,

    /**
     * Select Event duplicate-read data beneath its supplied actor/resource family.
     * This source projection initializes bounded creation values rather than copying registrations
     * or other private descendants. Matching a source key is not standalone create permission
     * and issues no read or mutation itself.
     */
    duplicate: (context: string | null | undefined, id: string) => [...eventKeys.resource(context, id), 'duplicate'] as const,

    /**
     * Build the Event's shared editor prefix for independently admitted Settings, metadata and profile search descendants.
     * Caller-selected Settings denial can retire these without assuming participation was revoked.
     * The key retains no draft/token/access projection and gives no child editor authority
     * merely because a sibling read succeeded.
     */
    editors: (context: string | null | undefined, id: string) => [...eventKeys.resource(context, id), 'editors'] as const,

    /**
     * Select Event metadata beneath the actual actor/resource editor family.
     * The metadata reader supplies independently permitted fields and comparison evidence; neither
     * is encoded as authority in this tuple. Dirty baseline and explicit token adoption remain
     * with the mounted metadata editor.
     */
    metadata: (context: string | null | undefined, id: string) => [...eventKeys.editors(context, id), 'metadata'] as const,

    /**
     * Select Event root Settings beneath the supplied actor/resource editor prefix.
     * Its current generated projection decides settings panel/capability presentation.
     * This constructor copies no access matrix or reviewed association token and cannot restore
     * write admission from a cached settings key alone.
     */
    settings: (context: string | null | undefined, id: string) => [...eventKeys.editors(context, id), 'settings'] as const,

    /**
     * Build the Event editor profile-discovery prefix for the supplied actor/resource.
     * All search-text variants derive from it so retirement can cancel private discovery together.
     * No profile selection or administrator grant is made by constructing the family.
     */
    profilesFamily: (context: string | null | undefined, id: string) => [...eventKeys.editors(context, id), 'profiles'] as const,

    /**
     * Select Event profile discovery with its existing q object discriminator and supplied search text.
     * Retain exact tuple spelling for cache/denial compatibility rather than copying another
     * feature's search shape. The actual search owner handles disclosure, current actor and
     * selection admission; this function sends no request.
     */
    profiles: (context: string | null | undefined, id: string, q: string) => [...eventKeys.profilesFamily(context, id), {q}] as const,
};

/**
 * Create shared literal key constructors for one explicitly supplied entity feature name.
 * Derive actor/resource/detail/entry/editor/guest families from one local owner without
 * loading feature APIs, permission state or cached DTOs. Feature extensions remain explicit,
 * and the supplied name changes only tuple identity, not server routing or authorization.
 */
function entityQueryKeys<Feature extends string>(feature: Feature) {

    // Every descendant derives from this actor/resource prefix, so grouped
    // invalidation and private-data retirement retain their established layout.
    const keys = {

        /**
         * Build this key factory's versioned actor/feature root tuple.
         * Every resource/creation descendant composes this existing prefix rather than repeating
         * its layout. The supplied context remains cache identity only and does not manufacture
         * an anonymous stored Session or grant access.
         */
        all: (context: string | null | undefined) => ['v1', context, feature] as const,

        /**
         * Append the supplied resource ID to this actor/feature family.
         * The prefix supports grouped retirement while detail/entry/editors retain their own
         * responsibilities. IDs are passed through unchanged; validation and actual source/read
         * authority remain with feature/API owners.
         */
        resource: (context: string | null | undefined, id: string) => [...keys.all(context), id] as const,

        /**
         * Build the ordinary detail family for this supplied actor/resource.
         * This common entity layout has no Event organizer discriminator; feature-specific descendants
         * remain explicit extensions. Returning the tuple neither fetches rows nor proves that
         * retained data is still admitted after a denial.
         */
        detailFamily: (context: string | null | undefined, id: string) => [...keys.resource(context, id), 'detail'] as const,

        /**
         * Select this feature's ordinary detail key using its canonical detail-family constructor.
         * The current common list/Survey detail has no further discriminator, so read and family
         * identity intentionally coincide here. The constructor owns no query state, normalization
         * or permission decision.
         */
        detail: (context: string | null | undefined, id: string) => keys.detailFamily(context, id),

        /**
         * Select this entity's server-owned page admission by supplied actor/resource and guest/detail intent.
         * Stable intent separation lets denial cleanup preserve independent public guest admission
         * where feature policy requires it. No guest creation, command or authorization inference
         * occurs while forming the tuple.
         */
        entry: (context: string | null | undefined, id: string, intent: EntityEntryRetirementSource['intent']) =>
            [...keys.resource(context, id), 'entry', intent] as const,

        /**
         * Build this entity's shared private editor prefix for Settings and metadata descendants.
         * Features choose actual denial/retirement scope instead of assuming editor loss revokes
         * ordinary detail participation. No field values, admin list or draft comparison token
         * is stored in this identity constructor.
         */
        editors: (context: string | null | undefined, id: string) => [...keys.resource(context, id), 'editors'] as const,

        /**
         * Select this entity's independent metadata read under its actual editor prefix.
         * The generated read supplies allowed fields and reviewed comparison evidence.
         * Cache identity alone cannot adopt that evidence into a dirty draft or enable a write
         * after read authority retires.
         */
        metadata: (context: string | null | undefined, id: string) => [...keys.editors(context, id), 'metadata'] as const,

        /**
         * Select this entity's generated root Settings projection below its actor/resource editor family.
         * Keep query ownership distinct from feature metadata drafts and ordinary participant reads.
         * Constructing the tuple neither copies settings nor computes current permission capabilities.
         */
        settings: (context: string | null | undefined, id: string) => [...keys.editors(context, id), 'settings'] as const,

        /**
         * Select this entity's independent guest-resource presentation for the supplied actor/resource.
         * Keep it separate from ordinary detail and editor authority so feature denial cleanup can
         * choose the correct scope. The tuple includes no guest secret and initiates no identity
         * change or resource command.
         */
        guest: (context: string | null | undefined, id: string) => [...keys.resource(context, id), 'guest'] as const,
    };
    return keys;
}

/**
 * Extend the common entity key family with actual Event-linked list creation/profile/discovery branches.
 * Packing, Drivers and Activity use this layout; standalone Survey deliberately does not
 * acquire these responsibilities. Preserve existing optional Event-selection spelling and
 * locale-free user-authored machine projections without reading another module's grants.
 */
function listQueryKeys<Feature extends string>(feature: Feature) {

    // Lists add only their shared search and Event-selection families; Activity
    // extends this result and standalone Survey never acquires these branches.
    const keys = {
        ...entityQueryKeys(feature),

        /**
         * Build this Event-linked list's private editor profile-search prefix for the supplied actor/resource.
         * All search variants remain beneath the same retirement owner.
         * The family chooses cache scope only and cannot select a Profile or grant list
         * administration from a remembered discovery result.
         */
        profilesFamily: (context: string | null | undefined, id: string) => [...keys.editors(context, id), 'profiles'] as const,

        /**
         * Select this list's profile search using the supplied text in its established search object.
         * Keep actual feature key spelling and actor/resource isolation rather than borrowing Event's
         * q discriminator. Query disclosure/currentness/selection stay with the editor; no HTTP
         * request or profile mutation occurs here.
         */
        profiles: (context: string | null | undefined, id: string, search: string) => [...keys.profilesFamily(context, id), {search}] as const,

        /**
         * Select this list's standalone create context, optionally discriminated by a nonempty selected Event ID.
         * Omit the optional object when no Event was supplied, preserving the current key layout.
         * The actual server/context picker admits that selection; this identity contains no local
         * form or File and grants no link/create permission.
         */
        creation: (context: string | null | undefined, eventId?: string) =>
            [...keys.all(context), 'create-context', ...(eventId ? [{eventId}] : [])] as const,

        /**
         * Select bounded list duplicate values for the supplied nullable source ID and optional nonempty Event context.
         * Preserve its existing root/source/duplicate prefix and selected-context object spelling.
         * A valid copy-read remains distinct from standalone submission authority and never copies
         * assignments or creates a resource by forming a cache tuple.
         */
        duplicate: (context: string | null | undefined, id: string | null, eventId?: string) =>
            [...keys.all(context), id, 'duplicate', ...(eventId ? [{eventId}] : [])] as const,

        /**
         * Build this list's Event-discovery family for the supplied actor.
         * Filter and page descendants reuse it for retirement without exposing event-selection tokens
         * or private form state. Actual discovery eligibility and permitted resource associations
         * remain with the feature picker and server.
         */
        events: (context: string | null | undefined) => [...keys.all(context), 'events'] as const,

        /**
         * Select this list's Event-discovery filter identity using the supplied filter string.
         * The locale parameter is intentionally unused because Event titles/discovery are user-authored
         * machine data under this existing layout. No search is dispatched and no locale-only change
         * creates a new authorization family.
         */
        eventFilters: (context: string | null | undefined, _locale: string, filters: string) =>
            [...keys.events(context), {filters}] as const,

        /**
         * Append the caller's page parameters beneath its canonical Event-filter key.
         * Pass locale through the existing filter signature, which deliberately omits it from the
         * actual tuple. The picker owns parameter construction, pagination/currentness and admission;
         * this function stores no result page or selected Event.
         */
        eventPage: (context: string | null | undefined, locale: string, filters: string, parameters: unknown) =>
            [...keys.eventFilters(context, locale, filters), parameters] as const,
    };
    return keys;
}

export const packingKeys = listQueryKeys('packing');
export const driversKeys = listQueryKeys('drivers');

/** Activity adds only its independently admitted requirement and job families. */
export const activityKeys = {
    ...listQueryKeys('activity'),

    /**
     * Select Activity staffing-requirement data under this plan's actual actor/editor family.
     * Keep it independent from schedule/detail admission so narrow requirement reads retire
     * without inventing broader grants. The key stores no draft rules or calculated coverage
     * and performs no requirement save/analysis request itself.
     */
    requirements: (context: string | null | undefined, id: string) => [...activityKeys.editors(context, id), 'requirements'] as const,

    /**
     * Select Activity recommendation collections under the supplied actor/plan editor family.
     * Job descendants compose this prefix for selected recovery/retirement.
     * Naming the family neither generates staffing proposals nor authorizes their approval/apply
     * commands or retains another feature's participant data.
     */
    recommendations: (context: string | null | undefined, id: string) => [...activityKeys.editors(context, id), 'recommendations'] as const,

    /**
     * Select one Activity recommendation-generation job by actor/plan and supplied job ID.
     * Derive from the actual recommendation prefix so family retirement still covers its status.
     * The tuple contains no job result or execution intent, and constructing it cannot dispatch
     * a background job or replay generation.
     */
    recommendationJob: (context: string | null | undefined, id: string, jobId: string) =>
        [...activityKeys.recommendations(context, id), 'job', jobId] as const,
};

/** Surveys retain standalone creation and participation, without Event keys. */
export const surveyKeys = {
    ...entityQueryKeys('survey'),

    /**
     * Select standalone Survey create admission beneath its actual actor/feature root.
     * Survey has no Event contextual-selection discriminator in this factory.
     * The key creates no recurring rows or Survey and cannot replace the separate current
     * submission-entry check with cached form definitions.
     */
    creation: (context: string | null | undefined) => [...surveyKeys.all(context), 'create-context'] as const,

    /**
     * Select Survey's bounded duplicate values for the supplied nullable source ID.
     * Preserve its existing root/source/duplicate layout independently of Event-linked list
     * creation. Source copying and one-time local initialization remain feature-owned; no ballot
     * or result records are created or copied by this identity constructor.
     */
    duplicate: (context: string | null | undefined, id: string | null) => [...surveyKeys.all(context), id, 'duplicate'] as const,
};

/** Overview owns the mixed-feature projection, rather than placing five entity types in packing. */
export const overviewKeys = {

    /**
     * Build the supplied actor's mixed-feature Overview root family.
     * Keep collection/region/search/page projections under their actual Overview owner rather
     * than any arbitrary entity feature. The tuple is neither a personal-visibility store
     * nor permission to inspect every entity type.
     */
    all: (context: string | null | undefined) => ['v1', context, 'overview'] as const,

    // TanStack matches the partial parameter object, covering this region's older
    // searches/pages without cancelling another region or reading tuple offsets.

    /**
     * Select all pages/search variants of one Overview collection/region in the supplied locale.
     * Use partial parameter-object matching so its history retires without touching another
     * region. Actual server paging/projection remains authoritative and the key performs no
     * card expansion, navigation or placement mutation.
     */
    regionFamily: (context: string | null | undefined, locale: string, collection: string, region: string) =>
        [...overviewKeys.all(context), {locale}, {collection, region}] as const,

    // Authorization is independent of language. An empty locale matcher retires all
    // translated variants of this region while retaining other independent regions.

    /**
     * Select one Overview collection/region across every locale using its existing empty locale matcher object.
     * Authorization retirement is language-independent while other collections/regions retain
     * separate scope. This is a matching prefix, not a fabricated result key or permission
     * mirror; callers supply the actual denial/resource policy.
     */
    regionAuthority: (context: string | null | undefined, collection: string, region: string) =>
        [...overviewKeys.all(context), {}, {collection, region}] as const,

    /**
     * Build one actual Overview read key from supplied actor, locale and caller-owned query parameters.
     * The full parameter object distinguishes server paging/filter/region choices while the
     * canonical partial families support targeted retirement. No URL state, cards or read
     * admission is copied into this constructor.
     */
    region: (context: string | null | undefined, locale: string, parameters: unknown) =>
        [...overviewKeys.all(context), {locale}, parameters] as const,
};

export const helpKeys = {

    /**
     * Build this actor's Help root family for all translated page/search projections.
     * Help owns its structured documentation results independently of entity business modules.
     * The prefix retains no content or locale state and performs no catalog/document read.
     */
    all: (context: string | null | undefined) => ['v1', context, 'help'] as const,

    /**
     * Select a Help read by actor, explicit locale and caller-supplied document/search parameters.
     * Localized server content therefore remains distinct across language choices.
     * The Help feature owns actual routing, read admission and rich token rendering; this
     * key cannot admit arbitrary markup or identify a successful request.
     */
    page: (context: string | null | undefined, locale: string, parameters: unknown) =>
        [...helpKeys.all(context), {locale}, parameters] as const,
};

/** Private profile administration uses actor-scoped, language-independent machine projections. */
export const identityAdministrationKeys = {

    /**
     * Build the supplied actor's private identity-administration root family.
     * Entry/workflow/current-profile/account-profile reads share this actual owner rather than
     * a resource module. Keys stay locale-independent machine identities and contain no
     * credential, issued token, preview secret or serialized account row.
     */
    all: (context: string | null | undefined) => ['v1', context, 'identity-administration'] as const,

    /**
     * Select explicit Profile administration entry admission by actor and edit/manage/create view.
     * Keep view intent separate even when one component implements those workflows.
     * A matching key grants no account ownership or Profile mutation permission; current
     * server entry/Session evidence remains authoritative.
     */
    entry: (context: string | null | undefined, view: FrontendProfileAdministrationView) =>
        [...identityAdministrationKeys.all(context), 'entry', view] as const,

    /**
     * Select private Profile workflow entry by actor and its declared workflow kind.
     * Use only nonsecret intent in this key; mounted workflow state retains preview/token
     * contents separately. The tuple consumes no bearer and never authorizes migration,
     * deactivation or account deletion by matching a route.
     */
    workflow: (context: string | null | undefined, kind: FrontendProfileWorkflow['kind']) =>
        [...identityAdministrationKeys.all(context), 'workflow-entry', kind] as const,

    /**
     * Select the actual actor-scoped current Profile administration projection.
     * Keep that machine read separate from the account's complete known Profile list.
     * The key stores no Profile row or account secret and cannot infer readiness or
     * write authority from a previously cached value.
     */
    current: (context: string | null | undefined) => [...identityAdministrationKeys.all(context), 'current'] as const,

    /**
     * Select the actor-scoped known account-owned Profile list for administration/switch presentation.
     * No search or locale discriminator belongs to this actual read contract.
     * Server/account admission and captured scope fencing remain with the API/feature, and
     * listing identity creates or selects no Profile itself.
     */
    profiles: (context: string | null | undefined) => [...identityAdministrationKeys.all(context), 'profiles'] as const,
};

/**
 * Match a Query against the supplied canonical family using TanStack's own partial query-key matcher.
 * This centralizes tuple/object-prefix semantics for cache readers and retirement owners.
 * The result chooses scope only; no feature permission, current successful read or
 * authority to execute a command is inferred from family membership.
 */
export function belongsToQueryFamily(query: Parameters<typeof matchQuery>[1], family: readonly unknown[]): boolean {
    return matchQuery({queryKey: family}, query);
}

/**
 * Match every Finance audience/descendant for the supplied actor using the canonical Event and Finance factories.
 * Extract only the resource following the current root-prefix length, require a string
 * resource ID and delegate the remaining shape to financeFamily. No hardcoded finance
 * segment offset or parallel feature-key definition can drift here.
 */
function belongsToEventFinanceFamily(query: Parameters<typeof matchQuery>[1], context: string | null): boolean {

    // Read only the resource following the current prefix, without fixing that
    // prefix's length or independently interpreting a finance segment's position.
    const [resourceId] = query.queryKey.slice(eventKeys.all(context).length);
    return typeof resourceId === 'string'
        && belongsToQueryFamily(query, eventKeys.financeFamily(context, resourceId));
}

/**
 * Select only actual translated server-content families for the supplied actor during a confirmed language change.
 * Include Help, Overview and all Event-Finance audience/descendants via their canonical owners.
 * Leave locale-free machine snapshots and unrelated actors intact; future translated
 * projection owners must extend this single selector rather than invalidate the whole cache.
 */
export function belongsToLocalizedQueryFamily(query: Parameters<typeof matchQuery>[1], context: string | null): boolean {

    // Match complete actor families, including obsolete locale variants and inactive pages.
    return belongsToQueryFamily(query, helpKeys.all(context)) || belongsToQueryFamily(query, overviewKeys.all(context))

        // Finance contains request-local presenter wording. Reuse its family
        // definition while other Event projections remain locale-independent.
        || belongsToEventFinanceFamily(query, context);
}
