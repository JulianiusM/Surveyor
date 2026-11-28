<script setup lang="ts">

/**
 * Owns Packing's editable collection rows inside the shared root create/Duplicate form.
 * The common form retains root metadata/defaults, Event selection, exact image File and admission/
 * command/destination lifetimes. This feature initializes stable-key local item rows, preserves lexical
 * capacity and required-by-all choices, then applies the existing trim/parseInt/blank-row rules once
 * at collection. An empty effective collection reports the existing field error before dispatch;
 * visible row-number mapping survives omitted blank rows for generated diagnostics. No assignments,
 * saved participants or another feature's collection implementation are copied into this draft.
 */



import type {
    NormalizedPackingDuplicateContract,
    PackingDuplicateItemContract,
    PackingNewItemContract,
} from '../../../types/shared/ApiSchemas';
import type {PackingRow as Row} from '../../../types/browser/FrontendComponentTypes';

import type {FrontendListCreationSource} from '../../../types/browser/FrontendListTypes';
import {ref} from 'vue';
import {useFrontend} from '../../app/context';
import {packingKeys} from '../../app/queries/queryKeys';
import {usePackingApi} from './api';
import EntityListCreation from '../../components/entity/EntityListCreation.vue';
import ActionButton from '../../components/feedback/ActionButton.vue';
import FormField from '../../components/forms/FormField.vue';

// Packing owns the only collection draft and its trimming/parseInt
// collector. The shared matching list form owns root fields and admission.
const context = useFrontend();
const {messages} = context;
const api = usePackingApi(context);
const nextKey = ref(0);
const rows = ref<Row[]>([]);

/**
 * Create one stable local Packing row from optional admitted duplicate item values or native empty defaults.
 * Allocate a monotonic DOM key, retain text/required-by-all and display capacity as a string,
 * using the existing truthy-capacity fallback to one. This function creates no saved item,
 * selects no assignee and does not renumber surviving controls when another row is removed.
 */
function newRow(value?: PackingDuplicateItemContract): Row {
    return {key: nextKey.value++, title: value?.title ?? '', description: value?.description ?? '',
        maxAssignees: String(value?.maxAssignees || 1), requiredByAll: value?.requiredByAll ?? false};
}

/**
 * Collect only rows with a nonempty trimmed title into the actual generated Packing new-item shape.
 * Trim descriptions, retain requiredByAll and apply existing parseInt capacity behavior with
 * empty fallback one. Root metadata whitespace semantics remain separate; local rows/spellings
 * are not rewritten. Generated/controller validation still rejects invalid submitted results
 * and no collection is persisted by this pure preparation step.
 */
function collectedItems(): PackingNewItemContract[] {
    const items: PackingNewItemContract[] = [];
    for (const row of rows.value) {
        const title = row.title.trim();
        if (!title) continue;
        items.push({title, description: row.description?.trim() ?? '',
            maxAssignees: Number.parseInt(row.maxAssignees || '1'), requiredByAll: row.requiredByAll});
    }
    return items;
}

const source: FrontendListCreationSource<NormalizedPackingDuplicateContract> = {
    creationKey: packingKeys.creation, duplicateKey: packingKeys.duplicate, eventPicker: api.eventPicker,
    initialContext: context.bootstrap.packingCreateContext, initialSelectedEvent: context.bootstrap.packingSelectedEvent,
    initialDuplicate: context.bootstrap.packingDuplicate, initialError: context.bootstrap.packingError,
    createEntry: api.createEntry.bind(api), duplicate: api.duplicate.bind(api),

    /**
     * Initialize this collection once from authorized copied items, or one new empty row for standalone creation.
     * Map every copied item through the same local row constructor; an actual empty copy remains
     * an empty collection until the user adds input. The common form chooses when admitted source
     * initialization is allowed and retains root metadata/defaults/File ownership.
     */
    initialize(copy) { rows.value = copy ? copy.items.map(newRow) : [newRow()]; },

    /**
     * Release this feature's local item rows when the common form commits its source/actor reset.
     * Keep the monotonic key allocator independent so a later new row cannot accidentally reuse
     * a retired control lifetime. No saved item is deleted and no command/uncertainty is
     * acknowledged by clearing this unsaved collection alone.
     */
    reset() { rows.value = []; },

    /**
     * Expose the current local item collection to the common form's genuine dirty-input snapshot.
     * Return its existing values rather than another live row store or saved projection.
     * Blank rows remain protected local input even though collection later omits them, and
     * this getter dispatches no read/create or assignment operation.
     */
    draft: () => rows.value,

    /**
     * Select the ordinary Packing detail URL from a confirmed creation result's returned ID.
     * The common destination owner retains actual actor/origin and read-only delivery recovery.
     * This pure mapping neither creates a list nor treats a duplicate source ID or local
     * row UUID as generated application confirmation.
     */
    destination: result => '/packing/' + result.id,

    /**
     * Capture effective Packing items and exact image with the common root values after current creation admission.
     * Return the existing itemsRequired field identity without dispatch when all trimmed titles
     * are empty. Otherwise map retained submitted items to original one-based visible row positions
     * so omitted blanks do not shift diagnostics, then return one scoped operation. Local lexical
     * rows remain unchanged and server authorization is not inferred by the empty-collection guard.
     */
    prepare(values, image) {

        // A confirmed empty collection uses the field error without sending
        // an invalid generated command. This check owns no backend permission.
        const items = collectedItems();
        if (!items.length) return {error: 'packing.itemsRequired'};

        // Omitted blank drafts do not renumber visible rows in error feedback.
        const itemRows = rows.value.flatMap((row, index) => row.title.trim() ? [index + 1] : []);
        return {

        /**
         * Create Packing from this prepared root/item snapshot and exact selected image under command-provided scope.
         * Pass original visible row mapping to the feature's generated-input diagnostic adapter.
         * Return the actual API outcome to shared one-shot creation handling, with no later mutable
         * row collection, assignment copying or automatic replay of unknown delivery.
         */
        operation: scope => api.createPacking({...values, items}, image, scope, itemRows)};
    },
};
</script>

<template>
    <EntityListCreation icon="bi-bag-plus" heading="packing.create" document-title="packing.createDocumentTitle" header-label="packing.headerOptional" not-found="packing.notFound"
        created="packing.created" leave-unknown="packing.leaveUnknown" creation-unknown="packing.creationUnknown" :source="source">
        <template #default="{pending}">
            <div class="mb-3">
                <span class="form-label d-inline-block"
                    ><i class="bi bi-list-ul me-1" aria-hidden="true"></i
                    >{{ messages.t('packing.itemsToPack') }}</span
                >
                <div class="table-responsive">
                    <table class="table table-dark table-striped table-bordered align-middle packing-creation-items">
                        <thead>
                            <tr>
                                <th class="text-center w-25">{{ messages.t('packing.item') }}</th>
                                <th class="text-center w-50">
                                    {{ messages.t('packing.description') }}
                                </th>
                                <th class="text-center w-15">
                                    {{ messages.t('packing.maxNumber') }}
                                </th>
                                <th class="text-center w-10">{{ messages.t('packing.action') }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(row, index) in rows" :key="row.key">
                                <td>
                                    <FormField :id="'packing-row-' + row.key + '-title'" v-model="row.title" :name="null"
                                        :label="messages.t('packing.item') + ' ' + (index + 1)" label-class="visually-hidden" required
                                        :aria-label="messages.t('packing.item') + ' ' + (index + 1)"
                                        :pending="pending" />
                                </td>
                                <td>
                                    <FormField :id="'packing-row-' + row.key + '-description'" v-model="row.description" :name="null"
                                        :label="messages.t('packing.description') + ' ' + (index + 1)" label-class="visually-hidden"
                                        :aria-label="messages.t('packing.description') + ' ' + (index + 1)"
                                        :pending="pending" />
                                </td>
                                <td style="width: 110px">
                                    <FormField :id="'packing-row-' + row.key + '-capacity'" v-model="row.maxAssignees" :name="null"
                                        type="number" lexical-number :min="1" required
                                        :label="messages.t('packing.maxNumber') + ' ' + (index + 1)" label-class="visually-hidden"
                                        :control-data="{'data-hydration-draft': true}"
                                        :aria-label="messages.t('packing.maxNumber') + ' ' + (index + 1)"
                                        :pending="pending" />
                                </td>
                                <td class="text-center">

                                    <!-- Everyone text is descriptive rather than a
                                         second click target. Keep switch/keyboard behavior
                                         and its accessible name without implicit label activation. -->
                                    <div
                                        class="form-check form-switch d-inline-flex align-items-center me-3"
                                        ><input
                                            v-model="row.requiredByAll"
                                            type="checkbox"
                                            :aria-label="messages.t('packing.everyone')"
                                            data-hydration-draft
                                            class="form-check-input"
                                        /><span class="ms-1 small">{{
                                            messages.t('packing.everyone')
                                        }}</span></div
                                    ><ActionButton
                                        class="btn-sm"
                                        variant="outline-danger"
                                        :aria-label="messages.t('packing.removeRow')"
                                        @click="rows.splice(index, 1)"
                                        ><i class="bi bi-x-lg" aria-hidden="true"></i
                                    ></ActionButton>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </template>
        <template #before-submit>
            <ActionButton variant="outline-info" @click="rows.push(newRow())">
                <i class="bi bi-plus-circle me-1" aria-hidden="true"></i>{{ messages.t('packing.addRow') }}
            </ActionButton>
        </template>
    </EntityListCreation>
</template>
