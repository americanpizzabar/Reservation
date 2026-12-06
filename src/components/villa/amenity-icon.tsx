import {
  AirVent,
  Baby,
  Bath,
  Car,
  Coffee,
  CookingPot,
  Dog,
  Flame,
  Heater,
  KeyRound,
  Laptop,
  MountainSnow,
  Projector,
  Sparkles,
  Thermometer,
  Tv,
  Utensils,
  WashingMachine,
  Wifi,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  fuji_view: MountainSnow,
  wifi: Wifi,
  kitchen: CookingPot,
  bbq: Utensils,
  fireplace: Flame,
  parking: Car,
  washer: WashingMachine,
  aircon: AirVent,
  floor_heating: Thermometer,
  projector: Projector,
  workspace: Laptop,
  self_checkin: KeyRound,
  sauna: Heater,
  tv: Tv,
  coffee: Coffee,
  baby: Baby,
  pets: Dog,
  bath: Bath,
};

export function AmenityIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Sparkles;
  return <Icon className={className} strokeWidth={1.25} aria-hidden />;
}
