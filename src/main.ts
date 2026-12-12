import 'crypto-lab-hidden-bit/experiments/style.css';
import './style.css';
import { overviewPanel } from './ui/overview';
import { keygenPanel } from './ui/keygen';
import { encryptDecryptPanel } from './ui/encrypt-decrypt';
import { roundTripPanel } from './ui/round-trip';
import { signVerifyPanel } from './ui/sign-verify';
import { whatBreaksPanel } from './ui/what-breaks';
import { realWorldPanel } from './ui/real-world';
import { relatedPanel } from './ui/related';
import { rsaChallengePanel } from './student-challenge';
import { readingSectionMarkup } from './reading';

const app = document.getElementById('app');
if (!app) throw new Error('#app mount point missing');

const roundTrip = roundTripPanel();
app.append(
  introHeader(),
  challengeCallout(),
  overviewPanel(),
  keygenPanel(),
  encryptDecryptPanel(roundTrip.show),
  roundTrip.element,
  signVerifyPanel(),
  whatBreaksPanel(),
  realWorldPanel(),
  relatedPanel(),
  rsaChallengePanel(),
);

const reading = document.createElement('section');
reading.id = 'lecture-reading';
reading.className = 'lecture-reading';
reading.setAttribute('aria-labelledby', 'lecture-reading-title');
reading.innerHTML = readingSectionMarkup();
app.after(reading);

const challengeHashes = new Set(['#challenge', '#attack-challenge', '#student-adversary']);
function activateChallengeHash(): void {
  const sharedProgram = location.hash.startsWith('#share=');
  if (!sharedProgram && !challengeHashes.has(location.hash)) return;
  if (!sharedProgram && location.hash !== '#challenge') history.replaceState(null, '', '#challenge');
  requestAnimationFrame(() => document.getElementById('challenge')?.scrollIntoView({ block: 'start' }));
}
activateChallengeHash();
window.addEventListener('hashchange', activateChallengeHash);

function challengeCallout(): HTMLElement {
  const callout = document.createElement('p');
  callout.className = 'challenge-callout';
  callout.innerHTML = '<a href="#challenge">🎯 Challenge — write your own attack in Python and measure it →</a>';
  return callout;
}

function introHeader(): HTMLElement {
  const h = document.createElement('header');
  h.className = 'cl-hero';
  h.innerHTML = `
    <div class="cl-hero-main">
      <h1 class="cl-hero-title">RSA</h1>
      <p class="cl-hero-sub">Public-Key Cryptosystem · multiply-easy / factor-hard trapdoor</p>
      <p class="cl-hero-desc">Generate a key (n, φ, e, d) from real small primes, then encrypt, decrypt,
      and sign step by step. Compare the small-key example with a model estimate for a well-generated 2048-bit modulus.</p>
    </div>
    <aside class="cl-hero-why" aria-label="Why it matters">
      <span class="cl-hero-why-label">WHY IT MATTERS</span>
      <p class="cl-hero-why-text">RSA can encrypt short secrets with a scheme such as RSA-OAEP
      or sign data with a scheme such as RSASSA-PSS. TLS 1.3 uses RSA for signatures
      when an RSA key is selected. Each use needs an appropriate scheme and sound keys.
      Factoring the modulus breaks the key, but breaking it is not known to require
      factoring, and RSA can fail in other ways.</p>
    </aside>`;
  return h;
}
