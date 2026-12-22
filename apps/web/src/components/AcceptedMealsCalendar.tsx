import { createContext, useContext } from "react";
import { DayButton, DayPicker, type DayButtonProps } from "react-day-picker";
import "react-day-picker/style.css";
import "./accepted-meals-calendar.css";
import type { MealSlot } from "../api/endpoints";
import { fromCalendarDate, toCalendarDate } from "./calendarDate";

const meals = [
  { slot: "DESAYUNO", name: "Breakfast", color: "bg-green-600" },
  { slot: "COMIDA", name: "Lunch", color: "bg-blue-600" },
  { slot: "CENA", name: "Dinner", color: "bg-orange-600" },
] as const;

const Markers = createContext<ReadonlyMap<string, ReadonlySet<MealSlot>>>(new Map());

function MealDot({ meal, day = false }: { meal: typeof meals[number]; day?: boolean }) {
  return <span aria-hidden="true" data-meal-slot={day ? meal.slot : undefined}
    className={`inline-block size-1.5 rounded-full ${meal.color}`} />;
}

function MarkedDay(props: DayButtonProps) {
  const slots = useContext(Markers).get(toCalendarDate(props.day.date));
  const accepted = meals.filter(({ slot }) => slots?.has(slot));
  const label = accepted.length
    ? `${props["aria-label"]}. Accepted: ${accepted.map(({ name }) => name).join(", ")}`
    : props["aria-label"];
  return (
    <DayButton {...props} aria-label={label}>
      {props.children}
      <span className="calendar-meal-dots" aria-hidden="true">
        {accepted.map((meal) => <MealDot key={meal.slot} meal={meal} day />)}
      </span>
    </DayButton>
  );
}

type Props = {
  date: string;
  month: Date;
  items: ReadonlyArray<{ date: string; slot: MealSlot }>;
  onSelect: (date: string) => void;
  onMonthChange: (month: Date) => void;
};

export function AcceptedMealsCalendar({ date, month, items, onSelect, onMonthChange }: Props) {
  const slotsByDate = new Map<string, Set<MealSlot>>();
  for (const item of items) {
    const slots = slotsByDate.get(item.date) ?? new Set<MealSlot>();
    slots.add(item.slot);
    slotsByDate.set(item.date, slots);
  }

  return (
    <Markers.Provider value={slotsByDate}>
      <DayPicker className="accepted-meals-calendar" mode="single" required
        selected={fromCalendarDate(date)} month={month}
        onSelect={(day) => onSelect(toCalendarDate(day))} onMonthChange={onMonthChange}
        components={{ DayButton: MarkedDay }}
      />
      <ul role="list" aria-label="Accepted meal legend" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {meals.map((meal) => (
          <li key={meal.slot} className="flex items-center gap-1.5"><MealDot meal={meal} />{meal.name}</li>
        ))}
      </ul>
    </Markers.Provider>
  );
}
