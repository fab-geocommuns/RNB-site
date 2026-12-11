import { Page } from '@playwright/test';
import { GEOCAPTCHA_API } from '@/utils/geoCaptcha';

export enum FakeGeoCaptchaMode {
  SOLVE = 'solve',
  CANCEL = 'cancel',
  FAIL = 'fail',
}

// Same contract as the real lib.js: launch() only queues its argument wrapped
// in { opts } until the captcha script takes over.
const LIB_JS = `
window.geoCaptcha = {
  captchas: [],
  launch: function (e) { this.captchas.push({ opts: e }); },
};
var script = document.createElement('script');
script.src = '${GEOCAPTCHA_API}/captcha-dsfr.js';
script.async = true;
document.head.appendChild(script);
`;

// Like the real captcha script: replaces launch(), then replays the queue
// asynchronously by passing each queued item to launch().
const captchaJs = (mode: FakeGeoCaptchaMode) => `
var launches = 0;
window.geoCaptcha.launch = function (options) {
  launches += 1;
  window.__fakeGeoCaptchaLaunches = launches;
  var token = 'fake-token-' + launches;
  setTimeout(function () {
    ${mode === FakeGeoCaptchaMode.SOLVE ? 'options.submit(token);' : 'options.cancel();'}
  }, 0);
};
setTimeout(function () {
  var queued = window.geoCaptcha.captchas;
  window.geoCaptcha.captchas = [];
  queued.forEach(function (item) { window.geoCaptcha.launch(item); });
}, 50);
`;

export async function installFakeGeoCaptcha({
  page,
  mode,
}: {
  page: Page;
  mode: FakeGeoCaptchaMode;
}): Promise<{ libRequests: () => number }> {
  let libRequests = 0;
  await page.route(`${GEOCAPTCHA_API}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('/lib.js')) {
      libRequests += 1;
      if (mode === FakeGeoCaptchaMode.FAIL) {
        await route.fulfill({ status: 500, body: '' });
        return;
      }
      await route.fulfill({ contentType: 'text/javascript', body: LIB_JS });
      return;
    }
    if (pathname.endsWith('/captcha-dsfr.js')) {
      await route.fulfill({
        contentType: 'text/javascript',
        body: captchaJs(mode),
      });
      return;
    }
    await route.fulfill({ status: 404, body: '' });
  });
  return { libRequests: () => libRequests };
}
