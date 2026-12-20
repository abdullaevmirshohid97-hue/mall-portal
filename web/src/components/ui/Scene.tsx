// Background for glass pages: soft colour blobs that the glass panels blur.
// Pure CSS, no JavaScript; motion stops with prefers-reduced-motion.
const BLOBS = [
  "right-[12%] -top-[12%] size-[520px] bg-sun",
  "-right-[6%] top-[28%] size-[560px] bg-coral [animation-duration:22s]",
  "-left-[10%] -bottom-[18%] size-[480px] bg-sky [animation-duration:26s]",
  "left-[38%] -bottom-[20%] size-[380px] bg-violet [animation-duration:20s]",
];

export function Scene() {
  return (
    <div className="scene -z-10" aria-hidden="true">
      {BLOBS.map((cls) => (
        <div key={cls} className={`blob ${cls}`} />
      ))}
    </div>
  );
}
