<script setup lang="ts">

/**
 * Renders admitted permission definitions as grouped native mask checkboxes with preset/all/none actions.
 * The parent supplies the current numeric mask, definition bits, presets, stable ID prefix and disabled/
 * hydration policy; emitted replacement masks return to that same draft owner. Grouping preserves the
 * established category order and localizes labels through the common permission-label adapter. This
 * renderer changes no effective grants, saves no permission record and treats visible definitions as
 * presentation input rather than authority to execute a command.
 */



import type {PermissionDefinitionContract} from '../../../types/shared/ApiSchemas';
import type {MessageKey} from '../../../types/shared/LocalizationTypes';
import type {PermissionFieldsProps, PermissionFieldsEmits, PermissionFieldsPermissionGroupsCategoryPermissions} from '../../../types/browser/FrontendEntityTypes';

import {computed} from 'vue';
import {permissionLabel} from '../../../common/localization/permissionLabels';
import {useFrontend} from '../../app/context';
import ActionButton from '../feedback/ActionButton.vue';

const props = defineProps<PermissionFieldsProps>();
const emit = defineEmits<PermissionFieldsEmits>();
const {messages} = useFrontend();
const categories = ['ACCESS', 'EDIT', 'ITEM', 'MANAGE', 'DATA', 'OTHER'];
const groups = computed(permissionGroups);

/**
 * Group the supplied server-projected definitions in ACCESS/EDIT/ITEM/MANAGE/DATA/OTHER display order.
 * Initialize every category, classify by key prefix with unknown prefixes in OTHER, then omit empty groups
 * while preserving permission order within each group. Return presentation rows only; no bit, model mask
 * or grant is normalized or created by grouping and the definitions remain parent-owned.
 */
function permissionGroups() {

    // Seed every category so incoming definition order cannot reorder the established group headings.
    const grouped = new Map<string, PermissionDefinitionContract[]>();
    for (const category of categories) grouped.set(category, []);

    // Unknown future prefixes remain visible in Other without changing their actual key or bit.
    for (const permission of props.permissions) {
        const prefix = permission.key.split('_')[0]!;
        const category = categories.includes(prefix) ? prefix : 'OTHER';
        grouped.get(category)!.push(permission);
    }

    // Omit empty headings while retaining the insertion order and each group's original definition order.
    const result: PermissionFieldsPermissionGroupsCategoryPermissions[] = [];
    for (const [category, permissions] of grouped) {
        if (permissions.length) result.push({category, permissions});
    }
    return result;
}

/**
 * Resolve a permission or preset key through the shared permissionLabel owner and current translator.
 * Return its current localized display text without inventing another catalog mapping or altering the
 * permission definition. The key describes a rendered label, not proof that the current actor possesses
 * its bit or may save the edited mask.
 */
function label(key: string): string {
    return permissionLabel(key, messages.value.t);
}

/**
 * Emit a replacement mask after the native checkbox event sets or clears the supplied permission bit.
 * Read checked from this component's actual input and combine it with the current parent mask, preserving
 * all other bits; do not mutate props or persist permissions here. The disabled fieldset owns normal UI
 * interaction blocking, while actual save admission and allowed mask validation remain server-owned.
 */
function toggle(bit: number, event: Event): void {
    emit(
        'update:modelValue',
        (event.target as HTMLInputElement).checked ? props.modelValue | bit : props.modelValue & ~bit,
    );
}
</script>

<template>
    <fieldset :disabled="disabled">
        <div class="d-flex flex-wrap gap-2 justify-content-between align-items-start mb-3">
            <details v-if="presets.length">
                <summary class="small">{{ messages.t('permissions.presets') }}</summary>
                <div
                    class="d-flex flex-wrap gap-1 mt-2"
                    role="group"
                    :aria-label="messages.t('permissions.presets')"
                >
                    <ActionButton
                        v-for="preset in presets"
                        :key="preset.key"
                        type="button"
                        class="btn-sm"
                        variant="outline-light"
                        :disabled="disabled"
                        @click="emit('update:modelValue', preset.mask)"
                    >
                        {{ label(preset.key) }}
                    </ActionButton>
                </div>
            </details>
            <div
                class="btn-group btn-group-sm"
                role="group"
                :aria-label="messages.t('permissions.selectPermissions')"
            >
                <ActionButton
                    type="button"
                    variant="outline-light"
                    :disabled="disabled"
                    :title="messages.t('permissions.selectAll')"
                    @click="
                        emit(
                            'update:modelValue',
                            permissions.reduce((mask, permission) => mask | permission.bit, 0),
                        )
                    "
                >
                    {{ messages.t('common.all') }}
                </ActionButton>
                <ActionButton
                    type="button"
                    variant="outline-light"
                    :disabled="disabled"
                    :title="messages.t('permissions.clearAll')"
                    @click="emit('update:modelValue', 0)"
                >
                    {{ messages.t('common.none') }}
                </ActionButton>
            </div>
        </div>
        <fieldset v-for="group in groups" :key="group.category" class="mb-3">
            <legend class="small fw-semibold text-secondary mb-1">
                {{ messages.t(`permissionGroups.${group.category}` as MessageKey) }}
            </legend>
            <div class="row row-cols-1 row-cols-sm-2 g-1">
                <div v-for="permission in group.permissions" :key="permission.key" class="col">
                    <div class="form-check">
                        <input
                            :id="`${prefix}-${permission.key}`"
                            class="form-check-input bg-dark border-secondary"
                            type="checkbox"
                            :data-hydration-draft="hydrationDraft ? '' : undefined"
                            :checked="!!(modelValue & permission.bit)"
                            @change="toggle(permission.bit, $event)"
                        />
                        <label class="form-check-label text-light" :for="`${prefix}-${permission.key}`">{{
                            label(permission.key)
                        }}</label>
                    </div>
                </div>
            </div>
        </fieldset>
    </fieldset>
</template>
