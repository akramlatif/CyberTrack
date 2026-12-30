import httpx, json
from reporter import enqueue, open_queue, sync
import pytest


def test_reconnect(tmp_path):
    file = tmp_path / "outbox.sqlite"
    db = open_queue(file)
    op = enqueue(db, {"title": "Sample"})
    seen = set()

    def server(req):
        uid = json.loads(req.content)["operation"]
        if uid not in seen:
            seen.add(uid)
            raise httpx.ReadTimeout("lost reply")
        return httpx.Response(200, json={"incident": "example", "result": "Created"})

    with httpx.Client(
        base_url="http://test", transport=httpx.MockTransport(server)
    ) as client:
        with pytest.raises(httpx.ReadTimeout):
            sync(db, client)
        db.close()
        db = open_queue(file)
        sync(db, client)
        sync(db, client)
        assert seen == {op}
        assert db.execute("SELECT state FROM sync_queue").fetchone()[0] == "Created"
        assert db.execute("SELECT count(*) FROM sync_history").fetchone()[0] == 2
        db.close()
