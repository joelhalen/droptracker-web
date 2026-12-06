"use client";

/** `useT` for the events area: `locales/nl/events.json` + `common`. See lib/i18n/dictionaries.ts. */
import { makeUseT } from "../client";
import common from "@/locales/nl/common.json";
import area from "@/locales/nl/events.json";

export const useT = makeUseT({ ...common, ...area });
