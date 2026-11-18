"use client";

import { useEffect, useState } from "react";
import { Armoury, type ArmouryItem } from "../armoury";

export function Studio() {
  const [items, setItems] = useState<ArmouryItem[]>([]);
  const [cols, setCols] = useState(6);

  useEffect(() => {
    const read = () => {
      const parts = decodeURIComponent(window.location.hash.slice(1)).split(",").filter(Boolean);
      const files = parts.filter((p) => p.includes("/"));
      const c = parts.find((p) => /^cols=\d+$/.test(p));
      if (c) setCols(Number(c.slice(5)));
      setItems(
        files.map((file) => {
          const name = file.split("/")[1]!;
          return {
            slug: file.replace("/", "--"),
            name,
            itemId: 0,
            href: "#",
            caption: "",
            file,
            kind: file.startsWith("items/") || file.startsWith("item/") ? ("item" as const) : ("model" as const),
          };
        }),
      );
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  return (
    <div className="f5-studio" style={{ ["--f5-studio-cols" as string]: cols }}>
      <Armoury items={items} />
    </div>
  );
}
