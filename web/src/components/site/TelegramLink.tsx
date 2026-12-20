// "Open in Telegram" button (F7): one tap opens the mall's bot on this store.
// Plain link, works in server and client components.
import { telegramStoreLink } from "@/lib/telegram";

export function TelegramLink({
  bot,
  storeSlug,
  label,
  className = "",
  track = false,
}: {
  bot: string;
  storeSlug: string;
  label: string;
  className?: string;
  /** Count the click as "contact_bot" (store page only). */
  track?: boolean;
}) {
  return (
    <a
      href={telegramStoreLink(bot, storeSlug)}
      data-track={track ? "contact_bot" : undefined}
      data-store={track ? storeSlug : undefined}
      target="_blank"
      rel="noopener noreferrer"
      className={`btn inline-flex items-center gap-2 border border-[#2aabee] text-[#1b8fd1] hover:bg-[#2aabee]/10 dark:text-[#5cc4f5] ${className}`}
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
        <path d="M21.4 4.6 2.9 11.7c-1.3.5-1.2 1.3-.2 1.6l4.7 1.5 1.8 5.6c.2.6.4.8.9.8.4 0 .6-.2.9-.4l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.3-.5-1.9-1.5-1.4ZM9.8 14.6l-.4 4 -1.4-4.4 10.4-6.6-8.6 7Z" />
      </svg>
      {label}
    </a>
  );
}
