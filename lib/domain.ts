export const COLLEGE_DOMAIN = 'anurag.edu.in';
export function isCollegeEmail(email: string | null | undefined): boolean {
  return typeof email === 'string' && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@anurag\.edu\.in$/i.test(email);
}
export function collegeId(email: string): string {
  return isCollegeEmail(email) ? email.split('@')[0].toUpperCase() : '';
}
export const PICKUP_POINTS = ['Uppal Metro', 'Ghatkesar', 'Pocharam', 'ECIL Cross Roads', 'Boduppal', 'Peerzadiguda', 'Narapally', 'Anurag University · Main gate'] as const;
export const CAMPUS = 'Anurag University · Main gate';
export type Ride = {
  id: string; driver_id: string; pickup: string; destination: string;
  departure_at: string; notes: string; helmet: boolean;
  status: 'open' | 'full' | 'completed' | 'cancelled'; created_at: string;
  profiles?: { display_name: string } | null;
};
export type RideRequest = {
  id: string; ride_id: string; passenger_id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'completed';
  profiles?: { display_name: string } | null; rides?: Ride | null;
};
export function formatRideTime(value: string) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}
export function formatRideDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }).format(new Date(value));
}
export function indiaDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
