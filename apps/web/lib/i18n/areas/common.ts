"use client";

/**
 * `useT` for shared components (site chrome, `components/ui.tsx`, anything
 * used by more than one area). Its dictionary is `locales/nl/common.json`,
 * which every area hook also includes.
 */
import { makeUseT } from "../client";
import common from "@/locales/nl/common.json";

export const useT = makeUseT(common);
