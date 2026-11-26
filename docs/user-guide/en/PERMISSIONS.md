# Permissions and Sharing
<!--
documentation-metadata
audience: organizers; people who share Events, Activity plans, Packing lists or Drivers lists
owner: permission-system maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: Shared Access and creation controls, current permission behavior, and restored Help fragments reviewed against release source.
source-anchors: src/frontend/components/entity/PermissionCreationEditor.vue; src/frontend/components/entity/PermissionAccessEditor.vue; src/frontend/components/entity/EntitySettingsDialog.vue; src/frontend/components/entity/usePreparedAccessSettings.ts; src/backend/modules/permissions/catalogue/catalogue.ts; src/backend/modules/permissions/delivery/access.ts; src/backend/modules/invoice/authority.ts; src/common/locales/en.json; src/backend/controller/helpController.ts
heading-anchors: 1:permissions-and-sharing; 2:open-the-permission-controls; 3:while-creating-an-item; 3:after-creation; 2:configure-group-permissions; 2:add-or-change-a-named-administrator; 2:who-receives-each-grant; 2:four-rules-to-remember; 3:example-of-cumulative-grants; 2:choose-a-common-setup; 2:sharing-recipes; 3:normal-open-collaboration; 3:full-account-profiles-only; 3:registered-event-participants-only; 3:read-only-participation; 3:let-participants-add-entries-without-managing-everybody; 3:delegate-a-limited-organizer; 3:delegate-property-or-event-link-editing; 3:delegate-complete-control; 2:permission-label-reference; 2:preset-reference; 3:initial-selections; 2:parent-and-child-permissions; 2:page-access-is-not-the-same-as-an-action-permission; 2:troubleshooting; 3:a-permission-remains-after-i-cleared-it; 3:permissions-that-seem-to-remain-enabled; 3:a-full-account-user-receives-a-guest-permission; 3:a-participant-cannot-use-an-action-on-a-linked-list-or-plan; 3:an-event-organizer-cannot-open-the-administration-dashboard; 3:an-administrator-appears-but-cannot-do-anything; 3:i-cannot-find-a-guest-in-add-administrator
next-review: permission-or-entity-settings-behavior-change
-->

Use **Access** to decide who can open an Event, Activity plan, Packing list, or Drivers list and what they can do there.

> **Surveys have their own access and participation rules.** See [Surveys](SURVEYS.md) for invitations, guest entry, and voting.

## Open Access

Activity plans, Packing lists, and Drivers lists show their own permissions and the shared permissions they use. After creation, these editors show settings you can inspect without changing as values. Events keep their full permission list and existing controls.

### While creating or duplicating

1. Expand **Access** in the form. Choose an audience from the **Access** list.
2. Open **Use** to set what that audience can do. For each permission you want to change, choose **Allowed**, **Deny**, or **Inherit**.
3. Submit the creation or duplication form to save the new resource and its permissions together. Closing **Access** keeps your draft. For a duplicate, review the starting settings for the new resource before sharing it.

Use **Search profiles**, **Select a profile**, and **Add person** to include someone from a full account. You can also use **Create group**, enter a **Name**, and use **Add member** to prepare a group before creating the resource.

### After creation

1. Open the resource and select **Entity settings** → **Access**.
2. Choose an audience, person, or group from the **Access** list. Edit the available **Local setting** values.
3. Select **Review changes**, check the effects, then select **Save**. If the settings changed since you opened the form, resolve the conflict and review your changes again.

You need permission to open the resource before you can manage its Access settings.

## Change an audience setting

Choose one audience in **Access**, then select a value for the permission under the relevant heading, usually **Use**.

| Choice | What the selected policy says |
|---|---|
| **Allowed** | It gives the permission. |
| **Deny** | It explicitly refuses the permission. |
| **Inherit** | It leaves the decision to other applicable policies. |

The **Local setting** belongs to the policy you selected. **Your effective permission** tells you the result for your active profile after all applicable settings are considered. It may differ from the setting you are editing.

Switching policies keeps unsaved changes. **Review changes** shows the effects of the current draft before you save. Changing an audience setting leaves saved registrations, assignments, and invoices in place.

Use **Permission task** to prepare a set of action permissions for a specific task, or **Bulk change** to stage one setting for the editable permissions in the section you choose. Check the preview before applying it to the draft, then review and save the draft as usual.

## Give a person or a group specific permissions

Select **Add person**, type under **Search profiles**, choose the intended profile under **Select a profile**, then select **Add person** below the results. Edit the person’s settings, select **Review changes**, and then **Save**. For an existing person, choose their name in **Access**. **Effective permissions for this profile** shows the results you are allowed to inspect.

To share the same settings with several people, use **Create group** and **Add member**. Give the group a name and set its permissions before reviewing and saving. Use **Remove person** to remove that person’s local settings, or **Remove member** to take someone out of a group. Review the effects because other policies may still apply.

## Which policy applies?

| Policy in **Access** | Who it applies to |
|---|---|
| **Everyone** | Everyone who visits, including people without a profile. |
| **People with a profile** | People using a guest profile or a profile associated with a full account. |
| **Guests** | People using a guest profile. |
| **People with an account** | People using a profile associated with a full account. |
| **Participants** | Profiles with the applicable event registration. For a linked plan or list, this can depend on the linked event. |
| A named person or group | The selected profile or the actual members of the group. |

The active profile matters. Even within the same account, another profile may have different rights as owner, group member, or registered participant.

## How the effective result is decided

1. A more specific explicit setting generally takes precedence over a broader one. A setting for a named profile can override an audience setting.
2. If two applicable groups on the same resource disagree, **Deny** wins at that level. Linked resources can also receive settings from the event.
3. **Inherit** leaves other sources in effect. If no applicable setting allows the permission, it is unavailable. Choosing **Inherit** after a **Deny** can restore access from another source.
4. The resource owner keeps protected access. Sharing permissions leaves ownership with that profile.

### Example of a more specific choice

You allow the people with profiles to open a Packing list. You then set **Read resource** under **Use** to **Deny** for Alex’s profile. Alex cannot open it with that profile. If **Everyone** also has **Read resource**, however, the anonymous page remains public. To restrict anonymous access, change the **Everyone** setting.

## Choose a sharing goal

| Goal | Start here |
|---|---|
| Let visitors open a public page | [Open collaboration](#normal-open-collaboration) |
| Require a profile from a full account | [Full-account profiles only](#full-account-profiles-only) |
| Keep a linked tool for registered event participants | [Registered event participants](#registered-event-participants-only) |
| Let someone help with a specific task | [Delegate a limited organizer](#delegate-a-limited-organizer) |

## Sharing recipes

### Open collaboration

In **Everyone**, open **Use** and set **Read resource** to **Allowed** if you want an anonymous visitor to open the page. Set the actions that require a profile in the intended audience and check the result with a visitor who does not own the resource.

### Full-account profiles only

Set **Read resource** under **Use** to **Allowed** for **People with an account**. Choose **Deny** for **Everyone** to close anonymous access and for **Guests** to close guest access at the audience level. Then check any more specific settings or inherited permissions that could still let a guest open the page. Test while signed out, with a guest profile, and with a profile from a full account.

### Registered event participants

Link the plan or list to the event, then set **Read resource** under **Use** to **Allowed** for **Participants**. Check broader audiences for unwanted **Allowed** settings and check whether another policy allows other people to open it. Test with a registered profile and a profile that is not registered for that event.

### Read-only participation

Allow **Read resource** for the intended audience and check any separate information permissions you want to share. Review permissions to contribute, add, edit, or remove items for the same recipients. Existing settings for a person or a group may still permit those actions.

### Let participants add entries

In a tool that shows **Add items**, allow **Read resource** and **Add items** under **Use** for the intended audience. Grant editing or coordination separately when needed. Adding an item requires using a profile.

### Delegate a limited organizer

Give the person **Read resource** and only the actions or information needed for their work. For example, **Manage other people's assignments** is the coordination permission used by the Event administration dashboard. Participant, attendance, contact, and dietary information each have their own permissions. **Configure Event** can also allow access to organizer Finance for that event. See [Invoice Pools](INVOICE_POOLS.md) before sharing that responsibility.

### Delegate editing or event linking

For title changes, grant **Edit resource title** and **Read resource** under **Use**. Changing the general description also requires the separate permission to read that description.

For linking, use **Read Event connections** and **Manage Event connections**. The resource and event have their own checks for the proposed change. Open **Linked event**, choose the event, select **Review access changes**, and finish with **Save event link**. See [Choose an event](EVENTS.md#choose-an-event) for the selection controls.

### Delegate several responsibilities safely

Start with the person’s tasks. Grant **Use** for those tasks, then add management responsibilities only where the person needs to change someone else’s access. The resource owner retains protected access, including owner-only actions.

## Use, Share, Appoint, and Pass

| Heading | What the permission enables |
|---|---|
| **Use** | Perform the action or read the information if its other requirements are met. |
| **Share** | Change someone else’s **Use** for the same permission. |
| **Appoint** | Change someone else’s **Share** for that permission. |
| **Pass** | Change someone else’s **Appoint** and, where permitted, give them **Pass**. |

To change a setting for others, a person who is not the owner needs their own current **Use** and the corresponding management responsibility. Giving someone a setting for one permission leaves all other permissions separate.

## Starting settings

### Initial selections

New resources show the applicable starting values in **Access**. If a choice shows **No starting value**, you can set it yourself. **Inherit** is an explicit choice to leave that setting to other applicable policies. Review these choices on a duplicate because it starts with the settings for a new resource.

## Permissions from a linked event

An Activity plan, Packing list, or Drivers list can receive selected permissions from its current event. Open **Permissions inherited from the selected event** to see the available choices. Some connection permissions follow the event automatically when the active profile has them there. Event settings, the resource’s own settings, and actual event registration can all affect the result.

Changing or removing a link can change who has access through that event. Review the effects before confirming. Opening the event or inspecting the connection leaves ordinary access to the linked resource subject to its own **Read resource** result.

## Opening a page and taking an action

**Read resource** opens the page. Many actions also require a separate permission, a profile, or a relationship such as a registration or assignment. Descriptions, participant information, and export contents have separate checks. If a signed-out visitor cannot open the page, they may be offered sign-in or guest entry. Their active profile still needs the applicable permissions afterward.

Someone can be allowed to archive a resource without being able to restore an event that archives it. **Hide for me** and **Show for me** affect only your own Overview. See [Your Overview](DASHBOARD.md#hide-or-show-an-item-only-for-yourself).

## Troubleshooting

### Access remains after I chose Inherit

**Inherit** removes the selected policy’s explicit decision. Another applicable audience, group, personal setting, or inherited event setting can still allow access. Use the effective result to check what is still allowed.

### Find the source of access that remains

Check the active profile first. In **Access**, compare the **Local setting** with **Your effective permission**. For a named person, use **Effective permissions for this profile** when it is available. Check the audiences, groups, and linked event that apply to that person. If anonymous access is the concern, check **Everyone** and test the link in a signed-out browser.

### A full-account profile seems to have a guest permission

**Guests** applies to guest profiles. Check **People with a profile** and **Everyone**, which also apply to profiles from full accounts, then check any more specific settings.

### A participant cannot use an action on a linked list or plan

Check the active profile’s registration for the linked event. Check **Read resource** and the relevant action on the plan or list. If you are relying on inheritance, check the choices for the current link and any more specific settings.

### An organizer cannot open the Event administration dashboard

Check **Read resource** and **Manage other people's assignments** under **Use**. Sharing access or allowing an event property edit leaves dashboard entry subject to its own permission.

### A person appears in Access but cannot perform the task

Selecting a person or adding a group member is separate from setting permissions. Check the action’s effective permission, the required page or information access, and any separate profile or relationship requirement.

### I cannot find a guest in profile search

**Search profiles** finds profiles connected to full accounts. You can manage an existing guest policy when the guest already appears in **Access** and you have permission to edit it. For a general guest audience use **Guests**. If the **Permission links** section is available, you can offer specific permissions that a recipient can review and explicitly accept using their intended profile.

---

**Related guides**

- [Getting Started](GETTING_STARTED.md)
- [Your Overview](DASHBOARD.md)
- [Events](EVENTS.md)
- [Activity Plans](ACTIVITY_PLANS.md)
- [Packing Lists](PACKING_LISTS.md)
- [Drivers Lists](DRIVERS_LISTS.md)
- [Surveys](SURVEYS.md)
