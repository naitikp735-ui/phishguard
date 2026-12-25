export const SAMPLES = [
  {
    id: 'safe',
    label: 'Safe',
    url: 'https://example.com/welcome',
    short: 'example.com/welcome',
    intent: 'A reserved example domain over HTTPS.',
  },
  {
    id: 'suspicious',
    label: 'Suspicious',
    url: 'http://example.com:8080/login/verify-account?id=4821',
    short: 'example.com:8080/login/…',
    intent: 'Plain HTTP, a non-standard port and login wording.',
  },
  {
    id: 'phishing',
    label: 'Phishing',
    url: 'http://paypal-secure-login.example-account.xyz/verify/account?session=839201',
    short: 'paypal-secure-login.example-account.xyz/…',
    intent: 'A brand name stitched onto a watch-listed TLD.',
  },
];

export const SAMPLE_URLS = Object.fromEntries(SAMPLES.map((sample) => [sample.id, sample.url]));
