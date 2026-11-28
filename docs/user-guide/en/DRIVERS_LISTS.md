# Drivers Lists
<!--
documentation-metadata
audience: drivers; passengers; transport organizers
owner: drivers-list feature maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: canonical Access, page admission, protected information and feature-specific actions checked against current source and locale labels
source-anchors: src/backend/controller/entity/; src/backend/controller/lists/; src/backend/modules/archive/policy.ts; src/backend/modules/database/services/EntityLifecycleService.ts; src/backend/controller/lists/drivers.ts; src/backend/modules/database/entities/drivers/DriversList.ts; src/backend/modules/database/entities/drivers/DriversItem.ts; src/backend/modules/database/entities/drivers/DriversAssignment.ts; src/backend/modules/database/services/lists/DriverService.ts; src/backend/modules/lib/permissions.ts; tests/integration/drivers-workflows.spec.ts; tests/integration/entity-overview.spec.ts; docs/decisions/DEC-003-DRIVER-LIST-PARTICIPANT-COUNT.md; src/backend/controller/helpController.ts; tests/unit/help-documentation.spec.ts; src/frontend/features/drivers/; src/frontend/components/entity/EntitySettingsDialog.vue; src/common/locales/; src/frontend/components/entity/PermissionCreationEditor.vue; src/frontend/; src/backend/modules/lists/reading.ts; src/backend/modules/lists/management/actions.ts; src/frontend/features/drivers/DriversPage.vue
next-review: drivers-visible-UI-or-behavior-change
-->

Drivers lists coordinate ride offers and passenger seats. Each row is one ride offered by the active profile that created it. Other participants can take an available passenger place.

> **Driver names come from profiles.** The **Driver** value is the name of the profile that added the row. It is not an editable field in the drivers list. Change the profile name in **Profile settings** when the displayed name is wrong.

> **Ride descriptions are shared.** Anyone who can open the list can read ride descriptions. Driver and passenger names have separate access checks. Use a private channel for sensitive contact or location details.

## Choose your task

- [Take a passenger place](#take-a-passenger-place)
- [Remove yourself from a ride](#remove-yourself-from-a-ride)
- [Offer a ride](#offer-a-ride)
- [Open a list as a guest](#open-a-list-as-a-guest)
- [Understand the counters](#understand-the-counters)
- [Create a drivers list](#create-a-drivers-list)
- [Edit, reorder, or delete ride offers](#manage-ride-offers)
- [Link a list to an event](#link-a-drivers-list-to-an-event)
- [Configure permissions](#configure-sharing-and-permissions)
- [Duplicate or delete a list](#duplicate-or-delete-a-drivers-list)
- [Troubleshoot a drivers list](#troubleshooting)

## Understand drivers, rides, and assignments

A drivers list contains three related kinds of information:

| Information | Meaning |
|---|---|
| Drivers list | The shared title, description, optional event, image, and permissions. |
| Driver row | One ride offer created by a profile, with a shared description and passenger capacity. |
| Assignment | One profile taking one passenger place on one driver row. |

A driver can add several rows for different departure times, routes, journey legs, or vehicles. The same profile name then appears on each row. A driver is not automatically assigned as a passenger on their own row, and the driver does not consume one of the passenger places.

A passenger can take more than one row. This is useful when the rows represent separate journey legs. When rows are alternatives for the same journey, remove the old assignment after choosing another ride.

## Open and read a drivers list

Open the link supplied by the organizer, select the list from an event, or open it from [Your overview](DASHBOARD.md).

- A public list opens directly. If you are signed out and the list is private, sign in or choose the guest option when offered.
- For an event-linked list, your registration can make a participant policy apply. You also need permission to open the list.

Check the active profile in the user menu. Ride offers and passenger assignments belong to that profile, not to the full account as a whole.

### Read the driver table

| Column | Meaning |
|---|---|
| **Driver** | Profile name of the person who created this ride offer. |
| **Description** | Shared vehicle, route, meeting-point, departure, luggage, or accessibility information. |
| **Assignees** | Visible profile names of passengers who selected **Take**. |
| **Assigned / Max** | Current passenger assignments and the maximum number of passenger places. |
| **Action** | **Take**, **Remove**, **Full**, and any organizer controls available to the active profile. |

**Max #** is the number of passenger places. It excludes the driver. For example, a car with the driver plus three passengers should use **Max #** `3`.

## Take a passenger place

For a row with an available place:

1. Check the driver, description, meeting point, and departure details.
2. Select **Take**.
3. Confirm that the active profile’s name appears under **Assignees**.
4. Confirm that **Assigned / Max** increases.

When the maximum is reached, the row shows **Full**. Taking or removing your own assignment needs permission to act on your own assignments as well as access to the list.

### Remove yourself from a ride

1. Find the row assigned to the active profile.
2. Select **Remove** in the **Action** column.
3. Confirm that the profile name disappears and the count decreases.

The small **×** beside an assignee name is a separate driver or organizer control for removing another person. A passenger should normally use their own **Remove** button.

A driver or passenger finds a list under **Your participation** after the active profile offers a ride or takes a passenger place. Owners and profiles with management access can also find it under **Administrable entities**.

## Offer a ride

A profile needs effective permission to add items before **Add new item** appears. Opening the list or being registered for a linked event does not by itself grant the ability to add a driver row.

1. Open the drivers list with the profile that should be shown as the driver.
2. Find **Add new item** below the table.
3. Check the read-only **Driver** field. It shows the active profile name.
4. Enter a **Description** containing the nonprivate logistics participants need.
5. Set **Max #** to the number of passenger places, as a whole number of at least 1.
6. Select **Add**.

The new row appears with that profile as its owner. A useful description can include:

- origin or meeting point;
- destination or journey leg;
- departure date and time;
- vehicle description;
- luggage or accessibility limitations; and
- a public coordination note.

Use a private communication channel for personal contact details. Surveyor does not provide a private contact field or direct messaging between a driver and passengers.

### Correct the displayed driver name

The **Driver** column cannot be edited from the list because it identifies the profile that owns the row.

- To change that profile’s displayed name everywhere, open the profile menu and select **Profile settings**.
- When the wrong profile created the row, delete the row, switch to the intended profile, and add the ride again.

Changing a profile name changes how that profile is displayed anywhere Surveyor uses it; it is not a list-specific nickname.

## Open a list as a guest

Guest capabilities depend on access and permissions rather than on guest status alone.

For a standalone list:

1. Open the drivers-list invitation.
2. If you are signed out and guest entry is offered, select **Continue as guest**.
3. Enter a display name and, preferably, an email address.
4. Preserve the private guest link sent or shown by Surveyor.
5. Use the controls granted to that guest profile.

For an event-linked list, first open the event invitation and register the guest profile for the event, then open the drivers list from the event. The organizer can also grant a guest profile access to the list separately.

A guest needs permission to take or leave their own place. Offering a ride needs permission to add items. See [Getting Started — Recover guest access by email](GETTING_STARTED.md#recover-guest-access-by-email), [Events](EVENTS.md) and [Permissions and Sharing](PERMISSIONS.md).

## Understand the counters

The top of the page shows four different measurements:

- **Participants** — distinct profiles assigned to one or more driver rows. A driver who only offers a ride is not counted. The same passenger assigned to several rows is counted once.
- **Drivers** — number of driver rows, not number of unique people. One profile offering three rides contributes three rows.
- **open** — driver rows with at least one passenger place remaining.
- **empty** — driver rows with no passenger assignments.

These values answer different questions. **Participants** is not the number of driver rows, the number of raw assignments, or the total passenger capacity.

### Counter examples

| List state | Participants | Drivers | Explanation |
|---|---:|---:|---|
| Three ride offers and no passengers | 0 | 3 | Driver-only rows do not add participants. |
| One person takes two separate rows | 1 | 2 | The assignee is deduplicated across the list. |
| Two different people take one row each | 2 | 2 | Each distinct assignee is counted once. |
| A driver also takes a place on a row | 1 | At least 1 | The profile is counted because of the passenger assignment, not because it is a driver. |

## Create a drivers list

Creation requires a signed-in full account. A guest can participate when permitted but cannot create a list. The active profile becomes the owner.

### 1. Open the creation form

1. Open **New** in the top navigation.
2. Under **Organize & share**, select **Drivers list**.

An event organizer who can manage its connections can instead open the **Event administration dashboard**, expand **Event drivers lists**, and select **Create new drivers list**. The event is then preselected.

### 2. Enter the list details

| Field | What to enter |
|---|---|
| **Title \*** | A required name participants will recognize. |
| **Description (optional)** | Shared overall instructions, common meeting information, or transport scope. |
| **Header image (optional)** | An optional JPEG, PNG, or GIF image up to 10 MiB. |
| **Assign to event (optional)** | An event the current profile may attach to, including past or archived events; choose **No event** for a standalone list. |
| **Access** | The initial audience permissions for the new list. |

The creation form does not add driver rows. Create the list first, then grant the intended audience permission to add items and let each driver add their own ride under the correct active profile.

### 3. Review sharing before creation

Open **Access** in the creation form to check the starting choices. Decide who may open the list, offer rides or take a place before sharing.

For an event-linked list, granting permission to add items to the Participant audience is a common way to limit ride creation to registered event participants. Other arrangements are possible; see [Permissions and Sharing](PERMISSIONS.md).

### 4. Create and test the list

1. Select **Create list**.
2. Add one test ride with the intended driver profile.
3. Open the link with a participant or test profile.
4. Confirm that page admission, **Take**, **Remove**, and **Add new item** match the selected permissions.
5. Remove the test data when it is no longer needed.

## Manage list content

### Edit the list title or description

A permitted editor sees **Entity settings** in the list header. The dialog contains only the fields and actions the active profile can use.

1. Open **Entity settings**.
2. In **General** → **Details**, change **Title** or **Description**, when available.
3. Select **Save properties**.

The title and general description have separate editing permissions. Edit the description in Settings. Each section saves separately. Saving keeps the page open and preserves unfinished input in other sections. A failed save keeps your draft. When closing with unsaved changes, choose whether to discard them; cancel closing to keep editing.

## Manage ride offers

### Edit a ride description

If you can edit the ride description, double-click **Description**, change the shared details, and press **Enter** or click elsewhere to save. Press **Escape** to cancel.

### Change passenger capacity

If you can change ride capacity, double-click the maximum value under **Assigned / Max**, enter a whole number of at least 1, and press **Enter** or click elsewhere to save. Press **Escape** to cancel.

Do not lower the maximum below the visible number of assigned passengers. Remove or move passengers first, then reduce the capacity.

### Reorder rides

If you can arrange the list, drag rows into a new order. Use this to group rides by journey leg, departure time, origin, or destination.

### Remove another passenger

If you can manage passengers on your own ride or manage other people's assignments, select **×** beside a visible passenger name to remove that assignment. The passenger’s profile and event registration remain in place.

### Delete a ride offer

The trash button is available if you can remove the ride.

1. Select the trash button.
2. Confirm **Delete this driver permanently?**

Deleting the row permanently removes that ride offer and all passenger assignments attached to it. It does not delete the driver or passenger profiles.

## Manage the header image

If you can maintain the header image, open **Entity settings** → **General** → **Header image**. Select **Choose image**, choose a file, and select **Upload** to add or replace it. Use **Remove image** and confirm to delete it.

The upload accepts JPEG, PNG, and GIF images up to 10 MiB. Replacing or removing an image permanently removes the previous image.

## Link a drivers list to an event

Use **Assign to event (optional)** during creation when the transport belongs to one event.

A linked list:

- appears under **Event drivers lists**;
- shows **Go to event** when the profile can open the event;
- uses event registration to determine whether the participant policy applies. Each reader still needs permission to open the list;
- is removed when its event is permanently deleted. The event owner must also own each linked plan or list affected by the deletion.

Creating from the event administration dashboard preselects that event. The picker includes authorized past, deadline-passed, and archived events. Use its text, date, and state filters or **No event**; [Choose an event](EVENTS.md#choose-an-event) explains the shared controls. Selecting an archived event shows its archival effect inside the picker.

For an existing list, open **Entity settings** → **Linked event**, choose an event or **No event**, review the access changes and save. Your profile needs connection permissions for the list and any event you select.

Changing the link preserves rides, passenger assignments, the image, personal overview choices, and independent archival. Event-derived access follows the new relationship. Linking an archived event adds inherited archival; unlinking removes that inheritance but does not restore an independently archived list. Existing passengers are not registered in the destination event automatically.

Event registration can make a participant policy apply. Driver-list permissions separately control actions such as taking a place, adding a ride, editing content, removing assignments, or administering permissions.

## Configure sharing and permissions

Open **Entity settings** → **Access** to check audience, group or personal policies. Compare page access with the actions people need. Opening the list and taking or removing your own place are separate permissions.

Check offering rides, changing ride descriptions or capacity, arranging rows and removing another passenger separately. For example, a person who can add an entry does not automatically gain the right to reorder the list. Title, general description, header image, event connection and duplication also have their own permissions. [Permissions and Sharing](PERMISSIONS.md) explains how to review and save these choices.

The active profile becomes the owner of a ride it offers. Managing its own ride and removing passengers from it are separate permissions. Use the actions shown for that ride.

### Privacy before sharing

The list shows ride descriptions and occupancy. Participant access controls driver and passenger names. Drivers can see passengers on their own rides. Passengers can see the driver of their own ride. The general list description is also controlled separately.
There is no organizer-only passenger column, anonymous assignment, private ride note, or direct-message feature. Use an external private channel for phone numbers, exact home addresses, health information, or other sensitive coordination.

## Duplicate or delete a drivers list

### Duplicate a list

Duplicating requires a full account and permission to duplicate the list. Start from the list's **Entity settings**:

1. Open the drivers list and select **Entity settings**.
2. Under **Actions**, select **Duplicate**.
3. Review the prefilled title and description, then open **Access** to check sharing.
4. Choose **Assign to event (optional)** for the new list when needed.
5. Select **Create list**.
6. Ask drivers to recreate the applicable ride offers under their own active profiles.

The duplicate is an independent list. It does not copy driver rows, passenger assignments, the previous event link, or the header image. Review all fields before creation rather than assuming the copy inherits the old event or sharing boundary.

If the list appears under **Administrable entities** in your Overview, its card also shows **Duplicate** when your profile has permission. For a guest profile the button is disabled and explains the full-account requirement.

### Delete a complete list

Only the list owner can delete the complete drivers list.

1. Open the drivers list and select **Entity settings**.
2. Under **Actions**, select **Delete permanently**.
3. Confirm the deletion.

The owner's overview card also retains its **Delete** action.

Deletion permanently removes the list, every driver row, every passenger assignment, and the stored header image. Archival restoration cannot undo deletion; use archival when you want to keep the list available. If the list remains linked to an event that is permanently deleted, it is removed with that event.

## Capabilities and limits

| Supported | Not provided |
|---|---|
| Several ride offers per driver profile | Automatic driver-passenger matching |
| Shared route, time, meeting, vehicle, luggage, and accessibility notes | Route maps, navigation, or distance calculation |
| Capacity-limited self-service passenger assignments | Waiting lists or automatic reassignment |
| Event-linked and standalone lists | Recurring-driver rotation or schedule generation |
| Row-owner and delegated organizer controls | Private contact fields or direct messaging |
| Header images, duplication, archival, restoration, and permanent deletion | Transport-cost calculation or export |

## Practical examples

### Separate outbound and return journeys

One driver can add **Friday — station to camp** and **Sunday — camp to station** as two rows. Passengers take each journey leg they need. The same passenger assigned to both rows contributes one to **Participants** and two raw assignments.

### Several departure times

Add one row for each vehicle and departure time. Put the origin, destination, and time at the start of each description, then reorder the rows chronologically.

### Event transport

Create the list from **Event drivers lists**, grant registered participants the actions they need, and keep personal contact details in an agreed private channel. Check that participant policies allow the intended profiles to open the list, offer rides and take places.

## Archive or restore a list

If you can manage archival, open **Entity settings** → **Actions** → **Archival** and use **Archive for everyone** or **Restore for everyone**. Archival preserves rides, passenger assignments, images, and existing access and actions. Drivers lists have no independent automatic archival date; a linked list inherits its event's archival. The ordinary view shows only **This entity is archived.** when applicable.

When archival comes from the event, the dialog explains that the event must be restored first and offers **Open event** when available. A list archived separately stays archived when its event is restored. Find archived lists under **Archived and hidden** in [Your Overview](DASHBOARD.md#find-archived-and-hidden-items). **Hide for me**, **Show for me**, and **Use default visibility** change only the active profile's overview placement.

## Troubleshooting

### **Add new item** is missing

The active profile lacks effective permission to add items. Event registration and page access alone do not grant it. Ask the list owner or a profile with permission to edit access to review **Access**.

### The wrong driver name appears

Check the active profile in the user menu. The name comes from the profile that created the row. Change the profile’s displayed name through **Profile settings**, or delete the row and recreate it with the intended profile.

### **Take** is missing or does not work

Check whether:

- the row is already **Full**;
- the active profile is already assigned and should use **Remove**;
- the event-linked list requires registration; or
- the profile has permission to open the list.

### An event-linked list says registration is required

Register the active profile for the event, or ask an organizer to grant list-specific permission to open the list when nonparticipant access is intentional. Switching profiles can change both event registration and permissions.

### The participant number seems too low

**Participants** counts only distinct passenger assignees. It does not include a driver merely because they offered a ride, and it counts one passenger assigned to several rows only once. Use **Drivers** for the number of ride rows and each **Assigned / Max** value for row-level capacity.

### The list is missing from **Your overview**

Confirm the active profile.

Expand **Archived and hidden** in both overview collections and clear any filters there.

- Owners and profiles with management access can find the list under **Administrable entities**.
- A driver or passenger finds it under **Your participation** after offering a ride or taking a place.
- Merely opening the link does not create participation state.

### I cannot edit or remove another person’s row or assignment

A ride row belongs to the profile that created it. Managing another row requires the corresponding list or item permission. Ask the owner or a profile with permission to edit access to grant only the capabilities needed.

### A capacity change would leave too many passengers

Remove or move enough passengers first. Then set **Max #** to a whole number of at least 1 that is not below the visible assignment count.

## Related guides

- [Getting Started](GETTING_STARTED.md) — Accounts, guests, recovery, and active profiles.
- [Your Overview](DASHBOARD.md) — Find participated-in and administrable lists.
- [Permissions and Sharing](PERMISSIONS.md) — Complete sharing recipes and permission reference.
- [Events](EVENTS.md) — Event registration and linked resources.
- [User Guide Home](README.md) — All feature guides.
