# Activity Plans
<!--
documentation-metadata
audience: activity participants; activity organizers
owner: activity-plan maintainers
status: current
last-verified: 2026-11-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: canonical Access, page admission, protected information and feature-specific actions checked against current source and locale labels
source-anchors: tests/unit/activity-linked-recommendations.spec.ts; tests/integration/activity-plan-interlinking.spec.ts; tests/e2e/frontend-activity-advanced.spec.ts; src/backend/controller/entity/; src/backend/modules/archive/policy.ts; src/backend/modules/database/services/EntityLifecycleService.ts; src/backend/controller/activityController.ts; src/common/activity/requirements.ts; src/backend/modules/activity/participation/availability.ts; src/backend/modules/activity/allocation/fairAssignment.ts; src/backend/modules/activity/allocation/autoAssignment.ts; src/backend/modules/activity/recommendations/recommendations.ts; src/backend/modules/activity/recommendations/recommendationJobs.ts; src/backend/modules/database/services/activity/ActivityService.ts; src/backend/modules/database/services/activity/ActivityRequirementService.ts; src/backend/modules/database/services/activity/ActivityRecommendationService.ts; tests/unit/activity-requirements.spec.ts; tests/unit/activity-auto-assignment.spec.ts; tests/unit/activity-recommendation-jobs.spec.ts; tests/integration/activity-workflows.spec.ts; src/backend/controller/helpController.ts; tests/unit/help-documentation.spec.ts; src/frontend/features/activity/recommendations/ActivityRecommendations.vue; src/frontend/features/activity/recommendations/recommendationDraft.ts; src/common/locales/en.json; src/frontend/features/activity/; src/frontend/components/entity/EntitySettingsDialog.vue; src/common/locales/; src/frontend/components/entity/PermissionCreationEditor.vue; src/frontend/; src/backend/modules/settings.ts; src/backend/views/activity/export/schedule.pug; src/common/lib/civilDate.ts; src/backend/migrations/1793232000000-AddActivityRecommendationPairing.ts; src/backend/modules/activity/management/requirements.ts; src/backend/modules/activity/management/selfAssignment.ts; src/backend/modules/activity/reading/reading.ts
heading-anchors: 1:activity-plans; 2:choose-your-task; 3:i-am-participating; 3:i-am-organizing; 2:before-you-begin; 2:participate-in-an-activity-plan; 3:find-a-slot; 3:join-a-whole-slot; 3:take-a-named-role; 3:leave-a-slot-or-role; 3:understand-assignment-warnings; 3:use-shared-text-fields; 2:organize-an-activity-plan; 3:create-an-activity-plan; 3:understand-the-tabs; 3:change-plan-properties; 3:link-change-or-remove-an-event; 3:add-and-edit-slots; 4:add-a-slot-after-creation; 4:edit-a-slot; 3:add-named-roles-to-a-slot; 3:manage-role-assignments; 3:review-participants; 3:configure-basic-assignment-rules; 3:change-permissions-and-administrators; 3:export-the-schedule; 2:advanced-requirements-and-assignment-recommendations; 3:set-participant-requirements; 4:understand-which-requirement-wins; 3:check-requirement-coverage; 3:generate-assignment-suggestions; 3:review-generated-suggestions; 3:stage-a-manual-assignment-change; 3:save-and-apply-the-review; 3:advanced-limitations; 2:archive-or-restore-a-plan; 2:troubleshooting; 3:i-see-registration-required; 3:join-or-take-is-unavailable; 3:a-slot-does-not-appear-under-open-slots; 3:i-joined-the-wrong-profile; 3:i-cannot-edit-slots-roles-participants-rules-settings-or-exports; 3:my-changes-in-rules-and-auto-assign-were-lost; 3:auto-generate-is-disabled; 3:requirement-coverage-says-the-configuration-is-incomplete; 3:recommendation-generation-became-stale-or-failed; 3:a-participant-still-needs-shifts-after-generation; 3:an-approved-change-was-not-applied; 2:related-guides
next-review: activity-plan-visible-UI-or-behavior-change
-->

Use activity plans to schedule group activities, talks or tasks. Participants can join a complete slot or take a named role, while organizers can create slots, manage assignments, and link the plan to an event.

## Choose your task

### I am participating

- [Find a slot](#find-a-slot)
- [Join a slot](#join-a-whole-slot)
- [Take a named role](#take-a-named-role)
- [Leave a slot or role](#leave-a-slot-or-role)
- [Understand assignment warnings](#understand-assignment-warnings)
- [Edit a shared text field](#use-shared-text-fields)

### I am organizing

- [Create an activity plan](#create-an-activity-plan)
- [Change plan properties](#change-plan-properties)
- [Link, change, or remove an event](#link-change-or-remove-an-event)
- [Add or edit slots](#add-and-edit-slots)
- [Add named roles](#add-named-roles-to-a-slot)
- [Correct role assignments](#manage-role-assignments)
- [Review participants](#review-participants)
- [Configure basic assignment rules](#configure-basic-assignment-rules)
- [Set participant requirements](#set-participant-requirements)
- [Check requirement coverage](#check-requirement-coverage)
- [Generate and review assignment suggestions](#generate-assignment-suggestions)
- [Stage manual corrections](#stage-a-manual-assignment-change)
- [Export the schedule](#export-the-schedule)

## Before you begin

The name shown in the user menu is your active profile. Participation, ownership, and assignments belong to that profile. See [Getting Started](GETTING_STARTED.md#understand-accounts-and-profiles) when you need to switch profiles or recover guest access.

A plan can stand alone or be linked to an event. Opening it and taking a slot require separate permissions. Registration can make a participant policy apply to your profile. The organizer controls who can join or leave a slot.

The actions visible to you depend on the plan’s sharing settings. See [Permissions and Sharing](PERMISSIONS.md) for audience permissions and delegated organizer access.

## Participate in an activity plan

### Find a slot

Open the plan and stay on the **Schedule** tab. The schedule is grouped by week and day. Each slot can show:

- Its title, optional start and end time, and optional description.
- Named roles, such as Facilitator or Helper.
- The number assigned compared with **Max participants**.
- A status dot: **Overbooked**, **No assignments yet**, or **OK**.
- Participant names when you have permission to see them.

Use the schedule filters:

- **All slots** shows every slot in the displayed date range.
- **My slots** shows slots assigned to your active profile.
- **Open slots** shows slots that still have ordinary capacity. A full slot does not appear here even when the organizer permits joining beyond capacity.

The summary above the calendar shows the number of **Participants**, **Slots**, open slots, and unassigned slots. An unassigned slot currently has no participant; it is not necessarily unavailable.

An existing plan longer than the site's current duration limit displays at most 42 days at a time. Enter **Window start** and select **Show window**, or use **Previous window** and **Next window**. Check the displayed dates before joining or editing a slot. Slot filters, assignment counts and slot totals describe that window; saved assignments outside it remain in place. Save or cancel an open inline slot edit before changing the window. Shared-text drafts remain available.

When the organizer uses required participation, a message above the filters shows your progress, such as **You participate in 1 of 2 required slots. Take 1 more.** In free mode, no minimum is required. Requirement progress is unavailable while the plan exceeds the site's duration limit; joining and leaving eligible slots remain available.

### Join a whole slot

Use **Join** when you want to participate in the slot without selecting a particular named position.

1. Find the slot on **Schedule**.
2. Check its time, description, capacity, and any named roles.
3. Select **Join**.
4. Review any **Assignment warnings** that appear.
5. Select **Continue anyway** only when you have understood and accepted every warning.

Your active profile is added to the slot and the action changes to **Leave**.

When a slot is at capacity, the normal action is replaced by **Full**. When the organizer has enabled over-capacity assignments, it instead becomes **Full — join anyway**. Selecting it always requires you to confirm the capacity warning before the assignment is created.

### Take a named role

A named role is one position within a slot. Each displayed role can be held by one assigned participant.

1. Find the role under the slot.
2. Select **Take** beside that role.
3. Review and confirm any **Assignment warnings**.

Taking a role also joins the slot when you were not already assigned. The role then shows your profile and offers **Leave** to you.

A named role does not increase the slot’s overall capacity. The organizer controls overall capacity through **Max participants** and controls the available positions through **Roles for this slot**.

### Leave a slot or role

There are two different **Leave** actions:

- **Leave** in the slot footer removes your assignment from the whole slot, including any named roles you hold there.
- **Leave** beside a named role releases only that role. When that role was your only reason for being assigned, your slot assignment is also removed. When you had separately joined the slot, you remain assigned without that role.

After the plan’s **Binding deadline**, participants can no longer join, take, or leave slots and roles. An organizer with assignment-management access can still make necessary corrections.

If your current permissions or the deadline make **Leave** unavailable, the control disappears. Your assignment is still visible. Ask the organizer if you need to change it.

### Understand assignment warnings

Surveyor can warn before joining a slot or taking a role. The **Assignment warnings** dialog can identify issues such as:

- The slot falling outside your event attendance dates or permitted arrival/departure period.
- An overlap with an assignment or active recommendation for you, including other activity plans linked to the same event.
- Joining beyond the slot’s capacity.

Plans linked to the same event are checked together automatically. Each plan keeps its own requirements and progress. A warning may be generic when you cannot view details of the other plan. Checks require complete overlapping time ranges on the same day; slots that only touch at their endpoints do not overlap.

Select **Cancel** to keep the current assignments unchanged. Discuss the conflict with the organizer before selecting **Continue anyway** when an overlap is intentional. If the conflicting assignments change while the dialog is open, review and confirm the updated warning again. A warning is not the same as an error: settings such as a binding deadline, event-registration requirement, or disabled over-capacity assignment can block the action completely.

### Use shared text fields

**Shared text fields** appear above the tabs. Organizers can use them for notes that apply to the whole plan, such as meeting points, equipment information, or last-minute instructions. Each field's **Text** can contain up to 16,000 characters.

When a pencil button is available:

1. Select the pencil, or double-click the field text.
2. Edit **Text**.
3. Select **Save**.

A user with rule-management access can also select **Add text field**, enter its **Title** and **Text**, and later rename or delete it. Because field text is collaborative, do not place secrets or information there that the plan’s viewers should not be able to edit.

## Organize an activity plan

### Create an activity plan

Creation requires a signed-in full account. The active profile becomes the owner; a guest can participate in a shared plan but cannot create one.

1. Open **New** in the top navigation.
2. Under **Plan & decide**, select **Activity plan**.
3. Complete the plan fields:
   - **Title \*** — the plan name.
   - **Start date \*** and **End date \*** — the complete calendar range. When only the start date is entered, Surveyor initially uses it as the end date. The end date cannot be before the start date.
   - **Description (optional)** — up to 16,000 characters.
   - **Header image (optional)** — JPEG, PNG, or GIF, up to 10 MiB.
   - **Assign to event (optional)** — connects registration, attendance, participant, and advanced assignment features to an event.
4. Open **Access** to review who can view, join, edit, administer, or export the plan. See [Permissions and Sharing](PERMISSIONS.md).
5. After selecting the date range, add at least one initial slot in the calendar:
   - Select **+ Slot** under the correct day.
   - Enter its **Title**.
   - Optionally enter **Description**, **Start time**, and **End time**.
   - Set **Max participants** to a whole number of at least 1.
6. Select **Create plan**.

The date range must fit the maximum shown beside the dates. Both the start and end day count; the site's default maximum is 366 days. The site operator can change that limit. Duplication also creates a new plan and must fit the current limit.

Each slot must be inside the plan’s date range. When both times are set, the end time must be later than the start time.

Initial slots do not yet have named roles. Add those after creation with the slot editor.

### Understand the tabs

The tabs are shown only when they apply to the plan and your access:

| Tab | Purpose | When it appears |
|---|---|---|
| **Schedule** | View slots, join or leave, and perform slot-management tasks. | Always. |
| **Participants** | Review assignment, requirement, attendance, and role information. | When the relevant information is available to your profile. |
| **Rules & auto-assign** | Configure event-linked assignment rules and, with the relevant access, work with assignment suggestions. | On an event-linked plan for organizers with rule- or assignment-management access. |

The plan description appears above **Shared text fields**. To change it, open **Entity settings** in the header. Only the settings and actions available to your active profile appear in that dialog.

### Change plan properties

1. Open the plan and select **Entity settings**.
2. In **General**, open **Details** for **Title** and **Description**, or **Dates and time** for **Start date** and **End date**. Only permitted fields appear.
3. Select **Save properties**.

Title, description, and dates have separate edit permissions. Dates must still include every existing slot; changing them never moves or removes slots or assignments. Slot editing and **Rules & auto-assign** remain separate tasks.

Increasing the number of days must fit the site's current duration limit. An older plan above that limit may keep or reduce its day count without first reaching the limit. Shortening a plan retains saved requirement values for longer stays; those values become relevant again if a later permitted expansion includes them.

Each section saves separately. Saving keeps the page open and preserves unfinished input in other sections. A failed save keeps your draft. When closing with unsaved changes, choose whether to discard them; cancel closing to keep editing.

In **General**, open **Header image**, select **Choose image**, then **Upload** to add or replace a JPEG, PNG, or GIF up to 10 MiB. **Remove image** deletes the current image after confirmation. Under **Actions**, **Duplicate** opens a creation form for a new plan; **Delete permanently** is available only to the owner and removes the plan and its contents after confirmation. Use archival when the plan should remain available.

### Link, change, or remove an event

During creation, use **Assign to event (optional)**. For an existing plan:

1. Open **Entity settings** → **Linked event**.
2. Find and select an event, or select **No event** to make the plan standalone.
3. Review the access changes, check the archival effect and save.

Your profile needs permission to inspect and manage connections for the plan and any event you select. Past events, events whose registration deadline has passed, and archived events are selectable when authorized. See [Choose an event](EVENTS.md#choose-an-event) for the shared search and filters.

Activity plans linked to the same event automatically share overlap checks. Linking, changing, or removing the event immediately changes which plans are checked together; archived or personally hidden plans still contribute their saved commitments.

The plan keeps its slots, roles, assignments, rules, images, and direct archive state. Event-derived admission and participant permissions follow the new event, so review access before changing the link. Existing assignments do not register people in the destination event automatically.

Generated pending suggestions from the old context are cleared. Manual drafts and reviewed history remain, and reviewed changes are checked against the new participant eligibility before application. Review requirements and generate fresh suggestions for the new event. On unlinking, event-dependent tools become unavailable and the plan follows its own automatic archival schedule again; an already-ended plan may become eligible for archival. Linking an archived event adds inherited archival, while unlinking leaves any independently archived plan archived.

### Add and edit slots

#### Add a slot after creation

1. Open **Schedule**.
2. Select **+ Slot** under the required date.
3. In **Create slot**, complete:
   - **Title**.
   - **Start time** and **End time**, when the slot has a fixed time.
   - **Max participants**, at least 1.
   - **Description**, when participants need more detail.
   - **Roles for this slot**, when named positions are needed.
4. Select **Save**.

#### Edit a slot

Select the pencil on the slot to open **Edit slot**. Change the same fields and select **Save**. Depending on your item permissions, you may also be able to double-click a title or description for a quick edit.

When **Drag slots to reorder** is shown, drag slots within their day to change their order. Use the trash button to delete a slot. Deleting a slot also removes its assignments, so verify the affected participants first.

### Add named roles to a slot

In **Create slot** or **Edit slot**:

1. Select the **Roles for this slot** search field.
2. Type to find an existing role in the plan.
3. Select the role suggestion. When permitted, you can select **Create new role “…”** to add a new role name.
4. Repeat for each distinct position needed in that slot.
5. Remove an unwanted role chip before saving.
6. Select **Save**.

The role editor contains role names only. There is no skills, qualifications, or per-role quantity field. Every selected role represents one named position in that slot; use **Max participants** for the slot’s overall capacity.

Use clear role names that tell participants what they are accepting. Put qualifications, preparation, or equipment expectations in the slot **Description** or a shared text field.

### Manage role assignments

**Manage role assignments** lets an organizer correct who holds each named position without changing the complete slot assignment.

1. Make sure the participant is already assigned to the slot. Use the participant’s normal join action or an organizer assignment control first when necessary.
2. Select **Manage role assignments** on the slot.
3. For each **Role**, select a **Participant**, or choose **-- None --** to leave it open.
4. Select **Save changes**.

Only participants currently assigned to that slot appear in the selection lists. To remove someone from the slot entirely, use the remove control beside their name instead of only clearing their named role.

### Review participants

Open **Participants** to see one row per relevant profile. Event-linked plans can include registered event participants who have no assignment yet; independent plans can include profiles that have joined a slot.

Use **Search participant…** or the filters:

- **All**
- **Assigned**
- **Unassigned**
- **Not started**
- **Needs slots**
- **Complete**
- **No minimum**

The columns show **Participant**, **Assignments**, **Requirement**, **Attendance**, and **Roles**. In free mode, the requirement column says **No minimum**. In required mode, it shows progress toward the participant’s current minimum.

For a plan above the site's duration limit, assignment counts and roles reflect the selected calendar window. **Requirement** shows a dash and requirement-progress filters are unavailable until the plan fits the limit. The participant view remains available.

Attendance and requirement information is meaningful mainly for a plan assigned to an event. Treat this view as participant information and allow only the people who need this information to read it.

### Configure basic assignment rules

For an event-linked plan, authorized organizers can open **Rules & auto-assign**. These controls directly affect everyday participation:

- **Assignment mode** — **Free** means no minimum slot count; **Required** enables participant requirements.
- **Binding deadline** — after this time, participants cannot join or leave on their own.
- **Allow assignments beyond slot capacity** — exposes **Full — join anyway** and the capacity warning for general slot participation.
- **Allow non-participants to take slots** affects eligibility in the assignment rules. Check self-sign-up permissions separately in **Access**.
- **Allow arrival-day evening assignments** and **Allow departure-day morning assignments** — permit those attendance-boundary exceptions when applicable.

Select **Save settings** or **Save requirement settings** before leaving the tab. For a required-participation plan, continue with [Set participant requirements](#set-participant-requirements), [Check requirement coverage](#check-requirement-coverage), and [Generate assignment suggestions](#generate-assignment-suggestions).

### Change access policies

Open **Entity settings** → **Access** to review and save policies for a group, audience or person. Use **Rules & auto-assign** for the plan’s assignment rules.

Check each organizer’s access to the information and actions they need. For example, taking a slot, managing someone else’s assignments and configuring roles use separate permissions. See [Permissions and Sharing](PERMISSIONS.md#delegate-a-limited-organizer).

### Export the schedule

Export the plan from its settings if your profile has permission.

1. Open **Entity settings**.
2. Select **Export schedule**.
3. A print-friendly page opens in a new browser tab.
4. Select **Print** to print it or use the browser’s print dialog to save a PDF.

The export contains the plan title and dates, linked event and time zone when applicable, summary counts, plan description, shared notes, slots, times, descriptions, assigned participants, and named roles. It reflects the current data at the generated time; create a new export after assignments change.

For an existing plan above the site's duration limit, each export contains at most 42 days and identifies its **Shown dates**. Use **Window start** and **Show window**, or **Previous window** and **Next window**, on the print page to select the dates before printing. **Export schedule** beside the schedule's window controls opens the currently displayed window; the action in **Entity settings** starts with the plan's first window. Print each required window separately.

Because participant names and assignments can be personal information, share exported copies only with their intended recipients and delete obsolete copies according to your organization’s policy.

## Advanced: requirements and assignment recommendations

The advanced workflow is available only for an activity plan assigned to an event. It is split into three visible steps under **Rules & auto-assign**:

1. **Configure rules & defaults**.
2. **Check coverage**.
3. **Generate & apply suggestions**.

Requirements and coverage use the plan’s requirement-management permission. In a linked plan, the organizer also needs access to participant and attendance information. Generating and applying suggestions uses the separate permission to coordinate other people’s assignments. See [Permissions and Sharing](PERMISSIONS.md).

Before using automatic suggestions, finish the event registrations and attendance dates, add the plan's slots and capacities, set reliable slot times, and add any named roles. Automatic generation works from the saved plan and requirement configuration, not from unsaved draft values.

### Set participant requirements

Open **Rules & auto-assign**, then use **Step 1 — Configure rules & defaults**. The **Requirement settings** card contains the saved assignment mode, deadline, attendance-boundary switches, and requirement tables.

If the plan exceeds the site's current duration limit, the card shows saved values in read-only pages of at most 100 rows. Select **Stay duration requirements**, **Role requirements**, or **Participant overrides**, then use **Previous page** and **Next page**. Requirement editing, **Calculate**, coverage and **Auto-generate** are unavailable. To resume them, shorten the plan within the limit while keeping every saved slot inside its dates. Saved requirement values remain intact; normal participation and manual assignment review remain available.

1. In **Assignment mode**, select **Required**. **Free** keeps participation optional, displays **No minimum**, and disables **Auto-generate**.
2. Set the **Binding deadline** when participants should stop changing their own assignments.
3. Review the switches for over-capacity assignments, nonparticipants, and arrival/departure boundary exceptions.
4. Build the **Stay duration requirements** table:
   - Enter a non-negative whole number in **Baseline shift requirement**.
   - Choose **Ceil**, **Round**, or **Floor** under **Rounding mode**. When **None** is selected, **Calculate** uses upward rounding.
   - Select **Calculate** to fill a proportional draft for every possible number of attendance days.
   - Adjust any row that should use a different exact number of required shifts.
5. Under **Role requirements**, enter the participant's total number of required shifts for any named role that should change the normal stay-based target.
6. Under **Participant overrides**, select **Add override** when one registered event participant needs a different target. Select the participant, optionally restrict the override to a role they currently hold, and enter the exact number of required shifts.
7. Select **Save requirement settings**. The **Calculate** action and the live preview do not save the draft.

Required mode needs one saved non-negative integer for every stay duration from one day through the complete plan length. A participant whose event attendance does not overlap the plan receives a target of zero.

#### Understand which requirement wins

Surveyor resolves one total participation target for each participant. The first applicable source in this order wins:

| Priority | Source |
|---:|---|
| 1 | A role-scoped participant override whose role the participant currently holds. When several match, the lowest activity count wins. |
| 2 | A participant-wide override without a role. |
| 3 | The lowest matching **Role requirements** value for a role the participant currently holds. |
| 4 | The exact saved **Stay duration requirements** value for the participant's attendance length. |

Zero is a valid target and does not fall through to the next source. Role requirements and overrides set the participant's complete target; they are not added to the stay-duration target and are not multiplied by the number of matching roles.

**Reload** restores the last saved configuration. Surveyor asks before discarding an unsaved requirement draft when you reload or leave the page.

### Check requirement coverage

**Step 2 — Check coverage** updates while you edit Step 1, before you save. The status card labels the preview as **Saved** or **Unsaved changes** and compares **Required shifts** with total **Slot capacity**.

The main states mean:

| Status | Meaning |
|---|---|
| **Free assignment mode** | Required-participation coverage is inactive. |
| **Exact coverage** | The sum of participant targets equals total slot capacity. |
| **Above slot capacity by _N_** | Requirements exceed ordinary capacity, but overfill is enabled. This is permitted, although exact coverage remains preferable. |
| **Short of slot capacity by _N_** | Requirements leave capacity uncovered while overfill is enabled. Increase requirements when every place should be covered. |
| **Hard slot capacity exceeded by _N_** | Requirements exceed capacity while overfill is disabled. Reduce requirements or add capacity. |
| **Below hard slot capacity by _N_** | Some capacity remains outside participant targets. This is allowed but means not every place is required. |
| **Invalid or incomplete requirements** | A required stay-duration row or another value is missing or invalid. Correct it before generating suggestions. |
| **Role quotas exceed slot capacity** | The configured named-role positions cannot fit within one or more slot capacities. Increase those capacities or reduce the affected roles. |

When open named roles exist, the card can also show **Open roles modeled** or **Open roles unfillable**. This is a coverage estimate only. Surveyor may hypothetically match an otherwise unassigned participant to one open role to assess totals, but it does not assign that role or change the schedule.

Coverage compares the number of required shifts with available places; it does not guarantee that everyone can be assigned. Exact totals can still leave unmet requirements because of attendance dates, overlapping slots, named roles or rejected suggestions. Review the proposed timetable before applying it.

### Generate assignment suggestions

After saving a complete Required-mode configuration, use the **Assignment recommendations** area:

1. Open **Step 3 — Generate & apply suggestions**.
2. Select **Auto-generate**.
3. Leave the page open while **Generating recommendations...** and **Calculating recommendations...** are shown.
4. If the plan changes during calculation, generate again from the new state.
5. Review every proposed row in the schedule before saving anything.

Automatic suggestions use participant requirements, event attendance, arrival/departure switches, existing assignments, active recommendations across the event’s activity plans, time overlaps, capacity, and previously rejected participant/slot pairs. Surveyor aims to distribute progress fairly and spread assignments across the available dates.

Automatic generation creates only ordinary slot assignments. It does not fill named roles. It can propose a **REASSIGNMENT** for an existing assignment without a named role when moving it helps satisfy the plan and the vacated place can also be repaired. An assignment carrying a named role is never moved automatically.

When **Allow assignments beyond slot capacity** is enabled, Surveyor first tries to meet requirements within ordinary capacity. It may suggest additional assignments beyond that capacity if requirements remain uncovered. Those suggestions still respect attendance boundaries, overlaps, named roles and previously rejected participant/slot pairs.

When ordinary capacity and any permitted overlap-free overfill cannot meet a Required target, a suggestion may overlap commitments in Free plans. That row shows a persistent warning explaining that Required takes precedence over Free. Discuss it with the affected participant before applying the decision. Surveyor keeps the other plan’s assignment in place. Automatic generation does not make the same exception for conflicts with Required plans.

A workable arrangement can exist even when no suggestion is found. Review unmet requirements and consider manual changes instead of assuming that the timetable is impossible.

### Review generated suggestions

The recommendation schedule displays confirmed assignments and staged changes. The summary counts **Pending**, **Approved**, and **Rejected** rows.

- **Pending** — a generated suggestion awaiting a decision. Select **Approve** or **Reject**.
- **Approved** — staged for application. Select **Revert to Pending** to undo that review choice before saving.
- **Rejected** — declined. Select **Approve** or **Revert to Pending** to reconsider it.
- **Confirmed** — an assignment already present in the schedule; it is not a pending suggestion.

Rejecting an automatically generated participant/slot pair tells later generation not to suggest that same pair again. Returning it to Pending or approving it removes that rejection choice when the review is saved.

### Stage a manual assignment change

Use the recommendation schedule when a correction should be reviewed together with generated work:

- Select **Add recommendation** under a target slot.
- Use **Select participant** to choose the affected person.
- Choose **New assignment** to add a participant.
- Choose **Reassign from another slot** and **Move from** to move a participant.
- Choose **Swap two assignments** and **Swap with participant in this slot** to exchange two roleless assignments.
- Select **Stage as approved** to add the operation to the review.
- Select **Stage unassignment** beside a confirmed assignment to propose removing it.

Manual assignment and reassignment overlaps remain possible after confirmation. Warnings appear in the add dialog and stay beside the staged row, giving you time to discuss them with the affected participant. A reassignment or swap can use only a source assignment without a named role in this plan. A manually staged row starts Approved. Remove or revert it before saving when it should not be applied.

Changing the review state or removing an explicit swap affects its two rows together. Older saved reassignments may need your choice in **Choose swap counterpart**: under **Counterpart**, select the intended opposite move for a real swap, or **Independent move (no swap partner)** for a separate move. Then select **Use selected counterpart**. Opposite directions alone do not prove a swap, even when there is only one possible partner. Check the people and source and destination slots before confirming. **Cancel** leaves the review rows unchanged.

### Save and apply the review

1. Review the complete staged batch and its persistent row warnings.
2. Discuss any overlap with the affected participant before applying it.
3. Select **Save changes**.
4. When **Assignment warnings** appears for manual overlaps or Required-over-Free suggestions, select **Confirm overlapping changes** only when you intend to accept them. **Cancel** keeps the draft and its warnings visible without applying or saving the review.

If saving opens **Choose swap counterpart**, resolve that saved move, review the batch, then select **Save changes** again. Repeat for any remaining unresolved moves; choosing a counterpart or independent move does not automatically resume saving. A blocked leg prevents both legs of an explicit swap from applying. A separate independent move is checked on its own.

Surveyor saves the review states and applies Approved operations that pass its checks. Pending and Rejected rows do not change the schedule. Before applying, Surveyor checks the plan and participants again, including source assignments, duplicate targets, attendance, arrival/departure boundaries, overlaps, named roles, and capacity. Manual overlaps and Required-over-Free overlaps can be confirmed; other blocking warnings still skip the operation. A changed overlap requires a fresh review and confirmation before any part of the batch is saved.

After applying, check the reported **Applied** and **skipped** counts and the remaining row warnings. Verify the outcome for each intended swap. The page reloads the schedule and participant progress. Applied rows leave the active review and remain as history. When the binding deadline has passed, Surveyor recalculates replaceable pending work after a successful application. If a warning says the changes were saved but suggestions could not be refreshed, the applied changes remain saved. Check the updated schedule and use **Auto-generate** to retry the suggestions. Before the deadline, select **Auto-generate** again when another calculation is needed.

### Advanced limitations

Keep these boundaries in mind:

- Automatic generation does not choose or assign named roles.
- Requirement coverage compares totals and cannot prove a conflict-free timetable.
- Existing assignments with named roles are not moved automatically.
- Rejecting a suggestion prevents the same participant/slot pair from being suggested again. No rejection reason or expiry date is shown.
- Automatic suggestions can leave requirements unmet even when a workable arrangement exists.
- Optional overfill is a last resort and never bypasses attendance or overlap rules.
- Surveyor does not notify participants when an organizer applies schedule changes. Communicate the final assignment plan separately.

## Archive or restore a plan

If you can manage archival, open **Entity settings** → **Actions** → **Archival** and select **Archive for everyone** or **Restore for everyone**. Archival preserves slots, roles, assignments, requirements, images, and existing permissions; normal authorized actions stay available. The ordinary plan view shows only **This entity is archived.** when applicable.

A standalone plan can be archived automatically after its inclusive end date and the site's configured delay. Restoring it pauses automatic archival until you select **Resume automatic archival**. **Pause automatic archival** is also available before it is archived.

A linked plan follows its event's archival schedule, even when its own dates differ. The **Archival** section inside **Entity settings** explains when the event must be restored first and provides **Open event** when available. Restoring the event leaves any independently archived plan archived. Plans created under an archived event inherit its state immediately.

Find archived plans in **Archived and hidden** in [Your Overview](DASHBOARD.md#find-archived-and-hidden-items). **Hide for me**, **Show for me**, and **Use default visibility** change only the active profile's overview placement.

## Troubleshooting

### I see Participation unavailable

Check which profile is active and whether it can take or leave a slot. A registration can make a participant policy apply. Ask the organizer to check page access and the separate permission for your own assignments.

### Join or Take is unavailable

Check whether:

- The slot is full and over-capacity assignment is disabled.
- The plan’s binding deadline has passed.
- Your active profile lacks plan access or the necessary participation permission.
- The plan gives **Participants** permission to take slots, and your active profile is not registered for the linked event.
- The named role is already held by another participant.

### A slot does not appear under Open slots

**Open slots** includes only slots below ordinary capacity. A full slot remains excluded even when **Full — join anyway** is available under **All slots**.

### I joined the wrong profile

Open the user menu and check the active profile. A full-account user can switch through **Your profiles**. Assignments remain attached to the profile that made them; leave with that profile or ask an organizer to correct the assignment.

### I cannot edit slots, roles, participants, rules, settings, or exports

Those controls depend on different permissions. Ask the owner to grant only the capabilities needed for your organizer role. See [Permissions and Sharing](PERMISSIONS.md#delegate-a-limited-organizer).

### My changes in Rules & auto-assign were lost

Use **Save settings**, **Save requirement settings**, or **Save changes**, depending on the section. The page warns about unsaved requirement changes, but do not rely on navigation to save them automatically.

### Auto-generate is disabled

The plan must be linked to an event, **Assignment mode** must be **Required**, and your profile needs permission to coordinate other people’s assignments. The plan must also fit the site's current duration limit. Save a complete requirement table before generating. For a longer plan, saved values remain readable in pages and manual review remains available.

### Requirement coverage says the configuration is incomplete

Check every row under **Stay duration requirements**. Required mode needs a non-negative whole number for every possible attendance length. Also correct invalid role requirements and participant overrides, then select **Save requirement settings**.

### Recommendation generation became stale or failed

A stale calculation means relevant plan data changed while Surveyor was working. Select **Reload**, confirm the saved requirements and current assignments, and select **Auto-generate** again. A failure while generating suggestions leaves the schedule unchanged. If generation fails after **Save changes** reports saved changes, those applied changes remain saved; retry with **Auto-generate** after checking the schedule.

### A participant still needs more activities after generation

Check that the participant has eligible, non-overlapping slots inside their attendance period. Review capacity, arrival/departure switches, named roles and any rejected participant/slot pairs. A manual assignment, reassignment or swap may meet requirements that the automatic suggestions left open.

### An approved change was not applied

An approved change can still be skipped if the schedule has changed or the assignment is no longer allowed. Reload the review and check the existing assignment, duplicate assignments, attendance, overlaps, named roles and capacity. Correct the schedule or stage a different change; approval does not override these rules.

## Related guides

- [Getting Started](GETTING_STARTED.md) — accounts, guests, and profiles.
- [Events](EVENTS.md) — registration, attendance dates, and event administration.
- [Permissions and Sharing](PERMISSIONS.md) — viewing, participation, management, export, and delegation.
- [Your Overview](DASHBOARD.md) — find plans associated with the active profile.
