/** Lightweight checks for receipt total recalculation (run: node receiptTotals.test.mjs) */

const DOT_THOUSANDS_UI = new Set(["IDR", "VND", "PKR", "CLP", "COP"]);

const roundReceiptMoney = (value, currency = "INR") => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const c = String(currency || "INR").toUpperCase();
  if (DOT_THOUSANDS_UI.has(c)) return Math.round(n);
  return Math.round(n * 100) / 100;
};

const sumReceiptItemPrices = (items = []) =>
  (items || []).reduce((sum, it) => {
    const price = parseFloat(it?.price);
    return sum + (Number.isFinite(price) ? price : 0);
  }, 0);

const totalsFromReceiptItems = (items, tax, currency = "INR") => {
  const subtotalNum = roundReceiptMoney(sumReceiptItemPrices(items), currency);
  const taxNum = parseFloat(tax);
  const taxSafe = Number.isFinite(taxNum) ? taxNum : 0;
  const amountNum = roundReceiptMoney(subtotalNum + taxSafe, currency);
  return {
    subtotal: subtotalNum ? String(subtotalNum) : items?.length ? "0" : "",
    amount: String(amountNum),
  };
};

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Case 1: add an extra item → total rises
{
  const scanned = [
    { qty: 1, name: "MIE GACOAN", price: "10455" },
    { qty: 1, name: "SIOMAY", price: "9546" },
  ];
  const tax = "4000";
  const before = totalsFromReceiptItems(scanned, tax, "IDR");
  assert(before.subtotal === "20001", `subtotal before got ${before.subtotal}`);
  assert(before.amount === "24001", `amount before got ${before.amount}`);

  const afterAdd = [...scanned, { qty: 1, name: "Extra drink", price: "5000" }];
  const after = totalsFromReceiptItems(afterAdd, tax, "IDR");
  assert(after.subtotal === "25001", `subtotal after add got ${after.subtotal}`);
  assert(after.amount === "29001", `amount after add got ${after.amount}`);
}

// Case 2: change a line price → total updates
{
  const items = [
    { qty: 1, name: "A", price: "10" },
    { qty: 1, name: "B", price: "5" },
  ];
  const t1 = totalsFromReceiptItems(items, "2", "USD");
  assert(t1.subtotal === "15" && t1.amount === "17", `usd base ${JSON.stringify(t1)}`);
  items[1] = { ...items[1], price: "8.50" };
  const t2 = totalsFromReceiptItems(items, "2", "USD");
  assert(t2.subtotal === "18.5" && t2.amount === "20.5", `usd edit ${JSON.stringify(t2)}`);
}

// Case 3: remove item → total drops
{
  const items = [
    { qty: 1, name: "A", price: "100" },
    { qty: 1, name: "B", price: "40" },
  ];
  const removed = items.filter((_, i) => i !== 1);
  const t = totalsFromReceiptItems(removed, "10", "USD");
  assert(t.subtotal === "100" && t.amount === "110", `remove ${JSON.stringify(t)}`);
}

// Case 4: tax change with same items
{
  const items = [{ qty: 1, name: "A", price: "40" }];
  const t = totalsFromReceiptItems(items, "4", "IDR");
  assert(t.amount === "44", `tax ${JSON.stringify(t)}`);
}

// Case 5: empty price ignored in sum
{
  const items = [
    { qty: 1, name: "A", price: "10" },
    { qty: 1, name: "New", price: "" },
  ];
  const t = totalsFromReceiptItems(items, "0", "USD");
  assert(t.subtotal === "10" && t.amount === "10", `empty price ${JSON.stringify(t)}`);
}

console.log("receiptTotals.test.mjs: all passed");
