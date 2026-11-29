"""Copy the current DASOCO analytics history from Neon into the local DB."""
import os

import psycopg


SOURCE_URL = os.environ["MIGRATION_SOURCE_URL"]
TARGET_URL = os.environ["DATABASE_URL"]


def main():
    with psycopg.connect(SOURCE_URL, connect_timeout=8) as source, psycopg.connect(TARGET_URL, connect_timeout=8) as target:
        target.execute("""CREATE TABLE IF NOT EXISTS analytics_events (
            id BIGSERIAL PRIMARY KEY,
            occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            page_path VARCHAR(240) NOT NULL,
            traffic_source VARCHAR(32) NOT NULL,
            campaign VARCHAR(100) NOT NULL DEFAULT '',
            is_visit BOOLEAN NOT NULL DEFAULT FALSE
        )""")
        rows = source.execute("SELECT id,occurred_at,page_path,traffic_source,campaign,is_visit FROM analytics_events ORDER BY id").fetchall()
        with target.cursor() as cursor:
            cursor.executemany("""INSERT INTO analytics_events
                (id,occurred_at,page_path,traffic_source,campaign,is_visit)
                VALUES (%s,%s,%s,%s,%s,%s)
                ON CONFLICT (id) DO UPDATE SET occurred_at=EXCLUDED.occurred_at,
                page_path=EXCLUDED.page_path,traffic_source=EXCLUDED.traffic_source,
                campaign=EXCLUDED.campaign,is_visit=EXCLUDED.is_visit""", rows)
        target.execute("""SELECT setval(pg_get_serial_sequence('analytics_events','id'),
            GREATEST(COALESCE(MAX(id),1),1), COALESCE(MAX(id),0)>0) FROM analytics_events""")
        target_count = target.execute("SELECT count(*) FROM analytics_events").fetchone()[0]
        if target_count != len(rows):
            raise RuntimeError(f"Verification failed: source={len(rows)}, target={target_count}")
    print("DASOCO analytics rows copied and verified:", len(rows))


if __name__ == "__main__":
    main()
