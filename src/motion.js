import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

const HEADER_OFFSET = 88;
const DESKTOP_QUERY = '(min-width: 901px)';

/**
 * Sets up smooth scrolling, the hero intro, scroll reveals, the verdict-stack
 * steps and anchor navigation. Falls back to native scrolling when the visitor
 * prefers reduced motion.
 */
export function initMotion() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const header = document.getElementById('site-header');
  let lenis = null;

  const updateHeader = () => {
    header?.classList.toggle('is-scrolled', window.scrollY > 14);
  };

  if (!reducedMotion.matches) {
    lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.4,
      syncTouch: false,
    });
    lenis.on('scroll', ScrollTrigger.update);
    lenis.on('scroll', updateHeader);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  window.addEventListener('scroll', updateHeader, { passive: true });
  updateHeader();

  function scrollTo(target, { offset = -HEADER_OFFSET, duration = 1.05 } = {}) {
    if (!target) return;
    // Resolve the destination from real layout, then hand Lenis a number. Passing
    // an element lets Lenis subtract scroll-padding-top and combine the rect with
    // its own (possibly one frame stale) animatedScroll, which double-offsets.
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY + offset);
    if (lenis) {
      lenis.scrollTo(top, { duration });
      return;
    }
    window.scrollTo({
      top,
      behavior: reducedMotion.matches ? 'auto' : 'smooth',
    });
  }

  function scrollToHash(hash, target) {
    if (hash === '#top') {
      if (lenis) lenis.scrollTo(0, { duration: 1.05 });
      else window.scrollTo({ top: 0, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    } else {
      scrollTo(target, { offset: -HEADER_OFFSET, duration: 1.05 });
    }
    if (window.location.hash !== hash) window.history.pushState(null, '', hash);
  }

  // Anchor navigation: keep offsets below the fixed header and update the hash
  // without triggering a native jump that would fight Lenis.
  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const hash = link.getAttribute('href');
    if (!hash || hash === '#') return;

    let id = hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // Keep the raw fragment if it is not valid percent-encoding.
    }
    const target = document.getElementById(id);
    if (!target) return;

    event.preventDefault();
    scrollToHash(hash, target);

    if (link.classList.contains('skip-link')) {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
  });

  // ---------- Hero intro ----------
  const hero = document.querySelector('.hero');
  if (hero && !reducedMotion.matches) {
    gsap
      .timeline({ defaults: { ease: 'power3.out' } })
      .from('[data-hero="kicker"]', { autoAlpha: 0, x: -16, duration: 0.7 }, 0.08)
      .from(
        '[data-hero="line"]',
        { yPercent: 118, duration: 1.04, ease: 'power4.out', stagger: 0.085 },
        0.14,
      )
      .from('[data-hero="lede"]', { autoAlpha: 0, y: 18, duration: 0.85 }, 0.38)
      .from('[data-hero="actions"]', { autoAlpha: 0, y: 18, duration: 0.85 }, 0.48)
      .from('[data-hero="badge"]', { autoAlpha: 0, y: 16, duration: 0.8 }, 0.58)
      .from('[data-hero="stage"]', { autoAlpha: 0, scale: 0.955, duration: 1.15, ease: 'power2.out' }, 0.16);
  }

  // ---------- Scroll reveals ----------
  const revealEls = gsap.utils.toArray('[data-reveal]');
  if (revealEls.length && !reducedMotion.matches) {
    document.documentElement.classList.add('reveal-ready');
    for (const el of revealEls) {
      const delay = Number.parseFloat(el.dataset.revealDelay ?? '0') || 0;
      gsap.to(el, {
        opacity: 1,
        y: 0,
        duration: 0.9,
        delay,
        ease: 'power3.out',
        scrollTrigger: { trigger: el, start: 'top 90%', once: true },
        onComplete: () => {
          // Hand control back to CSS so hover transforms (e.g. roadmap cards)
          // are not overridden by leftover inline styles.
          el.classList.add('is-revealed');
          gsap.set(el, { clearProps: 'opacity,transform' });
        },
      });
    }
  }

  // ---------- How it works: sync the verdict stack with the active step ----------
  const steps = gsap.utils.toArray('.how-step');
  const layers = gsap.utils.toArray('.stack-layer');
  const indexEl = document.getElementById('stack-index');
  const nameEl = document.getElementById('stack-name');
  const stateEl = document.getElementById('stack-state');
  const progressEl = document.getElementById('stack-progress-bar');

  function setActiveStep(index) {
    const step = steps[index];
    if (!step) return;
    steps.forEach((item, i) => item.classList.toggle('is-active', i === index));
    layers.forEach((layer) => layer.classList.toggle('is-active', layer.dataset.layer === String(index)));
    if (indexEl) indexEl.textContent = String(index + 1).padStart(2, '0');
    if (nameEl) nameEl.textContent = step.dataset.stepName ?? '';
    if (stateEl) stateEl.textContent = step.dataset.stepState ?? '';
    if (progressEl) progressEl.style.transform = `scaleX(${(index + 1) / steps.length})`;
  }

  if (steps.length) {
    setActiveStep(0);
    const mm = gsap.matchMedia();
    mm.add(DESKTOP_QUERY, () => {
      const sync = (index) => (self) => {
        if (self.isActive) setActiveStep(index);
      };
      const triggers = steps.map((step, index) =>
        ScrollTrigger.create({
          trigger: step,
          start: 'top 55%',
          end: 'bottom 55%',
          onToggle: sync(index),
          onRefresh: sync(index),
        }),
      );
      return () => triggers.forEach((trigger) => trigger.kill());
    });
  }

  const refresh = () => ScrollTrigger.refresh();

  if (document.fonts?.ready) {
    document.fonts.ready.then(refresh).catch(() => {});
  }
  window.addEventListener('load', refresh, { once: true });

  return { lenis, reducedMotion, scrollTo, scrollToHash, refresh };
}
