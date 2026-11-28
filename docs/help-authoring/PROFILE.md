# In-app Help authoring and trust profile
<!--
documentation-metadata
audience: Help maintainers; documentation contributors; AI coding agents
owner: application maintainers and documentation maintainers
status: current
last-verified: 2026-10-30
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: existing Help-specific rules relocated from global policy under explicit universal-policy direction; runtime behavior and prior trust/localization decisions unchanged
source-anchors: docs/policies/DOCUMENTATION_POLICY.md; docs/decisions/DEC-004-HELP-MARKDOWN-TRUST-MODEL.md; docs/features/help/HELP_VISUALS.md; src/backend/controller/helpController.ts; scripts/check-help-documentation.mjs; .github/workflows/release.yml; docs/user-guide/
next-review: help-source-trust-or-authoring-contract-change
activation-scope: in-app Help authoring, localization, corpus/asset selection, rendering trust boundaries and reviewed-source changes; excludes unrelated documentation and application work
-->

Apply both global policies first. The maintainer's explicit 2026-10-30 direction relocates narrow rules into
corresponding profiles. This profile owns the existing Help-specific authoring, trust, source and localization
requirements formerly embedded in the global Documentation Policy. Their transfer changes neither application
behavior nor the approved decisions in DEC-004.

Activate this profile only for an actual Help responsibility in the task. Its existence does not make ordinary
documentation work a Help task or grant application-editing authority. Global classification, approval, optional
discovery and advisory-reporting rules continue to apply. A documentation request alone remains documentation-only;
an explicitly authorized Help integration change must identify its actual source/runtime scope before editing.

## User-facing content boundary

For every change, identify the affected end-user, maintainer, operator and AI guidance; update it appropriately or
record a follow-up. Verify exact labels and available actions against rendered views and browser behavior. Help is
task-first: give novices the shortest successful procedure before recovery, privacy, roles and advanced details.
Preserve deliberate feature exceptions rather than infer capabilities from peer modules.

Help prose, captions, alt text and picture pixels in every language explain tasks, observable behavior and exact
visible labels. Do not expose framework/architecture/API details, source paths, storage keys, permission identifiers
or how the application/illustration was generated or verified. Describe access through recognizable roles/actions.
Keep provenance, source references and verification evidence in maintainer records or ignored authoring artifacts.
The hidden metadata comment may contain maintainer anchors and must remain absent from rendered Help. Inspect each
language's text and pictures independently; a translation does not establish the suitability of its original.

## In-app help trust boundary

Help-runtime security tests use synthetic fixtures, never maintained guide text or images. Runtime rejection of
unsafe Help content remains unchanged; documentation reports remain advisory rather than application test gates.

The in-app guides are trusted, application-shipped content. The help controller selects reviewed corpora within the
fixed `docs/user-guide/` tree, and the release workflow packages those files with the application. Surveyor does not
treat this tree as a user-editable knowledge base, upload destination, tenant content store, or remote feed.

Because converted Markdown is inserted into the help view as HTML, changes to the user guides are security-sensitive and
must receive the same review as source changes. Only reviewed content shipped with the matching release may be placed in
that directory. Operators must not overlay it with storage writable by ordinary users, guests, organizers, tenants, or
an untrusted service.

Authors should use Markdown. The required `documentation-metadata` HTML comment is allowed; active raw HTML, scripts,
event-handler attributes, embedded documents, executable forms, active styling, and unsafe URI schemes are not part of
the authoring contract. Generated or AI-assisted content still requires maintainer review before release.

Runtime sanitization is not the controlling boundary while the source remains trusted application content. Any proposal
to load help from uploads, a database, an administrator editor, a tenant-managed directory, a network source, or a plugin
must first reopen [DEC-004](../decisions/DEC-004-HELP-MARKDOWN-TRUST-MODEL.md) and implement an appropriate sanitization and
URI-allowlist strategy before enabling that source.

## Localized Help

Prefer complete reviewed articles, stable anchors, search text, raster images, captions and alt descriptions in the
selected language. If its corpus, article or required figure is missing, select only the complete corresponding
reviewed English article with all of its English assets. Keep the chosen interface language and visibly disclose
the fallback, actual article/contents language and English navigation/search entries. Available translations remain
preferred; missing topics enter results once.

Each article's authored local references stay in its own corpus. An individual image request cannot independently
borrow another language. Unsafe, malformed or unreadable existing translated content fails its normal validation/read
instead of disappearing behind English fallback. Article, navigation and search projections use the same complete
source selection; a complete English replacement must itself satisfy the trusted-content rules.

## In-app help authoring reports and runtime protection

The application renders only the reviewed Markdown files under `docs/user-guide/`, following the trusted-content model recorded in [DEC-004](../decisions/DEC-004-HELP-MARKDOWN-TRUST-MODEL.md):

- The documentation metadata comment is the only raw HTML permitted in an in-app guide, and the renderer removes it before producing HTML.
- Active raw HTML, protocol-relative URLs, control characters, and URI schemes other than HTTP, HTTPS, mailto, and tel are rejected.
- Markdown links to another guide must target a maintained Markdown file directly inside the selected reviewed corpus.
- Images must use non-empty alt text and a reviewed raster file directly inside that corpus's `assets/` directory;
  remote images, data URIs, SVG, and images in subdirectories below `assets/` are not accepted.
- Authored local references remain within their article's corpus. Request input cannot select an arbitrary source root.
- Unreferenced or unsupported help assets are reported for maintainer review.
- `npm run docs:check:help` reports these rules without a database or application server. The normal and strict reports also include this advisory check.
- The release workflow attempts the copy and byte comparison in a separate non-blocking step.

These checks reject content outside the repository’s authoring contract; they are not a general-purpose sanitizer for arbitrary Markdown. Adding an editor, upload, database, tenant, plugin, or remote help source requires reopening DEC-004 and defining sanitization, URI allowlisting, provenance, and review before that source is enabled.

Maintained interface maps follow the ownership and accessibility rules in [In-App Help Visuals](../features/help/HELP_VISUALS.md).
