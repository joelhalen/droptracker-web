import { apiGet, apiSend, withFallback } from "./_client";
import {
  GroupBankLedgerSchema,
  GroupBankSummarySchema,
  type BankAsset,
  type BankEntryStatus,
  type BankRecordableKind,
  type GroupBankLedger,
  type GroupBankSummary,
} from "@droptracker/api-types";

const ZERO = { value: 0, value_formatted: "0" };

export const groupBankApi = {

  // --- Clan bank (web131a) -------------------------------------------------
  /** The bank headline for a group page: balance, totals, top donors and
   * recent activity. Public; staff also get notes and the pending count. */
  async groupBank(groupId: number): Promise<GroupBankSummary> {
    return withFallback(
      async () =>
        GroupBankSummarySchema.parse(await apiGet(`/groups/${groupId}/bank`, { authed: true })),
      () =>
        GroupBankSummarySchema.parse({
          visible: true,
          balance: ZERO,
          donated_total: ZERO,
          paid_out_total: ZERO,
          adjustment_total: ZERO,
        }),
    );
  },


  /** One page of the ledger, newest first (staff). */
  async groupBankLedger(
    groupId: number,
    opts: { status?: BankEntryStatus | "all"; beforeId?: number | null; limit?: number } = {},
  ): Promise<GroupBankLedger> {
    const q = new URLSearchParams();
    if (opts.status) q.set("status", opts.status);
    if (opts.beforeId != null) q.set("before_id", String(opts.beforeId));
    if (opts.limit != null) q.set("limit", String(opts.limit));
    const qs = q.toString();
    return withFallback(
      async () =>
        GroupBankLedgerSchema.parse(
          await apiGet(`/groups/${groupId}/bank/entries${qs ? `?${qs}` : ""}`, { authed: true }),
        ),
      () => GroupBankLedgerSchema.parse({ entries: [] }),
    );
  },


  /** Staff record a donation, withdrawal, payout or adjustment. `amount` is
   * positive GP, or a count of bonds with `asset: "bond"` (the kind sets the
   * sign); an adjustment carries its own. */
  async recordGroupBankEntry(
    groupId: number,
    input: {
      kind: BankRecordableKind;
      /** "bond" records a number of bonds instead of GP (suggestion #253). */
      asset?: BankAsset;
      amount: number;
      player_id?: number | null;
      rsn?: string | null;
      /** Whose keeping the GP moved into or out of (see the api-types doc). */
      holder_player_id?: number | null;
      holder_rsn?: string | null;
      note?: string | null;
      /** Object key from the proof uploader; the backend builds the URL. */
      proof_key?: string | null;
      event_id?: number | null;
      status?: "confirmed" | "pending";
      /** Unix seconds: backdates the entry to when the GP moved. */
      created_at?: number;
    },
  ): Promise<{ id: number }> {
    return (await apiSend("POST", `/groups/${groupId}/bank/entries`, input)) as { id: number };
  },


  /** Edit or review an entry. `proof_key: null` detaches the screenshot.
   * `amount` is entered like a new entry's (positive GP; an adjustment
   * carries its own sign). A typed `rsn` that names a tracked account is
   * linked to it, as when recording (so is `holder_rsn`; null clears the
   * holder). `created_at` (unix seconds) re-dates it. A transfer into a
   * prize pot only takes `note`, `proof_key` and its holder; one to an
   * outside event also takes `amount`, `created_at` and `event_name`. */
  async updateGroupBankEntry(
    groupId: number,
    entryId: number,
    patch: {
      amount?: number;
      status?: "confirmed" | "rejected" | "pending";
      note?: string | null;
      review_note?: string | null;
      proof_key?: string | null;
      player_id?: number | null;
      rsn?: string | null;
      /** Whose keeping the GP moved into or out of (see the api-types doc). */
      holder_player_id?: number | null;
      holder_rsn?: string | null;
      created_at?: number;
      event_name?: string;
    },
  ): Promise<{ ok: true }> {
    await apiSend("PATCH", `/groups/${groupId}/bank/entries/${entryId}`, patch);
    return { ok: true };
  },


  /** Void an entry that counted (kept for audit), or delete one that never did. */
  async deleteGroupBankEntry(groupId: number, entryId: number): Promise<{ ok: true; voided: boolean }> {
    return (await apiSend("DELETE", `/groups/${groupId}/bank/entries/${entryId}`, null)) as {
      ok: true;
      voided: boolean;
    };
  },


  /** Move GP from the bank into one of the group's event prize pots, or set
   * it aside for an event the clan runs outside DropTracker. */
  async transferGroupBankToEvent(
    groupId: number,
    input: {
      /** One of the group's events, or `event_name` for one run outside DropTracker. */
      event_id?: number;
      event_name?: string;
      amount: number;
      note?: string | null;
      /** Unix seconds; outside events only (a pot transfer is dated now). */
      created_at?: number;
      /** Who paid it, from GP they hold for the clan. */
      holder_player_id?: number | null;
      holder_rsn?: string | null;
    },
  ): Promise<{ id: number }> {
    return (await apiSend("POST", `/groups/${groupId}/bank/transfer`, input)) as { id: number };
  },
};
