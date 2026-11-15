# Invoice Pools and Payments
<!--
documentation-metadata
audience: event participants; event organizers
owner: event invoice-pool maintainers
status: current
last-verified: 2026-10-24
verification-baseline: docs-baseline-2026-09-06-d14
verification-scope: October24 native-parity restorations for organizer entry, invoice disclosure, inline review fields, final action labels and expense submission; further review restores application confirmation dialogs for participant submission access and saved adjustment removal. Earlier independent-save, calculation, settlement and saved-read recovery guidance retained.
current-task-sources: src/frontend/features/finance/pools/FinancePoolActions.vue; src/frontend/components/navigation/AppDialog.vue; src/types/browser/FrontendFinanceReviewTypes.d.ts; src/frontend/features/finance/FinanceSection.vue; src/frontend/features/finance/settlement/FinanceCalculationReview.vue; src/frontend/features/finance/settlement/FinancePoolOutputs.vue; src/frontend/features/finance/settlement/FinanceSettlement.vue; src/frontend/features/finance/settlement/FinanceShares.vue; src/frontend/features/finance/pools/FinancePoolEditor.vue; src/frontend/features/finance/pools/FinanceAssignments.vue; src/frontend/features/finance/pools/FinanceAdjustments.vue; src/frontend/features/finance/pools/FinanceTakeovers.vue; src/frontend/features/finance/invoices/FinanceOrganizerInvoice.vue; src/frontend/features/finance/invoices/FinanceInvoiceReview.vue; src/frontend/features/finance/invoices/FinanceInvoiceRow.vue; src/frontend/features/finance/invoices/invoiceReview.ts; src/common/locales/en.json
source-anchors: tests/e2e/frontend-finance.spec.ts; tests/e2e/frontend-finance-p8.spec.ts; tests/integration/organizer-invoices.spec.ts; src/backend/modules/invoice/settlement/settlements.ts; src/backend/modules/invoice/calculation/coverage.ts; src/backend/migrations/1790985600000-AddInvoicePoolOrganizerOnlyState.ts; src/backend/modules/invoice/operations/takeovers.ts; tests/unit/invoice-presentation.spec.ts; src/backend/modules/invoice/wording.ts; src/backend/modules/invoice/locales/en.ts; src/backend/modules/invoice/calculation/calculation.ts; src/backend/modules/invoice/operations/poolOperations.ts; src/backend/modules/invoice/operations/invoiceOperations.ts; src/backend/modules/invoice/settlement/notifications.ts; src/backend/modules/invoice/operations/requests.ts; src/backend/modules/invoice/proofs/proofs.ts; src/backend/modules/invoice/reading/exports.ts; src/backend/modules/invoice/reading/presentation.ts; src/types/server/InvoicePoolTypes.d.ts; src/types/server/EmailTypes.d.ts; src/backend/migrations/1789689600000-AddInvoiceRetraction.ts; src/backend/migrations/1789603200000-AddOrganizerInvoices.ts; src/backend/modules/email.ts; src/backend/modules/lib/files/pdf.ts; src/backend/migrations/1789516800000-AddInvoiceShareRounding.ts; src/backend/modules/invoice/settlement/settlementEmail.ts; src/backend/migrations/1789430400000-AddInvoiceSettlementSnapshots.ts; src/backend/modules/invoice/calculation/distribution.ts; src/backend/migrations/1789344000000-AddInvoicePoolFactors.ts; src/backend/controller/eventPoolController.ts; src/backend/modules/database/services/EventInvoiceService.ts; src/backend/modules/database/entities/event/EventInvoice.ts; src/backend/modules/database/entities/event/EventInvoicePool.ts; src/backend/modules/database/entities/event/EventInvoiceShare.ts; src/backend/modules/database/entities/event/EventInvoiceSurcharge.ts; src/backend/modules/database/entities/event/EventPoolAssignment.ts; src/backend/modules/database/entities/event/EventPoolTakeover.ts; src/backend/modules/invoice/proofs/retention.ts; src/backend/modules/lib/files/fileCommons.ts; tests/integration/invoice-workflows.spec.ts; src/backend/controller/helpController.ts; tests/unit/help-documentation.spec.ts; src/frontend/features/finance/; src/common/locales/; src/frontend/
next-review: invoice-pool-visible-UI-or-behavior-change
-->

Invoice pools help an event group collect receipts, decide which costs count, and calculate who owes or is owed money. Surveyor records the calculation and settlement status; it does not collect money or initiate bank transfers.

## Choose your task

### Participant

- [Submit an invoice](#submit-an-invoice)
- [Check an invoice or close an accepted invoice](#check-your-invoice-history)
- [Retract an invoice awaiting review](#retract-an-invoice-awaiting-review)
- [Pay for another participant](#choose-whose-share-you-will-cover)
- [Understand your final share](#understand-your-final-share)

### Organizer

- [Create an invoice pool](#create-an-invoice-pool)
- [Choose participants, factors, and exemptions](#choose-participants-and-exemptions)
- [Manage takeovers](#manage-takeovers-for-the-group)
- [Add a participant-specific surcharge or rebate](#add-a-surcharge)
- [Add an organizer expense to the shared costs](#add-an-organizer-expense)
- [Review, correct, accept, or reject invoices](#review-submitted-invoices)
- [Stop or resume participant submissions](#stop-or-resume-participant-submissions)
- [Correct or reject an accepted or closed invoice](#correct-or-reject-an-accepted-or-closed-invoice)
- [Preview a calculation](#preview-a-calculation)
- [Close a pool and calculate shares](#close-the-pool-and-calculate-shares)
- [Correct a closed pool](#recalculate-a-closed-pool)
- [Roll back pending pool changes](#roll-back-pool-changes)
- [Send settlement emails](#send-settlement-emails)
- [Record payments and refunds](#record-whether-a-share-is-settled)
- [Export saved shares as a PDF](#export-saved-shares-as-a-pdf)

## First understand the two kinds of status

An invoice and its pool have separate lifecycles. **Closed invoice** and **closed pool** do not mean the same thing.

### Pool status

| Pool status | Meaning | Available work |
|---|---|---|
| **Open for invoices** | Costs and allocation rules are still being collected. No final shares have been frozen. | Assigned participants can submit invoices and manage their own takeovers. Organizers can change settings, assignments, factors, exemptions, takeovers, surcharges, and rebates, review participant invoices, and add organizer expenses. |
| **Organizer invoices only** | Participant submissions and participant takeover editing are unavailable; no final shares have been calculated yet. | Organizers can add and review costs, edit allocation inputs, select **Open participant invoices** to allow participant submissions, or preview and calculate shares. |
| **Closed** | Surveyor has generated one final share per payer from the accepted costs and allocation rules saved at the last calculation. | Participants can see their shares but cannot submit new invoices. Organizers can record settlement, correct settings, and add organizer expenses. Saved cost or allocation changes affect the shares only after **Recalculate pool**. |

Closing a pool does not delete it, and there is no ordinary **Reopen pool** or **Delete pool** control. **Recalculate pool** replaces the shares while the pool remains closed.
**Open for invoices** and **Organizer invoices only** are independent choices when creating a pool. Each can close
directly with **Close pool & calculate**; no additional pool state is required first.
**Close participant invoices** is a separate action before calculation: it stops participant submissions without
calculating shares, and can be reversed with **Open participant invoices**. A financially closed pool cannot reopen
participant submissions.

**Recalculation required** means saved calculation inputs have changed since the last calculation. Previously calculated shares stay visible, and organizers can still record payments against those amounts. Preview the new calculation, then apply it or roll back pending pool changes. Recorded payments are carried forward when recalculating.

### Invoice status

| Visible status | How it starts | What happens next | Included in pool costs? |
|---|---|---|---|
| **Awaiting review** | An assigned participant submits an invoice and proof to an open pool. | An organizer can **Accept** or **Reject** it. Its submitter can **Retract** it before review. | No. |
| **Accepted** | An organizer accepts an awaiting-review participant invoice or adds an organizer expense. | The attributed participant or an organizer can **Close** the invoice. Organizers can also **Correct** or **Reject from pool**, with confirmation. | Yes, using the accepted corrected amount when one exists. |
| **Rejected** | An organizer rejects an unreviewed invoice or removes an accepted or closed invoice from the pool. | Its record and proof remain in history. Submit a replacement if needed while the pool is open. | No. |
| **Closed** | The attributed participant or an organizer closes an accepted invoice. | Its record remains in history. Organizers can still **Correct** or **Reject from pool**, with confirmation. | Yes. |
| **Retracted** | The submitter withdraws an invoice that was awaiting review. | Its details and proof remain in history, with no further review action. Submit a replacement if needed while the pool is open. | No. |

Closing an accepted invoice records completion of its ordinary review; organizers can still confirm a later correction or rejection. Closing does **not** remove the cost, mark anyone’s share as paid, or close the pool. Both Accepted and Closed invoices remain included in pool costs.

## Who can use invoice-pool controls

### Participants

You can submit invoices or change your takeovers when all of the following are true:

1. You are registered for the event with the active profile.
2. The organizer assigned your registration to the pool, or the pool applies to all participants.
3. The pool is open for submission or takeover changes.

A participant can submit only their own invoice, retract only their own invoice awaiting review, change only the takeovers for which they are the payer, view only their own invoice history and proof, close only their own accepted invoice, and view only their own final share.

### Organizers

The event owner receives all event permissions. Another organizer needs:

- **Access Admin** to open **Event administration dashboard**.
- **Manage Assignments** to see and operate **Invoice pools**, including all invoices, proofs, assignments, takeovers, surcharges, shares, and settlement controls.

An organizer with these permissions can add shared pool expenses without registering as an event participant.

Grant **Manage Assignments** only to trusted organizers. Invoice descriptions and proofs can contain names, addresses, account details, purchase information, or other sensitive data. See [Permissions and Sharing](PERMISSIONS.md#delegate-a-limited-organizer) before delegating this work.

## Participant tasks

### Submit an invoice

Use this task when you paid an expense that should be considered in an event cost pool.

1. Open the event with the profile that is registered for it.
2. Open **Invoice pools & payments**.
3. Open **Submit an invoice & history**.
4. Under **Choose pool**, select the open pool for this cost.
5. Enter a positive **Amount**. The smallest value accepted by the form is `0.01`.
6. Enter an optional **Description** that helps the organizer identify the cost.
7. Under **Proof (image or PDF)**, select one proof file.
8. Select **Submit invoice**.

The form immediately shows submission status and prevents another submission while this one is running. When upload progress is available, the percentage measures the proof transfer; it does not mean the invoice has been saved yet. After transfer, wait for the saving confirmation. A longer request displays further status messages.

Keep the page open until success is confirmed. If the connection fails and Surveyor cannot confirm the result, select **Check invoice history** and inspect the saved entries; your invoice may already have been saved. After checking, select **I have checked the invoice history** before starting another submission. This clears the held amount, description and proof; it does not retry the uncertain invoice. If a field is invalid, correct the form and submit again. You can receive an upload confirmation before the email arrives.

The proof is required. Surveyor accepts JPEG, PNG, GIF, or PDF files up to 10 MiB. Use a clear receipt, invoice, or payment record, but include only the personal and financial information needed for the organizer to verify the cost.

After Surveyor confirms submission, the saved invoice appears in history without leaving the page. The completed amount, description, and proof fields become blank; an available selected pool stays selected. Other unfinished forms remain available. If the following read fails, the saved confirmation remains valid: use **Refresh** to load the current history before deciding whether another invoice is needed.

After a successful submission:

- The saved invoice appears in the refreshed **Your invoice history** as **Awaiting review**.
- Surveyor assigns it an invoice number.
- The organizer can view the submitted amount, description, and proof.
- Surveyor sends **Invoice submitted** to the email address attached to your account or guest profile, when an address is available and email delivery is configured.

Surveyor does not notify organizers by email about each new submission. They review new entries in **Invoice administration**.

#### No open pool is available

**No open pools for submissions right now.** means that you are not assigned to an open pool. Confirm that you are using the registered profile, then ask an organizer whether participant submissions have been stopped, the pool has been calculated and closed, or your registration needs to be assigned.

### Check your invoice history

Open **Invoice pools & payments** → **Submit an invoice & history**. **Your invoice history** shows all invoices submitted by the active registration, including invoices from pools that are now closed.

For each invoice you can see:

- Invoice number and submission date.
- Pool name.
- Current or corrected amount.
- Current or corrected description.
- Status and any rejection reason.
- **View proof**.
- **Close**, only while the invoice is Accepted.
- **Retract**, only while the invoice is Awaiting review.

The original amount and description remain visible when an organizer records a correction, including a later correction to an Accepted or Closed invoice.

Use **Search invoices** to search the invoice number, pool, amount, description, correction, or rejection reason. Use **All statuses** to filter Awaiting review, Accepted, Rejected, Closed, or Retracted entries. Choose 25, 50, or 100 rows per page and use **Previous** or **Next** for a longer history.

#### What to do for each status

- **Awaiting review:** wait for an organizer, or select **Retract** if you submitted the wrong invoice. You cannot edit its original details or delete its history.
- **Accepted:** review the amount and any correction in **Your invoice history**. Select **Close** when the accepted invoice needs no further review discussion. Check the invoice number in **Confirm invoice action**, then select **Close** to confirm.
- **Rejected:** read the reason. Contact an organizer when clarification is needed, then submit a replacement while the pool is open. The rejected record and proof remain in history.
- **Closed:** no further invoice action is required. The cost remains included in pool totals.
- **Retracted:** the invoice is excluded from review and costs. Submit a new invoice if a replacement is needed and the pool remains open.

When your profile has an email address, Surveyor sends a message after acceptance, correction, rejection, closure, or your retraction. The acceptance email states the effective accepted amount and any organizer correction. The rejection email includes the reason.

### Retract an invoice awaiting review

1. Find your invoice in **Your invoice history**.
2. Select **Retract** on an **Awaiting review** invoice.
3. Check the invoice in **Retract invoice**, then select **Confirm retraction**.

The invoice becomes **Retracted** and keeps its details and proof in history. It no longer awaits an organizer's decision. You can retract your own unreviewed invoice even after pool closure; it was never included in calculated costs, so retraction does not change the saved shares or payments. It does not reopen the pool for a replacement upload.

If an organizer already reviewed it or the pool changed while the dialog was open, cancel the review and select **Refresh** in **Invoice pools & payments**. Check the current status before opening another review. Accepted or Closed invoices need an organizer's correction or rejection instead.

### Choose whose share you will cover

A takeover means that one participant, the **payer**, accepts the final share of another participant, the **beneficiary**. The beneficiary’s base amount, surcharges, rebates, and invoice credit are combined into the payer’s result. Any money the beneficiary already settled remains with them and can produce a separate refund or balance after recalculation.

To set your own takeovers before the pool closes:

1. Open **Invoice pools & payments**.
2. Find **Takeovers** and the open pool.
3. Select **Manage takeovers**.
4. Search for or select each participant whose share you will cover.
5. Select **Save changes**.

Rules:

- You cannot cover yourself.
- One beneficiary can have only one payer.
- A participant whose share is already covered cannot also cover somebody else.
- You cannot replace another payer’s existing claim yourself; ask an organizer to reassign it.
- Only people assigned to the same pool can be selected.
- Participant takeover controls are available only while the pool is open.

Each payer has a row with name badges for the participants they cover. Use **Search takeovers** to find either name; matching covered participants appear even when their badges were hidden in a longer list. The expansion button includes the group size: for example, **Show all 8** reveals all eight beneficiaries. **Show fewer** returns to the compact view. Use **Previous** and **Next** for more payers. When email addresses are available, Surveyor emails both the payer and beneficiary after a takeover is added or removed and identifies who made the change.

A takeover is a calculation instruction, not a payment. It takes effect when the organizer closes or recalculates the pool.

### Understand your final share

After the organizer closes a pool, **Your pool shares** lists your saved shares across pools. Each row shows the pool,
signed **Calculated balance**, and payment status; phones and tablets show the same information as cards. The amount
stays visible after payment or refund. Read the status to see what you need to do:

- **Payment due:** you must pay the positive calculated balance.
- **Refund due:** you must receive the negative calculated balance as a refund.
- **Paid:** the organizer recorded your payment.
- **Refunded:** the organizer recorded your refund; its amount stays negative.
- **No payment:** the calculated balance is zero.

Use **Search pools or calculation notes**, **Filter share status**, **Sort pools**, **Shares per page**, **Previous**,
and **Next** to find a share, including when the event has many pools. Select **View breakdown** in its row to open
the read-only dialog. It shows applicable components, your actual **Calculation explanation**, and separate original
**Saved calculation notes**. Unused adjustments or credits and repeated derived amounts are omitted.

| Field | Meaning |
|---|---|
| **Base share** | Your automatic portion of the base to distribute, weighted by attendance and your pool-specific factor, plus the portions of people you cover. |
| **Adjustments** | Signed surcharges or rebates assigned to you or people you cover. Negative amounts reduce the share. |
| **Invoice credit** | Counted invoices attributed to you or people you cover when **Deduct submitter invoices from their share** is enabled, including organizer-entered invoices assigned to the participant who paid. |
| **Previously settled** | Signed transfers carried from earlier calculations: positive payments received from the payer, or negative refunds paid to the payer. |
| **Calculated balance** | Base share, plus applicable adjustments, minus invoice credit and previously settled money. This is the primary amount and stays visible after settlement. |
| **Calculation explanation** | Formatted arithmetic for your own share and every participant you cover, with named inputs and the final saved balance. |
| **Saved calculation notes** | Actual attendance, factors, exemptions, takeovers, adjustments, and invoice credit recorded with the calculation. These facts are separate from the arithmetic explanation. |

For example, a calculated balance of `-25.00` has **Refund due** before recording and **Refunded**
after recording. The primary amount remains `-25.00`.

Your **Calculation explanation** uses your name and the names of participants you cover. When you cover others,
their count and names appear before the individual calculations. It shows each actual base
share, with attendance in nights, inclusive days, or participants and any **Share factor** explicitly named, then
combines covered base shares and applies relevant adjustments, invoice credits, and previously settled money.
The result is your saved calculated balance. Covered participants retain their own factor and rounding before their
shares are combined. Unrelated payers' calculations are excluded.

If you are exempt or have no automatic distribution weight, and nobody you cover has positive automatic weight,
the explanation stays short: it shows the exemption or zero-weight inputs, any fixed adjustments and credits, and
your saved balance. Shared cost and divisor steps remain when they explain an eligible participant you cover.

The explanation includes only features used by this pool. Redistributed surcharges reduce the base to distribute;
redistributed rebates increase it. On-top surcharges or rebates leave the base unchanged and change the full total
and the affected payer's result. Used surcharge and rebate totals remain separate even when they cancel each other.
These inputs belong to the saved calculation even when current settings or attendance have changed. Older calculations
retain their amounts and notes; any unavailable saved inputs are identified rather than reconstructed from current edits.

**Record payment** and **Record refund** record transfers already completed outside Surveyor. Surveyor does not
charge a card, send a transfer, or prove that money changed hands. Organizers review the signed calculated balance
and confirm. Cancelling or dismissing the review leaves the saved state unchanged.

Calculation emails and PDFs use the same labels, signed calculated balance, and explicit payment/refund status.
Recording or undoing a transfer also generates a status email when an address is available. Emails address the
recipient by name in both the greeting and the To field.

## Organizer tasks

Use **Invoice pools** in the event administration dashboard to create pools, edit their inputs, record expenses and review invoices. Each editing dialog has its own save action. Saving refreshes the saved information without reloading the page; wait for confirmation before leaving. **Close** asks before discarding unfinished changes, and **Discard edits** restores that form's saved values.

Calculation previews, closing or recalculating a pool, restoring saved pool settings, settlement emails, and recording payments or refunds are available in the same pool. Save each unfinished editing dialog before calculating.

### Create an invoice pool

1. Open the event.
2. Select **Event administration dashboard**.
3. Find **Invoice pools**.
4. Select **Create pool**.
5. Complete **Create a new pool**.
   Choose **Invoice submissions** as **Open for invoices** or **Organizer invoices only**.
6. Select **Add pool**.

#### Creation fields

| Field | Purpose |
|---|---|
| **Pool name** | Required name, up to 255 characters. Choose a name participants can recognize in the submission list. |
| **Invoice submissions** | **Open for invoices** allows assigned participants to submit invoices and edit their takeovers; this is the default. **Organizer invoices only** starts directly with organizer-entered costs and organizer control of takeovers. Both choices allow organizer review and direct calculation. |
| **Share distribution mode** | Chooses how the distributable total is divided when the pool closes. |
| **Round base shares up** | Rounds every participant's base amount up to the next cent. Clear it to round down. Equal weighted shares always receive the same base amount; a small total surplus or shortfall is shown in the calculation preview. Enabled initially. |
| **Description** | Optional explanation of which expenses belong in the pool. |
| **Assign to all participants** | Includes every current and future event registration. This is selected initially. |
| **Make this the default pool** | Automatically assigns each future event registration while allowing the organizer to choose the current participants separately. |
| **Deduct submitter invoices from their share** | Credits a participant’s accepted invoices against the final share of that participant or their covering payer. This is selected initially. |
| **Limit to participants (disabled when assigned to all)** | Selects current registrations when **Assign to all participants** is off. |

The pool starts in your chosen **Invoice submissions** state; **Open for invoices** is selected by default.
Choose its name carefully; the settings dialog edits the description and distribution mode. Expand the pool to see
its summary and invoice ledger. Use **Pool settings**, **Participants & factors**, **Surcharges & rebates**, and
**Manage takeovers** for focused editing dialogs.

In **Pool settings**, change the description, distribution mode, **Round base shares up**, or **Send calculation emails automatically**, then select **Save pool settings**. Changing rounding requires recalculation for a closed pool. The email switch sets the default for future calculations; you can override it for an individual calculation. Save each dialog before previewing or calculating. Saving one dialog does not save changes in another.

#### Distribution modes

| Visible choice | Calculation |
|---|---|
| **Distribute among participants** | Starts each non-exempt assigned participant with weight 1, then multiplies by their factor. Equal factors give an equal split. |
| **Distribute among days attended** | Multiplies inclusive attendance days by each participant’s factor. |
| **Distribute among nights stayed** | Multiplies nights between arrival and departure by each participant’s factor. A same-day registration contributes zero nights. |

Check participant attendance dates before using days or nights. A later attendance correction changes the result only after the pool is first closed or explicitly recalculated.

### Stop or resume participant submissions

Use these controls to change whether participants can submit invoices before the pool is calculated and closed.

1. Open the uncalculated pool.
2. Select **Close participant invoices**.
3. Under **Confirm invoice action**, check the pool name and select **Close participant invoices**.

The pool shows **Organizer invoices only**. Participants can no longer submit invoices or edit takeovers; their
existing invoice history remains available. Organizers can still add expenses, review invoices, change allocation
inputs, and preview or calculate shares. This action keeps the existing costs and settings and does not calculate
shares or record settlements.

To allow participant submissions before calculation, select **Open participant invoices**, check the pool name under
**Confirm invoice action**, and select **Open participant invoices** again. This also
works for a pool created directly as **Organizer invoices only**. The pool becomes **Open for invoices**.
Save or discard any open editing drafts first. If the pool changes while you review
the action, reload and check its current state before trying again. Once **Close pool & calculate** has made the pool
**Closed**, participant submissions cannot reopen.

### Understand the pool totals

Closed-pool headers keep **Full pool total**, **Payments due**, and signed **Refunds due** visible. Expand the pool for
context, including **Base to distribute** when redistributed adjustments are used. **Calculation breakdown** separates
used surcharges and rebates by their redistribution mode, even when they cancel to zero, and retains relevant invoice
and settlement totals as labelled numbers. It also lists the assigned participant count and applicable total days or
nights, eligible units, exemptions, and factor-weighted total weight. It contains figures only; **Example calculation**
contains the explanation and arithmetic. These figures describe the whole pool, not just an example participant.
The two due totals remain visible as zero when all saved shares are settled. Distribution settings
are available in **Pool settings** and **Participants & factors**. Expand the separate **Example calculation** to see
how the pool totals and base are calculated, followed by an anonymous participant's calculation when one applies.
Each payer's **View breakdown** explains their concrete saved share.

| Display | What it contains |
|---|---|
| **Invoice costs** | Effective amounts of Accepted and Closed invoices counted as shared costs. |
| **Accepted invoice costs** | Counted invoices still marked Accepted, rather than Closed. Awaiting-review submissions are excluded. Closing an invoice does not settle a share. |
| **Base to distribute** | Invoice costs minus signed redistributed adjustments, before rounding and participant-specific adjustments or credits. |
| **Redistributed surcharges** | Positive amounts assigned to specific participants and subtracted from the shared base. They do not change the full total. |
| **Redistributed rebates** | Negative amounts assigned to specific participants. Subtracting them increases the shared base without changing the full total. |
| **On-top surcharges** | Positive amounts added after the base split. They increase the full total without changing other base shares. |
| **On-top rebates** | Negative amounts applied after the base split. They reduce the full total without changing other base shares. |
| **Full pool total** | Effective Accepted and Closed invoice amounts plus on-top adjustments. Awaiting-review, Rejected, and Retracted invoices are excluded. Redistributed adjustments do not change this total. |
| **Payments due** | Positive remaining balances. |
| **Refunds due** | Negative remaining balances, displayed with their negative sign. |
| **Invoice credit** | Counted registration-attributed invoices deducted from saved payer shares, including organizer-entered invoices assigned to the participant who paid. |
| **Previously settled** | Signed credits carried from earlier calculations. |
| **Payments received** | Positive calculated balances recorded as paid in this saved calculation. |
| **Refunds paid** | Negative calculated balances recorded as refunded in this saved calculation. |
| **Rounding difference** | A nonzero surplus or shortfall caused by rounding each participant's base share. |

Unused contextual totals are omitted. A current closed calculation does not repeat cost amounts already listed in
its saved breakdown; applicable **Accepted invoice costs** and settlement totals remain. Open pools, stale calculations,
and older calculations with unavailable saved cost inputs retain the relevant current cost details. When invoice costs,
the base to distribute, and the full pool total are equal in an ordinary pool without adjustments, one cost figure is
shown; **Example calculation** explains the equality. Used adjustments retain the relevant cost scopes even when their
amounts coincide. An older calculation without saved numeric inputs shows **Saved calculation inputs: Not saved**;
known historical amounts remain available, while an unprovable **Full pool total** is marked **Unavailable**.
Pool totals update as invoices are reviewed, adjustments change, and settlement markers change. In a stale closed pool,
**Current pool costs** and **Saved settlement totals** distinguish newer inputs
from the saved calculation. **Recalculation required** identifies saved calculation changes; preview them before
recalculating or rolling them back. Payments due and refunds due reflect saved shares and their current settlement
state until recalculation. Received/refunded totals describe this calculation only; **Previously settled** retains
carried credits separately, including zero when positive and negative carried credits cancel. These totals are not a
complete chronological transfer history. Automatic retention has a separate exception described below.

### Choose participants and exemptions

Open a pool and select **Participants & factors**.

1. Select or clear **Assign to all participants**.
2. Select or clear **Default for new participants**.
3. Select or clear **Deduct submitter invoices from their share**.
4. Use **Search participants** when the event has a long registration list.
5. Select each included registration when the pool is not assigned to all.
6. Set each included participant’s **Share factor**, or leave it at `1`.
7. Select **Exempt** where appropriate.
8. Select **Save participants & factors**. This is available in all pool statuses.

Each factor belongs to this participant in this pool. `1.5` gives 50% more weight than `1`; `0.5` gives half the weight. Factors multiply the selected attendance weight before the total is divided. They do not multiply surcharges, rebates, or invoice credits, and do not increase the total cost of the pool. For example, a 120.00 equal-distribution pool with factors `1`, `1.5`, and `0.5` gives base shares of 40.00, 60.00, and 20.00.

Factors can be from `0` to `1000`, with up to four decimal places. Factor `0` gives no automatic base share. At least one participant needs a positive effective weight when a nonzero shared amount must be distributed. In nights mode, check that someone has at least one night. Exemptions always suppress the base share, regardless of factor.

The two automatic assignment switches are different:

- **Assign to all participants** makes the pool apply to every event registration, including registrations created later.
- **Default for new participants** adds future registrations automatically but does not force every existing registration into the pool.

An exempt participant remains assigned to the pool but receives no automatic Base share. They can still have a surcharge, a rebate, an invoice credit, or a takeover relationship. Their final result can therefore be positive, zero, or negative.

Removing a participant from a pool also removes incompatible takeovers and adjustments for registrations no longer in the pool. Review the adjustment list after changing the assignment scope.

For a closed pool, save the dialog first. The pool then requires recalculation; the previous shares stay unchanged until you explicitly recalculate.

### Manage takeovers for the group

An organizer can establish or reassign coverage for any payer in the pool.

**Takeovers** lists each payer beside badges for the participants they cover. **Search takeovers** finds a payer or covered participant, including beneficiaries beyond the initial six badges. Select the expansion button, for example **Show all 8**, to inspect a longer group and **Show fewer** to collapse it; long badge lists scroll within their row. Choose 10, 25, or 50 payers per page and use **Previous** or **Next** to move through the list.

Select **Edit** in a payer's row to change their coverage. **Manage takeovers** also lets you choose any payer. The editing dialog shows selected coverage and explains unavailable choices. Long lists scroll inside the dialog while **Save changes** remains reachable.

If saving succeeds but the saved coverage cannot be refreshed, your confirmed selection remains available after closing and reopening the dialog. Choosing another payer first refreshes the saved coverage; if that read fails, the current payer stays selected.

1. Open the pool.
2. Select **Manage takeovers** from the pool’s controls.
3. Choose the **Payer**.
4. Use **Search participants** if needed.
5. Select the beneficiaries this payer covers.
6. Select **Save changes**.

The same rules apply as in participant self-service: no self-coverage, one payer per beneficiary, and a covered participant cannot cover somebody else. Organizer reassignment removes the previous payer’s mapping and creates the new one.

Before shares are calculated, changes send **Invoice takeovers updated** to affected payers and beneficiaries when
their profiles have email addresses. The message names the event, pool, actor, and added or removed coverage.

After closure, **Takeovers** first shows the coverage used by the saved calculation. Organizer edits appear separately
under **Pending takeover changes** and leave saved shares unchanged. **Takeover changes pending** also appears in
the collapsed pool header and beside those edits. Participants are notified only after a successful
**Apply recalculation**, using the difference between the previous applied coverage and the final new coverage.
Intermediate edits, a failed calculation, or **Roll back pool changes** send no coverage notification. This notification
is independent of **Email participants after this calculation**. Older calculations without saved coverage evidence
identify that absence instead of displaying pending edits as applied coverage. They establish a coverage baseline on
their next successful calculation without guessing which responsibilities changed before it. Their editable current
choices appear under **Takeovers for next calculation**.

### Add a surcharge

Select **Surcharges & rebates** for a fixed participant-specific adjustment.

1. Select the **Participant**.
2. Under **Amount (negative for a rebate)**, enter a positive surcharge or a negative rebate, such as `-15.00`. Zero is not an adjustment; use at most two decimal places.
3. Enter a required **Note** explaining the adjustment.
4. Decide whether **Redistribute within pool** applies.
5. Select **Add surcharge or rebate**.

The two adjustment modes behave differently:

- **Redistribute within pool** selected: the signed adjustment is subtracted from the shared amount, then added to the participant or covering payer. A redistributed surcharge reduces the shared remainder; a redistributed rebate increases it. The full pool total stays the same.
- **Redistribute within pool** cleared: the on-top surcharge or rebate is applied directly to the participant or covering payer after the split and labelled **On-top surcharge / rebate** in the adjustment list. Other base shares stay the same. An on-top surcharge increases the full total; an on-top rebate reduces it, so the organizer must account for the funding of that rebate outside the shared costs.

For example, split 100.00 equally between two participants with invoice credits disabled. A redistributed `-10.00` rebate for one participant makes the shared remainder 110.00: each base is 55.00, then the rebate leaves totals of 45.00 and 55.00. With redistribution cleared, the totals are 40.00 and 50.00. Factors affect the base split in either case; the fixed rebate is applied afterward.

Use **Remove** on an incorrect adjustment. Under **Confirm invoice action**, check the named participant and select **Remove adjustment**, then add its replacement. **Cancel** returns to the adjustment form. Removing a saved adjustment keeps any unfinished new adjustment available. The note is shown in share details, so write it for the participant who will read the final calculation.

Adjustments can be added or removed after closure. Each saved change requires **Recalculate pool** before it affects the share rows. Review all adjustments before recalculating.

### Add an organizer expense

Use **Add invoice / amount** for a cost that belongs in the shared pool, such as a venue bill paid outside the participant
invoice workflow. You do not need an event registration to record it. You can leave the cost unassigned or identify
the participant who paid.

1. Open the pool under **Invoice pools**.
2. Select **Add invoice / amount**.
3. Enter a positive **Amount** with at most two decimal places.
4. Under **Paid by participant (optional)**, select the participant who paid, or keep **No participant — shared pool expense**.
5. Enter a required **Description** explaining the cost.
6. Under **Proof (optional)**, attach a receipt or invoice when available.
7. Select **Add expense** and wait for confirmation.

The invoice is immediately **Accepted** and included in pool costs in every pool state. The ledger shows the selected
participant, or **Pool expense** when unassigned, alongside **Recorded by** with the organizer's name. The participant
who paid and the organizer who recorded it are separate. When no proof was supplied, it shows **No proof attached**.
Proof remains optional for either choice and uses the same supported file types and 10 MiB limit as participant proofs.
Adding the invoice sends no creation email.

A confirmed validation error keeps your entries and selected proof available for correction. If Surveyor cannot confirm whether the cost was saved, the form stays locked. Select **Check invoice history** to load the saved invoices in the dialog, inspect them, then select **I have checked the invoice history**. This clears the retained form entries without submitting them again. A lost response does not mean the cost was rejected; check the saved history before deciding whether another expense is needed.

The selector contains existing participants assigned to this pool; it does not add someone to the event or pool.
When **Deduct submitter invoices from their share** is enabled, an attributed invoice reduces that participant's share
or their covering payer's share. It also appears in the selected participant's **Your invoice history**, with access to
its receipt and the existing **Close** action on an Accepted invoice. The unassigned default creates no personal invoice
credit or participant history entry, including for an organizer who attends the event. Recorder identity alone never
determines reimbursement or receipt ownership.

You can add an organizer expense to a closed pool. Its saved shares and payments stay unchanged, and **Recalculation required** appears; preview and apply **Recalculate pool** to include the new cost. **Roll back pool changes** does not remove the saved expense or reverse its acceptance.

### Review submitted invoices

Open the pool under **Invoice pools**, then expand **Invoices** if it is collapsed to reach **Invoice administration**. The invoice count appears in the disclosure heading. Newest submissions appear first.

Use:

- **Search invoices** to search invoice number, participant name or email, amounts, descriptions, corrections, or rejection reasons.
- **All statuses** to filter Awaiting review, Accepted, Rejected, Closed, or Retracted invoices.
- 25, 50, or 100 rows per page.
- **Previous** and **Next** to move through longer ledgers.

For each participant submission, compare **Submitted details** with **View proof**. Enter any correction or rejection reason under **Organizer review**, then select **Accept** or **Reject** to open the final confirmation. **Participant / source** shows participant
attribution separately from an organizer's **Recorded by** label. Organizer-entered invoices are already Accepted,
can have no proof, and show **Pool expense** when no participant was selected.

#### Accept without correction

1. Leave **Corrected amount** and **Corrected description** empty in the invoice row.
2. Select **Accept** on the invoice.
3. Review the invoice and amount in **Confirm invoice action**, then select **Accept**.

The submitted amount and description become the effective accepted values.

#### Accept with a correction

1. In the invoice row, enter a positive **Corrected amount** when the accepted total differs from the submitted amount.
2. Enter a **Corrected description** when the accepted explanation should differ. It can contain up to 4,000 characters.
3. Select **Accept** on the invoice.
4. Review the invoice and corrected amount in **Confirm invoice action**, then select **Accept**.

Surveyor preserves the original submission and displays it beside the correction. The corrected amount is used for pool totals, invoice credit, and final shares. A blank corrected field keeps the corresponding submitted value.

#### Reject

1. Enter a **Rejection reason** in the invoice row. It is required and can contain up to 4,000 characters.
2. Select **Reject** on the invoice.
3. Review the invoice in **Confirm invoice action**, then select **Reject**.

The invoice becomes Rejected. It is excluded from totals but remains in both the organizer ledger and the submitter’s history with the reason and proof.

#### Close an accepted invoice

Select **Close** on an Accepted invoice when its review record is finished, review the invoice and amount in **Confirm invoice action**, then select **Close**. The invoice becomes Closed but remains included in **Full pool total** and in the final share calculation. The action does not settle a participant share.

The attributed participant may also close their own Accepted invoice from **Your invoice history**, including one
recorded for them by an organizer.

#### Correct or reject an accepted or closed invoice

These actions apply to both participant invoices and organizer expenses, including in a closed pool.

To correct a counted cost:

1. Select **Correct** on an Accepted or Closed invoice.
2. In **Correct invoice**, check the effective **Amount** and **Description**, then enter a positive corrected amount or revise the description.
3. Select **Continue**.
4. Review **Confirm invoice change**, then select **Confirm correction**. **Back to edit** returns to the fields.

The original submission and proof are preserved. The corrected amount and description become the effective values, and the invoice keeps its Accepted or Closed status. Clearing the correction description restores the original description.

To remove a counted cost, select **Reject from pool**, enter a required **Rejection reason** in **Reject invoice from pool**, then select **Continue** and **Confirm rejection**. The invoice becomes Rejected and is excluded from pool costs and personal invoice credit. Its original details, proof, and existing correction remain in history.

For a closed pool, either change requires **Recalculate pool**. Existing shares and payments remain saved until you preview and apply the new calculation, which carries prior settlements forward. **Roll back pool changes** does not undo invoice corrections or rejections. If the pool changed after you opened the dialog, cancel the review, use **Refresh**, and reopen the invoice to review it again before confirming.

#### Notifications and late review

When the attributed participant has an email address, Surveyor sends an acceptance, rejection, or closure message
with the organizer's displayed actor label. For an organizer-entered invoice, these existing review notifications
follow the selected participant rather than the recorder. The saved review is confirmed without waiting for email
delivery. If another organizer has already reviewed the same invoice, reload its saved status before taking another
action. Review actions remain available for an Awaiting-review invoice even if the pool has already been closed.
Accepting a cost after pool closure requires **Recalculate pool** before the new cost is represented in the frozen shares.

Resolve or consciously exclude every Awaiting-review invoice before closing the pool whenever possible. Closing a pool ignores Awaiting-review, Rejected, and Retracted invoices.

### Preview a calculation

1. Save the settings, participant factors, adjustments, and takeovers you want to use.
2. Select **Preview calculation**, or **Recalculate pool** for a closed pool.
3. Expand **Calculation breakdown** to review the pool's contextual numbers. Expand the separate **Example calculation** for the arithmetic, then check each payer's applicable components and Calculated balance.
4. Close the dialog to make further edits, or confirm the calculation when the amounts are correct.

Preview does not save shares, close the pool, change payment markers, or send emails. It uses the same calculation and settlement-credit rules as the final action. If someone changes inputs or records a payment after the preview, refresh the preview before applying it.

Wait for the preview to finish loading before applying it. **Refresh preview** loads the latest saved inputs; it does not submit unfinished edits. If an editing dialog still has unsaved changes, save it or select **Discard edits**, then refresh the preview. After a rejected calculation, load and review another preview before confirming again.

**Calculation breakdown** lists contextual numbers: saved cost amounts, the assigned participant count, applicable
days or nights, eligible units, exemptions, and total weight, alongside used surcharge and rebate categories and
relevant settlement totals. It contains no formulas or explanatory paragraphs. The separate, collapsed
**Example calculation** explains the total and base first, then shows a qualifying anonymous payer's arithmetic and
the rounding direction. If no payer qualifies, available saved cost arithmetic can still explain the pool totals
without introducing a person. Opposing surcharge and rebate totals remain visible even when their net effect is zero.
Duplicate amounts are omitted.
**Rounding difference** shows the small surplus or shortfall caused by the selected rounding direction. For example,
splitting 100.00 equally three ways gives 33.34 each when rounding up (100.02 total), or 33.33 each when rounding down
(99.99 total). Surveyor does not give otherwise equal participants different cents to force a matching total.

Rounding applies to each participant's base before takeover groups are combined. Surcharges, rebates, and invoice reimbursements keep their entered cent amounts. For negative base amounts, rounding up moves toward the greater amount: −33.333 becomes −33.33; rounding down gives −33.34.

#### Reconcile costs and reimbursements

**Full pool total** is the counted invoice cost plus signed on-top surcharges or rebates. **Base to distribute** is the
shared amount after redistributed surcharges or rebates have been taken into account. Redistribution changes who pays
the existing invoice cost; it does not change the full pool total. On-top adjustments change the full pool total and
the affected participant's balance while leaving the shared base unchanged. Without either adjustment mode, the relevant
amounts are equal. **Calculation breakdown** shows one cost figure; **Example calculation** explains the relationship.

The cost of the pool and the transfers still needed are different amounts. When **Deduct submitter invoices from their
share** is selected, invoice credits reduce each submitter's balance or their covering payer's balance. For example,
a base share of `80.00` and an invoice credit of `100.00` produce a calculated balance of `-20.00`: a refund to that payer.
Previously settled payments or refunds also affect the calculated balance, and are shown when applicable.

Factors and attendance decide each base portion; takeovers combine those portions and their adjustments. Check
exemptions, factors, attendance dates, and the participant selected for each adjustment when a result differs from
your expectation. After calculation, **View breakdown** retains the full signed trace for each payer.

### Close the pool and calculate shares

This final calculation is available from **Open for invoices** and **Organizer invoices only**. It creates saved
shares and closes the pool; stopping participant submissions alone does neither.

Before selecting **Preview calculation**, verify:

1. Every intended participant is assigned.
2. Attendance dates are correct for days or nights distribution.
3. Factors and exemptions are correct.
4. Takeovers are correct.
5. Surcharges, rebates, and their redistribution mode are correct.
6. Every intended invoice is Accepted or Closed.
7. **Deduct submitter invoices from their share** has the intended setting.

Then:

1. Save each editing dialog.
2. Select **Preview calculation**.
3. Review the calculation preview and the **Email participants after this calculation** switch.
4. Select **Close pool & calculate**.

Wait for confirmation while the controls are locked. The saved pool and shares update on the same page. If the calculation is confirmed but the following read fails, the calculation remains saved; close the dialog and use **Refresh**. If the result cannot be confirmed, select **Refresh**, inspect the current saved pool status and shares, then select **I have checked the saved shares**. Inspection does not repeat the calculation or send more emails.

At least one participant must be assigned. Surveyor then:

- Selects Accepted and Closed invoices and ignores Awaiting-review, Rejected, and Retracted invoices.
- Calculates the distributable total after signed redistributed adjustments.
- Divides the Base share by participant, inclusive-day, or night weights multiplied by individual factors.
- Gives exempt participants no automatic Base share.
- Adds participant-specific surcharges and negative rebates after the weighted split.
- Applies invoice credits when enabled.
- Combines beneficiaries into their covering payer.
- Creates one share row for each resulting payer.
- Shows **Payment due** for positive balances, **Refund due** for negative balances, and **No payment** for zero balances.
- Marks the pool **Closed**.
- Emails payers with an email address if **Email participants after this calculation** is selected.

The preview uses the same **Example calculation** as the organizer pool view and PDF. It explains the saved pool totals
and base, then shows an anonymous example of a person who owes a payment, including any applicable factors, adjustments
or credits. If the example payer covers other participants, the introduction states how many. Refunds, exempt payers
and zero balances are not shown as ordinary payment examples. When no suitable payment example is available, the
explanation can show the pool totals alone. Older calculations keep their available amounts and notes; some explanation
values may be unavailable. Current settings do not replace missing information from an earlier calculation.
Applicable adjustments, invoice credits, and previously settled amounts explain the calculated balance. **Payments due**
and signed **Refunds due** show how much must be collected or paid out; they are retained alongside applicable cost details.

A takeover combines the beneficiary’s already calculated Base share, adjustments, and Invoice credit into the payer’s row. The beneficiary keeps their own factor; the payer’s factor is not applied again. Each participant's Base is rounded consistently in the direction chosen by **Round base shares up**. The resulting surplus or shortfall remains visible in the preview.

### Recalculate a closed pool

Use **Recalculate pool** after settings, assignments, factors, exemptions, takeovers, surcharges, rebates, attendance dates, or accepted invoices changed. You can continue recording payments against the saved shares while the pool shows **Recalculation required**.

1. Correct and save the inputs.
2. Use **Record payment** or **Record refund** to record transfers already completed against the saved calculated balances.
3. Select **Recalculate pool** and review the preview.
4. Choose whether to **Email participants after this calculation**.
5. Select **Apply recalculation**.

Previously settled money becomes a credit against the new calculation. For example, someone who paid 100.00 and now owes a calculated share of 120.00 gets a **Calculated balance** of `20.00`. If the new calculated share is 80.00, their calculated balance is a refund of `-20.00`. If the old share had no recorded settlement, its amount is replaced by the newly calculated balance.

The credit carries across repeated recalculations exactly once. After settlement of the additional 20.00 is recorded, a later calculated share of 130.00 leaves 10.00 to pay. Refunds work the same way: a previously settled refund of `-30.00` against a revised refund of `-20.00` leaves `10.00` to collect back.

Payments stay with the person who made or received them. If a takeover changes the payer, or someone is removed from this pool but remains registered for the event, that person's existing payment can appear as a separate refund share. It is not silently transferred to another payer.

If a participant with recorded payments or refunds becomes exempt or covered by someone else, their saved share
shows **Exempt · settlement retained** or **Covered by … · settlement retained** while a correcting transfer is needed.
Record that refund or repayment, then recalculate to apply it. When the carried credit reaches zero, the indicator
clears: an exempt participant keeps their ordinary zero share and **Own share** caption; a former payer covered by
someone else no longer needs a separate row. These indicators describe the saved calculation; pending changes do not
replace them. The participant receives a **Your payment responsibility changed** email when
recalculation applies the exemption or changed coverage, even when general calculation emails are disabled.
Previously settled credits remain signed net amounts, rather than a complete chronological transfer ledger.

The pool stays closed and invoice reviews are unchanged. A failed calculation preserves the old shares and payments. If the inputs or payments have changed, refresh the preview before applying it. Save or **Discard edits** in open dialogs before calculating.

### Roll back pool changes

Use **Roll back pool changes** when you want to keep the last calculation instead of applying saved pool edits.

1. Open the closed pool marked **Recalculation required**.
2. Select **Roll back pool changes** and read the confirmation.
3. Select **Restore last calculated settings**, read the result, then select **Close**.

Rollback restores the pool's description, distribution settings, rounding direction, email preference, assignments, factors, exemptions, surcharges/rebates, and takeovers from its last successful calculation. Existing shares and recorded payments are preserved. No calculation, settlement, or takeover email is sent.

Rollback does not undo changes to event registrations, attendance dates, invoice reviews or organizer expenses. It does not erase a saved organizer expense or recreate deleted participants. If those details changed since the last calculation, the pool may still require recalculation after its settings are restored. Review the result message.

Wait for the result before another action. If the result cannot be confirmed, select **Refresh**, inspect the saved pool totals and shares, then select **I have checked the saved shares**. This inspection does not repeat rollback. A confirmed restoration remains saved if the following read fails; close the completed review and refresh the pool.

For some older closed pools, the last calculated settings are unavailable. Recalculate successfully before using
rollback. If an older calculation predates the rounding choice, restoring its settings enables rounding up and still
requires recalculation. **Discard edits** only resets unsaved form fields; **Roll back pool changes** restores saved
pool settings. Rollback does not undo an already applied recalculation. If earlier takeover details are unavailable,
Surveyor leaves inputs and settlements unchanged and asks you to recalculate before rollback becomes available.

### Send settlement emails

**Send calculation emails automatically** in **Pool settings** controls the default. **Email participants after this calculation** lets you change the choice before closing or recalculating. Both start enabled for a new pool.
These choices control settlement messages; they do not disable notifications for coverage changes applied by a
successful recalculation.

To send updates afterward, open a closed pool, select **Send settlement emails**, and confirm. This works even if automatic emails are switched off. It sends to payers with an email address without recalculating, changing payment markers, or moving money.
The dialog reports the request result and the number of eligible payers, then offers **Close**. This confirms the sending request, not arrival in anyone's inbox. If the request result cannot be confirmed, use **Refresh** to inspect saved state before selecting **I have checked the saved shares**. Inspection never sends the emails again; another deliberate sending request can send another email.

Emails keep **Your calculated balance**, status, event and pool context, and **View your invoice pool** action near
the top. **Payment due**, **Refund due**, **Paid**, **Refunded**, or **No payment** describes the current status.
**Saved calculation notes** preserve the original recorded notes and authored descriptions, before and outside the
full **Calculation explanation**. Select **Calculation explanation** to expand it when your email app supports the
disclosure; other readers may show the full content directly.
The concrete calculation uses your name and any covered participants' names to show each actual base share and all
applicable balance components. The saved notes are preserved rather than replaced or rewritten. Plain-text emails
always include the complete explanation and notes.
If inputs have changed, the message describes the previous saved calculation.
Delivery depends on the installation's mail service.

### Record whether a share is settled

After closure, the pool contains the **Calculated shares** ledger. Each row shows the **Payer**,
the signed **Calculated balance**, and a compact payment/refund status. Status describes
the named payer. **View breakdown** opens applicable saved components, saved notes, and the concrete
**Calculation explanation**. Expand the pool's separate **Example calculation** for total/base arithmetic and an
anonymous payer example when one applies. **Calculation breakdown** lists the pool-wide contextual numbers and
relevant settlement totals without formulas or explanations.
Phones and tablets show the same information as cards. Saved shares stay available while recalculation is required.

**Filter share status** offers **All statuses**, **Payment due**, **Refund due**, and
**Settled**. Use **Search shares**, **Sort shares**, **Shares per page**, **Previous**,
and **Next** to navigate. Recording a transfer updates status while keeping the calculated balance and current row
order. The action row stays visible even when its new status no longer matches the active filter. **Refresh list**, a changed filter or sort, and page navigation reapply filters and ordering. **Refresh list** is highlighted after a status change under an active filter and acknowledges that the current filters were applied even if the results are unchanged.

After the real-world transfer is complete:

1. Check the payer and signed **Calculated balance**.
2. Select **Record payment** for a positive balance or **Record refund** for a negative balance.
3. Review **Confirm invoice action**, including the payer, signed amount and transfer direction.
4. Select **Record payment** or **Record refund** again and wait for confirmation.

Before confirmation, **Cancel**, the close button, Escape, and backdrop dismissal leave saved state unchanged. Scrolling over a focused invoice number field does not step its draft amount.

The pending action displays a spinner. Success shows **Paid** or **Refunded**, retains the signed
calculated balance, and updates **Payments due** or **Refunds due**.
Wait for the result before another action. Surveyor emails the payer when an address is available.

If the result cannot be confirmed, use **Refresh** in the dialog and inspect the saved status, then select **I have checked the saved shares**. This closes the uncertain review without repeating the transfer record. If the save was confirmed but the following read failed, it remains saved and cannot be submitted again from that review; use **Close** and refresh the pool.

Use **Undo payment** or **Undo refund**, review the signed amount, and confirm the same action to correct a mistaken
record. This restores **Payment due** or **Refund due** while retaining the calculated balance
and credits carried from earlier calculations. Undo mistaken records before applying a new calculation.

### Export saved shares as a PDF

1. Open the pool's **Calculated shares** ledger.
2. Select **Export shares PDF with example** or **Export shares PDF without example**.
3. Save or print the portrait A4 document.

Both PDF choices start with **Calculation breakdown**, listing saved contextual numbers: relevant cost amounts, used
signed adjustment categories, and applicable assigned-participant, day/night, eligible-unit, exemption, and total-weight
figures. It contains no formulas or explanatory paragraphs. These figures remain available independently of any example.
Ordinary pools without adjustments use one cost figure instead of repeating equal cost scopes.

**Export shares PDF with example** adds the same **Example calculation** as the organizer pool view and preview.
It explains the full total and shared base using the saved amounts and applicable adjustments. An anonymous payment
example can show attendance, share factor, total weight, the rounded base share and balance components. A redistributed
surcharge lowers the shared base and is then added to the affected share without increasing the full pool total.
If the example payer covers other participants, the introduction gives their number before explaining the combined
base share. The example is separate from your personal explanation in **View breakdown** and emails.
Older calculations retain available amounts and notes. When no suitable payment example is available, the export can
explain the pool totals alone. If the earlier calculation has no explanation available, no example section appears.

**Export shares PDF without example** contains contextual figures, shares, original factual notes, settlement status
and dates, and transfer totals. It includes no calculation explanations or formulas. Applicable attendance and
distribution figures remain in **Calculation breakdown**. A stale compact export uses the short **Recalculation required**
label. Its saved shares and settlement totals are the same as in the version with an example.

The table includes every saved share in the pool, regardless of the screen's search, status filter, sort, or page.
Each payer's applicable component amounts, signed **Calculated balance**, status, and saved notes appear without repeating the
formula or balance below every row. Recorded settlements use **Paid** or **Refunded** and include the settlement date
when available. **Saved settlement totals** keep **Payments due** and signed **Refunds due** for transfers still to
record, alongside applicable invoice credits, previously settled credits, and **Payments received** or negative
**Refunds paid** recorded in this calculation. Settled amounts are excluded from the due totals, while their original
calculated balance stays visible. If **Recalculation required**
is shown, the exported shares come from the previous saved calculation. Exporting does not recalculate the pool or change
payments.

Export requires invoice-pool administration access. Treat the downloaded file as financial participant data and share it only with authorized recipients.

## Privacy, proof access, storage, and retention

Invoice data is sensitive. A proof file may contain personal addresses, bank or card information, tax identifiers, itemized purchases, or third-party names.

- Participants can view their own invoice history and proofs.
- Organizers with **Manage Assignments** can view every invoice and proof in the event’s invoice pools.
- Unassigned organizer expenses and their optional proofs appear in the organizer ledger without a participant history entry. If an organizer selects **Paid by participant (optional)**, the invoice and its optional receipt also appear in that participant's own history under the existing access rules. The recorded organizer name remains independently on the invoice if its profile is later deleted.
- Other participants cannot view another person’s invoice amount, description, proof, correction, or rejection reason.
- Participants in an open pool can see the names needed to manage takeover relationships, but not another participant’s invoice ledger.
- Upload the minimum evidence required and avoid unrelated personal information.
- Do not grant invoice-pool administration merely to let somebody view the event dashboard.
- Download proofs only when operationally necessary, store copies securely, and remove local copies according to the group’s privacy policy.

JPEG, PNG, GIF and PDF proofs are limited to 10 MiB.

Invoices and proofs are kept for the period set by your Surveyor operator, measured from the event's end date. After that period, they are permanently removed and affected pool totals are updated. The invoice history and proofs are then no longer available in Surveyor. Backup copies may be kept under a separate retention policy.

Automatic retention preserves previously calculated settlement shares and does not itself require recalculation.
Recalculating later uses only retained invoices, so complete corrections before the relevant invoices expire.

Ask your organizer or Surveyor operator how long invoices are kept. Complete any corrections and retain permitted copies before that period ends.

## Troubleshooting

### I cannot see **Invoice pools & payments**

Confirm that:

- The active profile is registered for the event.
- The event has at least one invoice pool.
- You are using the same profile that owns the registration.

### I can see invoice history but cannot submit

Submission requires an open pool assigned to your registration. An organizer may have closed the pool, removed the assignment, or created the pool for a different participant group.

### My invoice is not included in the total

Only Accepted and Closed invoices count. Awaiting-review, Rejected, and Retracted invoices are excluded. Ask an organizer to review an invoice still awaiting review. If the pool is already closed, the organizer must also recalculate the pool before the frozen shares include a newly accepted cost.

### My accepted amount or description changed

Organizers can correct an amount or description when accepting an invoice and can confirm later corrections while it is Accepted or Closed. Your history preserves and displays the original submission. Contact the organizer when the correction is unexpected.

### I cannot select somebody in **Manage takeovers**

The person must be assigned to the same open pool. You cannot select yourself, a participant already covered by another payer, or a participant whose covered/covering relationship would create a chain. Ask an organizer to reassign an existing takeover.

### A share is different from the simple equal split

Check the pool’s distribution mode, attendance dates, individual factors, exemptions, redistributed and on-top adjustments, invoice-credit setting, and takeovers. Open **View breakdown** to read the **Saved calculation notes** and saved numeric inputs.

### The pool changed but the shares did not

A closed pool's calculation stays saved until you apply a recalculation. Save changes in the relevant dialog, then preview and recalculate, or use **Roll back pool changes** to restore saved pool inputs. **Record payment** and **Record refund** remain available for the saved balances throughout.

### A recalculated share requires payment although I already paid

Check **Previously settled** and **Calculated balance** in **View breakdown**. Prior payments reduce the new balance;
only the new difference needs settlement. A zero balance shows **No payment**. A refund has a negative calculated balance.

### An expected email did not arrive

Notifications require an email address on the participant’s account or guest profile and working email delivery for the Surveyor installation. Check spam folders, confirm the profile email, and ask the operator to review mail delivery when several recipients are affected.

### A proof is unavailable

Check that you are opening your own invoice or are an authorized invoice-pool organizer. The proof may also have reached the installation’s retention cutoff. Organizers should contact the operator rather than exchanging sensitive proofs through an unapproved channel.

---

**Related guides:** [Events](EVENTS.md) · [Permissions and Sharing](PERMISSIONS.md) · [Getting Started](GETTING_STARTED.md)

**Back to:** [User Guide Home](README.md)
