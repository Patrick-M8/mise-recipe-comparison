import { expect, test } from "@playwright/test";

test("filters to unique ingredients without redundant group column and adds a manual recipe", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Chocolate chip cookies" })).toBeVisible();
  await page.getByRole("button", { name: /^Unique\b/ }).click();
  await expect(page.locator(".matrix-header--ingredient")).toBeHidden();
  await expect(
    page.locator(".unique-item-name").getByText("Egg Yolk", { exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Add recipe", exact: true }).click();
  await page.getByLabel("Recipe name").fill("Test kitchen");
  await page.getByLabel(/Source label/).fill("Playwright fixture");
  await page.getByLabel(/Ingredients/).fill("All-purpose flour\nBaking soda\nMiso");
  await page.getByRole("button", { name: "Review ingredient parsing" }).click();
  await expect(page.getByLabel("Ingredient identity 1")).toHaveValue("All-purpose flour");
  await page.getByRole("button", { name: "Add to comparison" }).click();

  await expect(
    page.getByRole("button", { name: "Remove Test kitchen from comparison" }),
  ).toBeVisible();
  await expect(
    page.locator(".unique-item-name").getByText("Miso", { exact: true }),
  ).toBeVisible();
});

test("reviews, splits, and rejoins a suggested ingredient group", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Review match" }).first().click();
  await expect(page.getByText(/related within “All-purpose Flour”/)).toBeVisible();
  await page.getByRole("button", { name: "Different ingredients" }).click();
  const plainFlourRow = page.locator(".ingredient-row").filter({
    has: page.locator(".ingredient-name").getByText("Plain Flour", { exact: true }),
  });
  await expect(plainFlourRow).toBeVisible();

  await plainFlourRow.getByRole("button", { name: "Rejoin / merge" }).click();
  await plainFlourRow.getByRole("button", { name: /Rejoin “All-purpose Flour”/ }).click();
  await expect(plainFlourRow).toBeHidden();
});

test("keeps variations calm by default, preserves typing focus, and confirms butter variant", async ({
  page,
}) => {
  await page.goto("/");
  const butterRow = page.locator(".ingredient-row").filter({
    has: page.locator(".ingredient-name").getByText("Butter", { exact: true }),
  });

  // Variations stay hidden by default; clicking the bare dropdown arrow reveals cell chips without a sub-row.
  await expect(
    butterRow.locator(".distinction-tags > span").filter({ hasText: "Browned" }),
  ).toBeHidden();
  await butterRow.getByRole("button", { name: "Show details for Butter" }).click();
  await expect(page.locator(".variation-map")).toHaveCount(0);
  await expect(
    butterRow.locator(".distinction-tags > span").filter({ hasText: "Browned" }),
  ).toBeVisible();

  await butterRow.getByRole("button", { name: "Review match" }).click();
  const distinctionInput = butterRow.getByLabel(
    "Distinction label 1 for 225 g browned butter",
  );
  await expect(distinctionInput).toHaveValue("Browned");

  // Regression check: typing multiple characters sequentially must keep input focus.
  await distinctionInput.fill("");
  await distinctionInput.pressSequentially("Toasted");
  await expect(distinctionInput).toHaveValue("Toasted");
  await expect(distinctionInput).toBeFocused();

  await distinctionInput.fill("Browned");
  await butterRow.getByRole("button", { name: "Related variant" }).click();

  await expect(butterRow.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  await expect(butterRow.locator(".group-status")).toHaveCount(0);

  await page.reload();
  await butterRow.getByRole("button", { name: "Show details for Butter" }).click();
  await expect(
    butterRow.locator(".distinction-tags > span").filter({ hasText: "Browned" }),
  ).toBeVisible();
  await butterRow.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(
    butterRow.getByLabel("Distinction label 1 for 225 g browned butter"),
  ).toHaveValue("Browned");
  await butterRow.getByRole("button", { name: "Same ingredient" }).click();
  await expect(
    butterRow.locator(".distinction-tags > span").filter({ hasText: "Browned" }),
  ).toBeHidden();
  // Confirmed "Same ingredient" normalizes every cell to the Column A header name by default,
  // and View ▾ -> Original names toggles back to each recipe's own wording cleanly.
  await expect(butterRow.locator(".source-term-trigger").nth(1)).toHaveText("Butter");
  await page.getByRole("button", { name: "View ▾" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Original names" }).click();
  await expect(butterRow.locator(".source-term-trigger").nth(1)).toHaveText("Browned Butter");
  await page.getByRole("menuitemcheckbox", { name: "Original names" }).click();
  await page.keyboard.press("Escape");
  await expect(butterRow.locator(".source-term-trigger").nth(1)).toHaveText("Butter");
  await butterRow.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(
    butterRow.getByLabel("Distinction label 1 for 225 g browned butter"),
  ).toHaveValue("Browned");

  // Regression check: completing "Review parse + match" on Chocolate clears review state cleanly.
  const chocolateRow = page.locator(".ingredient-row").filter({
    has: page.locator(".ingredient-name").getByText("Chocolate", { exact: true }),
  });
  await chocolateRow.getByRole("button", { name: "Review parse + match" }).click();
  await chocolateRow.getByRole("button", { name: "Related variant" }).click();
  await expect(chocolateRow).not.toHaveClass(/needs-review/);
  await expect(chocolateRow.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
});

test("imports a structured recipe, hides quantities by default, and reveals original quotes on demand", async ({ page }) => {
  await page.route("**/api/recipes/extract", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        recipe: {
          title: "Imported cookies",
          sourceLabel: "fixture.example",
          sourceUrl: "https://fixture.example/cookies",
          servings: "16 cookies",
          ingredientLines: [
            "2 and 1/4 cups (281g) all-purpose flour (spooned & leveled)",
            "1 cup salted butter ((softened to room temperature))",
            "2 cups semisweet chocolate chips ((12oz))",
            "3/4 cup (150g) packed light or dark brown sugar",
          ],
          warnings: [],
        },
      }),
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Add recipe", exact: true }).click();
  await page.getByLabel(/Recipe URL/).fill("https://fixture.example/cookies");
  await page.getByRole("button", { name: "Import recipe" }).click();

  await expect(page.getByLabel("Recipe name")).toHaveValue("Imported cookies");
  await expect(page.getByLabel(/Ingredients/)).toHaveValue(/softened to room temperature/);
  await expect(page.getByText(/4 ingredient lines imported/)).toBeVisible();

  await page.getByLabel("Recipe name").fill("Corrected imported cookies");
  await page.getByRole("button", { name: "Review ingredient parsing" }).click();
  await expect(page.getByLabel("Quantity 1", { exact: true })).toHaveValue("2 and 1/4");
  await expect(page.getByLabel("Unit 1", { exact: true })).toHaveValue("cups");
  await expect(page.getByLabel("Alternate quantity 1.1", { exact: true })).toHaveValue("281");
  await expect(page.getByLabel("Alternate unit 1.1", { exact: true })).toHaveValue("g");
  await expect(page.getByLabel("Ingredient identity 1", { exact: true })).toHaveValue("all-purpose flour");
  await expect(page.getByLabel("Prep / notes 1", { exact: true })).toHaveValue("spooned & leveled");
  await expect(page.getByLabel("Quantity 2", { exact: true })).toHaveValue("1");
  await expect(page.getByLabel("Unit 2", { exact: true })).toHaveValue("cup");
  await expect(page.getByLabel("Ingredient identity 2", { exact: true })).toHaveValue("salted butter");
  await expect(page.getByLabel("Prep / notes 2", { exact: true })).toHaveValue("softened to room temperature");
  await expect(page.getByLabel("Ingredient identity 3", { exact: true })).toHaveValue("semisweet chocolate chips");
  await expect(page.getByLabel("Alternate quantity 3.1", { exact: true })).toHaveValue("12");
  await expect(page.getByLabel("Alternate unit 3.1", { exact: true })).toHaveValue("oz");
  await expect(page.getByLabel("Ingredient identity 4", { exact: true })).toHaveValue("light or dark brown sugar");
  await expect(page.getByLabel("Prep / notes 4", { exact: true })).toHaveValue("packed");
  await expect(page.getByText("Alternative, addition, or division wording needs review.")).toBeVisible();
  await page.getByLabel("Ingredient identity 4", { exact: true }).fill("dark brown sugar");
  await page.getByRole("button", { name: "Add to comparison" }).click();
  await expect(
    page.getByRole("button", {
      name: "Remove Corrected imported cookies from comparison",
    }),
  ).toBeVisible();

  // Overall view shows culinary role sections by default and can toggle back via the compact View menu.
  await expect(page.locator(".role-section-header").getByText("Flour & Starches")).toBeVisible();
  await expect(page.locator(".role-section-header").getByText("Fats & Oils")).toBeVisible();
  await page.getByRole("button", { name: /^View/ }).click();
  await page.getByRole("menuitemcheckbox", { name: "Group by role" }).click();
  await expect(page.locator(".role-section-header")).toHaveCount(0);
  await page.getByRole("menuitemcheckbox", { name: "Group by role" }).click();
  await expect(page.locator(".role-section-header").getByText("Fats & Oils")).toBeVisible();
  await page.keyboard.press("Escape");

  // Overall view shows full normalized ingredient names with bold typographic diffs and no bullet dots.
  await expect(page.locator(".presence-dot")).toHaveCount(0);
  const flourRow = page.locator(".ingredient-row").filter({
    has: page.locator(".ingredient-name").getByText("All-purpose Flour", { exact: true }),
  });
  await expect(
    flourRow.locator(".source-term-shared").getByText("All-purpose Flour", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    flourRow.locator(".source-term-diff").getByText("Plain", { exact: true }),
  ).toBeVisible();

  const butterRow = page.locator(".ingredient-row").filter({
    has: page.locator(".ingredient-name").getByText("Butter", { exact: true }),
  });
  await expect(
    butterRow.locator(".source-term").getByText("Salted Butter").last(),
  ).toBeVisible();
  await expect(
    butterRow.locator(".source-term-diff").getByText("Salted", { exact: true }).last(),
  ).toBeVisible();
  await expect(
    butterRow.getByText(/1 cup salted butter \(\(softened to room temperature\)\)/),
  ).toBeHidden();

  await butterRow
    .getByRole("button", {
      name: "Original quote for Salted Butter in Corrected imported cookies",
    })
    .click();
  await expect(
    butterRow.getByText("“1 cup salted butter ((softened to room temperature))”"),
  ).toBeVisible();

  // Semisweet chocolate chips ((12oz)) auto-populates Semisweet and Chips distinctions.
  const chocolateRow = page.locator(".ingredient-row").filter({
    has: page.locator(".ingredient-name").getByText("Chocolate", { exact: true }),
  });
  await chocolateRow.getByRole("button", { name: /Review.*match/ }).click();
  await expect(
    chocolateRow.getByLabel(
      "Distinction label 1 for 2 cups semisweet chocolate chips ((12oz))",
    ),
  ).toHaveValue("Semisweet");
  await expect(
    chocolateRow.getByLabel(
      "Distinction label 2 for 2 cups semisweet chocolate chips ((12oz))",
    ),
  ).toHaveValue("Chips");

  await expect(
    page.getByRole("link", { name: /fixture\.example/ }),
  ).toHaveAttribute("href", "https://fixture.example/cookies");
  await expect(
    page
      .locator(".matrix-header--recipe")
      .filter({ hasText: "Corrected imported cookies" })
      .filter({ hasText: "16 cookies" }),
  ).toBeVisible();

  // Parsed site name appears beneath the recipe title in both the top selection bar and Composition %.
  await expect(
    page
      .locator(".workbench-chip")
      .filter({ hasText: "Corrected imported cookies" })
      .locator(".recipe-site-tag"),
  ).toHaveText("(fixture)");

  // Header composition bars stay aligned on the exact same vertical rail across short demo titles and longer URL-imported titles.
  const headerBarTops = await page.locator(".fingerprint-bar").evaluateAll((bars) =>
    bars.map((bar) => Math.round(bar.getBoundingClientRect().top)),
  );
  expect(headerBarTops.length).toBeGreaterThanOrEqual(5);
  for (const top of headerBarTops) {
    expect(Math.abs(top - headerBarTops[0])).toBeLessThanOrEqual(1);
  }

  await page.getByRole("button", { name: "Composition %" }).click();
  await expect(
    page
      .locator(".composition-recipe-cell")
      .filter({ hasText: "Corrected imported cookies" })
      .locator(".recipe-site-tag"),
  ).toHaveText("(fixture)");
});

test("starts a blank study, splits a composite line, edits a recipe, and merges rows", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start blank study" }).click();
  await expect(page.getByRole("heading", { name: "Untitled comparison" })).toBeVisible();
  await expect(page.getByText("Add at least two recipes to compare")).toBeVisible();

  await expect(page.getByRole("button", { name: "Rename", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Untitled comparison" }).click();
  await page.getByLabel("Study title").fill("Savory sauces");
  await page.getByLabel("Study title").press("Enter");
  await expect(page.getByRole("heading", { name: "Savory sauces" })).toBeVisible();

  await page.getByRole("button", { name: "Add recipe", exact: true }).first().click();
  await page.getByLabel("Recipe name").fill("Garlic sauce");
  await page.getByLabel(/Ingredients/).fill("2 cloves of garlic\n1 cup tahini");
  await page.getByRole("button", { name: "Review ingredient parsing" }).click();
  await expect(page.getByLabel("Ingredient identity 1", { exact: true })).toHaveValue("garlic");
  await page.getByRole("button", { name: "Add to comparison" }).click();

  await page.getByRole("button", { name: "Add recipe", exact: true }).first().click();
  await page.getByLabel("Recipe name").fill("Sesame sauce");
  await page
    .getByLabel(/Ingredients/)
    .fill("1 large egg + 1 egg yolk\n1 cup sesame paste\n1 tbsp toasted sesame oil");
  await page.getByRole("button", { name: "Review ingredient parsing" }).click();
  // Composite line "1 large egg + 1 egg yolk" is now auto-split into two drafts preserving original wording.
  await expect(page.getByLabel("Ingredient identity 1", { exact: true })).toHaveValue("large egg");
  await expect(page.getByLabel("Ingredient identity 2", { exact: true })).toHaveValue("egg yolk");
  await page.getByRole("button", { name: "Add to comparison" }).click();

  await expect(
    page.locator(".ingredient-name").getByText("Egg Yolk", { exact: true }),
  ).toBeVisible();

  // Multi-select merge: merge "Sesame Paste" and "Sesame Oil" (normalized from "1 tbsp toasted sesame oil") into "Tahini" at once.
  const tahiniRow = page.locator(".ingredient-row").filter({
    has: page.locator(".ingredient-name").getByText("Tahini", { exact: true }),
  });
  await tahiniRow.getByRole("button", { name: "Edit", exact: true }).click();
  await tahiniRow.getByLabel("Sesame Paste", { exact: true }).check();
  await tahiniRow.getByLabel("Sesame Oil", { exact: true }).check();
  await tahiniRow.getByRole("button", { name: "Merge 3 rows" }).click();

  await expect(tahiniRow.locator(".not-present")).toHaveCount(0);
  await expect(
    page.locator(".ingredient-name").getByText("Sesame Paste", { exact: true }),
  ).toBeHidden();
  await expect(
    page.locator(".ingredient-name").getByText("Sesame Oil", { exact: true }),
  ).toBeHidden();

  // Remove a single merged ingredient without first clicking "+ Add distinction".
  await tahiniRow.getByRole("button", { name: "Edit", exact: true }).click();
  await tahiniRow
    .getByRole("button", { name: /Remove 1 tbsp toasted sesame oil from Tahini/ })
    .click();
  await expect(
    page.locator(".ingredient-name").getByText("Sesame Oil", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".ingredient-name").getByText("Sesame Paste", { exact: true }),
  ).toBeHidden();

  // Rename Column A ingredient header inline (Excel-style: full-width input, no Save/Cancel buttons, Enter saves) and restore with Undo.
  await tahiniRow.getByRole("button", { name: "Rename Tahini" }).click();
  const headerInput = page.getByLabel("Rename header tahini");
  await expect(headerInput).toBeVisible();
  await expect(tahiniRow.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  await headerInput.fill("Sesame base");
  await headerInput.press("Enter");
  await expect(
    page.locator(".ingredient-name").getByText("Sesame base", { exact: true }),
  ).toBeVisible();
  await page.locator(".undo-button").click();
  await expect(
    page.locator(".ingredient-name").getByText("Tahini", { exact: true }),
  ).toBeVisible();

  // Undo twice more restores the removed item and then all three separate rows cleanly.
  await page.locator(".undo-button").click();
  await page.locator(".undo-button").click();
  await expect(
    page.locator(".ingredient-name").getByText("Sesame Paste", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".ingredient-name").getByText("Sesame Oil", { exact: true }),
  ).toBeVisible();

  // Edit custom recipe title in place.
  await page.getByRole("button", { name: "Edit Garlic sauce" }).click();
  await page.getByLabel("Recipe name").fill("Roasted garlic sauce");
  await page.getByRole("button", { name: "Review ingredient parsing" }).click();
  await page.getByRole("button", { name: "Save recipe changes" }).click();
  await expect(
    page.getByRole("button", { name: "Remove Roasted garlic sauce from comparison" }),
  ).toBeVisible();
});

test("displays Composition % stacked bars, toggles mix-ins, and audits/overrides weights with Undo", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Composition %" }).click();

  await expect(page.getByLabel("The classic composition")).toBeVisible();
  await expect(page.locator(".composition-legend-item").getByText("Mix-ins")).toBeHidden();
  await expect(page.getByText("Brown share")).toBeHidden();

  // Short ratio headers expand on hover to explain their Baker's ratio formula.
  const sugarRatioHeader = page
    .locator(".composition-ratio-header")
    .filter({ hasText: /^Sugar$/ });
  await expect(sugarRatioHeader).toBeVisible();
  await sugarRatioHeader.hover();
  await expect(page.locator(".ratio-header-popover")).toContainText("Sugar / Flour");

  // Narrow 4–7% slices (e.g. Thin & crisp 6% Eggs) display inline inside the bar,
  // while tiny <4% slivers (Thin & crisp ~4% Liquid & dairy) show a quiet caption if below 4%.
  const thinCrispRow = page.locator(".composition-row-wrap").nth(2);
  await expect(thinCrispRow.locator(".composition-segment-label").filter({ hasText: "6%" })).toBeVisible();

  // All composition bar tracks stay horizontally aligned even though Thin & crisp has Liquid/Flour.
  const barBoxes = await page.locator(".composition-bar-track").evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { left: Math.round(rect.left), width: Math.round(rect.width) };
    }),
  );
  expect(barBoxes.length).toBe(4);
  for (const box of barBoxes) {
    expect(Math.abs(box.left - barBoxes[0].left)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.width - barBoxes[0].width)).toBeLessThanOrEqual(1);
  }

  // Composition legend's first swatch aligns vertically with the left edge of the composition bars.
  const firstSwatchLeft = await page
    .locator(".composition-legend-item i")
    .first()
    .evaluate((el) => Math.round(el.getBoundingClientRect().left));
  expect(Math.abs(firstSwatchLeft - barBoxes[0].left)).toBeLessThanOrEqual(2);

  // Hovering the Sugar segment divides the bar percentage and colors into White vs. Brown sugar and shows the translucent popover.
  const firstSugarSegment = page
    .locator(".composition-row-wrap")
    .first()
    .locator(".composition-segment.has-subsegments");
  await expect(firstSugarSegment.locator(".composition-subsegment")).toHaveCount(2);
  await expect(firstSugarSegment.locator(".composition-subsegment-label")).toHaveCount(0);
  const idleSubColors = await firstSugarSegment
    .locator(".composition-subsegment")
    .evaluateAll((elements) => elements.map((el) => getComputedStyle(el).backgroundColor));
  expect(idleSubColors[0]).toBe(idleSubColors[1]);

  await firstSugarSegment.hover();
  await expect(firstSugarSegment.locator(".composition-subsegment-label")).toHaveCount(2);
  await expect
    .poll(async () => {
      const colors = await firstSugarSegment
        .locator(".composition-subsegment")
        .evaluateAll((elements) => elements.map((el) => getComputedStyle(el).backgroundColor));
      return colors[0] !== colors[1];
    })
    .toBe(true);
  const popover = page.locator(".segment-popover");
  await expect(popover).toBeVisible();
  await expect(popover).toContainText("White sugar");
  await expect(popover).toContainText("Brown sugar");
  await expect(popover).toContainText("150 g");

  // Regression: when a control in the second row holds focus, hovering the first row's
  // percentage segment opens its popover in the browser's Top Layer above sibling rows and inside the viewport.
  const firstRow = page.locator(".composition-row-wrap").nth(0);
  const secondRow = page.locator(".composition-row-wrap").nth(1);
  await secondRow.locator(".composition-segment").first().click();
  await firstSugarSegment.hover();
  const topLayerPopover = firstRow.locator(".segment-popover");
  await expect(topLayerPopover).toBeVisible();
  const popoverState = await topLayerPopover.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return {
      isTopLayer: el.matches(":popover-open"),
      inViewport:
        rect.left >= 0 &&
        rect.right <= window.innerWidth &&
        rect.top >= 0 &&
        rect.bottom <= window.innerHeight,
    };
  });
  expect(popoverState.isTopLayer).toBe(true);
  expect(popoverState.inViewport).toBe(true);

  // Checkbox includes mix-ins into the 100% composition bars.
  await page.getByLabel("Include mix-ins").check();
  await expect(page.locator(".composition-legend-item").getByText("Mix-ins")).toBeVisible();

  // Baker's % mode switches scale cleanly.
  await page.getByRole("button", { name: "Baker's %" }).click();
  await expect(page.getByRole("button", { name: "Baker's %" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Inspect weights drawer lets users override grams and Undo restores the original weight.
  const classicRow = page.locator(".composition-row-wrap").first();
  await classicRow.getByRole("button", { name: "Inspect weights" }).click();
  const flourInput = classicRow.getByLabel(
    "Grams for All-purpose Flour in The classic",
  );
  await expect(flourInput).toHaveValue("280");
  await flourInput.fill("350");
  await expect(classicRow.getByRole("button", { name: "Reset" })).toBeVisible();

  await page.getByRole("button", { name: /Undo/ }).click();
  await expect(classicRow.getByRole("button", { name: "Reset" })).toBeHidden();

  // Clicking a legend category pins its highlight across all bars.
  const fatLegend = page.locator(".composition-legend-item").filter({ hasText: "Fat" });
  await fatLegend.click();
  await expect(fatLegend).toHaveAttribute("aria-pressed", "true");
  await fatLegend.click();
  await expect(fatLegend).toHaveAttribute("aria-pressed", "false");
});

test("supports live search, Differences only, Needs review filter, Add directly, and Undo toast", async ({
  page,
}) => {
  await page.goto("/");

  // Differences only hides confirmed identical staples (Baking Soda, Whole Egg) while keeping variants, suggested matches, and unique rows.
  await expect(
    page.locator(".ingredient-name").getByText("Baking Soda", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Differences only" }).click();
  await expect(
    page.locator(".ingredient-name").getByText("Baking Soda", { exact: true }),
  ).toBeHidden();
  await expect(
    page.locator(".ingredient-name").getByText("Butter", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".ingredient-name").getByText("Tahini", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Differences only" }).click();

  // Boolean ingredient search supports comma, plus, and semicolon separators.
  const searchInput = page.getByLabel("Filter ingredients");
  await searchInput.fill("Flour, Sugar, CHocolate, Butter");
  await expect(
    page.locator(".ingredient-name").getByText("All-purpose Flour", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".ingredient-name").getByText("Butter", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".ingredient-name").getByText("Chocolate", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".ingredient-name").getByText("Baking Soda", { exact: true }),
  ).toBeHidden();

  await searchInput.fill("Flour + Butter");
  await expect(page.locator(".ingredient-row")).toHaveCount(2);

  await searchInput.fill("Flour; Tahini");
  await expect(page.locator(".ingredient-row")).toHaveCount(2);

  await searchInput.fill("nonexistent ingredient");
  await expect(page.getByText(/No ingredients match/)).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(searchInput).toHaveValue("");

  // Needs review filter isolates only suggested rows.
  const reviewButton = page.getByRole("button", { name: /Needs review/ });
  const reviewLabel = (await reviewButton.textContent()) ?? "";
  const expectedReviewCount = Number(reviewLabel.match(/\((\d+)\)/)?.[1] ?? 0);
  expect(expectedReviewCount).toBeGreaterThan(0);
  await reviewButton.click();
  await expect(page.locator(".ingredient-row")).toHaveCount(expectedReviewCount);
  await expect(page.locator(".ingredient-row.needs-review")).toHaveCount(expectedReviewCount);
  await reviewButton.click();

  // Add directly skips the second modal step and shows a quiet Undo toast.
  await page.getByRole("button", { name: "Add recipe", exact: true }).click();
  await page.getByLabel("Recipe name").fill("Quick oat cookies");
  await page
    .getByLabel(/Ingredients/)
    .fill("200 g all-purpose flour\n100 g rolled oats\n150 g unsalted butter");
  await page.getByRole("button", { name: "Add directly" }).click();

  const toast = page.locator(".action-toast");
  await expect(toast).toBeVisible();
  await expect(toast).toContainText("Added “Quick oat cookies”");
  await expect(
    page.locator(".ingredient-name").getByText("Rolled Oats", { exact: true }),
  ).toBeVisible();

  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(
    page.locator(".ingredient-name").getByText("Rolled Oats", { exact: true }),
  ).toBeHidden();
});

test("supports unified header formula popovers, optional Pin/Unpin baseline, View menu, and stacked Composition %", async ({
  page,
}) => {
  await page.goto("/");

  // Full-width layout: top recipe strip present, no sidebar rail, no confusing F/Fl text.
  await expect(page.locator(".workbench-recipe-strip")).toBeVisible();
  await expect(page.locator(".recipe-rail")).toHaveCount(0);
  await expect(page.locator(".formula-fingerprint")).toHaveCount(4);
  await expect(page.getByText(/F\/Fl/)).toHaveCount(0);

  // Hovering a recipe header mini bar segment shows an opaque, high-contrast popover with visible numbers and sugar subdivisions.
  const firstSugarMini = page
    .locator(".matrix-header--recipe")
    .first()
    .locator(".fingerprint-segment.has-subsegments");
  await firstSugarMini.hover();
  const headerPopover = page.locator(".segment-popover--opaque");
  await expect(headerPopover).toBeVisible();
  await expect(headerPopover).toContainText("Of recipe");
  await expect(headerPopover).toContainText("Of sugar");
  await expect(headerPopover).toContainText("White sugar");
  await expect(headerPopover).toContainText("Brown sugar");
  await expect(headerPopover).toContainText(/\d+(\.\d+)?% of recipe/);
  await expect(headerPopover).toContainText(/\d+\s*g/);
  const popoverStyles = await headerPopover.evaluate((el) => {
    const totalEl = el.querySelector(".segment-popover-total");
    const weightEl = el.querySelector(".segment-popover-item-weight");
    const splitVal = el.querySelector(".segment-popover-split-row strong");
    return {
      bg: getComputedStyle(el).backgroundColor,
      totalColor: totalEl ? getComputedStyle(totalEl).color : "",
      totalFontSize: totalEl ? getComputedStyle(totalEl).fontSize : "",
      weightColor: weightEl ? getComputedStyle(weightEl).color : "",
      splitColor: splitVal ? getComputedStyle(splitVal).color : "",
    };
  });
  expect(popoverStyles.bg).toBe("rgb(23, 37, 30)");
  expect(popoverStyles.totalColor).toBe("rgb(240, 235, 225)");
  expect(popoverStyles.totalFontSize).toBe("12px");
  expect(popoverStyles.weightColor).toBe("rgb(214, 208, 196)");
  expect(popoverStyles.splitColor).toBe("rgb(255, 255, 255)");

  // Single page scrollbar (no nested vertical max-height), non-sticky topbar, and recipe headers frozen flush at top: 0px.
  const stickyMetrics = await page.evaluate(() => {
    const topbar = document.querySelector(".topbar");
    const scrollWrap = document.querySelector(".matrix-scroll");
    const corner = document.querySelector(".matrix-header--ingredient");
    const recipeHeader = document.querySelector(".matrix-header--recipe");
    return {
      topbarPos: topbar ? getComputedStyle(topbar).position : "",
      maxHeight: scrollWrap ? getComputedStyle(scrollWrap).maxHeight : "",
      cornerPos: corner ? getComputedStyle(corner).position : "",
      cornerTop: corner ? getComputedStyle(corner).top : "",
      cornerLeft: corner ? getComputedStyle(corner).left : "",
      headerPos: recipeHeader ? getComputedStyle(recipeHeader).position : "",
      headerTop: recipeHeader ? getComputedStyle(recipeHeader).top : "",
    };
  });
  expect(stickyMetrics).toEqual({
    topbarPos: "relative",
    maxHeight: "none",
    cornerPos: "sticky",
    cornerTop: "0px",
    cornerLeft: "0px",
    headerPos: "sticky",
    headerTop: "0px",
  });

  const firstFatMini = page
    .locator(".matrix-header--recipe")
    .first()
    .locator(".fingerprint-segment")
    .nth(1);
  await firstFatMini.hover();
  await expect(page.locator(".segment-popover--opaque")).toContainText("Unsalted Butter");

  await firstFatMini.click();
  await expect(page.getByText("Filtered by Fat")).toBeVisible();
  await expect(
    page.locator(".ingredient-name").getByText("Butter", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".ingredient-name").getByText("Baking Soda", { exact: true }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Show all rows" }).click();
  await expect(
    page.locator(".ingredient-name").getByText("Baking Soda", { exact: true }),
  ).toBeVisible();

  // Under "Every recipe", header fingerprint bars are computed strictly from shared (every-recipe) ingredients.
  const thinCrispHeader = page.locator(".matrix-header--recipe").nth(2);
  const tahiniHeader = page.locator(".matrix-header--recipe").nth(3);
  await expect(thinCrispHeader.locator(".fingerprint-segment")).toHaveCount(5);
  await page.getByRole("button", { name: /Every recipe/ }).click();
  await expect(thinCrispHeader.locator(".fingerprint-segment")).toHaveCount(4);
  await tahiniHeader.locator(".fingerprint-segment").nth(1).hover();
  const sharedFatPopover = page.locator(".segment-popover--opaque");
  await expect(sharedFatPopover).toContainText("of shared");
  await expect(sharedFatPopover).toContainText("115 g");
  await expect(sharedFatPopover).not.toContainText("Tahini");
  await page.getByRole("button", { name: /^All/ }).click();

  // Optional Baseline: starts unpinned, pins via 📌 button (no extra dropdown/legend bar, bare transparent pin), treats Whole Egg and Salt variations as Same, and cleanly unpins.
  await expect(page.locator(".matrix-header--baseline")).toHaveCount(0);
  await page.getByRole("button", { name: "Pin Tahini chocolate as baseline" }).click();
  await expect(page.locator(".matrix-header--baseline")).toContainText("Tahini chocolate");
  const pinnedBg = await page
    .getByRole("button", { name: "Unpin Tahini chocolate as baseline" })
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(pinnedBg).toBe("rgba(0, 0, 0, 0)");

  // Column A "Ingredient" header text, ingredient names, and stacked review pills share the exact 30px rail,
  // with CSS subgrid sizing Column A intrinsically and zero overlap on "Review parse + match".
  const colAGeometry = await page.evaluate(() => {
    const header = document.querySelector(".matrix-header--ingredient");
    const firstLabel = document.querySelector(".ingredient-name strong");
    const chocolateRow = Array.from(document.querySelectorAll(".ingredient-row")).find(
      (row) => row.querySelector(".ingredient-name strong")?.textContent?.trim() === "Chocolate",
    );
    if (!header || !firstLabel || !chocolateRow) return null;
    const headerPad = parseFloat(getComputedStyle(header).paddingLeft);
    const headerTextLeft = header.getBoundingClientRect().left + headerPad;
    const labelRect = chocolateRow.querySelector(".ingredient-name strong")!.getBoundingClientRect();
    const actionRect = chocolateRow.querySelector(".row-action")!.getBoundingClientRect();
    const cellRect = chocolateRow.querySelector(".ingredient-name")!.getBoundingClientRect();
    const vertOverlap = labelRect.bottom > actionRect.top + 0.5 && labelRect.top < actionRect.bottom - 0.5;
    const horizOverlap = labelRect.right > actionRect.left + 0.5 && labelRect.left < actionRect.right - 0.5;
    return {
      railDelta: Math.abs(headerTextLeft - firstLabel.getBoundingClientRect().left),
      actionRailDelta: Math.abs(headerTextLeft - actionRect.left),
      overlaps: vertOverlap && horizOverlap,
      withinColumn: actionRect.right <= cellRect.right,
      colAWidth: Math.round(cellRect.width),
    };
  });
  expect(colAGeometry).not.toBeNull();
  expect(colAGeometry!.railDelta).toBeLessThanOrEqual(2);
  expect(colAGeometry!.actionRailDelta).toBeLessThanOrEqual(2);
  expect(colAGeometry!.overlaps).toBe(false);
  expect(colAGeometry!.withinColumn).toBe(true);
  expect(colAGeometry!.colAWidth).toBeGreaterThanOrEqual(216);
  expect(colAGeometry!.colAWidth).toBeLessThanOrEqual(316);

  // Recipe chip hover highlights matching column cells without breaking column classes.
  const firstChip = page.locator(".workbench-chip").first();
  await firstChip.hover();
  await expect(page.locator(".matrix-header--recipe.is-recipe-highlighted")).toHaveCount(1);
  await page.mouse.move(10, 10);
  await expect(page.locator(".matrix-header--recipe.is-recipe-highlighted")).toHaveCount(0);

  // Quiet topbar Light/Dark toggle flips data-theme cleanly and persists across reload.
  const themeBtn = page.getByRole("button", { name: /Switch to (dark|light) theme/ });
  await themeBtn.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  // Re-pin Tahini chocolate after reload to complete baseline diff assertions.
  await page.getByRole("button", { name: "Pin Tahini chocolate as baseline" }).click();
  await expect(page.locator(".matrix-header--baseline")).toContainText("Tahini chocolate");
  await expect(page.getByLabel("Baseline recipe")).toHaveCount(0);
  await expect(page.locator(".baseline-key")).toHaveCount(0);
  await expect(page.locator(".presence-cell--diff-omitted .diff-symbol--omitted").first()).toBeVisible();
  await expect(page.locator(".presence-cell--diff-added .diff-symbol--added").first()).toBeVisible();
  const wholeEggRow = page.locator(".ingredient-row").filter({
    has: page.locator(".ingredient-name").getByText("Whole Egg", { exact: true }),
  });
  await expect(wholeEggRow.locator(".presence-cell--diff-same")).toHaveCount(3);
  await expect(wholeEggRow.locator(".presence-cell--diff-changed")).toHaveCount(0);
  const saltRow = page.locator(".ingredient-row").filter({
    has: page.locator(".ingredient-name").getByText("Salt", { exact: true }),
  });
  await expect(saltRow.locator(".presence-cell--diff-same")).toHaveCount(3);
  await expect(saltRow.locator(".presence-cell--diff-changed")).toHaveCount(0);

  // Unpin via the 📌 button itself and move cursor away — pin button must fade back to opacity 0.
  await page.getByRole("button", { name: "Unpin Tahini chocolate as baseline" }).click();
  await page.mouse.move(10, 10);
  await expect(page.locator(".matrix-header--baseline")).toHaveCount(0);
  await expect(page.locator(".diff-omitted")).toHaveCount(0);
  await expect
    .poll(async () =>
      page
        .getByRole("button", { name: "Pin Tahini chocolate as baseline" })
        .evaluate((el) => Number(getComputedStyle(el).opacity)),
    )
    .toBe(0);

  // Compact View menu has no counter badge even when all checkboxes are unchecked.
  const viewBtn = page.getByRole("button", { name: "View ▾" });
  await viewBtn.click();
  await page.getByRole("menuitemcheckbox", { name: "Group by role" }).click();
  await expect(viewBtn).toHaveText("View ▾");
  await page.getByRole("menuitemcheckbox", { name: "Group by role" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Original quotes" }).click();
  await expect(page.locator(".original-quote").first()).toBeVisible();
  await page.getByRole("menuitemcheckbox", { name: "Original quotes" }).click();
  await page.keyboard.press("Escape");

  // Dragging a recipe column header reorders columns and Undo restores original order.
  const initialFirstHeader = await page.locator(".matrix-header--recipe").first().textContent();
  expect(initialFirstHeader).toContain("The classic");
  await page
    .locator(".matrix-header--recipe")
    .nth(3)
    .dragTo(page.locator(".matrix-header--recipe").first());
  const reorderedFirstHeader = await page.locator(".matrix-header--recipe").first().textContent();
  expect(reorderedFirstHeader).toContain("Tahini chocolate");
  await page.locator(".undo-button").click();
  const restoredFirstHeader = await page.locator(".matrix-header--recipe").first().textContent();
  expect(restoredFirstHeader).toContain("The classic");

  // Comparing only 2 recipes keeps Column A compact around the longest ingredient name,
  // centers the narrower table, and never prematurely wraps short terms like "White Sugar".
  const fourColCardWidth = await page
    .locator(".comparison-card")
    .evaluate((el) => Math.round(el.getBoundingClientRect().width));
  await page.getByRole("button", { name: "Remove Thin & crisp from comparison" }).click();
  await page.getByRole("button", { name: "Remove Tahini chocolate from comparison" }).click();
  const twoColMetrics = await page.evaluate(() => {
    const card = document.querySelector(".comparison-card");
    const colA = document.querySelector(".matrix-header--ingredient");
    const whiteSugarBtn = Array.from(document.querySelectorAll(".source-term-trigger")).find(
      (el) => el.textContent?.trim() === "White Sugar",
    );
    return {
      cardWidth: card ? Math.round(card.getBoundingClientRect().width) : 0,
      colAWidth: colA ? Math.round(colA.getBoundingClientRect().width) : 0,
      whiteSugarHeight: whiteSugarBtn
        ? Math.round(whiteSugarBtn.getBoundingClientRect().height)
        : 0,
    };
  });
  expect(twoColMetrics.cardWidth).toBeLessThan(fourColCardWidth);
  expect(twoColMetrics.colAWidth).toBeLessThanOrEqual(320);
  expect(twoColMetrics.whiteSugarHeight).toBeGreaterThan(0);
  expect(twoColMetrics.whiteSugarHeight).toBeLessThanOrEqual(32);
});

test("compares savory soup recipes with USDA produce counts, package weights, and regional synonyms", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start blank study" }).click();

  await page.getByRole("button", { name: "Add recipe", exact: true }).first().click();
  await page.getByLabel("Recipe name").fill("Weeknight Soup");
  await page
    .getByLabel(/Ingredients/)
    .fill(
      [
        "2 medium carrots, diced",
        "3 stalks celery, chopped",
        "4 cloves garlic, minced",
        "6 cups chicken broth",
        "2 (14.5 oz) cans diced tomatoes",
        "1 cup fresh cilantro",
        "1 lb pasta, (for serving)",
      ].join("\n"),
    );
  await page.getByRole("button", { name: "Add directly" }).click();

  await page.getByRole("button", { name: "Add recipe", exact: true }).first().click();
  await page.getByLabel("Recipe name").fill("Stockpot Soup");
  await page
    .getByLabel(/Ingredients/)
    .fill(
      [
        "3 large carrots, sliced",
        "2 ribs celery, diced",
        "3 garlic cloves",
        "1.5 l chicken stock",
        "1 (400g) tin chickpeas",
        "1/2 cup coriander leaves",
        "2 tbsp all-purpose flour",
      ].join("\n"),
    );
  await page.getByRole("button", { name: "Add directly" }).click();

  // Regional & size-aware grouping matches across both savory recipes.
  await expect(page.locator(".ingredient-name").getByText("Carrot", { exact: true })).toBeVisible();
  await expect(page.locator(".ingredient-name").getByText("Celery", { exact: true })).toBeVisible();
  await expect(page.locator(".ingredient-name").getByText("Garlic", { exact: true })).toBeVisible();
  await expect(page.locator(".ingredient-name").getByText("Chicken Broth", { exact: true })).toBeVisible();
  await expect(page.locator(".ingredient-name").getByText("Cilantro", { exact: true })).toBeVisible();

  // Inspect weights shows USDA produce count (2 medium × 61 g = 122) and package weight (2 × 14.5 oz = 822.1).
  await page.getByRole("button", { name: "Composition %" }).click();

  // Savory studies hide Baker's % and /Flour ratio columns even when a small roux or serving pasta is present.
  await expect(page.getByRole("button", { name: "Baker's %" })).toBeHidden();
  await expect(page.locator(".composition-ratio-header")).toHaveCount(0);
  await expect(page.getByLabel("Include mix-ins")).toBeHidden();

  // Serving-only accompaniments (1 lb pasta, for serving) stay excluded until Include serving items is checked.
  const servingCheckbox = page.getByLabel("Include serving items");
  await expect(servingCheckbox).toBeVisible();
  await expect(servingCheckbox).not.toBeChecked();

  const soupRow = page.locator(".composition-row-wrap").first();
  await soupRow.getByRole("button", { name: "Inspect weights" }).click();
  await expect(soupRow.getByLabel("Grams for Medium Carrots in Weeknight Soup")).toHaveValue("122");
  await expect(soupRow.getByLabel("Grams for Diced Tomatoes in Weeknight Soup")).toHaveValue("822.1");
  await expect(soupRow).toContainText("USDA FDC");
  await expect(soupRow).toContainText("Package weight");
  await expect(soupRow).toContainText("Flour & Starches (for serving — excluded)");

  await servingCheckbox.check();
  await expect(soupRow).not.toContainText("(for serving — excluded)");
});
