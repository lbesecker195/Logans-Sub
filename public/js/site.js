// Interactive Loyalty Milestone Tab Switcher
window.selectMilestone = function(tabKey) {
  const tabKeys = ['quarterly', '1yr', '5yr', '10yr'];

  tabKeys.forEach((key) => {
    const btn = document.getElementById(`tab-btn-${key}`);
    const panel = document.getElementById(`panel-${key}`);
    const isSelected = key === tabKey;

    if (btn) {
      if (isSelected) {
        btn.classList.remove('bg-[#FAF8F5]', 'text-[#1C1715]', 'border-sand');
        btn.classList.add('bg-[#1C1715]', 'text-[#FAF8F5]', 'border-[#1C1715]', 'active');
        btn.setAttribute('aria-selected', 'true');
      } else {
        btn.classList.remove('bg-[#1C1715]', 'text-[#FAF8F5]', 'border-[#1C1715]', 'active');
        btn.classList.add('bg-[#FAF8F5]', 'text-[#1C1715]', 'border-sand');
        btn.setAttribute('aria-selected', 'false');
      }

      const accentSpan = btn.querySelector('span span');
      if (accentSpan) {
        accentSpan.className = isSelected
          ? 'text-[#C93B54] font-semibold'
          : 'text-[#721827] font-semibold';
      }
    }

    if (panel) {
      if (isSelected) {
        panel.classList.add('active');
      } else {
        panel.classList.remove('active');
      }
    }
  });
};

// Opens a milestone (its tab, or its accordion on phones) and scrolls to the top of it
window.showMilestone = function(tabKey) {
  const tab = document.getElementById(`tab-btn-${tabKey}`);
  const panel = document.getElementById(`panel-${tabKey}`);
  if (!tab || !panel) return;

  window.selectMilestone(tabKey);
  panel.classList.add('is-open');
  const toggle = panel.querySelector('.acc-toggle');
  if (toggle.hasAttribute('aria-expanded')) toggle.setAttribute('aria-expanded', 'true');

  // The tab bar is hidden on phones, where the accordion header takes its place
  const hasTabs = tab.offsetParent !== null;
  (hasTabs ? tab : toggle).focus({ preventScroll: true });
  (hasTabs ? tab.parentElement : toggle).scrollIntoView({ block: 'start' });
};

// A milestone's own address, such as /#milestone-1yr, opens it too
window.addEventListener('load', () => {
  if (location.hash.startsWith('#milestone-')) window.showMilestone(location.hash.replace('#milestone-', ''));
});

// Modal Open & Close Helpers
function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => {
    modal.classList.add('open');
  });
}

function openLookbookModal() {
  openModal('lookbookModal');
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  setTimeout(() => {
    if (!modal.classList.contains('open')) {
      modal.classList.add('hidden');
    }
  }, 350);
}

// Hero freeze-frame: plays when the photo first appears and each time the mouse moves onto it. It is
// never restarted partway, which also keeps quick mouse movements from strobing the flash.
function setUpFreezeFrame() {
  const frame = document.getElementById('heroFrame');
  if (!frame || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const photo = frame.querySelector('img');

  const playFreezeFrame = () => frame.classList.add('snapping');
  // The viewfinder is the last part to finish.
  document.getElementById('heroViewfinder').addEventListener('animationend', () => {
    frame.classList.remove('snapping');
  });

  // Mouse only: on a phone a tap goes straight to checkout.
  frame.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') playFreezeFrame();
  });
  // On arrival, play once the photo is on screen: at once on a computer, after a short scroll on a
  // phone, where it sits below the headline.
  const arrival = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    arrival.disconnect();
    playFreezeFrame();
  }, { threshold: 0.4 });
  if (photo.complete) arrival.observe(frame);
  else photo.addEventListener('load', () => arrival.observe(frame), { once: true });
}

// Toast Notification Helper
let toastTimeout;
function showToast(message) {
  const toast = document.getElementById('toastBanner');
  const toastMsg = document.getElementById('toastMessage');
  toastMsg.textContent = message;
  toast.classList.remove('hidden');
  requestAnimationFrame(() => {
    toast.classList.add('visible');
  });
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => {
      if (!toast.classList.contains('visible')) {
        toast.classList.add('hidden');
      }
    }, 450);
  }, 4200);
}

document.addEventListener('DOMContentLoaded', () => {
  // Strictly ensure the modals remain hidden on initial page load
  document.querySelectorAll('.modal-backdrop').forEach((modal) => {
    modal.classList.remove('open');
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
  });

  // Phone accordions (under 768px): tapping an .acc-toggle opens or closes its .acc-item. On tablets
  // and desktops everything is always shown, so the toggles are taken out of the keyboard order and
  // do nothing.
  const phone = window.matchMedia('(max-width: 767px)');
  const syncAccordions = () => {
    document.querySelectorAll('.acc-toggle').forEach((toggle) => {
      if (phone.matches) {
        toggle.setAttribute('role', 'button');
        toggle.setAttribute('aria-expanded', String(toggle.closest('.acc-item').classList.contains('is-open')));
        toggle.removeAttribute('tabindex');
      } else {
        toggle.removeAttribute('role');
        toggle.removeAttribute('aria-expanded');
        toggle.setAttribute('tabindex', '-1');
      }
    });
  };
  document.addEventListener('click', (e) => {
    const toggle = e.target instanceof Element && e.target.closest('.acc-toggle');
    if (!toggle) return;
    e.preventDefault();
    if (!phone.matches) return;
    const item = toggle.closest('.acc-item');
    item.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(item.classList.contains('is-open')));
  });
  phone.addEventListener('change', syncAccordions);
  syncAccordions();

  // Escape closes whichever popup is open.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.modal-backdrop.open').forEach((modal) => closeModal(modal.id));
  });

  // Back from checkout, or Stripe could not be opened (see /checkout/:plan and /manage in server.js).
  const checkoutMessage = {
    success: 'Thank you! Your subscription has started.',
    unavailable: 'Checkout is unavailable right now, and you have not been charged. Please try again soon.',
    busy: 'Too many checkouts opened. Please wait a few minutes and try again.',
    'manage-unavailable':
      'Managing your subscription is unavailable right now. Please try again soon, or email us from the link at the bottom of the page.',
  }[new URLSearchParams(location.search).get('checkout')];
  if (checkoutMessage) showToast(checkoutMessage);

  setUpFreezeFrame();

  // Initialize default milestone tab
  window.selectMilestone('quarterly');

  // Mobile Menu Toggle
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const mobileMenu = document.getElementById('mobileMenu');
  if (mobileMenuBtn && mobileMenu) {
    mobileMenuBtn.addEventListener('click', (e) => {
      e.preventDefault();
      mobileMenu.classList.toggle('hidden');
    });
    document.querySelectorAll('.mobile-nav-link').forEach((link) => {
      link.addEventListener('click', () => mobileMenu.classList.add('hidden'));
    });
  }

  // Close modals on backdrop click
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        closeModal(backdrop.id);
      }
    });
  });

  const value = (id) => document.getElementById(id).value.trim();

  // Lookbook Form Submission (email + photo, sent as a multipart upload)
  onLeadSubmit('lookbookForm', async (form) => {
    const photo = document.getElementById('lookbookFile').files[0];
    if (photo && photo.size > 15 * 1024 * 1024) {
      throw new Error('Photo must be 15 MB or smaller.');
    }
    await postLead('lookbook', form, {
      email: value('lookbookEmail'),
      ageConfirmed: document.getElementById('lookbookAge').checked,
      photo,
    });
    closeModal('lookbookModal');
    showToast('Lookbook photo submitted! Custom panty selection for next month is now unlocked.');
    form.reset();
  });

  // Sub a Friend Referral Form Submission
  onLeadSubmit('referralForm', async (form) => {
    const email = value('friendEmail');
    const phone = value('friendPhone');
    await postLead('referral', form, { email, phone });

    const feedback = document.getElementById('referralFeedback');
    feedback.textContent = `Private invitation sent to ${email} (${phone}). Once your friend purchases an eligible subscription package, you each receive one free bonus gift from her new Dom and the opportunity to submit pictures to Logan.`;
    feedback.classList.remove('hidden');
    showToast(`Invitation sent to ${email}!`);
    form.reset();
  });
});

// Sends a form's fields to the server: JSON normally, multipart when a photo is attached.
async function postLead(formType, form, fields) {
  const honeypot = form.querySelector('input[name="website"]');
  const payload = { ...fields, website: honeypot ? honeypot.value : '' };
  const request = { method: 'POST' };

  if (payload.photo instanceof File) {
    const body = new FormData();
    for (const [key, val] of Object.entries(payload)) {
      if (key !== 'photo') body.append(key, String(val));
    }
    body.append('photo', payload.photo);
    request.body = body;
  } else {
    request.headers = { 'Content-Type': 'application/json' };
    request.body = JSON.stringify(payload);
  }

  const res = await fetch(`/api/leads/${formType}`, request);
  let data = {};
  try {
    data = await res.json();
  } catch (_) {
    // non-JSON error page
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
}

// Wires a form's submit event to an async handler, blocking double submits
// and surfacing server errors in the toast.
function onLeadSubmit(formId, handler) {
  const form = document.getElementById(formId);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.dataset.busy) return;
    form.dataset.busy = '1';
    form.setAttribute('aria-busy', 'true');
    try {
      await handler(form);
    } catch (err) {
      showToast(err.message);
    } finally {
      delete form.dataset.busy;
      form.removeAttribute('aria-busy');
    }
  });
}
