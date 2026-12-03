import { makeCheckoutSender, submitCheckout } from './checkout-client.mjs';

const $ = id => document.getElementById(id);
const form = $('checkout');
const cart = $('cart');
const submit = $('place-order');
const newOrder = $('new-order');
const details = $('receipt-details');
const request = $('request');
const status = $('status');
const send = makeCheckoutSender();
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
let pending;
let busy = false;

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || submit.disabled) return;
  if (!pending) {
    const data = new FormData(form);
    pending = { key: id(), checkout: { marketId: Number(data.get('marketId')), sku: Number(data.get('sku')), quantity: Number(data.get('quantity')) } };
  }
  busy = true;
  cart.disabled = submit.disabled = newOrder.disabled = true;
  request.hidden = true;
  status.textContent = 'Waiting for order confirmation…';
  const result = await submitCheckout({ ...pending, requestId: id(), send });
  $('request-id').textContent = result.requestId;
  request.hidden = false;
  newOrder.hidden = newOrder.disabled = false;
  if (result.outcome === 'success') {
    status.textContent = 'Order confirmed. Keep this receipt for pickup.';
    $('order-number').textContent = `#${result.body.orderId}`;
    $('total').textContent = dollars.format(result.body.totalCents / 100);
    details.hidden = false;
    submit.textContent = 'Order placed';
  } else {
    status.textContent = result.status === 400 || result.status === 404 || result.status === 409
      ? result.body.error
      : 'We could not confirm the order. Try again to check this same order before placing a new one.';
    submit.textContent = 'Try again';
    submit.disabled = false;
  }
  busy = false;
});

newOrder.addEventListener('click', () => {
  pending = undefined;
  cart.disabled = submit.disabled = false;
  newOrder.hidden = details.hidden = request.hidden = true;
  submit.textContent = 'Place order';
  status.textContent = 'Your order number and total will appear here after checkout.';
  $('sku').focus();
});
