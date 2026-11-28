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

Events, Activity plans, Packing lists, and Drivers lists use the same task and action picker in **Access**. Which actions appear depends on the tool. You can also see saved choices that you cannot change.

### While creating or duplicating

1. Expand **Access** in the form and choose who the setting is for.
2. Choose a task, such as **Open and see** or **Take part**, then pick the action. For example, choose **Open this page** to set who can open it. Answer **Can they do this themselves?** for that action.
3. Submit the creation or duplication form to save the new resource and its permissions together. Closing **Access** keeps your draft. For a duplicate, review the starting settings for the new resource before sharing it.

Use **Find a person**, **Choose a person**, and **Add person** to include someone with an account. To prepare a group before creating the page, use **Create group**, enter a **Name**, and use **Add member**.

### After creation

1. Open the resource and select **Entity settings**. If the dialog shows several sections, choose **Access**.
2. Open **Audiences**, **Groups**, or **People** and choose who the setting is for. Choose a task and select the specific action you want to change.
3. Select **Review changes** at the bottom of Settings, check the effects, then select **Save**. Use **Back to changes** to return to your draft. If the settings changed since you opened the form, resolve the conflict and review your changes again.

You need permission to open the resource before you can manage its Access settings.

## Change an audience setting

Open **Audiences** and choose who you want to reach. Choose a task and pick an action. Under **Can they do this themselves?**, set what those people can do. To give them a say in someone else’s access, open **Let them change other people’s access to this** for the same action.

| Choice | What the selected policy says |
|---|---|
| **Allowed** | It gives the permission. |
| **Deny** | It explicitly refuses the permission. |
| **No choice here** | It leaves the decision to other applicable settings. |

Open **Settings saved here** to see every saved Allow or Deny for the selected audience, group, or person. Other settings can affect an individual’s access. **Check my own access** shows the current results for your active profile together, with the source where available.

Switching policies keeps unsaved changes. Open **Draft changes** and use the recipient or action button to return to its settings. Changing an audience setting leaves saved registrations, assignments, and invoices in place.

Open **Change several settings together**. Use **Edit specific choices together** to change individual rows in the table. To give all editable rows for the selected ability or responsibility the same value, choose a setting under **Set all editable choices below to** and select **Set all below**. View-only rows keep their values. **Choose a common setup** previews a fixed set before you apply it. Review and save when your draft is ready.

## Give a person or a group specific permissions

Open **People** and use **Find someone with settings here** to find someone who already has settings. To add someone, select **Add person**, type under **Find a person**, and choose the matching result. Check the name and username. If the results look the same, use the ID shown next to the name to tell them apart. Choose what the person can do, select **Review changes**, then select **Save**. **Check what this person can do** checks their saved access and shows the results together. Select the button again to collapse the result.

Open **Groups** to choose a group and see its policy and member count. Select **Edit group** to open the roster if you have permission to manage the group. Use **Add member** and select the intended profile from the search results, or use **Remove member** to take someone out. To start a new group, select **Create group**, enter a **Name**, then add members and set permissions. Review and save the changes. To remove an individual policy, open **People** and use **Remove person**. Other policies can still grant access.

To share an offer the recipient can accept, open **Permission links** and select **Create link**. Choose an action and check what the recipient should be able to do with it, then select **Add permission**. Added choices stay in the draft as you switch actions. Set the use limit and expiry as needed, then select **Create link**. Use **Discard draft** to clear your pending offer. Use **Copy link** on the saved offer. The recipient reviews the offer and confirms with their chosen profile. To stop new claims, select **Edit link settings**, choose **Discontinue link**, then confirm. Permissions already accepted remain in place.

## Which policy applies?

| Policy in **Access** | Who it applies to |
|---|---|
| **Everyone** | Everyone who visits, whether or not they have signed in. |
| **Anyone signed in** | Everyone who signs in as a guest or with an account. |
| **Signed in as a guest** | People who sign in as guests. |
| **Signed in with an account** | People who use an account to sign in. |
| **Registered participants** | People registered for the event. For a linked plan or list, the linked event can determine who qualifies. |
| A named person or group | The selected profile or the actual members of the group. |

The active profile matters. Even within the same account, another profile may have different rights as owner, group member, or registered participant.

## How the effective result is decided

1. A more specific explicit setting generally takes precedence over a broader one. **Everyone** is the broadest choice. **Anyone signed in** is next. Guest and account sign-ins are two choices at the same level. **Registered participants** is more specific still. A matching group or personal choice can take priority.
2. If two applicable groups on the same resource disagree, **Deny** wins at that level. Linked resources can also receive settings from the event.
3. **No choice here** leaves other settings in effect. Access is unavailable if none allows it. Removing a **Deny** can restore access given somewhere else.
4. The resource owner keeps protected access. Sharing permissions leaves ownership with that profile.

### Example of a more specific choice

You let **Anyone signed in** open a Packing list. You then choose **Deny** for Alex under **Open this page**. Alex cannot open the list while using that profile. If **Everyone** can open the page, it stays public for signed-out visitors. To restrict public access, change the **Everyone** setting.

## Choose a sharing goal

| Goal | Start here |
|---|---|
| Let visitors open a public page | [Open collaboration](#normal-open-collaboration) |
| Require a profile from a full account | [Full-account profiles only](#full-account-profiles-only) |
| Keep a linked tool for registered event participants | [Registered event participants](#registered-event-participants-only) |
| Let someone help with a specific task | [Delegate a limited organizer](#delegate-a-limited-organizer) |

## Sharing recipes

### Open collaboration

Choose **Open and see**, then allow **Open this page** for **Everyone** if you want signed-out visitors to open the page. Set the actions that require a sign-in for the intended audience and check the result with a visitor who does not own the resource.

### Full-account profiles only

Allow **Open this page** for **Signed in with an account**. Choose **Deny** for **Everyone** to close public access and for **Signed in as a guest** to close guest access at the audience level. Then check any more specific settings or inherited permissions that could still let a guest open the page. Test while signed out, as a guest, and with an account.

### Registered event participants

Link the plan or list to the event, then allow **Open this page** for **Registered participants**. Check broader audiences and any settings that could let others open it. Test with someone registered for the event and someone who has not registered.

### Read-only participation

Allow **Open this page** for the intended audience and check which separate information you want people to see. Review what those people can add, edit, or remove. Existing settings for a person or group may still allow those actions.

### Let participants add entries

Allow **Open this page**, then choose **Take part** and allow **Add items** if offered by the tool. Allow editing or coordination separately when needed. People must sign in to add items.

### Delegate a limited organizer

Allow the person to **Open this page** and choose the actions and information they need. For example, **Manage other people's assignments** is the coordination permission used by the Event administration dashboard. Participant, attendance, contact, and dietary information each have their own permissions. **Configure Event** can also allow access to organizer Finance for that event. See [Invoice Pools](INVOICE_POOLS.md) before sharing that responsibility.

### Delegate editing or event linking

For title changes, allow **Open this page**, then choose **Change settings** and **Change the title**. To change the description, a person also needs to be able to see it.

For linking, use **Read Event connections** and **Manage Event connections**. The resource and event have their own checks for the proposed change. Open **Linked event**, choose the event, select **Review access changes**, and finish with **Save event link**. See [Choose an event](EVENTS.md#choose-an-event) for the selection controls.

### Delegate several responsibilities safely

Start with what the person needs to do themselves. For each action they need to manage for others, open **Let them change other people’s access to this** and choose which decisions they can make. The owner keeps protected access, including owner-only actions.

## Use, Share, Appoint, and Pass

| Choice in Access | What Allow enables |
|---|---|
| **Can they do this themselves?** | Do the chosen action or see the information when its other requirements are met. This is **Use**. |
| **Can they give this ability to other people?** | Allow or block someone else from doing it. This is **Share**. |
| **Can they choose who gets to give this ability?** | Pick which people may allow or block others from doing it. This is **Appoint**. |
| **Can they choose who appoints those decision-makers?** | Pick who appoints decision-makers, and be able to pass that same power along. This is **Pass**. |

People who change access on the owner’s behalf need to be able to do the action themselves and be allowed to make that kind of decision. The choice applies to the particular action you selected.

## Starting settings

### Initial selections

New resources show the applicable starting values in **Access**. If a choice shows **No starting value**, you can set it yourself. **Inherit** is an explicit choice to leave that setting to other applicable policies. Review these choices on a duplicate because it starts with the settings for a new resource.

## Permissions from a linked event

An Activity plan, Packing list, or Drivers list can receive selected permissions from its linked event. In **Access**, open **From a linked event** and choose an action. Set what can carry over, review the changes, then save. Some connection permissions follow the event automatically. Event registration and other access settings can still affect what a person can do.

Changing or removing a link can change who has access through that event. Review the effects before confirming. Opening the event or inspecting the connection leaves ordinary access to the linked resource subject to its own **Read resource** result.

## Opening a page and taking an action

**Read resource** opens the page. Many actions also require a separate permission, a profile, or a relationship such as a registration or assignment. Descriptions, participant information, and export contents have separate checks. If a signed-out visitor cannot open the page, they may be offered sign-in or guest entry. Their active profile still needs the applicable permissions afterward.

Someone can be allowed to archive a resource without being able to restore an event that archives it. **Hide for me** and **Show for me** affect only your own Overview. See [Your Overview](DASHBOARD.md#hide-or-show-an-item-only-for-yourself).

## Troubleshooting

### Access remains after I chose Inherit

**No choice here** clears that one setting. An audience, group, personal setting, or inherited Event choice can still allow access. Check the saved result to see what is allowed.

### Find the source of access that remains

Check which profile you are using first. In **Access**, compare the choice under the action with the saved result under **Check my own access**. To inspect someone else’s saved access, choose them under **People** and use **Check what this person can do** when available. Check their audiences, groups, and linked event. For public access, check **Everyone** and test the link in a signed-out browser.

### A full-account profile seems to have a guest permission

**Signed in as a guest** applies to people signed in as guests. Check **Anyone signed in** and **Everyone**, which also apply to people with accounts, then check any more specific settings.

### A participant cannot use an action on a linked list or plan

Check the active profile’s registration for the linked event. Check **Open this page** and the relevant action on the plan or list. If you are relying on inheritance, check the choices for the current link and any more specific settings.

### An organizer cannot open the Event administration dashboard

Check **Open this page**. Under **Organize the work**, check **Manage other people's assignments**. Giving access or allowing changes to Event details leaves the dashboard subject to its own check.

### A person appears in Access but cannot perform the task

Selecting a person or adding a group member is separate from setting permissions. Check the action’s effective permission, the required page or information access, and any separate profile or relationship requirement.

### I cannot find a guest in profile search

**Find a person** searches people with accounts. You can change a guest’s settings under **People** when the guest already appears there and you have permission to edit. For guests in general, choose **Signed in as a guest** under **Audiences**. With **Permission links**, you can offer access for someone to review and accept.

---

**Related guides**

- [Getting Started](GETTING_STARTED.md)
- [Your Overview](DASHBOARD.md)
- [Events](EVENTS.md)
- [Activity Plans](ACTIVITY_PLANS.md)
- [Packing Lists](PACKING_LISTS.md)
- [Drivers Lists](DRIVERS_LISTS.md)
- [Surveys](SURVEYS.md)
