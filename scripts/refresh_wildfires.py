#!/usr/bin/env python3
"""Refresh the wildfire snapshot every few minutes without rebuilding every globe feed."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import refresh_globe_layers as layers


if __name__ == "__main__":
    layers.wildfires()
