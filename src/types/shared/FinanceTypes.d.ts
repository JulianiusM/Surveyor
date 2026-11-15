/**
 * Owns Finance contract selections shared by browser review controls and server invoice/output adapters.
 * One finite invoice-review vocabulary names the existing approval, decline, correction, rejection and closure journeys;
 * actual endpoints still bind those journeys in their feature adapters. Calculation sections, metrics, formulas and terms
 * select the existing generated FinanceCalculationContract rather than copying its fields for browser, PDF or email output.
 * These aliases contain no arithmetic, persistence, permission or review implementation. Lexical form drafts, numeric saved
 * calculations, ORM values and independently expected test cases remain at their respective private owners.
 */

import type {FinanceCalculationContract} from './ApiSchemas';

/**
 * Name the five existing invoice review journeys for both browser selection and server operation dispatch.
 * Choosing an action grants no current permission or invoice-state eligibility; actual feature operations retain those checks.
 * This vocabulary describes review intent only and adds no wire field, endpoint or automatic transition.
 */
export type FinanceInvoiceReviewAction = 'approve' | 'decline' | 'revise' | 'reject' | 'close';

/**
 * Select one complete generated calculation section for shared browser, PDF and email presentation.
 * Required key/title and optional description/items/metrics/formula stay exactly as authored by the API owner.
 * Output adapters render these values without introducing another calculation or an independently editable section model.
 */
export type FinanceCalculationSection = FinanceCalculationContract['sections'][number];

/**
 * Select a generated calculation metric from a section's optional metric collection.
 * NonNullable selects an existing array's element type; the section's metrics property itself remains optional.
 * The API owner retains the required plain label/value strings used consistently by all output renderers.
 */
export type FinanceCalculationMetric = NonNullable<FinanceCalculationSection['metrics']>[number];

/**
 * Select a generated formula when a calculation section actually includes one.
 * NonNullable names that present formula without requiring every section to supply it or changing its optional note.
 * Terms and result remain generated presentation values, while numeric allocation and equation formatting keep their actual owners.
 */
export type FinanceCalculationFormula = NonNullable<FinanceCalculationSection['formula']>;

/**
 * Select one generated formula term, retaining required label/value and the optional authored operator vocabulary.
 * Browser, PDF and email consumers therefore share the same symbols and term shape through the formula contract.
 * A term is formatted output evidence rather than a request to perform arithmetic or change a saved share.
 */
export type FinanceCalculationTerm = FinanceCalculationFormula['terms'][number];
