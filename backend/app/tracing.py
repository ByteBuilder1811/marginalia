"""Records a local trace for each pipeline step; mirrors to Langfuse when it is configured."""
import time
from contextlib import contextmanager

from . import config, db


@contextmanager
def span(name: str, application_id: str, path=None):
    started = time.perf_counter()
    url, client, handle = None, None, None
    if config.langfuse_configured():
        try:
            from langfuse import get_client
            client = get_client()
            handle = client.start_as_current_observation(name=name, as_type="span")
            handle.__enter__()
            url = client.get_trace_url()
        except Exception:
            client, handle = None, None
    try:
        yield
    finally:
        if handle:
            try:
                handle.__exit__(None, None, None)
                client.flush()
            except Exception:
                pass
        with db.session(path) as con:
            db.insert(con, "traces", application_id=application_id, name=name, url=url,
                      duration_ms=int((time.perf_counter() - started) * 1000), created_at=db.now())
