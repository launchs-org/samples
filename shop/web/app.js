// API は同じ公開 URL の /api にルートで振り分ける (CORS の設定が要らない)
const form = document.querySelector("#order");
const tbody = document.querySelector("#products");
const message = document.querySelector("#message");

function cell(content) {
  const td = document.createElement("td");
  td.append(content);
  return td;
}

async function loadProducts() {
  const response = await fetch("/api/products");
  if (!response.ok) throw new Error("商品を読み込めません");

  tbody.replaceChildren(
    ...(await response.json()).map((product) => {
      const input = document.createElement("input");
      Object.assign(input, { type: "number", min: 0, max: Math.min(product.stock, 99), value: 0 });
      input.dataset.productId = product.id;

      const tr = document.createElement("tr");
      tr.append(cell(product.name), cell(`${product.price}円`), cell(String(product.stock)), cell(input));
      return tr;
    }),
  );
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const items = [...tbody.querySelectorAll("input")]
    .map((input) => ({ productId: Number(input.dataset.productId), quantity: Number(input.value) }))
    .filter((item) => item.quantity > 0);

  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: form.email.value,
        prefecture: Number(form.prefecture.value),
        items,
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    message.textContent = `注文番号 ${result.orderId} を受け付けました。合計 ${result.total}円`;
    await loadProducts();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

loadProducts().catch((error) => (message.textContent = error.message));
