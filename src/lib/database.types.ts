// Hand-written to match supabase/migrations. Once you have a Supabase project, regenerate with:
//   npx supabase gen types typescript --project-id <ref> > src/lib/database.types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AccountKind = 'card' | 'cash' | 'savings';
export type TransactionKind = 'income' | 'expense' | 'transfer';
export type PrayerName = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export type PrayerStatus = 'jamaah' | 'ontime' | 'late' | 'missed';
export type BillRepeat = 'monthly' | 'once';

export type ExerciseKind = 'weights' | 'bodyweight' | 'assisted' | 'cardio' | 'timed';
/** Warm-up, a normal working set, a set taken to failure, or a drop straight after the previous set. */
export type SetType = 'warmup' | 'working' | 'failure' | 'drop';
/** One planned set of a routine (or a phase, for cardio). Unused fields are null. */
export type PlanSet = {
  type: SetType;
  weight: number | null;
  reps: number | null;
  seconds: number | null;
  speed: number | null;
  incline: number | null;
  distance: number | null;
};
export type WorkoutOrigin = 'routine' | 'modified' | 'custom';
/**
 * One exercise of a saved routine: every planned set (warm-ups, working sets, drops, cardio phases), how you do
 * it in your own words, and whether it's optional. Routines saved before plans existed only have
 * sets/reps/minutes/seconds; `planOf` turns those into a plan.
 */
export type RoutineExercise = {
  name: string;
  plan?: PlanSet[];
  note?: string;
  optional?: boolean;
  sets?: number;
  reps?: number;
  minutes?: number;
  seconds?: number;
};

export type Database = {
  public: {
    Tables: {
      accounts: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          currency: string;
          kind: AccountKind;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          name: string;
          currency?: string;
          kind?: AccountKind;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['accounts']['Insert']>;
        Relationships: [];
      };
      categories: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          icon: string;
          color_slot: number | null;
          created_at: string;
          /** Set on subcategories: the category they belong to (one level only). */
          parent_id: string | null;
        };
        Insert: {
          id?: string;
          user_id?: string;
          name: string;
          icon?: string;
          color_slot?: number | null;
          created_at?: string;
          parent_id?: string | null;
        };
        Update: Partial<Database['public']['Tables']['categories']['Insert']>;
        Relationships: [];
      };
      transactions: {
        Row: {
          id: string;
          user_id: string;
          account_id: string;
          category_id: string | null;
          kind: TransactionKind;
          transfer_id: string | null;
          amount_cents: number;
          occurred_on: string;
          note: string | null;
          created_at: string;
          /** The planned bill this payment settles (on-device only). */
          bill_id?: string | null;
          /** Money lent, borrowed or paid back with this person: not spending or income. */
          person_id?: string | null;
        };
        Insert: {
          id?: string;
          user_id?: string;
          account_id: string;
          category_id?: string | null;
          kind: TransactionKind;
          transfer_id?: string | null;
          amount_cents: number;
          occurred_on?: string;
          note?: string | null;
          created_at?: string;
          bill_id?: string | null;
          person_id?: string | null;
        };
        Update: Partial<Database['public']['Tables']['transactions']['Insert']>;
        Relationships: [
          {
            foreignKeyName: 'transactions_account_id_fkey';
            columns: ['account_id'];
            isOneToOne: false;
            referencedRelation: 'accounts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'transactions_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
      };
      cig_packs: {
        Row: {
          id: string;
          user_id: string;
          transaction_id: string | null;
          brand: string;
          packs: number;
          cigarettes: number;
          price_cents: number | null;
          place: string | null;
          bought_on: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          transaction_id?: string | null;
          brand: string;
          packs?: number;
          cigarettes?: number;
          price_cents?: number | null;
          place?: string | null;
          bought_on?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['cig_packs']['Insert']>;
        Relationships: [];
      };
      cig_smokes: {
        Row: {
          id: string;
          user_id: string;
          brand: string;
          note: string | null;
          smoked_at: string;
          /** The pack it came out of (null: the oldest pack of the brand, or not from the stash). */
          pack_id: string | null;
          /** False for cigarettes that weren't yours (bummed, bought single): they don't touch the stock. */
          from_stash: boolean;
          /** Given to someone (a person_items row): left the stash but wasn't smoked. */
          given_item: string | null;
        };
        Insert: {
          id?: string;
          user_id?: string;
          brand: string;
          note?: string | null;
          smoked_at?: string;
          pack_id?: string | null;
          from_stash?: boolean;
          given_item?: string | null;
        };
        Update: Partial<Database['public']['Tables']['cig_smokes']['Insert']>;
        Relationships: [];
      };
      people: {
        Row: { id: string; name: string; emoji: string; created_at: string };
        Insert: { id?: string; name: string; emoji?: string; created_at?: string };
        Update: Partial<Database['public']['Tables']['people']['Insert']>;
        Relationships: [];
      };
      person_items: {
        Row: {
          id: string;
          person_id: string;
          kind: 'money' | 'cigarettes';
          /** > 0: they owe you; < 0: you owe them. Millimes for money, a count for cigarettes. */
          amount: number;
          gift: boolean;
          brand: string | null;
          note: string | null;
          occurred_on: string;
          transaction_id: string | null;
          paid_for: string | null;
          created_at: string;
          /** What they were buying, when you helped them pay for something. */
          category_id: string | null;
        };
        Insert: {
          id?: string;
          person_id: string;
          kind: 'money' | 'cigarettes';
          amount: number;
          gift?: boolean;
          brand?: string | null;
          note?: string | null;
          occurred_on?: string;
          transaction_id?: string | null;
          paid_for?: string | null;
          created_at?: string;
          category_id?: string | null;
        };
        Update: Partial<Database['public']['Tables']['person_items']['Insert']>;
        Relationships: [];
      };
      gym_visits: {
        Row: {
          id: string;
          user_id: string;
          visited_at: string;
          workout: string | null;
          note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          visited_at?: string;
          workout?: string | null;
          note?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['gym_visits']['Insert']>;
        Relationships: [];
      };
      // On-device only: payments planned for the month (rent, internet...). amount_cents is positive.
      bills: {
        Row: {
          id: string;
          name: string;
          amount_cents: number;
          due_day: number;
          pot: 'card' | 'cash';
          category_id: string | null;
          repeat: BillRepeat;
          /** 'YYYY-MM' for one-off bills. */
          once_month: string | null;
          active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          amount_cents: number;
          due_day: number;
          pot?: 'card' | 'cash';
          category_id?: string | null;
          repeat?: BillRepeat;
          once_month?: string | null;
          active?: boolean;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['bills']['Insert']>;
        Relationships: [];
      };
      // On-device only: when a money month starts, if not on its 1st ('YYYY-MM', 'YYYY-MM-DD').
      month_starts: {
        Row: { month: string; starts_on: string; asked_on: string | null };
        Insert: { month: string; starts_on: string; asked_on?: string | null };
        Update: Partial<Database['public']['Tables']['month_starts']['Insert']>;
        Relationships: [];
      };
      // On-device only: what was eaten. `items` is a list of foods, stored as JSON text.
      meals: {
        Row: {
          id: string;
          eaten_at: string;
          kind: 'breakfast' | 'lunch' | 'dinner' | 'snack';
          name: string;
          kcal: number;
          /** The likely range of an estimate. */
          kcal_low: number | null;
          kcal_high: number | null;
          protein: number;
          carbs: number;
          fat: number;
          items: unknown[];
          /** What the estimate assumed. */
          note: string | null;
          source: 'me' | 'claude';
          /** You changed the amounts of an estimate. */
          corrected: boolean;
          /** Chosen icon (see lib/food-icons.ts); empty: the one that fits the name. */
          icon: string | null;
          created_at: string;
        };
        Insert: { name: string; kind: string; kcal: number; items?: string };
        Update: Partial<Database['public']['Tables']['meals']['Insert']>;
        Relationships: [];
      };
      // On-device only, one row: your daily goal and the details it was worked out from.
      food_profile: {
        Row: {
          id: number;
          sex: 'male' | 'female';
          birth_year: number;
          height_cm: number;
          weight_kg: number;
          activity: 'low' | 'light' | 'medium' | 'high';
          goal: 'lose' | 'keep' | 'gain';
          kcal: number;
          protein: number;
          carbs: number;
          fat: number;
        };
        Insert: Database['public']['Tables']['food_profile']['Row'];
        Update: Partial<Database['public']['Tables']['food_profile']['Row']>;
        Relationships: [];
      };
      prayer_logs: {
        Row: { id: string; user_id: string; day: string; prayer: PrayerName; status: PrayerStatus; logged_at: string };
        Insert: { id?: string; user_id?: string; day: string; prayer: PrayerName; status: PrayerStatus; logged_at?: string };
        Update: Partial<Database['public']['Tables']['prayer_logs']['Insert']>;
        Relationships: [];
      };
      custom_exercises: {
        Row: { name: string; kind: ExerciseKind; created_at: string };
        Insert: { name: string; kind: ExerciseKind; created_at?: string };
        Update: Partial<Database['public']['Tables']['custom_exercises']['Insert']>;
        Relationships: [];
      };
      routines: {
        Row: { id: string; name: string; emoji: string; exercises: RoutineExercise[]; position: number; created_at: string };
        Insert: { id?: string; name: string; emoji?: string; exercises?: string; position?: number; created_at?: string };
        Update: Partial<Database['public']['Tables']['routines']['Insert']>;
        Relationships: [];
      };
      workouts: {
        /** performed_at = when the session started; ended_at is null for older entries. */
        Row: {
          id: string;
          user_id: string;
          performed_at: string;
          ended_at: string | null;
          name: string | null;
          note: string | null;
          created_at: string;
          routine_id: string | null;
          /** Done exactly as the routine, changed from it, or no routine at all. */
          origin: WorkoutOrigin | null;
        };
        Insert: {
          id?: string;
          user_id?: string;
          performed_at?: string;
          ended_at?: string | null;
          name?: string | null;
          note?: string | null;
          created_at?: string;
          routine_id?: string | null;
          origin?: WorkoutOrigin | null;
        };
        Update: Partial<Database['public']['Tables']['workouts']['Insert']>;
        Relationships: [];
      };
      workout_sets: {
        Row: {
          id: string;
          user_id: string;
          workout_id: string;
          exercise: string;
          position: number;
          weight_kg: number | null;
          reps: number | null;
          duration_s: number | null;
          speed_kmh: number | null;
          /** Treadmill incline in %, or resistance level on bikes, ellipticals, stairs and rowers. */
          incline: number | null;
          distance_km: number | null;
          done_at: string | null;
          set_type: SetType;
        };
        Insert: {
          id?: string;
          user_id?: string;
          workout_id: string;
          exercise: string;
          position?: number;
          weight_kg?: number | null;
          reps?: number | null;
          duration_s?: number | null;
          speed_kmh?: number | null;
          incline?: number | null;
          distance_km?: number | null;
          done_at?: string | null;
          set_type?: SetType;
        };
        Update: Partial<Database['public']['Tables']['workout_sets']['Insert']>;
        Relationships: [
          {
            foreignKeyName: 'workout_sets_workout_id_fkey';
            columns: ['workout_id'];
            isOneToOne: false;
            referencedRelation: 'workouts';
            referencedColumns: ['id'];
          },
        ];
      };
      history: {
        Row: {
          id: number;
          user_id: string;
          group_id: number;
          at: string;
          op: 'insert' | 'update' | 'delete';
          table_name: 'transactions' | 'categories';
          row_id: string;
          old_row: Json | null;
          new_row: Json | null;
          undone: boolean;
        };
        Insert: never;
        Update: { undone?: boolean };
        Relationships: [];
      };
    };
    Views: {
      cig_stock: {
        Row: { brand: string; bought: number; smoked: number; left_count: number };
        Relationships: [];
      };
      cig_pack_use: {
        Row: { pack_id: string; smoked: number };
        Relationships: [];
      };
      cig_loose_use: {
        Row: { brand: string; smoked: number };
        Relationships: [];
      };
      account_balances: {
        Row: {
          id: string;
          kind: AccountKind;
          name: string;
          currency: string;
          balance_cents: number;
        };
        Relationships: [];
      };
      entries: {
        Row: {
          id: string;
          kind: TransactionKind;
          amount_cents: number;
          category_id: string | null;
          transfer_id: string | null;
          note: string | null;
          occurred_on: string;
          created_at: string;
          account_kind: AccountKind;
          to_account_kind: AccountKind | null;
          person_id: string | null;
          person_name: string | null;
        };
        Relationships: [];
      };
      person_balances: {
        Row: { id: string; name: string; emoji: string; created_at: string; money: number; cigarettes: number; last_on: string | null };
        Relationships: [];
      };
    };
    Functions: {
      list_app_users: {
        Args: never;
        Returns: {
          username: string;
          display_name: string;
          icon: string;
          has_password: boolean;
        }[];
      };
      move_money: {
        Args: { amount: number; from_pot: AccountKind; to_pot: AccountKind; note?: string | null; occurred_on?: string };
        Returns: string;
      };
      replay_history: {
        Args: { group_id: number; redo: boolean };
        Returns: undefined;
      };
      update_transfer: {
        Args: {
          transfer: string;
          amount: number;
          from_pot: AccountKind;
          to_pot: AccountKind;
          note?: string | null;
          occurred_on?: string;
        };
        Returns: undefined;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];
