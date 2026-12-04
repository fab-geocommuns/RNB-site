import { RNBPage } from '@/tests/fixtures/pages/_page';
import { Locator, Page } from '@playwright/test';

// Details of the « Participer au RNB » section of the home page, opened on the
// period in its URL
export class ActivityPage extends RNBPage {
  readonly main: Locator;

  constructor(page: Page) {
    super(page, '/activite');
    this.main = page.locator('main');
  }
}
