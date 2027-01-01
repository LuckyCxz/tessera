"""Fills a fresh Tessera database with a typical desktop. Used only by bench/memory.ps1."""
import json, sqlite3, sys

def widget(i, kind, x, y, w, h, **config):
    return dict(id=f"w{i}", kind=kind, monitor="", x=x, y=y, w=w, h=h, z=i, locked=False, opacity=1.0, refresh=2, config=config)

values = {
    "settings": {
        "onboarded": True, "terms_accepted": 1, "updates": {"auto_check": False},
        "modules": {"widgets": True, "wallpaper": True, "dock": True},
    },
    "widgets": [
        widget(1, "clock", 60, 60, 420, 170, variant="large", bare=True),
        widget(2, "calendar", 60, 260, 300, 310),
        widget(3, "tasks", 380, 260, 300, 300),
        widget(4, "system", 700, 60, 300, 190),
    ],
    "wallpaper": {"monitors": {"": {"source": {"type": "scene", "scene": "drift", "speed": 0.6, "colors": ["#0b0e1a", "#1c2547", "#9db2ff", "#f2b8a0"]}, "playlist": None}}},
}
# "nodock", "nowidgets" or "nowallpaper" leaves that part out, to see what it costs.
mode = sys.argv[2] if len(sys.argv) > 2 else ""
if mode.startswith("no"):
    values["settings"]["modules"][{"nodock": "dock", "nowidgets": "widgets", "nowallpaper": "wallpaper"}[mode]] = False
db = sqlite3.connect(sys.argv[1])
for k, v in values.items():
    db.execute("INSERT INTO kv VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (k, json.dumps(v)))
db.commit()
print("seeded", list(values))
