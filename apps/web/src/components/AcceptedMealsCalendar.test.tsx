import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { AcceptedMealsCalendar } from "./AcceptedMealsCalendar";

afterEach(cleanup);

const month = new Date(2028, 1, 1);
const props = { month, date: "2028-02-01", onSelect: vi.fn(), onMonthChange: vi.fn() };

it("renders up to three ordered markers with accessible meal names and a legend", () => {
  render(<AcceptedMealsCalendar {...props} items={[
    { date: "2028-02-02", slot: "CENA" },
    { date: "2028-02-02", slot: "DESAYUNO" },
    { date: "2028-02-02", slot: "COMIDA" },
    { date: "2028-02-03", slot: "COMIDA" },
    { date: "2028-02-04", slot: "DESAYUNO" },
    { date: "2028-02-04", slot: "CENA" },
  ]} />);
  const allMeals = screen.getByRole("button", { name: /February 2nd.*Breakfast, Lunch, Dinner/i });
  const markers = (element: HTMLElement) => Array.from(
    element.querySelectorAll("[data-meal-slot]"), (node) => [node.getAttribute("data-meal-slot"), node.className],
  );
  expect(markers(allMeals)).toEqual([
    ["DESAYUNO", expect.stringContaining("bg-green-")],
    ["COMIDA", expect.stringContaining("bg-blue-")],
    ["CENA", expect.stringContaining("bg-orange-")],
  ]);
  expect(markers(screen.getByRole("button", { name: /February 3rd.*Lunch/i }))).toHaveLength(1);
  expect(markers(screen.getByRole("button", { name: /February 4th.*Breakfast, Dinner/i }))).toHaveLength(2);
  expect(markers(screen.getByRole("button", { name: /February 5th/i }))).toHaveLength(0);
  const legend = within(screen.getByRole("list", { name: "Accepted meal legend" }));
  for (const name of ["Breakfast", "Lunch", "Dinner"]) expect(legend.getByText(name)).toBeDefined();
});

it("selects a calendar date and reports month navigation separately", async () => {
  const user = userEvent.setup();
  render(<AcceptedMealsCalendar {...props} items={[]} />);
  await user.click(screen.getByRole("button", { name: /February 29th/i }));
  expect(props.onSelect).toHaveBeenCalledWith("2028-02-29");
  await user.click(screen.getByRole("button", { name: /next month/i }));
  expect(props.onMonthChange).toHaveBeenCalledWith(new Date(2028, 2, 1));
});
