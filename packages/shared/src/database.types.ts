export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      interactions: {
        Row: {
          body: string | null
          channel: Database["public"]["Enums"]["interaction_channel"]
          created_at: string
          direction: Database["public"]["Enums"]["interaction_direction"]
          ended_at: string | null
          id: string
          language: Database["public"]["Enums"]["tenant_language"] | null
          recording_sid: string | null
          rent_cycle_id: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["interaction_status"]
          summary: string | null
          tenant_id: string
          transcript: Json | null
          twilio_sid: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          channel: Database["public"]["Enums"]["interaction_channel"]
          created_at?: string
          direction: Database["public"]["Enums"]["interaction_direction"]
          ended_at?: string | null
          id?: string
          language?: Database["public"]["Enums"]["tenant_language"] | null
          recording_sid?: string | null
          rent_cycle_id?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["interaction_status"]
          summary?: string | null
          tenant_id: string
          transcript?: Json | null
          twilio_sid?: string | null
          updated_at?: string
        }
        Update: {
          body?: string | null
          channel?: Database["public"]["Enums"]["interaction_channel"]
          created_at?: string
          direction?: Database["public"]["Enums"]["interaction_direction"]
          ended_at?: string | null
          id?: string
          language?: Database["public"]["Enums"]["tenant_language"] | null
          recording_sid?: string | null
          rent_cycle_id?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["interaction_status"]
          summary?: string | null
          tenant_id?: string
          transcript?: Json | null
          twilio_sid?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interactions_rent_cycle_id_tenant_id_fkey"
            columns: ["rent_cycle_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "rent_cycles"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "interactions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      issues: {
        Row: {
          created_at: string
          description: string
          id: string
          interaction_id: string | null
          kind: Database["public"]["Enums"]["issue_kind"]
          rent_cycle_id: string | null
          resolved_at: string | null
          status: Database["public"]["Enums"]["issue_status"]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          interaction_id?: string | null
          kind: Database["public"]["Enums"]["issue_kind"]
          rent_cycle_id?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["issue_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          interaction_id?: string | null
          kind?: Database["public"]["Enums"]["issue_kind"]
          rent_cycle_id?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["issue_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "issues_interaction_id_fkey"
            columns: ["interaction_id"]
            isOneToOne: false
            referencedRelation: "interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issues_rent_cycle_id_tenant_id_fkey"
            columns: ["rent_cycle_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "rent_cycles"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "issues_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      landlord: {
        Row: {
          created_at: string
          id: string
          name: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          name: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      payment_links: {
        Row: {
          amount_paid_paise: number
          amount_paise: number
          created_at: string
          expires_at: string
          id: string
          razorpay_link_id: string
          rent_cycle_id: string
          short_url: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_paid_paise?: number
          amount_paise: number
          created_at?: string
          expires_at: string
          id?: string
          razorpay_link_id: string
          rent_cycle_id: string
          short_url: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          amount_paid_paise?: number
          amount_paise?: number
          created_at?: string
          expires_at?: string
          id?: string
          razorpay_link_id?: string
          rent_cycle_id?: string
          short_url?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_links_rent_cycle_id_tenant_id_fkey"
            columns: ["rent_cycle_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "rent_cycles"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "payment_links_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount_paise: number
          created_at: string
          id: string
          note: string | null
          paid_at: string
          razorpay_payment_id: string | null
          razorpay_payment_link_id: string | null
          recorded_by: string | null
          rent_cycle_id: string
          source: Database["public"]["Enums"]["payment_source"]
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          created_at?: string
          id?: string
          note?: string | null
          paid_at?: string
          razorpay_payment_id?: string | null
          razorpay_payment_link_id?: string | null
          recorded_by?: string | null
          rent_cycle_id: string
          source: Database["public"]["Enums"]["payment_source"]
          tenant_id: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          id?: string
          note?: string | null
          paid_at?: string
          razorpay_payment_id?: string | null
          razorpay_payment_link_id?: string | null
          recorded_by?: string | null
          rent_cycle_id?: string
          source?: Database["public"]["Enums"]["payment_source"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_rent_cycle_id_tenant_id_fkey"
            columns: ["rent_cycle_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "rent_cycles"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      promises: {
        Row: {
          amount_paise: number
          created_at: string
          id: string
          interaction_id: string | null
          paid_before_paise: number
          promised_date: string
          rent_cycle_id: string
          resolved_at: string | null
          status: Database["public"]["Enums"]["promise_status"]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          created_at?: string
          id?: string
          interaction_id?: string | null
          paid_before_paise?: number
          promised_date: string
          rent_cycle_id: string
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["promise_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          id?: string
          interaction_id?: string | null
          paid_before_paise?: number
          promised_date?: string
          rent_cycle_id?: string
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["promise_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "promises_interaction_id_fkey"
            columns: ["interaction_id"]
            isOneToOne: false
            referencedRelation: "interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promises_rent_cycle_id_tenant_id_fkey"
            columns: ["rent_cycle_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "rent_cycles"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "promises_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      reminder_log: {
        Row: {
          channel: Database["public"]["Enums"]["interaction_channel"]
          created_at: string
          id: string
          interaction_id: string | null
          rent_cycle_id: string
          step: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          channel: Database["public"]["Enums"]["interaction_channel"]
          created_at?: string
          id?: string
          interaction_id?: string | null
          rent_cycle_id: string
          step: string
          tenant_id: string
        }
        Update: {
          channel?: Database["public"]["Enums"]["interaction_channel"]
          created_at?: string
          id?: string
          interaction_id?: string | null
          rent_cycle_id?: string
          step?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminder_log_interaction_id_fkey"
            columns: ["interaction_id"]
            isOneToOne: false
            referencedRelation: "interactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminder_log_rent_cycle_id_tenant_id_fkey"
            columns: ["rent_cycle_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "rent_cycles"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "reminder_log_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      rent_cycles: {
        Row: {
          amount_due_paise: number
          amount_paid_paise: number
          created_at: string
          due_date: string
          id: string
          needs_check_reason: string | null
          period: string
          status: Database["public"]["Enums"]["rent_status"]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_due_paise: number
          amount_paid_paise?: number
          created_at?: string
          due_date: string
          id?: string
          needs_check_reason?: string | null
          period: string
          status?: Database["public"]["Enums"]["rent_status"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          amount_due_paise?: number
          amount_paid_paise?: number
          created_at?: string
          due_date?: string
          id?: string
          needs_check_reason?: string | null
          period?: string
          status?: Database["public"]["Enums"]["rent_status"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rent_cycles_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          archived_at: string | null
          created_at: string
          due_day: number
          id: string
          is_demo: boolean
          language: Database["public"]["Enums"]["tenant_language"]
          monthly_rent_paise: number
          move_in_date: string | null
          name: string
          notes: string | null
          opted_out_at: string | null
          phone: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          due_day: number
          id?: string
          is_demo?: boolean
          language?: Database["public"]["Enums"]["tenant_language"]
          monthly_rent_paise: number
          move_in_date?: string | null
          name: string
          notes?: string | null
          opted_out_at?: string | null
          phone: string
          unit: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          due_day?: number
          id?: string
          is_demo?: boolean
          language?: Database["public"]["Enums"]["tenant_language"]
          monthly_rent_paise?: number
          move_in_date?: string | null
          name?: string
          notes?: string | null
          opted_out_at?: string | null
          phone?: string
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_landlord: {
        Args: { p_name: string; p_phone?: string }
        Returns: {
          created_at: string
          id: string
          name: string
          phone: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "landlord"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      compute_rent_cycle_status: {
        Args: { p_cycle_id: string }
        Returns: Database["public"]["Enums"]["rent_status"]
      }
      create_rent_cycles: { Args: { p_period: string }; Returns: number }
      is_landlord: { Args: Record<PropertyKey, never>; Returns: boolean }
      kiraya_today: { Args: Record<PropertyKey, never>; Returns: string }
      refresh_all_rent_cycles: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_rent_cycle: { Args: { p_cycle_id: string }; Returns: undefined }
      rent_cycle_status: {
        Args: {
          p_amount_due: number
          p_amount_paid: number
          p_cycle_id: string
          p_due_date: string
          p_needs_check_reason: string
        }
        Returns: Database["public"]["Enums"]["rent_status"]
      }
      rent_due_date: {
        Args: { p_due_day: number; p_period: string }
        Returns: string
      }
    }
    Enums: {
      interaction_channel: "call" | "whatsapp"
      interaction_direction: "outbound" | "inbound"
      interaction_status:
        | "queued"
        | "in_progress"
        | "completed"
        | "no_answer"
        | "busy"
        | "voicemail"
        | "failed"
      issue_kind:
        | "payment_claim"
        | "dispute"
        | "maintenance"
        | "complaint"
        | "other"
      issue_status: "open" | "resolved"
      payment_source: "razorpay" | "manual"
      promise_status: "open" | "kept" | "broken" | "cancelled"
      rent_status:
        | "paid"
        | "partly_paid"
        | "promised"
        | "pending"
        | "overdue"
        | "needs_check"
      tenant_language: "hi" | "en" | "hinglish"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      interaction_channel: ["call", "whatsapp"],
      interaction_direction: ["outbound", "inbound"],
      interaction_status: [
        "queued",
        "in_progress",
        "completed",
        "no_answer",
        "busy",
        "voicemail",
        "failed",
      ],
      issue_kind: [
        "payment_claim",
        "dispute",
        "maintenance",
        "complaint",
        "other",
      ],
      issue_status: ["open", "resolved"],
      payment_source: ["razorpay", "manual"],
      promise_status: ["open", "kept", "broken", "cancelled"],
      rent_status: [
        "paid",
        "partly_paid",
        "promised",
        "pending",
        "overdue",
        "needs_check",
      ],
      tenant_language: ["hi", "en", "hinglish"],
    },
  },
} as const
