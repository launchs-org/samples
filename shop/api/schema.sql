CREATE TABLE IF NOT EXISTS products (
  id    INTEGER PRIMARY KEY,
  name  TEXT    NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  stock INTEGER NOT NULL CHECK (stock >= 0)
);

CREATE TABLE IF NOT EXISTS orders (
  id           SERIAL PRIMARY KEY,
  email        TEXT        NOT NULL,
  prefecture   INTEGER     NOT NULL,
  shipping_fee INTEGER     NOT NULL,
  total        INTEGER     NOT NULL,
  status       TEXT        NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'confirmed', 'shipped')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
  order_id   INTEGER NOT NULL REFERENCES orders (id),
  product_id INTEGER NOT NULL REFERENCES products (id),
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL,
  PRIMARY KEY (order_id, product_id)
);

INSERT INTO products (id, name, price, stock) VALUES
  (1, 'コーヒー豆 200g', 1400, 50),
  (2, 'マグカップ',      1800, 20),
  (3, 'ドリッパー',      2400, 8),
  (4, 'ペーパーフィルター', 400, 100)
ON CONFLICT (id) DO NOTHING;
