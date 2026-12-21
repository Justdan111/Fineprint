import { expect, FIXTURES, tabState, test } from "./fixtures";

test.describe("before-you-agree gate", () => {
  test("the chip shows a high-risk verdict within 5 s", async ({ context }) => {
    const page = await context.newPage();
    await page.goto(`${FIXTURES}/signup-checkbox.html`);
    const chip = page.getByTestId("fineprint-chip");
    await expect(chip).toHaveAttribute("data-state", "high", { timeout: 5000 });
    await expect(chip).toContainText("High risk");
  });

  for (const how of ["checkbox", "label"] as const) {
    test(`clicking the ${how} pauses, leaves the box unticked; Accept anyway ticks it and records acceptance`, async ({
      context,
      serviceWorker,
    }) => {
      const page = await context.newPage();
      await page.goto(`${FIXTURES}/signup-checkbox.html`);
      await expect(page.getByTestId("fineprint-chip")).toHaveAttribute("data-state", "high", {
        timeout: 5000,
      });

      const box = page.locator("#agree");
      // Click the text of the label, not the link inside it (that would navigate).
      if (how === "checkbox") await box.click();
      else await page.locator("label[for=agree]").click({ position: { x: 4, y: 6 } });

      const gate = page.getByTestId("fineprint-gate");
      await expect(gate).toBeVisible();
      await expect(gate).toContainText("High risk");
      await expect(gate).toContainText("Forced arbitration");
      await expect(box).not.toBeChecked();

      await page.getByTestId("fineprint-accept").click();
      await expect(gate).toBeHidden();
      await expect(box).toBeChecked();
      await expect
        .poll(async () => (await tabState(serviceWorker, "signup-checkbox"))?.acknowledged)
        .toBe(true);
      const history = await serviceWorker.evaluate(
        async () =>
          (await chrome.storage.local.get("history")).history as {
            host: string;
            accepted: boolean;
          }[],
      );
      expect(history.find((h) => h.host === "localhost")?.accepted).toBe(true);

      // Unticking and ticking again doesn't pause a second time.
      await box.click();
      await box.click();
      await expect(gate).toBeHidden();
      await expect(box).toBeChecked();
    });
  }

  test("clickwrap: chip shown, no pause by default", async ({ context }) => {
    const page = await context.newPage();
    await page.goto(`${FIXTURES}/signup-clickwrap.html`);
    await expect(page.getByTestId("fineprint-chip")).toHaveAttribute("data-state", "high", {
      timeout: 5000,
    });
    await page.getByRole("button", { name: "Sign up" }).click();
    await expect(page.getByTestId("fineprint-gate")).toHaveCount(0);
  });

  test("cookie banner: no chip", async ({ context }) => {
    const page = await context.newPage();
    await page.goto(`${FIXTURES}/cookie-banner.html`);
    await page.waitForTimeout(2000);
    await expect(page.getByTestId("fineprint-chip")).toHaveCount(0);
  });

  test("closing the chip hides it for the page", async ({ context }) => {
    const page = await context.newPage();
    await page.goto(`${FIXTURES}/signup-checkbox.html`);
    const chip = page.getByTestId("fineprint-chip");
    await expect(chip).toBeVisible();
    await page.getByRole("button", { name: "Hide Fineprint on this page" }).click();
    await expect(chip).toHaveCount(0);
  });
});
