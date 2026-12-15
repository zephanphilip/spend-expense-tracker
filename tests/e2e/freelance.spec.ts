import { expect, test } from "@playwright/test";

import { signUp } from "./helpers";

test("freelance income: quick add from Home and the Income tab, totals by client", async ({ page }) => {
  await signUp(page);

  // Home → Freelance opens the income sheet with Freelance preselected.
  await page.getByRole("button", { name: "Add freelance income" }).click();
  let sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("radio", { name: "Freelance" })).toBeChecked();
  await sheet.getByLabel("Amount").fill("12000");
  await sheet.getByLabel("Client or project").fill("Acme");
  await sheet.getByRole("button", { name: "Save income" }).click();
  await expect(page.getByText("₹12,000 freelance added")).toBeVisible();

  // The Income tab replaces Activities in the bottom bar.
  await page.getByRole("navigation", { name: /Primary/ }).last().getByRole("link", { name: "Income" }).click();
  await expect(page).toHaveURL(/\/income$/);

  await page.getByRole("button", { name: "Add freelance income" }).click();
  sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("radio", { name: "Freelance" })).toBeChecked();
  await sheet.getByLabel("Amount").fill("8000");
  await sheet.getByLabel("Client or project").fill("acme");
  await sheet.getByRole("button", { name: "Save income" }).click();
  await expect(page.getByText("₹8,000 freelance added")).toBeVisible();

  await page.getByRole("radiogroup", { name: "Income view" }).locator("label").filter({ hasText: "Freelance" }).click();
  const stats = page.locator("dl").first();
  await expect(stats).toContainText("This month");
  await expect(stats).toContainText("₹20,000");
  const clients = page.getByRole("region", { name: /By client/ });
  await expect(clients).toContainText("Acme");
  await expect(clients).toContainText("2 payments");
  await expect(clients).toContainText("₹20,000");
});
