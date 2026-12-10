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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      ai_recipe_tags: {
        Row: {
          confidence: number | null
          generated_at: string
          household_id: string
          id: string
          recipe_id: string
          tag: string
        }
        Insert: {
          confidence?: number | null
          generated_at?: string
          household_id: string
          id?: string
          recipe_id: string
          tag: string
        }
        Update: {
          confidence?: number | null
          generated_at?: string
          household_id?: string
          id?: string
          recipe_id?: string
          tag?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_recipe_tags_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_recipe_tags_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      always_on_hand: {
        Row: {
          created_at: string
          household_id: string
          id: string
          name: string
          on_hand: boolean
          updated_at: string
        }
        Insert: {
          created_at?: string
          household_id: string
          id?: string
          name: string
          on_hand?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          household_id?: string
          id?: string
          name?: string
          on_hand?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "always_on_hand_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      swap_rule_skips: {
        Row: {
          created_at: string
          household_id: string
          id: string
          plan_id: string
          recipe_id: string
          rule_id: string
        }
        Insert: {
          created_at?: string
          household_id: string
          id?: string
          plan_id: string
          recipe_id: string
          rule_id: string
        }
        Update: {
          created_at?: string
          household_id?: string
          id?: string
          plan_id?: string
          recipe_id?: string
          rule_id?: string
        }
        Relationships: []
      }
      swap_rules: {
        Row: {
          created_at: string
          created_by: string | null
          from_name: string
          household_id: string
          id: string
          to_name: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          from_name: string
          household_id: string
          id?: string
          to_name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          from_name?: string
          household_id?: string
          id?: string
          to_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "swap_rules_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      away_meals: {
        Row: {
          calories: number
          carbs_g: number
          created_at: string
          created_by: string | null
          day_index: number
          description: string
          fat_g: number
          household_id: string
          id: string
          member_profile_id: string | null
          member_user_id: string | null
          plan_id: string
          protein_g: number
          slot_name: string
        }
        Insert: {
          calories?: number
          carbs_g?: number
          created_at?: string
          created_by?: string | null
          day_index: number
          description: string
          fat_g?: number
          household_id: string
          id?: string
          member_profile_id?: string | null
          member_user_id?: string | null
          plan_id: string
          protein_g?: number
          slot_name: string
        }
        Update: {
          calories?: number
          carbs_g?: number
          created_at?: string
          created_by?: string | null
          day_index?: number
          description?: string
          fat_g?: number
          household_id?: string
          id?: string
          member_profile_id?: string | null
          member_user_id?: string | null
          plan_id?: string
          protein_g?: number
          slot_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "away_meals_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "away_meals_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "member_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "away_meals_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "meal_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      client_errors: {
        Row: {
          context: Json
          created_at: string
          household_id: string | null
          id: string
          message: string
          source: string
          stack: string | null
          url: string | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          context?: Json
          created_at?: string
          household_id?: string | null
          id?: string
          message: string
          source?: string
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          context?: Json
          created_at?: string
          household_id?: string | null
          id?: string
          message?: string
          source?: string
          stack?: string | null
          url?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      cook_sessions: {
        Row: {
          batch_prep_session_key: string | null
          completed_at: string | null
          household_id: string
          id: string
          meal_id: string | null
          mode: string | null
          recipe_id: string | null
          recipe_ids: string[]
          started_at: string
          started_by: string
          status: string
          step_state: Json
          updated_at: string
        }
        Insert: {
          batch_prep_session_key?: string | null
          completed_at?: string | null
          household_id: string
          id?: string
          meal_id?: string | null
          mode?: string | null
          recipe_id?: string | null
          recipe_ids?: string[]
          started_at?: string
          started_by: string
          status?: string
          step_state?: Json
          updated_at?: string
        }
        Update: {
          batch_prep_session_key?: string | null
          completed_at?: string | null
          household_id?: string
          id?: string
          meal_id?: string | null
          mode?: string | null
          recipe_id?: string | null
          recipe_ids?: string[]
          started_at?: string
          started_by?: string
          status?: string
          step_state?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cook_sessions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cook_sessions_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cook_sessions_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_foods: {
        Row: {
          calories_per_100g: number
          carbs_per_100g: number
          created_at: string
          created_by: string
          deleted_at: string | null
          fat_per_100g: number
          fiber_per_100g: number | null
          household_id: string
          id: string
          micronutrients: Json
          name: string
          portions: Json
          protein_per_100g: number
          serving_description: string | null
          serving_grams: number
          sodium_per_100g: number | null
          sugar_per_100g: number | null
          updated_at: string
        }
        Insert: {
          calories_per_100g: number
          carbs_per_100g: number
          created_at?: string
          created_by: string
          deleted_at?: string | null
          fat_per_100g: number
          fiber_per_100g?: number | null
          household_id: string
          id?: string
          micronutrients?: Json
          name: string
          portions?: Json
          protein_per_100g: number
          serving_description?: string | null
          serving_grams: number
          sodium_per_100g?: number | null
          sugar_per_100g?: number | null
          updated_at?: string
        }
        Update: {
          calories_per_100g?: number
          carbs_per_100g?: number
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          fat_per_100g?: number
          fiber_per_100g?: number | null
          household_id?: string
          id?: string
          micronutrients?: Json
          name?: string
          portions?: Json
          protein_per_100g?: number
          serving_description?: string | null
          serving_grams?: number
          sodium_per_100g?: number | null
          sugar_per_100g?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_foods_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      dietary_restrictions: {
        Row: {
          custom_entries: string[]
          household_id: string
          id: string
          member_profile_id: string | null
          member_user_id: string | null
          predefined: string[]
          updated_at: string
        }
        Insert: {
          custom_entries?: string[]
          household_id: string
          id?: string
          member_profile_id?: string | null
          member_user_id?: string | null
          predefined?: string[]
          updated_at?: string
        }
        Update: {
          custom_entries?: string[]
          household_id?: string
          id?: string
          member_profile_id?: string | null
          member_user_id?: string | null
          predefined?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dietary_restrictions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dietary_restrictions_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "member_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_notes: {
        Row: {
          author_email: string
          body: string
          context: Json
          created_at: string
          household_id: string | null
          id: string
          kind: string
          resolution: string | null
          resolved_at: string | null
          route: string
          status: string
          user_id: string
        }
        Insert: {
          author_email: string
          body: string
          context?: Json
          created_at?: string
          household_id?: string | null
          id?: string
          kind: string
          resolution?: string | null
          resolved_at?: string | null
          route: string
          status?: string
          user_id?: string
        }
        Update: {
          author_email?: string
          body?: string
          context?: Json
          created_at?: string
          household_id?: string | null
          id?: string
          kind?: string
          resolution?: string | null
          resolved_at?: string | null
          route?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      food_logs: {
        Row: {
          calories_per_serving: number
          carbs_per_serving: number
          cost: number | null
          created_at: string
          fat_per_serving: number
          household_id: string
          id: string
          is_private: boolean
          item_brand?: string | null
          item_id: string | null
          item_name: string
          item_type: string | null
          log_date: string
          logged_by: string
          meal_id: string | null
          member_profile_id: string | null
          member_user_id: string | null
          micronutrients: Json
          protein_per_serving: number
          serving_grams: number | null
          ingredient_grams: Json | null
          serving_is_liquid: boolean | null
          serving_unit: string | null
          servings_logged: number
          slot_name: string | null
          updated_at: string
        }
        Insert: {
          calories_per_serving: number
          carbs_per_serving: number
          cost?: number | null
          created_at?: string
          fat_per_serving: number
          household_id: string
          id?: string
          is_private?: boolean
          item_brand?: string | null
          item_id?: string | null
          item_name: string
          item_type?: string | null
          log_date: string
          logged_by: string
          meal_id?: string | null
          member_profile_id?: string | null
          member_user_id?: string | null
          micronutrients?: Json
          protein_per_serving: number
          serving_grams?: number | null
          ingredient_grams?: Json | null
          serving_is_liquid?: boolean | null
          serving_unit?: string | null
          servings_logged: number
          slot_name?: string | null
          updated_at?: string
        }
        Update: {
          calories_per_serving?: number
          carbs_per_serving?: number
          cost?: number | null
          created_at?: string
          fat_per_serving?: number
          household_id?: string
          id?: string
          is_private?: boolean
          item_brand?: string | null
          item_id?: string | null
          item_name?: string
          item_type?: string | null
          log_date?: string
          logged_by?: string
          meal_id?: string | null
          member_profile_id?: string | null
          member_user_id?: string | null
          micronutrients?: Json
          protein_per_serving?: number
          serving_grams?: number | null
          ingredient_grams?: Json | null
          serving_is_liquid?: boolean | null
          serving_unit?: string | null
          servings_logged?: number
          slot_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_logs_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_logs_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_logs_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "member_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      food_prices: {
        Row: {
          brand: string | null
          cost_per_100g: number
          cost_per_unit: number | null
          created_at: string
          created_by: string
          food_id: string
          food_name: string
          grams_per_unit: number | null
          unit_size_unit: string | null
          household_id: string
          id: string
          pack_count: number | null
          pack_price: number | null
          pack_size: string | null
          source_date: string | null
          source_note: string | null
          store: string
          updated_at: string
        }
        Insert: {
          brand?: string | null
          cost_per_100g: number
          cost_per_unit?: number | null
          created_at?: string
          created_by: string
          food_id: string
          food_name: string
          grams_per_unit?: number | null
          unit_size_unit?: string | null
          household_id: string
          id?: string
          pack_count?: number | null
          pack_price?: number | null
          pack_size?: string | null
          source_date?: string | null
          source_note?: string | null
          store?: string
          updated_at?: string
        }
        Update: {
          brand?: string | null
          cost_per_100g?: number
          cost_per_unit?: number | null
          created_at?: string
          created_by?: string
          food_id?: string
          food_name?: string
          grams_per_unit?: number | null
          unit_size_unit?: string | null
          household_id?: string
          id?: string
          pack_count?: number | null
          pack_price?: number | null
          pack_size?: string | null
          source_date?: string | null
          source_note?: string | null
          store?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_prices_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      grocery_items: {
        Row: {
          brand: string | null
          unit_size: number | null
          unit_size_unit: string | null
          serving_description: string | null
          serving_unit: string | null
          serving_grams: number | null
          servings_per_unit: number | null
          serving_calories: number | null
          serving_protein_g: number | null
          serving_carbs_g: number | null
          serving_fat_g: number | null
          serving_fiber_g: number | null
          serving_sugar_g: number | null
          serving_sodium_mg: number | null
          serving_micronutrients: Json
          category: string
          category_source: string
          checked_at: string | null
          checked_by: string | null
          created_at: string
          estimated_cost: number | null
          food_id: string | null
          for_recipes: string[] | null
          food_name: string
          household_id: string
          id: string
          is_checked: boolean
          is_manual: boolean
          is_staple_restock: boolean
          list_id: string
          notes: string | null
          quantity: number | null
          unit: string | null
          updated_at: string
        }
        Insert: {
          brand?: string | null
          unit_size?: number | null
          unit_size_unit?: string | null
          serving_description?: string | null
          serving_unit?: string | null
          serving_grams?: number | null
          servings_per_unit?: number | null
          serving_calories?: number | null
          serving_protein_g?: number | null
          serving_carbs_g?: number | null
          serving_fat_g?: number | null
          serving_fiber_g?: number | null
          serving_sugar_g?: number | null
          serving_sodium_mg?: number | null
          serving_micronutrients?: Json
          category?: string
          category_source?: string
          checked_at?: string | null
          checked_by?: string | null
          created_at?: string
          estimated_cost?: number | null
          food_id?: string | null
          for_recipes?: string[] | null
          food_name: string
          household_id: string
          id?: string
          is_checked?: boolean
          is_manual?: boolean
          is_staple_restock?: boolean
          list_id: string
          notes?: string | null
          quantity?: number | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          brand?: string | null
          unit_size?: number | null
          unit_size_unit?: string | null
          serving_description?: string | null
          serving_unit?: string | null
          serving_grams?: number | null
          servings_per_unit?: number | null
          serving_calories?: number | null
          serving_protein_g?: number | null
          serving_carbs_g?: number | null
          serving_fat_g?: number | null
          serving_fiber_g?: number | null
          serving_sugar_g?: number | null
          serving_sodium_mg?: number | null
          serving_micronutrients?: Json
          category?: string
          category_source?: string
          checked_at?: string | null
          checked_by?: string | null
          created_at?: string
          estimated_cost?: number | null
          food_id?: string | null
          for_recipes?: string[] | null
          food_name?: string
          household_id?: string
          id?: string
          is_checked?: boolean
          is_manual?: boolean
          is_staple_restock?: boolean
          list_id?: string
          notes?: string | null
          quantity?: number | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "grocery_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grocery_items_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "grocery_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      grocery_list_charges: {
        Row: {
          amount: number
          created_at: string
          household_id: string
          id: string
          kind: string
          label: string | null
          list_id: string
          store: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          household_id: string
          id?: string
          kind: string
          label?: string | null
          list_id: string
          store?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          household_id?: string
          id?: string
          kind?: string
          label?: string | null
          list_id?: string
          store?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grocery_list_charges_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grocery_list_charges_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "grocery_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      grocery_lists: {
        Row: {
          generated_at: string
          discount_amount: number
          discount_label: string | null
          fees_amount: number
          fees_label: string | null
          fees_logged_at: string | null
          generated_by: string
          tax_amount: number
          tax_label: string | null
          household_id: string
          id: string
          week_start: string
        }
        Insert: {
          generated_at?: string
          discount_amount?: number
          discount_label?: string | null
          fees_amount?: number
          fees_label?: string | null
          fees_logged_at?: string | null
          generated_by: string
          tax_amount?: number
          tax_label?: string | null
          household_id: string
          id?: string
          week_start: string
        }
        Update: {
          generated_at?: string
          discount_amount?: number
          discount_label?: string | null
          fees_amount?: number
          fees_label?: string | null
          fees_logged_at?: string | null
          generated_by?: string
          tax_amount?: number
          tax_label?: string | null
          household_id?: string
          id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "grocery_lists_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      household_invites: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          household_id: string
          id: string
          role: Database["public"]["Enums"]["household_role"]
          token: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          created_by: string
          expires_at?: string
          household_id: string
          id?: string
          role?: Database["public"]["Enums"]["household_role"]
          token?: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          household_id?: string
          id?: string
          role?: Database["public"]["Enums"]["household_role"]
          token?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "household_invites_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      household_members: {
        Row: {
          household_id: string
          id: string
          joined_at: string
          role: Database["public"]["Enums"]["household_role"]
          user_id: string
        }
        Insert: {
          household_id: string
          id?: string
          joined_at?: string
          role?: Database["public"]["Enums"]["household_role"]
          user_id: string
        }
        Update: {
          household_id?: string
          id?: string
          joined_at?: string
          role?: Database["public"]["Enums"]["household_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_members_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_members_user_id_profiles_fk"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      households: {
        Row: {
          auto_draft_enabled: boolean
          batch_freezer_portions: number | null
          created_at: string
          id: string
          meal_cutoff_hours: Json | null
          name: string
          week_start_day: number
          weekly_budget: number | null
        }
        Insert: {
          auto_draft_enabled?: boolean
          batch_freezer_portions?: number | null
          created_at?: string
          id?: string
          meal_cutoff_hours?: Json | null
          name: string
          week_start_day?: number
          weekly_budget?: number | null
        }
        Update: {
          auto_draft_enabled?: boolean
          batch_freezer_portions?: number | null
          created_at?: string
          id?: string
          meal_cutoff_hours?: Json | null
          name?: string
          week_start_day?: number
          weekly_budget?: number | null
        }
        Relationships: []
      }
      inventory_items: {
        Row: {
          added_by: string
          brand: string | null
          created_at: string
          eat_as_is: boolean
          expires_at: string | null
          food_id: string | null
          food_name: string
          household_id: string
          id: string
          is_leftover: boolean
          is_opened: boolean
          is_ready_meal: boolean
          is_staple: boolean
          leftover_from_recipe_id: string | null
          nutrition_source: string | null
          piece_grams?: number | null
          purchase_price: number | null
          purchased_at: string
          quantity_remaining: number
          ready_meal_slots: string[] | null
          removed_at: string | null
          removed_reason: string | null
          serving_calories: number | null
          serving_carbs_g: number | null
          serving_fat_g: number | null
          serving_grams: number | null
          serving_protein_g: number | null
          servings_per_unit: number | null
          storage_location: string
          unit: string
          unit_size: number | null
          unit_size_unit: string | null
          updated_at: string
          use_up: boolean
        }
        Insert: {
          added_by: string
          brand?: string | null
          created_at?: string
          eat_as_is?: boolean
          expires_at?: string | null
          food_id?: string | null
          food_name: string
          household_id: string
          id?: string
          is_leftover?: boolean
          is_opened?: boolean
          is_ready_meal?: boolean
          is_staple?: boolean
          leftover_from_recipe_id?: string | null
          nutrition_source?: string | null
          piece_grams?: number | null
          purchase_price?: number | null
          purchased_at?: string
          quantity_remaining: number
          ready_meal_slots?: string[] | null
          removed_at?: string | null
          removed_reason?: string | null
          serving_calories?: number | null
          serving_carbs_g?: number | null
          serving_fat_g?: number | null
          serving_grams?: number | null
          serving_protein_g?: number | null
          servings_per_unit?: number | null
          storage_location: string
          unit: string
          unit_size?: number | null
          unit_size_unit?: string | null
          updated_at?: string
          use_up?: boolean
        }
        Update: {
          added_by?: string
          brand?: string | null
          created_at?: string
          eat_as_is?: boolean
          expires_at?: string | null
          food_id?: string | null
          food_name?: string
          household_id?: string
          id?: string
          is_leftover?: boolean
          is_opened?: boolean
          is_ready_meal?: boolean
          is_staple?: boolean
          leftover_from_recipe_id?: string | null
          nutrition_source?: string | null
          piece_grams?: number | null
          purchase_price?: number | null
          purchased_at?: string
          quantity_remaining?: number
          ready_meal_slots?: string[] | null
          removed_at?: string | null
          removed_reason?: string | null
          serving_calories?: number | null
          serving_carbs_g?: number | null
          serving_fat_g?: number | null
          serving_grams?: number | null
          serving_protein_g?: number | null
          servings_per_unit?: number | null
          storage_location?: string
          unit?: string
          unit_size?: number | null
          unit_size_unit?: string | null
          updated_at?: string
          use_up?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_items: {
        Row: {
          calories_per_100g: number
          carbs_per_100g: number
          created_at: string
          fat_per_100g: number
          id: string
          item_id: string
          item_name: string
          item_type: string
          meal_id: string
          protein_per_100g: number
          quantity_grams: number
          sort_order: number
        }
        Insert: {
          calories_per_100g: number
          carbs_per_100g: number
          created_at?: string
          fat_per_100g: number
          id?: string
          item_id: string
          item_name?: string
          item_type: string
          meal_id: string
          protein_per_100g: number
          quantity_grams: number
          sort_order?: number
        }
        Update: {
          calories_per_100g?: number
          carbs_per_100g?: number
          created_at?: string
          fat_per_100g?: number
          id?: string
          item_id?: string
          item_name?: string
          item_type?: string
          meal_id?: string
          protein_per_100g?: number
          quantity_grams?: number
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "meal_items_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_plan_slots: {
        Row: {
          cook_servings: number | null
          cook_servings_meal_id: string | null
          member_servings: Json | null
          member_servings_meal_id: string | null
          created_at: string
          day_index: number
          extra_portions: number
          fill_note: string | null
          fill_source: string | null
          freezer_portions: number
          generation_rationale: string | null
          id: string
          is_locked: boolean
          is_override: boolean
          is_placeholder: boolean
          make_day_before?: boolean
          leftover_of_day: number | null
          leftover_of_slot: string | null
          meal_id: string | null
          packed_for: string | null
          packed_note: string | null
          packed_source: string | null
          plan_id: string
          slot_name: string
          slot_order: number
        }
        Insert: {
          cook_servings?: number | null
          cook_servings_meal_id?: string | null
          member_servings?: Json | null
          member_servings_meal_id?: string | null
          created_at?: string
          day_index: number
          extra_portions?: number
          fill_note?: string | null
          fill_source?: string | null
          freezer_portions?: number
          generation_rationale?: string | null
          id?: string
          is_locked?: boolean
          is_override?: boolean
          is_placeholder?: boolean
          make_day_before?: boolean
          leftover_of_day?: number | null
          leftover_of_slot?: string | null
          meal_id?: string | null
          packed_for?: string | null
          packed_note?: string | null
          packed_source?: string | null
          plan_id: string
          slot_name: string
          slot_order?: number
        }
        Update: {
          cook_servings?: number | null
          cook_servings_meal_id?: string | null
          member_servings?: Json | null
          member_servings_meal_id?: string | null
          created_at?: string
          day_index?: number
          extra_portions?: number
          fill_note?: string | null
          fill_source?: string | null
          freezer_portions?: number
          generation_rationale?: string | null
          id?: string
          is_locked?: boolean
          is_override?: boolean
          is_placeholder?: boolean
          make_day_before?: boolean
          leftover_of_day?: number | null
          leftover_of_slot?: string | null
          meal_id?: string | null
          packed_for?: string | null
          packed_note?: string | null
          packed_source?: string | null
          plan_id?: string
          slot_name?: string
          slot_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "meal_plan_slots_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_plan_slots_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "meal_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_plan_template_slots: {
        Row: {
          day_index: number
          id: string
          meal_id: string | null
          slot_name: string
          slot_order: number
          template_id: string
        }
        Insert: {
          day_index: number
          id?: string
          meal_id?: string | null
          slot_name: string
          slot_order?: number
          template_id: string
        }
        Update: {
          day_index?: number
          id?: string
          meal_id?: string | null
          slot_name?: string
          slot_order?: number
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_plan_template_slots_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_plan_template_slots_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "meal_plan_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_plan_templates: {
        Row: {
          created_at: string
          created_by: string
          household_id: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          created_by: string
          household_id: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string
          household_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_plan_templates_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_plans: {
        Row: {
          created_at: string
          created_by: string
          household_id: string
          id: string
          week_start: string
        }
        Insert: {
          created_at?: string
          created_by: string
          household_id: string
          id?: string
          week_start: string
        }
        Update: {
          created_at?: string
          created_by?: string
          household_id?: string
          id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_plans_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      meals: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          household_id: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          deleted_at?: string | null
          household_id: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          household_id?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meals_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      member_notices: {
        Row: {
          created_at: string
          household_id: string
          id: string
          message: string
          read_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          household_id: string
          id?: string
          message: string
          read_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          household_id?: string
          id?: string
          message?: string
          read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_notices_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      member_profiles: {
        Row: {
          birth_year: number | null
          created_at: string
          household_id: string
          id: string
          is_child: boolean
          managed_by: string
          name: string
        }
        Insert: {
          birth_year?: number | null
          created_at?: string
          household_id: string
          id?: string
          is_child?: boolean
          managed_by: string
          name: string
        }
        Update: {
          birth_year?: number | null
          created_at?: string
          household_id?: string
          id?: string
          is_child?: boolean
          managed_by?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_profiles_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      member_schedule_exceptions: {
        Row: {
          created_at: string
          day_of_week: number
          household_id: string
          id: string
          member_profile_id: string | null
          member_user_id: string | null
          slot_name: string
          status: string
          week_start: string
        }
        Insert: {
          created_at?: string
          day_of_week: number
          household_id: string
          id?: string
          member_profile_id?: string | null
          member_user_id?: string | null
          slot_name: string
          status: string
          week_start: string
        }
        Update: {
          created_at?: string
          day_of_week?: number
          household_id?: string
          id?: string
          member_profile_id?: string | null
          member_user_id?: string | null
          slot_name?: string
          status?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_schedule_exceptions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_schedule_exceptions_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "member_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_schedule_slots: {
        Row: {
          day_of_week: number
          household_id: string
          id: string
          member_profile_id: string | null
          member_user_id: string | null
          slot_name: string
          status: string
          updated_at: string
        }
        Insert: {
          day_of_week: number
          household_id: string
          id?: string
          member_profile_id?: string | null
          member_user_id?: string | null
          slot_name: string
          status?: string
          updated_at?: string
        }
        Update: {
          day_of_week?: number
          household_id?: string
          id?: string
          member_profile_id?: string | null
          member_user_id?: string | null
          slot_name?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_schedule_slots_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_schedule_slots_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "member_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      nutrition_targets: {
        Row: {
          activity_level: string | null
          birth_date: string | null
          calories: number | null
          carbs_g: number | null
          created_at: string
          custom_goals: Json
          due_date: string | null
          fat_g: number | null
          height_cm: number | null
          household_id: string
          id: string
          is_pregnant: boolean
          macro_mode: string
          member_profile_id: string | null
          micronutrients: Json
          notes: string | null
          portion_same_as?: string | null
          pre_pregnancy_weight_kg: number | null
          pregnancy_allowed: string[]
          protein_g: number | null
          sex: string | null
          target_weight_kg: number | null
          updated_at: string
          user_id: string | null
          weight_kg: number | null
        }
        Insert: {
          activity_level?: string | null
          birth_date?: string | null
          calories?: number | null
          carbs_g?: number | null
          created_at?: string
          custom_goals?: Json
          due_date?: string | null
          fat_g?: number | null
          height_cm?: number | null
          household_id: string
          id?: string
          is_pregnant?: boolean
          macro_mode?: string
          member_profile_id?: string | null
          micronutrients?: Json
          notes?: string | null
          portion_same_as?: string | null
          pre_pregnancy_weight_kg?: number | null
          pregnancy_allowed?: string[]
          protein_g?: number | null
          sex?: string | null
          target_weight_kg?: number | null
          updated_at?: string
          user_id?: string | null
          weight_kg?: number | null
        }
        Update: {
          activity_level?: string | null
          birth_date?: string | null
          calories?: number | null
          carbs_g?: number | null
          created_at?: string
          custom_goals?: Json
          due_date?: string | null
          fat_g?: number | null
          height_cm?: number | null
          household_id?: string
          id?: string
          is_pregnant?: boolean
          macro_mode?: string
          member_profile_id?: string | null
          micronutrients?: Json
          notes?: string | null
          portion_same_as?: string | null
          pre_pregnancy_weight_kg?: number | null
          pregnancy_allowed?: string[]
          protein_g?: number | null
          sex?: string | null
          target_weight_kg?: number | null
          updated_at?: string
          user_id?: string | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "nutrition_targets_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nutrition_targets_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "member_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_chat_messages: {
        Row: {
          changes: Json
          content: string
          created_at: string
          household_id: string
          id: string
          plan_id: string
          role: string
          user_id: string | null
        }
        Insert: {
          changes?: Json
          content: string
          created_at?: string
          household_id: string
          id?: string
          plan_id: string
          role: string
          user_id?: string | null
        }
        Update: {
          changes?: Json
          content?: string
          created_at?: string
          household_id?: string
          id?: string
          plan_id?: string
          role?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_chat_messages_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_chat_messages_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "meal_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_extras: {
        Row: {
          batches: number
          created_at: string
          created_by: string | null
          day_index: number
          household_id: string
          id: string
          made_at: string | null
          note: string | null
          plan_id: string
          recipe_id: string
        }
        Insert: {
          batches?: number
          created_at?: string
          created_by?: string | null
          day_index: number
          household_id: string
          id?: string
          made_at?: string | null
          note?: string | null
          plan_id: string
          recipe_id: string
        }
        Update: {
          batches?: number
          created_at?: string
          created_by?: string | null
          day_index?: number
          household_id?: string
          id?: string
          made_at?: string | null
          note?: string | null
          plan_id?: string
          recipe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_extras_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_extras_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "meal_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_extras_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_generations: {
        Row: {
          completed_at: string | null
          constraint_snapshot: Json
          created_at: string
          error_message: string | null
          household_id: string
          id: string
          kind: string
          pass_count: number
          plan_id: string
          priority_order: string[]
          status: string
          triggered_by: string
        }
        Insert: {
          completed_at?: string | null
          constraint_snapshot?: Json
          created_at?: string
          error_message?: string | null
          household_id: string
          id?: string
          kind?: string
          pass_count?: number
          plan_id: string
          priority_order?: string[]
          status?: string
          triggered_by: string
        }
        Update: {
          completed_at?: string | null
          constraint_snapshot?: Json
          created_at?: string
          error_message?: string | null
          household_id?: string
          id?: string
          kind?: string
          pass_count?: number
          plan_id?: string
          priority_order?: string[]
          status?: string
          triggered_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_generations_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_generations_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "meal_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
        }
        Relationships: []
      }
      cook_timer_alarms: {
        Row: {
          created_at: string
          endpoint: string
          fire_at: string
          id: string
          label: string
          last_sent_at: string | null
          title: string
          url: string
          user_id: string
        }
        Insert: {
          created_at?: string
          endpoint: string
          fire_at: string
          id?: string
          label?: string
          last_sent_at?: string | null
          title?: string
          url?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          fire_at?: string
          id?: string
          label?: string
          last_sent_at?: string | null
          title?: string
          url?: string
          user_id?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          close_day_hour?: number | null
          evening_hour?: number | null
          morning_hour?: number | null
          time_zone?: string | null
          created_at: string
          endpoint: string
          household_id: string
          id: string
          p256dh: string
          user_id: string
        }
        Insert: {
          auth: string
          close_day_hour?: number | null
          evening_hour?: number | null
          morning_hour?: number | null
          time_zone?: string | null
          created_at?: string
          endpoint: string
          household_id: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          close_day_hour?: number | null
          evening_hour?: number | null
          morning_hour?: number | null
          time_zone?: string | null
          created_at?: string
          endpoint?: string
          household_id?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      recipe_chat_messages: {
        Row: {
          cleared_at: string | null
          content: string
          created_at: string
          household_id: string
          id: string
          recipes: Json
          role: string
          user_id: string
        }
        Insert: {
          cleared_at?: string | null
          content: string
          created_at?: string
          household_id: string
          id?: string
          recipes?: Json
          role: string
          user_id: string
        }
        Update: {
          cleared_at?: string | null
          content?: string
          created_at?: string
          household_id?: string
          id?: string
          recipes?: Json
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_chat_messages_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_ingredients: {
        Row: {
          calories_per_100g: number | null
          carbs_per_100g: number | null
          created_at: string
          display_amount: number | null
          display_unit: string | null
          fat_per_100g: number | null
          id: string
          ingredient_id: string
          ingredient_name: string | null
          ingredient_type: string
          micronutrients: Json | null
          protein_per_100g: number | null
          quantity_grams: number
          recipe_id: string
          sort_order: number
          weight_state: string
        }
        Insert: {
          calories_per_100g?: number | null
          carbs_per_100g?: number | null
          created_at?: string
          display_amount?: number | null
          display_unit?: string | null
          fat_per_100g?: number | null
          id?: string
          ingredient_id: string
          ingredient_name?: string | null
          ingredient_type: string
          micronutrients?: Json | null
          protein_per_100g?: number | null
          quantity_grams: number
          recipe_id: string
          sort_order?: number
          weight_state?: string
        }
        Update: {
          calories_per_100g?: number | null
          carbs_per_100g?: number | null
          created_at?: string
          display_amount?: number | null
          display_unit?: string | null
          fat_per_100g?: number | null
          id?: string
          ingredient_id?: string
          ingredient_name?: string | null
          ingredient_type?: string
          micronutrients?: Json | null
          protein_per_100g?: number | null
          quantity_grams?: number
          recipe_id?: string
          sort_order?: number
          weight_state?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_ingredients_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_ratings: {
        Row: {
          created_at: string
          household_id: string
          id: string
          rated_at: string
          rated_by_member_profile_id: string | null
          rated_by_user_id: string | null
          rating: number
          recipe_id: string
          recipe_name: string
        }
        Insert: {
          created_at?: string
          household_id: string
          id?: string
          rated_at?: string
          rated_by_member_profile_id?: string | null
          rated_by_user_id?: string | null
          rating: number
          recipe_id: string
          recipe_name: string
        }
        Update: {
          created_at?: string
          household_id?: string
          id?: string
          rated_at?: string
          rated_by_member_profile_id?: string | null
          rated_by_user_id?: string | null
          rating?: number
          recipe_id?: string
          recipe_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_ratings_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_ratings_rated_by_member_profile_id_fkey"
            columns: ["rated_by_member_profile_id"]
            isOneToOne: false
            referencedRelation: "member_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_ratings_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipes: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          freezer_friendly: boolean | null
          freezer_shelf_life_weeks: number | null
          description: string | null
          household_id: string
          id: string
          instructions: Json | null
          meal_types: string[]
          name: string
          notes: string | null
          prep_ahead: boolean
          prep_ahead_kind?: string | null
          cooked_grams_per_serving: number | null
          servings: number
          source_url: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by: string
          deleted_at?: string | null
          freezer_friendly?: boolean | null
          freezer_shelf_life_weeks?: number | null
          description?: string | null
          household_id: string
          id?: string
          instructions?: Json | null
          meal_types?: string[]
          name: string
          notes?: string | null
          prep_ahead?: boolean
          prep_ahead_kind?: string | null
          cooked_grams_per_serving?: number | null
          servings?: number
          source_url?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          freezer_friendly?: boolean | null
          freezer_shelf_life_weeks?: number | null
          description?: string | null
          household_id?: string
          id?: string
          instructions?: Json | null
          meal_types?: string[]
          name?: string
          notes?: string | null
          prep_ahead?: boolean
          prep_ahead_kind?: string | null
          cooked_grams_per_serving?: number | null
          servings?: number
          source_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipes_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      reference_food_prices: {
        Row: {
          cost_per_100g: number
          id: string
          ingredient_name: string
          quantity_label: string | null
          ref_period: string | null
          region: string
          source: string
          statcan_product_id: number | null
          updated_at: string
        }
        Insert: {
          cost_per_100g: number
          id?: string
          ingredient_name: string
          quantity_label?: string | null
          ref_period?: string | null
          region?: string
          source?: string
          statcan_product_id?: number | null
          updated_at?: string
        }
        Update: {
          cost_per_100g?: number
          id?: string
          ingredient_name?: string
          quantity_label?: string | null
          ref_period?: string | null
          region?: string
          source?: string
          statcan_product_id?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      day_closings: {
        Row: {
          closed_at: string
          closed_by: string | null
          day: string
          household_id: string
          id: string
          items_changed: number
          taken: Json
        }
        Insert: {
          closed_at?: string
          closed_by?: string | null
          day: string
          household_id: string
          id?: string
          items_changed?: number
          taken?: Json
        }
        Update: {
          closed_at?: string
          closed_by?: string | null
          day?: string
          household_id?: string
          id?: string
          items_changed?: number
          taken?: Json
        }
        Relationships: []
      }
      plan_ingredient_swaps: {
        Row: {
          action: string
          at_scale?: number | null
          auto: boolean
          rule_id: string | null
          created_at: string
          created_by: string | null
          household_id: string
          id: string
          ingredient_name: string
          plan_id: string
          recipe_id: string
          scratch_batches: number | null
          scratch_lines: Json | null
          with_amount: number | null
          with_grams: number | null
          with_name: string | null
          with_recipe_id: string | null
          with_unit: string | null
        }
        Insert: {
          action: string
          at_scale?: number | null
          auto?: boolean
          rule_id?: string | null
          created_at?: string
          created_by?: string | null
          household_id: string
          id?: string
          ingredient_name: string
          plan_id: string
          recipe_id: string
          scratch_batches?: number | null
          scratch_lines?: Json | null
          with_amount?: number | null
          with_grams?: number | null
          with_name?: string | null
          with_recipe_id?: string | null
          with_unit?: string | null
        }
        Update: {
          action?: string
          at_scale?: number | null
          auto?: boolean
          rule_id?: string | null
          created_at?: string
          created_by?: string | null
          household_id?: string
          id?: string
          ingredient_name?: string
          plan_id?: string
          recipe_id?: string
          scratch_batches?: number | null
          scratch_lines?: Json | null
          with_amount?: number | null
          with_grams?: number | null
          with_name?: string | null
          with_recipe_id?: string | null
          with_unit?: string | null
        }
        Relationships: []
      }
      slot_sides: {
        Row: {
          calories: number
          carbs_g: number
          created_at: string
          created_by: string | null
          day_index: number
          description: string
          fat_g: number
          household_id: string
          id: string
          make_day_before?: boolean
          not_for?: string[]
          plan_id: string
          protein_g: number
          recipe_id: string | null
          slot_name: string
        }
        Insert: {
          calories?: number
          carbs_g?: number
          created_at?: string
          created_by?: string | null
          day_index: number
          description: string
          fat_g?: number
          household_id: string
          id?: string
          make_day_before?: boolean
          not_for?: string[]
          plan_id: string
          protein_g?: number
          recipe_id?: string | null
          slot_name: string
        }
        Update: {
          calories?: number
          carbs_g?: number
          created_at?: string
          created_by?: string | null
          day_index?: number
          description?: string
          fat_g?: number
          household_id?: string
          id?: string
          make_day_before?: boolean
          not_for?: string[]
          plan_id?: string
          protein_g?: number
          recipe_id?: string | null
          slot_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "slot_sides_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "slot_sides_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "meal_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "slot_sides_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      spend_logs: {
        Row: {
          amount: number
          created_at: string
          household_id: string
          id: string
          deductions: Json | null
          is_partial: boolean
          log_date: string
          logged_by: string
          recipe_id: string | null
          source: string
          week_start: string
        }
        Insert: {
          amount: number
          created_at?: string
          household_id: string
          id?: string
          deductions?: Json | null
          is_partial?: boolean
          log_date: string
          logged_by: string
          recipe_id?: string | null
          source: string
          week_start: string
        }
        Update: {
          amount?: number
          created_at?: string
          household_id?: string
          id?: string
          deductions?: Json | null
          is_partial?: boolean
          log_date?: string
          logged_by?: string
          recipe_id?: string | null
          source?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "spend_logs_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      wont_eat_entries: {
        Row: {
          created_at: string
          food_name: string
          household_id: string
          id: string
          member_profile_id: string | null
          member_user_id: string | null
          source: string
          strength: string
        }
        Insert: {
          created_at?: string
          food_name: string
          household_id: string
          id?: string
          member_profile_id?: string | null
          member_user_id?: string | null
          source?: string
          strength?: string
        }
        Update: {
          created_at?: string
          food_name?: string
          household_id?: string
          id?: string
          member_profile_id?: string | null
          member_user_id?: string | null
          source?: string
          strength?: string
        }
        Relationships: [
          {
            foreignKeyName: "wont_eat_entries_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wont_eat_entries_member_profile_id_fkey"
            columns: ["member_profile_id"]
            isOneToOne: false
            referencedRelation: "member_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      invite_preview: {
        Args: {
          p_token: string
        }
        Returns: {
          invite_role: Database["public"]["Enums"]["household_role"]
          household_name: string
        }[]
      }
      join_household_with_invite: {
        Args: {
          p_token: string
        }
        Returns: Json
      }
      apply_swap_rules: {
        Args: {
          p_plan_id: string
        }
        Returns: number
      }
      can_write_away_meal: {
        Args: {
          p_household_id: string
          p_member_profile_id: string
          p_member_user_id: string
          p_plan_id: string
        }
        Returns: boolean
      }
      change_member_role: {
        Args: {
          member_row_id: string
          new_role: Database["public"]["Enums"]["household_role"]
        }
        Returns: undefined
      }
      get_user_household_id: { Args: never; Returns: string }
      get_user_household_role: { Args: never; Returns: string }
      has_valid_invite: { Args: { p_household_id: string }; Returns: boolean }
      leave_household: { Args: never; Returns: undefined }
      mark_invite_used: { Args: { invite_id: string }; Returns: undefined }
      remove_household_member: {
        Args: { member_row_id: string }
        Returns: undefined
      }
    }
    Enums: {
      household_role: "admin" | "member"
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
      household_role: ["admin", "member"],
    },
  },
} as const
