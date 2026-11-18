import "../(home)/home.css";
import "./fable5.css";

/**
 * Shell for `/fable5`, the homepage candidate with 3D game content.
 *
 * It reuses the live homepage's stylesheet for everything below the hero (the
 * `hp-` sections, panels and buttons), and adds its own `f5-` rules for the
 * boss stage, the armoury and the player plinths.
 */
export default function Fable5Layout({ children }: { children: React.ReactNode }) {
  return <div className="hp-page f5-page">{children}</div>;
}
