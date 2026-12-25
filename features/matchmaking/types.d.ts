export type MatchType = "Casual" | "Ranked" | "Practice";
export type Point = { latitude: number; longitude: number };
export type Area = Point & { name: string };
export interface Sport {
  index: number;
  name: string;
  formats: string[];
  styles: string[];
  image: number;
  score: string;
}
export interface Filters {
  radius: number;
  rating: number;
  budget: number;
  format: string;
  type: MatchType;
  day: "Today" | "Tomorrow" | "Any";
  period: "Morning" | "Afternoon" | "Evening" | "Any";
  now: boolean;
  verified: boolean;
  reliability: number;
}
export interface Venue {
  id: number;
  name: string;
  point: Point;
  away: number;
  other?: number;
  photo: number;
  price: number;
  rating: number;
}
export interface Schedule {
  sport: string;
  format: string;
  at: number;
  duration: number;
}
export interface OpenGame extends Schedule {
  id: string;
  venue: Venue;
  capacity: number;
  members: number[];
  hosted?: boolean;
  cost: number;
  level: string;
  visibility: "Public" | "Private";
}
export interface Challenge extends Schedule {
  id: string;
  opponent: number;
  type: MatchType;
  split: "50 / 50" | "I pay" | "Opponent pays";
  venue: Venue | { name: string } | null;
  booking: string;
  chats: string[];
  checked?: boolean;
  message?: string;
  status: "Received" | "Sent" | "Accepted" | "Completed";
  score?: string | null;
}
export type MatchService = ReturnType<typeof import("./service").createMatchService>;
