"use client";

import { useEffect } from "react";
import { applyAppearance, readAppearance } from "../src/appearance";

export function RestoreAppearance() {
  useEffect(() => applyAppearance(readAppearance()), []);
  return null;
}
