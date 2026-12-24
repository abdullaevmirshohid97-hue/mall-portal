// Starts the bot. Webhook mode (production) runs the server in server.ts;
// polling mode is for local development without a public address.
import { httpWebApi } from "./api.js";
import { createBot } from "./bot.js";
import { loadConfig } from "./config.js";
import { createOutbox } from "./outbox.js";
import { createServerFor } from "./server.js";

async function main() {
  const config = loadConfig();
  const api = httpWebApi(config.webInternalUrl, config.serviceToken);
  const bot = createBot({ config, api });
  const outbox = createOutbox(bot, api);
  setInterval(() => void outbox.tick().catch((e: unknown) => console.error("bot: outbox", e instanceof Error ? e.message : e)), 30_000);
  // The command menu is a nicety: a Telegram hiccup at start must not stop the bot.
  await bot.api
    .setMyCommands([
      { command: "start", description: "POYTAXT" },
      { command: "xaridlar", description: "Xaridlarim / Мои покупки" },
      { command: "lang", description: "Til / Тил / Язык" },
      { command: "mystore", description: "Do'konim (ijarachi)" },
    ])
    .catch((e: unknown) => console.error("bot: setMyCommands failed", e instanceof Error ? e.message : e));
  if (config.mode === "polling") {
    await bot.api.deleteWebhook();
    console.log("bot: polling (development)");
    await bot.start();
    return;
  }
  const server = createServerFor(bot, config);
  server.listen(config.port, () => console.log(`bot: webhook on :${config.port}${config.webhookPath}`));
  const stop = () => server.close(() => process.exit(0));
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
