# Packing Lists
<!--
documentation-metadata
audience: packing-list participants; packing-list organizers
owner: packing-list feature maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: canonical Access, page admission, protected information and feature-specific actions checked against current source and locale labels
source-anchors: src/frontend/features/packing/PackingPage.vue; src/frontend/features/packing/packed.ts; src/common/locales/en.json; tests/frontend/frontend-editor.spec.ts; src/backend/controller/packingController.ts; docs/user-guide/en/assets/packing-shared-vs-local.png; src/frontend/features/packing/; src/frontend/components/entity/EntitySettingsDialog.vue; src/common/locales/; src/frontend/components/entity/PermissionCreationEditor.vue; src/frontend/; src/backend/controller/helpController.ts; src/backend/modules/lists/reading.ts; src/backend/modules/lists/management/actions.ts; src/frontend/features/packing/PackingPage.vue
next-review: packing-visible-UI-or-behavior-change
-->

Packing lists help a group divide shared equipment and remember personal essentials. A participant can volunteer for ordinary items, while an organizer can mark an item as something **Everyone** should bring.

> **Important: shared assignments and `Packed?` are different.** Names you may read, assignment counts, item details, and the **Everyone** setting are shared with the group. A **Packed?** check mark is visible only in the browser where you checked it. It does not belong to the active Surveyor profile or carry over to another browser or device.

![Packing-list example showing the browser-only Packed checkbox and a shared assignment. Counts are visible. Other names require participant access.](assets/packing-shared-vs-local.png)

*The left-side check mark is your personal reminder in this browser. Assignee names and assignment counts are visible to the group. Checking **Packed?** does not take responsibility for an item.*

[View the packing-state image at full size](/help/assets/packing-shared-vs-local.png).

## Choose your task

- [Take an item or remove yourself](#take-an-item)
- [Use the personal Packed checklist](#use-packed-as-your-personal-checklist)
- [Understand Everyone items](#understand-everyone-items)
- [Open a list as a guest](#open-a-list-as-a-guest)
- [Create a packing list](#create-a-packing-list)
- [Add, edit, reorder, or delete items](#manage-list-content)
- [Link a list to an event](#link-a-packing-list-to-an-event)
- [Configure permissions and delegated organizers](#configure-sharing-and-permissions)
- [Duplicate or delete a list](#duplicate-or-delete-a-packing-list)
- [Troubleshoot a packing list](#troubleshooting)

## Understand the three kinds of state

| State | Who sees it | When you return |
|---|---|---|
| Item title, description, maximum assignees, order, and **Everyone** setting | Everyone admitted to the list | Available when you reopen the list, including on another device. |
| **Assigned / Max** and who selected **Take** | Everyone sees the total. You can see your own assignment. Other names require permission to read participants. | Your assignment stays with your Surveyor profile, including on another device. |
| **Packed?** check mark and green row highlight | Only that browser for that list item | Available in the same browser unless its site data is cleared. |

Use assignments to coordinate responsibility. Use **Packed?** only as a personal reminder on the browser you will take with you.

## Open and read a packing list

Open the link supplied by the organizer, select the list from an event, or open it from [Your overview](DASHBOARD.md).

- A public list opens directly. If you are signed out and the list is private, sign in or choose the guest option when offered.
- For an event-linked list, your registration can make a participant policy apply. You also need permission to open the list.

Check the active profile in the user menu before taking an item. Assignments belong to that profile, not to the full account as a whole.

### Read the summary counters

The top of the list shows:

- **Participants** — distinct profiles assigned to at least one ordinary item. A person assigned to several items is counted once. **Everyone** items do not add people to this counter.
- **Items** — all rows in the list, including **Everyone** items.
- **open** — ordinary items with at least one assignment place remaining.
- **unassigned** — ordinary items with no assignee. **Everyone** items are excluded because they do not use individual assignments.

### Read the item table

| Column | Meaning |
|---|---|
| **Packed?** | Your browser-local check mark for this item. |
| **Assignees** | Visible names of people who selected **Take**, or an **Everyone** badge for a shared requirement. |
| **Item** | What should be brought. |
| **Description** | Optional details, specification, or quantity guidance. |
| **Assigned / Max** | Number of assigned people and the maximum number of assignees for an ordinary item. |
| **Action** | **Take**, **Remove**, **Full**, **Everyone**, and any organizer controls available to your profile. |

The maximum is a number of **people**, not a count of physical objects. For example, use **Three folding tables** in the item title or description when one volunteer should bring all three; set **Max #** to the number of separate volunteers who may take responsibility.

## Take an item

For an ordinary item with an open assignment place:

1. Find the row.
2. Select **Take**.
3. Confirm that your profile name appears under **Assignees** and that **Assigned / Max** increases.

When the maximum is reached, the row shows **Full** and another participant cannot take it. A participant who is already assigned can still select **Remove**.

Taking or removing your own assignment needs permission to act on your own assignments as well as access to the list. See [Permissions and Sharing](PERMISSIONS.md) if the page opens but these actions are missing.

### Remove yourself

1. Find an ordinary item assigned to the active profile.
2. Select **Remove** in the **Action** column.
3. Confirm that the profile name disappears and the count decreases.

The small **×** beside an assignee’s name is a separate organizer control for removing another person. Ordinary participants should use their own **Remove** button.

An item appears under **Your participation** in [Your overview](DASHBOARD.md) after the active profile takes at least one ordinary item. Merely opening the list, checking **Packed?**, or viewing an **Everyone** item does not create a shared assignment and therefore does not add the list to that participation collection.

## Understand Everyone items

An **Everyone** item is something each person is expected to bring for themselves, such as a water bottle, sleeping bag, identification document, or personal medication.

- During creation, the per-row switch is labelled **Everyone**.
- On an existing list, the editor switch in the **Action** column is labelled **All**.
- The **Assignees** column shows an **Everyone** badge instead of individual names.
- No participant selects **Take**, and the item is excluded from the open, unassigned, and participant counters.
- **Everyone** rows are highlighted and displayed before ordinary assignment rows.

The **All** switch changes whether the row uses individual assignments. It does not mean that Surveyor has confirmed that every person packed the item. Each participant may use their own browser-local **Packed?** checkbox as a reminder.

## Use Packed? as your personal checklist

Select the checkbox in the **Packed?** column when you have packed an item. The row turns green in that browser.

The check mark:

- is available for ordinary and **Everyone** items;
- does not assign the item to you;
- is not visible to the organizer or other participants;
- is not included in the participant or assignment counters;
- stays in the browser where you checked it and does not carry over to another browser or device;
- is not associated with a Surveyor account or profile.

The mark normally remains when you close and reopen the page in the same browser. It can disappear when you use another browser or device, browse privately, or clear site data. A duplicated list starts with its own unchecked items. Another person using the same browser profile can see the same check marks, even after the active Surveyor profile changes.

If your browser cannot load or save some checks, a warning appears above the list. Your current changes remain while this list stays open for the same account and active profile, including when its items refresh. Select **Retry** in that warning to try saving them again. Until the warning clears, leaving or reloading the page or changing your account or active profile can lose unsaved checks. Shared assignments are unaffected.

Do not use **Packed?** as proof that the group has completed a task. Use shared assignments and direct communication for group accountability.

## Open a list as a guest

A guest can participate when the list’s access rules allow it.

1. Open the packing-list link.
2. If you are signed out and guest entry is offered, select **Continue as guest**.
3. Enter a **Display name** and, preferably, an email address.
4. Save the private guest link sent or shown by Surveyor.
5. Use **Take**, **Remove**, and **Packed?** as described above when those actions are available.

An email address enables guest recovery. See [Getting Started — Recover guest access by email](GETTING_STARTED.md#recover-guest-access-by-email).

Register the guest profile for the event if the organizer grants access to participants. The organizer can also give the guest profile access to the list separately.

## Create a packing list

Creation requires a signed-in full account. A guest can participate but cannot create a list. The active profile becomes the owner.

### 1. Open the creation form

1. Open **New** in the top navigation.
2. Under **Organize & share**, select **Packing list**.

An event organizer can instead open **Event administration dashboard**, expand **Event packing lists**, and select **Create new packing list**. This opens the same form with the event selected.

### 2. Enter the list details

| Field | What to enter |
|---|---|
| **Title \*** | A required name participants will recognize. |
| **Description (optional)** | General instructions, meeting point, ownership rules, or other context. |
| **Header image(optional)** | An optional JPEG, PNG, or GIF image up to 10 MiB. |
| **Assign to event (optional)** | An event the current profile may attach to, including past or archived events; choose **No event** for a standalone list. |
| **Access** | Audience grants for viewing, editing, assignments, administration, duplication, and related actions. |

Open **Access** in the creation form to check the starting choices. Decide who may open the list and which actions they may take before sharing the link.

### 3. Add the initial items

Under **Items to pack**, the table uses these columns:

| Column | What to enter |
|---|---|
| **Item** | Required item name. |
| **Description** | Optional specification, quantity, size, or coordination note. |
| **Max #** | Maximum number of people who may take an ordinary item; enter at least 1. |
| **Action** | Optional **Everyone** switch and the row-removal button. |

1. Complete the first row.
2. Select **Add row** for each additional item.
3. Enable **Everyone** for items every participant should bring personally.
4. Remove an unwanted row with its remove button.

At least one row with a nonblank item name is required. Empty rows are not part of the list.

### 4. Select **Create list**

Surveyor creates the list and all initial items together, then opens the shared list page. Check the visible item order, access rules, event link, and assignee limits before sharing the URL.

## Manage list content

Controls appear according to the active profile’s effective permissions. The owner receives every permission automatically.

### Edit the list title or description

A permitted editor sees **Entity settings** in the list header. The dialog contains only the fields and actions the active profile can use.

1. Open **Entity settings**.
2. In **General** → **Details**, change **Title** or **Description**, when available.
3. Select **Save properties**.

The title and general description have separate editing permissions. Edit the description in Settings. Each section saves separately. Saving keeps the page open and preserves unfinished input in other sections. A failed save keeps your draft. When closing with unsaved changes, choose whether to discard them; cancel closing to keep editing.

### Add another item

A profile with permission to add items sees **Add new item** at the bottom of the page.

1. Enter **Title \***.
2. Optionally enter **Description**.
3. Set **Max #** to the number of people who may take it.
4. Select **Add**.
5. To make the new row an **Everyone** item, enable its **All** switch after it appears.

### Edit an existing item

The page displays the hint **Double click to edit, drag to reorder** when the corresponding controls are available.

- Double-click **Item** to change the title.
- Double-click **Description** to change its details.
- Double-click the maximum value under **Assigned / Max** to change the assignee limit.
- Use **All** in the **Action** column to switch between an **Everyone** item and an ordinary assignment item.

Lowering an ordinary item’s maximum does not replace organizer review. Check the visible assignees and resolve any excess responsibility explicitly.

### Reorder items

If you can arrange the list, drag rows into a new order. Surveyor stores the order for the shared list. **Everyone** rows remain grouped before ordinary rows when the page is displayed.

### Remove another participant

A profile allowed to manage assignments sees a small **×** beside each assigned name. Select it to remove that profile’s assignment. The person keeps their profile and any linked event registration.

### Delete an item

The trash button appears on a row you can remove.

1. Select the trash button.
2. Confirm **Delete this item permanently?**

Deletion removes the item and all of its shared assignments. It cannot be undone through the application.

## Manage the header image

If you can maintain the header image, open **Entity settings** → **General** → **Header image**. Select **Choose image**, choose a file, and select **Upload** to add or replace the image. Use **Remove image** and confirm to delete it.

The upload accepts JPEG, PNG, and GIF images up to 10 MiB. Replacing or removing an image permanently removes the previous image.

## Link a packing list to an event

Use **Assign to event (optional)** during creation when the list belongs to one event.

A linked list:

- appears under the event’s packing-list area for people allowed to see related event resources;
- shows **Go to event** when the profile can open the event;
- uses event registration to determine whether the participant policy applies. Each reader still needs permission to open the list;
- is removed when its event is permanently deleted. The event owner must also own each linked plan or list affected by the deletion.

Creating from **Event packing lists** preselects that event. The picker includes authorized past, deadline-passed, and archived events. Use its text, date, and state filters or **No event**; [Choose an event](EVENTS.md#choose-an-event) explains the shared controls. Selecting an archived event shows its archival effect inside the picker.

For an existing list, open **Entity settings** → **Linked event**, choose an event or **No event**, review the access changes and save. Your profile needs connection permissions for the list and any event you select.

Changing the link preserves the list, items, assignments, image, personal overview choices, and independent archival. Event-derived access follows the new relationship. Linking an archived event adds inherited archival; unlinking removes that inheritance but does not restore an independently archived list.

Event registration and list permissions are separate. Registration can make a participant policy apply, while individual actions such as **Take**, adding items, editing rows, or managing assignments still use the packing list’s effective permissions.

## Configure sharing and permissions

Open **Entity settings** → **Access** to check audience, group or personal policies. Compare page access with the actions people need. Opening the list and taking or removing your own place are separate permissions.

Check adding items, changing item titles, descriptions or capacity, setting **Everyone**, arranging rows and removing assignments separately. For example, a person who can add an entry does not automatically gain the right to reorder the list. Title, general description, header image, event connection and duplication also have their own permissions. [Permissions and Sharing](PERMISSIONS.md) explains how to review and save these choices.

### Privacy before sharing

The list shows items and occupancy. The general list description and other people’s names have separate access checks. You can still see your own assignments when other people’s names are hidden.

The **Packed?** state is private only because it stays in that browser; it is not an access-control or audit feature. Avoid entering sensitive personal information in item titles, descriptions, or profile names.

## Duplicate or delete a packing list

### Duplicate a list

With a full account and permission to duplicate the list, duplicate from the list's **Entity settings**:

1. Open the packing list and select **Entity settings**.
2. Under **Actions**, select **Duplicate**.
3. Review the prefilled title, description, items, **Max #** values, and **Everyone** settings.
4. Review **Assign to event (optional)** and open **Access** to check sharing for the new list.
5. Select **Create list**.

If the list appears under **Administrable entities** in your Overview, its card also shows **Duplicate** when your profile has permission. For a guest profile the button is disabled and explains the full-account requirement.

The duplicate is an independent list. It does not copy participant assignments, browser-local **Packed?** marks, or the header image. The active profile creating the copy becomes its owner.

### Delete a list

Only the owner can delete the complete list.

1. Open the packing list and select **Entity settings**.
2. Under **Actions**, select **Delete permanently**.
3. Confirm the deletion.

The owner's overview card also retains its **Delete** action.

Deletion permanently removes the list, its items, its shared assignments, and its stored header image. Archival restoration cannot undo deletion; use archival when you want to keep the list available. If the list remains linked to an event that is permanently deleted, it is removed with that event.

## Capabilities and limits

| Supported | Not provided |
|---|---|
| Shared item titles, descriptions, assignee limits, and ordering | Categories, sections, or nested items |
| Profile-based **Take** and **Remove** assignments | Assigning a numeric quantity to one person |
| **Everyone** requirements | Confirmation that every participant actually packed the item |
| Browser-local **Packed?** checklist | Cross-device, account-based, or organizer-visible packed status |
| Event-linked and standalone lists | A list deadline, automatic reminders, or change notifications |
| Audience and personal policies | Anonymous assignee names |
| Header images, duplication, archival, restoration, and permanent deletion | Packing-list export |

## Practical examples

### Shared camping equipment

Create ordinary rows such as **Group tent**, **Cooking stove**, and **First-aid kit**. Set **Max #** to the number of separate people who may volunteer. Put model, size, or physical quantity details in **Description**.

### Personal essentials

Enable **Everyone** for **Water bottle**, **Sleeping bag**, and **Identification**. Participants can then use **Packed?** as their own local checklist without creating redundant assignments.

### Event setup

Link a list to the event and create ordinary rows such as **Registration signs**, **Extension cables**, and **Projector**. Grant the event team only the editing and assignment permissions they need.

## Archive or restore a list

If you can manage archival, open **Entity settings** → **Actions** → **Archival** and use **Archive for everyone** or **Restore for everyone**. Archival preserves items, assignments, images, and existing access and actions. Packing lists have no independent automatic archival date; a linked list inherits its event's archival. The ordinary view shows only **This entity is archived.** when applicable.

When archival comes from the event, the dialog explains that the event must be restored first and offers **Open event** when available. A list archived separately stays archived when its event is restored. Find archived lists under **Archived and hidden** in [Your Overview](DASHBOARD.md#find-archived-and-hidden-items). The card's **Hide for me**, **Show for me**, and **Use default visibility** choices are saved for the active profile; these overview choices are separate from the browser-local **Packed?** marks.

## Troubleshooting

### The list cannot be created

Check that:

- a full account, rather than a guest account, is signed in;
- **Title** is filled in;
- at least one item row has a nonblank **Item** value;
- every **Max #** is at least 1;
- the selected event is one the active profile may manage; and
- the header image is JPEG, PNG, or GIF and no larger than 10 MiB.

### **Take** is missing or does not work

Check whether:

- the item is marked **Everyone**, in which case no individual assignment is needed;
- the row is already **Full**;
- the active profile is already assigned and should use **Remove** instead; or
- the profile has permission to open the list.

### An event-linked list says registration is required

Register the active profile for the event, or ask an organizer to grant list-specific permission to open the list when nonparticipant access is intentional. Switching profiles can change both event registration and permissions.

### The list is missing from **Your overview**

Confirm the active profile.

Expand **Archived and hidden** in both overview collections and clear any filters there.

- The owner and profiles with management access can find the list under **Administrable entities**.
- A participant finds it under **Your participation** after taking at least one ordinary item.
- Viewing the list, checking **Packed?**, or relying only on **Everyone** rows does not create a shared assignment.

### My **Packed?** marks disappeared

Use the same browser profile and device. Private browsing, cleared site data, another browser or device, and a duplicated list do not carry over your check marks. The organizer cannot restore your personal check marks.

### Someone else can see my **Packed?** marks

The marks are browser-local, not profile-private. Anyone using the same browser profile for the same list can see them. Use a separate browser profile or clear the marks before handing over a shared device.

### Item-editing or organizer controls are missing

The active profile lacks the relevant permission. Ask the owner or a profile with permission to edit access to review **Access**. Check the active profile and the effective result for the relevant action.

### An item stays at the top of the list

Rows marked **All** are displayed before ordinary assignment rows. Turn off **All** when the item should use individual assignments, or reorder it within the appropriate group.

## Related guides

- [Getting Started](GETTING_STARTED.md) — Accounts, guests, recovery, and active profiles.
- [Your Overview](DASHBOARD.md) — Find participated-in and administrable lists.
- [Permissions and Sharing](PERMISSIONS.md) — Complete permission recipes and reference.
- [Events](EVENTS.md) — Event registration and linked resources.
- [User Guide Home](README.md) — All feature guides.
