/** The few Telegram calls a bot needs. Long polling, so it runs anywhere without a public address. */
export interface User { id: number; first_name?: string }
export interface Message {
  chat: { id: number; type: string };
  from?: User;
  text?: string;
  caption?: string;
  photo?: { file_id: string; file_size?: number }[];
}
export interface Update {
  update_id: number;
  message?: Message;
  callback_query?: { id: string; from: User; data?: string; message?: Message };
}
export type Buttons = { text: string; callback_data: string }[][];

export function createTelegram(token: string, api = "https://api.telegram.org") {
  if (!/^\d+:[\w-]{30,}$/.test(token)) throw new Error("BOT_TOKEN is not a Telegram bot token.");

  async function call<T>(method: string, body: object, timeoutMs = 20_000): Promise<T> {
    const res = await fetch(`${api}/bot${token}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json()) as { ok: boolean; result: T; description?: string };
    if (!data.ok) throw new Error(`Telegram ${method}: ${data.description ?? res.status}`);
    return data.result;
  }

  return {
    /** Plain text: names and bank messages can never become markup. */
    send: (chat: number | string, text: string, buttons?: Buttons) =>
      call("sendMessage", { chat_id: chat, text, link_preview_options: { is_disabled: true }, ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}) }),
    answerButton: (id: string) => call("answerCallbackQuery", { callback_query_id: id }),

    async photo(sizes: NonNullable<Message["photo"]>): Promise<Buffer> {
      const { file_path } = await call<{ file_path?: string }>("getFile", { file_id: sizes.at(-1)!.file_id });
      if (!file_path) throw new Error("Telegram getFile: no file.");
      const res = await fetch(`${api}/file/bot${token}/${file_path}`, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`Telegram file: ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },

    /** Runs until `stop` aborts. One person's messages are handled in order; people do not wait for each other. */
    async poll(handle: (u: Update) => Promise<void>, stop: AbortSignal): Promise<void> {
      const queues = new Map<number, Promise<void>>();
      let offset = 0;
      while (!stop.aborted) {
        let updates: Update[] = [];
        try {
          updates = await call<Update[]>("getUpdates", { offset, timeout: 25, allowed_updates: ["message", "callback_query"] }, 35_000);
        } catch (e) {
          console.error(problem(e));
          await new Promise((r) => setTimeout(r, 3000));
        }
        for (const u of updates) {
          offset = u.update_id + 1;
          const who = u.message?.from?.id ?? u.callback_query?.from.id ?? 0;
          const next = (queues.get(who) ?? Promise.resolve()).then(() => handle(u)).catch((e) => console.error(problem(e)));
          queues.set(who, next);
          void next.then(() => { if (queues.get(who) === next) queues.delete(who); });
        }
      }
      await Promise.all(queues.values());
    },
  };
}

/** For logs: the kind of trouble, never an address, because it holds the token. */
export const problem = (e: unknown): string => (e instanceof Error ? e.message.replace(/\/bot\d+:[\w-]+/g, "/bot***") : "unknown trouble");

export type Telegram = ReturnType<typeof createTelegram>;
