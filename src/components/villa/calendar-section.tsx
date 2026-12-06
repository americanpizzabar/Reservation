"use client";

import { AvailabilityCalendar } from "./availability-calendar";
import { useVillaBooking } from "./booking-state";

export function CalendarSection({ today, minNightsDefault }: { today: string; minNightsDefault: number }) {
  const { slug, state, setRange } = useVillaBooking();
  return (
    <AvailabilityCalendar
      slug={slug}
      today={today}
      checkIn={state.checkIn}
      checkOut={state.checkOut}
      onChange={setRange}
      minNightsDefault={minNightsDefault}
    />
  );
}
