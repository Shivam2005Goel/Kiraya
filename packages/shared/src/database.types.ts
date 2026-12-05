// Types for the Supabase schema (supabase/migrations). Hand-written in the shape that
// `supabase gen types` produces; once the project is linked, `npm run db:types` replaces this file.
// Money is integer paise; dates are "YYYY-MM-DD" strings; timestamps are ISO strings.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Timestamps = { created_at: string; updated_at: string };

type LandlordRow = { id: string; name: string; phone: string | null } & Timestamps;

type TenantRow = {
  id: string;
  name: string;
  phone: string;
  unit: string;
  monthly_rent_paise: number;
  due_day: number;
  language: Database["public"]["Enums"]["tenant_language"];
  move_in_date: string | null;
  notes: string | null;
  opted_out_at: string | null;
  archived_at: string | null;
  is_demo: boolean;
} & Timestamps;

type RentCycleRow = {
  id: string;
  tenant_id: string;
  period: string;
  due_date: string;
  amount_due_paise: number;
  /** Maintained by the database; writes are ignored. */
  amount_paid_paise: number;
  /** Maintained by the database; writes are ignored. */
  status: Database["public"]["Enums"]["rent_status"];
  needs_check_reason: string | null;
} & Timestamps;

type InteractionRow = {
  id: string;
  tenant_id: string;
  rent_cycle_id: string | null;
  channel: Database["public"]["Enums"]["interaction_channel"];
  direction: Database["public"]["Enums"]["interaction_direction"];
  status: Database["public"]["Enums"]["interaction_status"];
  twilio_sid: string | null;
  started_at: string | null;
  ended_at: string | null;
  language: Database["public"]["Enums"]["tenant_language"] | null;
  body: string | null;
  summary: string | null;
  transcript: Json | null;
  recording_sid: string | null;
} & Timestamps;

type PaymentRow = {
  id: string;
  rent_cycle_id: string;
  tenant_id: string;
  amount_paise: number;
  source: Database["public"]["Enums"]["payment_source"];
  razorpay_payment_id: string | null;
  razorpay_payment_link_id: string | null;
  note: string | null;
  recorded_by: string | null;
  paid_at: string;
  created_at: string;
};

type PromiseRow = {
  id: string;
  tenant_id: string;
  rent_cycle_id: string;
  amount_paise: number;
  promised_date: string;
  status: Database["public"]["Enums"]["promise_status"];
  /** Set by the database when the promise is created. */
  paid_before_paise: number;
  interaction_id: string | null;
  resolved_at: string | null;
} & Timestamps;

type IssueRow = {
  id: string;
  tenant_id: string;
  rent_cycle_id: string | null;
  interaction_id: string | null;
  kind: Database["public"]["Enums"]["issue_kind"];
  status: Database["public"]["Enums"]["issue_status"];
  description: string;
  resolved_at: string | null;
} & Timestamps;

/** Insert type: `Required` keys must be given, everything else is optional. */
type InsertOf<Row, Required extends keyof Row> = Pick<Row, Required> & Partial<Omit<Row, Required>>;

type Table<Row, Required extends keyof Row, Rel extends unknown[] = []> = {
  Row: Row;
  Insert: InsertOf<Row, Required>;
  Update: Partial<Row>;
  Relationships: Rel;
};

/** Many-to-one link from `table.column` to `referenced.id` (Postgres default FK names). */
type BelongsTo<Table extends string, Column extends string, Referenced extends string> = {
  foreignKeyName: `${Table}_${Column}_fkey`;
  columns: [Column];
  isOneToOne: false;
  referencedRelation: Referenced;
  referencedColumns: ["id"];
};

export type Database = {
  public: {
    Tables: {
      landlord: Table<LandlordRow, "id" | "name">;
      tenants: Table<TenantRow, "name" | "phone" | "unit" | "monthly_rent_paise" | "due_day">;
      rent_cycles: Table<
        RentCycleRow,
        "tenant_id" | "period" | "due_date" | "amount_due_paise",
        [BelongsTo<"rent_cycles", "tenant_id", "tenants">]
      >;
      interactions: Table<
        InteractionRow,
        "tenant_id" | "channel" | "direction",
        [BelongsTo<"interactions", "tenant_id", "tenants">]
      >;
      payments: Table<
        PaymentRow,
        "rent_cycle_id" | "tenant_id" | "amount_paise" | "source",
        [BelongsTo<"payments", "tenant_id", "tenants">]
      >;
      promises: Table<
        PromiseRow,
        "tenant_id" | "rent_cycle_id" | "amount_paise" | "promised_date",
        [BelongsTo<"promises", "tenant_id", "tenants">]
      >;
      issues: Table<IssueRow, "tenant_id" | "kind" | "description", [BelongsTo<"issues", "tenant_id", "tenants">]>;
    };
    Views: { [_ in never]: never };
    Functions: {
      kiraya_today: { Args: Record<string, never>; Returns: string };
      rent_due_date: { Args: { p_period: string; p_due_day: number }; Returns: string };
      compute_rent_cycle_status: {
        Args: { p_cycle_id: string };
        Returns: Database["public"]["Enums"]["rent_status"];
      };
      refresh_rent_cycle: { Args: { p_cycle_id: string }; Returns: undefined };
      refresh_all_rent_cycles: { Args: Record<string, never>; Returns: undefined };
      create_rent_cycles: { Args: { p_period: string }; Returns: number };
      is_landlord: { Args: Record<string, never>; Returns: boolean };
      claim_landlord: { Args: { p_name: string; p_phone?: string }; Returns: LandlordRow };
    };
    Enums: {
      rent_status: "paid" | "partly_paid" | "promised" | "pending" | "overdue" | "needs_check";
      tenant_language: "hi" | "en" | "hinglish";
      promise_status: "open" | "kept" | "broken" | "cancelled";
      interaction_channel: "call" | "whatsapp";
      interaction_direction: "outbound" | "inbound";
      interaction_status: "queued" | "in_progress" | "completed" | "no_answer" | "busy" | "voicemail" | "failed";
      issue_kind: "payment_claim" | "dispute" | "maintenance" | "complaint" | "other";
      issue_status: "open" | "resolved";
      payment_source: "razorpay" | "manual";
    };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicSchema = Database["public"];
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];
