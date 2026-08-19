import { test, expect } from "@playwright/test";

/**
 * Spec section 2 smoke flow, against real servers and the real WeebCentral:
 * register -> search "one piece" -> open series -> open a chapter -> image loads
 * -> bookmark -> /bookmarks shows it -> /history shows the chapter -> logout -> /bookmarks redirects to login.
 */
test("full user journey", async ({ page }) => {
  const n = Date.now().toString(36);
  const email = `e2e_${n}@x.test`;
  const username = `e2e${n}`;

  // register
  await page.goto("/register");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=username]", username);
  await page.fill("input[name=password]", "password123");
  await page.click("button:has-text('Register')");
  await expect(page.getByTestId("user-menu")).toContainText(username, { timeout: 20_000 });

  // home has content rows
  await expect(page.getByRole("heading", { name: "Trending" })).toBeVisible({ timeout: 30_000 });

  // search
  await page.goto("/search?q=one%20piece");
  const opCard = page.locator("a[href$='/manga/weebcentral/01J76XY7E9FNDZ1DBBM6PBJPFK']").first();
  await expect(opCard).toBeVisible({ timeout: 30_000 });
  await opCard.click();

  // series page
  await expect(page.getByTestId("manga-title")).toHaveText("One Piece", { timeout: 30_000 });
  const chapterList = page.getByTestId("chapter-list");
  await expect(chapterList.locator("a").first()).toBeVisible({ timeout: 30_000 });

  // bookmark it
  await page.getByTestId("bookmark-btn").click();
  await expect(page.getByTestId("bookmark-btn")).toHaveText("Bookmarked", { timeout: 15_000 });

  // open the oldest chapter (chapter 1 - fewer pages, stable)
  await page.locator("button:has-text('Newest first')").click();
  const firstChapter = chapterList.locator("a").first();
  await expect(firstChapter.locator("span.flex-1")).toHaveText(/^Chapter 1$/);
  await firstChapter.click();

  // reader: at least one real image pixel-loaded
  await expect(page.getByTestId("reader-chapter")).toHaveText(/Chapter 1$| Chapter 1:/, { timeout: 30_000 });
  const img = page.getByTestId("page-img").first();
  await expect(img).toBeVisible({ timeout: 45_000 });
  await expect.poll(async () => img.evaluate((el: HTMLImageElement) => el.naturalWidth), { timeout: 45_000 }).toBeGreaterThan(0);

  // progress row hits the API (debounced save)
  await page.waitForTimeout(1200);

  // bookmarks page shows it
  await page.goto("/bookmarks");
  await expect(page.locator("a[href*='/manga/weebcentral/']", { hasText: "One Piece" })).toBeVisible();

  // history shows the chapter
  await page.goto("/history");
  await expect(page.getByTestId("history-list")).toContainText("One Piece");
  await expect(page.getByTestId("history-list")).toContainText("Chapter 1");

  // theme switcher persists
  await page.locator("button[title='Theme']").click();
  await page.locator("[data-theme-option='midnight']").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight");

  // logout -> protected page redirects to login
  await page.getByTestId("user-menu").click();
  await page.getByTestId("logout").click();
  await page.goto("/bookmarks");
  await expect(page).toHaveURL(/\/login\?next=%2Fbookmarks/, { timeout: 15_000 });
});
