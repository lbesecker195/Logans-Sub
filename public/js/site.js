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

// Mail-in subscription popup: the visitor picks a tier and how long to pay for, and the total due
// (tier price × length + the one-time Mandatory Initiation fee) is worked out here. Prices match
// the tier cards and the initiation banner on the page.
const ONBOARDING_FEE = 150;
const SUBSCRIBE_TIERS = {
  annual: { name: 'Annual Devotion', price: 1200, max: 3 },
  monthly: { name: 'Monthly Submission', price: 200, max: 12 },
  quarterly: { name: 'Quarterly Couture', price: 900, max: 4 },
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const PERIOD_LABEL = {
  annual: (n) => plural(n, 'year'),
  monthly: (n) => plural(n, 'month'),
  quarterly: (n) => `${plural(n, 'quarter')} (${n * 3} months)`,
};

function updateSubscribeTotal() {
  const modal = document.getElementById('subscribeModal');
  if (!modal) return;
  const checked = modal.querySelector('input[name="subscribeTier"]:checked');
  const tier = checked ? checked.value : '';
  const qty = document.getElementById('subscribeQty');
  const total = document.getElementById('subscribeTotal');
  const subtotal = document.getElementById('subscribeSubtotal');
  const summary = document.getElementById('subscribeSummary');
  const noteTier = document.getElementById('subscribeNoteTier');
  const money = (n) => `$${n.toLocaleString('en-US')}`;

  modal.querySelectorAll('[data-tier-row]').forEach((row) => {
    row.classList.toggle('is-selected', row.dataset.tierRow === tier);
  });

  if (!tier) {
    qty.disabled = true;
    subtotal.textContent = '—';
    total.textContent = '—';
    summary.textContent = 'Choose a tier above';
    noteTier.textContent = 'the tier you chose';
    return;
  }

  // A new tier gets its own lengths (1–12 months, 1–4 quarters or 1–3 years), starting at 1.
  const { name, price, max } = SUBSCRIBE_TIERS[tier];
  if (qty.dataset.tier !== tier) {
    qty.innerHTML = '';
    // "(12 mo)" in the menu itself so "4 quarters" fits on narrow phones; the summary spells it out.
    for (let n = 1; n <= max; n += 1) {
      qty.add(new Option(PERIOD_LABEL[tier](n).replace(' months)', ' mo)'), String(n)));
    }
    qty.dataset.tier = tier;
    qty.value = '1';
  }
  qty.disabled = false;
  const periods = Number(qty.value) || 1;
  const choice = `${name}, ${PERIOD_LABEL[tier](periods)}`;
  subtotal.textContent = money(price * periods);
  total.textContent = money(price * periods + ONBOARDING_FEE);
  summary.textContent = choice;
  noteTier.textContent = `“${choice}”`;
}

// `tier` (annual, monthly or quarterly, from a tier card) selects that tier. Opened without one,
// the popup keeps whatever was chosen last time.
function openSubscribeModal(tier) {
  const radio = tier && document.querySelector(`#subscribeModal input[name="subscribeTier"][value="${tier}"]`);
  if (radio) radio.checked = true;
  updateSubscribeTotal();
  openModal('subscribeModal');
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

  // Every "#subscribe" link (logos, header button, footer link, tier cards) opens the mail-in
  // instructions; a tier card's data-tier selects its tier. Popups never open by themselves on load.
  document.addEventListener('click', (e) => {
    const link = e.target instanceof Element && e.target.closest('a[href="#subscribe"]');
    if (!link) return;
    e.preventDefault();
    openSubscribeModal(link.dataset.tier);
  });
  const subscribeModal = document.getElementById('subscribeModal');
  if (subscribeModal) subscribeModal.addEventListener('change', updateSubscribeTotal);
  updateSubscribeTotal();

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
