"use client";

/**
 * Player characters on plinths. Each is the model the player's own RuneLite
 * client uploaded, drawn by the same component their profile uses.
 */
import Link from "next/link";
import type { Route } from "next";
import { CharacterModel } from "@/components/character-model";
import { useReducedMotion } from "../(home)/live-hooks";

export type Champion = {
  id: number;
  name: string;
  /** Why they are here: "#1 looter in November · 1.20B gp". */
  why: string;
  href: string;
  fingerprint: string;
  hasPet: boolean;
};

export function Champions({ champions }: { champions: Champion[] }) {
  const reduced = useReducedMotion();
  return (
    <ul className="f5-champions" data-count={champions.length}>
      {champions.map((c) => (
        <li key={c.id}>
          <Link href={c.href as Route} className="f5-champion">
            <span className="f5-champion-model">
              <CharacterModel
                src={`/api/models/${c.id}/${c.fingerprint}`}
                petSrc={c.hasPet ? `/api/models/${c.id}/${c.fingerprint}-pet` : null}
                responsive
                aspect={3 / 4}
                spin={!reduced}
              />
            </span>
            <span className="f5-champion-name">{c.name}</span>
            <span className="f5-champion-why">{c.why}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
