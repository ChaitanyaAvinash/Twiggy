/** Single source of truth for the database. Idempotent, applied on first use. */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS restaurants (
  id text PRIMARY KEY, name text NOT NULL, city text NOT NULL, cuisine text NOT NULL,
  description text NOT NULL, lat double precision NOT NULL, lng double precision NOT NULL,
  rating double precision NOT NULL, open_hours text NOT NULL, is_open boolean NOT NULL,
  price_band integer NOT NULL
);
CREATE INDEX IF NOT EXISTS restaurants_city ON restaurants(city);

CREATE TABLE IF NOT EXISTS dishes (
  id text PRIMARY KEY, restaurant_id text NOT NULL REFERENCES restaurants(id),
  name text NOT NULL, veg_type text NOT NULL CHECK (veg_type IN ('veg','egg','nonveg')),
  jain_friendly boolean NOT NULL, spice_level integer NOT NULL, allergens jsonb NOT NULL,
  price integer NOT NULL CHECK (price > 0), prep_minutes integer NOT NULL, rating double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS dishes_restaurant ON dishes(restaurant_id);

CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY, email text UNIQUE, password_hash text, name text NOT NULL,
  city text NOT NULL, address text NOT NULL, lat double precision NOT NULL, lng double precision NOT NULL,
  diet text NOT NULL CHECK (diet IN ('veg','eggetarian','nonveg','jain')),
  allergens jsonb NOT NULL DEFAULT '[]', budget integer,
  is_eval boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);

-- Only SHA-256 hashes of tokens are stored.
CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash text PRIMARY KEY, id text UNIQUE NOT NULL,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('session','mcp','genie')), label text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_tokens_user ON auth_tokens(user_id);

CREATE TABLE IF NOT EXISTS carts (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text REFERENCES restaurants(id),
  avoid_allergens jsonb NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS cart_items (
  user_id text NOT NULL REFERENCES carts(user_id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (user_id, dish_id)
);

CREATE TABLE IF NOT EXISTS confirmations (
  id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_hash text NOT NULL, total integer NOT NULL, stage integer NOT NULL CHECK (stage IN (1,2)),
  reasons jsonb NOT NULL DEFAULT '[]', order_id text,
  created_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE INDEX IF NOT EXISTS confirmations_user ON confirmations(user_id);

CREATE TABLE IF NOT EXISTS orders (
  id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants(id),
  confirmation_id text NOT NULL UNIQUE REFERENCES confirmations(id),
  total integer NOT NULL, address text NOT NULL, eta_minutes integer NOT NULL,
  status text NOT NULL CHECK (status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
  placed_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id, placed_at DESC);
CREATE TABLE IF NOT EXISTS order_items (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id), name text NOT NULL,
  quantity integer NOT NULL, unit_price integer NOT NULL, PRIMARY KEY (order_id, dish_id)
);
CREATE TABLE IF NOT EXISTS order_events (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status text NOT NULL, at timestamptz NOT NULL, PRIMARY KEY (order_id, status)
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key text PRIMARY KEY, window_start timestamptz NOT NULL, count integer NOT NULL
);

-- Supabase serves the public schema over its own web API. Row security with no policies shuts
-- that door; the app connects as the owner of the tables, which row security does not restrict.
ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE dishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
`;
