# File: backend/check_db.py
"""
Quick health check for the VotePay database setup.

    python check_db.py            -> shows which database you're connected to and what's missing
    python check_db.py --migrate  -> also runs migrations/001..003 on THAT database (safe to re-run)

Run it from the backend folder with your venv active.
"""
import asyncio
import inspect
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

import asyncpg

from app import database
from app.config import get_settings


async def main() -> None:
    url = get_settings().database_url
    u = urlparse(url)
    print(f"Database host : {u.hostname}")
    print(f"Port          : {u.port}  ({'Transaction pooler' if u.port == 6543 else 'Session pooler / direct'})")
    print(f"User          : {u.username}")

    src = inspect.getsource(database)
    has_fix = re.search(r"statement_cache_size\s*=\s*0", src) is not None
    print(f"database.py has statement_cache_size=0 : {'YES' if has_fix else 'NO  <-- replace app/database.py'}")
    print(f"database.py path being used            : {database.__file__}")

    conn = await asyncpg.connect(url, statement_cache_size=0, ssl="require", timeout=30)
    try:
        if "--migrate" in sys.argv:
            for f in sorted(Path(__file__).parent.joinpath("migrations").glob("0*.sql")):
                print(f"Running {f.name} ...", end=" ")
                await conn.execute(f.read_text())
                print("ok")

        checks = {
            "campaign_admins table (001)": "SELECT 1 FROM information_schema.tables WHERE table_name='campaign_admins'",
            "campaigns.campaign_type (002)": "SELECT 1 FROM information_schema.columns WHERE table_name='campaigns' AND column_name='campaign_type'",
            "awards table (002)": "SELECT 1 FROM information_schema.tables WHERE table_name='awards'",
            "campaign_admins.status (003)": "SELECT 1 FROM information_schema.columns WHERE table_name='campaign_admins' AND column_name='status'",
            "campaign_activity table (003)": "SELECT 1 FROM information_schema.tables WHERE table_name='campaign_activity'",
        }
        missing = False
        for label, q in checks.items():
            ok = await conn.fetchval(q) is not None
            missing |= not ok
            print(f"  {'OK     ' if ok else 'MISSING'}  {label}")
        if missing:
            print("\nSome tables/columns are missing. Run:  python check_db.py --migrate")
        else:
            print("\nDatabase is up to date.")
    finally:
        await conn.close()


asyncio.run(main())