"""Read publication-gated data from a local node using Python's standard library."""

import json
from urllib.request import urlopen


def read(path):
    with urlopen(f"http://127.0.0.1:8787/api/v1/{path}", timeout=5) as response:
        return json.load(response)


if __name__ == "__main__":
    print(json.dumps(read("health"), indent=2))
    print(json.dumps(read("library/contributions?limit=5"), indent=2))
