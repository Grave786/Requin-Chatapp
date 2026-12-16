import React, { useState, useEffect, useRef } from "react";

export function Reveal({
  as: Component = "div",
  delay = 0,
  className = "",
  children,
}) {
  const prefersReduced =
    typeof window !== "undefined" &&
    (typeof IntersectionObserver === "undefined" ||
      Boolean(
        window.matchMedia &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ));

  const [visible, setVisible] = useState(prefersReduced);
  const ref = useRef(null);

  useEffect(() => {
    if (visible || typeof IntersectionObserver === "undefined") return;
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.unobserve(el);
        }
      },
      { threshold: 0.15 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <Component
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`transition duration-700 ease-out ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-5"
      } ${className}`}
    >
      {children}
    </Component>
  );
}
