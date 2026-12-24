export type CafeStatus = 'trial' | 'active' | 'suspended';
export type CafePlan = 'starter' | 'standard';
export type MemberRole = 'owner' | 'staff';
export type ConsentSource = 'public_qr' | 'staff_entry' | 'owner_opt_out' | 'owner_update';

export interface Cafe {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  address: string;
  status: CafeStatus;
  plan: CafePlan;
  trial_ends_at: string | null;
  renews_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Membership {
  id: string;
  user_id: string;
  cafe_id: string;
  role: MemberRole;
  created_at: string;
}

export interface Customer {
  id: string;
  cafe_id: string;
  name: string;
  phone: string;
  birth_day: number | null;
  birth_month: number | null;
  tags: string[];
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Visit {
  id: string;
  cafe_id: string;
  customer_id: string;
  visited_at: string;
  visit_date_ist: string;
  bill_amount_inr: number | null;
  logged_by: string | null;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
}

export interface StaffInvite {
  id: string;
  cafe_id: string;
  email: string;
  role: MemberRole;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}

export interface TeamMember {
  membership_id: string;
  user_id: string;
  email: string;
  role: MemberRole;
  created_at: string;
}

export interface PublicCafeInfo {
  name: string;
  slug: string;
  logo_url: string | null;
  address: string;
  accepts_signups: boolean;
}

export interface LogVisitResult {
  status: 'logged' | 'already_counted';
  visit: Visit;
}

export interface AddCustomerResult {
  status: 'created' | 'exists';
  customer: Customer;
}

export interface RewardRule {
  id: string;
  cafe_id: string;
  visits_required: number;
  reward_text: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Redemption {
  id: string;
  cafe_id: string;
  customer_id: string;
  rule_id: string;
  reward_text_snapshot: string;
  visits_consumed: number;
  milestone_number: number;
  redeemed_by: string | null;
  redeemed_at: string;
}

export interface CustomerRewardStats {
  customer_id: string;
  total_visits: number;
  available_visits: number;
  redeemed_count: number;
  today_visited_at: string | null;
}

export interface RedeemRewardResult {
  status: 'redeemed' | 'insufficient_visits';
  redemption?: Redemption;
  available_visits?: number;
  visits_required?: number;
}

export type CustomerSegment = 'all' | 'new' | 'regular' | 'lapsed' | 'birthday';

export interface ConsentRecord {
  id: string;
  cafe_id: string;
  customer_id: string;
  marketing_opt_in: boolean;
  source: ConsentSource;
  recorded_by: string | null;
  recorded_at: string;
}

export interface SegmentedCustomer extends Customer {
  total_visits: number;
  available_visits: number;
  visits_30d: number;
  last_visit_at: string | null;
  redeemed_count: number;
  latest_marketing_opt_in: boolean;
  is_new: boolean;
  is_regular: boolean;
  is_lapsed: boolean;
  is_birthday_soon: boolean;
}

export interface DashboardDayBucket {
  dow: number;
  label: string;
  count: number;
}

export interface DashboardHourBucket {
  hour: number;
  label: string;
  count: number;
}

export interface DashboardMetrics {
  days: number;
  total_customers: number;
  new_customers: number;
  active_visitors: number;
  returning_customers: number;
  repeat_rate_pct: number;
  total_visits: number;
  rewards_redeemed: number;
  busiest_days: DashboardDayBucket[];
  busiest_hours: DashboardHourBucket[];
}

export interface MessageTemplate {
  id: string;
  cafe_id: string;
  name: string;
  body: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MessageLogEntry {
  id: string;
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  template_name: string;
  template_body: string;
  opened_at: string;
  returned_within_14d: boolean;
  return_visit_at: string | null;
}

export interface LogMessageOpenedResult {
  log_id: string;
  opened_at: string;
  phone_digits: string;
  rendered_message: string;
}
