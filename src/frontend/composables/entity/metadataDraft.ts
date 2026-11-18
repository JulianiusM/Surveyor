/**
 * Owns feature-neutral sparse metadata drafts and explicit comparison/review semantics for mounted metadata editors.
 * A draft copies the feature's baseline values/editable-field set and reviewed token, applies only
 * caller-supplied normalization, and separates local values from offered remote snapshots. New-resource
 * local drafts can carry an absent comparison token without fabricating an existing-root version. Unrelated
 * remote changes may merge safely, while overlapping edits or permission loss retain the original
 * baseline until deliberate review. Confirmed saved values are presentation only until a fresh
 * authoritative read restores write permission/token. A small component-handle adapter delegates
 * workflow to the single mounted editor without owning another command, draft or read cache.
 */

import type {MetadataDraftDataEtag, EntityMetadataEditorHandle, FrontendMetadataChoice} from '../../../types/browser/FrontendEntityTypes';
import type {FrontendMetadataField, FrontendMetadataFieldPolicy, FrontendMetadataSnapshot} from '../../../types/browser/FrontendUiTypes';

import {computed, type Ref} from 'vue';

/**
 * Normalize only the empty string to null for feature fields that explicitly opt into nullable text semantics.
 * Return every other value unchanged, preserving undefined omission and nontext scalar meaning.
 * Comparison and sparse submission can share this policy, but the helper validates neither content
 * nor permission and does not make all metadata fields nullable by default.
 */
export function normalizeNullableMetadataText<T>(value: T): T | null {
    return value === '' ? null : value;
}

/**
 * Copy the supplied metadata envelope and its known values/editableFields containers without structuredClone.
 * This accepts Vue readonly query proxies while preventing ordinary baseline edits from mutating
 * the cached wire containers. Other envelope members retain their original references; the
 * function performs a deliberate shallow contract copy, not a general deep clone or authority check.
 */
function copyMetadata<TValues extends object, TMetadata extends FrontendMetadataSnapshot<TValues>>(data: TMetadata): TMetadata {

    // Query results may be Vue readonly proxies; copy the known wire containers without structuredClone.
    return {...data, values: {...data.values}, editableFields: [...data.editableFields]};
}

/**
 * Hold one feature's copied metadata baseline, local values and reviewed comparison token independently of query polling.
 * Generic values/metadata preserve the feature's actual wire shape; policy supplies per-field
 * normalization shared by comparison and PATCH output. Remote offers and Mine/Current choices
 * remain separate until explicit review. No method submits HTTP, calculates grants or acknowledges
 * unknown command delivery; callers fence authoritative reads and decide when adoption is permitted.
 */
export class MetadataDraft<TValues extends object, TMetadata extends FrontendMetadataSnapshot<TValues>, TToken extends string | undefined = string> {
    baseline: TMetadata;
    values: TValues;
    etag: TToken;
    remote: MetadataDraftDataEtag<TValues, TMetadata, TToken> | null = null;
    choices: Partial<Record<FrontendMetadataField<TValues>, FrontendMetadataChoice>> = {};
    awaitingAuthority = false;

    /**
     * Initialize an independent baseline/value draft from the supplied authoritative metadata and reviewed token.
     * Copy known containers and retain only the caller's per-field normalization policy, defaulting
     * to exact scalar comparison. Construction does not prove read freshness or permission itself;
     * the feature must supply an admitted snapshot and keep an existing-root token scoped to its resource/actor.
     * An unborn local draft supplies undefined because it has no server comparison identity.
     */
    constructor(data: TMetadata, etag: TToken, private readonly policy: FrontendMetadataFieldPolicy<TValues> = {}) {
        this.baseline = copyMetadata<TValues, TMetadata>(data);
        this.values = {...data.values};
        this.etag = etag;
    }

    /**
     * Apply the optional policy function for the supplied field/value, otherwise preserve that scalar exactly.
     * The generic result retains the feature's field type; normalization semantics are caller-owned.
     * This shared operation keeps comparison and sparse output consistent without introducing
     * feature branches, coercing omitted fields or deciding whether a value is valid for the server.
     */
    private normalized<TField extends FrontendMetadataField<TValues>>(field: TField, value: TValues[TField]): TValues[TField] {
        const normalize = this.policy[field];
        return normalize ? normalize(value) : value;
    }

    /**
     * Compare two values of the supplied metadata field after the same caller-provided normalization.
     * Use exact equality on normalized scalars so nullable text policies can equate empty/null
     * while other booleans/numbers retain their feature meaning. The comparison neither changes
     * values nor adopts remote permissions/token, and is not a general deep-object equivalence test.
     */
    private sameValue<TField extends FrontendMetadataField<TValues>>(field: TField, left: TValues[TField], right: TValues[TField]): boolean {
        return this.normalized(field, left) === this.normalized(field, right);
    }

    /**
     * Build a sparse diff only for baseline-authorized editable fields whose explicit local value changed after normalization.
     * Omit undefined values and normalization results, preserving untouched fields rather than creating
     * PATCH defaults. While confirmed values await fresh authority, return an empty patch so command
     * confirmation alone cannot supply a new editable baseline, permission set or comparison token.
     */
    get patch(): Partial<TValues> {
        const patch: Partial<TValues> = {};

        // Confirmed values are presentation, not another editable baseline. Only a
        // subsequent authoritative read can supply permission/token for a new PATCH.
        if (this.awaitingAuthority) return patch;
        for (const field of this.baseline.editableFields) {
            if (this.sameValue(field, this.values[field], this.baseline.values[field])) continue;
            const mine = this.values[field];
            if (mine === undefined) continue;
            const value = this.normalized(field, mine);
            if (value !== undefined) patch[field] = value;
        }
        return patch;
    }

    /**
     * Report whether the current sparse authorized patch contains any fields.
     * This follows the same omission/normalization policy as actual submission rather than comparing
     * all displayed values. Awaiting-authority confirmed presentation yields no new patch; callers
     * retain its separate lock/warning state instead of treating dirty false as fresh write permission.
     */
    get dirty(): boolean {
        return Object.keys(this.patch).length > 0;
    }

    /**
     * List still-remotely-editable fields changed differently by both local and remote edits from their common original.
     * Equal normalized outcomes require no Mine/Current choice. No remote offer yields an empty list;
     * lost field permission is handled by overlappingChanges instead of inventing a selectable edit.
     * The getter derives review requirements without adopting the offered token or choosing a winner.
     */
    get conflicts(): FrontendMetadataField<TValues>[] {
        if (!this.remote) return [];
        const conflicts: FrontendMetadataField<TValues>[] = [];

        // Choices belong only to fields the reviewed projection still permits.
        // Compare both edits with their common original, then exclude equal local
        // and remote outcomes so normalization does not create a false conflict.
        for (const field of this.remote.data.editableFields) {
            const original = this.baseline.values[field];
            const mine = this.values[field];
            const current = this.remote.data.values[field];
            if (!this.sameValue(field, mine, original) && !this.sameValue(field, current, original)
                && !this.sameValue(field, mine, current)) conflicts.push(field);
        }
        return conflicts;
    }

    /**
     * Detect whether any locally touched baseline field lost remote editability or changed remotely from its original.
     * This authority-review warning remains independent of Mine/Current conflicts: typing the current
     * remote value does not silently adopt its token, while returning to the original removes that
     * sparse edit. No remote offer returns false, and the getter changes neither baseline nor choices.
     */
    get overlappingChanges(): boolean {
        if (!this.remote) return false;

        // Keep this authority warning separate from Mine/Current choices: an
        // edited field still needs review when its permission or original remote
        // value changed, even when the user has typed the same value as the server.
        for (const field of this.baseline.editableFields) {
            if (this.sameValue(field, this.values[field], this.baseline.values[field])) continue;
            if (!this.remote.data.editableFields.includes(field)
                || !this.sameValue(field, this.remote.data.values[field], this.baseline.values[field])) return true;
        }
        return false;
    }

    /**
     * Merge a newly read metadata/token into this draft only when no local overlap requires explicit review.
     * Clean drafts accept immediately. For a changed token, touched fields with lost permission or
     * changed original values offer review; unrelated remote edits accept the new baseline/token and
     * restore existing explicit local values. An unchanged token leaves a dirty draft alone; the
     * caller remains responsible for proving this read is current authoritative input.
     */
    receive(data: TMetadata, etag: TToken): void {
        if (!this.dirty) this.accept(data, etag);
        else if (etag !== this.etag) {
            const changed = Object.keys(this.patch) as FrontendMetadataField<TValues>[];
            const overlap = changed.some(field => !data.editableFields.includes(field)
                || !this.sameValue(field, data.values[field], this.baseline.values[field]));
            if (overlap) this.offerReview(data, etag);
            else {

                // Another client changed only untouched fields. Adopt those current values and
                // their token while preserving this sparse draft; no conflict ceremony is needed.
                const mine = {...this.values};
                this.accept(data, etag);
                for (const field of changed) {
                    if (mine[field] !== undefined) this.values[field] = mine[field];
                }
            }
        }
    }

    /**
     * Merge current remote values field by field for independent controls while preserving overlapping originals/token.
     * Untouched editable fields adopt current values; equal local/remote outcomes reconcile without
     * a Mine/Current choice. Lost editability or distinct remote edits offer review. Only after all
     * fields reconcile does the method accept the new projection/token and restore the sparse draft.
     * It performs no submit, permission calculation or uncertainty acknowledgement.
     */
    receiveIndependent(data: TMetadata, etag: TToken): void {
        if (!this.dirty) {
            this.accept(data, etag);
            return;
        }

        let overlap = false;
        for (const field of this.baseline.editableFields) {
            if (!data.editableFields.includes(field)) {
                overlap = true;
                continue;
            }

            const original = this.baseline.values[field];
            const mine = this.values[field];
            const current = data.values[field];
            if (this.sameValue(field, mine, original)) {
                this.values[field] = current;
                this.baseline.values[field] = current;
            } else if (this.sameValue(field, mine, current)) {
                this.baseline.values[field] = current;
            } else if (!this.sameValue(field, original, current)) {
                overlap = true;
            }
        }

        if (overlap) {
            this.offerReview(data, etag);
            return;
        }

        // A fresh token is safe only after every changed field is reconciled.
        // Accept the whole authoritative projection, then restore its sparse draft.
        const patch = this.patch;
        this.accept(data, etag);
        Object.assign(this.values, patch);
    }

    /**
     * Display server-acknowledged metadata values after a confirmed save without adopting new authority.
     * Clear the remote offer/choices and set awaitingAuthority, leaving the original permissions/token
     * unadvanced. The feature must fence preconfirmation reads and obtain fresh authority before
     * another write; a failed follow-up stays a saved result instead of recreating the submitted patch.
     */
    confirm(data: TMetadata): void {
        this.values = {...data.values};
        this.remote = null;
        this.choices = {};
        this.awaitingAuthority = true;
    }

    /**
     * Copy a current remote metadata snapshot/token into the separate review offer.
     * Reset choices only for a changed offered token, preserving choices across repeated reads of
     * the same snapshot. Even an unchanged authoritative token may need deliberate unknown-write
     * review; storing this offer sends no mutation and does not advance the active baseline.
     */
    offerReview(data: TMetadata, etag: TToken): void {

        // Repeated reads of the same snapshot must not erase choices made in the open review.
        if (this.remote?.etag !== etag) this.choices = {};
        this.remote = {data: copyMetadata<TValues, TMetadata>(data), etag};
    }

    /**
     * Adopt an explicitly reviewed remote snapshot only after every genuine conflict has a Mine/Current choice.
     * Start from current remote values and retain local changes only for still-editable fields whose
     * choice is not Current; removed fields cannot become sparse writes. Accept reviewed permissions/
     * token before restoring merged local values, returning true only after adoption. No remote or
     * missing choice returns false; review itself grants no server permission and issues no PATCH.
     */
    review(): boolean {
        if (!this.remote || this.conflicts.some(field => !this.choices[field])) return false;

        const current = this.remote;
        const merged = {...current.data.values};

        // Start from the reviewed server projection, then retain only explicit
        // local changes to its still-editable fields. Removed fields cannot become
        // sparse writes, and explicit Current choices keep the server value.
        for (const field of current.data.editableFields) {
            const mine = this.values[field];
            const original = this.baseline.values[field];
            const retain = !this.sameValue(field, mine, original) && this.choices[field] !== 'current';
            if (retain && mine !== undefined) merged[field] = mine;
        }

        // Adopt the reviewed permissions/token before reinstating the merged
        // local draft. Review grants no write; a later Save submits its sparse diff
        // against this newly accepted baseline instead of the retired original.
        this.accept(current.data, current.etag);
        this.values = merged;
        return true;
    }

    /**
     * Replace baseline, local values and comparison token from caller-provided authoritative metadata, clearing review/awaiting state.
     * Copy known containers so later local edits cannot mutate query-owned values/editable fields.
     * Call only for an eligible authoritative clean/confirmed read or explicit review; command
     * confirmation uses confirm instead and must not advance write authority through this method.
     */
    accept(data: TMetadata, etag: TToken): void {
        this.baseline = copyMetadata<TValues, TMetadata>(data);
        this.values = {...data.values};
        this.etag = etag;
        this.remote = null;
        this.choices = {};
        this.awaitingAuthority = false;
    }
}

/**
 * Expose reactive workflow flags and delegated operations for a feature adapter's current mounted editor ref.
 * Read through ref replacement without retaining stale component handles or creating another
 * draft/command/cache. Before mount or after retirement, state defaults false, retryAvailable
 * defaults true and mayLeave defaults true; those absent-editor values do not establish authority.
 */
export function useMetadataEditorHandle(editor: Readonly<Ref<EntityMetadataEditorHandle | null>>) {

    // A field adapter can exist before its editor mounts or after it retires.
    // Preserve the established absent-editor defaults without inventing authority.
    const pending = computed(() => editor.value?.pending ?? false);
    const refreshing = computed(() => editor.value?.refreshing ?? false);
    const unknown = computed(() => editor.value?.unknown ?? false);
    const dirty = computed(() => editor.value?.dirty ?? false);
    const awaitingAuthority = computed(() => editor.value?.awaitingAuthority ?? false);
    const retryAvailable = computed(() => editor.value?.retryAvailable ?? true);

    /**
     * Ask the currently mounted metadata editor for its draft/command departure decision, defaulting true when absent.
     * Read the current ref at invocation so a retired editor cannot retain workflow ownership.
     * The adapter opens no independent prompt and clears no fields; actual dirty/unknown/pending
     * protection remains with the single editor and its shared draft owner.
     */
    function mayLeave(): boolean {
        return editor.value?.mayLeave() ?? true;
    }

    /**
     * Delegate optional discard-aware read/review recovery to the currently mounted metadata editor.
     * Return its Promise, including failure, or undefined when absent; no stale handle is retained.
     * The editor decides deliberate review and draft retention, so this adapter never adopts a
     * new token, acknowledges unknown delivery or issues a separate feature read itself.
     */
    function refresh(discard = false): Promise<void> | undefined {
        return editor.value?.refresh(discard);
    }

    /**
     * Delegate the related Settings follow-up read to the current editor with the supplied discard choice.
     * Return its existing Promise/failure or undefined when the editor is absent, allowing Settings
     * to await the same underlying owner. This adapter maintains no second busy state, baseline
     * or permission projection and does not transform a failed read into a repeated saved write.
     */
    function refreshAfterSettings(discard = false): Promise<void> | undefined {
        return editor.value?.refreshAfterSettings(discard);
    }

    return {mayLeave, pending, refreshing, unknown, dirty, awaitingAuthority, retryAvailable, refresh, refreshAfterSettings};
}
