"use client";
// QR code of the phone link (F35). Drawn in the browser as a PNG data URL: the
// same qrcode package as the 2FA setup, no network call, no innerHTML.
import QRCode from "qrcode";
import { useEffect, useState } from "react";

export function PhoneQr({ url, title, hint }: { url: string; title: string; hint: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(url, { margin: 1, width: 360, errorCorrectionLevel: "M" })
      .then((d) => live && setSrc(d))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [url]);

  return (
    <div className="mt-4 flex items-center gap-4 rounded-[18px] border border-[#e8dcc2] bg-white p-3 dark:bg-surface">
      <div className="grid size-[148px] shrink-0 place-items-center rounded-[12px] bg-white p-1.5">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- data URL drawn in the browser
          <img src={src} alt={title} width={136} height={136} className="size-[136px] [image-rendering:pixelated]" data-phone-url={url} />
        ) : (
          <span className="size-[136px] animate-pulse rounded-[8px] bg-ink/5" aria-hidden />
        )}
      </div>
      <div className="min-w-0">
        <p className="font-extrabold">{title}</p>
        <p className="mt-1 text-sm leading-snug text-ink-2">{hint}</p>
      </div>
    </div>
  );
}
