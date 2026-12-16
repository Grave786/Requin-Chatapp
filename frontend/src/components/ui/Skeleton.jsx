import React from "react";

export function Skeleton({ className = "", style }) {
  return <div className={`rq-shimmer rounded-lg ${className}`} style={style} />;
}

export function SkeletonBox({ className = "" }) {
  return <div className={`rq-shimmer rounded-md ${className}`} aria-hidden="true" />;
}

export function SidebarListSkeleton({ count = 6, showAvatar = true, avatarShape = "circle" }) {
  const widths = ["w-28", "w-36", "w-24", "w-32", "w-40", "w-28"];
  return (
    <div className="space-y-1.5 px-2 py-1" aria-label="Loading list">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg">
          {showAvatar && (
            <SkeletonBox
              className={`h-7 w-7 shrink-0 ${
                avatarShape === "square" ? "rounded-lg" : "rounded-full"
              }`}
            />
          )}
          <div className="flex-1 min-w-0 space-y-1.5">
            <SkeletonBox className={`h-3.5 ${widths[idx % widths.length]}`} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function MessageListSkeleton({ count = 6 }) {
  const rows = [
    { w1: "w-28", w2: "w-64", w3: "w-48", hasAttachment: false },
    { w1: "w-24", w2: "w-52", w3: "", hasAttachment: false },
    { w1: "w-32", w2: "w-72", w3: "w-40", hasAttachment: true },
    { w1: "w-20", w2: "w-56", w3: "", hasAttachment: false },
    { w1: "w-28", w2: "w-60", w3: "w-36", hasAttachment: false },
    { w1: "w-24", w2: "w-44", w3: "", hasAttachment: false },
  ];

  return (
    <div className="space-y-4 py-2 rq-fade-in" aria-label="Loading messages">
      {Array.from({ length: count }).map((_, idx) => {
        const row = rows[idx % rows.length];
        return (
          <div key={idx} className="flex items-start gap-3 px-3 py-1">
            <SkeletonBox className="h-9 w-9 shrink-0 rounded-full mt-0.5" />
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex items-center gap-2">
                <SkeletonBox className={`h-3.5 ${row.w1}`} />
                <SkeletonBox className="h-3 w-12" />
              </div>
              <SkeletonBox className={`h-3.5 ${row.w2} max-w-full`} />
              {row.w3 && <SkeletonBox className={`h-3.5 ${row.w3} max-w-full`} />}
              {row.hasAttachment && (
                <SkeletonBox className="h-36 w-56 rounded-xl mt-1" />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function UserListSkeleton({ count = 5 }) {
  return (
    <div className="space-y-2 py-1" aria-label="Loading users">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="flex items-center gap-3 px-3 py-2 rounded-lg">
          <SkeletonBox className="h-9 w-9 shrink-0 rounded-full" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <SkeletonBox className="h-3.5 w-32" />
            <SkeletonBox className="h-3 w-44" />
          </div>
        </div>
      ))}
    </div>
  );
}
