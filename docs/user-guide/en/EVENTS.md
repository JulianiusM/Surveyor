# Events Guide
<!--
documentation-metadata
audience: event participants; event organizers
owner: event feature maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: canonical Access, page admission, protected information and feature-specific actions checked against current source and locale labels
source-anchors: src/backend/controller/entity/; src/backend/modules/archive/policy.ts; src/backend/modules/database/services/EntityLifecycleService.ts; docs/user-guide/en/INVOICE_POOLS.md; src/backend/controller/event/event.ts; src/backend/modules/database/entities/event/; src/backend/modules/database/services/event/EventService.ts; src/backend/modules/lib/files/fileCommons.ts; src/backend/modules/lib/files/pdf.ts; src/backend/modules/lib/permissions.ts; src/backend/controller/helpController.ts; tests/unit/help-documentation.spec.ts; src/frontend/features/event/; src/frontend/components/entity/EntitySettingsDialog.vue; src/common/locales/; src/frontend/components/entity/PermissionCreationEditor.vue; src/frontend/; src/backend/modules/event/reading/reading.ts; src/backend/modules/event/participation/registration.ts; src/backend/modules/invoice/authority.ts
next-review: event-visible-UI-or-behavior-change
-->

Use an event to collect attendance dates, optional dietary information, and related packing, activity, and transport plans.

## Choose your task

- [Join and register for an event](#join-and-register-for-an-event)
- [Change or cancel your registration](#change-or-cancel-your-registration)
- [Create an event](#create-an-event)
- [Change event properties](#change-event-properties)
- [Manage registrations](#manage-registrations)
- [Create a late-registration link](#create-a-late-registration-link)
- [Use invoice pools and shared payments](INVOICE_POOLS.md)
- [Link packing, activity, and drivers lists](#link-plans-and-lists-to-the-event)
- [Export the participant list](#export-the-participant-list)
- [Archive or restore the event](#archive-or-restore-the-event)

## Join and register for an event

### 1. Open the invitation

Open the event link supplied by the organizer. Public events open directly. If you are signed out and the event is private, sign in or choose **Continue as guest** when offered.

A guest should enter an email address whenever possible and keep the private guest link. The email and private link make it possible to return to the same registration later. See [Getting Started](GETTING_STARTED.md#join-an-invitation-as-a-guest) for the complete guest and recovery workflow.

### 2. Review the event information

The top of the event page can show:

- The event dates and location.
- **Max. / registered participants** when the organizer set a capacity.
- The **Binding deadline**, both in the event time zone and in your time zone.
- A live countdown to the deadline.
- The event description and header image.

The event owner is not automatically added to the attendance list. Owners who will attend should register normally so that their dates, dietary information, and place in the capacity count are included.

### 3. Complete **Register for this event**

Enter:

1. **Arrival date** — the first day you will attend.
2. **Departure date** — the last day you will attend.
3. Dietary information, when the organizer requires it.
4. Select **Save registration**, review the proposed registration and confirm.

Arrival and departure are both required. They must be within the event’s start and end dates, and arrival cannot be after departure.

When the event has reached **Max Participants**, Surveyor displays **This event is full.** New registrations are blocked. An existing participant can still open and update their registration, subject to the deadline rules below. Surveyor does not provide a waiting list.

### Dietary information

When **Require dietary info during registration** is enabled, select at least one meal preference:

- **Meat**
- **Fish**
- **Vegetarian**
- **Vegan**

Meat and Fish may be selected together. Vegetarian cannot be combined with Meat, Fish, or Vegan. Vegan cannot be combined with Meat, Fish, or Vegetarian.

You may also select **Halal**, **Kosher**, or **Allergies**. When you select **Allergies**, enter the allergy details in **Allergies (if selected)**. Allergy details can contain up to 4,000 characters.

When the organizer enabled diet comments, you can select **Comment** under **Additional diet comments (optional)** and enter the explanation in **Comment (if selected)**. The comment can contain up to 4,000 characters.

Treat allergy and dietary-comment fields as sensitive personal information. The organizer can allow dietary information, contact information and attendance information separately.

## Change or cancel your registration

After registration, the event page shows **Your registration**.

To change it:

1. Edit **Change arrival** and **Change departure**.
2. Update the dietary fields when they are shown.
3. Select **Update**, review the changes and confirm.

To withdraw, select **Cancel registration** and confirm the action.

### What the binding deadline changes

Before the binding deadline, a participant can register, update, or cancel as permitted by the event’s access settings.

After the deadline:

- A new participant needs an active late-registration link from an organizer.
- Attendance dates can be changed only when **Allow registration date update after deadline expired** is enabled.
- Dietary choices and notes can be changed only when **Allow diet update after deadline expired** is enabled.
- A registration can be cancelled only when **Allow cancelling registration after deadline expired** is enabled.

When no binding deadline is set, these after-deadline switches do not restrict normal self-service changes.

A late-registration link bypasses only the binding deadline. It does not bypass event capacity, required fields, access permissions, expiry, revocation, or its configured number of uses.

## What appears after registration

A registered participant may see:

- **Participants**, with the information your active profile may read.
- **Things to do**, when you can see the event's related items. Each listed plan or list also needs its own page access.
- **Invoice pools & payments**, when the event uses shared-cost pools.

See [Invoice Pools and Payments](INVOICE_POOLS.md) for submitting receipts with progress feedback, setting participant factors, managing takeovers and surcharges/rebates, previewing calculations, carrying recorded payments forward, rolling back pending pool edits, controlling settlement emails, and understanding proof retention.

## Create an event

Creating an event requires a signed-in full account. The active profile becomes the event owner; a guest profile cannot create an event.

1. Open **New** in the top navigation.
2. Under **Plan & decide**, select **Event**.
3. Complete the creation form.
4. Open **Access** to review sharing, especially participant-data visibility.
5. Select **Create event**.

### Creation fields

| Field | What to enter |
|---|---|
| **Title** | Required event name, up to 255 characters. |
| **Start date** | Required first event date. |
| **End date** | Required last event date; it cannot be before the start date. |
| **Location (optional)** | Location text, up to 255 characters. |
| **Max Participants (optional)** | A positive whole-number capacity. Leave it empty for no capacity limit. |
| **Binding deadline (optional)** | Date and time after which normal self-service registration closes. |
| **Time zone** | Required time zone used to interpret and display the binding deadline. Surveyor also shows participants the corresponding time in their own time zone. |
| **Description (optional)** | Event details, up to 16,000 characters. |
| **Header image (optional)** | JPEG, PNG, or GIF image up to 10 MiB. |
| **Access** | Starting choices for who can open the event, register or view protected information. |

### Deadline and dietary switches

| Switch | Effect after creation |
|---|---|
| **Allow registration date update after deadline expired** | Existing participants may change arrival and departure after the deadline. |
| **Allow cancelling registration after deadline expired** | Existing participants may cancel after the deadline. |
| **Require dietary info during registration** | Registration displays the meal-preference and dietary-requirement fields. |
| **Allow diet comments during registration** | Registration also offers an optional Comment selection and text field. |
| **Allow diet update after deadline expired** | Existing participants may change dietary choices and notes after the deadline. |

A common strict setup is to set a binding deadline and leave all three after-deadline switches off. A more flexible setup enables only the changes that can still be handled operationally after final numbers are due.

## Review permissions before sharing

Before sharing, check who may open the event and who may register. Check participant names, attendance, contact details and dietary information separately. Give each organizer access to the information and actions needed for their task. For example, an organizer who adjusts attendance may need to see dates, while an organizer planning meals may need the dietary information.

See [Permissions and Sharing](PERMISSIONS.md#delegate-a-limited-organizer) for policy choices and delegation. Test the invitation with the kind of profile that will receive it.

## Share the event

Share the normal event page URL with participants. If the event is private, visitors who have not signed in can log in or continue as a guest. Their active profile still needs access to open the event and permission to complete **Register for this event**.

The normal URL is the appropriate invitation before the binding deadline. Use a late-registration link only for a person who must register after that deadline.

## Change event properties

1. Open the event and select **Entity settings** in the header.
2. In **General**, expand **Details**, **Dates and time**, **Registration**, or **Dietary requirements** and edit the permitted fields.
3. Select **Save properties**.

The dialog shows only permitted fields and actions. Title, description, image, and event configuration have separate controls. These settings can be available on the ordinary event page as well as in the administration dashboard.

**General** contains property groups and **Header image**. **Access** contains sharing policies.
**Actions** contains archival and other permitted commands. A tab appears when you can use
something in it. Switching tabs keeps your drafts; opening the dialog does not expose all controls at once.

In **Dates and time**, select **Time zone** to search time zone names or open **Common time zones**. Each result shows
its UTC offset. **Use my time zone** selects the browser's zone. The chooser expands within the settings dialog and
retains these same features when used during event creation.

The event configuration permission covers dates, location, time zone, admission, deadline and dietary settings. Save event properties separately from sharing, images and archival. Saving keeps the page open and preserves unfinished input in other sections. A failed save keeps your draft. When closing with unsaved changes, choose whether to discard them; cancel closing to keep editing.

To change sharing or delegated access, open **Entity settings** → **Access**. See [Permissions and Sharing](PERMISSIONS.md#after-creation).

## Open the administration dashboard

A profile that can coordinate other people's attendance sees **Event administration dashboard** on the event page.

The dashboard brings together attendance coordination and the related items you can use. Participant information, attachments and export each have separate access checks. **Configure Event** lets you change dates, location, deadlines, capacity and dietary settings in **Entity settings**.

Organizer invoice tools require event access and **Configure Event**. They can also appear on the ordinary event page. Participant invoice access requires event access, a controlled profile and that profile's saved registration. For the cost and proof workflow, see [Invoice Pools and Payments](INVOICE_POOLS.md#organizer-tasks).

## Manage registrations

### View and filter participants

Open **Participants** on the event page or in the administration dashboard when it is available. The section can show:

- Attendance totals for each event date.
- Dietary totals.
- **Allergy / Comment Details**.
- A filter for participant name, email address, or dietary information.
- A table containing **Name**, **Email**, **Dates**, **Dietary**, and **Actions**.

The available names, dates, contact details, dietary information and attendance actions depend on your access. Some columns, totals or filters are absent when the corresponding information is private.

### Adjust or remove a registration

Profiles that can coordinate other people’s attendance can use these actions.

- Use the date action to open **Adjust attendance window**, keep both dates inside the event window, and select **Save dates**.
- Use the delete action, then review and confirm the removal. Deletion cannot be undone from the participant table.

The organizer date editor changes arrival and departure. Participants manage their own dietary choices through **Your registration**.

Removing a registration also removes the person’s event-derived participant status. This can affect linked resources and invoice-pool assignment, submission, takeover, and share records. Review [Invoice Pools and Payments](INVOICE_POOLS.md) before deleting a registration that participates in shared costs.

## Create a late-registration link

Sign in with a full account that can coordinate other people's attendance. Open **Registration links** in the administration dashboard.

1. Select **Create link**.
2. Set **Uses**. Use `1` for a single accepted late registration, or a larger positive whole number for a reusable link.
3. Optionally set **Expires (optional, local time)**. Leave it empty when the link should not expire automatically.
4. Select **Create**.
5. Give the copied link only to the intended participant or group.

The list shows each link’s token, creation time, expiry, **Remaining uses**, and status. Use the token to identify an old link. Its status tells you whether the remaining uses are available. A link can be:

- **Active** — available for use.
- **Consumed** — its allowed number of registrations has been reached.
- **Expired** — its expiry time has passed.
- **Revoked** — an organizer disabled it.

Use **Copy** to copy an active link again. Use **Revoke** when a shared link should stop working immediately.

A successful new registration consumes one use. Updating an existing registration does not create another participant place. Keep these links private: possession of an active link permits deadline bypass for that event, although all other registration rules still apply.

## Link plans and lists to the event

The current event dashboard exposes three related resource types:

- **Event packing lists** → **Create new packing list**
- **Event activity plans** → **Create new activity plan**
- **Event drivers lists** → **Create new drivers list**

These creation actions preselect the current event. You need permission to create the resource and manage connections for the event.

You can also create one of these resources from **New** and choose **Assign to event (optional)** in its creation form.

For a resource that already exists, open its own **Entity settings** → **Linked event**. Select the event or **No event**, review the access changes and save. Your profile needs connection permissions for the plan or list and any event you select. Unlinking preserves the resource, records, assignments, files and independent archival. In the Event administration view, connection managers can choose **Unlink from event** beside a linked plan or list and confirm after reviewing the access changes.

Moving a resource changes which event supplies participant access and inherited archival. Existing assignees are not automatically registered in the destination. Activity plans attached to the same event automatically check assignments and active recommendations across those plans. Each plan keeps its own requirements; overlaps remain visible for organizer review and confirmation. Activity plans additionally recheck recommendation eligibility and clear obsolete generated pending suggestions; see [Activity Plans](ACTIVITY_PLANS.md#link-change-or-remove-an-event).

In **Things to do**, use the cards to find and open resources available to you. Registration can make a participant policy apply. Check the event's attachment access and the resource's own access if a card is missing.

In the organizer view, the linked lists and plans offer **Duplicate** or **Delete** when you qualify for the action. From a participant card, open the plan or list and use its **Entity settings** → **Actions**.

Create and share surveys separately. The event's linked resources are packing lists, activity plans and drivers lists.

### Choose an event

The event selector works the same way during creation and in **Entity settings** → **Linked event**. It includes events your active profile may connect to, including past events, events whose registration deadline has passed, and archived events.

1. Use **Search events** to find a title or description.
2. Select the event, using **Next page** when necessary.
3. During creation, finish the creation form. In **Linked event**, review the access changes and save.

The selector shows one page at a time. Use **Next page** and **Previous page** to browse while retaining your current selection. To narrow a long list, open **Filter by dates and state** and use these optional filters:

| Filter | Meaning |
|---|---|
| **From** / **To** | Events whose date range overlaps the selected dates. Either boundary may be left empty. |
| **Period** | **All**, **Upcoming**, **Ongoing**, or **Ended**. |
| **Archive state** | **All**, **Active**, or **Archived**. |
| **Registration deadline** | **All**, **Not passed / no deadline**, or **Passed**. |

All state filters start on **All**. A passed registration deadline and archival are different conditions; neither by itself prevents linking. Selecting an archived event shows **Archived with selected event** inside the selector because the resource inherits that event's archival.

**Reset filters** clears the search and filters without changing your selection. **No event** explicitly clears the selection. Filtering, paging, and empty results never change the selected event; **Current selection** stays visible. **Current event** can appear when the existing relationship is preserved but its details are unavailable to the active profile.

On a loading error, use **Try again**. If an expected event remains missing, reset the filters and check whether your active profile can manage connections for that event.

## Export the participant list

On the event page or administration dashboard, open **Exports** and select **Participants (PDF)** when available. The same action is available under **Entity settings** → **Actions**. Your profile needs permission to export and access to the relevant participant information. The PDF includes only the information you may read. Store and share it as sensitive personal data, and delete local copies when they are no longer needed.

## Header image, duplication, and deletion

If you can maintain the header image, open **Entity settings** → **General** → **Header image**, choose an image, and select **Upload**. Accepted images are JPEG, PNG, and GIF files up to 10 MiB. To remove the current image, select **Remove image** and confirm.

Under **Actions**, **Duplicate** opens a prefilled creation form for a new event. It requires a full account and permission to duplicate the event. Review sharing on the new form. **Delete permanently** is owner-only; check the linked items before confirming. If another profile owns a linked item, arrange to unlink it before deleting the event. Owners can also use **Duplicate** or **Delete** from **Your overview**.

## Archive or restore the event

In **Entity settings** → **Actions** → **Archival**, select **Archive for everyone** and confirm if you can manage archival. Linked plans and lists inherit the archived state. Existing access, registrations, invoice records and files are preserved. The **Things to do** and invoice sections remain usable when you have access. The ordinary event view shows **This entity is archived.** when applicable.

Events can also be archived automatically after their inclusive end date and the site's configured delay. Use **Pause automatic archival** to keep an event active. Select **Restore for everyone** to restore an archived event; restoration pauses automatic archival until you select **Resume automatic archival**. Separately archived child entities stay archived when their event is restored.

Archived event cards move into **Archived and hidden** by default. To change only your own card placement, use **Hide for me**, **Show for me**, or **Use default visibility** in [Your Overview](DASHBOARD.md#hide-or-show-an-item-only-for-yourself). Invoice retention continues independently; archival does not delete proofs or header images.

## Troubleshooting

### I cannot see the registration form

Check the following:

- You have logged in or entered through the guest flow and have an active profile.
- The event is not full.
- Your active profile can open the event and register.
- If the binding deadline has passed, you opened an active late-registration link.

### I cannot update or cancel after the deadline

The organizer controls date updates, dietary updates, and cancellation with three separate switches. Ask the organizer which action remains enabled; a deadline-bypass link is for a new late registration and does not change an existing registration’s update policy.

### A related plan or list is missing

Confirm that:

- You are using the profile that is registered for the event.
- The resource is assigned to this event.
- You can see related items on the event and open that plan or list.
- The organizer has not removed your registration.

### I cannot open or use the administration dashboard

Ask the owner to check your permission to coordinate attendance and your access to any information or action you need in the dashboard.

Property, image, sharing, and archival controls can be available in **Entity settings** on the ordinary event page without dashboard access. If that button or a particular field is absent, the active profile lacks the corresponding action permission.

### Participant information is visible to more people than expected

Check access to participant names, dates, contact details and dietary information separately. In **Access**, review the relevant audience or person and check the effective result. See [Permissions and Sharing](PERMISSIONS.md#permissions-that-seem-to-remain-enabled).

---

**Back to:** [User Guide Home](README.md)
