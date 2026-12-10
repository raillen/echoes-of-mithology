import { expect, test } from '@playwright/test';

test.describe('Travessia Studio 3D — Chrome WebGL & Visual Checks', () => {
  test('renders 3D card, depth-occluded rain, droplets, crystal fallback, back emblem & exports', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('response', (res) => {
      if (res.status() >= 400) errors.push(`http ${res.status()}: ${res.url()}`);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });

    await page.goto('/');

    // Wait for WebGL canvas and first rendered frames (no WebGL fallback alert)
    const stageCanvas = page.locator('#stage-main canvas');
    await expect(stageCanvas).toBeVisible();
    await expect(page.getByText('Visualização 3D WebGL indisponível')).toHaveCount(0);

    await page.waitForTimeout(1100);

    const canvasBox = await stageCanvas.boundingBox();
    expect(canvasBox?.width ?? 0).toBeGreaterThan(400);
    expect(canvasBox?.height ?? 0).toBeGreaterThan(400);

    await page.screenshot({ path: testInfo.outputPath('01-cabeca-satanica-default.png') });

    // Switch to Curupira template and configure Rain behind the character via Depth Map
    await page.getByRole('button', { name: 'Curupira' }).click();
    await page.waitForTimeout(450);

    await page.locator('summary', { hasText: 'Partículas & Efeitos' }).click();
    const particlesSection = page.locator('details.studio-section', {
      hasText: 'Partículas & Efeitos',
    });

    // Place rain spline across the upper sky so rain pours over the whole artwork behind Curupira
    await particlesSection.getByRole('button', { name: 'Limpar pontos da spline' }).first().click();
    const splineCanvas = particlesSection.locator('canvas');
    const splineBox = await splineCanvas.boundingBox();
    expect(splineBox).toBeTruthy();
    if (splineBox) {
      await splineCanvas.click({ position: { x: splineBox.width * 0.12, y: splineBox.height * 0.08 } });
      await splineCanvas.click({ position: { x: splineBox.width * 0.5, y: splineBox.height * 0.06 } });
      await splineCanvas.click({ position: { x: splineBox.width * 0.9, y: splineBox.height * 0.09 } });
    }

    await particlesSection.getByLabel('Tipo do efeito').first().selectOption('rain');
    await particlesSection.getByLabel('Profundidade pelo Depth Map').first().click();

    // Set depth plane to 45% (so Curupira foreground occludes rain behind him)
    const depthSlider = particlesSection.getByLabel('Valor de Plano de profundidade').first();
    await depthSlider.fill('45%');
    await depthSlider.press('Enter');

    await expect(particlesSection.getByText('Área avermelhada na prévia acima')).toBeVisible();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: testInfo.outputPath('02-curupira-rain-depthmap.png') });

    // Add a new zone and switch it to Gotículas de chuva (droplets) on the front glass
    await particlesSection.getByRole('button', { name: /Nova zona de efeito/ }).click();
    const lastSelect = particlesSection.getByLabel('Tipo do efeito').last();
    await lastSelect.selectOption('droplets');

    const lastRate = particlesSection.getByLabel('Valor de Taxa de emissão').last();
    await lastRate.fill('48');
    await lastRate.press('Enter');

    const lastSize = particlesSection.getByLabel('Valor de Tamanho').last();
    await lastSize.fill('150%');
    await lastSize.press('Enter');

    await page.waitForTimeout(1200);
    await page.screenshot({ path: testInfo.outputPath('03-curupira-rain-and-droplets.png') });

    // Tilt card to 3/4 oblique view to verify POM depth parallax + particles alignment
    await page.getByRole('button', { name: 'Ângulo 3/4' }).click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: testInfo.outputPath('04-oblique-3q-view.png') });

    // Test RichTextEditor StrictMode fix (clicking Bold once keeps ql-active on) & title color
    await page.locator('summary', { hasText: 'Textos Descritivos' }).click();
    const boldBtn = page.locator('.studio-quill button.ql-bold');
    await boldBtn.click();
    await expect(boldBtn).toHaveClass(/ql-active/);

    const titleColorInput = page.getByLabel('Cor da tinta do título');
    await titleColorInput.fill('#ffffff');
    await expect(titleColorInput).toHaveValue('#ffffff');

    // Disable ATK 3D crystal dome to verify 2D badge number still shows
    await page.locator('summary', { hasText: 'Moldura & Cristais' }).click();
    const atkSwitch = page.getByRole('switch', { name: 'Cúpula 3D de cristal' }).first();
    await atkSwitch.click();
    await page.getByRole('button', { name: 'Frente', exact: true }).click();
    await page.waitForTimeout(550);
    await page.screenshot({ path: testInfo.outputPath('05-title-white-crystal-off.png') });

    // Flip to Back tab and inspect spot varnish / plateau relief mask
    await page.getByRole('tab', { name: /Verso/ }).click();
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'Inspecionar máscara no 3D' }).click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: testInfo.outputPath('06-back-emblem-mask.png') });

    // Verify Undo works and PNG export triggers a valid download
    const undoBtn = page.getByRole('button', { name: 'Desfazer' });
    await expect(undoBtn).toBeEnabled();
    await undoBtn.click();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Frente PNG' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/-frente\.png$/);

    const snapPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'PNG 3D recorte' }).click();
    const snapDownload = await snapPromise;
    expect(snapDownload.suggestedFilename()).toMatch(/-3d-recorte\.png$/);
    const snapStream = await snapDownload.createReadStream();
    let snapBytes = 0;
    for await (const chunk of snapStream) snapBytes += chunk.length;
    expect(snapBytes).toBeGreaterThan(10_000);

    // Switch to ET de Varginha template and capture front + 3/4 views
    await page.getByRole('tab', { name: /Frente/ }).click();
    await page.getByRole('button', { name: 'ET de Varginha' }).click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: testInfo.outputPath('07-et-varginha-front.png') });

    await page.getByRole('button', { name: 'Ângulo 3/4' }).click();
    await page.waitForTimeout(650);
    await page.screenshot({ path: testInfo.outputPath('08-et-varginha-3q.png') });

    expect(errors).toEqual([]);
  });
});
