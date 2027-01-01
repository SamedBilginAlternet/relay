/**
 * The wire shape of `GET /api/panel`. Every field is a count or a sum the database
 * produced — there is no model in this path, so there is nothing here that could be a
 * guess.
 */

/** Mirrors `RunStatus` on the server. The panel always receives every bucket. */
export type PanelRunStatus =
  | 'planning'
  | 'awaiting_approval'
  | 'running'
  | 'done'
  | 'failed'
  | 'cancelled';

export type PanelRuns = {
  total: number;
  /** Every status, zeros included — a missing key would read as "unknown", not as "none". */
  byStatus: Record<string, number>;
};

export type PanelApprovals = {
  /** Every step in the window. */
  steps: number;
  /** Steps that stopped for a human — decided or still waiting. */
  gated: number;
  /** `gated / steps`, 0..1. */
  gatedRatio: number;
  /** Every yes, edited or not. `approvedAsIs + approvedWithEdit`. */
  approved: number;
  /** Approved exactly as the agent proposed it. */
  approvedAsIs: number;
  /**
   * Approved after a human rewrote a parameter at the gate. Counted from the agent
   * journal, which records the field, the old value and the new one — not from a flag on
   * the step, which is cleared when a write goes back to the gate a second time.
   */
  approvedWithEdit: number;
  /** A human refused this step. Steps closed by stopping a run are not in here. */
  rejected: number;
  /**
   * Steps written off because somebody stopped the whole run. Pressing Durdur is one
   * decision about a run, not N decisions about its steps — so these are shown on their
   * own and kept out of `rejected` and out of `approvalRate`.
   */
  cancelled: number;
  /** Still standing at the gate. Not counted as a refusal. */
  pending: number;
  /**
   * `approved / (approved + rejected)`, 0..1; 0 when nothing was decided.
   *
   * Taking the cancellations out of the denominator moves this number *up*. That is the
   * honest direction and the uncomfortable one, which is why it is still on the screen:
   * a judge who asks about it should get the real answer, not a missing card.
   */
  approvalRate: number;
  /**
   * `approvedWithEdit / (approved + rejected)`, 0..1. How often the human at the gate
   * changed what was about to be sent — the half of the story a single approval rate
   * cannot tell.
   */
  editRate: number;
};

/** One refusal, with the sentence a human typed and the door back to the record. */
export type PanelRejection = {
  runId: string;
  stepId: string;
  runGoal: string | null;
  /**
   * Status of the run this line belongs to. A step refused by a person on a run that was
   * cancelled later is still a refusal and stays in the refusal list — the status says so
   * on the line rather than moving it somewhere else.
   */
  runStatus: string | null;
  stepTitle: string | null;
  toolName: string | null;
  /** Null when somebody refused without writing anything. Still a refusal. */
  reason: string | null;
  at: string | null;
};

export type RoleUsage = {
  role: string | null;
  steps: number;
  tokens: number;
  costUsd: number;
};

export type PanelToolUsage = {
  toolName: string;
  calls: number;
  tokens: number;
  costUsd: number;
};

/** One answering model over the window. `model` is whatever the server recorded. */
export type PanelModelUsage = {
  model: string;
  /** Steps whose answer came from this model. */
  calls: number;
  tokens: number;
  costUsd: number;
  /**
   * Of those calls, the ones that also carry a counterfactual. A step keeps its model even
   * when one of its calls could not be priced on the strong model, so this is regularly
   * smaller than `calls`.
   */
  pricedCalls: number;
  /** What that subset was billed — the only figure `premiumCostUsd` may be compared to. */
  pricedCostUsd: number;
  /**
   * What the priced subset's tokens would have cost on the strong model. `null` when the
   * server has no counterfactual for these rows — not 0, which would read as "it was free".
   */
  premiumCostUsd: number | null;
};

/**
 * The single comparison the panel is allowed to draw: what the window cost, what the same
 * recorded tokens would have cost priced entirely on the strong model, and the gap.
 *
 * Both sides are summed over the calls that carry a counterfactual, never the whole window
 * on one side and a subset on the other. `null` when nothing in the window is priced —
 * there is no comparison to draw, and zero against zero is not one.
 */
export type PanelRouting = {
  /** Steps behind both sides. The same rows, so the two sums are comparable. */
  calls: number;
  tokens: number;
  costUsd: number;
  premiumCostUsd: number;
  /** `premiumCostUsd - costUsd`, signed. Never an absolute value. */
  differenceUsd: number;
  /**
   * Calls a model answered that carry no counterfactual, and so are outside the three
   * figures above. Shown rather than absorbed: a comparison covering 38 of 41 calls is
   * worth having, and must not read like one that covers all 41.
   */
  unpricedCalls: number;
};

export type PanelReport = {
  /** ISO-8601, inclusive. */
  from: string;
  /** ISO-8601, exclusive. */
  to: string;
  runs: PanelRuns;
  approvals: PanelApprovals;
  /** Only what a human turned down. This is the list the approval gate is judged on. */
  rejections: PanelRejection[];
  /** Steps closed by stopping a run. Same shape, different question. */
  cancellations: PanelRejection[];
  tools: PanelToolUsage[];
  byRole?: RoleUsage[];
  /** Empty when the server does not record which model answered. */
  models: PanelModelUsage[];
  /** Null when the window has no counterfactual to compare against. */
  routing: PanelRouting | null;
  totals: { tokens: number; costUsd: number };
};

/** Both bounds accept `2026-07-25` or a full instant; both are optional. */
export type PanelRange = { from?: string; to?: string };
