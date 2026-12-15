import { expect, test } from "@playwright/test";
import { format } from "date-fns";

import { addExpense, signUp } from "./helpers";

const day = (d: number) => {
  const now = new Date();
  // Days 1–3 of this month (or of today if earlier), at 10:00.
  return format(new Date(now.getFullYear(), now.getMonth(), Math.min(d, now.getDate()), 10, d), "yyyy-MM-dd'T'HH:mm");
};

test("analytics: tap a category to see its expenses, sorted by date or amount", async ({ page }) => {
  await signUp(page);
  await addExpense(page, { amount: "300", category: "Food", note: "Lunch", when: day(1) });
  await addExpense(page, { amount: "900", category: "Food", note: "Dinner party", when: day(2) });
  await addExpense(page, { amount: "150", category: "Food", note: "Snacks", when: day(3) });
  await addExpense(page, { amount: "500", category: "Transport", note: "Cab", when: day(2) });

  await page.goto("/analytics");
  const breakdown = page.getByRole("region", { name: "Category breakdown" });
  await expect(breakdown).toContainText("Food");
  await breakdown.getByRole("button", { name: /^Food/ }).click();
  await expect(breakdown.getByRole("button", { name: /^Food/ })).toHaveAttribute("aria-pressed", "true");

  const list = page.getByRole("region", { name: "Food expenses" });
  await expect(list).toContainText("3 expenses");
  await expect(list).toContainText("₹1,350");
  await expect(list).not.toContainText("Cab");
  const notes = () => list.getByRole("listitem").allInnerTexts().then((t) => t.map((x) => x.split("\n")[0]));

  // Newest first by default.
  await expect.poll(notes).toEqual(["Snacks", "Dinner party", "Lunch"]);
  const sort = (label: string) => list.getByRole("radiogroup", { name: "Sort expenses" }).locator("label").filter({ hasText: label }).click();
  await sort("Highest");
  await expect.poll(notes).toEqual(["Dinner party", "Lunch", "Snacks"]);
  await sort("Lowest");
  await expect.poll(notes).toEqual(["Snacks", "Lunch", "Dinner party"]);
  await sort("Oldest");
  await expect.poll(notes).toEqual(["Lunch", "Dinner party", "Snacks"]);

  // Tapping an expense opens it for editing.
  await list.getByRole("button", { name: /Dinner party/ }).click();
  await expect(page.getByRole("dialog", { name: "Edit expense" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Switching category and closing.
  await breakdown.getByRole("button", { name: /^Transport/ }).click();
  await expect(page.getByRole("region", { name: "Transport expenses" })).toContainText("Cab");
  await page.getByRole("button", { name: "Close Transport expenses" }).click();
  await expect(page.getByRole("region", { name: "Transport expenses" })).toHaveCount(0);
});
