const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

const origin = 'http://127.0.0.1:8766';
const postSlugs = [
    'giving-cabin-its-shape', 'the-minimum-lovable-cabin', 'defining-cabin', 'welcome-to-cabin',
];

async function navigate(page, path) {
    const response = await page.goto(origin + path);
    assert.equal(response.status(), 200, path);
}

async function assertLayout(page) {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
    assert.equal(await page.locator('main h1').count(), 1);
    await page.waitForFunction(() => [...document.querySelectorAll('img[fetchpriority="high"]')]
        .every(image => image.complete && image.naturalWidth));
}

async function run() {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await navigate(page, '/');
        await page.locator('.film-ready').waitFor({ state: 'attached' });
        const travel = await page.locator('[data-film]').evaluate(story => story.offsetHeight - story.firstElementChild.offsetHeight);
        const threshold = page.locator('.film-index').getByRole('link', { name: 'The threshold' });
        await threshold.click();
        await page.waitForURL('**/#inside');
        await page.waitForFunction(() => document.querySelector('.film-index [aria-current]')?.textContent === 'The threshold');
        await page.goBack();
        await page.waitForFunction(() => scrollY < 3);
        for (const [relative, chapter] of [[.22, 'The shore'], [.45, 'The threshold'], [.73, 'The desk']]) {
            await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), travel * relative);
            await page.waitForFunction(name => document.querySelector('.film-index [aria-current]')?.textContent === name, chapter);
        }
        assert.match(await page.locator('[data-film-plate="door"]').evaluate(plate => plate.style.transform), /scale\(/);
        await page.getByRole('link', { name: 'Sit at the desk' }).click();
        await page.waitForURL('**/#your-page');
        const manuscript = page.getByRole('textbox', { name: 'Your page' });
        await manuscript.fill('The lake held the last of the light.');
        await page.reload();
        await page.waitForFunction(() => document.querySelector('#manuscript-text').value === 'The lake held the last of the light.');
        const downloadPromise = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Save as text' }).click();
        const download = await downloadPromise;
        assert.equal(await fs.readFile(await download.path(), 'utf8'), 'The lake held the last of the light.');
        await page.getByRole('tab', { name: 'Deep Writing' }).focus();
        await page.keyboard.press('ArrowDown');
        assert.equal(await page.getByRole('tab', { name: 'Manuscript' }).getAttribute('aria-selected'), 'true');
        await page.keyboard.press('End');
        assert.equal(await page.getByRole('tabpanel', { name: 'Notes' }).count(), 1);
        await page.getByRole('tabpanel', { name: 'Notes' }).getByRole('img').scrollIntoViewIfNeeded();
        await page.waitForFunction(() => document.querySelector('#view-notes img').naturalWidth > 0);
        console.log('Scroll choreography, local manuscript, download and preview tabs passed');

        await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Blog' }).click();
        const cards = page.locator('.blog-card');
        await cards.first().waitFor();
        assert.deepEqual(await cards.evaluateAll(entries => entries.map(el => el.getAttribute('href'))), postSlugs.map(slug => '/blog/' + slug));
        await cards.first().scrollIntoViewIfNeeded();
        await page.waitForTimeout(200);
        const scrollBefore = await page.evaluate(() => scrollY);
        await cards.first().click();
        await page.waitForURL('**/blog/giving-cabin-its-shape');
        await page.locator('.article-content').waitFor();
        assert.match(await page.locator('link[rel="canonical"]').getAttribute('href'), /writecabin\.com\/blog\/giving-cabin-its-shape$/);
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.getByRole('button', { name: 'Copy article link' }).click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), page.url());
        const enlarge = page.getByRole('button', { name: /^Enlarge image/ }).first();
        await enlarge.focus();
        await page.keyboard.press('Enter');
        await page.getByRole('dialog').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        assert.equal(await enlarge.evaluate(button => button === document.activeElement), true);
        await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
        await page.waitForFunction(() => document.querySelector('.article-progress span').style.transform === 'scaleX(1)');
        await page.goBack();
        await cards.first().waitFor();
        await page.waitForFunction(y => Math.abs(scrollY - y) < 3, scrollBefore);
        await navigate(page, '/blog.html?post=defining-cabin');
        await page.waitForURL('**/blog/defining-cabin');
        await page.locator('.article-content').waitFor();
        console.log('Article URLs, clipboard, lightbox, reading progress, legacy links and history passed');

        await page.emulateMedia({ reducedMotion: 'reduce' });
        await navigate(page, '/');
        assert.equal(await page.locator('.film-ready').count(), 0);
        assert.equal(await page.locator('.threshold-photo').isVisible(), true);
        await page.setViewportSize({ width: 390, height: 844 });
        const menu = page.getByRole('button', { name: 'Menu' });
        await menu.focus();
        await page.keyboard.press('Enter');
        await page.keyboard.press('Escape');
        assert.equal(await menu.getAttribute('aria-expanded'), 'false');
        await menu.click();
        await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Roadmap' }).click();
        await page.waitForURL('**/roadmap');
        await page.getByRole('link', { name: 'Find the current stage' }).click();
        await page.waitForURL('**/roadmap#stage-6');
        assert.equal(await page.locator('.trail-stop.complete').count(), 5);
        assert.equal(await page.locator('.trail-stop[aria-current="step"] h2').textContent(), 'Prototype');
        assert.equal(await page.locator('.trail-stop.future').count(), 6);

        const response = await page.goto(origin + '/wrong-turn');
        assert.equal(response.status(), 404);
        await page.getByRole('link', { name: 'Back to Cabin' }).click();
        await page.waitForURL(origin + '/');
        console.log('Reduced motion, keyboard navigation, roadmap and 404 recovery passed');

        for (const width of [320, 390, 768, 1024, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            for (const path of ['/', '/about/', '/philosophy/', '/roadmap/', '/blog/']) {
                await navigate(page, path);
                await assertLayout(page);
            }
        }
        assert.deepEqual(errors, []);
        await context.close();

        const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
        const staticPage = await staticContext.newPage();
        for (const slug of postSlugs) {
            await navigate(staticPage, `/blog/${slug}/`);
            assert.ok((await staticPage.locator('.article-content').innerText()).length > 300);
        }
        await navigate(staticPage, '/');
        assert.equal(await staticPage.locator('[data-workspace] figure').count(), 4);
        assert.equal(await staticPage.getByRole('navigation', { name: 'Primary navigation' }).isVisible(), true);
        console.log('Responsive layouts, readable static routes and browser error checks passed');
        await staticContext.close();
    } finally {
        await browser.close();
    }
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
