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

CREATE TABLE appointments_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id  uuid NOT NULL REFERENCES appointments(id),
  type            text NOT NULL,
  date            timestamptz NOT NULL DEFAULT now()
);

INSERT INTO tenants (id, name) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Bank A'),
  ('22222222-2222-4222-8222-222222222222', 'Bank B');

INSERT INTO advisors (id, tenant_id, name) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'Ana'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'Bruno');