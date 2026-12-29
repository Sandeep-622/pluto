import type { DemoVariant } from "./types";

// The real app. In the demo app Metro resolves this import to demo-variant.demo.ts instead (see metro.config.js).
export const demo: DemoVariant | null = null;
