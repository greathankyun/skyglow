"""predict.py 離線測試：python3 -m unittest discover -s phase0/tests"""
import importlib.util, json, sys, tempfile, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from fake_api import fake_get  # noqa: E402


def load(out):
    sys.argv = ["predict.py", str(out), str(Path(out) / "archive")]
    spec = importlib.util.spec_from_file_location("predict", HERE.parent / "predict.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    m.get = fake_get
    m.time.sleep = lambda s: None
    return m


class ScoreTests(unittest.TestCase):
    def setUp(self):
        self.m = load(tempfile.mkdtemp())

    def test_score_range_and_monotonic_path_cloud(self):
        clear = self.m.score(40, 20, 10, 0, 0.15, 70, False, "sunset", False, False)[0]
        blocked = self.m.score(40, 20, 10, 90, 0.15, 70, False, "sunset", False, False)[0]
        self.assertTrue(0 <= blocked < clear <= 100)

    def test_sea_score(self):
        self.assertGreater(self.m.sea_score(90, 90, 10, 5, 80, False), 80)
        self.assertEqual(self.m.sea_score(20, 10, 0, 0, 70, False), 0)
        self.assertEqual(self.m.sea_score(95, 95, 0, 0, 99, False), 0)
        self.assertEqual(self.m.sea_score(95, 95, 0, 0, 80, True), 0)

    def test_interpolation(self):
        times = ["2026-12-04T06:00", "2026-12-04T07:00"]
        self.assertAlmostEqual(self.m.at([10, 20], times, "2026-12-04T06:30"), 15)
        self.assertIsNone(self.m.at([10, 20], times, "2026-12-05T06:30"))

    def test_snap_grid(self):
        self.assertEqual(self.m.snap(25.13, 121.40), (25.25, 121.5))


class RunTests(unittest.TestCase):
    def test_full_run_offline(self):
        out = Path(tempfile.mkdtemp())
        m = load(out)
        d = m.run()
        spots = json.loads((HERE.parent / "spots.json").read_text(encoding="utf-8"))
        self.assertEqual(len(d["spots"]), len(spots))
        self.assertEqual(d["model_version"], m.MODEL_VERSION)
        for sp in d["spots"]:
            self.assertFalse(sp.get("stale"))
            self.assertTrue(sp["forecasts"], sp["id"])
            self.assertTrue(sp["nights"], sp["id"])
            for f in sp["forecasts"]:
                self.assertTrue(0 <= f["score"] <= 100)
                self.assertEqual(f["members"], 51)
                self.assertIn(f["event"], sp["events"])
        self.assertTrue((out / "data.json").exists())


if __name__ == "__main__":
    unittest.main()
