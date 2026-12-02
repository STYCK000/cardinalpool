import { TicketColor } from '../config/ticketTiers';

export type { TicketColor };
export type UniversityRole = 'STUDENT' | 'FACULTY';
export type UserMode = 'RIDER' | 'DRIVER';
export type TripDirection = 'TO_CAMPUS' | 'FROM_CAMPUS';
export type TripStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type PayoutRequestStatus = 'PENDING' | 'VERIFIED' | 'DISPENSED';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  university_role: UniversityRole;
  department: string;
  university_id_number: string;
  active_mode: UserMode;
  can_drive: boolean;
  is_admin?: boolean;
  email_verified: boolean;
  campus_id_verified?: boolean;
  driver_verified?: boolean;
  ticket_balance: number;
  vehicle_make?: string | null;
  vehicle_model?: string | null;
  vehicle_color?: string | null;
  vehicle_plate_number?: string | null;
  vehicle_seat_capacity?: number | null;
}

export interface PickupPoint {
  id: string;
  trip_id: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
  sequence_order: number;
  estimated_offset_minutes: number;
}

export interface LiveLocation {
  trip_id: string;
  user_id: string;
  full_name: string;
  role: UserMode;
  lat: number;
  lng: number;
  heading?: number | null;
  speed_kmh?: number | null;
  updated_at: string;
}

export interface LiveEtaSummary {
  driverToPickupMinutes: number | null;
  driverToPickupKm: number | null;
  etaToPickupIso: string | null;
  driverToCampusMinutes: number;
  driverToCampusKm: number;
  etaToCampusIso: string;
  calculatedAt: string;
  source: 'OSRM' | 'HAVERSINE_FALLBACK';
}

export interface TripBookingItem {
  id: string;
  trip_id: string;
  rider_id: string;
  rider_name?: string;
  rider_role?: UniversityRole;
  rider_department?: string;
  rider_university_id?: string;
  rider_avg_rating?: number | null;
  rider_rating_count?: number;
  driver_avg_rating?: number | null;
  driver_rating_count?: number;
  rider_has_rated?: boolean;
  rider_rating_stars?: number | null;
  driver_has_rated?: boolean;
  driver_rating_stars?: number | null;
  pickup_point_id: string;
  pickup_label: string;
  pickup_address?: string;
  pickup_sequence?: number;
  pickup_lat: number;
  pickup_lng: number;
  seats_booked: number;
  distance_km?: number;
  ticket_color?: TicketColor;
  tickets_escrowed: number;
  payout_php?: number;
  completion_pin?: string | null;
  rider_confirmed?: boolean;
  driver_redeemed?: boolean;
  payout_request_id?: string | null;
  payout_status?: PayoutRequestStatus | null;
  status: string;
  booked_at: string;
  schedule_updated_at?: string | null;
  cancellation_reason?: string | null;
  cancelled_at?: string | null;
  refunded_tickets?: number | null;
  driver_compensation_tickets?: number | null;
  origin_name?: string;
  destination_name?: string;
  trip_direction?: TripDirection;
  departure_time?: string;
  trip_status?: TripStatus;
  driver_name?: string;
  vehicle_make?: string;
  vehicle_model?: string;
  vehicle_plate_number?: string;
}

export interface Trip {
  id: string;
  driver_id: string;
  driver_name: string;
  driver_role: UniversityRole;
  driver_department: string;
  driver_verified?: boolean;
  driver_avg_rating?: number | null;
  driver_rating_count?: number;
  vehicle_make?: string;
  vehicle_model?: string;
  vehicle_color?: string;
  vehicle_plate_number?: string;
  origin_name: string;
  origin_lat: number;
  origin_lng: number;
  destination_name: string;
  destination_lat: number;
  destination_lng: number;
  trip_direction?: TripDirection;
  departure_time: string;
  total_seats: number;
  available_seats: number;
  distance_km?: number;
  ticket_color?: TicketColor;
  ticket_cost: number;
  payout_php?: number;
  status: TripStatus;
  notes?: string | null;
  schedule_updated_at?: string | null;
  updated_at?: string | null;
  route_geojson?: {
    type: 'LineString';
    coordinates: [number, number][];
  } | null;
  pickup_points: PickupPoint[];
  bookings?: TripBookingItem[];
  live_locations?: LiveLocation[];
  eta?: LiveEtaSummary;
  booking_eligible?: boolean;
  hours_until_departure?: number;
  booking_window_reason?: string | null;
  my_booking_id?: string | null;
  my_booking_status?: string | null;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  full_name: string;
  university_role: UniversityRole;
  university_id_number: string;
  department: string;
  active_mode: UserMode;
  can_drive: boolean;
  is_admin: boolean;
  ticket_balance: number;
}

export type VerificationType = 'CAMPUS_ID' | 'DRIVER_LICENSE';
export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface VerificationRequestItem {
  id: string;
  user_id?: string;
  user_name?: string;
  user_email?: string;
  university_role?: UniversityRole;
  university_id_number?: string;
  vehicle_make?: string | null;
  vehicle_model?: string | null;
  vehicle_plate_number?: string | null;
  verification_type: VerificationType;
  document_number: string;
  document_image?: string | null;
  has_document_image?: boolean;
  status: VerificationStatus;
  rejection_reason?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export type SupportReportCategory =
  | 'SAFETY'
  | 'LOST_ITEM'
  | 'TICKET_ISSUE'
  | 'DRIVER_CONCERN'
  | 'ACCOUNT_ERASURE'
  | 'TECHNICAL'
  | 'OTHER';

export interface SupportReportItem {
  id: string;
  user_id?: string;
  trip_id?: string | null;
  category: SupportReportCategory;
  details: string;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
  admin_notes?: string | null;
  reporter_name?: string;
  reporter_email?: string;
  reporter_university_id?: string;
  created_at: string;
  resolved_at?: string | null;
}

export interface TicketTransaction {
  id: string;
  tx_type:
    | 'WELCOME_BONUS'
    | 'BOOKING_ESCROW'
    | 'TRIP_PAYOUT'
    | 'BOOKING_REFUND'
    | 'ADMIN_ADJUSTMENT'
    | 'PAYOUT_DISPENSED';
  ticket_color?: TicketColor | null;
  amount: number;
  balance_after: number;
  description: string;
  counterparty_name?: string | null;
  trip_id?: string | null;
  booking_id?: string | null;
  distance_km?: number | null;
  payout_php?: number | null;
  pickup_label?: string | null;
  pickup_address?: string | null;
  destination_name?: string | null;
  payout_status?: PayoutRequestStatus | null;
  created_at: string;
}

export interface DriverTicketTierBreakdown {
  color: TicketColor;
  name: string;
  label: string;
  distanceBracket: string;
  unitTicketCost: number;
  unitPayoutPhp: number;
  count: number;
  ticketCredits: number;
  cashPhp: number;
}

export interface PayoutRequestItem {
  id: string;
  driver_id: string;
  driver_name?: string;
  driver_email?: string;
  driver_university_id?: string;
  vehicle_plate_number?: string | null;
  driver_current_balance?: number;
  green_count: number;
  blue_count: number;
  gold_count: number;
  total_ticket_cards: number;
  total_tickets: number;
  total_cash_php: number;
  status: PayoutRequestStatus;
  verified_by_name?: string | null;
  dispensed_by_name?: string | null;
  verified_at?: string | null;
  dispensed_at?: string | null;
  created_at: string;
}

export interface WalletTripHistoryItem {
  booking_id: string;
  trip_id: string;
  my_role: 'RIDER' | 'DRIVER';
  pickup_label: string;
  pickup_address: string;
  origin_name?: string;
  destination_name: string;
  trip_direction?: TripDirection;
  departure_time: string;
  distance_km: number;
  ticket_color: TicketColor;
  seats_booked: number;
  tickets_escrowed: number;
  payout_php: number;
  booking_status: string;
  driver_redeemed: boolean;
  payout_status?: PayoutRequestStatus | null;
  counterparty_name: string;
}

export interface WalletData {
  ticketBalance: number;
  heldTickets: number;
  totalEarned: number;
  totalSpent: number;
  driverPayoutSummary: {
    driverName: string;
    readyToTurnInCards: number;
    readyToTurnInCredits: number;
    readyToDispenseCashPhp: number;
    breakdown: DriverTicketTierBreakdown[];
  };
  payoutRequests: PayoutRequestItem[];
  tripHistory: WalletTripHistoryItem[];
  transactions: TicketTransaction[];
}

export const MAPUA_INTRAMUROS_COORDS: [number, number] = [14.5902, 120.9787];

export interface RatingSummary {
  avg_rating: number | null;
  rating_count: number;
  as_driver_avg: number | null;
  as_driver_count: number;
  as_rider_avg: number | null;
  as_rider_count: number;
}

export interface RatingReview {
  id: string;
  stars: number;
  comment: string | null;
  rater_role: UserMode;
  rater_name: string;
  rater_university_role: UniversityRole;
  origin_name: string;
  created_at: string;
}
