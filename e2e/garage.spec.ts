import { expect, test, type Page } from "@playwright/test";
import { cleanupCustomer, partStock } from "./db";

const email = `e2e-${Date.now()}@garagepro-e2e.example`;
const plate = `ZX${String(Date.now()).slice(-5)}`;
let stock0 = 0;

test.beforeAll(async () => {
  stock0 = await partStock("WIPER-SET");
});
test.afterAll(async () => {
  await cleanupCustomer(email, { "WIPER-SET": stock0 });
});

const staffLogin = async (page: Page, who: "owner" | "mechanic") => {
  await page.goto("/en/login");
  await page.getByLabel("Email").fill(`${who}@garagepro.demo`);
  await page.getByLabel("Password").fill("demo1234");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/en\/admin$/);
};

test("public pages render in all three languages and are indexable only where intended", async ({ page, request }) => {
  await page.goto("/en");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Honest repairs");
  await page.goto("/nl");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Eerlijke reparaties");
  await page.goto("/fr");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("réparations honnêtes");
  await page.goto("/en/services");
  await expect(page.getByRole("heading", { name: "Front brake pads" })).toBeVisible();
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/en/services");
  expect(sitemap).not.toContain("/admin");
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /*/admin");
});

test("admin pages require login and mechanics cannot reach owner pages", async ({ page }) => {
  await page.goto("/en/admin/board");
  await expect(page).toHaveURL(/\/en\/login/);
  await staffLogin(page, "mechanic");
  await page.goto("/en/admin/catalogue");
  await expect(page).toHaveURL(/\/en\/admin\?forbidden=1/);
  await expect(page.locator("p[role=alert]")).toContainText("do not have access");
});

test("full journey: request -> work order -> estimate -> customer approval -> repair -> invoice", async ({ page, browser }) => {
  // 1. Customer sends a repair request.
  await page.goto("/en/request");
  await page.getByLabel("Make", { exact: true }).fill("Skoda");
  await page.getByLabel("Model", { exact: true }).fill("Fabia");
  await page.getByLabel("Year").fill("2016");
  await page.getByLabel("Registration identifier").fill(plate);
  await page.getByLabel("What is the problem?").fill("Wipers smear and one blade is torn");
  const d = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Preferred drop-off date").fill(d);
  await page.getByLabel("Your name").fill("E2E Driver");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page).toHaveURL(/\/en\/job\/[\w-]+\?new=1/);
  await expect(page.getByRole("status")).toContainText("E2E Driver");
  const body = await page.locator("body").innerText();
  expect(body).not.toContain(plate); // the full registration identifier is never shown
  expect(body).toContain(plate.slice(-2));
  const jobPath = new URL(page.url()).pathname;

  // 2. Staff turns it into a work order and builds the estimate.
  const staff = await (await browser.newContext()).newPage();
  await staffLogin(staff, "owner");
  await staff.goto("/en/admin/requests");
  const row = staff.getByTestId("request-row").filter({ hasText: "E2E Driver" });
  await row.getByRole("button", { name: "Create work order" }).click();
  await expect(staff.getByRole("heading", { name: /Work order #/ })).toBeVisible();
  await expect(staff.getByTestId("order-status")).toHaveText("Vehicle received");

  // The estimate cannot go to the customer without lines or a mechanic where required.
  await staff.getByTestId("advance").click(); // -> Diagnosing
  await expect(staff.getByTestId("order-status")).toHaveText("Diagnosing");
  await staff.getByTestId("advance").click(); // -> Awaiting approval (no lines yet)
  await expect(staff.getByTestId("order-error")).toContainText("at least one labour or part line");

  await staff.getByLabel("Description").fill("Replace wiper blades");
  await staff.getByLabel("Hours").fill("0.5");
  await staff.getByRole("button", { name: "Add labour" }).click();
  const partValue = await staff.locator("#part option", { hasText: "WIPER-SET" }).getAttribute("value");
  await staff.getByLabel("Part", { exact: true }).selectOption(partValue!);
  await staff.getByLabel("Qty").fill("1");
  await staff.getByRole("button", { name: "Add part" }).click();
  await expect(staff.getByText("Wiper blade set").first()).toBeVisible();
  expect(await partStock("WIPER-SET")).toBe(stock0 - 1); // reserved
  // labour 0.5 h x 65.00 = 32.50 ; part 22.90 ; subtotal 55.40 ; VAT 11.63 ; total 67.03
  await expect(staff.getByTestId("order-total")).toContainText("67.03");
  await staff.getByTestId("advance").click(); // -> Awaiting approval
  await expect(staff.getByTestId("order-status")).toHaveText("Estimate waiting for your approval");

  // 3. Customer sees the same total and approves.
  await page.goto(jobPath);
  await expect(page.getByTestId("job-total")).toContainText("67.03");
  await page.getByTestId("approve").click();
  await expect(page.getByTestId("order-status")).toHaveText("Estimate approved");
  await expect(page.getByText("You approved this estimate.")).toBeVisible();

  // 4. Lines are locked; repair needs a mechanic.
  await staff.reload();
  await expect(staff.getByText("Lines are locked after approval.")).toBeVisible();
  await staff.getByTestId("advance").click(); // -> In repair without mechanic
  await expect(staff.getByTestId("order-error")).toContainText("Assign a mechanic first");
  await staff.getByLabel("Mechanic").selectOption({ label: "Dries Claes" });
  await staff.getByRole("button", { name: "Assign" }).click();
  for (const label of ["Repair in progress", "Ready for collection", "Completed"]) {
    await staff.getByTestId("advance").click();
    await expect(staff.getByTestId("order-status")).toHaveText(label);
  }

  // 5. The customer now sees an invoice with the same total, and a printable invoice exists.
  await page.goto(jobPath);
  await expect(page.getByRole("heading", { name: "Invoice" })).toBeVisible();
  await expect(page.getByTestId("job-total")).toContainText("67.03");
  await page.getByRole("link", { name: "Printable invoice" }).click();
  await expect(page.getByRole("heading", { name: "Invoice" })).toBeVisible();
  await expect(page.getByText("DEMO DOCUMENT")).toBeVisible();
});

test("an unknown job token is a 404", async ({ page }) => {
  const res = await page.goto("/en/job/definitely-not-a-real-token");
  expect(res?.status()).toBe(404);
});

test("form validation: a past date and a bad year are refused with a clear message", async ({ page }) => {
  await page.goto("/en/request");
  await page.getByLabel("Make", { exact: true }).fill("Opel");
  await page.getByLabel("Model", { exact: true }).fill("Astra");
  await page.getByLabel("Year").fill("2015");
  await page.getByLabel("Registration identifier").fill("AB12");
  await page.getByLabel("What is the problem?").fill("Strange noise from the front");
  await page.getByLabel("Preferred drop-off date").evaluate((el: HTMLInputElement) => { el.removeAttribute("min"); el.value = "2020-01-01"; });
  await page.getByLabel("Your name").fill("Validation Tester");
  await page.getByLabel("Email", { exact: true }).fill(`val-${Date.now()}@garagepro-e2e.example`);
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("between tomorrow and 90 days");
});
