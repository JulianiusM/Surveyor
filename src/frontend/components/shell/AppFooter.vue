<script setup lang="ts">

/**
 * Renders the application's release attribution and legal destinations from the admitted Session shell.
 * The shared message binding localizes visible labels, while shell fields supply version, imprint and privacy
 * URLs alongside the fixed project/license links. Both legal labels remain visible. A label with no configured
 * destination is plain text rather than a link. The footer uses the existing shell projection without an extra read.
 */



import {useFrontend} from '../../app/context';
const {messages, session} = useFrontend();
</script>

<template>
    <footer class="bg-dark text-white text-center py-2 mt-auto">
        <small>

            <!-- The icon's mx-1 owns its spacing. Keep
                 surrounding text adjacent and retain native nonbreaking bullet gaps. -->
            {{ messages.t('footer.poweredBy') }}<a class="text-white text-decoration-none" href="https://github.com/JulianiusM/Surveyor">
                <i class="bi bi-github mx-1" aria-hidden="true"></i>{{ messages.t('footer.versionLabel', {version: session?.shell.version ?? ''}) }}
            </a><span> •&nbsp;</span><a class="text-white text-decoration-none" href="https://www.apache.org/licenses/LICENSE-2.0">{{ messages.t('footer.license') }}</a
            ><span> •&nbsp;</span><a v-if="session?.shell.imprintUrl.trim()" class="text-white text-decoration-none"
                :href="session.shell.imprintUrl">{{ messages.t('footer.imprint') }}</a
            ><span v-else>{{ messages.t('footer.imprint') }}</span><span> •&nbsp;</span><a v-if="session?.shell.privacyPolicyUrl.trim()"
                class="text-white text-decoration-none" :href="session.shell.privacyPolicyUrl">{{ messages.t('footer.privacy') }}</a
            ><span v-else>{{ messages.t('footer.privacy') }}</span>
        </small>
    </footer>
</template>
