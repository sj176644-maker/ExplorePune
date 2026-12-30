export type JourneySessionStatus = 'active' | 'completed';

export interface JourneyLocationEvent {
  lat: number;
  lng: number;
  accuracy_m: number;
  timestamp: string;
  detected_slug?: string;
}

export interface ConfirmedDestinationVisit {
  slug: string;
  name: string;
  name_mr?: string;
  category?: string;
  confirmed_at: string;
  source: 'gps' | 'manual';
  arrival_time?: string;
  departure_time?: string;
  image_url?: string;
}

export interface JourneySessionRecord {
  id: string;
  user_id: string;
  status: JourneySessionStatus;
  date_key_ist: string; // YYYY-MM-DD in Asia/Kolkata
  start_time: string;
  end_time?: string | null;
  start_location_name: string;
  start_coords?: { lat: number; lng: number } | null;
  confirmed_destinations: ConfirmedDestinationVisit[];
  location_events: JourneyLocationEvent[];
  photo_ids: string[];
  distance_km: number | null;
  duration_minutes: number | null;
  created_at: string;
  updated_at: string;
}

export interface JourneyNotificationPreferences {
  user_id: string;
  user_email?: string;
  user_name?: string;
  daily_email_enabled: boolean; // Default: false
  monthly_email_enabled: boolean; // Default: true (sent before month-end)
  yearly_email_enabled: boolean; // Default: true (sent before year-end)
  preferred_hour_ist: number; // 0..23, default 21 (9:00 PM)
  timezone: string; // Default: 'Asia/Kolkata'
  inactivity_reminder_hours: number; // Default: 4
  updated_at: string;
}

export type RecapPeriodType = 'daily' | 'monthly' | 'yearly';
export type EmailDeliveryStatus = 'pending' | 'sent' | 'failed' | 'skipped';

export interface EmailDeliveryRecord {
  id: string;
  user_id: string;
  user_email: string;
  period_type: RecapPeriodType;
  period_key: string; // YYYY-MM-DD | YYYY-MM | YYYY
  idempotency_key: string; // `${user_id}:${period_type}:${period_key}`
  status: EmailDeliveryStatus;
  subject: string;
  attempts: number;
  last_error?: string | null;
  memory_id?: string | null;
  sent_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NearbyDestinationCandidate {
  slug: string;
  name: string;
  name_mr?: string;
  category?: string;
  distanceKm: number;
  dwellSeconds: number;
  dwellSatisfied: boolean;
  image_url?: string;
}
