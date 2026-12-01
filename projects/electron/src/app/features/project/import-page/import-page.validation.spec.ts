import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { MatFormFieldHarness } from '@angular/material/form-field/testing';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatRadioButtonHarness } from '@angular/material/radio/testing';
import { MatStepperHarness } from '@angular/material/stepper/testing';

import axe from 'axe-core';

import type { CommitImportRequest } from '../../../../../shared/contracts';
import { createPage, selectedStepLabel } from './import-page.testing';

describe('ImportPage — import-page.validation', () => {
  it('shows source validation with mat-error without leaving the current step', async () => {
    const api = {
      scrapeProgress: signal(undefined).asReadonly(),
      previewLeague: vi.fn(),
    };
    const { fixture, page } = await createPage(api);
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const stepper = await loader.getHarness(MatStepperHarness);
    await stepper.selectStep({ label: 'Source details' });

    const element = fixture.nativeElement as HTMLElement;
    const transfermarktUrlExample = element.querySelector('a[aria-label^="Open example "] code');
    expect(transfermarktUrlExample?.textContent.trim()).toBe(
      'https://www.transfermarkt.com/slug/startseite/wettbewerb/GB1',
    );
    expect(transfermarktUrlExample?.querySelector('strong')?.textContent).toBe('GB1');
    const transfermarktUrlLink = transfermarktUrlExample?.closest('a');
    expect(transfermarktUrlLink?.getAttribute('href')).toBe(
      'https://www.transfermarkt.com/slug/startseite/wettbewerb/GB1',
    );
    expect(transfermarktUrlLink?.getAttribute('target')).toBe('_blank');
    expect(transfermarktUrlLink?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(
      [...element.querySelectorAll('mat-hint strong')].map((example) => example.textContent),
    ).toEqual(['GB1', '2026']);
    const continueButton = [...element.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent.includes('Continue'),
    );
    continueButton?.click();
    await fixture.whenStable();

    const identifierField = await loader.getHarness(
      MatFormFieldHarness.with({ floatingLabelText: 'Transfermarkt source ID or URL' }),
    );
    expect(api.previewLeague).not.toHaveBeenCalled();
    expect(page.error()).toBe('Enter a Transfermarkt source ID or URL.');
    expect(page.errorLocation()).toBe('identifier');
    expect(selectedStepLabel(element)).toContain('Source details');
    expect(await identifierField.getTextErrors()).toEqual([
      'Enter a Transfermarkt source ID or URL.',
    ]);
    const identifierInput = await identifierField.getControl(MatInputHarness);
    if (!identifierInput) {
      throw new Error('Expected the identifier form field to contain an input');
    }
    expect(await (await identifierInput.host()).getAttribute('aria-invalid')).toBe('true');
    expect(element.querySelector('mat-error[role="alert"]')).toBeNull();
    expect((await axe.run(element)).violations).toEqual([]);
  });

  it('resets source details and applies Soccerway validation, guidance, and season handling', async () => {
    const api = {
      scrapeProgress: signal(undefined).asReadonly(),
      previewLeague: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          value: {
            sourceId: 'czech-republic/chance-liga/standings/bNFMkskm',
            name: 'Chance Liga',
            sourceUrl:
              'https://www.soccerway.com/czech-republic/chance-liga/standings/bNFMkskm/standings/overall/',
            teams: [],
          },
        }),
      ),
    };
    const { fixture, page } = await createPage(api);
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const stepper = await loader.getHarness(MatStepperHarness);
    await stepper.selectStep({ label: 'Source details' });
    page.setName('Old name');
    page.setIdentifier('GB1');
    page.setSeason('2026');
    page.preparedRequest.set({} as CommitImportRequest);

    const element = fixture.nativeElement as HTMLElement;
    const soccerway = await loader.getHarness(
      MatRadioButtonHarness.with({ selector: 'mat-radio-button[value="soccerway"]' }),
    );
    await soccerway.check();
    await fixture.whenStable();

    expect(page.sourceName()).toBe('soccerway');
    expect(page.name()).toBe('');
    expect(page.identifier()).toBe('');
    expect(page.season()).toBe('');
    expect(page.preparedRequest()).toBeUndefined();
    expect(element.textContent).not.toContain('Season (optional)');
    const soccerwayUrlExample = element.querySelector('a[aria-label^="Open example "] code');
    expect(soccerwayUrlExample?.textContent.trim()).toBe(
      'https://www.soccerway.com/czech-republic/chance-liga/standings/bNFMkskm/standings/overall/',
    );
    expect(soccerwayUrlExample?.querySelector('strong')?.textContent).toBe(
      'czech-republic/chance-liga/standings/bNFMkskm',
    );
    expect(soccerwayUrlExample?.closest('mat-card')?.textContent).toContain(
      'The highlighted text is the Source ID stored in the database.',
    );
    expect(soccerwayUrlExample?.closest('a')?.getAttribute('href')).toBe(
      'https://www.soccerway.com/czech-republic/chance-liga/standings/bNFMkskm/standings/overall/',
    );
    expect(
      [...element.querySelectorAll('mat-hint strong')].map((example) => example.textContent),
    ).toEqual(['czech-republic/chance-liga/standings/bNFMkskm']);

    page.setIdentifier('GB1');
    await page.preview();
    expect(api.previewLeague).not.toHaveBeenCalled();
    expect(page.error()).toBe('Use a valid Soccerway league ID or URL.');

    page.setIdentifier(
      'https://www.soccerway.com/czech-republic/chance-liga/standings/bNFMkskm/standings/overall/',
    );
    await page.preview();
    await fixture.whenStable();
    expect(api.previewLeague).toHaveBeenCalledWith({
      sourceName: 'soccerway',
      identifierOrUrl:
        'https://www.soccerway.com/czech-republic/chance-liga/standings/bNFMkskm/standings/overall/',
      season: undefined,
    });
    expect(page.name()).toBe('Chance Liga');
    const soccerwayNotice = element.querySelector('[aria-label="Soccerway squad recommendation"]');
    expect(soccerwayNotice?.textContent).toContain('Squad loading can be slow');
    expect(soccerwayNotice?.textContent).toContain('import the rest in additional batches');
    expect((await axe.run(element)).violations).toEqual([]);
  });

  it('applies WorldFootball validation, canonical guidance, and seasonless previews', async () => {
    const api = {
      scrapeProgress: signal(undefined).asReadonly(),
      previewLeague: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          value: {
            sourceId: 'co7093/mexico-lp---serie-b',
            name: 'Mexico Lp Serie B',
            sourceUrl: 'https://www.worldfootball.net/competition/co7093/mexico-lp---serie-b/',
            teams: [],
          },
        }),
      ),
    };
    const { fixture, page } = await createPage(api);
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const stepper = await loader.getHarness(MatStepperHarness);
    await stepper.selectStep({ label: 'Source details' });
    page.setSeason('2026');

    const worldFootball = await loader.getHarness(
      MatRadioButtonHarness.with({ selector: 'mat-radio-button[value="worldfootball"]' }),
    );
    await worldFootball.check();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(page.sourceName()).toBe('worldfootball');
    expect(page.season()).toBe('');
    expect(element.textContent).not.toContain('Season (optional)');
    const urlExample = element.querySelector('a[aria-label^="Open example "] code');
    expect(urlExample?.textContent.trim()).toBe(
      'https://www.worldfootball.net/competition/co7093/mexico-lp---serie-b/',
    );
    expect(urlExample?.querySelector('strong')?.textContent).toBe('co7093/mexico-lp---serie-b');
    expect(urlExample?.closest('a')?.getAttribute('href')).toBe(
      'https://www.worldfootball.net/competition/co7093/mexico-lp---serie-b/',
    );
    expect(
      [...element.querySelectorAll('mat-hint strong')].map((example) => example.textContent),
    ).toEqual(['co7093/mexico-lp---serie-b']);
    expect(urlExample?.closest('mat-card')?.textContent).toContain(
      'WorldFootball imports do not use a season.',
    );

    page.setIdentifier('te237557/artesanos-metepec');
    await page.preview();
    expect(api.previewLeague).not.toHaveBeenCalled();
    expect(page.error()).toBe('Use a valid WorldFootball league ID or URL.');

    page.setIdentifier('https://www.worldfootball.net/competition/co7093/mexico-lp---serie-b/');
    await page.preview();
    await fixture.whenStable();
    expect(api.previewLeague).toHaveBeenCalledWith({
      sourceName: 'worldfootball',
      identifierOrUrl: 'https://www.worldfootball.net/competition/co7093/mexico-lp---serie-b/',
      season: undefined,
    });
    expect(page.name()).toBe('Mexico Lp Serie B');
    const worldFootballNotice = element.querySelector(
      '[aria-label="WorldFootball squad recommendation"]',
    );
    expect(worldFootballNotice?.textContent).toContain('Fetch no more than two squads at a time');
    expect(worldFootballNotice?.textContent).toContain('import them in another batch');
    expect((await axe.run(element)).violations).toEqual([]);
  });

  it('applies Eurofotbal validation, canonical guidance, and seasonless previews', async () => {
    const api = {
      scrapeProgress: signal(undefined).asReadonly(),
      previewLeague: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          value: {
            sourceId: 'chance-liga/2026-2027',
            name: 'Chance Liga',
            sourceUrl: 'https://www.eurofotbal.cz/chance-liga/2026-2027/tabulky/',
            teams: [],
          },
        }),
      ),
    };
    const { fixture, page } = await createPage(api);
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const stepper = await loader.getHarness(MatStepperHarness);
    await stepper.selectStep({ label: 'Source details' });
    page.setSeason('2026');

    const eurofotbal = await loader.getHarness(
      MatRadioButtonHarness.with({ selector: 'mat-radio-button[value="eurofotbal"]' }),
    );
    await eurofotbal.check();
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(page.sourceName()).toBe('eurofotbal');
    expect(page.season()).toBe('');
    expect(element.textContent).not.toContain('Season (optional)');
    const urlExample = element.querySelector('a[aria-label^="Open example "] code');
    expect(urlExample?.textContent.trim()).toBe(
      'https://www.eurofotbal.cz/chance-liga/2026-2027/tabulky/',
    );
    expect(urlExample?.querySelector('strong')?.textContent).toBe('chance-liga/2026-2027');
    expect(urlExample?.closest('a')?.getAttribute('href')).toBe(
      'https://www.eurofotbal.cz/chance-liga/2026-2027/tabulky/',
    );
    expect(
      [...element.querySelectorAll('mat-hint strong')].map((example) => example.textContent),
    ).toEqual(['chance-liga/2026-2027']);
    expect(urlExample?.closest('mat-card')?.textContent).toContain(
      'Eurofotbal imports are very fast.',
    );
    expect(urlExample?.closest('mat-card')?.textContent).toContain(
      'redirected URLs cannot be loaded',
    );
    expect(urlExample?.closest('mat-card')?.textContent).toContain(
      'For league imports, the season is part of the Source ID.',
    );

    page.setIdentifier('cesko/sparta-praha/extra');
    await page.preview();
    expect(api.previewLeague).not.toHaveBeenCalled();
    expect(page.error()).toBe('Use a valid Eurofotbal league ID or URL.');

    page.setIdentifier('https://www.eurofotbal.cz/chance-liga/2026-2027/tabulky/');
    await page.preview();
    await fixture.whenStable();
    expect(api.previewLeague).toHaveBeenCalledWith({
      sourceName: 'eurofotbal',
      identifierOrUrl: 'https://www.eurofotbal.cz/chance-liga/2026-2027/tabulky/',
      season: undefined,
    });
    expect(page.name()).toBe('Chance Liga');
    expect(urlExample?.closest('mat-card')?.textContent).not.toContain(
      'imports do not use a season',
    );
    expect((await axe.run(element)).violations).toEqual([]);
  });
});
