"use client";

import { AvailabilityCalendar } from "./availability-calendar";
import { useStay } from "./stay-context";
import { StaySummary } from "./stay-summary";

/** トップページの料金・空室欄（カレンダーと総額を並べて表示） */
export function RatesPanel() {
  const ctx = useStay();
  if (!ctx) return null;
  const { house, stay, setRange } = ctx;
  return (
    <div className="grid border border-rule bg-surface lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="px-3 py-6 sm:p-8 xl:p-10">
        <AvailabilityCalendar
          slug={house.slug}
          today={house.today}
          checkIn={stay.checkIn}
          checkOut={stay.checkOut}
          onChange={setRange}
          minNightsDefault={house.minNightsDefault}
        />
      </div>
      <div className="border-t border-rule px-5 py-8 sm:p-8 lg:border-l lg:border-t-0">
        <StaySummary />
      </div>
    </div>
  );
}
