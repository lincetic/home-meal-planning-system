import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

afterEach(cleanup);

it("renders a React control in the test DOM", () => {
  render(<button type="button">Continue</button>);
  expect(screen.getByRole("button", { name: "Continue" })).toBeDefined();
});
