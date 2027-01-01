package com.relay.application.stats;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Everything the panel is allowed to know, and the only way it may learn it.
 *
 * <p>Aggregates only, one SQL statement each, no model call anywhere behind them. That
 * is not a style preference: the Groq quota is the most fragile resource this product
 * has, and a dashboard that spends it would make the numbers cost more than the work
 * they describe. If a figure cannot be produced by the database, it does not belong
 * here.
 *
 * <p>The window is always applied to {@code runs.created_at} — a step is counted in the
 * window its run started in, so a single run never gets split across two ranges.
 */
public interface PanelStatsRepository {

    /**
     * The sentence {@code Coordinator.stop} writes into {@code steps.reject_reason} when
     * somebody stops a whole run, with the optional {@code " (actor)"} left off.
     *
     * <p>It lives here because the panel keys on it, and a constant nobody can find is how
     * a coupling turns into a bug. The coupling itself is real and worth stating plainly:
     * the schema records a write-off and a refusal identically — same {@code decision},
     * same {@code status} — so telling them apart means matching a literal our own code
     * produces. {@code PanelMarkersTest} drives a real cancellation through
     * {@code RunService} and fails the build the day that literal changes. What would
     * remove the coupling is a decision value of its own ({@code steps.decision =
     * 'cancelled'}), which is a migration and a change inside the orchestrator.
     */
    String CANCEL_REASON_PREFIX = "akış iptal edildi";

    /**
     * The line {@code RunService.applyEdit} writes into {@code agent_messages} for every
     * field a human rewrote at the approval gate, with the optional {@code " (actor)"} and
     * the {@code " — field: before → after"} left off.
     *
     * <p>This is the only durable record that an approval was an edited one. The step
     * itself carries {@code params_locked}, but {@code ToolAgent.refreshParams} clears
     * that flag when a write bounces back to the gate after the provider refused it — so
     * counting the column would silently drop exactly the cases where a human worked
     * hardest. The journal is append-only and never loses a line, which is why issue #54
     * asks for the figure to be derived from it.
     *
     * <p>Same caveat as {@link #CANCEL_REASON_PREFIX}: it is a literal shared by two files
     * with no compiler-visible link between them, and {@code PanelMarkersTest} is what
     * stands in for that link.
     */
    String PARAM_EDIT_PREFIX = "Parametre kullanıcı tarafından düzenlendi";

    /** One row per run status actually present in the window. */
    List<Count> runStatusCounts(Instant from, Instant to);

    /** Run-level money. Authoritative: it includes planning and summary, which no step owns. */
    Totals runTotals(Instant from, Instant to);

    /** How many steps there were, and how many of them stopped at the approval gate. */
    Gate gateCounts(Instant from, Instant to);

    /**
     * Steps a human refused, newest first, each carrying the sentence they typed and the
     * run it belongs to. {@code steps.reject_reason} has been written since day one and
     * read back by nothing — this is the query that finally reads it.
     *
     * <p>Write-offs from a cancelled run are <em>not</em> in here; see
     * {@link #cancellations(Instant, Instant, int)}.
     */
    List<Rejection> rejections(Instant from, Instant to, int limit);

    /**
     * Steps that were closed because somebody stopped the whole run, newest first.
     *
     * <p>Same rows, same shape, different question. Cancelling a run marks every
     * unfinished step {@code rejected} ({@code Coordinator.stop}), so these used to sit in
     * the refusal list and outnumber it: on the live box, four of six "red gerekçesi" were
     * one person pressing Durdur. That list is the only evidence the approval gate is
     * worth its friction, and it was mostly not evidence at all.
     */
    List<Rejection> cancellations(Instant from, Instant to, int limit);

    /** Calls and cost per tool. A call is a step that actually reached the provider. */
    List<ToolUsage> toolUsage(Instant from, Instant to);

    /** Every step of the runs in the window, including steps with no tool or model. */
    List<RoleUsage> roleUsage(Instant from, Instant to);

    record RoleUsage(String role, long steps, long tokens, double usd) {
    }

    /**
     * Calls, tokens and money per answering model, newest columns permitting.
     *
     * <p>This is the query the routing claim rests on: the product is sold on "the cheap
     * tier carries the volume, the strong one is reached for", and until now the panel
     * printed one total that could not tell those two apart.
     *
     * <p>Two things about it are deliberate. A row is counted when {@code steps.model} is
     * set — that column <em>is</em> the evidence a model answered, which is a narrower and
     * more direct test than the {@code status in ('done','failed')} that
     * {@link #toolUsage(Instant, Instant)} uses, so the call counts on the two tables are
     * not meant to match. And the counterfactual is carried with the subset of rows it
     * actually covers rather than averaged into the group, so the money the comparison
     * subtracts is money from the same rows.
     *
     * <p>The list is empty when {@code steps.model} does not exist yet. That is not a
     * defensive habit, it is the deploy order: the column arrives in a migration, and a
     * panel that answers 500 until it lands is worse than a panel without this block.
     */
    List<ModelUsage> modelUsage(Instant from, Instant to);

    /** {@code (status, how many)}. */
    record Count(String key, long count) {
    }

    record Totals(long runs, long tokens, double usd) {
    }

    /**
     * @param steps     every step in the window
     * @param gated     steps carrying a decision or still waiting for one. Write-offs from
     *                  a cancelled run are counted here, because the schema cannot say
     *                  which of them had actually reached the gate when Durdur was pressed
     *                  — so the bucket below keeps them visible instead of quietly dropping
     *                  them out of a total the screen prints
     * @param approved  a human said yes, edited or not
     * @param approvedWithEdit of those, the ones where they rewrote a parameter first —
     *                  a subset of {@code approved}, never larger than it
     * @param rejected  a human said no. Cancellation write-offs are excluded: pressing
     *                  Durdur is one decision about a run, not N decisions about its steps
     * @param cancelled steps closed by that Durdur — no human ever answered them
     * @param pending   still standing at the gate, nobody has answered yet
     */
    record Gate(long steps, long gated, long approved, long approvedWithEdit,
                long rejected, long cancelled, long pending) {
    }

    /**
     * {@code reason} may be null: a rejection without a typed sentence is still a rejection.
     *
     * <p>{@code runStatus} is carried because cancelling a run writes every unfinished step
     * off as rejected too (Coordinator.stop), and the reader has to be able to see which
     * kind of line they are on. The two are now split into separate lists, but a real
     * refusal on a run that was cancelled later is still a real refusal — the status says
     * so on the line instead of moving it.
     */
    record Rejection(UUID runId, UUID stepId, String runGoal, String runStatus, String stepTitle,
                     String toolName, String reason, Instant at) {
    }

    record ToolUsage(String toolName, long calls, long tokens, double usd) {
    }

    /**
     * One answering model, and what it actually cost.
     *
     * <p>The row is split in two because a step can carry a model and still have no
     * counterfactual. {@code Step.addCost} latches {@code premium_cost_usd} to null the
     * moment one of the step's calls cannot be priced on the strong model — the offline
     * stub counts characters, and no provider ever billed them — while {@code model} keeps
     * whichever call produced the most tokens. So the two columns disagree on real rows,
     * and summing the cost of all of them against the counterfactual of some of them is
     * not a rounding error: it is the difference growing for the wrong reason.
     *
     * @param model      whatever the orchestrator recorded, e.g. {@code groq:llama-3.1-8b-instant}.
     *                   Passed through untouched: prettifying it here would mean this file
     *                   holding an opinion about which model names exist
     * @param calls      steps whose answer came from this model
     * @param tokens     tokens those steps recorded
     * @param usd        what those tokens were billed at
     * @param pricedCalls of those steps, the ones that also carry a counterfactual
     * @param pricedTokens tokens on that subset
     * @param pricedUsd  what that subset was billed at — the only figure the premium below
     *                   may be subtracted from, because it is the same rows
     * @param premiumUsd what the priced subset's tokens would have cost on the strong
     *                   model. {@code null} — not zero — when nothing in this group is
     *                   priced, or when the column does not exist yet. Zero is a claim
     *                   ("the counterfactual is free"), null is the absence of one, and the
     *                   difference decides whether a comparison may be printed at all
     */
    record ModelUsage(String model, long calls, long tokens, double usd,
                      long pricedCalls, long pricedTokens, double pricedUsd, Double premiumUsd) {
    }
}
