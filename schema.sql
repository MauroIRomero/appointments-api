CREATE TABLE tenants (
  id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL
);

CREATE TABLE advisors (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  name      text NOT NULL
);

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE appointments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  advisor_id  uuid NOT NULL REFERENCES advisors(id),
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  email       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  status      text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled')),
  CONSTRAINT no_double_booking EXCLUDE USING gist (
    advisor_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status <> 'cancelled'),
  CONSTRAINT valid_range CHECK (ends_at > starts_at)
);

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('admin', 'agent'))
);

CREATE TABLE appointments_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id  uuid NOT NULL REFERENCES appointments(id),
  user_id         uuid NOT NULL REFERENCES users(id),
  type            text NOT NULL,
  date            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE jobs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type          text NOT NULL,
  payload       jsonb NOT NULL,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed')),
  attempts      int NOT NULL DEFAULT 0,
  run_at        timestamptz NOT NULL DEFAULT now(),
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_pending ON jobs (run_at) WHERE status = 'pending';

INSERT INTO tenants (id, name) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Bank A'),
  ('22222222-2222-4222-8222-222222222222', 'Bank B');

INSERT INTO advisors (id, tenant_id, name) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Ana'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'Bruno');

INSERT INTO users (tenant_id, email, role, password_hash) VALUES
  ('11111111-1111-4111-8111-111111111111', 'admin@bank-a.test', 'admin', '5aca2f4d118f7c04c2b6ec3471adcfa2:05cf271fa1c679610bc365a096ada6f4b7481540347d7932f88ad33fd8bd4714a89c2786b10e704222c5adddb0c2df3e28b881f20c081fd1316a8e0cdab39e93'),
  ('11111111-1111-4111-8111-111111111111', 'agent@bank-a.test', 'agent', '5aca2f4d118f7c04c2b6ec3471adcfa2:05cf271fa1c679610bc365a096ada6f4b7481540347d7932f88ad33fd8bd4714a89c2786b10e704222c5adddb0c2df3e28b881f20c081fd1316a8e0cdab39e93'),
  ('22222222-2222-4222-8222-222222222222', 'admin@bank-b.test', 'admin', '5aca2f4d118f7c04c2b6ec3471adcfa2:05cf271fa1c679610bc365a096ada6f4b7481540347d7932f88ad33fd8bd4714a89c2786b10e704222c5adddb0c2df3e28b881f20c081fd1316a8e0cdab39e93');