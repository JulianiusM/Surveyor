/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Owns shared legacy resource access presentation, reviewed audience/administrator commands and admitted Profile
 * discovery. Feature controllers retain current root/method admission, source managers and explicit
 * diagnostic/receipt order while these existing adapters reuse the single legacy policy/persistence owners.
 * Settings ACLs, narrow comparison baselines, creation permission definitions and direct form acknowledgements
 * share their established masks and identity rules. This owner supplies no replacement transaction, source cache,
 * account control or normalized permission activation.
 */

import type {
    EntityAccessContract,
    EntityAdministratorProfileOptionsContract,
    EntityCreationContextContract,
    PermissionDefaultsContract,
    PermissionDefaultsPatchContract,
} from '../../../types/shared/ApiSchemas';
import type {EntityDefaultReviewOptions, EntityAdministratorReviewOptions} from '../../../types/server/EntityTypes';
import Joi from 'joi';
import {coerceLimit, maskEmail, SQL_ALLOW_LIST} from '../../modules/lib/util';
import {uuidKey} from '../../modules/lib/identity/uuid';
import type {UserInfo} from '../../../types/server/UserTypes';
import {comparisonToken, requireFieldComparison} from '../../modules/api/transport';
import {ApiProblem} from '../../modules/api/errors';
import type {EntityManager} from 'typeorm';
import {Profile} from '../../modules/database/entities/user/Profile';
import * as entityAdminService from '../../modules/database/services/EntityAdminService';
import * as userService from '../../modules/database/services/UserService';
import {getInitialPerms, getPresetMask, PERM, toMask} from '../../modules/lib/permissions';
import {entityMethodPermission, permissionDefinitions} from '../../modules/permissions/legacy/declarations';
import {applyEntityAdministrator, saveReviewedEntityAdministrator} from '../../modules/permissions/legacy/administrators';
import {saveReviewedEntityDefaults} from '../../modules/permissions/legacy/defaults';
import type {
    EntityAdministratorGrantReview,
    EntityAdministratorOutcome,
    SessionLike,
} from '../../../types/server/PermissionTypes';
import type {CombEntityType, EntityType} from '../../../types/shared/UtilityTypes';

/**
 * Build creation-form permission choices for the requested non-Survey feature before any resource exists. Return
 * that feature's initial four audience masks together with the shared legacy permission definitions. The type
 * selects defaults only: this pure presentation helper reads no resource, admits no creator and persists nothing.
 */
export function entityCreationPermissionContext(type: Exclude<EntityType, 'survey'>): EntityCreationContextContract {

    // Combine the feature-selected initial audience values with the single shared permission catalogue.
    return {defaults: completeDefaults(getInitialPerms(type)), ...permissionDefinitions()};
}

/**
 * Read the private ACL region after the feature has admitted permission management for type/id. Use the optional
 * held manager for the ordered administrator-then-default reads; Activity may retain its existing unlocked path.
 * Complete all audience masks and expose each loaded administrator's name, guest marker, numeric mask and
 * actor-bound edit token. comparisonId selects the feature's existing token identity without replacing the read ID.
 * This operation provides neither method admission nor a new transaction, lock or authority for a later command.
 */
export async function readEntitySettingsAccess(type: Exclude<EntityType, 'survey'>, id: string, session: SessionLike,
    manager?: EntityManager, comparisonId = id): Promise<EntityAccessContract> {

    // Keep both reads on the caller's optional manager. Activity deliberately
    // retains its direct path rather than acquiring a list/Event snapshot here.
    const admins = await entityAdminService.listAdmins(type, id, manager);
    const defaults = completeDefaults(await entityAdminService.getDefaultPerms(type, id, manager));

    // Each feature supplies its existing comparison reference. The shared token
    // owner keys typed UUID components consistently with narrow reads and writes.
    return {
        defaults,
        ...permissionDefinitions(),
        admins: admins.map(

            /**
             * Project one loaded administrator into the admitted ACL region. Retain its Profile identity/name/guest
             * attribution and numeric mask, deriving the edit token from the same captured feature/comparison
             * identity/session. No other Profile/account fields or new target lookup are introduced.
             */
            admin => ({
                profileId: admin.profileId,
                name: admin.profile.name,
                isGuest: Boolean(admin.profile.guestId),
                mask: admin.perms,
                editToken: entityAdministratorToken(type, comparisonId, admin.profileId, admin.perms, session),
            })),
    };
}

/**
 * Complete a read/presentation audience matrix from possibly absent numeric values. Supply zero only for nullish
 * public, guest, authenticated and participant masks, preserving an explicit stored zero. Return a new canonical
 * object; callers keep sparse write omission separate so this helper never fills a submitted patch.
 */
export function completeDefaults(defaults: Partial<PermissionDefaultsContract>): PermissionDefaultsContract {

    // Fill only nullish read values; an explicit zero remains a real mask rather than missing evidence.
    return {public: defaults.public ?? 0, guest: defaults.guest ?? 0,
        authenticated: defaults.authenticated ?? 0, participant: defaults.participant ?? 0};
}

/**
 * Convert a complete audience matrix into the field names used by settings comparison tokens. Return one
 * default:<audience> entry per supplied audience in its current enumeration order, retaining numeric masks. Full
 * settings, narrow baseline and write comparison callers share these names; this pure conversion grants no access.
 */
export function defaultPermissionValues(defaults: PermissionDefaultsContract): Record<string, number> {

    // Keep audience names aligned with the sparse writer and both settings comparison readers.
    return Object.fromEntries(Object.entries(defaults).map(

        /**
         * Name one existing audience/mask pair for the shared settings comparison vocabulary. Return the
         * default:<audience> tuple without changing its numeric value or order; the enclosing caller owns
         * admission.
         */
        ([audience, mask]) => [`default:${audience}`, mask]));
}

/**
 * Return audience masks and their review token after the feature's own method admission. Read type/id through the
 * optional manager and complete missing audience values. comparison.prepareToken, when provided, runs after that
 * read so Event keeps its existing full-settings comparison; otherwise use the shared settings token with
 * comparisonId or id and the captured session. This helper starts no snapshot and performs no write.
 */
export async function readEntityDefaultsBaseline(type: EntityType, id: string, session: SessionLike,
    manager?: EntityManager, comparison: EntityDefaultReviewOptions = {}) {

    // Read masks first; Event's explicit token callback retains its subsequent full-settings read.
    const defaultPermissions = completeDefaults(await entityAdminService.getDefaultPerms(type, id, manager));
    const editToken = comparison.prepareToken ? await comparison.prepareToken()
        : comparisonToken(`${type}-settings`, uuidKey(comparison.comparisonId ?? id), session, defaultPermissionValues(defaultPermissions));
    return {defaultPermissions, editToken};
}

/**
 * Compare a sparse audience patch against current type/id masks before delegating its existing persistence. The
 * feature supplies admitted session, optional token and held manager. Read complete current masks, then await any
 * feature-specific prepareToken callback; compare only default:<audience> names actually submitted in defaults.
 * Return the shared writer's changed result. Omitted audiences remain stored, and comparison failure precedes the
 * write; the caller retains lock/transaction ownership, validation and any final receipt preparation.
 */
export async function updateEntityDefaults(type: EntityType, id: string,
    defaults: PermissionDefaultsPatchContract, session: SessionLike, token?: string,
    manager?: EntityManager, comparison: EntityDefaultReviewOptions = {}) {

    // Omitted audiences retain their original values and never enter the comparison.
    const current = completeDefaults(await entityAdminService.getDefaultPerms(type, id, manager));
    const currentToken = comparison.prepareToken ? await comparison.prepareToken()
        : comparisonToken(`${type}-settings`, uuidKey(comparison.comparisonId ?? id), session, defaultPermissionValues(current));
    requireFieldComparison(token, currentToken, Object.keys(defaults).map(

        /**
         * Name one submitted audience for sparse comparison without adding omitted audiences. Return only its
         * default:<audience> field name; current masks and token construction are handled before persistence.
         */
        audience => `default:${audience}`));

    // Admission is complete. The feature retains sparse persistence and the
    // existing changed result without adding a read, transaction or lock.
    return saveReviewedEntityDefaults(type, id, defaults, current, manager);
}

/**
 * Create the review token for one administrator target in the feature's settings scope. Normalize resource and
 * Profile UUID values for token identity while retaining the captured session's comparison facts. A null mask means
 * no saved grant and compares the newAdmin marker; a numeric mask, including zero, compares the existing grant's
 * mask under the administrator-specific domain. Token construction performs no target lookup or admission.
 */
export function entityAdministratorToken(type: EntityType, id: string, profileId: string,
    mask: number | null, session: SessionLike): string {

    // Normalize resource/profile references before hashing; submitted token bytes
    // and captured actor/context evidence retain their exact comparison semantics.
    return mask === null ? comparisonToken(`${type}-settings`, uuidKey(id), session, {newAdmin: null})
        : comparisonToken(`${type}-admin`, `${uuidKey(id)}:${uuidKey(profileId)}`, session, {mask});
}

/**
 * Read one admitted administrator-edit baseline while preserving Profile-first error/disclosure order. Require that
 * profileId exists on the optional manager before loading its type/id grant; absence raises NOT_FOUND. Return the
 * saved mask, including zero, or null for no grant, plus the token built with comparisonId or id and session. The
 * feature already owns method admission and any snapshot/lock; this helper neither creates a grant nor opens a
 * transaction.
 */
export async function readEntityAdministratorBaseline(type: EntityType, id: string,
    profileId: string, session: SessionLike, manager?: EntityManager,
    comparison: Pick<EntityAdministratorReviewOptions, 'comparisonId'> = {}) {

    // A missing profile precedes grant disclosure. An existing zero mask remains a real baseline.
    if (!await userService.getProfileById(profileId, manager)) throw new ApiProblem('NOT_FOUND');
    const current = await entityAdminService.getAdminGrant(type, id, profileId, manager);
    const mask = current?.perms ?? null;
    return {mask, editToken: entityAdministratorToken(type, comparison.comparisonId ?? id, profileId, mask, session)};
}

/**
 * Apply the feature's reviewed add/update/removal intent for one resource/Profile target. The supplied mask is
 * numeric for a grant or null for removal. Build a comparison callback from token, captured session and
 * comparisonId/id, then delegate to the shared legacy command with the optional manager and explicit reviewOrder.
 * Locked callers retain Profile-first validation; Activity can retain review-first validation. Return the common
 * changed outcome without acquiring another lock, changing grant semantics or preparing the outer response/commit
 * receipt.
 */
export async function updateEntityAdministrator(type: EntityType, id: string, profileId: string,
    mask: number | null, session: SessionLike, token?: string, manager?: EntityManager,
    comparison: EntityAdministratorReviewOptions = {}) {

    /**
     * Review the shared command's observed previousMask and row-exists state at its selected stage. Compare mask
     * for an existing grant, including zero, or newAdmin for absence using the captured token/session/resource
     * identity. A failed comparison throws before the common command can persist the reviewed change.
     */
    const reviewGrant: EntityAdministratorGrantReview = (previousMask, exists) => {

        // Use the common command's actual row-exists evidence to choose the compared grant field.
        requireFieldComparison(token, entityAdministratorToken(type, comparison.comparisonId ?? id, profileId, previousMask, session),
            [exists ? 'mask' : 'newAdmin']);
    };

    // The feature owns target validity, command selection and changed outcomes.
    // This adapter keeps only comparison projection and the caller's explicit order.
    return saveReviewedEntityAdministrator(type, id, profileId, mask, session, reviewGrant,
        manager, comparison.reviewOrder);
}

/**
 * Return the legacy numeric mask expected by permission middleware for administrator management. Resolve the
 * managePermissions method through the shared declaration and index its existing PERM bit. This adapter supplies a
 * requirement to callers; it does not inspect an actor or authorize the request itself.
 */
export function requiredAdminManagePerm() {

    // Translate the canonical method name into the legacy middleware bitmask at the boundary.
    return PERM[entityMethodPermission('managePermissions')];
}

/**
 * Translate the shared direct administrator command's two failure outcomes into its established form errors.
 * profile-missing becomes the literal Not Found error; mask-required becomes the existing missing-mask message.
 * Other outcomes return normally, allowing callers to preserve their own acknowledgement even for an unchanged
 * grant. This private adapter performs no lookup, permission check or versioned API problem translation.
 */
function requireAdministratorOutcome(outcome: EntityAdministratorOutcome): void {

    // Keep target absence ahead of missing-mask handling, leaving successful/no-change outcomes untouched.
    if (outcome === 'profile-missing') throw new Error('Not Found');
    if (outcome === 'mask-required') throw new Error('Either mask or perms must be provided');
}

/**
 * Decode the legacy administrator-add form and delegate its grant through the shared command owner. Validate body
 * Profile UUID and optional preset/key-list/numeric mask while retaining unknown form fields and aggregated Joi
 * wording. Choose explicit mask before permission keys before preset, defaulting to zero; creator contributes only
 * its numeric user attribution when available. Translate command failures and return the existing Admin added text.
 * The enclosing feature/router owns admission; this adapter neither starts a transaction nor creates independent
 * grant rules.
 */
export async function addAdmin(entityType: CombEntityType, entityId: string, body: any, creator?: Profile | null) {

    // Validate the legacy form shape before choosing a mask or calling the common grant operation.
    const schema = Joi.object({
        profileId: Joi.string().uuid().required(),
        preset: Joi.string().trim().optional(),
        perms: Joi.array().items(Joi.string()).optional(),     // explicit keys override preset
        mask: Joi.number().integer().min(0).optional(),        // optional direct mask
    });

    const {value, error} = schema.validate(body, {abortEarly: false, allowUnknown: true});
    if (error) throw new Error(error.details.map(

        /**
         * Retain one Joi detail message in the established aggregated direct-form failure text. This is
         * presentation of validator output; target existence and permission interpretation remain with their
         * existing owners.
         */
        d => d.message).join(', '));

    // Choose mask: explicit mask > perms keys > preset > 0
    let mask = 0;
    if (typeof value.mask === 'number') mask = value.mask;
    else if (Array.isArray(value.perms)) mask = toMask(value.perms);
    else if (value.preset) {
        mask = getPresetMask(value.preset) ?? 0;
    }


    // Keep creator attribution on the add command and interpret its outcome before returning the form acknowledgement.
    const outcome = await applyEntityAdministrator(entityType, entityId, value.profileId,
        {kind: 'add', mask, createdBy: creator?.userId});
    requireAdministratorOutcome(outcome);
    return 'Admin added';
}

/**
 * Decode a legacy administrator-update form for the supplied resource and Profile identities. Validate optional
 * permission keys/numeric mask with the existing Joi wording and choose numeric mask before keys. An omitted mask
 * stays undefined so the shared command first checks Profile existence, then reports mask-required. Translate those
 * outcomes and retain the Permissions updated acknowledgement; method admission stays with the caller.
 */
export async function updateAdmin(entityType: CombEntityType, entityId: string, profileId: string, body: any) {

    // Validate optional mask/key input while preserving omission for the later Profile-first command.
    const schema = Joi.object({
        perms: Joi.array().items(Joi.string()).optional(),
        mask: Joi.number().integer().min(0).optional(),
    });

    const {value, error} = schema.validate(body, {abortEarly: false, allowUnknown: true});
    if (error) throw new Error(error.details.map(

        /**
         * Retain one Joi detail message in the direct update form's aggregated validation error. Preserve the
         * original message order/content without introducing a new API problem or target lookup.
         */
        d => d.message).join(', '));


    // Preserve omission so the shared command retains its Profile-first missing-mask error order.
    let mask: number | undefined;
    if (typeof value.mask === 'number') mask = value.mask;
    else if (Array.isArray(value.perms)) mask = toMask(value.perms);


    // Delegate the selected mask without opening another transaction or replacing the feature's admission.
    const outcome = await applyEntityAdministrator(entityType, entityId, profileId, {kind: 'update', mask});
    requireAdministratorOutcome(outcome);
    return 'Permissions updated';
}

/**
 * Remove the selected direct-form administrator grant through the shared Profile-first command. Use
 * entityType/entityId/profileId unchanged, translate the existing missing-Profile outcome, and return Admin removed
 * even when no grant row remains. Router/feature admission and the common owner's persistence behavior remain
 * authoritative; this adapter adds no comparison token, transaction or independent permission interpretation.
 */
export async function removeAdmin(entityType: CombEntityType, entityId: string, profileId: string) {

    // Delegate removal before interpreting the direct-form acknowledgement and failure categories.
    const outcome = await applyEntityAdministrator(entityType, entityId, profileId, {kind: 'remove'});
    requireAdministratorOutcome(outcome);
    return 'Admin removed';
}

/**
 * Produce the existing bounded account candidate list for already admitted administrator search callers. Trim q,
 * reject empty/unsupported SQL_ALLOW_LIST input with an empty result, and default limit to 10. Its shared numeric
 * coercion falls back to 10 for nonfinite input and clamps finite values to 1..25 without rounding fractions.
 * Delegate discovery to the DBAL's full-account Profile query, then return only identity/name/username and a masked
 * address or '-'. This helper does not admit the search request, rate-limit it or expose loaded ORM/account records.
 */
export async function searchUsers(q: string, limit = 10): Promise<UserInfo[]> {

    // Preserve trimming, the existing minimum/character rule and bounded limit before SQL.
    const query = String(q || '').trim();
    if (!query || !SQL_ALLOW_LIST.test(query)) return [];
    const rows = await userService.queryUserProfiles(query, coerceLimit(limit, 10, 25));

    // Account candidates retain the legacy masked-mail fallback without exposing full ORM records.
    return rows.map(

        /**
         * Project one discovered Profile into the bounded legacy search result. Prefer account identity over guest
         * fallback for username/address, mask any address and use '-' for missing values. The returned object
         * excludes the loaded account/guest/ORM records and grants no administrator authority.
         */
        profile => {

            // Choose only the address source needed for masked presentation, never returning loaded account records.
            const email = profile.user?.email || profile.guest?.email;
            return {id: profile.id, name: profile.name,
                username: profile.user?.username ?? profile.guest?.username ?? '-',
                email: email ? maskEmail(email) : '-'};
        });
}

/**
 * Adapt the admitted legacy account search into the versioned administrator-choice contract. Use
 * searchUsers(query)'s same validation, bounded lookup and existing masking work, then keep only Profile ID, name
 * and username with the existing false isGuest marker. No address field is returned, and the enclosing feature
 * continues to own method admission and rate limiting rather than deriving authority from these options.
 */
export async function searchEntityProfiles(query: string): Promise<EntityAdministratorProfileOptionsContract> {

    // Retain the established search and masking work; only this shared wire projection removes the unused address.
    return (await searchUsers(query)).map(

        /**
         * Project one safe legacy search candidate into the versioned administrator choice shape. Retain Profile
         * identity/name/username, omit the already masked address, and preserve the existing false guest marker.
         */
        profile => ({profileId: profile.id, name: profile.name,
            username: profile.username, isGuest: false}));
}
