<script setup lang="ts">

/**
 * Connects Drivers create/duplicate admission and generated transport to the shared list-creation form.
 * Use the bootstrap's create context, selected Event and copied metadata/defaults as the feature's
 * initial sources, then let the shared owner recheck current admission before collecting a live draft.
 * The adapter supplies canonical keys, Event search, scoped create and resulting detail URL; duplicate
 * Drivers forms do not copy rides or profile offers. Selected image bytes and command uncertainty
 * remain with the existing form/creation owners, and the rendered empty table contains no offer controls.
 */




import type {NormalizedDriversDuplicateContract} from '../../../types/shared/ApiSchemas';
import type {FrontendListCreationSource} from '../../../types/browser/FrontendListTypes';
import {useFrontend} from '../../app/context';
import {driversKeys} from '../../app/queries/queryKeys';
import {useDriversApi} from './api';
import EntityListCreation from '../../components/entity/EntityListCreation.vue';

// Drivers adopts the matching root create/duplicate form and generated transport.
// Duplication copies metadata/defaults only; every ride remains a separate
// offer by its own active profile on the resulting detail page.
const context = useFrontend();
const api = useDriversApi(context);
const source: FrontendListCreationSource<NormalizedDriversDuplicateContract> = {
    creationKey: driversKeys.creation, duplicateKey: driversKeys.duplicate, eventPicker: api.eventPicker,
    initialContext: context.bootstrap.driversCreateContext, initialSelectedEvent: context.bootstrap.driversSelectedEvent,
    initialDuplicate: context.bootstrap.driversDuplicate,
    createEntry: api.createEntry.bind(api), duplicate: api.duplicate.bind(api),

    /**
     * Map a confirmed Drivers creation result to that resource's ordinary detail URL.
     * Use only its returned ID; the common creation/delivery owner captures actor/origin and safely
     * delivers the destination. This pure selector issues no request and cannot infer creation
     * confirmation from a draft, copied source or retained list read.
     */
    destination: result => '/drivers/' + result.id,

    /**
     * Capture the shared form's collected neutral creation values and optional image as one scoped Drivers operation.
     * Return that operation without dispatching yet so the existing creation command owns actor capture,
     * one-shot delivery and uncertainty. The feature API supplies actual generated validation/payload
     * construction, while the form retains selected bytes and draft reset/review semantics.
     */
    prepare: (values, image) => ({

    /**
     * Create Drivers from the captured values/image under the command-provided request scope.
     * Return the actual generated API result or failure to the existing one-shot command classifier.
     * No ride offers are synthesized and no second navigation/refresh owner is opened here;
     * confirmed result delivery remains with the shared creation workflow.
     */
    operation: scope => api.createDrivers(values, image, scope)}),
};
</script>

<template>
    <EntityListCreation icon="bi-car-front" heading="drivers.create" document-title="drivers.createDocumentTitle" header-label="drivers.headerOptional" not-found="drivers.notFound"
        created="drivers.created" leave-unknown="drivers.leaveUnknown" creation-unknown="drivers.creationUnknown" :source="source">

        <!-- The form renders its empty table without ride-creation controls. -->
        <div class="mb-3"><table class="table table-dark"><tbody></tbody></table></div>
    </EntityListCreation>
</template>
