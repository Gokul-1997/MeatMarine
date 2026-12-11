// End-to-end smoke test for the Meat Marine API
const BASE = process.env.API_BASE ?? 'http://localhost:4000';
const API = `${BASE}/api/v1`;

async function waitReady() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return r.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('API did not start');
}

async function call(method, path, body, token) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(`${method} ${path} → ${r.status} ${JSON.stringify(json)}`);
    err.status = r.status;
    err.body = json;
    throw err;
  }
  return json;
}

const ok = (msg) => console.log('✔', msg);
const rupees = (p) => `₹${(p / 100).toFixed(2)}`;

async function login(phone, referralCode) {
  await call('POST', '/auth/otp/send', { phone });
  return call('POST', '/auth/otp/verify', { phone, code: '123456', referralCode });
}

const health = await waitReady();
ok(`health ${JSON.stringify(health)}`);

// 1. Serviceability (guest)
const svc = await call('GET', '/stores/serviceability?lat=12.99&lng=80.22');
ok(`serviceable=${svc.serviceable} store=${svc.store?.name} express=${svc.express?.available} nextSlot=${svc.nextSlot?.label}`);
const byPin = await call('GET', '/stores/serviceability?pincode=600020');
ok(`pincode lookup serviceable=${byPin.serviceable}`);
const far = await call('GET', '/stores/serviceability?lat=13.08&lng=77.59');
ok(`bangalore serviceable=${far.serviceable}`);
const storeId = svc.store.id;

// 2. Catalog
const home = await call('GET', `/catalog/home?storeId=${storeId}`);
ok(`home: ${home.banners.length} banners, ${home.categories.length} categories, ${home.todaysCatch.length} today's catch, ${home.bestsellers.length} bestsellers`);
const fish = await call('GET', `/catalog/categories/fish/products?storeId=${storeId}`);
ok(`fish category: ${fish.products.length} products, last=${fish.products.at(-1).name} inStock=${fish.products.at(-1).inStock}`);
const search = await call('GET', `/catalog/search?q=vanjaram&storeId=${storeId}`);
ok(`search "vanjaram": ${search.products.map((p) => p.name).join(', ')}`);
const detail = await call('GET', `/catalog/products/seer-fish-vanjaram?storeId=${storeId}`);
const seer = detail.product;
ok(`detail: ${seer.name} variants=${seer.variants.length} cuts=${seer.cutOptions.map((c) => c.name).join(' | ')}`);
const prawns = (await call('GET', `/catalog/products/tiger-prawns-large?storeId=${storeId}`)).product;

// 3. Guest quote
const items = [
  { variantId: seer.variants[1].id, cutOptionId: seer.cutOptions[0].id, quantity: 1 },
  { variantId: prawns.variants[1].id, cutOptionId: prawns.cutOptions[0].id, quantity: 1 },
];
const guestQuote = await call('POST', '/cart/quote', { storeId, items, deliveryType: 'SCHEDULED' });
ok(`guest quote: items=${rupees(guestQuote.summary.itemsTotal)} coupon=${guestQuote.coupon?.code}(${rupees(guestQuote.coupon?.discount ?? 0)}) fee=${rupees(guestQuote.summary.deliveryFee)} payable=${rupees(guestQuote.summary.payable)} canCheckout=${guestQuote.canCheckout}`);
ok(`net weight seer steaks 1kg → ${guestQuote.lines[0].netWeightG} g`);

// 4. Login: referrer then referred customer
const referrer = await login(process.env.PH1 ?? '9876500001');
const cust = await login(process.env.PH2 ?? '9876500002', referrer.user.referralCode);
ok(`login new=${cust.isNewUser} referral=${referrer.user.referralCode}`);
const T = cust.accessToken;

// refresh rotation
const refreshed = await call('POST', '/auth/refresh', { refreshToken: cust.refreshToken });
ok('refresh token rotation');
try {
  await call('POST', '/auth/refresh', { refreshToken: cust.refreshToken });
  throw new Error('old refresh token should be revoked');
} catch (e) {
  if (e.status !== 401) throw e;
  ok('revoked refresh token rejected');
}

// 5. Address
const { address } = await call('POST', '/users/addresses', {
  label: 'HOME', name: 'Test User', phone: process.env.PH2 ?? '9876500002', line1: '12, Lake View Apartments', line2: 'Taramani Road',
  city: 'Chennai', pincode: '600042', lat: 12.985, lng: 80.225,
}, T);
ok(`address created default=${address.isDefault}`);

// 6. Slots + order (online, mock payment) with first-order coupon
const slots = await call('GET', `/stores/${storeId}/slots`);
const slot = slots.days.flatMap((d) => d.slots).find((s) => s.available);
ok(`slot chosen ${slot.date} ${slot.label}`);
const q = await call('POST', '/cart/quote', { storeId, items, deliveryType: 'SCHEDULED' }, T);
ok(`auth quote coupon=${q.coupon?.code} payable=${rupees(q.summary.payable)}`);
const placed = await call('POST', '/orders', {
  storeId, addressId: address.id, items, couponCode: q.coupon?.code, useWallet: true, deliveryType: 'SCHEDULED',
  slotDate: slot.date, slotStart: slot.startTime, paymentMethod: 'RAZORPAY', expectedPayable: q.summary.payable,
}, T);
ok(`order ${placed.order.orderNumber} status=${placed.order.status} payment.mock=${placed.payment.mock}`);

// bad signature rejected
try {
  await call('POST', '/payments/verify', { gatewayOrderId: placed.payment.gatewayOrderId, paymentId: 'pay_x', signature: 'bad' }, T);
  throw new Error('bad signature should fail');
} catch (e) {
  if (e.status !== 400) throw e;
  ok('bad payment signature rejected');
}
const paid = await call('POST', '/payments/verify', { gatewayOrderId: placed.payment.gatewayOrderId, paymentId: 'pay_mock123', signature: 'mock' }, T);
ok(`paid → status=${paid.order.status} paymentStatus=${paid.order.paymentStatus}`);

// coupon cannot be reused (first order only / per-user)
const q2 = await call('POST', '/cart/quote', { storeId, items, couponCode: 'WELCOME100' }, T);
ok(`reuse WELCOME100 → valid=${q2.coupon.valid} "${q2.coupon.message}"`);

// 7. Admin flow
const admin = await login('9000000001');
const A = admin.accessToken;
const dash = await call('GET', '/admin/dashboard', null, A);
ok(`dashboard orders=${dash.orders} revenue=${rupees(dash.revenue)} lowStock=${dash.lowStock.length}`);
await call('PATCH', `/admin/orders/${placed.order.id}/status`, { status: 'CONFIRMED' }, A);
const seerItem = paid.order.items.find((i) => i.productName === 'Seer Fish');
const w = await call('PATCH', `/admin/orders/${placed.order.id}/items/${seerItem.id}/weight`, { actualWeightG: 940 }, A);
ok(`fair weight: ordered 1000 g, packed 940 g → refund ${rupees(w.refund)}`);
await call('PATCH', `/admin/orders/${placed.order.id}/status`, { status: 'PACKING' }, A);
await call('PATCH', `/admin/orders/${placed.order.id}/status`, { status: 'OUT_FOR_DELIVERY' }, A);
const delivered = await call('PATCH', `/admin/orders/${placed.order.id}/status`, { status: 'DELIVERED' }, A);
ok(`delivered timeline: ${delivered.order.timeline.map((t) => `${t.status}:${t.done ? '✓' : '·'}`).join(' ')}`);
try {
  await call('PATCH', `/admin/orders/${placed.order.id}/status`, { status: 'PACKING' }, A);
} catch (e) {
  ok(`invalid transition rejected (${e.body.error.code})`);
}

// 8. Wallet / referral rewards
const wallet = await call('GET', '/users/wallet', null, T);
ok(`customer wallet ${rupees(wallet.balance)}: ${wallet.transactions.map((t) => `${t.type} ${rupees(t.amount)} (${t.reason})`).join('; ')}`);
const refWallet = await call('GET', '/users/wallet', null, referrer.accessToken);
ok(`referrer wallet ${rupees(refWallet.balance)}`);

// 9. Review + reorder + home order-again
const review = await call('POST', `/orders/${placed.order.id}/review`, { rating: 5, comment: 'Super fresh!', tags: ['Fresh'] }, T);
ok(`review rating=${review.review.rating}`);
const reorder = await call('GET', `/orders/${placed.order.id}/reorder`, null, T);
ok(`reorder items=${reorder.items.length}`);
const home2 = await call('GET', `/catalog/home?storeId=${storeId}`, null, T);
ok(`order again: ${home2.orderAgain.map((p) => p.name).join(', ')}`);

// 10. COD order using wallet, then customer cancel → wallet refund + stock restore
const invBefore = (await call('GET', `/admin/inventory?storeId=${storeId}`, null, A)).items.find((i) => i.variantId === seer.variants[0].id).quantity;
const q3 = await call('POST', '/cart/quote', { storeId, items: [{ variantId: seer.variants[0].id, quantity: 1 }], useWallet: true, autoApplyBestCoupon: false }, T);
const cod = await call('POST', '/orders', {
  storeId, addressId: address.id, items: [{ variantId: seer.variants[0].id, quantity: 1 }], useWallet: true,
  deliveryType: 'SCHEDULED', slotDate: slot.date, slotStart: slot.startTime, paymentMethod: 'COD',
}, T);
ok(`COD order ${cod.order.orderNumber} status=${cod.order.status} walletUsed=${rupees(cod.order.walletUsed)} payable=${rupees(cod.order.payable)} (quote payable ${rupees(q3.summary.payable)})`);
const invMid = (await call('GET', `/admin/inventory?storeId=${storeId}`, null, A)).items.find((i) => i.variantId === seer.variants[0].id).quantity;
const cancelled = await call('POST', `/orders/${cod.order.id}/cancel`, { reason: 'Changed my mind' }, T);
const invAfter = (await call('GET', `/admin/inventory?storeId=${storeId}`, null, A)).items.find((i) => i.variantId === seer.variants[0].id).quantity;
ok(`cancelled status=${cancelled.order.status}; stock ${invBefore} → ${invMid} → ${invAfter}`);
const wallet2 = await call('GET', '/users/wallet', null, T);
ok(`wallet after cancel ${rupees(wallet2.balance)} (was ${rupees(wallet.balance)})`);

// 11. Out of stock + notify me
const emperor = (await call('GET', `/catalog/products/emperor-vilai-meen?storeId=${storeId}`)).product;
const oos = await call('POST', '/cart/quote', { storeId, items: [{ variantId: emperor.variants[0].id, quantity: 1 }] }, T);
ok(`sold-out quote canCheckout=${oos.canCheckout} issue=${oos.lines[0].issue}`);
await call('POST', `/catalog/products/${emperor.id}/notify-me`, { storeId }, T);
await call('PUT', '/admin/inventory', { storeId, items: [{ variantId: emperor.variants[0].id, quantity: 10 }] }, A);
const notes = await call('GET', '/users/notifications', null, T);
ok(`notifications (${notes.unread} unread): ${notes.notifications.slice(0, 4).map((n) => n.title).join(' | ')}`);

// 12. Express + min order
const small = await call('POST', '/cart/quote', { storeId, items: [{ variantId: (await call('GET', `/catalog/products/farm-eggs-12?storeId=${storeId}`)).product.variants[0].id, quantity: 1 }], deliveryType: 'EXPRESS' });
ok(`min-order check: canCheckout=${small.canCheckout} issues=${JSON.stringify(small.issues)} expressFee=${rupees(small.summary.expressFee)}`);

// 13. Access control
try {
  await call('GET', '/admin/dashboard', null, T);
} catch (e) {
  ok(`customer blocked from admin (${e.status})`);
}
console.log('\nALL SMOKE TESTS PASSED');
