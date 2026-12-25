"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const Grid = dynamic(() => import("./ui/background-cubes-grid").then(mod => mod.BackgroundCubesGrid), {
  ssr: false,
});

export default function SkillsBackground() {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: "250px 0px",
    });
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={container} aria-hidden className="pointer-events-none absolute inset-0 -z-10 isolate opacity-70">
      {visible && <Grid variant="perspective" className="-z-10" />}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_55%_45%_at_50%_45%,rgba(11,11,13,0.8),transparent)]" />
    </div>
  );
}
