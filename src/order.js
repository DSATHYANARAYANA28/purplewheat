// Your WhatsApp Business number: country code first, digits only, e.g. '919876543210'.
// While this is empty, the button opens WhatsApp and asks the visitor to pick a contact.
export const WHATSAPP_NUMBER = '';

const MAX = 50;

export function setupOrder() {
  const box = document.querySelector('.order');
  const input = box.querySelector('input');
  const total = box.querySelector('.order__total');
  const [less, more] = box.querySelectorAll('button');
  const links = document.querySelectorAll('[data-whatsapp]');
  const clean = () => Math.min(MAX, Math.max(1, Math.round(Number(input.value)) || 1));

  const update = () => {
    const n = clean();
    total.textContent = `${n * 5} kg in total`;
    less.disabled = n <= 1;
    more.disabled = n >= MAX;
    const text = `Hello Purple Wheat, I would like to order ${n} ${n === 1 ? 'pack' : 'packs'} of Stone Ground Atta (5 kg each).\n\nName:\nDelivery address and PIN code:`;
    links.forEach((a) => { a.href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`; });
  };
  const step = (d) => { input.value = Math.min(MAX, Math.max(1, clean() + d)); update(); };
  less.addEventListener('click', () => step(-1));
  more.addEventListener('click', () => step(1));
  input.addEventListener('input', update);
  input.addEventListener('change', () => { input.value = clean(); update(); });
  update();
  if (!WHATSAPP_NUMBER) console.info('Set WHATSAPP_NUMBER in src/order.js to receive orders.');
}
